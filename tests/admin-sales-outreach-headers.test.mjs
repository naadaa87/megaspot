import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';
import { assets, SEND_URL, UPLOAD_URL, sentMail } from './helpers/outreach-mail.mjs';
import { runSalesOutreach } from '../functions/api/_sales_outreach.js';
import { buildMime, fromDisplayName } from '../functions/api/_sales_outreach_gmail.js';
import { outreachUnsubscribeLink } from '../functions/api/_sales_outreach_unsubscribe.js';
import { onRequest as unsubscribe } from '../functions/api/sales-outreach-unsubscribe.js';

const root = 'sales-crm/outreach';
const from = 'sender@example.test';
const target = 'team@example.test';
const scopes = 'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly';
const updatedAt = '2026-12-12T00:00:00.000Z';
const content = { to: target, subjectText: '(광고) 제안', messageBody: '본문', id: 'outreach-1@megaspot.kr', inReplyTo: '', references: [] };

function header(mime, name) {
  const head = mime.split('\r\n\r\n')[0].replace(/\r\n /g, ' ');
  return head.split('\r\n').filter(line => line.toLowerCase().startsWith(`${name.toLowerCase()}: `)).map(line => line.slice(name.length + 2));
}

function decodeWords(value) {
  return value.split(' ').map(word => {
    const match = /^=\?UTF-8\?B\?([A-Za-z0-9+/=]+)\?=$/.exec(word);
    assert.ok(match, `RFC 2047 encoded word: ${word}`);
    return Buffer.from(match[1], 'base64').toString('utf8');
  }).join('');
}

test('the From header carries an RFC 2047 encoded Korean display name', () => {
  const mime = buildMime(from, content, '메가스팟 건대');
  const [value] = header(mime, 'From');
  const [, phrase, address] = /^(.+) <([^<>]+)>$/.exec(value);
  assert.equal(address, from);
  assert.equal(decodeWords(phrase), '메가스팟 건대');
  assert.ok(!/[^\x20-\x7e\r\n]/.test(mime.split('\r\n\r\n')[0]), 'headers are 7-bit ASCII');
  assert.deepEqual(header(buildMime(from, content, 'Megaspot Konkuk'), 'From'), [`"Megaspot Konkuk" <${from}>`]);
  const long = '주식회사 지유공간개발 메가스팟 건대 1호점 2호점 영업 안내 담당';
  assert.equal(decodeWords(/^(.+) </.exec(header(buildMime(from, content, long), 'From')[0])[1]), long);
});

test('the display name comes from SALES_OUTREACH_FROM_NAME with a safe default', () => {
  assert.equal(fromDisplayName({}), '메가스팟 건대');
  assert.equal(fromDisplayName({ SALES_OUTREACH_FROM_NAME: '  메가스팟 2호점 ' }), '메가스팟 2호점');
  for (const unsafe of ['', '이름\r\nBcc: x@example.test', '이름 <x@example.test>', '"따옴표"', '가'.repeat(61)]) {
    assert.equal(fromDisplayName({ SALES_OUTREACH_FROM_NAME: unsafe }), '메가스팟 건대');
  }
});

test('List-Unsubscribe headers are added only when a link is given', () => {
  const link = 'https://megaspot.kr/api/sales-outreach-unsubscribe?t=job.abc';
  const mime = buildMime(from, { ...content, listUnsubscribe: link });
  assert.deepEqual(header(mime, 'List-Unsubscribe'), [`<${link}>`]);
  assert.deepEqual(header(mime, 'List-Unsubscribe-Post'), ['List-Unsubscribe=One-Click']);
  const plain = buildMime(from, content);
  assert.deepEqual(header(plain, 'List-Unsubscribe'), []);
  assert.deepEqual(header(plain, 'List-Unsubscribe-Post'), []);
});

