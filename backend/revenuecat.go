package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/url"
)

type product struct {
	ID      string `json:"id"`
	Kind    string `json:"kind"`
	Credits int    `json:"credits"`
}

type purchaseEvent struct {
	ID          string `json:"id"`
	Type        string `json:"type"`
	App         string `json:"app_id"`
	Account     string `json:"app_user_id"`
	Store       string `json:"store"`
	Environment string `json:"environment"`
	Product     string `json:"product_id"`
	Transaction string `json:"transaction_id"`
	At          int64  `json:"event_timestamp_ms"`
	Reason      string `json:"cancel_reason"`
	FamilyShare bool   `json:"is_family_share"`
}

func (s *server) revenueCat(w http.ResponseWriter, r *http.Request) {
	if s.config.webhookSecret == "" || !matches(r.Header.Get("Authorization"), "Bearer "+s.config.webhookSecret) {
		fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var body struct {
		Event purchaseEvent `json:"event"`
	}
	if !readJSON(w, r, 256<<10, &body) {
		return
	}
	event := body.Event
	item, known := s.config.products[event.Product]
	if !known || event.App != s.config.revenueCatApp || event.Store != "APP_STORE" ||
		event.Environment != s.config.environment || event.FamilyShare || !event.handled(item) {
		w.WriteHeader(http.StatusOK)
		return
	}
	if event.ID == "" || event.Transaction == "" || event.Account == "" || event.At <= 0 {
		fail(w, http.StatusBadRequest, "invalid_purchase_event")
		return
	}
	if err := s.ledger.applyPurchase(r.Context(), event, item); err != nil {
		s.internal(w, err)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (e purchaseEvent) grant(p product) bool {
	if p.Kind == "subscription" {
		return e.Type == "INITIAL_PURCHASE" || e.Type == "RENEWAL"
	}
	return e.Type == "NON_RENEWING_PURCHASE"
}

func (e purchaseEvent) handled(p product) bool {
	return e.grant(p) || e.Type == "REFUND_REVERSED" ||
		(e.Type == "CANCELLATION" && e.Reason == "CUSTOMER_SUPPORT")
}

func (l *ledger) applyPurchase(ctx context.Context, e purchaseEvent, p product) error {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	insert, err := tx.ExecContext(ctx, "INSERT INTO revenuecat_events VALUES ($1) ON CONFLICT (id) DO NOTHING", e.ID)
	if err != nil {
		return err
	}
	if changed, err := insert.RowsAffected(); err != nil || changed == 0 {
		return err
	}
	if err := l.lockAccount(ctx, tx, e.Account); errors.Is(err, sql.ErrNoRows) {
		// The iOS app creates the account before configuring RevenueCat.
		return tx.Commit()
	} else if err != nil {
		return err
	}
	id := e.Store + ":" + e.Environment + ":" + e.Transaction
	if _, err := tx.ExecContext(ctx, "INSERT INTO purchases(id,account,product) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING", id, e.Account, p.ID); err != nil {
		return err
	}
	var deleted bool
	if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM deleted_purchase_transactions WHERE transaction_hash=$1)", digest(id)).Scan(&deleted); err != nil {
		return err
	}
	if deleted {
		// Roll back any insert that waited for deletion of the old purchase row.
		return nil
	}
	var owner, productID string
	if err := tx.QueryRowContext(ctx, "SELECT account,product FROM purchases WHERE id=$1", id).Scan(&owner, &productID); err != nil {
		return err
	}
	if owner != e.Account || productID != p.ID {
		return tx.Commit()
	}
	if e.Type == "CANCELLATION" || e.Type == "REFUND_REVERSED" {
		revoked := 0
		if e.Type == "CANCELLATION" {
			revoked = 1
		}
		_, err = tx.ExecContext(ctx, "UPDATE purchases SET reversal_time=$1,revoked=$2 WHERE id=$3 AND reversal_time<$4", e.At, revoked, id, e.At)
		if err != nil {
			return err
		}
	}
	if e.grant(p) {
		_, err = tx.ExecContext(ctx, `
INSERT INTO grants(id,account,kind,remaining,revoked)
SELECT id,account,$1,$2,revoked FROM purchases WHERE id=$3
ON CONFLICT (id) DO NOTHING`, p.Kind, p.Credits, id)
		if err != nil {
			return err
		}
	}
	_, err = tx.ExecContext(ctx, `
UPDATE grants SET revoked=(SELECT revoked FROM purchases WHERE id=$1) WHERE id=$2`, id, id)
	if err != nil {
		return err
	}
	return tx.Commit()
}

func revenueCatDeletion(client *http.Client, key string) func(context.Context, string) error {
	return func(ctx context.Context, account string) error {
		request, err := http.NewRequestWithContext(ctx, http.MethodDelete, "https://api.revenuecat.com/v1/subscribers/"+url.PathEscape(account), nil)
		if err != nil {
			return errBillingDelete
		}
		request.Header.Set("Authorization", "Bearer "+key)
		response, err := client.Do(request)
		if err != nil {
			return errBillingDelete
		}
		response.Body.Close()
		if response.StatusCode != http.StatusOK && response.StatusCode != http.StatusNotFound {
			return errBillingDelete
		}
		return nil
	}
}
