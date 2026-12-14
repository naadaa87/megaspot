CREATE TABLE IF NOT EXISTS sales_promo_reviews (
  source_row INTEGER PRIMARY KEY NOT NULL,
  source_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL CHECK (outcome IN ('registered', 'linked', 'review')),
  reason TEXT NOT NULL,
  customer_id TEXT REFERENCES sales_customers(id) ON DELETE SET NULL,
  source_url TEXT NOT NULL DEFAULT '',
  evidence_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sales_promo_review_outcome ON sales_promo_reviews(outcome,source_row);
