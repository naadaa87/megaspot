import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';
import { assets } from './helpers/outreach-mail.mjs';
import {
  inSendWindow, nextSendStart, outreachAlerts, outreachClock, outreachPacing, outreachToday, pacedLimit, recordRunnerResult,
  runSalesOutreach, sendWindow,
} from '../functions/api/_sales_outreach.js';
import { onRequest as tick } from '../functions/api/sales-outreach-tick.js';

const root = 'sales-crm/outreach';
const from = 'sender@example.test';
const target = 'team@example.test';
const sendScope = 'https://www.googleapis.com/auth/gmail.send';
const readScope = 'https://www.googleapis.com/auth/gmail.readonly';
const scopes = `openid email ${sendScope} ${readScope}`;
const updatedAt = '2026-12-12T00:00:00.000Z';
const kst = (text) => Date.parse(`${text}+09:00`);
const inWindow = () => Date.parse('2026-12-14T08:55:00Z');
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

function setup(t) {
  const f = fixture();
  t.after(() => { f.db.close(); outreachClock.now = inWindow; outreachPacing.domainGapMs = 0; });
  Object.assign(f.env, {
    SALES_OUTREACH_GMAIL_CLIENT_ID: 'mock-client.apps.googleusercontent.com',
    SALES_OUTREACH_GMAIL_CLIENT_SECRET: 'mock-secret',
    SALES_OUTREACH_TOKEN_KEY: Buffer.alloc(32, 48).toString('base64url'),
    SALES_OUTREACH_RUNNER_SECRET: 'mock-runner-secret-with-sufficient-length',
    SALES_OUTREACH_SENDER_NAME: '공간 영업팀',
    SALES_OUTREACH_SENDER_EMAIL: from,
    SALES_OUTREACH_SENDER_PHONE: '02-1234-5678',
    SALES_OUTREACH_SENDER_ADDRESS: '서울 테스트 주소',
    ASSETS: assets,
  });
  f.db.prepare(`INSERT INTO sales_customers(id,type,name,email,email_permission,created_at,updated_at)
    VALUES ('customer','direct','테스트 고객',?,1,?,?)`).run(target, updatedAt, updatedAt);
  f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,status,created_at,updated_at)
    VALUES ('opportunity','customer','워크숍','메일 제목','메일 본문','연락 완료',?,?)`).run(updatedAt, updatedAt);
  return f;
}

function sentJob(db, { id = 'job-a', thread = 'thread-a', recipient = target, rfc = '<outreach-11111111-2222-3333-4444-555555555555@megaspot.kr>', sentAt = new Date(Date.now() - 3600e3).toISOString(), account = 'account', opportunity = 'opportunity' } = {}) {
  db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,scheduled_at,
    claimed_at,sent_at,provider_message_id,provider_thread_id,rfc_message_id,next_sync_at,created_at,updated_at,step)
    VALUES (?,?,?,'customer',?,?,'(광고) 메일 제목','본문','campaign','sent',?,?,?,?,?,?,?,?,?,1)`)
    .run(id, `batch-${id}`, account, opportunity, recipient, sentAt, sentAt, sentAt, `msg-${id}`, thread, rfc,
      new Date(Date.now() + 864e5).toISOString(), sentAt, sentAt);
}

const b64 = (text) => Buffer.from(text).toString('base64url');
const header = (name, value) => ({ name, value });
const gmailMessage = ({ id, threadId, sender, subject, parts = [], date = Date.now() }) => ({
  id, threadId, internalDate: String(date), snippet: subject, labelIds: ['INBOX'],
  payload: { mimeType: 'multipart/report', headers: [header('From', sender), header('Subject', subject)], parts },
});

