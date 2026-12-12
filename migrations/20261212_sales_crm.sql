CREATE TABLE IF NOT EXISTS sales_customers (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('agency', 'direct')),
  name TEXT NOT NULL,
  organization_unit TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  contact_url TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  contact_name TEXT NOT NULL DEFAULT '',
  contact_role TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  contact_source_url TEXT NOT NULL DEFAULT '',
  verified_at TEXT NOT NULL DEFAULT '',
  representative_event TEXT NOT NULL DEFAULT '',
  representative_event_url TEXT NOT NULL DEFAULT '',
  representative_event_date TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  email_permission INTEGER NOT NULL DEFAULT 0 CHECK (email_permission IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sales_customers_type_name ON sales_customers(type, name, id);

CREATE TABLE IF NOT EXISTS sales_opportunities (
  id TEXT PRIMARY KEY NOT NULL,
  customer_id TEXT NOT NULL REFERENCES sales_customers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '미접촉' CHECK (status IN (
    '미접촉', '연락 완료', '회신', '답사 협의', '답사 완료', '견적 발송',
    '예약 확정', '행사 완료', '재문의', '보류', '종료'
  )),
  priority TEXT NOT NULL DEFAULT '보통' CHECK (priority IN ('높음', '보통', '낮음')),
  venue TEXT NOT NULL DEFAULT '미정' CHECK (venue IN ('미정', '건대 1호점', '건대 2호점', '건대 1·2호점')),
  lead_type TEXT NOT NULL DEFAULT '신규' CHECK (lead_type IN ('신규', '재문의', '재예약')),
  headcount INTEGER CHECK (headcount BETWEEN 1 AND 100000),
  event_date TEXT NOT NULL DEFAULT '',
  next_contact_date TEXT NOT NULL DEFAULT '',
  next_action TEXT NOT NULL DEFAULT '',
  owner TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  inquiry_ref TEXT REFERENCES inquiries(ref) ON DELETE SET NULL,
  booking_code TEXT REFERENCES bookings(booking_code) ON DELETE SET NULL,
  last_sent_at TEXT NOT NULL DEFAULT '',
  send_state TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (id, customer_id)
);
CREATE INDEX IF NOT EXISTS idx_sales_opportunities_customer ON sales_opportunities(customer_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_sales_opportunities_status ON sales_opportunities(status, customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_opportunities_due ON sales_opportunities(next_contact_date, customer_id) WHERE next_contact_date <> '';

CREATE TABLE IF NOT EXISTS sales_activities (
  id TEXT PRIMARY KEY NOT NULL,
  customer_id TEXT NOT NULL REFERENCES sales_customers(id) ON DELETE CASCADE,
  opportunity_id TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound', 'internal')),
  channel TEXT NOT NULL CHECK (channel IN ('email', 'phone', 'form', 'meeting', 'note', 'sms', 'kakao', 'other')),
  note TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (opportunity_id, customer_id) REFERENCES sales_opportunities(id, customer_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sales_activities_customer ON sales_activities(customer_id, occurred_at);
