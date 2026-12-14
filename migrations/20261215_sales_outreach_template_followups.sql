-- 시퀀스 템플릿: 메일 템플릿에 2·3차 후속 메일 문안을 함께 저장합니다.
-- 적용: npx wrangler d1 execute megaspot-db --remote --file=./migrations/20261215_sales_outreach_template_followups.sql
-- 기존 템플릿은 1차만 있는 템플릿으로 남습니다(followups = '[]').
-- 코드가 시작할 때 같은 칸을 추가하므로(functions/api/_lib.js MIGRATIONS), 배포 전에 미리 적용해 두면 됩니다.
-- 이미 칸이 있으면 "duplicate column name" 오류가 나며, 그때는 적용된 것입니다.

ALTER TABLE sales_outreach_templates ADD COLUMN followups TEXT NOT NULL DEFAULT '[]';
