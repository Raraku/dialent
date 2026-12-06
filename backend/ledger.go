package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"time"

	_ "github.com/mattn/go-sqlite3"
)

var (
	errCredits = errors.New("insufficient credits")
	errReplay  = errors.New("request already used")
	errBusy    = errors.New("too many active requests")
)

type ledger struct{ db *sql.DB }

type balance struct {
	Total        int `json:"total"`
	Subscription int `json:"subscription"`
	Refill       int `json:"refill"`
	Starter      int `json:"starter"`
}

func openLedger(path string) (*ledger, error) {
	path, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err := file.Close(); err != nil {
		return nil, err
	}
	uri := url.URL{Scheme: "file", Path: path, RawQuery: "_busy_timeout=5000&_journal_mode=WAL&_foreign_keys=on&_txlock=immediate"}
	db, err := sql.Open("sqlite3", uri.String())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`
CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY, apple_subject TEXT UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS apple_nonces (nonce TEXT PRIMARY KEY, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS grants (
 id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), kind TEXT NOT NULL,
 remaining INTEGER NOT NULL CHECK (remaining >= 0), revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS grants_account ON grants(account);
CREATE TABLE IF NOT EXISTS spends (
 account TEXT NOT NULL REFERENCES accounts(id), id TEXT NOT NULL, feature TEXT NOT NULL,
 created INTEGER NOT NULL, state TEXT NOT NULL, PRIMARY KEY (account, id)
);
CREATE INDEX IF NOT EXISTS spends_pending ON spends(state, created);
CREATE TABLE IF NOT EXISTS spend_grants (
 account TEXT NOT NULL, spend TEXT NOT NULL, grant_id TEXT NOT NULL REFERENCES grants(id),
 amount INTEGER NOT NULL CHECK (amount > 0), PRIMARY KEY (account, spend, grant_id),
 FOREIGN KEY (account, spend) REFERENCES spends(account, id)
);
CREATE TABLE IF NOT EXISTS purchases (
 id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), product TEXT NOT NULL,
 reversal_time INTEGER NOT NULL DEFAULT -1, revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS revenuecat_events (id TEXT PRIMARY KEY);
`)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &ledger{db}, nil
}

func (l *ledger) balance(ctx context.Context, account string) (balance, error) {
	var b balance
	err := l.db.QueryRowContext(ctx, `
SELECT COALESCE(sum(remaining),0),
 COALESCE(sum(CASE WHEN kind='subscription' THEN remaining ELSE 0 END),0),
 COALESCE(sum(CASE WHEN kind='refill' THEN remaining ELSE 0 END),0),
 COALESCE(sum(CASE WHEN kind='starter' THEN remaining ELSE 0 END),0)
FROM grants WHERE account=? AND revoked=0`, account).
		Scan(&b.Total, &b.Subscription, &b.Refill, &b.Starter)
	return b, err
}

func (l *ledger) reserve(ctx context.Context, account, request, feature string, cost int, now time.Time) error {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var exists bool
	if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM spends WHERE account=? AND id=?)", account, request).Scan(&exists); err != nil {
		return err
	}
	if exists {
		return errReplay
	}
	var count int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM spends WHERE account=? AND state='reserved' AND created>?", account, now.Add(-3*time.Minute).UnixMilli()).Scan(&count); err != nil {
		return err
	}
	if count >= 3 {
		return errBusy
	}
	rows, err := tx.QueryContext(ctx, `
SELECT id, remaining FROM grants
WHERE account=? AND revoked=0 AND remaining>0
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
	if _, err := tx.ExecContext(ctx, "INSERT INTO spends VALUES (?,?,?,?,'reserved')", account, request, feature, now.UnixMilli()); err != nil {
		return err
	}
	for _, grant := range grants {
		if _, err := tx.ExecContext(ctx, "UPDATE grants SET remaining=remaining-? WHERE id=?", grant.amount, grant.id); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO spend_grants VALUES (?,?,?,?)", account, request, grant.id, grant.amount); err != nil {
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
	state := "charged"
	if !used {
		state = "released"
	}
	result, err := tx.ExecContext(ctx, "UPDATE spends SET state=? WHERE account=? AND id=? AND state='reserved'", state, account, request)
	if err != nil {
		return err
	}
	changed, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if changed == 1 && !used {
		_, err = tx.ExecContext(ctx, `
UPDATE grants SET remaining=remaining+(SELECT amount FROM spend_grants WHERE account=? AND spend=? AND grant_id=grants.id)
WHERE id IN (SELECT grant_id FROM spend_grants WHERE account=? AND spend=?)`, account, request, account, request)
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (l *ledger) markInterruptedSpends() error {
	// The upstream outcome can be unknown after an unclean shutdown. Keep its debit
	// and leave the interrupted state visible for reconciliation.
	_, err := l.db.Exec("UPDATE spends SET state='interrupted' WHERE state='reserved'")
	return err
}

func (l *ledger) authenticate(ctx context.Context, secret string, now time.Time) (string, error) {
	var id string
	err := l.db.QueryRowContext(ctx, "SELECT account FROM sessions WHERE token_hash=? AND expires>?", digest(secret), now.UnixMilli()).Scan(&id)
	return id, err
}

func (l *ledger) signIn(ctx context.Context, subject, nonce string, nonceExpiry time.Time, now time.Time, starter int) (string, string, error) {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, "DELETE FROM apple_nonces WHERE expires<=?", now.UnixMilli()); err != nil {
		return "", "", err
	}
	result, err := tx.ExecContext(ctx, "INSERT OR IGNORE INTO apple_nonces VALUES (?,?)", nonce, nonceExpiry.UnixMilli())
	if err != nil {
		return "", "", err
	}
	if changed, err := result.RowsAffected(); err != nil || changed != 1 {
		if err != nil {
			return "", "", err
		}
		return "", "", errReplay
	}
	var account string
	err = tx.QueryRowContext(ctx, "SELECT id FROM accounts WHERE apple_subject=?", subject).Scan(&account)
	if errors.Is(err, sql.ErrNoRows) {
		account = randomUUID()
		if _, err := tx.ExecContext(ctx, "INSERT INTO accounts VALUES (?,?)", account, subject); err != nil {
			return "", "", err
		}
		if starter > 0 {
			if _, err := tx.ExecContext(ctx, "INSERT INTO grants(id,account,kind,remaining) VALUES (?,?,'starter',?)", "starter:"+account, account, starter); err != nil {
				return "", "", err
			}
		}
	} else if err != nil {
		return "", "", err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM sessions WHERE expires<=?", now.UnixMilli()); err != nil {
		return "", "", err
	}
	token := randomToken()
	if _, err := tx.ExecContext(ctx, "INSERT INTO sessions VALUES (?,?,?)", digest(token), account, now.Add(90*24*time.Hour).UnixMilli()); err != nil {
		return "", "", fmt.Errorf("save session: %w", err)
	}
	return account, token, tx.Commit()
}
