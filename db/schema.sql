-- ScopePay's independent PostgreSQL database. This bootstrap is repeatable and
-- schema-only: it never creates sample projects or changes existing records.
CREATE TABLE IF NOT EXISTS scopepay_projects (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL,
  buyer_hash TEXT NOT NULL,
  payload TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS scopepay_owner_index ON scopepay_projects (owner_hash);

CREATE TABLE IF NOT EXISTS scopepay_checkout_sessions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  target TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS scopepay_session_project_index ON scopepay_checkout_sessions (project_id);

CREATE TABLE IF NOT EXISTS scopepay_stripe_events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scopepay_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scopepay_usage_budgets (
  bucket TEXT PRIMARY KEY,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS scopepay_auth_limits (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires_at BIGINT NOT NULL
);
