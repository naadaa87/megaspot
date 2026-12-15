import assert from 'node:assert/strict';
import test from 'node:test';
import { campaignGmailContent } from '../functions/api/_sales_outreach_unsubscribe.js';
import { onRequest as unsubscribe } from '../functions/api/sales-outreach-unsubscribe.js';
import { onRequest as tick } from '../functions/api/sales-outreach-tick.js';
import { fixture } from './helpers/admin-fixture.mjs';

test('a signed campaign link suppresses the address and queued mail only on confirmation', async () => {
  const { db, env } = fixture();
  Object.assign(env, {
    SALES_OUTREACH_TOKEN_KEY: Buffer.alloc(32, 23).toString('base64url'),
    SALES_OUTREACH_SENDER_NAME: '검증 공간',
    SALES_OUTREACH_SENDER_EMAIL: 'sales@example.com',
    SALES_OUTREACH_SENDER_PHONE: '02-1234-5678',
    SALES_OUTREACH_SENDER_ADDRESS: '서울 검증 주소',
  });
  const now = '2026-12-12T00:00:00.000Z';
  db.prepare("INSERT INTO sales_customers (id,type,name,created_at,updated_at) VALUES ('customer','direct','검증 고객',?,?)").run(now, now);
  db.prepare("INSERT INTO sales_opportunities (id,customer_id,title,created_at,updated_at) VALUES ('opportunity','customer','검증 행사',?,?)").run(now, now);
  db.prepare("INSERT INTO sales_opportunities (id,customer_id,title,created_at,updated_at) VALUES ('next-opportunity','customer','다음 행사',?,?)").run(now, now);
  db.prepare("INSERT INTO sales_outreach_accounts (id,email,status,created_at,updated_at) VALUES ('sender','sales@example.com','connected',?,?)").run(now, now);
  const addJob = db.prepare(`INSERT INTO sales_outreach_jobs (id,batch_id,account_id,customer_id,opportunity_id,
    recipient,subject,body,mode,status,scheduled_at,rfc_message_id,created_at,updated_at)
    VALUES (?,?,'sender','customer',?,?,'제목','본문','campaign',?,?,?,?,?)`);
  addJob.run('old-job', 'old', 'opportunity', 'target@example.com', 'sent', now, 'old@example.com', now, now);
  assert.throws(() => addJob.run('repeat-job', 'repeat', 'opportunity', 'target@example.com', 'scheduled', now, 'repeat@example.com', now, now), /UNIQUE constraint/);
  addJob.run('queued-job', 'queued', 'next-opportunity', 'target@example.com', 'scheduled', now, 'queued@example.com', now, now);
  addJob.run('other-job', 'other', 'next-opportunity', 'other@example.com', 'scheduled', now, 'other-job@example.com', now, now);
  const content = await campaignGmailContent(env, { id: 'old-job', subject: '(광고)공간 소개', body: '본문\n' });
  assert.equal(content.subject, '(광고)공간 소개', 'an older thread keeps the subject it was sent with');
  assert.equal((await campaignGmailContent(env, { id: 'old-job', subject: '공간 소개', body: '본문' })).subject, '공간 소개', 'no (광고) is added');
  assert.match(content.body, /^본문\n\n\n검증 공간\n이메일 sales@example\.com · 전화 02-1234-5678 · 주소 서울 검증 주소\n\n무료 수신거부 및 수신동의 철회\nhttps:\/\/\S+$/);
  const url = new URL(content.body.match(/https:\/\/\S+$/)[0]);
  const preview = await unsubscribe({ env, request: new Request(url) });
  assert.equal(preview.status, 200);
  assert.doesNotMatch(await preview.text(), /target@example\.com/);
  assert.equal(db.prepare('SELECT count(*) AS total FROM sales_outreach_permissions').get().total, 0);
  const tampered = new URL(url);
  tampered.searchParams.set('t', tampered.searchParams.get('t').replace('old-job', 'other-job'));
  assert.equal((await unsubscribe({ env, request: new Request(tampered) })).status, 404);
  const confirm = () => unsubscribe({ env, request: new Request(url.origin + url.pathname, { method: 'POST', body: new URLSearchParams({ t: url.searchParams.get('t') }) }) });
  assert.equal((await confirm()).status, 200);
  assert.equal((await confirm()).status, 200);
  assert.equal(db.prepare('SELECT status FROM sales_outreach_permissions WHERE email = ?').get('target@example.com').status, 'blocked');
  assert.equal(db.prepare('SELECT status FROM sales_outreach_jobs WHERE id = ?').get('queued-job').status, 'blocked');
  assert.equal(db.prepare('SELECT status FROM sales_outreach_jobs WHERE id = ?').get('old-job').status, 'sent');
  assert.equal(db.prepare('SELECT status FROM sales_outreach_jobs WHERE id = ?').get('other-job').status, 'scheduled');
});

test('the public runner rejects anonymous requests before it accesses CRM data', async () => {
  const post = token => new Request('https://megaspot.kr/api/sales-outreach-tick', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : undefined });
  const env = { SALES_OUTREACH_RUNNER_SECRET: 'test-secret'.repeat(4) };
  assert.equal((await tick({ request: post(''), env })).status, 403);
  assert.equal((await tick({ request: post('incorrect'.repeat(5)), env })).status, 403);
  assert.equal((await tick({ request: post(''), env: {} })).status, 503);
  assert.equal((await tick({ request: new Request('https://megaspot.kr/api/sales-outreach-tick'), env })).status, 405);
});