function setup(t) {
  const f = fixture();
  t.after(() => f.db.close());
  Object.assign(f.env, {
    SALES_OUTREACH_GMAIL_CLIENT_ID: 'mock-client.apps.googleusercontent.com',
    SALES_OUTREACH_GMAIL_CLIENT_SECRET: 'mock-secret',
    SALES_OUTREACH_TOKEN_KEY: Buffer.alloc(32, 52).toString('base64url'),
    SALES_OUTREACH_RUNNER_SECRET: 'mock-runner-secret-with-sufficient-length',
    SALES_OUTREACH_SENDER_NAME: '공간 영업팀',
    SALES_OUTREACH_SENDER_EMAIL: from,
    SALES_OUTREACH_SENDER_PHONE: '02-1234-5678',
    SALES_OUTREACH_SENDER_ADDRESS: '서울 테스트 주소',
    ASSETS: assets,
  });
  f.db.prepare(`INSERT INTO sales_customers(id,type,name,email,created_at,updated_at)
    VALUES ('customer','direct','테스트 고객',?,?,?)`).run(target, updatedAt, updatedAt);
  f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,created_at,updated_at)
    VALUES ('first','customer','워크숍','공간 제안','첫 메일 본문',?,?)`).run(updatedAt, updatedAt);
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access', refresh_token: 'refresh', scope: scopes });
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return Response.json({ email: from, email_verified: true });
    if (url === SEND_URL || url === UPLOAD_URL) {
      sent.push(sentMail(url, init));
      return Response.json({ id: `message-${sent.length}`, threadId: `thread-${sent.length}` });
    }
    assert.fail(`Unexpected request ${url}`);
  });
  const post = (path, data, status) => f.api(`${root}/${path}`, 'POST', data, status);
  async function connect() {
    const response = await f.handle(new Request(`https://local.test/api/admin/${root}/connect`, {
      method: 'POST', headers: { 'x-admin-key': f.env.ADMIN_KEY, origin: 'https://local.test', 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'send' }),
    }));
    const { authorizeUrl } = await response.json();
    const state = new URL(authorizeUrl).searchParams.get('state');
    await f.handle(new Request(`https://local.test/api/admin/${root}/oauth/callback?code=mock&state=${state}`,
      { headers: { cookie: response.headers.get('set-cookie').split(';')[0] } }));
    await post('permission', { customerId: 'customer', email: target, status: 'allowed', reason: '공개 업무 이메일', proof: 'https://example.test' });
    return (await f.api(root)).accounts[0].id;
  }
  return { ...f, sent, post, connect };
}

test('campaign mail carries the body unsubscribe link as one-click List-Unsubscribe; test mail does not', async t => {
  const f = setup(t);
  f.env.SALES_OUTREACH_FROM_NAME = '메가스팟 2호점';
  const accountId = await f.connect();
  await f.post('test', { accountId }, 201);
  const [testMail] = f.sent;
  assert.deepEqual(header(testMail.mime, 'List-Unsubscribe'), []);
  assert.deepEqual(header(testMail.mime, 'List-Unsubscribe-Post'), []);
  assert.equal(decodeWords(/^(.+) </.exec(header(testMail.mime, 'From')[0])[1]), '메가스팟 2호점');

  const draft = (await f.api(root)).drafts.find(item => item.opportunityId === 'first');
  await f.post('approve', { batchId: crypto.randomUUID(), accountId, scheduledAt: new Date().toISOString(),
    items: [{ opportunityId: 'first', email: target, expectedUpdatedAt: draft.updatedAt }] }, 201);
  assert.equal((await runSalesOutreach(f.env)).sent, 1);
  const campaign = f.sent[1];
  const job = f.db.prepare("SELECT id, body FROM sales_outreach_jobs WHERE mode='campaign'").get();
  const bodyLink = job.body.match(/무료 수신거부 및 수신동의 철회\r?\n(https:\/\/\S+)$/)[1];
  assert.equal(bodyLink, await outreachUnsubscribeLink(f.env, job.id));
  assert.deepEqual(header(campaign.mime, 'List-Unsubscribe'), [`<${bodyLink}>`]);
  assert.deepEqual(header(campaign.mime, 'List-Unsubscribe-Post'), ['List-Unsubscribe=One-Click']);
  assert.match(header(campaign.mime, 'Subject')[0], /^=\?UTF-8\?B\?/);
});

