ALTER TABLE sales_customers ADD COLUMN parent_organization TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS sales_contact_channels (
  id TEXT PRIMARY KEY NOT NULL,
  customer_id TEXT NOT NULL REFERENCES sales_customers(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'phone', 'form', 'sns', 'messenger', 'fax', 'web', 'other')),
  value TEXT NOT NULL CHECK (length(value) > 0),
  normalized_value TEXT NOT NULL CHECK (length(normalized_value) > 0),
  department TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  contact_role TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  verified_on TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (customer_id, channel, normalized_value)
);
