package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

var (
	errCredits = errors.New("insufficient credits")
	errReplay  = errors.New("request already used")
	errBusy    = errors.New("too many active requests")
)

type ledger struct {
	db       *sql.DB
	postgres bool
}

const reservationWindow = 3 * time.Minute

type balance struct {
	Total        int `json:"total"`
	Subscription int `json:"subscription"`
	Refill       int `json:"refill"`
	Starter      int `json:"starter"`
}

func (l *ledger) balance(ctx context.Context, account string) (balance, error) {
	var b balance
	err := l.db.QueryRowContext(ctx, `
SELECT COALESCE(sum(remaining),0),
 COALESCE(sum(CASE WHEN kind='subscription' THEN remaining ELSE 0 END),0),
 COALESCE(sum(CASE WHEN kind='refill' THEN remaining ELSE 0 END),0),
 COALESCE(sum(CASE WHEN kind='starter' THEN remaining ELSE 0 END),0)
FROM grants WHERE account=$1 AND revoked=0`, account).
		Scan(&b.Total, &b.Subscription, &b.Refill, &b.Starter)
	return b, err
}

func (l *ledger) reserve(ctx context.Context, account, request, feature string, cost int, now time.Time) error {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := l.lockAccount(ctx, tx, account); err != nil {
		return err
	}
	var exists bool
	if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM spends WHERE account=$1 AND id=$2)", account, request).Scan(&exists); err != nil {
		return err
	}
	if exists {
		return errReplay
	}
	cutoff := now.Add(-reservationWindow).UnixMilli()
	if _, err := tx.ExecContext(ctx, "UPDATE spends SET state='interrupted' WHERE account=$1 AND state='reserved' AND created<=$2", account, cutoff); err != nil {
		return err
	}
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM spends WHERE account=$1 AND state='reserved'", account).Scan(&count); err != nil {
		return err
	}
	if count >= 3 {
		return errBusy
	}
	rows, err := tx.QueryContext(ctx, `
SELECT id, remaining FROM grants
WHERE account=$1 AND revoked=0 AND remaining>0
ORDER BY CASE kind WHEN 'starter' THEN 0 WHEN 'subscription' THEN 1 ELSE 2 END, id`, account)
	if err != nil {
		return err
	}
	type allocation struct {
		id     string
		amount int
	}
	var grants []allocation
	needed := cost
	for needed > 0 && rows.Next() {
		var a allocation
		if err := rows.Scan(&a.id, &a.amount); err != nil {
			rows.Close()
			return err
		}
		a.amount = min(needed, a.amount)
		needed -= a.amount
		grants = append(grants, a)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	if needed > 0 {
		return errCredits
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO spends VALUES ($1,$2,$3,$4,'reserved')", account, request, feature, now.UnixMilli()); err != nil {
		return err
	}
	for _, grant := range grants {
		if _, err := tx.ExecContext(ctx, "UPDATE grants SET remaining=remaining-$1 WHERE id=$2", grant.amount, grant.id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO spend_grants VALUES ($1,$2,$3,$4)", account, request, grant.id, grant.amount); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (l *ledger) settle(ctx context.Context, account, request string, used bool) error {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := l.lockAccount(ctx, tx, account); errors.Is(err, sql.ErrNoRows) {
		return nil
	} else if err != nil {
		return err
	}
	state := "charged"
	if !used {
		state = "released"
	}
	result, err := tx.ExecContext(ctx, "UPDATE spends SET state=$1 WHERE account=$2 AND id=$3 AND state='reserved'", state, account, request)
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if changed == 1 && !used {
		_, err = tx.ExecContext(ctx, `
UPDATE grants SET remaining=remaining+(SELECT amount FROM spend_grants WHERE account=$1 AND spend=$2 AND grant_id=grants.id)
WHERE id IN (SELECT grant_id FROM spend_grants WHERE account=$3 AND spend=$4)`, account, request, account, request)
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (l *ledger) markInterruptedSpends(now time.Time) error {
	// The upstream outcome can be unknown after an unclean shutdown. Keep its debit
	// and leave the interrupted state visible for reconciliation.
	if l.postgres {
		// A previous deployment may still be settling fresh reservations.
		_, err := l.db.Exec("UPDATE spends SET state='interrupted' WHERE state='reserved' AND created<=$1", now.Add(-reservationWindow).UnixMilli())
		return err
	}
	_, err := l.db.Exec("UPDATE spends SET state='interrupted' WHERE state='reserved'")
	return err
}

func (l *ledger) authenticate(ctx context.Context, secret string, now time.Time) (string, error) {
	var id string
	err := l.db.QueryRowContext(ctx, "SELECT account FROM sessions WHERE token_hash=$1 AND expires>$2", digest(secret), now.UnixMilli()).Scan(&id)
	return id, err
}

func (l *ledger) signIn(ctx context.Context, subject, nonce string, nonceExpiry time.Time, now time.Time, starter int) (string, string, error) {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback()
	if err := useAppleNonce(ctx, tx, nonce, nonceExpiry, now); err != nil {
		return "", "", err
	}
	result, err := tx.ExecContext(ctx, "INSERT INTO accounts VALUES ($1,$2) ON CONFLICT (apple_subject) DO NOTHING", randomUUID(), subject)
	if err != nil {
		return "", "", err
	}
	created, err := result.RowsAffected()
	if err != nil {
		return "", "", err
	}
	var account string
	if err := tx.QueryRowContext(ctx, "SELECT id FROM accounts WHERE apple_subject=$1", subject).Scan(&account); err != nil {
		return "", "", err
	}
	if created == 1 && starter > 0 {
		if _, err := tx.ExecContext(ctx, "INSERT INTO grants(id,account,kind,remaining) VALUES ($1,$2,'starter',$3)", "starter:"+account, account, starter); err != nil {
			return "", "", err
		}
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM sessions WHERE expires<=$1", now.UnixMilli()); err != nil {
		return "", "", err
	}
	token := randomToken()
	if _, err := tx.ExecContext(ctx, "INSERT INTO sessions VALUES ($1,$2,$3)", digest(token), account, now.Add(90*24*time.Hour).UnixMilli()); err != nil {
		return "", "", fmt.Errorf("save session: %w", err)
	}
	return account, token, tx.Commit()
}

func useAppleNonce(ctx context.Context, tx *sql.Tx, nonce string, expires, now time.Time) error {
	if _, err := tx.ExecContext(ctx, "DELETE FROM apple_nonces WHERE expires<=$1", now.UnixMilli()); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, "INSERT INTO apple_nonces VALUES ($1,$2) ON CONFLICT (nonce) DO NOTHING", nonce, expires.UnixMilli())
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err == nil && changed != 1 {
		return errReplay
	}
	return err
}
