CREATE TABLE IF NOT EXISTS accounts (
 id TEXT PRIMARY KEY, apple_subject TEXT UNIQUE NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), expires BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS apple_nonces (nonce TEXT PRIMARY KEY, expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS grants (
 id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), kind TEXT NOT NULL,
 remaining INTEGER NOT NULL CHECK (remaining >= 0), revoked INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS grants_account ON grants(account);
CREATE TABLE IF NOT EXISTS spends (
 account TEXT NOT NULL REFERENCES accounts(id), id TEXT NOT NULL, feature TEXT NOT NULL,
 created BIGINT NOT NULL, state TEXT NOT NULL, PRIMARY KEY (account, id)
);
CREATE INDEX IF NOT EXISTS spends_pending ON spends(state, created);
CREATE TABLE IF NOT EXISTS spend_grants (
 account TEXT NOT NULL, spend TEXT NOT NULL, grant_id TEXT NOT NULL REFERENCES grants(id),
 amount INTEGER NOT NULL CHECK (amount > 0), PRIMARY KEY (account, spend, grant_id),
 FOREIGN KEY (account, spend) REFERENCES spends(account, id)
);
CREATE TABLE IF NOT EXISTS purchases (
 id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), product TEXT NOT NULL,
 reversal_time BIGINT NOT NULL DEFAULT -1, revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS revenuecat_events (id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS deleted_purchase_transactions (transaction_hash TEXT PRIMARY KEY);
