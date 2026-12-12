CREATE TABLE IF NOT EXISTS sales_outreach_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  scopes TEXT NOT NULL DEFAULT '',
  refresh_cipher TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_outreach_oauth_states (
  state_hash TEXT PRIMARY KEY NOT NULL,
  verifier_cipher TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('send', 'read')),
  account_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_outreach_oauth_expires ON sales_outreach_oauth_states(expires_at);

CREATE TABLE IF NOT EXISTS sales_outreach_permissions (
  email TEXT PRIMARY KEY NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('allowed', 'blocked')),
  reason TEXT NOT NULL,
  proof TEXT NOT NULL,
  expires_on TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_outreach_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  batch_id TEXT NOT NULL,
  account_id TEXT NOT NULL REFERENCES sales_outreach_accounts(id),
  customer_id TEXT REFERENCES sales_customers(id),
  opportunity_id TEXT,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('campaign', 'test')),
  status TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  claimed_at TEXT NOT NULL DEFAULT '',
  sent_at TEXT NOT NULL DEFAULT '',
  provider_message_id TEXT NOT NULL DEFAULT '',
  provider_thread_id TEXT NOT NULL DEFAULT '',
  rfc_message_id TEXT NOT NULL UNIQUE,
  error_code TEXT NOT NULL DEFAULT '',
  next_sync_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (batch_id, recipient),
  FOREIGN KEY (opportunity_id, customer_id) REFERENCES sales_opportunities(id, customer_id),
  CHECK ((mode = 'test' AND customer_id IS NULL AND opportunity_id IS NULL) OR
         (mode = 'campaign' AND customer_id IS NOT NULL AND opportunity_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_outreach_current_recipient ON sales_outreach_jobs(recipient)
  WHERE mode = 'campaign' AND status IN ('scheduled', 'sending', 'uncertain');
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_outreach_first_touch ON sales_outreach_jobs(opportunity_id, recipient)
  WHERE mode = 'campaign' AND status IN ('scheduled', 'sending', 'uncertain', 'sent');
CREATE INDEX IF NOT EXISTS idx_sales_outreach_schedule ON sales_outreach_jobs(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_sales_outreach_sync ON sales_outreach_jobs(next_sync_at) WHERE next_sync_at <> '';
CREATE INDEX IF NOT EXISTS idx_sales_outreach_send_limit ON sales_outreach_jobs(account_id, sent_at);

CREATE TABLE IF NOT EXISTS sales_outreach_replies (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES sales_outreach_accounts(id),
  job_id TEXT NOT NULL REFERENCES sales_outreach_jobs(id),
  provider_message_id TEXT NOT NULL,
  sender TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  handled_at TEXT NOT NULL DEFAULT '',
  UNIQUE (account_id, provider_message_id)
);

CREATE INDEX IF NOT EXISTS idx_sales_outreach_pending_replies ON sales_outreach_replies(handled_at, received_at);