function unsubscribeSetup(t) {
  const f = setup(t);
  const now = '2026-12-12T00:00:00.000Z';
  f.db.prepare("INSERT INTO sales_opportunities (id,customer_id,title,created_at,updated_at) VALUES ('next','customer','다음 행사',?,?)").run(now, now);
  f.db.prepare("INSERT INTO sales_outreach_accounts (id,email,status,created_at,updated_at) VALUES ('sender',?,'connected',?,?)").run(from, now, now);
  const addJob = f.db.prepare(`INSERT INTO sales_outreach_jobs (id,batch_id,account_id,customer_id,opportunity_id,
    recipient,subject,body,mode,status,scheduled_at,rfc_message_id,created_at,updated_at)
    VALUES (?,?,'sender','customer',?,?,'제목','본문','campaign',?,?,?,?,?)`);
  addJob.run('sent-job', 'sent', 'first', target, 'sent', now, 'sent@example.test', now, now);
  addJob.run('queued-job', 'queued', 'next', target, 'scheduled', now, 'queued@example.test', now, now);
  const permission = () => f.db.prepare('SELECT status, reason FROM sales_outreach_permissions WHERE email=?').get(target);
  const queued = () => f.db.prepare("SELECT status FROM sales_outreach_jobs WHERE id='queued-job'").get().status;
  return { ...f, permission, queued };
}

const oneClick = (url, init = {}) => unsubscribe({ env: init.env, request: new Request(url, {
  method: 'POST', body: init.body ?? new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }), headers: init.headers,
}) });

test('an RFC 8058 one-click POST blocks the address at once, without the confirmation page', async t => {
  const f = unsubscribeSetup(t);
  const link = await outreachUnsubscribeLink(f.env, 'sent-job');
  const response = await oneClick(link, { env: f.env });
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /<form/);
  assert.deepEqual({ ...f.permission() }, { status: 'blocked', reason: '수신거부' });
  assert.equal(f.queued(), 'blocked');
  assert.equal((await oneClick(link, { env: f.env })).status, 200, 'a repeated one-click POST is harmless');
});

test('one-click also accepts multipart/form-data', async t => {
  const f = unsubscribeSetup(t);
  const form = new FormData();
  form.set('List-Unsubscribe', 'One-Click');
  assert.equal((await oneClick(await outreachUnsubscribeLink(f.env, 'sent-job'), { env: f.env, body: form })).status, 200);
  assert.equal(f.permission().status, 'blocked');
});

test('one-click with a wrong signature or without the one-click body changes nothing', async t => {
  const f = unsubscribeSetup(t);
  const link = new URL(await outreachUnsubscribeLink(f.env, 'sent-job'));
  const [id, signature] = link.searchParams.get('t').split('.');
  const flipped = signature.slice(0, -1) + (signature.endsWith('A') ? 'B' : 'A');
  const forged = new URL(link);
  forged.searchParams.set('t', `${id}.${flipped}`);
  assert.equal((await oneClick(forged, { env: f.env })).status, 404);
  const swapped = new URL(link);
  swapped.searchParams.set('t', `queued-job.${signature}`);
  assert.equal((await oneClick(swapped, { env: f.env })).status, 404);
  const otherKey = { ...f.env, SALES_OUTREACH_TOKEN_KEY: Buffer.alloc(32, 9).toString('base64url') };
  assert.equal((await oneClick(await outreachUnsubscribeLink(otherKey, 'sent-job'), { env: f.env })).status, 404);
  // A POST to the signed link without List-Unsubscribe=One-Click is not an unsubscribe request.
  assert.equal((await oneClick(link, { env: f.env, body: new URLSearchParams({ other: 'value' }) })).status, 404);
  assert.equal((await oneClick(link, { env: f.env, body: 'List-Unsubscribe=One-Click', headers: { 'content-type': 'text/plain' } })).status, 400);
  assert.equal(f.permission(), undefined);
  assert.equal(f.queued(), 'scheduled');
  const page = await unsubscribe({ env: f.env, request: new Request(link) });
  assert.match(await page.text(), /<form method="post"/, 'GET still shows the confirmation page');
  assert.equal(f.permission(), undefined);
});

function crmState(f) {
  return {
    activities: f.db.prepare("SELECT customer_id, opportunity_id, direction, channel, note FROM sales_activities WHERE id LIKE 'SA-UNSUB-%'").all().map(row => ({ ...row })),
    plan: { ...f.db.prepare("SELECT status, cancel_reason FROM sales_outreach_followups WHERE id='plan-2'").get() },
    opportunity: { ...f.db.prepare("SELECT status, next_contact_date, next_action FROM sales_opportunities WHERE id='first'").get() },
  };
}

