-- 메가스팟 D1 스키마 (Cloudflare D1 · SQLite)
-- 적용: Cloudflare 대시보드 → D1 → 데이터베이스 → Console 에 아래 전체를 붙여 넣고 실행
--       또는 터미널에서  npx wrangler d1 execute megaspot-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- 문의번호 MS-YYMM-XXXX
  space_id TEXT NOT NULL,                   -- megaspot-gundae | request(맞춤 공간 요청) | 그 외 공간 id
  status TEXT NOT NULL DEFAULT '문의 접수', -- 문의 접수 → 조건 확인 → 견적 발송 → 결제 대기 → 예약 확정 → 이용 완료 / 취소·환불
  name TEXT, phone TEXT, email TEXT,
  event_date TEXT, headcount INTEGER,
  data TEXT NOT NULL,                       -- 문의서 전체(JSON). inquiry_type: event(행사 대관) | regular(정기·반복 모임) | partner(제휴·협력)
  memo TEXT,                                -- 운영 메모
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_inquiries_status ON inquiries(status, created_at);
CREATE TABLE IF NOT EXISTS admin_inquiry_reads (
  ref TEXT PRIMARY KEY,
  read_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS host_applications (   -- 입점 상담 · 공간 등록 신청 · 광고·제휴 문의
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- HS-YYMM-XXXX
  status TEXT NOT NULL DEFAULT '접수',      -- 접수 → 검토 중 → 보완 요청 → 진행 확정 / 보류 / 반려·종료
  data TEXT NOT NULL,
  kind TEXT,                                -- host(입점 상담) | space(공간 등록 신청) | ad(광고·제휴 문의) — 2026-10-24 추가
  memo TEXT,                                -- 운영 메모
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_code TEXT NOT NULL UNIQUE,        -- 예약번호 (후기 작성 시 사용)
  space_id TEXT NOT NULL,
  inquiry_ref TEXT,                         -- 연결된 문의번호
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  phone_last4 TEXT NOT NULL,                -- 후기 작성 확인용
  date TEXT NOT NULL,                       -- 이용일 YYYY-MM-DD
  slot TEXT,                                -- am | pm | ev | ampm | pmev | day(전일) | custom
  headcount INTEGER,
  memo TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed', -- confirmed | completed | cancelled | payment_review(결제 완료·일정 검토)
  amount INTEGER,                           -- 예약 금액(원) — 2026-10-16 추가
  start_h INTEGER,                          -- 시작 시각(7~30, 24 이상은 다음 날)
  end_h INTEGER,                            -- 종료 시각(8~31)
  confirm_doc TEXT,                         -- 예약확정서 발급 내용 JSON (2026-10-22 추가 · 관리자 '예약확정서')
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(space_id, date);

CREATE TABLE IF NOT EXISTS booking_deposit_checks (
  booking_code TEXT PRIMARY KEY,
  paid INTEGER NOT NULL CHECK (paid IN (0, 1)),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  space_id TEXT NOT NULL,
  booking_code TEXT NOT NULL UNIQUE,        -- 예약 1건당 후기 1건
  author TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  event_type TEXT, headcount INTEGER,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | hidden
  reply TEXT,                               -- 운영자 답변
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_reviews_space ON reviews(space_id, status);

CREATE TABLE IF NOT EXISTS calendar_blocks (
  space_id TEXT NOT NULL,
  date TEXT NOT NULL,
  state TEXT NOT NULL,                      -- full(마감) | hold(임시 확보)
  memo TEXT,
  PRIMARY KEY (space_id, date)
);

CREATE TABLE IF NOT EXISTS event_log (                -- 모든 상태·금액·정책 변경 이력
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL, ref TEXT, actor TEXT, detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_event_log_ref_kind ON event_log(ref, kind);

-- ---------- 회원 (2026-10-11 추가) ----------
-- 이미 위 표들을 만들어 둔 데이터베이스에도 이 파일 전체를 다시 실행하면 됩니다 (IF NOT EXISTS 라 기존 데이터는 그대로).
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE, -- 로그인 아이디
  name TEXT NOT NULL,
  phone TEXT,
  org TEXT,                                  -- 소속(회사·단체·모임명, 선택)
  pw_hash TEXT NOT NULL,                     -- pbkdf2$반복횟수$솔트$해시 (원문 비밀번호는 저장하지 않음)
  agree_marketing INTEGER NOT NULL DEFAULT 0,
  agreed_at TEXT NOT NULL,                   -- 약관·개인정보 동의 시각
  status TEXT NOT NULL DEFAULT 'active',     -- active | suspended
  created_at TEXT NOT NULL,
  updated_at TEXT,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (        -- 로그인 상태 (쿠키 토큰의 SHA-256 해시만 저장)
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ua TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_member ON sessions(member_id);

CREATE TABLE IF NOT EXISTS auth_attempts (   -- 로그인 실패·가입 시도 횟수 (일정 횟수 넘으면 잠시 막음)
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start TEXT NOT NULL
);
-- 회원이 로그인한 상태로 보낸 문의는 inquiries.data 안에 member_id 가 들어가 마이페이지에 표시됩니다.

-- ---------- 관리자 (2026-10-11 추가) ----------
CREATE TABLE IF NOT EXISTS admin_sessions (  -- 관리자 로그인 상태 (쿠키 토큰의 해시만 저장)
  token_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ip TEXT
);

CREATE TABLE IF NOT EXISTS quotes (          -- 관리자가 계산·저장한 견적 (문의 1건에 여러 번 저장 가능, 마지막 것이 최신)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quote_no TEXT NOT NULL UNIQUE,             -- Q-YYMM-XXXX
  inquiry_ref TEXT,                          -- 연결된 문의번호 (없으면 단독 견적)
  customer TEXT,                             -- 고객 이름·소속
  event_date TEXT,
  total INTEGER NOT NULL,                    -- 합계 (보증금 제외)
  data TEXT NOT NULL,                        -- 견적 전체(JSON): 조건·항목·할인·추가 항목·안내 메모
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quotes_ref ON quotes(inquiry_ref, created_at);

CREATE TABLE IF NOT EXISTS inquiry_checks (  -- 문의별 진행 체크리스트
  ref TEXT PRIMARY KEY,
  checks TEXT NOT NULL,                      -- {"available":true, "quote_sent":true, ...}
  updated_at TEXT NOT NULL
);
-- 서버는 처음 요청을 받을 때 위 표들이 없으면 스스로 만듭니다 (functions/api/_middleware.js).

-- ---------- 온라인 결제 (2026-10-13 추가) ----------
CREATE TABLE IF NOT EXISTS orders (          -- 이용권·옵션 온라인 주문 (페이앱 · 기존 주문 유지)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  oid TEXT NOT NULL UNIQUE,                  -- 주문번호 MS + 일시 + 난수 (페이앱 var1)
  product_id TEXT NOT NULL,
  title TEXT NOT NULL,
  event_date TEXT,                           -- 이용일 (이용권)
  people INTEGER,
  price INTEGER NOT NULL,                    -- 결제 금액 (서버 계산)
  buyer_name TEXT NOT NULL, buyer_phone TEXT NOT NULL, buyer_email TEXT,
  data TEXT NOT NULL,                        -- 항목·옵션·메모 JSON
  status TEXT NOT NULL DEFAULT 'created',    -- created(결제창 열림) | pending(입금 대기) | paid | failed | cancelled | refunded
  pay_method TEXT, tid TEXT, appl_at TEXT, result_msg TEXT,
  booking_code TEXT,                         -- 결제 완료 시 자동 등록된 예약번호
  inquiry_ref TEXT, member_id INTEGER,
  memo TEXT,                                 -- 운영 메모 (환불 처리 등)
  test INTEGER NOT NULL DEFAULT 0,           -- 1 = 이전 PG의 테스트 주문
  created_at TEXT NOT NULL, paid_at TEXT, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);

-- Admin-created immutable payment descriptions; a link may have only one external payment attempt.
CREATE TABLE IF NOT EXISTS payment_links (
 id TEXT PRIMARY KEY,
 request_id TEXT NOT NULL UNIQUE,
 request_fingerprint TEXT NOT NULL,
 token TEXT NOT NULL UNIQUE,
 token_hash TEXT NOT NULL UNIQUE,
 service TEXT NOT NULL CHECK(service IN ('rental','catering','other')),
 purpose TEXT NOT NULL CHECK(purpose IN ('deposit','balance','full')),
 title TEXT NOT NULL,
 description TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount BETWEEN 1000 AND 100000000),
 event_date TEXT,space_id TEXT,headcount INTEGER,start_h INTEGER,end_h INTEGER,
 booking_code TEXT,booking_snapshot TEXT,
 inquiry_ref TEXT,inquiry_snapshot TEXT,
 expires_at INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 order_oid TEXT UNIQUE,
 attempt_state TEXT NOT NULL DEFAULT 'none',
 payurl TEXT,event_token TEXT,
 created_at TEXT NOT NULL,updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_links_created ON payment_links(created_at);

-- ---------- 운영 설정 (2026-10-20 추가) ----------
CREATE TABLE IF NOT EXISTS settings (        -- 관리자 화면에서 바꾸는 운영 설정 (출장뷔페 발주처 연락처·1인 수수료 등). 공개 저장소에 두지 않을 값은 여기에 둡니다.
  key TEXT PRIMARY KEY,                      -- 'catering'
  value TEXT NOT NULL,                       -- JSON
  updated_at TEXT NOT NULL
);

-- ---------- 플랫폼 (2026-10-24 추가) ----------
CREATE TABLE IF NOT EXISTS listings (        -- 등록 공간 (외부 호스트 공간 · 문의형). 공간 등록 신청을 검토한 뒤 관리자가 만들고 공개합니다.
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,                 -- 공개 주소용 번호 L-YYMM-XXXX (/spaces/listing/?id=)
  status TEXT NOT NULL DEFAULT 'draft',      -- draft(작성 중) | published(공개) | hidden(숨김)
  name TEXT NOT NULL,
  region TEXT, address TEXT,
  area INTEGER, capacity INTEGER,            -- 평 · 최대 인원
  host_ref TEXT,                             -- 연결된 공간 등록 신청 번호 (HS-)
  sort INTEGER NOT NULL DEFAULT 0,           -- 클수록 먼저 보임
  data TEXT NOT NULL,                        -- 소개·시설·목적·사진 주소·요금 안내·호스트 정보 JSON
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status, sort);

CREATE TABLE IF NOT EXISTS meetups (         -- 모임 홍보·참가자 모집 (운영팀 확인 뒤 공개)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                  -- 모임번호 MO-YYMM-XXXX
  status TEXT NOT NULL DEFAULT 'pending',    -- pending(검토 중) | open(모집 중) | closed(모집 마감) | cancelled(주최자 취소) | rejected(반려) | hidden(숨김)
  title TEXT NOT NULL,
  category TEXT, venue TEXT,                 -- venue: megaspot-gundae | megaspot-gundae-2 | tbd(협의 중) | other
  event_date TEXT,                           -- 모임 날짜 YYYY-MM-DD
  capacity INTEGER,                          -- 정원
  featured INTEGER NOT NULL DEFAULT 0,       -- 1 = 추천 모임 (목록 위에 먼저)
  verified INTEGER NOT NULL DEFAULT 0,       -- 1 = 메가스팟 예약 확인 (예약번호로 확인한 모임)
  data TEXT NOT NULL,                        -- 소개·시간·참가비·질문·대표 이미지 + 주최자 연락처(비공개)
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_meetups_status ON meetups(status, event_date);

CREATE TABLE IF NOT EXISTS meetup_apps (     -- 모임 참가 신청 (이름·연락처는 신청자 동의를 받아 주최자에게 보입니다)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                  -- 신청번호 AP-YYMM-XXXX
  meetup_ref TEXT NOT NULL,
  status TEXT NOT NULL,                      -- confirmed(참가 확정) | pending(승인 대기) | waitlist(대기) | cancelled(취소) | rejected(참가 불가)
  name TEXT NOT NULL, phone TEXT NOT NULL, phone_last4 TEXT NOT NULL,
  people INTEGER NOT NULL DEFAULT 1,
  data TEXT NOT NULL,                        -- 질문 답변·메모·동의 시각
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_meetup_apps ON meetup_apps(meetup_ref, status, created_at);

CREATE TABLE IF NOT EXISTS ads (             -- 배너 광고 · 메가스팟 안내 배너
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot TEXT NOT NULL,                        -- home-mid | list-top | list-card | content-bottom
  status TEXT NOT NULL DEFAULT 'off',        -- on | off
  kind TEXT NOT NULL DEFAULT 'paid',         -- paid(광고 — 화면에 '광고' 표시) | house(메가스팟 안내)
  title TEXT NOT NULL,
  advertiser TEXT,
  link TEXT NOT NULL,                        -- https:// 주소 또는 /로 시작하는 홈페이지 경로
  start_date TEXT, end_date TEXT,            -- 게재 기간 (비우면 제한 없음)
  priority INTEGER NOT NULL DEFAULT 0,       -- 같은 자리에 여러 개면 큰 값 먼저
  imps INTEGER NOT NULL DEFAULT 0,           -- 노출 수
  clicks INTEGER NOT NULL DEFAULT 0,         -- 클릭 수
  data TEXT NOT NULL,                        -- 보조 문구·버튼 문구·이미지 주소·색·메모
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_ads_slot ON ads(slot, status);

-- ---------- 현장답사 일정 (2026-10-27 추가) ----------
CREATE TABLE IF NOT EXISTS site_visits (     -- 예약 문의 고객의 현장답사 (관리자 등록 · 홈페이지 답사 희망)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                  -- 답사번호 SV-YYMM-XXXX
  inquiry_ref TEXT,                          -- 연결된 문의번호 (없으면 단독 답사)
  space_id TEXT NOT NULL,                    -- megaspot-gundae | megaspot-gundae-2
  visit_date TEXT,                           -- 답사 날짜 YYYY-MM-DD (조율 중이면 비어 있을 수 있음)
  start_time TEXT,                           -- 시작 시각 HH:MM (조율 중이면 비어 있음)
  duration INTEGER NOT NULL DEFAULT 30,      -- 예상 소요 시간(분)
  status TEXT NOT NULL DEFAULT 'scheduled',  -- requested(조율 중) | scheduled(예정) | done(완료) | noshow(노쇼) | cancelled(취소)
  name TEXT NOT NULL, phone TEXT,
  people INTEGER,                            -- 방문 인원
  staff TEXT,                                -- 안내 담당자
  memo TEXT,                                 -- 운영 메모
  data TEXT NOT NULL,                        -- 출처(admin/web) · 고객 희망 일시 · 답사 후 결과
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_site_visits_date ON site_visits(visit_date, status);
CREATE INDEX IF NOT EXISTS idx_site_visits_inquiry ON site_visits(inquiry_ref);

-- 출장뷔페 진행 건 (2026-10-27) — 관리자 '출장뷔페'에서 예약·문의를 골라 계산한 구성과 대기·확정·취소 상태
CREATE TABLE IF NOT EXISTS catering_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- 진행 번호 CO-YYMM-XXXX
  inquiry_ref TEXT,                         -- 연결된 문의번호
  booking_code TEXT,                        -- 연결된 예약번호 (문의 없이 등록한 예약도 연결)
  space_id TEXT,
  event_date TEXT,                          -- 행사일 YYYY-MM-DD
  meal_time TEXT,                           -- 식사 시작 시간 (예: 18:30)
  customer TEXT NOT NULL,
  phone TEXT,
  people INTEGER,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending 대기 | confirmed 확정 | cancelled 취소
  total INTEGER,                            -- 고객 금액 (부가세 포함)
  data TEXT NOT NULL,                       -- 구성·계산 결과 JSON (코스·인원·바베큐·생맥주·출장비·메모·공급가·부가세)
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_catering_orders_date ON catering_orders(event_date, status);
CREATE INDEX IF NOT EXISTS idx_catering_orders_inquiry ON catering_orders(inquiry_ref);
CREATE INDEX IF NOT EXISTS idx_catering_orders_booking ON catering_orders(booking_code);

-- 페이앱 거래 연결·부분 환불 (기존 주문 컬럼은 변경하지 않습니다)
CREATE TABLE IF NOT EXISTS payapp_payments (
  oid TEXT PRIMARY KEY,
  mul_no TEXT UNIQUE,
  nonce TEXT NOT NULL,
  merchant_userid TEXT,                    -- NULL은 전환 전 PAYAPP_USERID 계정의 거래
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payapp_refunds (
  mul_no TEXT PRIMARY KEY,
  oid TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payapp_refunds_oid ON payapp_refunds(oid);
-- Additive parking checkout and manual fulfillment. Existing orders/payments remain the payment ledger.
CREATE TABLE IF NOT EXISTS parking_sessions (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 entry_id TEXT NOT NULL UNIQUE,
 plate TEXT NOT NULL,
 entry_at TEXT NOT NULL,
 free_external INTEGER NOT NULL DEFAULT 0,
 free_order TEXT,
 created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS parking_orders (
 oid TEXT PRIMARY KEY,
 payment_oid TEXT REFERENCES orders(oid),
 vehicle_price INTEGER CHECK(vehicle_price>0),
 plate TEXT NOT NULL,
 visit_date TEXT NOT NULL,
 ticket TEXT NOT NULL,
 hours INTEGER,
 daily_terms TEXT NOT NULL DEFAULT '',
 token_hash TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'waiting',
 arrival_at TEXT,
 session_id INTEGER REFERENCES parking_sessions(id),
 free_hours INTEGER NOT NULL DEFAULT 0,
 paid_hours INTEGER NOT NULL DEFAULT 0,
 cost INTEGER,
 memo TEXT NOT NULL DEFAULT '',
 refund_requested_at TEXT,
 refund_reason TEXT,
 refund_reviewed_at TEXT,
 applied_at TEXT,
 updated_at TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS parking_orders_queue ON parking_orders(status,visit_date,created_at);
CREATE UNIQUE INDEX IF NOT EXISTS parking_one_processing_per_entry ON parking_orders(session_id) WHERE status = 'processing';

-- 이용 안내 알림톡. 운영자 시험 발송은 예약 체크·고객 중복 방지에서 제외합니다.
CREATE TABLE IF NOT EXISTS booking_guide_messages (
  id TEXT PRIMARY KEY,
  booking_code TEXT,
  purpose TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('live','test')),
  status TEXT NOT NULL CHECK (status IN ('queued','sending','accepted','unknown','delivered','failed','cancelled')),
  snapshot TEXT NOT NULL,
  config_hash TEXT NOT NULL,
  provider_mid TEXT,
  provider_result TEXT,
  error TEXT NOT NULL DEFAULT '',
  actor TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS guide_messages_booking ON booking_guide_messages(booking_code,created_at);
CREATE UNIQUE INDEX IF NOT EXISTS guide_messages_one_active ON booking_guide_messages(booking_code,purpose) WHERE mode='live' AND status IN ('queued','sending','accepted','unknown','delivered');
CREATE TABLE IF NOT EXISTS booking_guide_previews (id TEXT PRIMARY KEY,payload TEXT NOT NULL,expires_at INTEGER NOT NULL);

-- 보증금 환급 계좌·수동 송금 관리 (2026-11-03)
-- Additive only; bank details and invitation tokens are AES-GCM ciphertext.
CREATE TABLE IF NOT EXISTS booking_refunds (
 booking_code TEXT PRIMARY KEY,
 token_hash TEXT UNIQUE,
 link_cipher TEXT,
 link_expires_at INTEGER,
 account_cipher TEXT,
 account_mask TEXT,
 bank_code TEXT,
 account_version INTEGER NOT NULL DEFAULT 0,
 submitted_at TEXT,
 account_updated_at TEXT,
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processing','completed','hold')),
 amount INTEGER NOT NULL CHECK(amount >= 0 AND amount <= 10000000),
 deduction INTEGER NOT NULL DEFAULT 0 CHECK(deduction >= 0 AND deduction <= amount),
 deduction_reason TEXT NOT NULL DEFAULT '',
 deduction_notified INTEGER NOT NULL DEFAULT 0,
 inspected INTEGER NOT NULL DEFAULT 0,
 operator TEXT NOT NULL DEFAULT '',
 note TEXT NOT NULL DEFAULT '',
 revision INTEGER NOT NULL DEFAULT 0,
 claimed_by TEXT,
 claimed_at TEXT,
 settlement_snapshot TEXT,
 completed_at TEXT,
 completion_id TEXT UNIQUE,
 paid_amount INTEGER,
 refund_date TEXT,
 account_expires_at INTEGER,
 purged_at TEXT,
 consent_version TEXT,
 consent_at TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_refunds_state ON booking_refunds(state, updated_at);
CREATE INDEX IF NOT EXISTS idx_booking_refunds_expiry ON booking_refunds(account_expires_at);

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

CREATE TABLE IF NOT EXISTS deposit_bank_matches (
 bank_key TEXT PRIMARY KEY,
 booking_code TEXT NOT NULL UNIQUE REFERENCES booking_refunds(booking_code),
 received_at TEXT NOT NULL,
 amount INTEGER NOT NULL,
 confirmed_at TEXT NOT NULL
);

-- No backfill: triggers record only new transitions while the parking switch is on.
CREATE TABLE IF NOT EXISTS parking_notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 oid TEXT NOT NULL REFERENCES parking_orders(oid),
 kind TEXT NOT NULL,
 event_key TEXT NOT NULL UNIQUE,
 occurred_at TEXT NOT NULL,
 payload TEXT NOT NULL DEFAULT '{}',
 mode TEXT NOT NULL DEFAULT 'live',
 status TEXT NOT NULL DEFAULT 'queued',
 request_id TEXT UNIQUE,
 provider_mid TEXT,
 sms_mid TEXT,
 phone_hash TEXT,
 config_hash TEXT,
 error TEXT,
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_parking_notifications_queue ON parking_notifications(status,id);
CREATE TABLE IF NOT EXISTS parking_notification_links (
 notification_id INTEGER PRIMARY KEY REFERENCES parking_notifications(id),
 oid TEXT NOT NULL REFERENCES parking_orders(oid),
 token_hash TEXT NOT NULL UNIQUE,
 expires_at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS parking_notify_paid AFTER UPDATE OF status ON orders
WHEN NEW.status='paid' AND OLD.status IN ('created','pending')
 AND EXISTS(SELECT 1 FROM parking_orders WHERE oid=NEW.oid)
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='parking_alimtalk'),0)=1
BEGIN
 INSERT OR IGNORE INTO parking_notifications(oid,kind,event_key,occurred_at)
 VALUES(NEW.oid,'paid',NEW.oid||':paid',COALESCE(NEW.paid_at,datetime('now')));
END;
CREATE TRIGGER IF NOT EXISTS parking_notify_arrival AFTER UPDATE OF arrival_at ON parking_orders
WHEN OLD.arrival_at IS NULL AND NEW.arrival_at IS NOT NULL
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='parking_alimtalk'),0)=1
BEGIN
 INSERT OR IGNORE INTO parking_notifications(oid,kind,event_key,occurred_at)
 VALUES(NEW.oid,'arrival_received',NEW.oid||':arrival',NEW.arrival_at);
END;
CREATE TRIGGER IF NOT EXISTS parking_notify_status AFTER UPDATE OF status ON parking_orders
WHEN OLD.status<>NEW.status AND NEW.status IN ('applied','issue')
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='parking_alimtalk'),0)=1
BEGIN
 INSERT OR IGNORE INTO parking_notifications(oid,kind,event_key,occurred_at)
 VALUES(NEW.oid,CASE NEW.status WHEN 'applied' THEN 'applied' ELSE 'issue' END,
 NEW.oid||':'||NEW.status||':'||NEW.updated_at,NEW.updated_at);
END;
CREATE TRIGGER IF NOT EXISTS parking_notify_cancel AFTER UPDATE OF refund_requested_at ON parking_orders
WHEN NEW.refund_requested_at IS NOT NULL AND (OLD.refund_requested_at IS NULL OR OLD.refund_reviewed_at IS NOT NULL)
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='parking_alimtalk'),0)=1
BEGIN
 INSERT OR IGNORE INTO parking_notifications(oid,kind,event_key,occurred_at)
 VALUES(NEW.oid,'cancel_requested',NEW.oid||':cancel:'||NEW.refund_requested_at,NEW.refund_requested_at);
END;
CREATE TRIGGER IF NOT EXISTS parking_notify_refund AFTER INSERT ON payapp_refunds
WHEN EXISTS(SELECT 1 FROM parking_orders WHERE oid=NEW.oid)
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='parking_alimtalk'),0)=1
BEGIN
 INSERT OR IGNORE INTO parking_notifications(oid,kind,event_key,occurred_at,payload)
 SELECT NEW.oid,CASE WHEN (SELECT COALESCE(SUM(amount),0) FROM payapp_refunds WHERE oid=NEW.oid)>=o.price THEN 'refunded' ELSE 'partially_refunded' END,
 'refund:'||NEW.mul_no,NEW.created_at,
 json_object('refund_amount',NEW.amount,'refunded_amount',MIN(o.price,(SELECT COALESCE(SUM(amount),0) FROM payapp_refunds WHERE oid=NEW.oid)))
 FROM orders o WHERE o.oid=NEW.oid;
END;

-- 보증금 알림: 활성화 후 새 상태 전환만 같은 트랜잭션으로 기록, 과거 예약 소급 없음.
CREATE TABLE IF NOT EXISTS deposit_notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 booking_code TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('payment','account','refunded')),
 event_key TEXT NOT NULL UNIQUE,
 occurred_at TEXT NOT NULL,
 payload TEXT NOT NULL DEFAULT '{}',
 mode TEXT NOT NULL DEFAULT 'live',
 status TEXT NOT NULL DEFAULT 'queued',
 request_id TEXT UNIQUE,
 provider_mid TEXT,
 phone_hash TEXT,
 config_hash TEXT,
 error TEXT,
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS deposit_notifications_queue ON deposit_notifications(status,id);
CREATE TABLE IF NOT EXISTS deposit_notification_lease(name TEXT PRIMARY KEY,until_at INTEGER NOT NULL);
DROP TRIGGER IF EXISTS deposit_notice_booking_insert;
DROP TRIGGER IF EXISTS deposit_notice_booking_confirm;
CREATE TRIGGER IF NOT EXISTS deposit_notice_booking_insert AFTER INSERT ON bookings WHEN NEW.space_id<>'food-only' AND NEW.status='confirmed' BEGIN
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'payment',b.booking_code||':payment',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.booking_code=NEW.booking_code AND (CASE WHEN b.inquiry_ref IS NOT NULL THEN COALESCE((SELECT json_extract(checks,'$.guarantee_paid') FROM inquiry_checks WHERE ref=b.inquiry_ref),0) ELSE COALESCE((SELECT paid FROM booking_deposit_checks WHERE booking_code=b.booking_code),0) END)=0 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.payment') FROM settings WHERE key='deposit_alimtalk'),0)=1;
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'account',b.booking_code||':account',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.booking_code=NEW.booking_code AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='booking_journey'),0)=0 AND (CASE WHEN b.inquiry_ref IS NOT NULL THEN COALESCE((SELECT json_extract(checks,'$.guarantee_paid') FROM inquiry_checks WHERE ref=b.inquiry_ref),0) ELSE COALESCE((SELECT paid FROM booking_deposit_checks WHERE booking_code=b.booking_code),0) END)<>0 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.account') FROM settings WHERE key='deposit_alimtalk'),0)=1;
END;
CREATE TRIGGER IF NOT EXISTS deposit_notice_booking_confirm AFTER UPDATE OF status ON bookings WHEN NEW.space_id<>'food-only' AND NEW.status='confirmed' AND OLD.status<>'confirmed' BEGIN
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'payment',b.booking_code||':payment',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.booking_code=NEW.booking_code AND (CASE WHEN b.inquiry_ref IS NOT NULL THEN COALESCE((SELECT json_extract(checks,'$.guarantee_paid') FROM inquiry_checks WHERE ref=b.inquiry_ref),0) ELSE COALESCE((SELECT paid FROM booking_deposit_checks WHERE booking_code=b.booking_code),0) END)=0 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.payment') FROM settings WHERE key='deposit_alimtalk'),0)=1;
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'account',b.booking_code||':account',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.booking_code=NEW.booking_code AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='booking_journey'),0)=0 AND (CASE WHEN b.inquiry_ref IS NOT NULL THEN COALESCE((SELECT json_extract(checks,'$.guarantee_paid') FROM inquiry_checks WHERE ref=b.inquiry_ref),0) ELSE COALESCE((SELECT paid FROM booking_deposit_checks WHERE booking_code=b.booking_code),0) END)<>0 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.account') FROM settings WHERE key='deposit_alimtalk'),0)=1;
END;
CREATE TRIGGER IF NOT EXISTS deposit_notice_inquiry_checks_insert AFTER INSERT ON inquiry_checks WHEN (COALESCE(json_extract(NEW.checks,'$.guarantee_paid'),0))<>0 BEGIN
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'account',b.booking_code||':account',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.inquiry_ref=NEW.ref AND b.status IN ('confirmed','completed') AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.account') FROM settings WHERE key='deposit_alimtalk'),0)=1;
END;
CREATE TRIGGER IF NOT EXISTS deposit_notice_inquiry_checks_paid AFTER UPDATE OF checks ON inquiry_checks WHEN (COALESCE(json_extract(NEW.checks,'$.guarantee_paid'),0))<>0 AND (COALESCE(json_extract(OLD.checks,'$.guarantee_paid'),0))=0 BEGIN
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'account',b.booking_code||':account',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.inquiry_ref=NEW.ref AND b.status IN ('confirmed','completed') AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.account') FROM settings WHERE key='deposit_alimtalk'),0)=1;
END;
CREATE TRIGGER IF NOT EXISTS deposit_notice_booking_deposit_checks_insert AFTER INSERT ON booking_deposit_checks WHEN (NEW.paid)<>0 BEGIN
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'account',b.booking_code||':account',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.booking_code=NEW.booking_code AND b.inquiry_ref IS NULL AND b.status IN ('confirmed','completed') AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.account') FROM settings WHERE key='deposit_alimtalk'),0)=1;
END;
CREATE TRIGGER IF NOT EXISTS deposit_notice_booking_deposit_checks_paid AFTER UPDATE OF paid ON booking_deposit_checks WHEN (NEW.paid)<>0 AND (OLD.paid)=0 BEGIN
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'account',b.booking_code||':account',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.booking_code=NEW.booking_code AND b.inquiry_ref IS NULL AND b.status IN ('confirmed','completed') AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.account') FROM settings WHERE key='deposit_alimtalk'),0)=1;
END;
CREATE TRIGGER IF NOT EXISTS deposit_notice_refunded AFTER UPDATE OF state ON booking_refunds WHEN NEW.state='completed' AND OLD.state<>'completed' BEGIN
INSERT OR IGNORE INTO deposit_notifications(booking_code,kind,event_key,occurred_at,payload) SELECT b.booking_code,'refunded',b.booking_code||':refunded',datetime('now'),json_object('name',b.customer_name,'phone',b.phone,'date',b.date,'space',b.space_id,'start',b.start_h,'end',b.end_h,'slot',b.slot,'completion',COALESCE(r.completion_id,''),'amount',COALESCE(r.amount,json_extract(b.confirm_doc,'$.deposit'),(SELECT json_extract(q.data,'$.deposit') FROM quotes q WHERE q.inquiry_ref=b.inquiry_ref ORDER BY q.id DESC LIMIT 1),150000),'deduction',COALESCE(r.deduction,0),'refund',r.paid_amount,'completed_at',r.completed_at) FROM bookings b LEFT JOIN booking_refunds r ON r.booking_code=b.booking_code WHERE b.booking_code=NEW.booking_code AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='deposit_alimtalk'),0)=1 AND COALESCE((SELECT json_extract(value,'$.types.refunded') FROM settings WHERE key='deposit_alimtalk'),0)=1;
END;