// Connects the mock Gmail account for sending and reading, as an operator would.
async function connect({ env, handle, api }) {
  async function consent(mode, accountId) {
    const response = await handle(new Request(`https://local.test/api/admin/${root}/connect`, {
      method: 'POST', headers: { 'x-admin-key': env.ADMIN_KEY, origin: 'https://local.test', 'content-type': 'application/json' },
      body: JSON.stringify({ mode, accountId }),
    }));
    const { authorizeUrl } = await response.json();
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const state = new URL(authorizeUrl).searchParams.get('state');
    await handle(new Request(`https://local.test/api/admin/${root}/oauth/callback?code=mock&state=${state}`, { headers: { cookie } }));
  }
  await consent('send');
  const accountId = (await api(root)).accounts[0].id;
  await consent('read', accountId);
  return accountId;
}

test('the send window defaults to weekdays 09–18 KST, stays inside the legal hours and finds the next opening', () => {
  const hours = ({ start, end, weekends }) => ({ start, end, weekends });
  assert.deepEqual(hours(sendWindow({})), { start: 9, end: 18, weekends: false });
  assert.deepEqual(hours(sendWindow({ SALES_OUTREACH_SEND_HOURS: '8-21', SALES_OUTREACH_SEND_DAYS: 'all' })), { start: 8, end: 21, weekends: true });
  assert.deepEqual(hours(sendWindow({ SALES_OUTREACH_SEND_HOURS: '0-24' })), { start: 9, end: 18, weekends: false }, 'night hours are refused');
  assert.deepEqual(hours(sendWindow({ SALES_OUTREACH_SEND_HOURS: '18-9' })), { start: 9, end: 18, weekends: false });
  const win = sendWindow({});
  assert.equal(inSendWindow(win, kst('2026-12-14T08:59:00')), false);
  assert.equal(inSendWindow(win, kst('2026-12-14T09:00:00')), true);
  assert.equal(inSendWindow(win, kst('2026-12-14T17:59:00')), true);
  assert.equal(inSendWindow(win, kst('2026-12-14T18:00:00')), false);
  assert.equal(inSendWindow(win, kst('2026-12-19T10:00:00')), false, 'Saturday');
  assert.equal(inSendWindow({ ...win, weekends: true }, kst('2026-12-19T10:00:00')), true);
  assert.equal(nextSendStart(win, kst('2026-12-14T07:00:00')), kst('2026-12-14T09:00:00'));
  assert.equal(nextSendStart(win, kst('2026-12-14T12:30:00')), kst('2026-12-14T12:30:00'));
  assert.equal(nextSendStart(win, kst('2026-12-18T18:30:00')), kst('2026-12-21T09:00:00'), 'Friday evening waits for Monday');
  assert.equal(nextSendStart(win, kst('2026-12-20T00:05:00')), kst('2026-12-21T09:00:00'));
});