function withPlan(f) {
  const now = '2026-12-12T00:00:00.000Z';
  f.db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,approved_at,created_at,updated_at)
    VALUES ('plan-2','first','customer',2,4,'후속 본문','approved',?,?,?)`).run(now, now, now);
  f.db.prepare("UPDATE sales_opportunities SET status='연락 완료', next_contact_date='2026-12-16', next_action='메일 발송 완료 · 후속 메일 2차 발송 예정 (자동 예약)' WHERE id='first'").run();
}

for (const [name, request] of [
  ['the confirmation page', async (f, link) => unsubscribe({ env: f.env, request: new Request(new URL(link).origin + new URL(link).pathname,
    { method: 'POST', body: new URLSearchParams({ t: new URL(link).searchParams.get('t') }) }) })],
  ['one-click', async (f, link) => oneClick(link, { env: f.env })],
]) {
  test(`unsubscribing through ${name} records CRM history and cancels the remaining follow-ups`, async t => {
    const f = unsubscribeSetup(t);
    withPlan(f);
    const link = await outreachUnsubscribeLink(f.env, 'sent-job');
    assert.equal((await request(f, link)).status, 200);
    assert.equal((await request(f, link)).status, 200);
    const state = crmState(f);
    assert.equal(state.activities.length, 1, 'one activity per mail, even when the link is used twice');
    assert.deepEqual(state.activities[0], { customer_id: 'customer', opportunity_id: 'first', direction: 'inbound', channel: 'email',
      note: name === 'one-click' ? '메일 앱의 수신거부(원클릭)로 발송 중지를 요청했습니다.' : '수신거부 링크로 발송 중지를 요청했습니다.' });
    assert.deepEqual(state.plan, { status: 'canceled', cancel_reason: 'RECIPIENT_UNSUBSCRIBED' });
    assert.deepEqual(state.opportunity, { status: '연락 완료', next_contact_date: '', next_action: '' }, 'the automatic next contact is cleared');
    assert.equal(f.permission().status, 'blocked');
  });
}

test('a forged unsubscribe link leaves CRM history and follow-ups untouched', async t => {
  const f = unsubscribeSetup(t);
  withPlan(f);
  const link = new URL(await outreachUnsubscribeLink(f.env, 'sent-job'));
  link.searchParams.set('t', link.searchParams.get('t').slice(0, -2) + 'AA');
  await oneClick(link, { env: f.env });
  const state = crmState(f);
  assert.equal(state.activities.length, 0);
  assert.equal(state.plan.status, 'approved');
  assert.equal(state.opportunity.next_contact_date, '2026-12-16');
});

const kst = offsetDays => new Date(Date.now() + 9 * 3600e3 + offsetDays * 864e5).toISOString().slice(0, 10);

async function sendFirst(t, prepare = () => {}) {
  const f = setup(t);
  const accountId = await f.connect();
  prepare(f);
  const draft = (await f.api(root)).drafts.find(item => item.opportunityId === 'first');
  await f.post('approve', { batchId: crypto.randomUUID(), accountId, scheduledAt: new Date().toISOString(),
    items: [{ opportunityId: 'first', email: target, expectedUpdatedAt: draft.updatedAt }] }, 201);
  assert.equal((await runSalesOutreach(f.env)).sent, 1);
  return { ...f.db.prepare("SELECT status, next_contact_date, next_action FROM sales_opportunities WHERE id='first'").get() };
}

test('after the first mail is sent the opportunity gets a reply-check date three days later', async t => {
  assert.deepEqual(await sendFirst(t), { status: '연락 완료', next_contact_date: kst(3), next_action: '메일 발송 완료 · 회신 확인 (자동 예약)' });
});

test('after the first mail is sent the next contact date follows an approved follow-up', async t => {
  const state = await sendFirst(t, f => {
    const now = new Date().toISOString();
    f.db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,approved_at,created_at,updated_at)
      VALUES ('plan-2','first','customer',2,5,'후속 본문','approved',?,?,?)`).run(now, now, now);
  });
  assert.equal(state.next_contact_date, kst(5));
  assert.equal(state.next_action, '메일 발송 완료 · 후속 메일 2차 발송 예정 (자동 예약)');
});

test('an operator next contact date is kept after sending', async t => {
  const state = await sendFirst(t, f => f.db.prepare("UPDATE sales_opportunities SET next_contact_date='2026-12-31', next_action='전화 확인' WHERE id='first'").run());
  assert.deepEqual(state, { status: '연락 완료', next_contact_date: '2026-12-31', next_action: '전화 확인' });
});