-- Existing reservations get a baseline only. Installing this migration never queues a send.
CREATE TABLE IF NOT EXISTS booking_guide_state (
 booking_code TEXT PRIMARY KEY,
 revision INTEGER NOT NULL DEFAULT 0,
 manual_sent TEXT,
 manual_revision INTEGER NOT NULL DEFAULT 0,
 needs_review INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO booking_guide_state(booking_code,manual_sent)
 SELECT b.booking_code,CASE WHEN NOT EXISTS (
  SELECT 1 FROM booking_guide_messages m JOIN bookings other ON other.booking_code=m.booking_code
  WHERE other.inquiry_ref=b.inquiry_ref AND m.mode='live' AND m.purpose='reservation-guide-v1' AND m.status='delivered'
 ) THEN NULLIF(CAST(json_extract(ic.checks,'$.guide_sent') AS TEXT),'0') END
 FROM bookings b LEFT JOIN inquiry_checks ic ON ic.ref=b.inquiry_ref;
CREATE TABLE IF NOT EXISTS booking_guide_events (
 booking_code TEXT NOT NULL,
 revision INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','handled','cancelled')),
 message_id TEXT,
 created_at TEXT NOT NULL DEFAULT (datetime('now')),
 PRIMARY KEY(booking_code,revision)
);
CREATE INDEX IF NOT EXISTS guide_events_pending ON booking_guide_events(status,created_at);
CREATE TABLE IF NOT EXISTS booking_guide_lease(name TEXT PRIMARY KEY,until_at INTEGER NOT NULL);
CREATE TRIGGER IF NOT EXISTS guide_booking_created AFTER INSERT ON bookings WHEN NEW.space_id<>'food-only' BEGIN
 INSERT OR IGNORE INTO booking_guide_state(booking_code,manual_sent)
 SELECT NEW.booking_code,CASE WHEN NOT EXISTS(SELECT 1 FROM bookings WHERE inquiry_ref=NEW.inquiry_ref AND booking_code<>NEW.booking_code)
 THEN NULLIF(CAST((SELECT json_extract(checks,'$.guide_sent') FROM inquiry_checks WHERE ref=NEW.inquiry_ref) AS TEXT),'0') END;
 INSERT OR IGNORE INTO booking_guide_events(booking_code,revision)
 SELECT NEW.booking_code,0 WHERE NEW.status='confirmed'
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='reservation_guide'),0)=1
 AND COALESCE((SELECT json_extract(value,'$.automatic') FROM settings WHERE key='reservation_guide'),0)=1;
