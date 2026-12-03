-- 업체 지급 설정·실제 지급·기록 정정의 순차 이력. 고객 수납 및 보증금 환급 장부와 별도입니다.
CREATE TABLE IF NOT EXISTS vendor_payout_events (
  source_key TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  request_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('configure','record','void')),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  request_hash TEXT NOT NULL,
  operator TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (source_key, revision),
  UNIQUE (source_key, request_id)
);
