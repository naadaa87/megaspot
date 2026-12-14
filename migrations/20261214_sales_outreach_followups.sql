-- 메일 컨택 후속 메일(2·3차), 문안 템플릿, 공간 제안서 첨부
-- 적용: npx wrangler d1 execute megaspot-db --remote --file=./migrations/20261214_sales_outreach_followups.sql
-- 기존 발송 기록과 초안은 바꾸지 않습니다. 기존 발송 기록은 모두 1차(step 1)로 남습니다.
-- 코드 배포 전에 적용해야 합니다. 적용 전에 새 코드가 배포되면 메일 컨택 화면이 "데이터베이스 설정 필요"를 표시합니다.

ALTER TABLE sales_outreach_jobs ADD COLUMN step INTEGER NOT NULL DEFAULT 1 CHECK (step BETWEEN 1 AND 3);
ALTER TABLE sales_outreach_jobs ADD COLUMN thread_id TEXT NOT NULL DEFAULT '';
ALTER TABLE sales_outreach_jobs ADD COLUMN in_reply_to TEXT NOT NULL DEFAULT '';
ALTER TABLE sales_outreach_jobs ADD COLUMN reference_ids TEXT NOT NULL DEFAULT '';
-- 발송본에 붙일 첨부('' 또는 'proposal-summary'). 승인 때 정해져 바뀌지 않습니다.
ALTER TABLE sales_outreach_jobs ADD COLUMN attachment TEXT NOT NULL DEFAULT '';
-- 제안서 요약본 첨부·상세본 링크. 기본은 켜짐(1)입니다.
ALTER TABLE sales_opportunities ADD COLUMN attach_proposal INTEGER NOT NULL DEFAULT 1 CHECK (attach_proposal IN (0, 1));

-- 기회·주소당 한 통 제한을 단계별 한 통으로 바꿉니다.
DROP INDEX IF EXISTS idx_sales_outreach_first_touch;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_outreach_touch_step ON sales_outreach_jobs(opportunity_id, recipient, step)
  WHERE mode = 'campaign' AND status IN ('scheduled', 'sending', 'uncertain', 'sent');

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
  attach_proposal INTEGER NOT NULL DEFAULT 1 CHECK (attach_proposal IN (0, 1))
);