test('campaign mail due at night waits for the window; an unusable Gmail token puts it back in the queue', async t => {
  const { db, env } = setup(t);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  db.prepare(`INSERT INTO sales_outreach_accounts(id,email,status,scopes,refresh_cipher,created_at,updated_at)
    VALUES ('account',?,'connected',?,'internal-cipher',?,?)`).run(from, sendScope, updatedAt, updatedAt);
  db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,scheduled_at,rfc_message_id,created_at,updated_at)
    VALUES ('night','batch','account','customer','opportunity',?,'(광고) 제목','본문','campaign','scheduled',?,'<outreach-night@megaspot.kr>',?,?)`)
    .run(target, new Date(Date.now() - 60e3).toISOString(), updatedAt, updatedAt);
  outreachClock.now = () => kst('2026-12-14T22:10:00');
  assert.equal((await runSalesOutreach(env)).claimed, 0);
  assert.equal(db.prepare("SELECT status FROM sales_outreach_jobs WHERE id='night'").get().status, 'scheduled');
  outreachClock.now = () => kst('2026-12-15T09:00:00');
  assert.equal((await runSalesOutreach(env)).claimed, 1, 'the next opening takes what waited');
  // The stored Gmail token is unusable, so nothing was sent: the mail waits and the account asks to be connected again.
  assert.deepEqual({ ...db.prepare("SELECT status, error_code AS code FROM sales_outreach_jobs WHERE id='night'").get() },
    { status: 'scheduled', code: 'GMAIL_REAUTHORIZE' });
  assert.equal(db.prepare("SELECT status FROM sales_outreach_accounts WHERE id='account'").get().status, 'reauthorization');
  assert.equal((await runSalesOutreach(env)).claimed, 0, 'nothing more goes from that account until it is connected again');
});

test('one Gmail search finds new mail and bounces; a bounce blocks the address, a delay notice does not', async t => {
  const f = setup(t);
  const { db, env, api } = f;
  const rfc = '<outreach-11111111-2222-3333-4444-555555555555@mail.gmail.com>';
  const reads = [];
  let bounces = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access', refresh_token: 'refresh', scope: scopes, expires_in: 3600 });
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return Response.json({ email: from, email_verified: true });
    if (url.startsWith(`${GMAIL}/messages?`)) {
      const query = new URL(url).searchParams.get('q');
      if (/mailer-daemon/.test(query)) return Response.json({ messages: bounces.map(({ id }) => ({ id, threadId: `own-${id}` })) });
      return Response.json({ messages: [{ id: 'reply-1', threadId: 'thread-a' }] });
    }
    const single = url.match(/\/messages\/([a-z0-9-]+)\?format=full$/);
    if (single) {
      reads.push(single[1]);
      const notice = bounces.find(item => item.id === single[1]);
      return Response.json(gmailMessage({ id: notice.id, threadId: `own-${notice.id}`, sender: notice.sender, subject: notice.subject, parts: notice.parts }));
    }
    if (url === `${GMAIL}/threads/thread-a?format=full` || url === `${GMAIL}/threads/thread-b?format=full`) {
      reads.push(url.includes('thread-a') ? 'thread-a' : 'thread-b');
      return Response.json({ messages: [] });
    }
    assert.fail(`Unexpected request ${url}`);
  });
  const accountId = await connect(f);
  db.prepare("UPDATE sales_outreach_accounts SET id='account'").run();
  sentJob(db, { rfc });
  db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,status,created_at,updated_at)
    VALUES ('opportunity-b','customer','세미나','제목','본문','연락 완료',?,?)`).run(updatedAt, updatedAt);
  sentJob(db, { id: 'job-b', thread: 'thread-b', recipient: 'other@example.test', rfc: '<outreach-99999999-2222-3333-4444-555555555555@megaspot.kr>', opportunity: 'opportunity-b' });
  assert.ok(accountId);

  bounces = [
    { id: 'delay-1', sender: 'mailer-daemon@googlemail.com', subject: 'Delivery Status Notification (Delay)',
      parts: [{ mimeType: 'text/plain', body: { data: b64(`Message-ID: ${rfc}`) } }] },
    { id: 'bounce-1', sender: 'MAILER-DAEMON@naver.com', subject: '메일 발송 실패 안내 (Undelivered Mail)',
      parts: [{ mimeType: 'message/rfc822', headers: [header('Message-ID', rfc)], parts: [] }] },
  ];
  await runSalesOutreach(env, { syncOnly: true });
  assert.ok(reads.includes('thread-a'), 'the thread with new mail is read at once');
  assert.ok(!reads.includes('thread-b') || reads.indexOf('thread-a') < reads.indexOf('thread-b'));
  const reply = db.prepare("SELECT job_id AS job, kind, sender FROM sales_outreach_replies").all();
  assert.deepEqual(reply.map(row => ({ ...row })), [{ job: 'job-a', kind: 'bounce', sender: 'mailer-daemon@naver.com' }], 'the delay notice is not a bounce');
  const grant = db.prepare('SELECT status, reason FROM sales_outreach_permissions WHERE email=?').get(target);
  assert.deepEqual({ ...grant }, { status: 'blocked', reason: '반송' });
  const next = Date.parse(db.prepare("SELECT next_sync_at FROM sales_outreach_jobs WHERE id='job-a'").get().next_sync_at);
  assert.ok(Math.abs(next - (Date.now() + 3600e3)) < 60e3, 'a thread sent today is re-checked hourly');

  // A notice without the original Message-ID is matched by the failed recipient address.
  reads.length = 0;
  bounces = [{ id: 'bounce-2', sender: 'postmaster@daum.net', subject: 'Undeliverable: (광고) 메일 제목',
    parts: [{ mimeType: 'message/delivery-status', body: { data: b64('Reporting-MTA: dns; daum.net\nFinal-Recipient: rfc822; other@example.test\nAction: failed') } }] }];
  await runSalesOutreach(env, { syncOnly: true });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sales_outreach_replies WHERE job_id='job-b' AND kind='bounce'").get().n, 1);
  assert.equal(db.prepare('SELECT status FROM sales_outreach_permissions WHERE email=?').get('other@example.test').status, 'blocked');
  await runSalesOutreach(env, { syncOnly: true });
  assert.equal(reads.filter(item => item === 'bounce-2').length, 1, 'a stored bounce is not read again');

  const overview = await api(root);
  assert.deepEqual(overview.bounceRate, { sent: 2, bounced: 2, days: 30 });
  // The 반송 list shows each bounced mail once, latest bounce first, with the notice's subject as the reason.
  assert.deepEqual(overview.bouncedMail.map(item => [item.id, item.recipient, item.bounced]),
    [['job-b', 'other@example.test', true], ['job-a', target, true]]);
  assert.equal(overview.bouncedMail[0].bounceSubject, 'Undeliverable: (광고) 메일 제목');
  assert.equal(overview.bouncedMail[0].bounceSender, 'postmaster@daum.net');
  // Gmail's snippet is HTML-escaped; the list gives plain text, also for notices stored before this was decoded.
  db.prepare("UPDATE sales_outreach_replies SET snippet=? WHERE job_id='job-b'").run('Your message couldn&#39;t be delivered &amp; &quot;x&quot; &#x27;y&#x27;');
  assert.equal((await api(root)).bouncedMail[0].bounceSnippet, `Your message couldn't be delivered & "x" 'y'`);
  assert.equal(overview.configuration.sendWindow.start, 9);
  assert.ok(overview.configuration.sendWindow.holidays.includes('2027-02-09'));
});

