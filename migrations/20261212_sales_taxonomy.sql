ALTER TABLE sales_customers ADD COLUMN organizer_category_id TEXT NOT NULL DEFAULT '';
ALTER TABLE sales_opportunities ADD COLUMN event_category_id TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_sales_customers_organizer ON sales_customers(organizer_category_id, id);
CREATE INDEX IF NOT EXISTS idx_sales_opportunities_event_category ON sales_opportunities(event_category_id, customer_id);

CREATE TABLE IF NOT EXISTS sales_event_history (
  id TEXT PRIMARY KEY NOT NULL,
  customer_id TEXT NOT NULL REFERENCES sales_customers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  event_category_id TEXT NOT NULL DEFAULT '',
  occurred_on TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  headcount INTEGER CHECK (headcount BETWEEN 1 AND 100000),
  source_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sales_event_history_customer ON sales_event_history(customer_id, occurred_on);

UPDATE sales_customers
SET organizer_category_id = 'agency'
WHERE type = 'agency' AND organizer_category_id = '';

-- Keep the original representative event fields on the customer.
-- Historic dates with unknown precision stay blank and keep the original date text in notes.
WITH legacy AS (
  SELECT id, TRIM(representative_event) AS title, representative_event_url,
    TRIM(representative_event_date) AS original_date, created_at, updated_at,
    CHAR(10) || notes AS import_notes, CHAR(10) || '대표 행사 지역·장소 · ' AS location_label
  FROM sales_customers WHERE TRIM(representative_event) <> ''
), normalized AS (
  SELECT *, CASE
    WHEN original_date GLOB '[1-9][0-9][0-9][0-9]' THEN original_date
    WHEN original_date GLOB '[1-9][0-9][0-9][0-9]-[0-1][0-9]'
      AND strftime('%Y-%m', original_date || '-01') = original_date THEN original_date
    WHEN original_date GLOB '[1-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'
      AND strftime('%Y-%m-%d', original_date, '+0 days') = original_date THEN original_date
    ELSE '' END AS occurred_on,
    CASE WHEN INSTR(import_notes, location_label) > 0
      THEN SUBSTR(import_notes, INSTR(import_notes, location_label) + LENGTH(location_label))
      ELSE '' END AS location_line
  FROM legacy
)
INSERT OR IGNORE INTO sales_event_history (id, customer_id, title, occurred_on, location, source_url, notes, created_at, updated_at)
SELECT 'SE-legacy-' || id, id, title, occurred_on,
  SUBSTR(TRIM(SUBSTR(location_line, 1, INSTR(location_line || CHAR(10), CHAR(10)) - 1), CHAR(13) || ' '), 1, 200),
  representative_event_url,
  CASE WHEN occurred_on = '' AND original_date <> '' THEN '기존 대표 행사에 기록된 시기 · ' || original_date ELSE '' END,
  created_at, updated_at
FROM normalized
WHERE occurred_on <= date('now', '+9 hours');
