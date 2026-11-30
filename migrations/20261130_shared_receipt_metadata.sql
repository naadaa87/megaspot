-- Additive schema; no payments, refunds or history are copied or rewritten.
-- Shared settlement entries own the money. The ledger keeps only supplemental entry details here.
CREATE TABLE IF NOT EXISTS ledger_payment_metadata (
  entry_id INTEGER PRIMARY KEY REFERENCES booking_payment_entries(id),
  metadata TEXT NOT NULL CHECK (json_valid(metadata))
);
