import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignGmailContent, outreachUnsubscribeLink } from '../functions/api/_sales_outreach_unsubscribe.js';
import { onRequest as shortRoute } from '../functions/u/[token].js';
import { onRequest as longRoute } from '../functions/api/sales-outreach-unsubscribe.js';
import { fixture } from './helpers/admin-fixture.mjs';

const jobId = '6f1c2e9a-3b4d-4c5e-8f70-1a2b3c4d5e6f';

function setup() {
  const { db, env } = fixture();
  Object.assign(env, {
    SALES_OUTREACH_TOKEN_KEY: Buffer.alloc(32, 23).toString('base64url'),
    SALES_OUTREACH_SENDER_NAME: '검증 공간',
    SALES_OUTREACH_SENDER_EMAIL: 'sales@example.com',
    SALES_OUTREACH_SENDER_PHONE: '02-1234-5678',
    SALES_OUTREACH_SENDER_ADDRESS: '서울 검증 주소',
  });
  const now = '2026-12-14T00:00:00.000Z';
  db.prepare("INSERT INTO sales_customers (id,type,name,created_at,updated_at) VALUES ('customer','direct','검증 고객',?,?)").run(now, now);
  db.prepare("INSERT INTO sales_opportunities (id,customer_id,title,created_at,updated_at) VALUES ('opportunity','customer','검증 행사',?,?)").run(now, now);
  db.prepare("INSERT INTO sales_outreach_accounts (id,email,status,created_at,updated_at) VALUES ('sender','sales@example.com','connected',?,?)").run(now, now);
  db.prepare(`INSERT INTO sales_outreach_jobs (id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,rfc_message_id,created_at,updated_at) VALUES (?,'b','sender','customer','opportunity','target@example.com','제목','본문','campaign','sent',?,'m@example.com',?,?)`)
    .run(jobId, now, now, now);
  return { db, env };
}

const blocked = db => db.prepare('SELECT status FROM sales_outreach_permissions WHERE email = ?').get('target@example.com')?.status;

test('UUID jobs get a short /u/ link on its own line under the sender block', async () => {
  const { env } = setup();
  const link = await outreachUnsubscribeLink(env, jobId);
  assert.match(link, /^https:\/\/megaspot\.kr\/u\/[A-Za-z0-9_-]{44}$/);
  assert.ok(link.length <= 70, link);
  const { body } = await campaignGmailContent(env, { id: jobId, subject: '공간 소개', body: '본문\n\n메가스팟 건대 운영팀\n010-0000-0000' });
  assert.equal(body, `본문\n\n메가스팟 건대 운영팀\n010-0000-0000\n\n\n검증 공간\n이메일 sales@example.com · 전화 02-1234-5678 · 주소 서울 검증 주소\n\n무료 수신거부 및 수신동의 철회\n${link}`);
});

test('the short link previews, then blocks on confirmation or one-click; a forged one is refused', async () => {
  const { db, env } = setup();
  const link = new URL(await outreachUnsubscribeLink(env, jobId));
  const token = link.pathname.slice(3);
  const forged = new URL(link);
  forged.pathname = `/u/${token.slice(0, 22)}${token[22] === 'A' ? 'B' : 'A'}${token.slice(23)}`;
  assert.equal((await shortRoute({ env, request: new Request(forged) })).status, 404);
  assert.equal((await shortRoute({ env, request: new Request(link) })).status, 200);
  assert.equal(blocked(db), undefined);
  // The confirmation page posts the token to the long path; both routes accept the short token.
  const confirm = await longRoute({ env, request: new Request('https://megaspot.kr/api/sales-outreach-unsubscribe', { method: 'POST', body: new URLSearchParams({ t: token }) }) });
  assert.equal(confirm.status, 200);
  assert.equal(blocked(db), 'blocked');
});

test('mail apps can one-click the short link from the List-Unsubscribe header', async () => {
  const { db, env } = setup();
  const link = await outreachUnsubscribeLink(env, jobId);
  const response = await shortRoute({ env, request: new Request(link, { method: 'POST', body: new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }) }) });
  assert.equal(response.status, 200);
  assert.equal(blocked(db), 'blocked');
});