END;
CREATE TRIGGER IF NOT EXISTS guide_booking_changed AFTER UPDATE OF customer_name,phone,space_id,date,start_h,end_h,slot ON bookings
WHEN NEW.space_id<>'food-only' AND (NEW.customer_name IS NOT OLD.customer_name OR NEW.phone IS NOT OLD.phone OR NEW.space_id IS NOT OLD.space_id
 OR NEW.date IS NOT OLD.date OR NEW.start_h IS NOT OLD.start_h OR NEW.end_h IS NOT OLD.end_h
 OR ((NEW.start_h IS NULL OR NEW.end_h IS NULL) AND NEW.slot IS NOT OLD.slot) )
BEGIN
 UPDATE booking_guide_state SET revision=revision+1,needs_review=1 WHERE booking_code=NEW.booking_code;
 UPDATE booking_guide_events SET status='cancelled' WHERE booking_code=NEW.booking_code AND status='pending';
 UPDATE booking_guide_messages SET status='cancelled',error='예약 변경 · 최신 내용으로 다시 미리보기해 주세요.',updated_at=datetime('now')
 WHERE booking_code=NEW.booking_code AND mode='live' AND status='queued'
 AND (purpose='reservation-guide-v1' OR purpose GLOB 'reservation-guide-v1:r[0-9]*');
END;
CREATE TRIGGER IF NOT EXISTS guide_booking_status AFTER UPDATE OF status ON bookings WHEN NEW.space_id<>'food-only' AND NEW.status IS NOT OLD.status BEGIN
 UPDATE booking_guide_events SET status='cancelled' WHERE booking_code=NEW.booking_code AND status='pending' AND NEW.status<>'confirmed';
 UPDATE booking_guide_messages SET status='cancelled',error='확정 예약이 아니므로 발송을 중지했습니다.',updated_at=datetime('now')
 WHERE booking_code=NEW.booking_code AND mode='live' AND status='queued' AND NEW.status<>'confirmed'
 AND (purpose='reservation-guide-v1' OR purpose GLOB 'reservation-guide-v1:r[0-9]*');
 INSERT INTO booking_guide_events(booking_code,revision)
 SELECT booking_code,revision FROM booking_guide_state WHERE booking_code=NEW.booking_code AND NEW.status='confirmed' AND needs_review=0
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='reservation_guide'),0)=1
 AND COALESCE((SELECT json_extract(value,'$.automatic') FROM settings WHERE key='reservation_guide'),0)=1
 ON CONFLICT(booking_code,revision) DO UPDATE SET status='pending' WHERE booking_guide_events.status='cancelled';
END;
-- A manual inquiry check applies only to bookings present at that moment, at their current revision.
-- A newly added sibling must never inherit an older inquiry check.
CREATE TRIGGER IF NOT EXISTS guide_manual_insert AFTER INSERT ON inquiry_checks
WHEN COALESCE(json_extract(NEW.checks,'$.guide_sent'),0)<>0 BEGIN
 UPDATE booking_guide_state SET manual_sent=CAST(json_extract(NEW.checks,'$.guide_sent') AS TEXT),manual_revision=revision
 WHERE booking_code IN (SELECT booking_code FROM bookings WHERE inquiry_ref=NEW.ref AND status<>'cancelled');
END;
CREATE TRIGGER IF NOT EXISTS guide_manual_update AFTER UPDATE OF checks ON inquiry_checks
WHEN json_extract(NEW.checks,'$.guide_sent') IS NOT json_extract(OLD.checks,'$.guide_sent') BEGIN
 UPDATE booking_guide_state SET manual_sent=NULLIF(CAST(json_extract(NEW.checks,'$.guide_sent') AS TEXT),'0'),manual_revision=revision
 WHERE booking_code IN (SELECT booking_code FROM bookings WHERE inquiry_ref=NEW.ref AND status<>'cancelled');
END;
CREATE TRIGGER IF NOT EXISTS guide_manual_delete AFTER DELETE ON inquiry_checks BEGIN
 UPDATE booking_guide_state SET manual_sent=NULL WHERE booking_code IN (SELECT booking_code FROM bookings WHERE inquiry_ref=OLD.ref);
END;
-- An unsent deposit notice must remain visible after an edit. It is never resent automatically.
CREATE TRIGGER IF NOT EXISTS booking_deposit_review AFTER UPDATE OF customer_name,phone,space_id,date,start_h,end_h,slot,confirm_doc ON bookings
WHEN NEW.customer_name IS NOT OLD.customer_name OR NEW.phone IS NOT OLD.phone OR NEW.space_id IS NOT OLD.space_id
 OR NEW.date IS NOT OLD.date OR NEW.start_h IS NOT OLD.start_h OR NEW.end_h IS NOT OLD.end_h
 OR ((NEW.start_h IS NULL OR NEW.end_h IS NULL) AND NEW.slot IS NOT OLD.slot)
 OR COALESCE((SELECT amount FROM booking_refunds WHERE booking_code=NEW.booking_code),json_extract(NEW.confirm_doc,'$.deposit'),(SELECT json_extract(data,'$.deposit') FROM quotes WHERE inquiry_ref=NEW.inquiry_ref ORDER BY id DESC LIMIT 1),150000) IS NOT COALESCE((SELECT amount FROM booking_refunds WHERE booking_code=OLD.booking_code),json_extract(OLD.confirm_doc,'$.deposit'),(SELECT json_extract(data,'$.deposit') FROM quotes WHERE inquiry_ref=OLD.inquiry_ref ORDER BY id DESC LIMIT 1),150000)
BEGIN
 UPDATE deposit_notifications SET status='review',error='예약 변경 · 최신 내용 확인 후 재안내가 필요합니다.',updated_at=datetime('now')
 WHERE booking_code=NEW.booking_code AND mode='live' AND kind IN ('payment','account') AND status IN ('queued','review')
 AND request_id IS NULL AND provider_mid IS NULL;
END;

-- No existing customer links or messages are generated by this migration.
CREATE TABLE IF NOT EXISTS booking_portal_links (
 booking_code TEXT PRIMARY KEY,
 token_hash TEXT NOT NULL UNIQUE,
 link_cipher TEXT NOT NULL,
 recipient_hash TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1,
 expires_at INTEGER NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS booking_portal_expiry ON booking_portal_links(expires_at);

-- 실제 이용료 입금·환불 기록. 반환 보증금은 별도 관리합니다.
CREATE TABLE IF NOT EXISTS booking_payment_entries (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 booking_code TEXT NOT NULL,
 request_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('receipt','refund')),
 amount INTEGER NOT NULL CHECK(amount>0),
 note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 UNIQUE(booking_code,request_id)
);
CREATE INDEX IF NOT EXISTS idx_booking_payment_entries ON booking_payment_entries(booking_code,id);

INSERT OR IGNORE INTO booking_payment_entries(booking_code,request_id,kind,amount,note,created_at)
 SELECT b.booking_code,'legacy-confirmation','receipt',MAX(0,CAST(json_extract(b.confirm_doc,'$.paid') AS INTEGER)-(SELECT COALESCE(SUM(MAX(0,o.price-MIN(o.price,COALESCE((SELECT SUM(r.amount) FROM payapp_refunds r WHERE r.oid=o.oid AND datetime(r.created_at)<=datetime(COALESCE(json_extract(b.confirm_doc,'$.updated_at'),json_extract(b.confirm_doc,'$.issued_at'),b.updated_at,b.created_at))),CASE WHEN o.status='refunded' AND datetime(o.updated_at)<=datetime(COALESCE(json_extract(b.confirm_doc,'$.updated_at'),json_extract(b.confirm_doc,'$.issued_at'),b.updated_at,b.created_at)) THEN o.price ELSE 0 END)))),0) FROM orders o WHERE o.booking_code=b.booking_code AND o.test=0 AND o.status IN ('paid','refunded') AND (o.paid_at IS NULL OR datetime(o.paid_at)<=datetime(COALESCE(json_extract(b.confirm_doc,'$.updated_at'),json_extract(b.confirm_doc,'$.issued_at'),b.updated_at,b.created_at))))),'기존 확정서의 받은 금액 이관',COALESCE(json_extract(b.confirm_doc,'$.updated_at'),b.created_at)
 FROM bookings b WHERE json_valid(b.confirm_doc) AND CAST(json_extract(b.confirm_doc,'$.paid') AS INTEGER)>0
 AND json_type(b.confirm_doc,'$.settlement') IS NULL AND NOT EXISTS(SELECT 1 FROM settings WHERE key='payment_legacy:'||b.booking_code)
 AND NOT EXISTS(SELECT 1 FROM booking_payment_entries e WHERE e.booking_code=b.booking_code)
 AND CAST(json_extract(b.confirm_doc,'$.paid') AS INTEGER)>(SELECT COALESCE(SUM(MAX(0,o.price-MIN(o.price,COALESCE((SELECT SUM(r.amount) FROM payapp_refunds r WHERE r.oid=o.oid AND datetime(r.created_at)<=datetime(COALESCE(json_extract(b.confirm_doc,'$.updated_at'),json_extract(b.confirm_doc,'$.issued_at'),b.updated_at,b.created_at))),CASE WHEN o.status='refunded' AND datetime(o.updated_at)<=datetime(COALESCE(json_extract(b.confirm_doc,'$.updated_at'),json_extract(b.confirm_doc,'$.issued_at'),b.updated_at,b.created_at)) THEN o.price ELSE 0 END)))),0) FROM orders o WHERE o.booking_code=b.booking_code AND o.test=0 AND o.status IN ('paid','refunded') AND (o.paid_at IS NULL OR datetime(o.paid_at)<=datetime(COALESCE(json_extract(b.confirm_doc,'$.updated_at'),json_extract(b.confirm_doc,'$.issued_at'),b.updated_at,b.created_at))));
INSERT OR IGNORE INTO settings(key,value,updated_at) SELECT 'payment_legacy:'||booking_code,'1',created_at FROM bookings WHERE json_valid(confirm_doc) AND json_type(confirm_doc,'$.settlement') IS NULL AND json_extract(confirm_doc,'$.paid') IS NOT NULL;

-- Corrections append history; original receipt/refund rows remain intact.
CREATE TABLE IF NOT EXISTS booking_payment_revisions (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 booking_code TEXT NOT NULL,
 entry_id INTEGER NOT NULL REFERENCES booking_payment_entries(id),
 request_id TEXT NOT NULL,
 previous_version INTEGER NOT NULL,
 action TEXT NOT NULL CHECK(action IN ('correct','void')),
 kind TEXT NOT NULL CHECK(kind IN ('receipt','refund')),
 amount INTEGER NOT NULL CHECK(amount>0),
 note TEXT NOT NULL DEFAULT '',
 reason TEXT NOT NULL,
 created_at TEXT NOT NULL,
 UNIQUE(booking_code,request_id),
 UNIQUE(entry_id,previous_version)
);
CREATE INDEX IF NOT EXISTS idx_payment_revisions_entry ON booking_payment_revisions(entry_id,id);
CREATE INDEX IF NOT EXISTS idx_payment_revisions_booking ON booking_payment_revisions(booking_code,id);
CREATE VIEW IF NOT EXISTS booking_payment_current AS
 SELECT e.id,e.booking_code,e.request_id,COALESCE(r.kind,e.kind) AS kind,
 COALESCE(r.amount,e.amount) AS amount,COALESCE(r.note,e.note) AS note,
 CASE WHEN r.action='void' THEN 'void' ELSE 'active' END AS state,
 COALESCE(r.id,0) AS version,e.created_at,COALESCE(r.created_at,e.created_at) AS updated_at,
 e.kind AS original_kind,e.amount AS original_amount,e.note AS original_note
 FROM booking_payment_entries e LEFT JOIN booking_payment_revisions r
 ON r.id=(SELECT MAX(latest.id) FROM booking_payment_revisions latest WHERE latest.entry_id=e.id);

