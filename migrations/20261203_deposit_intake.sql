-- Store one current intake per booking. The payer name is encrypted and its search key is keyed.
CREATE TABLE IF NOT EXISTS deposit_intake (
 booking_code TEXT PRIMARY KEY REFERENCES booking_refunds(booking_code),
 payer_cipher TEXT,
 payer_lookup TEXT,
 first_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 account_version INTEGER NOT NULL,
 mismatch_code TEXT,
 review_id TEXT,
 reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS deposit_intake_updated ON deposit_intake(updated_at,booking_code);
CREATE INDEX IF NOT EXISTS deposit_intake_payer ON deposit_intake(payer_lookup) WHERE payer_lookup IS NOT NULL;

-- Deduplicate reliable bank references without storing the source statement or original identifier.
CREATE TABLE IF NOT EXISTS deposit_bank_matches (
 bank_key TEXT PRIMARY KEY,
 booking_code TEXT NOT NULL UNIQUE REFERENCES booking_refunds(booking_code),
 received_at TEXT NOT NULL,
 amount INTEGER NOT NULL,
 confirmed_at TEXT NOT NULL
);