test('a bounce inside the original thread blocks the address too', async t => {
  const f = setup(t);
  const { db, env } = f;
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access', refresh_token: 'refresh', scope: scopes });
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return Response.json({ email: from, email_verified: true });
    if (url.startsWith(`${GMAIL}/messages?`)) return Response.json({});
    if (url === `${GMAIL}/threads/thread-a?format=full`) {
      return Response.json({ messages: [gmailMessage({ id: 'dsn', threadId: 'thread-a', sender: 'mailer-daemon@googlemail.com', subject: 'Delivery Status Notification (Failure)' })] });
    }
    assert.fail(`Unexpected request ${url}`);
  });
  await connect(f);
  db.prepare("UPDATE sales_outreach_accounts SET id='account'").run();
  sentJob(db);
  db.prepare("UPDATE sales_outreach_jobs SET next_sync_at=?").run(new Date(Date.now() - 60e3).toISOString());
  await runSalesOutreach(env, { syncOnly: true });
  assert.equal(db.prepare("SELECT kind FROM sales_outreach_replies").get().kind, 'bounce');
  assert.equal(db.prepare('SELECT reason FROM sales_outreach_permissions WHERE email=?').get(target).reason, '반송');
});

test('alerts name a lapsed Gmail connection, a stopped or failing runner, unknown results and a bounce surge', async t => {
  const { db, env, api } = setup(t);
  db.prepare(`INSERT INTO sales_outreach_accounts(id,email,status,scopes,refresh_cipher,created_at,updated_at)
    VALUES ('account',?,'connected',?,'cipher',?,?)`).run(from, scopes, updatedAt, updatedAt);
  assert.deepEqual(await outreachAlerts(env), [], 'nothing to run, nothing to warn about');

  sentJob(db);
  assert.deepEqual((await outreachAlerts(env)).map(item => item.code), ['RUNNER_STALE'], 'tracked mail but no runner record');
  const authorization = { authorization: `Bearer ${env.SALES_OUTREACH_RUNNER_SECRET}` };
  assert.equal((await tick({ request: new Request('https://local.test/api/sales-outreach-tick', { method: 'POST', headers: authorization }), env })).status, 200);
  assert.deepEqual(await outreachAlerts(env), [], 'the runner pass was recorded');
  await recordRunnerResult(env, { ok: false, code: 'D1_ERROR' });
  assert.deepEqual((await outreachAlerts(env)).map(item => item.code), ['RUNNER_FAILED']);
  db.prepare("UPDATE settings SET value=json_set(value,'$.lastOkAt',?) WHERE key='sales_outreach_runner'").run(new Date(Date.now() - 3600e3).toISOString());
  assert.deepEqual((await outreachAlerts(env)).map(item => item.code), ['RUNNER_STALE']);
  await recordRunnerResult(env, { ok: true });

  db.prepare("UPDATE sales_outreach_accounts SET status='reauthorization'").run();
  db.prepare("UPDATE sales_outreach_jobs SET status='uncertain'").run();
  for (let index = 0; index < 20; index++) {
    sentJob(db, { id: `sent-${index}`, thread: `t-${index}`, recipient: `r${index}@example.test`, rfc: `<outreach-${index}@megaspot.kr>` });
  }
  for (let index = 0; index < 5; index++) {
    db.prepare(`INSERT INTO sales_outreach_replies(id,account_id,job_id,provider_message_id,sender,kind,received_at,created_at)
      VALUES (?,?,?,?,'mailer-daemon@example.test','bounce',?,?)`).run(`r-${index}`, 'account', `sent-${index}`, `m-${index}`, new Date().toISOString(), new Date().toISOString());
  }
  const codes = (await outreachAlerts(env)).map(item => item.code);
  assert.deepEqual(codes, ['GMAIL_REAUTHORIZE', 'UNCERTAIN', 'BOUNCE_SURGE']);
  assert.deepEqual((await outreachToday(env)).alerts.map(item => item.code), codes);
  assert.deepEqual((await api(`${root}/alerts`)).alerts.map(item => item.code), codes);
  const crm = await api('sales-crm');
  assert.deepEqual(crm.mailToday.alerts.map(item => item.code), codes);

  // "반송 확인함" leaves earlier bounces out of the warning; the shown bounce rate still counts them.
  const seen = await api(`${root}/alerts/bounce-ack`, 'POST', {});
  assert.deepEqual(seen.alerts.map(item => item.code), ['GMAIL_REAUTHORIZE', 'UNCERTAIN']);
  assert.deepEqual((await outreachToday(env)).alerts.map(item => item.code), ['GMAIL_REAUTHORIZE', 'UNCERTAIN']);
  assert.equal((await api(root)).bounceRate.bounced, 5);
  // New bounces after it raise the warning again.
  const later = new Date(Date.now() + 1000).toISOString();
  for (let index = 5; index < 10; index++) {
    db.prepare(`INSERT INTO sales_outreach_replies(id,account_id,job_id,provider_message_id,sender,kind,received_at,created_at)
      VALUES (?,?,?,?,'mailer-daemon@example.test','bounce',?,?)`).run(`r-${index}`, 'account', `sent-${index}`, `m-${index}`, later, later);
  }
  assert.deepEqual((await outreachAlerts(env)).map(item => item.code), ['GMAIL_REAUTHORIZE', 'UNCERTAIN', 'BOUNCE_SURGE']);
  assert.match((await outreachAlerts(env)).at(-1).text, /24시간 5통/);
});