-- Provider notices are deduplicated separately from effective refund accounting.
CREATE TABLE IF NOT EXISTS payapp_refund_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 event_key TEXT NOT NULL UNIQUE,
 oid TEXT NOT NULL,
 event_type TEXT NOT NULL CHECK(event_type IN ('baseline','partial','full')),
 original_no TEXT NOT NULL,
 refund_no TEXT NOT NULL,
 raw_amount INTEGER NOT NULL CHECK(raw_amount>=0),
 effective_amount INTEGER NOT NULL CHECK(effective_amount>=0),
 state_changed INTEGER NOT NULL DEFAULT 0,
 fingerprint TEXT NOT NULL,
 processing_token TEXT NOT NULL,
 provider_at TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payapp_refund_events_oid ON payapp_refund_events(oid,created_at,event_key);

CREATE TABLE IF NOT EXISTS booking_cancellation_revisions (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 booking_code TEXT NOT NULL,
 request_id TEXT NOT NULL,
 previous_version INTEGER NOT NULL,
 processing_token TEXT NOT NULL,
 terms TEXT NOT NULL CHECK(json_valid(terms)),
 created_at TEXT NOT NULL,
 UNIQUE(booking_code,request_id)
);
CREATE INDEX IF NOT EXISTS idx_cancellation_revisions_booking ON booking_cancellation_revisions(booking_code,id);
CREATE TABLE IF NOT EXISTS booking_cancellation_state (
 booking_code TEXT PRIMARY KEY,
 revision INTEGER NOT NULL,
 document TEXT CHECK(document IS NULL OR json_valid(document))
);

CREATE TABLE IF NOT EXISTS booking_reconfirmations (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 booking_code TEXT NOT NULL,
 request_id TEXT NOT NULL,
 signature TEXT NOT NULL,
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
 show_amount INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL,
 processing_token TEXT NOT NULL,
 UNIQUE(booking_code,request_id)
);
CREATE INDEX IF NOT EXISTS idx_booking_reconfirmations_code ON booking_reconfirmations(booking_code,id);

-- Payment notifications for staff are independent of customer Alimtalk settings.
CREATE TABLE IF NOT EXISTS admin_parking_payment_reads (
 oid TEXT PRIMARY KEY REFERENCES parking_orders(oid),
 read_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS parking_admin_sms (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 oid TEXT REFERENCES parking_orders(oid),
 receiver TEXT NOT NULL,
 mode TEXT NOT NULL DEFAULT 'live' CHECK(mode IN ('live','test')),
 event_key TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL DEFAULT 'queued',
 request_id TEXT UNIQUE,
 provider_mid TEXT,
 config_hash TEXT,
 error TEXT NOT NULL DEFAULT '',
 occurred_at TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS parking_admin_sms_queue ON parking_admin_sms(status,id);
CREATE TRIGGER IF NOT EXISTS parking_admin_sms_paid AFTER UPDATE OF status ON orders
WHEN NEW.status='paid' AND OLD.status IN ('created','pending') AND NEW.test=0
 AND EXISTS(SELECT 1 FROM parking_orders WHERE oid=NEW.oid)
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='parking_admin_alerts'),0)=1
BEGIN
 INSERT OR IGNORE INTO parking_admin_sms(oid,receiver,event_key,occurred_at,config_hash)
 SELECT NEW.oid,j.value,NEW.oid||':paid:'||j.value,COALESCE(NEW.paid_at,datetime('now')),json_extract(s.value,'$.hash')
 FROM settings s,json_each(s.value,'$.phones') j WHERE s.key='parking_admin_alerts';
END;

-- One bank receipt, split into rental income and a separately refundable deposit.
CREATE TABLE IF NOT EXISTS booking_combined_receipts (
 booking_code TEXT NOT NULL,
 request_id TEXT NOT NULL,
 total INTEGER NOT NULL CHECK(total>0),
 fee INTEGER NOT NULL CHECK(fee>0),
 deposit INTEGER NOT NULL CHECK(deposit>0 AND total=fee+deposit),
 note TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY(booking_code,request_id)
);

CREATE TABLE IF NOT EXISTS deposit_account_reminder_previews (
 id TEXT PRIMARY KEY,
 items TEXT NOT NULL,
 config_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 consumed_at TEXT,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS deposit_account_notice_lookup ON deposit_notifications(booking_code,kind,mode,id);
-- One payment can contain independent parking registrations for up to ten vehicles.
CREATE TABLE IF NOT EXISTS parking_batches (oid TEXT PRIMARY KEY REFERENCES orders(oid),token_hash TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS parking_orders_payment ON parking_orders(payment_oid,created_at);
CREATE TRIGGER IF NOT EXISTS parking_batch_paid AFTER UPDATE OF status ON orders
WHEN NEW.status='paid' AND OLD.status IN ('created','pending') AND EXISTS(SELECT 1 FROM parking_batches WHERE oid=NEW.oid)
BEGIN
 INSERT OR IGNORE INTO parking_notifications(oid,kind,event_key,occurred_at)
 SELECT p.oid,'paid',p.oid||':paid',COALESCE(NEW.paid_at,datetime('now')) FROM parking_orders p
 WHERE p.payment_oid=NEW.oid AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='parking_alimtalk'),0)=1;
 INSERT OR IGNORE INTO parking_admin_sms(oid,receiver,event_key,occurred_at,config_hash)
 SELECT p.oid,j.value,p.oid||':paid:'||j.value,COALESCE(NEW.paid_at,datetime('now')),json_extract(s.value,'$.hash')
 FROM parking_orders p,settings s,json_each(s.value,'$.phones') j WHERE p.payment_oid=NEW.oid AND NEW.test=0 AND s.key='parking_admin_alerts' AND json_extract(s.value,'$.enabled')=1;
END;
CREATE TRIGGER IF NOT EXISTS parking_batch_refund AFTER INSERT ON payapp_refunds
WHEN EXISTS(SELECT 1 FROM parking_batches WHERE oid=NEW.oid)
BEGIN
 UPDATE parking_orders SET status='issue',memo='통합 결제 취소 내역 확인 필요 · 등록 보류',updated_at=NEW.created_at
 WHERE payment_oid=NEW.oid AND status IN ('waiting','requested');
 INSERT OR IGNORE INTO parking_notifications(oid,kind,event_key,occurred_at,payload)
 SELECT p.oid,'refunded','refund:'||NEW.mul_no||':'||p.oid,NEW.created_at,json_object('refund_amount',p.vehicle_price,'refunded_amount',p.vehicle_price)
 FROM parking_orders p JOIN orders o ON o.oid=p.payment_oid WHERE p.payment_oid=NEW.oid
 AND (SELECT SUM(amount) FROM payapp_refunds WHERE oid=NEW.oid)>=o.price
 AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='parking_alimtalk'),0)=1;
END;

-- Service messages for new customer-facing transactions. Existing rows are not replayed.
CREATE TABLE IF NOT EXISTS transaction_notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 event_key TEXT NOT NULL,
 kind TEXT NOT NULL,
 audience TEXT NOT NULL CHECK(audience IN ('customer','admin')),
 ref TEXT NOT NULL,
 booking_code TEXT,
 receiver TEXT NOT NULL,
 amount INTEGER,
 status TEXT NOT NULL DEFAULT 'queued',
 request_id TEXT UNIQUE,
 provider_mid TEXT,
 booking_snapshot TEXT,
 error TEXT NOT NULL DEFAULT '',
 occurred_at TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(event_key,audience,receiver)
);
CREATE INDEX IF NOT EXISTS transaction_notification_queue ON transaction_notifications(status,id);

CREATE TRIGGER IF NOT EXISTS transaction_notify_staff AFTER INSERT ON transaction_notifications
WHEN NEW.audience='customer' AND NEW.kind IN ('inquiry','reservation_request','payment_review')
BEGIN
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,booking_code,receiver,amount,occurred_at)
 SELECT NEW.event_key,NEW.kind,'admin',NEW.ref,NEW.booking_code,COALESCE(j.value,''),NEW.amount,NEW.occurred_at
 FROM (SELECT 1) seed LEFT JOIN json_each((SELECT CASE WHEN json_valid(value) THEN value END
   FROM settings WHERE key='parking_admin_alerts'),'$.phones') j ON 1=1;
END;

CREATE TRIGGER IF NOT EXISTS transaction_notify_inquiry AFTER INSERT ON inquiries
WHEN NEW.status='문의 접수'
BEGIN
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,receiver,occurred_at)
 VALUES('inquiry:'||NEW.ref,CASE WHEN json_valid(NEW.data) AND json_extract(NEW.data,'$.reserve') THEN 'reservation_request' ELSE 'inquiry' END,
 'customer',NEW.ref,COALESCE(NEW.phone,''),NEW.created_at);
END;

CREATE TRIGGER IF NOT EXISTS transaction_notify_payment_review AFTER UPDATE OF status ON orders
WHEN NEW.status='paid' AND OLD.status IN ('created','pending') AND NEW.test=0
 AND EXISTS(SELECT 1 FROM bookings WHERE booking_code=NEW.booking_code AND status='payment_review')
BEGIN
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,booking_code,receiver,amount,occurred_at)
 VALUES('review:'||NEW.oid,'payment_review','customer',NEW.oid,NEW.booking_code,COALESCE(NEW.buyer_phone,''),NEW.price,COALESCE(NEW.paid_at,datetime('now')));
END;

CREATE TRIGGER IF NOT EXISTS transaction_notify_cancel AFTER UPDATE OF status ON bookings
WHEN NEW.space_id<>'food-only' AND NEW.status='cancelled' AND OLD.status IN ('confirmed','completed','payment_review')
BEGIN
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,booking_code,receiver,occurred_at)
 SELECT 'cancel:'||NEW.booking_code||':'||COALESCE(MAX(id),0),'booking_cancelled','customer',
 NEW.booking_code,NEW.booking_code,COALESCE(NEW.phone,''),COALESCE(NEW.updated_at,datetime('now'))
 FROM booking_reconfirmations WHERE booking_code=NEW.booking_code;
END;

CREATE TRIGGER IF NOT EXISTS transaction_notify_manual_refund AFTER INSERT ON booking_payment_entries
WHEN NOT EXISTS(SELECT 1 FROM bookings WHERE booking_code=NEW.booking_code AND space_id='food-only') AND NEW.kind='refund' AND NEW.amount>0
BEGIN
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,booking_code,receiver,amount,occurred_at)
 SELECT 'manual-refund:'||NEW.id,'rental_refund','customer',b.booking_code,b.booking_code,COALESCE(b.phone,''),NEW.amount,NEW.created_at
 FROM bookings b WHERE b.booking_code=NEW.booking_code;
END;

CREATE TRIGGER IF NOT EXISTS transaction_notify_online_refund AFTER INSERT ON payapp_refunds
WHEN NEW.amount>0
BEGIN
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,receiver,amount,occurred_at)
 SELECT 'online-refund:'||NEW.mul_no,
 CASE WHEN o.product_id='parking-batch' THEN 'parking_partial_refund' ELSE 'rental_refund' END,
 'customer',o.oid,COALESCE(o.buyer_phone,''),NEW.amount,NEW.created_at
 FROM orders o WHERE o.oid=NEW.oid AND o.test=0 AND (
   o.product_id NOT LIKE 'parking-%' OR
   (o.product_id='parking-batch' AND (SELECT SUM(amount) FROM payapp_refunds WHERE oid=NEW.oid)<o.price)
 );
END;

