package main

import (
	"context"
	"database/sql"
	_ "embed"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"time"

	_ "github.com/lib/pq"
	_ "github.com/mattn/go-sqlite3"
)

//go:embed schema.sql
var ledgerSchema string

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
	uri := url.URL{
		Scheme:   "file",
		Path:     path,
		RawQuery: "_busy_timeout=5000&_journal_mode=WAL&_foreign_keys=on&_txlock=immediate",
	}
	return connectLedger("sqlite3", uri.String(), 1)
}

func openPostgres(dsn string) (*ledger, error) {
	return connectLedger("postgres", dsn, 8)
}

func connectLedger(driver, dsn string, connections int) (*ledger, error) {
	db, err := sql.Open(driver, dsn)
	if err != nil {
		return nil, fmt.Errorf("configure credits database: %w", err)
	}
	db.SetMaxOpenConns(connections)
	db.SetMaxIdleConns(connections)
	store := &ledger{db: db, postgres: driver == "postgres"}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	if err := store.ensureSchema(ctx); err != nil {
		db.Close()
		return nil, fmt.Errorf("initialize credits database: %w", err)
	}
	return store, nil
}

func (l *ledger) ensureSchema(ctx context.Context) error {
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if l.postgres {
		// Serialize schema creation if two deployments start together.
		if _, err := tx.ExecContext(ctx, "SELECT pg_advisory_xact_lock(61381, 1)"); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, ledgerSchema); err != nil {
		return err
	}
	return tx.Commit()
}

func (l *ledger) lockAccount(ctx context.Context, tx *sql.Tx, account string) error {
	query := "SELECT id FROM accounts WHERE id=$1"
	if l.postgres {
		query += " FOR NO KEY UPDATE"
	}
	return tx.QueryRowContext(ctx, query, account).Scan(&account)
}