-- ===== 입점 호스트 플랫폼 (2026-11-12) — 호스트 계정 · 입점 공간 · 사진 · 예약 · 본사 부가서비스 · 행사 지원 · 통계 · 이용료 =====
CREATE TABLE IF NOT EXISTS hosts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,                -- 호스트 번호 H-YYMM-XXXX
  email TEXT NOT NULL UNIQUE,               -- 로그인 이메일 (소문자)
  pw_hash TEXT NOT NULL,                    -- PBKDF2 (원문 저장 안 함)
  name TEXT NOT NULL,                       -- 담당자 이름
  phone TEXT NOT NULL,
  company TEXT, biz_no TEXT,                -- 상호 · 사업자등록번호 (선택)
  status TEXT NOT NULL DEFAULT 'active',    -- active | blocked | left
  settings TEXT NOT NULL DEFAULT '{}',      -- 알림 받을 연락처 등 JSON
  memo TEXT,                                -- 본사 메모
  created_at TEXT NOT NULL, updated_at TEXT, last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS host_sessions (
  token_hash TEXT PRIMARY KEY, host_id INTEGER NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_host_sessions_host ON host_sessions(host_id);
CREATE TABLE IF NOT EXISTS host_spaces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- 공간 번호 SP-YYMM-XXXX
  host_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',     -- draft 작성 중 | review 심사 대기 | fix 보완 요청 | live 공개 중 | paused 일시 중지(호스트) | hidden 숨김(본사) | rejected 반려
  name TEXT NOT NULL,
  region TEXT NOT NULL,                     -- seoul | incheon | gyeonggi | etc
  address TEXT,
  capacity INTEGER, area INTEGER,           -- 최대 인원 · 면적(평)
  tier TEXT,                                -- mega 초대형(100명·100평 이상) | large 대형(50명·50평 이상)
  types TEXT,                               -- 공간 유형 JSON 배열 (최대 5)
  price_from INTEGER,                       -- 목록에 보여 줄 최저 금액 (없으면 견적 문의)
  data TEXT NOT NULL,                       -- 소개·요금·옵션·시설·규정·연락 채널·결제 방법·사업자 정보 JSON
  free_until TEXT, paid_until TEXT,         -- 무료 등록 종료일 · 이용료 납부 종료일 (둘 중 늦은 날까지 공개)
  plan TEXT,                                -- 마지막으로 적용한 이용료 플랜
  boost INTEGER NOT NULL DEFAULT 0,         -- 목록 순서 가중치 (본사 설정)
  review_note TEXT, memo TEXT,              -- 호스트에게 보이는 심사 메모 · 본사 내부 메모
  submitted_at TEXT, approved_at TEXT, created_at TEXT NOT NULL, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_host_spaces_host ON host_spaces(host_id);
CREATE INDEX IF NOT EXISTS idx_host_spaces_live ON host_spaces(status, region);
CREATE TABLE IF NOT EXISTS host_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pid TEXT NOT NULL UNIQUE,                 -- 사진 주소에 쓰는 무작위 값
  space_ref TEXT NOT NULL, host_id INTEGER NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL, bytes INTEGER, w INTEGER, h INTEGER,
  body TEXT NOT NULL,                       -- 본문 (base64 · 브라우저에서 줄여서 올림)
  thumb TEXT,                               -- 목록용 작은 사진 (base64)
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_host_photos_space ON host_photos(space_ref, sort);
CREATE TABLE IF NOT EXISTS host_blocks (    -- 호스트가 닫아 둔 날짜
  space_ref TEXT NOT NULL, day TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL,
  PRIMARY KEY (space_ref, day)
);
CREATE TABLE IF NOT EXISTS host_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,                -- 예약번호 HB-YYMM-XXXX
  space_ref TEXT NOT NULL, host_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',       -- new 새 문의 | quoted 견적 안내 | pending 예약 대기 | confirmed 예약 확정 | done 이용 완료 | cancelled 취소 | declined 진행 불가
  source TEXT NOT NULL DEFAULT 'web',       -- web 홈페이지 | host 호스트가 직접 등록 (전화·카톡·현장 예약)
  name TEXT NOT NULL, phone TEXT NOT NULL, phone_last4 TEXT, email TEXT,
  event_date TEXT, start_time TEXT, end_time TEXT, people INTEGER,
  amount INTEGER,                           -- 견적·확정 금액
  paid INTEGER NOT NULL DEFAULT 0,          -- 호스트가 기록한 받은 금액 합계
  data TEXT NOT NULL,                       -- 요청 내용·예상 금액·견적·결제 기록·주고받은 메시지 JSON
  created_at TEXT NOT NULL, updated_at TEXT, confirmed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_host_bookings_host ON host_bookings(host_id, status);
CREATE INDEX IF NOT EXISTS idx_host_bookings_space ON host_bookings(space_ref, event_date);
CREATE TABLE IF NOT EXISTS hq_addons (      -- 본사 부가서비스 요청 (입점 공간 예약·행사 지원에서 들어옴)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- AO-YYMM-XXXX
  booking_code TEXT, planning_ref TEXT, space_ref TEXT,
  service TEXT NOT NULL,                    -- buffet | catering | cocktail | mc | manager | design
  status TEXT NOT NULL DEFAULT 'new',       -- new 접수 | talking 안내 중 | confirmed 확정 | done 완료 | cancelled 취소
  amount INTEGER,
  data TEXT NOT NULL,                       -- 고객·일정·요청 메모 JSON
  memo TEXT,
  created_at TEXT NOT NULL, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_hq_addons_status ON hq_addons(status, created_at);
CREATE INDEX IF NOT EXISTS idx_hq_addons_booking ON hq_addons(booking_code);
CREATE TABLE IF NOT EXISTS planning_requests (  -- 행사 지원 요청 (메가스팟에 맡겨 주세요)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- PL-YYMM-XXXX
  status TEXT NOT NULL DEFAULT 'new',       -- new 접수 | planning 기획 중 | proposed 제안 발송 | won 진행 확정 | done 완료 | closed 종료
  name TEXT NOT NULL, phone TEXT NOT NULL, phone_last4 TEXT, email TEXT,
  event_date TEXT, people INTEGER, budget_pp INTEGER, region TEXT,
  data TEXT NOT NULL,                       -- 행사 종류·필요한 항목·요청 내용 JSON
  proposal TEXT,                            -- 본사 제안 요약 JSON (고객 조회 화면에 표시)
  memo TEXT,
  created_at TEXT NOT NULL, updated_at TEXT,
  brief TEXT,                               -- 행사 브리프 답 JSON {answers, updated_at} (2026-12-15)
  work TEXT                                 -- 진행 기록 JSON: 견적(quote)·준비 일정 완료(tasks)·담당자·연락 시각·고객 결정(accepted) (2026-12-15)
);
CREATE INDEX IF NOT EXISTS idx_planning_status ON planning_requests(status, created_at);
CREATE TABLE IF NOT EXISTS planning_messages (  -- 행사 준비 요청에서 고객과 담당자가 주고받은 글 (수정 요청·전달 사항·답글, 2026-12-15)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL,                        -- PL-YYMM-XXXX
  who TEXT NOT NULL,                        -- customer | team
  kind TEXT NOT NULL DEFAULT 'note',        -- note 전달 사항 | change 수정 요청 | accept 진행 결정
  body TEXT NOT NULL,
  read_at TEXT,                             -- 고객 글을 담당자가 확인한 시각
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_planning_messages_ref ON planning_messages(ref, id);
CREATE TABLE IF NOT EXISTS host_stats (     -- 공간별·날짜별 노출·조회·연락·문의 수
  space_ref TEXT NOT NULL, day TEXT NOT NULL,
  imp INTEGER NOT NULL DEFAULT 0, view INTEGER NOT NULL DEFAULT 0, contact INTEGER NOT NULL DEFAULT 0,
  sns INTEGER NOT NULL DEFAULT 0, fav INTEGER NOT NULL DEFAULT 0, inquiry INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (space_ref, day)
);
CREATE TABLE IF NOT EXISTS host_billing (   -- 입점 이용료 신청·납부
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- BL-YYMM-XXXX
  host_id INTEGER NOT NULL, space_ref TEXT NOT NULL,
  plan TEXT NOT NULL, months INTEGER NOT NULL, amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested', -- requested 결제 대기 | paid 결제 완료 | refunded 해지·환불 | cancelled 취소 (amount = 부가세 포함 합계)
  period_from TEXT, period_to TEXT,
  data TEXT,                                -- 세금계산서 요청 등 JSON
  created_at TEXT NOT NULL, paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_host_billing_space ON host_billing(space_ref, status);

-- Optional second Alimtalk recipient, managed only in admin; no public identity changes.
CREATE TABLE IF NOT EXISTS booking_contacts (
 booking_code TEXT PRIMARY KEY REFERENCES bookings(booking_code),
 phone2 TEXT NOT NULL DEFAULT '',
 updated_at TEXT NOT NULL
);

-- Independent operator checklist; never writes payment amounts or sends notifications.
CREATE TABLE IF NOT EXISTS reservation_payment_checks (
 target_type TEXT NOT NULL CHECK(target_type IN ('booking','inquiry')),
 target_ref TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('unpaid','reservation_paid','balance_paid','fully_paid')),
 version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(target_type,target_ref)
);
CREATE TRIGGER IF NOT EXISTS reservation_payment_inherit AFTER INSERT ON bookings WHEN NEW.inquiry_ref IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO reservation_payment_checks(target_type,target_ref,status,version,updated_at)
 SELECT 'booking',NEW.booking_code,status,1,updated_at FROM reservation_payment_checks WHERE target_type='inquiry' AND target_ref=NEW.inquiry_ref;
END;
CREATE TABLE IF NOT EXISTS host_billing_pay (   -- 입점 이용료 결제(페이앱·계좌이체)와 중도 해지 환불 기록 — host_billing 한 줄에 한 줄
  ref TEXT PRIMARY KEY,                     -- host_billing.ref
  method TEXT NOT NULL DEFAULT 'online',    -- online 온라인 결제(페이앱) | bank 계좌이체
  supply INTEGER, vat INTEGER,              -- 공급가액 · 부가세 (host_billing.amount = 합계)
  nonce TEXT, reqs TEXT, payurl TEXT, requested_at TEXT,   -- 결제 요청 확인값 · 요청해 받은 거래번호 목록(JSON) · 결제창 주소 · 요청 시각
  mul_no TEXT, pay_type TEXT, pg_state TEXT,               -- 결제된 거래번호 · 결제수단 · pending(입금 대기) | paid
  merchant_userid TEXT,                     -- 결제 요청/승인 계정, NULL은 기존 PAYAPP_USERID
  pg_refunded INTEGER NOT NULL DEFAULT 0, refund_nos TEXT, -- 페이앱이 통보한 취소 합계 · 반영한 부분 취소 번호(JSON)
  cancel_status TEXT,                       -- requested 해지 신청 | done 환불 완료 | withdrawn 신청 철회
  cancel_base TEXT, cancel_calc TEXT, cancel_reason TEXT, cancel_requested_at TEXT,   -- 해지 기준일 · 환불 계산 내역(JSON)
  refund_amount INTEGER, refunded_at TEXT, refund_memo TEXT,
  alert TEXT,                               -- 운영팀 확인이 필요한 일 (중복 결제 등)
  updated_at TEXT
);
-- 계정 전환 전후의 요청을 개별 보존합니다. nonce는 API 호출 전에 저장합니다.
CREATE TABLE IF NOT EXISTS host_billing_pay_requests (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL,
  merchant_userid TEXT NOT NULL,
  nonce TEXT NOT NULL,
  mul_no TEXT,
  status TEXT NOT NULL DEFAULT 'requesting', -- requesting | requested | pending | legacy | paid | cancelled | rejected
  created_at TEXT NOT NULL,
  UNIQUE(merchant_userid, mul_no)
);
CREATE INDEX IF NOT EXISTS idx_host_billing_pay_requests_ref ON host_billing_pay_requests(ref);
CREATE UNIQUE INDEX IF NOT EXISTS idx_host_billing_pay_requests_open ON host_billing_pay_requests(ref) WHERE status IN ('requesting','requested','pending');

CREATE TABLE IF NOT EXISTS host_notifications (   -- 호스트 문자 알림 (새 문의·견적 수락·입금 알림·취소·고객 메시지·심사 결과·이용료)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_id INTEGER NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL,
  event_key TEXT NOT NULL UNIQUE,           -- 같은 일은 한 번만 보냅니다
  receiver TEXT NOT NULL, msg TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',    -- queued | sending | accepted 발송 | failed | unknown 확인 필요 | held 발송 꺼짐 | skipped 한도 초과
  error TEXT, request_id TEXT, provider_mid TEXT,
  created_at TEXT NOT NULL, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_host_notifications_host ON host_notifications(host_id, created_at);
CREATE TABLE IF NOT EXISTS member_hosts (   -- 메가스팟 회원 계정 ↔ 호스트 계정 연결 (회원 로그인 → 호스트 전환)
  member_id INTEGER PRIMARY KEY,            -- members.id
  host_id INTEGER NOT NULL UNIQUE,          -- hosts.id
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS host_customers (   -- 호스트가 남긴 고객 메모·표시 (고객은 휴대폰 번호 숫자로 묶습니다 · 2026-11-13)
  host_id INTEGER NOT NULL,
  phone_key TEXT NOT NULL,                  -- 휴대폰 번호 숫자만
  memo TEXT,
  tags TEXT,                                -- JSON 배열: regular 단골 · corp 기업·단체 · followup 다시 연락 · caution 주의 필요
  updated_at TEXT NOT NULL,
  PRIMARY KEY (host_id, phone_key)
);
CREATE TABLE IF NOT EXISTS member_notes (    -- 관리자 '회원 관리'의 회원별 메모·표시 (회원에게 보이지 않음 · 2026-11-14)
  member_id INTEGER PRIMARY KEY, memo TEXT, tags TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS member_consent_log (   -- 마케팅 수신 동의 바뀐 기록 (수신거부 링크·관리자)
  id INTEGER PRIMARY KEY AUTOINCREMENT, member_id INTEGER NOT NULL, value INTEGER NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_member_consent_member ON member_consent_log(member_id);
CREATE TABLE IF NOT EXISTS member_campaigns (   -- 회원에게 보낸 문자·알림톡·이메일 (한 번 보내기 = 한 줄)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- MC-YYMM-XXXX
  channel TEXT NOT NULL,                    -- sms 문자 | kakao 알림톡 | email 이메일
  purpose TEXT NOT NULL,                    -- info 정보성 안내 | ad 광고성 (마케팅 수신 동의 회원만)
  subject TEXT, body TEXT NOT NULL,         -- 관리자가 쓴 제목·내용 ({이름} 은 회원 이름으로 바뀜)
  status TEXT NOT NULL DEFAULT 'ready',     -- ready 보낼 준비 | sending 보내는 중 | done 끝 | stopped 멈춤
  total INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, unknown INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL DEFAULT '{}',          -- 대상 조건·제외 수 JSON
  created_at TEXT NOT NULL, updated_at TEXT, finished_at TEXT
);
CREATE TABLE IF NOT EXISTS member_campaign_targets (   -- 받는 회원별 결과
  campaign_id INTEGER NOT NULL, member_id INTEGER NOT NULL,
  receiver TEXT NOT NULL,                   -- 휴대폰(숫자만) 또는 이메일
  status TEXT NOT NULL DEFAULT 'queued',    -- queued 대기 | sending 보내는 중 | sent 접수 | failed 실패 | unknown 확인 필요 | skipped 보내기 전 제외
  error TEXT, provider_id TEXT, updated_at TEXT,
  PRIMARY KEY (campaign_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_member_campaign_targets_member ON member_campaign_targets(member_id);
CREATE TABLE IF NOT EXISTS host_assist (    -- 공간 등록 대행 요청 (호스트가 자료를 보내면 본사가 공간 정보를 대신 채움 · 2026-11-14)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                 -- 요청 번호 AS-YYMM-XXXX
  host_id INTEGER NOT NULL,
  space_ref TEXT,                           -- 맡긴 공간 (새 공간이면 비어 있다가 본사가 만든 뒤 연결)
  status TEXT NOT NULL DEFAULT 'new',       -- new 접수 | checking 자료 확인 | working 등록 작업 중 | confirm 호스트 확인 요청 | done 완료 | cancelled 취소
  name TEXT NOT NULL,                       -- 공간 이름
  data TEXT NOT NULL DEFAULT '{}',          -- 위치·참고 주소·전할 말·연락 번호·편한 시간·동의 시각·진행 기록 JSON
  hq_message TEXT,                          -- 호스트센터에 보이는 본사 메시지
  memo TEXT,                                -- 본사 내부 메모
  created_at TEXT NOT NULL, updated_at TEXT, done_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_host_assist_host ON host_assist(host_id, status);
CREATE TABLE IF NOT EXISTS host_assist_files (   -- 등록 대행 요청에 붙인 자료 (본문은 host_assist_chunks · 끝난 지 90일 뒤 삭제)
  fid TEXT PRIMARY KEY, req_ref TEXT NOT NULL, host_id INTEGER NOT NULL,
  name TEXT NOT NULL, mime TEXT, size INTEGER NOT NULL, chunks INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_host_assist_files_req ON host_assist_files(req_ref);
CREATE TABLE IF NOT EXISTS host_assist_chunks (  -- 파일 본문 조각 (900KB씩 base64)
  fid TEXT NOT NULL, idx INTEGER NOT NULL, body TEXT NOT NULL,
  PRIMARY KEY (fid, idx)
);
CREATE TABLE IF NOT EXISTS host_assist_sessions (   -- 본사가 호스트 대신 호스트센터를 연 로그인 (host_sessions 와 같은 토큰 · 4시간 · 공간 정보 화면만)
  token_hash TEXT PRIMARY KEY, req_ref TEXT NOT NULL, host_id INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS web_hits (       -- 홈페이지 방문 통계 · 페이지 조회 1건 = 1줄 (이름·연락처·IP는 저장하지 않음 · 13개월 뒤 삭제 · 2026-11-14)
  pid TEXT PRIMARY KEY,                     -- 페이지 조회 번호 (브라우저가 만든 무작위 값)
  day TEXT NOT NULL,                        -- 한국 날짜 YYYY-MM-DD
  hour INTEGER,                             -- 한국 시각 0~23
  vid TEXT NOT NULL,                        -- 방문자 번호 (브라우저에 저장한 무작위 값 · ms_stat)
  sid TEXT NOT NULL,                        -- 방문(세션) 번호 · 30분 넘게 움직임이 없으면 새로 만듦
  path TEXT NOT NULL,                       -- 페이지 주소 (? 뒤 값은 빼고 저장)
  title TEXT,
  src TEXT, ref_host TEXT,                  -- 방문의 첫 페이지만: 들어온 경로 분류(naver·google·direct …) · 이전 사이트 도메인
  device TEXT,                              -- mobile | tablet | desktop
  new_visitor INTEGER NOT NULL DEFAULT 0,   -- 이 브라우저의 첫 방문이면 1
  dwell INTEGER,                            -- 머문 시간(초) · 화면을 보고 있던 시간만, 최대 30분
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_web_hits_day ON web_hits(day);
CREATE TABLE IF NOT EXISTS web_clicks (     -- 홈페이지 링크 클릭 수 (날짜·페이지·링크별 합계)
  day TEXT NOT NULL, path TEXT NOT NULL,
  kind TEXT NOT NULL,                       -- tel 전화 · sms 문자 · mail 이메일 · kakao 카카오톡 · inquiry 예약·문의 페이지 · file 소개서 · external 다른 사이트 · internal 홈페이지 안
  target TEXT NOT NULL,                     -- 링크 주소 (전화·문자·이메일은 종류만)
  label TEXT,                               -- 링크 글자 (최대 40자)
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path, kind, target)
);

CREATE TABLE IF NOT EXISTS community_posts (   -- 커뮤니티 글: 모임 소개 게시판 · 자유게시판 (2026-11-17)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,                  -- 글번호 CG-YYMM-XXXX(모임 소개) · CF-YYMM-XXXX(자유게시판)
  board TEXT NOT NULL,                       -- group 모임 소개 | free 자유게시판
  status TEXT NOT NULL DEFAULT 'pending',    -- draft 임시 저장(운영팀) | pending 검토 대기 | published 게시 | hidden 숨김 | rejected 반려 | deleted 삭제
  category TEXT,
  title TEXT NOT NULL,                       -- 모임 소개는 모임 이름
  member_id INTEGER,                         -- 쓴 회원 (운영팀 글은 비움)
  author TEXT NOT NULL,                      -- 화면에 보이는 이름(별명)
  official INTEGER NOT NULL DEFAULT 0,       -- 1 = 메가스팟 운영팀 글
  pinned INTEGER NOT NULL DEFAULT 0,         -- 1 = 목록 맨 위 고정(공지)
  featured INTEGER NOT NULL DEFAULT 0,       -- 1 = 추천 모임
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0,       -- 공개된 댓글 수
  reports INTEGER NOT NULL DEFAULT 0,        -- 처리하지 않은 신고 수
  data TEXT NOT NULL,                        -- 본문·한 줄 소개·참여 링크·문의처·대표 이미지·운영 메모 (JSON)
  publish_at TEXT,                           -- 게시 시각 (지금보다 뒤면 예약 게시)
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_community_posts_board ON community_posts(board, status, publish_at);
CREATE INDEX IF NOT EXISTS idx_community_posts_member ON community_posts(member_id, created_at);
CREATE TABLE IF NOT EXISTS community_photos (   -- 커뮤니티 모임 사진 (2026-11-23) · 글에 붙기 전에는 post_ref 가 비어 있고 24시간 뒤 지움
  id TEXT PRIMARY KEY,                       -- 사진 번호 (무작위 22자) · /api/community/photo/<번호>
  member_id INTEGER,                         -- 올린 회원
  post_ref TEXT,                             -- 붙은 글 CG-… (비어 있으면 아직 임시)
  sort INTEGER NOT NULL DEFAULT 0,           -- 글 안 순서 (1 = 대표 사진)
  mime TEXT NOT NULL,                        -- image/jpeg · image/png · image/webp
  thumb_mime TEXT,                           -- 목록용 작은 사진 형식
  bytes INTEGER,                             -- 원본(줄인 사진) 크기
  w INTEGER, h INTEGER,                      -- 가로·세로 픽셀
  store TEXT NOT NULL DEFAULT 'd1',          -- d1 = 아래 body·thumb 에 담음 · r2 = R2 버킷(MEDIA)에 담음
  body TEXT,                                 -- 사진 (base64, d1 일 때만)
  thumb TEXT,                                -- 목록용 작은 사진 (base64, d1 일 때만)
  created_at TEXT NOT NULL,
  attached_at TEXT                           -- 글에 처음 붙은 시각
);
CREATE INDEX IF NOT EXISTS idx_community_photos_post ON community_photos(post_ref, sort);
CREATE INDEX IF NOT EXISTS idx_community_photos_member ON community_photos(member_id, post_ref, created_at);
CREATE TABLE IF NOT EXISTS community_comments (   -- 커뮤니티 댓글
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_ref TEXT NOT NULL,
  member_id INTEGER,                         -- 운영팀 댓글은 비움
  author TEXT NOT NULL,
  official INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published',  -- published 게시 | hidden 숨김 | deleted 삭제
  reports INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_community_comments_post ON community_comments(post_ref, created_at);
CREATE TABLE IF NOT EXISTS community_reactions (   -- 공감 (회원 한 명이 글 하나에 한 번)
  post_ref TEXT NOT NULL,
  member_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_ref, member_id)
);
CREATE TABLE IF NOT EXISTS community_reports (   -- 글·댓글 신고 (회원 한 명이 같은 대상에 한 번)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_ref TEXT NOT NULL,
  comment_id INTEGER NOT NULL DEFAULT 0,     -- 0 = 글 신고, 그 밖에는 댓글 번호
  member_id INTEGER NOT NULL,
  reason TEXT NOT NULL,                      -- spam 광고·도배 | scam 사기·금전 요구 | abuse 욕설·비방 | privacy 개인정보 노출 | illegal 불법·유해 | etc 기타
  detail TEXT,
  status TEXT NOT NULL DEFAULT 'new',        -- new 새 신고 | done 조치함 | dismissed 문제 없음
  created_at TEXT NOT NULL,
  handled_at TEXT,
  UNIQUE (post_ref, comment_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_community_reports_status ON community_reports(status, created_at);

CREATE TABLE IF NOT EXISTS invites (   -- 모임 키트 초대장: 예약 1건에 1장 (2026-11-21) · 행사일로부터 90일 뒤 자동 삭제
  id TEXT PRIMARY KEY,                 -- IV-YYMM-XXXX
  code TEXT NOT NULL UNIQUE,           -- 참석자용 주소 /invite/?c=코드 (추측하기 어려운 무작위 값)
  booking_code TEXT NOT NULL UNIQUE,   -- 연결된 확정 예약 (일시·공간은 예약에서 다시 읽음)
  space_id TEXT NOT NULL,
  event_date TEXT NOT NULL,            -- 이용일 (보관 기간 계산용)
  data TEXT NOT NULL,                  -- 행사 이름·주최 표시명·인사말·식순·공지·문의처·응답 설정 JSON
  play TEXT,                           -- 웰컴 스크린·게임·추첨 준비 내용 JSON
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_invites_date ON invites(event_date);
CREATE TABLE IF NOT EXISTS invite_rsvps (   -- 초대장 참석 응답 · 행사일로부터 30일 뒤 자동 삭제 (휴대폰 번호는 받지 않음)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invite_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,            -- 응답한 브라우저가 보관하는 무작위 키의 해시 (내 응답 고치기용)
  name TEXT NOT NULL,
  status TEXT NOT NULL,                -- yes 참석 | maybe 미정 | no 불참
  party INTEGER NOT NULL DEFAULT 1,    -- 본인 포함 인원
  cars INTEGER NOT NULL DEFAULT 0,     -- 가져오는 차량 수
  answer TEXT,                         -- 주최자 질문 답변
  created_at TEXT NOT NULL,
  updated_at TEXT,
  UNIQUE(invite_id, token_hash)
);
CREATE INDEX IF NOT EXISTS idx_invite_rsvps ON invite_rsvps(invite_id, status, created_at);
CREATE TABLE IF NOT EXISTS invite_messages (   -- 초대장 카카오톡(알림톡) 보낸 기록 (2026-11-24) · 초대장을 지울 때 함께 지움 · 받는 번호는 가운데를 가려 저장
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invite_id TEXT,                      -- 운영자 시험 발송은 비어 있음
  booking_code TEXT,
  receiver_mask TEXT NOT NULL,         -- 010-****-1234
  receiver_hash TEXT NOT NULL,         -- 같은 번호로 여러 번 보냈는지 확인용 해시
  actor TEXT NOT NULL,                 -- customer 고객이 직접 | host 주최자 관리 화면 | admin 관리자 | test 운영자 시험
  status TEXT NOT NULL,                -- sending | accepted 알리고 접수 | failed | unknown 결과 확인 필요
  provider_mid TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invite_messages ON invite_messages(invite_id, created_at);
CREATE TABLE IF NOT EXISTS rental_contracts (   -- 공간대관 계약서 (2026-11-24) · 서명 완료는 이용일로부터 5년, 서명 전·취소는 1년 뒤 지움
  id TEXT PRIMARY KEY,                 -- RC-YYMM-XXXX
  booking_code TEXT,                   -- 연결된 예약 (문의만 있을 때는 비어 있음)
  inquiry_ref TEXT,                    -- 연결된 문의
  status TEXT NOT NULL DEFAULT 'ready',-- ready 서명 대기 | signed 서명 완료 | void 취소
  link_ver INTEGER NOT NULL DEFAULT 1, -- 링크를 다시 만들면 1 올라가 예전 링크가 막힘 (링크 열쇠는 계약 번호·차수로 만든 서명값이라 저장하지 않음)
  data TEXT NOT NULL,                  -- 관리자가 채운 계약 내용 JSON (대관자 정보 기본값 · 대관 내용 · 대관료 · 특약 · 운영자 정보)
  renter TEXT,                         -- 대관자가 서명하며 확인한 대관자 정보 JSON
  signature TEXT,                      -- 대관자 서명 그림 (PNG data URL)
  signer TEXT,                         -- 서명한 사람 이름
  signed_at TEXT,
  signed_ip TEXT,                      -- 서명할 때 접속 IP (전자서명 기록)
  signed_ua TEXT,                      -- 서명할 때 브라우저 정보
  doc_hash TEXT,                       -- 서명 시점 계약 내용의 SHA-256 (문서 확인값)
  terms_version TEXT,                  -- 계약 조항 판
  event_date TEXT,                     -- 이용일 (보관 기간 · 정렬)
  viewed_at TEXT,                      -- 대관자가 처음 연 시각
  sent_at TEXT,                        -- 처음 보낸 시각
  operator_seal TEXT,                  -- 서명 순간의 운영자 도장 (PNG data URL · 2026-12-01)
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_rental_contracts_booking ON rental_contracts(booking_code, status);
CREATE INDEX IF NOT EXISTS idx_rental_contracts_status ON rental_contracts(status, event_date);
CREATE TABLE IF NOT EXISTS contract_messages (   -- 계약서 카카오톡(알림톡) 보낸 기록 (2026-11-24) · 계약서와 함께 지움 · 받는 번호는 가운데를 가려 저장
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contract_id TEXT,                    -- 운영자 시험 발송은 비어 있음
  booking_code TEXT,
  receiver_mask TEXT NOT NULL,
  receiver_hash TEXT NOT NULL,
  actor TEXT NOT NULL,                 -- admin 관리자 | test 운영자 시험
  status TEXT NOT NULL,                -- sending | accepted 알리고 접수 | failed | unknown 결과 확인 필요
  provider_mid TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contract_messages ON contract_messages(contract_id, created_at);
CREATE TABLE IF NOT EXISTS visit_messages (   -- 사전답사 신청 고객과 운영팀이 주고받은 글 (2026-11-25) · site_visits.id 와 연결
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id INTEGER NOT NULL,
  sender TEXT NOT NULL,                -- customer 고객 | admin 운영팀
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT                         -- 상대가 읽은 시각
);
CREATE INDEX IF NOT EXISTS idx_visit_messages ON visit_messages(visit_id, id);
CREATE TABLE IF NOT EXISTS member_booking_links (   -- 회원이 이용일·예약번호와 휴대폰 뒷자리로 직접 연결한 예약 (2026-11-25) · 예약 자료는 바꾸지 않음
  member_id INTEGER NOT NULL,
  booking_code TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (member_id, booking_code)
);
CREATE TABLE IF NOT EXISTS member_social (   -- 간편 로그인 연결 (카카오) (2026-11-25)
  provider TEXT NOT NULL,              -- kakao
  sub TEXT NOT NULL,                   -- 제공자 회원 번호
  member_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, sub)
);
CREATE INDEX IF NOT EXISTS idx_member_social_member ON member_social(member_id);
CREATE TABLE IF NOT EXISTS auth_tokens (   -- 비밀번호 재설정 링크 · 간편 로그인 가입 마무리 (한 번 쓰면 끝, 해시만 저장) (2026-11-25)
  token_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                  -- reset 비밀번호 재설정 | social 간편 로그인 가입 마무리
  member_id INTEGER,
  data TEXT NOT NULL DEFAULT '{}',
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS proof_requests (   -- 예약 고객의 증빙 요청 (세금계산서·현금영수증·견적서 등) (2026-11-25)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,            -- PR-YYMM-XXXX
  booking_code TEXT NOT NULL,
  kind TEXT NOT NULL,                  -- tax_invoice 세금계산서 | cash_receipt 현금영수증 | card_slip 카드 영수증 | quote 견적서·거래명세서 | other 기타
  data TEXT NOT NULL DEFAULT '{}',     -- 사업자등록번호·상호·받을 이메일·현금영수증 번호·요청 내용
  status TEXT NOT NULL DEFAULT 'requested',   -- requested 접수 | done 처리 완료 | cancelled 취소
  admin_note TEXT,                     -- 고객에게 보이는 처리 안내
  created_at TEXT NOT NULL,
  updated_at TEXT,
  done_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_proof_requests_booking ON proof_requests(booking_code, id);
CREATE TABLE IF NOT EXISTS event_cases (   -- 행사 사례 (2026-11-25) · 주최 측 동의 기록이 있어야 공개 · 공개한 사례는 지우지 않고 숨김
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,            -- EC-YYMM-XXXX
  status TEXT NOT NULL DEFAULT 'draft',   -- draft 작성 중 | published 공개 | hidden 숨김
  data TEXT NOT NULL DEFAULT '{}',     -- 제목·요약·본문·공간·행사 종류·시기·인원·배치·함께 쓴 서비스·사진·주최 측 표기·한마디·동의 기록·운영 메모
  published_at TEXT,                   -- 처음 공개한 시각
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_event_cases_status ON event_cases(status, published_at);
CREATE TABLE IF NOT EXISTS booking_collection_marks (   -- 수납 관리 (2026-11-26): 예외 표시(현장 결제·당일 결제·결제 일정 별도 협의)와 비고
  booking_code TEXT PRIMARY KEY,
  exception INTEGER NOT NULL DEFAULT 0,
  exception_type TEXT NOT NULL DEFAULT '',   -- onsite | sameday | schedule | other
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS booking_collection_logs (   -- 수납 관리 (2026-11-26): 사전고지·결제 요청·입금 확인 연락·메모·예외 변경 기록
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_code TEXT NOT NULL,
  kind TEXT NOT NULL,                  -- notice | request | check | memo | exception
  channel TEXT NOT NULL DEFAULT '',    -- kakao | sms | phone | email | alimtalk | other
  memo TEXT NOT NULL DEFAULT '',
  balance INTEGER,                     -- 기록할 때 남아 있던 이용료
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_collection_logs_code ON booking_collection_logs(booking_code, id);
CREATE TABLE IF NOT EXISTS quote_deletions (   -- 견적 계산 '최근 저장한 견적' 삭제 (2026-11-26): 문의·예약에 연결되지 않은 견적만, 원본 quotes 행은 남기고 목록에서만 뺌
  quote_no TEXT PRIMARY KEY,
  deleted_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger_entries (   -- 수납 장부 (2026-11-28): 예약(고객)별 수납·환불·보증금·추가 청구·할인 기록 · 기존 예약·결제 표와 따로 관리
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_code TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('receipt','refund','deposit_in','deposit_out','charge','discount')),
  item TEXT NOT NULL DEFAULT '',            -- rental(이용료) | food | service | extra | deposit | other
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT '',          -- bank_corp | bank_personal | payapp | pos | cash | other ('' = 추가 청구·할인)
  method_note TEXT NOT NULL DEFAULT '',     -- '기타' 수납방법 직접 입력
  paid_on TEXT NOT NULL,                    -- 수납일자(추가 청구·할인은 청구일) YYYY-MM-DD
  payer TEXT NOT NULL DEFAULT '',           -- 입금자·결제자명
  proof TEXT NOT NULL DEFAULT '',           -- tax_invoice | cash_receipt | card | none
  ref_no TEXT NOT NULL DEFAULT '',          -- 승인번호·거래번호·페이앱 결제번호
  source_ref TEXT,                          -- 시스템 결제 기록에서 옮긴 경우 그 기록 (order:… refund:… link:… manual:… legacy:…)
  memo TEXT NOT NULL DEFAULT '',
  recorded_by TEXT NOT NULL DEFAULT '',     -- 담당자
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','void')),
  void_reason TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  request_id TEXT NOT NULL UNIQUE,          -- 같은 저장 요청이 두 번 들어와도 한 줄만
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_code ON ledger_entries(booking_code, state);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_day ON ledger_entries(paid_on, state);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_entries_source ON ledger_entries(source_ref) WHERE source_ref IS NOT NULL AND state = 'active';
CREATE TABLE IF NOT EXISTS ledger_bookings (   -- 수납 장부 (2026-11-28): 예약별 청구 기준 금액 지정 · 기존 결제 옮기기 확인 · 장부 메모
  booking_code TEXT PRIMARY KEY,
  base_override INTEGER,                    -- 예약 금액 대신 쓸 청구 기준 금액 (NULL = 예약 금액 그대로)
  base_reason TEXT NOT NULL DEFAULT '',
  checked_at TEXT,                          -- 기존 결제 기록을 장부에 옮기고 확인을 마친 때
  memo TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger_revisions (   -- 수납 장부 (2026-11-28): 기록·수정·취소 이력 (바뀌기 전·후 값을 그대로 보관)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_code TEXT NOT NULL,
  entry_id INTEGER,                         -- NULL = 예약별 설정(meta)
  action TEXT NOT NULL,                     -- create | edit | void | meta
  before TEXT,
  after TEXT,
  reason TEXT NOT NULL DEFAULT '',
  recorded_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_revisions_code ON ledger_revisions(booking_code, id);

-- Shared settlement entries own the money. The ledger keeps only supplemental entry details here.
CREATE TABLE IF NOT EXISTS ledger_payment_metadata (
  entry_id INTEGER PRIMARY KEY REFERENCES booking_payment_entries(id),
  metadata TEXT NOT NULL CHECK (json_valid(metadata))
);

CREATE TABLE IF NOT EXISTS talents (   -- MC·아나운서·강사·레크리에이션 진행자 프로필 (2026-11-25) · 연락처는 private 칸에만 두고 공개 화면·API에는 내보내지 않음
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,              -- 주소용 영문 이름 (/mc/view/?id=kim-sol)
  status TEXT NOT NULL DEFAULT 'draft',   -- draft 준비 중 | published 공개 | hidden 숨김
  sort INTEGER NOT NULL DEFAULT 100,      -- 목록 순서 (작을수록 앞)
  data TEXT NOT NULL DEFAULT '{}',        -- 공개 정보: 이름·직함·역할·한 줄 소개·소개·강점·대표 이력·학력·자격·언어·사진·안내 금액
  private TEXT NOT NULL DEFAULT '{}',     -- 관리자만: 휴대폰·이메일·카카오톡·소속/매니저·출연료 기준·정산 메모·운영 메모
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_talents_status ON talents(status, sort);
CREATE TABLE IF NOT EXISTS talent_requests (   -- 진행자 섭외 요청 (2026-11-25) · 고객 요청 원문(data)과 운영 기록(admin)을 나눠 보관
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,               -- 접수번호 TR-YYMM-XXXX
  status TEXT NOT NULL DEFAULT 'new',     -- new 접수 | checking 일정 확인 중 | quoted 견적 안내 | confirmed 섭외 확정 | done 행사 완료 | cancelled 취소
  name TEXT, phone TEXT, email TEXT,
  event_date TEXT,                        -- 행사일 (미정이면 비움)
  data TEXT NOT NULL DEFAULT '{}',        -- 행사 종류·시간·장소·인원·원하는 진행·언어·희망 진행자·예산·요청사항·유입
  admin TEXT NOT NULL DEFAULT '{}',       -- 배정 진행자·고객 견적 금액·진행자 출연료·부가세·연결 문의번호·운영 메모·진행 기록
  member_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_talent_requests_status ON talent_requests(status, created_at);
CREATE TABLE IF NOT EXISTS talent_photos (   -- 진행자 프로필 사진 (관리자가 올림 · 2026-11-25) · /api/talent/photo/<번호> 로 누구나 볼 수 있음
  id TEXT PRIMARY KEY,                    -- 무작위 22자
  mime TEXT NOT NULL,                     -- image/jpeg · image/png · image/webp
  thumb_mime TEXT,
  body TEXT NOT NULL,                     -- 사진 (base64 · 긴 변 1600px 이하)
  thumb TEXT,                             -- 목록용 작은 사진 (base64 · 긴 변 640px 이하)
  w INTEGER, h INTEGER,
  created_at TEXT NOT NULL
);

-- ---------- 검색 노출 점검 (2026-11-23 추가) ----------
CREATE TABLE IF NOT EXISTS crawler_hits (  -- 검색봇 방문 기록 · 날짜와 봇별로 1줄 (네이버 Yeti·구글·빙·다음·AI 검색 봇이 실제로 들어오는지 확인용 · 사람 방문은 기록하지 않음 · 2026-11-23)
  day TEXT NOT NULL,                       -- 한국 날짜 YYYY-MM-DD
  bot TEXT NOT NULL,                       -- naver / google / bing / daum / openai / anthropic / perplexity …
  hits INTEGER NOT NULL DEFAULT 0,
  last_at TEXT NOT NULL,                   -- 마지막 방문 시각 (UTC)
  last_path TEXT,                          -- 마지막으로 가져간 주소
  last_ua TEXT,                            -- 마지막 방문의 User-Agent
  last_net TEXT,                           -- 마지막 방문의 통신망 이름 (봇을 사칭한 접속을 가려내는 데 씀)
  PRIMARY KEY (day, bot)
);

-- Existing bookings are baselines; installation never sends old confirmation/paid notices.
CREATE TABLE IF NOT EXISTS booking_payment_schedule (
 booking_code TEXT PRIMARY KEY,
 due_date TEXT,
 version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS booking_journey_state (
 booking_code TEXT PRIMARY KEY,
 confirm_version INTEGER NOT NULL DEFAULT 0,
 confirmed_at TEXT,
 amount_visible INTEGER NOT NULL DEFAULT 1,
 paid_state INTEGER NOT NULL DEFAULT 1,
 paid_cycle INTEGER NOT NULL DEFAULT 0,
 checked_at TEXT NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO booking_journey_state(booking_code,confirmed_at,amount_visible)
 SELECT booking_code,created_at,CASE WHEN json_valid(confirm_doc) THEN COALESCE(json_extract(confirm_doc,'$.show_amount'),1) ELSE 1 END FROM bookings;
CREATE TRIGGER IF NOT EXISTS journey_booking_created AFTER INSERT ON bookings BEGIN
 INSERT OR IGNORE INTO booking_journey_state(booking_code,confirm_version,confirmed_at,paid_state)
 VALUES(NEW.booking_code,CASE WHEN NEW.status='confirmed' THEN 1 ELSE 0 END,datetime('now','+9 hours'),0);
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,booking_code,receiver,occurred_at)
 SELECT 'journey-confirm:'||NEW.booking_code||':1','booking_confirmed','customer',NEW.booking_code,NEW.booking_code,COALESCE(NEW.phone,''),datetime('now')
 WHERE NEW.space_id<>'food-only' AND NEW.status='confirmed' AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='booking_journey'),0)=1;
END;
CREATE TRIGGER IF NOT EXISTS journey_booking_confirmed AFTER UPDATE OF status ON bookings
WHEN NEW.status='confirmed' AND OLD.status<>'confirmed' BEGIN
 UPDATE booking_journey_state SET confirm_version=confirm_version+1,confirmed_at=datetime('now','+9 hours'),paid_state=0 WHERE booking_code=NEW.booking_code;
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,booking_code,receiver,occurred_at)
 SELECT 'journey-confirm:'||NEW.booking_code||':'||confirm_version,'booking_confirmed','customer',NEW.booking_code,NEW.booking_code,COALESCE(NEW.phone,''),datetime('now')
 FROM booking_journey_state WHERE NEW.space_id<>'food-only' AND booking_code=NEW.booking_code AND COALESCE((SELECT json_extract(value,'$.enabled') FROM settings WHERE key='booking_journey'),0)=1;
END;

CREATE TRIGGER IF NOT EXISTS journey_amount_visibility AFTER UPDATE OF confirm_doc ON bookings
WHEN json_valid(NEW.confirm_doc) OR json_valid(OLD.confirm_doc) BEGIN
 UPDATE booking_journey_state SET amount_visible=CASE WHEN json_valid(NEW.confirm_doc) THEN COALESCE(json_extract(NEW.confirm_doc,'$.show_amount'),1) ELSE COALESCE(json_extract(OLD.confirm_doc,'$.show_amount'),1) END WHERE booking_code=NEW.booking_code;
END;

-- Operator delivery proof is isolated from real bookings, calendars, revenue and refunds.
CREATE TABLE IF NOT EXISTS booking_journey_trials (
 id TEXT PRIMARY KEY,
 token_hash TEXT NOT NULL UNIQUE,
 link_cipher TEXT NOT NULL,
 payload TEXT NOT NULL,
 notification_id INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 created_at TEXT NOT NULL
);

-- 비공개 이용 의견 · 발송 연결 없음
CREATE TABLE IF NOT EXISTS booking_feedback (
 booking_code TEXT PRIMARY KEY REFERENCES bookings(booking_code),
 token_hash TEXT NOT NULL UNIQUE, link_cipher TEXT NOT NULL, recipient_hash TEXT NOT NULL,
 expires_at INTEGER NOT NULL, rating INTEGER CHECK(rating BETWEEN 1 AND 5),
 categories TEXT, body TEXT, contact_requested INTEGER NOT NULL DEFAULT 0 CHECK(contact_requested IN (0,1)),
 consent_version TEXT, submitted_at TEXT,
 state TEXT NOT NULL DEFAULT 'unanswered' CHECK(state IN ('unanswered','received','reviewing','resolved')),
 note TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_booking_feedback_state ON booking_feedback(state, submitted_at);

-- Only future confirmed -> completed transitions; never backfill historical reservations.
CREATE TRIGGER IF NOT EXISTS feedback_booking_completed AFTER UPDATE OF status ON bookings
WHEN OLD.status='confirmed' AND NEW.status='completed'
 AND NEW.space_id IN ('megaspot-gundae','megaspot-gundae-2')
 AND NOT EXISTS(SELECT 1 FROM transaction_notifications WHERE kind='booking_feedback' AND booking_code=NEW.booking_code)
 AND NOT EXISTS(SELECT 1 FROM booking_feedback WHERE booking_code=NEW.booking_code AND submitted_at IS NOT NULL)
BEGIN
 INSERT OR IGNORE INTO transaction_notifications(event_key,kind,audience,ref,booking_code,receiver,booking_snapshot,occurred_at)
 VALUES('feedback-completed:'||NEW.booking_code,'booking_feedback','customer',NEW.booking_code,NEW.booking_code,COALESCE(NEW.phone,''),json_array(NEW.customer_name,NEW.phone,NEW.space_id,NEW.date),datetime('now'));
END;

-- Preserve the original checklist as an archival source. New scopes never change receipts.
CREATE TABLE IF NOT EXISTS reservation_payment_scopes (
 target_type TEXT NOT NULL CHECK(target_type IN ('booking','inquiry')),
 target_ref TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('unpaid','reservation_paid','venue_paid','food_paid','fully_paid','partial_paid','needs_review')),
 version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(target_type,target_ref)
);
INSERT OR IGNORE INTO reservation_payment_scopes(target_type,target_ref,status,version,updated_at)
SELECT target_type,target_ref,CASE WHEN status='balance_paid' THEN 'needs_review' ELSE status END,version,updated_at FROM reservation_payment_checks;
CREATE TRIGGER IF NOT EXISTS reservation_payment_scope_inherit AFTER INSERT ON bookings WHEN NEW.inquiry_ref IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO reservation_payment_scopes(target_type,target_ref,status,version,updated_at)
 SELECT 'booking',NEW.booking_code,status,1,updated_at FROM reservation_payment_scopes WHERE target_type='inquiry' AND target_ref=NEW.inquiry_ref;
END;





-- Preserve prior payment scopes; classify only provable completion scopes. Idempotent.
CREATE TABLE IF NOT EXISTS reservation_payment_scopes_v2 (
 target_type TEXT NOT NULL CHECK(target_type IN ('booking','inquiry')),
 target_ref TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('unpaid','reservation_paid','venue_paid','food_paid','venue_fully_paid','fully_paid','partial_paid','needs_review')),
 version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL,
 PRIMARY KEY(target_type,target_ref)
);
INSERT OR IGNORE INTO reservation_payment_scopes_v2(target_type,target_ref,status,version,updated_at)
SELECT p.target_type,p.target_ref,CASE WHEN p.status='fully_paid' THEN CASE WHEN ((json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering') IS NOT NULL AND json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering') NOT IN ('null','object')) OR (json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception') IS NOT NULL AND json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception') NOT IN ('null','object')) OR (json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail') IS NOT NULL AND json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail') NOT IN ('null','object'))) THEN 'needs_review' WHEN i.ref IS NULL OR NOT json_valid(i.data) THEN 'needs_review' WHEN ((COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.status'),'pending')<>'cancelled') OR (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.status'),'pending')<>'cancelled') OR (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.status'),'pending')<>'cancelled')) AND ((NOT (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.status'),'pending')<>'cancelled') OR ((COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.status'),'pending')<>'cancelled') AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.status') IN ('confirmed','ordered','completed') AND (json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.total'))>0 AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.included_catering_amount')=(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.total')))) AND (NOT (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.status'),'pending')<>'cancelled') OR ((COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.status'),'pending')<>'cancelled') AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.status') IN ('confirmed','ordered','completed') AND (json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.total'))>0 AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.included_reception_amount')=(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.total')))) AND (NOT (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.status'),'pending')<>'cancelled') OR ((COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.status'),'pending')<>'cancelled') AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.status') IN ('confirmed','ordered','completed') AND (CASE WHEN json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.vat_excluded')=1 THEN json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.total') ELSE json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.price') END)>0 AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.included_cocktail_amount')=(CASE WHEN json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.vat_excluded')=1 THEN json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.total') ELSE json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.price') END)))) AND (CAST(COALESCE(b.amount,json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.total')) AS REAL)>=(CASE WHEN (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.status'),'pending')<>'cancelled') THEN COALESCE((json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.total')),0) ELSE 0 END+CASE WHEN (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.status'),'pending')<>'cancelled') THEN COALESCE((json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.total')),0) ELSE 0 END+CASE WHEN (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.status'),'pending')<>'cancelled') THEN COALESCE((CASE WHEN json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.vat_excluded')=1 THEN json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.total') ELSE json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.price') END),0) ELSE 0 END)) AND NOT EXISTS(SELECT 1 FROM catering_orders co WHERE (co.inquiry_ref=i.ref OR co.booking_code=b.booking_code) AND co.status<>'cancelled' AND COALESCE(json_extract(CASE WHEN json_valid(co.data) THEN co.data ELSE '{}' END,'$.removed'),0)=0 AND NOT(COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.order_ref'),'')=co.ref AND ((COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.status'),'pending')<>'cancelled') AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.status') IN ('confirmed','ordered','completed') AND (json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.total'))>0 AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.included_catering_amount')=(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.total'))) AND json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.total')=co.total)) THEN 'fully_paid' WHEN NOT((COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.catering.status'),'pending')<>'cancelled') OR (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.reception.status'),'pending')<>'cancelled') OR (COALESCE(json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail'),'')='object' AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.removed'),0)=0 AND COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.cocktail.status'),'pending')<>'cancelled')) AND NOT EXISTS(SELECT 1 FROM catering_orders co WHERE (co.inquiry_ref=i.ref OR co.booking_code=b.booking_code) AND co.status<>'cancelled' AND COALESCE(json_extract(CASE WHEN json_valid(co.data) THEN co.data ELSE '{}' END,'$.removed'),0)=0) AND NOT(instr((COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.message'),'')||COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.summary'),'')),'뷔페')>0 OR instr((COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.message'),'')||COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.summary'),'')),'케이터링')>0 OR instr((COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.message'),'')||COALESCE(json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.summary'),'')),'칵테일')>0) AND NOT EXISTS(SELECT 1 FROM json_each(CASE WHEN json_type((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.quote_input.extras')='array' THEN json_extract((CASE WHEN json_valid(i.data) THEN i.data ELSE '{}' END),'$.quote_input.extras') ELSE '[]' END) ex WHERE json_extract(CASE WHEN json_valid(ex.value) THEN ex.value ELSE '{}' END,'$.kind') IN ('catering','reception','cocktail')) THEN 'venue_fully_paid' ELSE 'needs_review' END ELSE p.status END,CASE WHEN p.status='fully_paid' THEN p.version+1 ELSE p.version END,p.updated_at
FROM reservation_payment_scopes p LEFT JOIN bookings b ON p.target_type='booking' AND b.booking_code=p.target_ref
LEFT JOIN inquiries i ON i.ref=CASE WHEN p.target_type='booking' THEN b.inquiry_ref ELSE p.target_ref END;
CREATE TRIGGER IF NOT EXISTS reservation_payment_scope_v2_inherit AFTER INSERT ON bookings WHEN NEW.inquiry_ref IS NOT NULL
BEGIN
 INSERT OR IGNORE INTO reservation_payment_scopes_v2(target_type,target_ref,status,version,updated_at)
 SELECT 'booking',NEW.booking_code,status,1,updated_at FROM reservation_payment_scopes_v2 WHERE target_type='inquiry' AND target_ref=NEW.inquiry_ref;
END;

-- 매출 분석용 분류만 저장합니다. 결제·수납·환불 원장은 변경하지 않습니다.
CREATE TABLE IF NOT EXISTS revenue_payment_metadata (
  movement_id TEXT PRIMARY KEY,
  channel TEXT NOT NULL DEFAULT 'unknown'
    CHECK(channel IN ('unknown','spacecloud','payapp','toss_terminal','bank_corporate','bank_personal')),
  account TEXT NOT NULL DEFAULT '',
  components TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version > 0),
  updated_at TEXT NOT NULL
);

-- Idempotency ledger for atomically recording a payment scope and cumulative receipt delta.
CREATE TABLE IF NOT EXISTS reservation_payment_receipt_requests (
 booking_code TEXT NOT NULL,
 request_id TEXT NOT NULL,
 status TEXT NOT NULL,
 received_total INTEGER NOT NULL CHECK(received_total>=0 AND received_total<=1000000000),
 added INTEGER NOT NULL CHECK(added>=0),
 note TEXT NOT NULL DEFAULT '',
 payment_revision INTEGER NOT NULL,
 settlement_revision TEXT NOT NULL,
 created_at TEXT NOT NULL,
 PRIMARY KEY(booking_code,request_id)
);

-- Pending inquiries use a namespaced ledger owner, never a placeholder booking.
-- Confirmation moves ownership in place: entry IDs, timestamps, notes and revenue classification stay intact.
CREATE TABLE IF NOT EXISTS inquiry_payment_owners (
 inquiry_ref TEXT PRIMARY KEY,
 ledger_code TEXT NOT NULL UNIQUE,
 booking_code TEXT UNIQUE,
 created_at TEXT NOT NULL,
 linked_at TEXT
);
CREATE TRIGGER IF NOT EXISTS inquiry_payment_link AFTER INSERT ON bookings WHEN NEW.inquiry_ref IS NOT NULL
BEGIN
 UPDATE booking_payment_entries SET booking_code=NEW.booking_code WHERE booking_code=(SELECT ledger_code FROM inquiry_payment_owners WHERE inquiry_ref=NEW.inquiry_ref AND booking_code IS NULL);
 UPDATE booking_payment_revisions SET booking_code=NEW.booking_code WHERE booking_code=(SELECT ledger_code FROM inquiry_payment_owners WHERE inquiry_ref=NEW.inquiry_ref AND booking_code IS NULL);
 UPDATE reservation_payment_receipt_requests SET booking_code=NEW.booking_code WHERE booking_code=(SELECT ledger_code FROM inquiry_payment_owners WHERE inquiry_ref=NEW.inquiry_ref AND booking_code IS NULL);
 UPDATE orders SET booking_code=NEW.booking_code WHERE inquiry_ref=NEW.inquiry_ref AND booking_code IS NULL AND status IN ('paid','refunded') AND EXISTS(SELECT 1 FROM inquiry_payment_owners WHERE inquiry_ref=NEW.inquiry_ref AND booking_code IS NULL);
 UPDATE inquiry_payment_owners SET booking_code=NEW.booking_code,linked_at=datetime('now') WHERE inquiry_ref=NEW.inquiry_ref AND booking_code IS NULL;
 INSERT INTO reservation_payment_scopes_v2(target_type,target_ref,status,version,updated_at) SELECT 'booking',NEW.booking_code,CASE WHEN p.status IN ('fully_paid','venue_fully_paid') AND (NEW.amount IS NULL OR ((SELECT COALESCE(SUM(CASE WHEN kind='receipt' THEN amount ELSE -amount END),0) FROM booking_payment_current WHERE booking_code=NEW.booking_code AND state='active')+(SELECT COALESCE(SUM(o.price-CASE WHEN o.status='refunded' THEN o.price ELSE MIN(o.price,COALESCE((SELECT SUM(r.amount) FROM payapp_refunds r WHERE r.oid=o.oid),0)) END),0) FROM orders o WHERE o.booking_code=NEW.booking_code AND o.test=0 AND o.status IN ('paid','refunded')))<NEW.amount) THEN 'needs_review' ELSE p.status END,1,p.updated_at FROM reservation_payment_scopes_v2 p JOIN inquiry_payment_owners ip ON ip.inquiry_ref=p.target_ref AND ip.booking_code=NEW.booking_code WHERE p.target_type='inquiry' AND p.target_ref=NEW.inquiry_ref ON CONFLICT(target_type,target_ref) DO UPDATE SET status=excluded.status,version=CASE WHEN reservation_payment_scopes_v2.status<>excluded.status THEN reservation_payment_scopes_v2.version+1 ELSE reservation_payment_scopes_v2.version END;
 INSERT INTO event_log(kind,ref,actor,detail,created_at) SELECT 'inquiry.payment.linked',NEW.inquiry_ref,'admin',json_object('booking_code',NEW.booking_code),datetime('now') WHERE EXISTS(SELECT 1 FROM inquiry_payment_owners WHERE inquiry_ref=NEW.inquiry_ref AND booking_code=NEW.booking_code) AND EXISTS(SELECT 1 FROM booking_payment_entries WHERE booking_code=NEW.booking_code);
END;
CREATE TABLE IF NOT EXISTS booking_deposit_methods (
 booking_code TEXT PRIMARY KEY REFERENCES bookings(booking_code),
 method TEXT NOT NULL CHECK(method IN ('bank','card')),
 merchant_userid TEXT,
 transaction_no TEXT,
 amount INTEGER,
 version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL,
 UNIQUE(merchant_userid,transaction_no),
 CHECK((merchant_userid IS NULL AND transaction_no IS NULL AND amount IS NULL)
    OR (method='card' AND merchant_userid IS NOT NULL AND transaction_no IS NOT NULL AND amount IS NOT NULL AND amount>0))
);

CREATE TABLE IF NOT EXISTS booking_deposit_card_cancellations (
 merchant_userid TEXT NOT NULL,
 transaction_no TEXT NOT NULL,
 cancellation_key TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>0),
 created_at TEXT NOT NULL,
 PRIMARY KEY(merchant_userid,transaction_no,cancellation_key)
);

CREATE TABLE IF NOT EXISTS food_quote_links (
  quote_no TEXT PRIMARY KEY REFERENCES quotes(quote_no),
  inquiry_ref TEXT NOT NULL REFERENCES inquiries(ref)
);
CREATE INDEX IF NOT EXISTS idx_food_quote_links_inquiry ON food_quote_links(inquiry_ref);
CREATE UNIQUE INDEX IF NOT EXISTS idx_food_inquiry_registration ON inquiries(json_extract(data,'$.food_event.registration_key'))
  WHERE space_id='food-only';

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

-- 고객·영업 관리
CREATE TABLE IF NOT EXISTS sales_customers (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('agency', 'direct')),
  name TEXT NOT NULL,
  parent_organization TEXT NOT NULL DEFAULT '',
  organization_unit TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  organizer_category_id TEXT NOT NULL DEFAULT '',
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
  event_category_id TEXT NOT NULL DEFAULT '',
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
  attach_proposal INTEGER NOT NULL DEFAULT 1 CHECK (attach_proposal IN (0, 1)),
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

-- 고객·영업 분류 및 개최 실적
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

-- 고객·영업 Gmail 컨택 자동화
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
  step INTEGER NOT NULL DEFAULT 1 CHECK (step BETWEEN 1 AND 3),
  thread_id TEXT NOT NULL DEFAULT '',
  in_reply_to TEXT NOT NULL DEFAULT '',
  reference_ids TEXT NOT NULL DEFAULT '',
  attachment TEXT NOT NULL DEFAULT '',
  UNIQUE (batch_id, recipient),
  FOREIGN KEY (opportunity_id, customer_id) REFERENCES sales_opportunities(id, customer_id),
  CHECK ((mode = 'test' AND customer_id IS NULL AND opportunity_id IS NULL) OR
         (mode = 'campaign' AND customer_id IS NOT NULL AND opportunity_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_outreach_current_recipient ON sales_outreach_jobs(recipient)
  WHERE mode = 'campaign' AND status IN ('scheduled', 'sending', 'uncertain');
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_outreach_touch_step ON sales_outreach_jobs(opportunity_id, recipient, step)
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

-- 고객·영업 메일 후속 컨택과 문안 템플릿
CREATE TABLE IF NOT EXISTS sales_outreach_followups (
  id TEXT PRIMARY KEY NOT NULL,
  opportunity_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  step INTEGER NOT NULL CHECK (step BETWEEN 2 AND 3),
  delay_days INTEGER NOT NULL CHECK (delay_days BETWEEN 1 AND 30),
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned', 'approved', 'queued', 'sent', 'canceled')),
  job_id TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT NOT NULL DEFAULT '',
  approved_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (opportunity_id, step),
  FOREIGN KEY (opportunity_id, customer_id) REFERENCES sales_opportunities(id, customer_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sales_outreach_followups_status ON sales_outreach_followups(status, opportunity_id);

CREATE TABLE IF NOT EXISTS sales_outreach_templates (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  attach_proposal INTEGER NOT NULL DEFAULT 1 CHECK (attach_proposal IN (0, 1)),
  -- 2·3차 후속 메일 문안: [{"step":2,"delayDays":3,"body":"..."}]. 비어 있으면 1차만 있는 템플릿입니다.
  followups TEXT NOT NULL DEFAULT '[]'
);

-- 홍보 DB 대조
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

CREATE TABLE IF NOT EXISTS instagram_posts (   -- 인스타그램에서 가져온 새 게시물 (2026-12-31) · 공개한 것만 홈페이지에 보임
  id TEXT PRIMARY KEY,                      -- 인스타그램 미디어 번호
  code TEXT NOT NULL,                       -- 게시물 주소의 짧은 번호
  kind TEXT NOT NULL,                       -- reel | post
  status TEXT NOT NULL DEFAULT 'pending',   -- pending 확인 대기 | published 공개 | hidden 숨김 | removed 인스타그램에서 삭제됨
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',            -- 홈페이지에 보이는 짧은 설명
  caption TEXT NOT NULL DEFAULT '',         -- 인스타그램 원문 (관리자 참고용)
  cats TEXT NOT NULL DEFAULT '[]',          -- hall1 | hall2 | food | tip | host
  home INTEGER NOT NULL DEFAULT 0,          -- 첫 화면에도 보이기 (릴스만)
  permalink TEXT NOT NULL,
  posted_at TEXT NOT NULL,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_instagram_posts_status ON instagram_posts(status, posted_at);
CREATE TABLE IF NOT EXISTS instagram_media (   -- 게시물의 사진(복사본)과 영상 표지 · 영상은 재생할 때 주소를 새로 받음
  post_id TEXT NOT NULL,
  sort INTEGER NOT NULL,
  kind TEXT NOT NULL,                       -- image | video
  media_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  body TEXT NOT NULL,                       -- base64
  url TEXT,                                 -- 영상 임시 주소
  url_at TEXT,
  PRIMARY KEY (post_id, sort)
);
