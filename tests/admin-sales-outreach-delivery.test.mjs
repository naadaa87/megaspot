import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';
import { assets, SEND_URL, UPLOAD_URL } from './helpers/outreach-mail.mjs';
import {
  outreachAlerts, outreachClock, outreachPacing, outreachToday, pacedLimit, recordRunnerResult, runSalesOutreach, sendWindow,
} from '../functions/api/_sales_outreach.js';

const root = 'sales-crm/outreach';
const from = 'sender@example.test';
const scopes = 'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly';
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const stamp = '2026-12-12T00:00:00.000Z';
const pinned = () => Date.parse('2026-12-14T08:55:00Z');
const kst = (text) => Date.parse(`${text}+09:00`);
const header = (name, value) => ({ name, value });

// A connected Gmail account and a mock mailbox: `responses` are consumed by the next sends (a Response, or
// undefined for success), `search(q)` answers mailbox searches, `messages` and `threads` answer reads.
async function setup(t, env = {}) {
  const f = fixture();
  t.after(() => { f.db.close(); outreachClock.now = pinned; outreachPacing.domainGapMs = 0; });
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
    ...env,
  });
  const gmail = { responses: [], sent: [], searches: [], reads: [], search: () => [], messages: {}, threads: {} };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access', refresh_token: 'refresh', scope: scopes, expires_in: 3600 });
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return Response.json({ email: from, email_verified: true });
    if (url === SEND_URL || url === UPLOAD_URL) {
      const answer = gmail.responses.shift();
      const raw = JSON.parse(init.body).raw;
      gmail.sent.push(Buffer.from(raw, 'base64url').toString().match(/^To: <([^>]+)>/m)[1]);
      return answer || Response.json({ id: `sent-${gmail.sent.length}`, threadId: `thread-${gmail.sent.length}` });
    }
    if (url.startsWith(`${GMAIL}/messages?`)) {
      const query = new URL(url).searchParams.get('q');
      gmail.searches.push(query);
      return Response.json({ messages: gmail.search(query) });
    }
    const single = url.match(/\/messages\/([A-Za-z0-9_-]+)\?format=/);
    if (single) {
      gmail.reads.push(single[1]);
      return Response.json(gmail.messages[single[1]]);
    }
    const thread = url.match(/\/threads\/([A-Za-z0-9_-]+)\?format=full$/);
    if (thread) return Response.json({ messages: gmail.threads[thread[1]] || [] });
    assert.fail(`Unexpected request ${url}`);
  });
  for (const mode of ['send', 'read']) {
    const accountId = mode === 'read' ? (await f.api(root)).accounts[0].id : undefined;
    const response = await f.handle(new Request(`https://local.test/api/admin/${root}/connect`, {
      method: 'POST', headers: { 'x-admin-key': f.env.ADMIN_KEY, origin: 'https://local.test', 'content-type': 'application/json' },
      body: JSON.stringify({ mode, accountId }),
    }));
    const { authorizeUrl } = await response.json();
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const state = new URL(authorizeUrl).searchParams.get('state');
    await f.handle(new Request(`https://local.test/api/admin/${root}/oauth/callback?code=mock&state=${state}`, { headers: { cookie } }));
  }
  const accountId = (await f.api(root)).accounts[0].id;
  await recordRunnerResult(f.env, { ok: true });
  const customer = (id, address) => {
    f.db.prepare(`INSERT OR IGNORE INTO sales_customers(id,type,name,email,created_at,updated_at) VALUES (?,'direct',?,?,?,?)`)
      .run(id, `고객 ${id}`, address, stamp, stamp);
    f.db.prepare(`INSERT OR IGNORE INTO sales_opportunities(id,customer_id,title,subject,body,status,created_at,updated_at)
      VALUES (?,?,'행사','제목','본문','연락 완료',?,?)`).run(`o-${id}`, id, stamp, stamp);
  };
  // A first mail waiting to go out, `minutes` after the others so the order is fixed.
  let order = 0;
  const queue = (id, address) => {
    customer(id, address);
    const due = new Date(Date.now() - 3600e3 + order++ * 1000).toISOString();
    f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
      scheduled_at,rfc_message_id,created_at,updated_at) VALUES (?,?,?,?,?,?,'(광고) 제목','본문','campaign','scheduled',?,?,?,?)`)
      .run(id, `batch-${id}`, accountId, id, `o-${id}`, address, due, `<outreach-${id}@megaspot.kr>`, due, due);
  };
  const sent = (id, address, { thread = `thread-${id}`, ago = 3600e3 } = {}) => {
    customer(id, address);
    const at = new Date(Date.now() - ago).toISOString();
    f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
      scheduled_at,claimed_at,sent_at,provider_message_id,provider_thread_id,rfc_message_id,next_sync_at,created_at,updated_at,step)
      VALUES (?,?,?,?,?,?,'(광고) 제목','본문','campaign','sent',?,?,?,?,?,?,?,?,?,1)`).run(id, `batch-${id}`, accountId, id, `o-${id}`,
      address, at, at, at, `msg-${id}`, thread, `<outreach-${id}@megaspot.kr>`, new Date(Date.now() + 864e5).toISOString(), at, at);
  };
  const job = (id) => ({ ...f.db.prepare('SELECT status, error_code AS code FROM sales_outreach_jobs WHERE id=?').get(id) });
  return { ...f, gmail, accountId, customer, queue, sent, job };
}

const status = (code, body = {}, headers = {}) => new Response(JSON.stringify(body), { status: code, headers });

test('a Gmail limit or lost authorization puts the mail back in the queue; only a malformed message fails', async t => {
  const f = await setup(t);
  f.queue('a', 'a@corp-a.example');
  f.queue('b', 'b@corp-b.example');
  f.queue('c', 'c@corp-c.example');

  f.gmail.responses.push(status(429, {}, { 'retry-after': '600' }));
  assert.equal((await runSalesOutreach(f.env)).claimed, 1, 'the rest of the run stops for the limited account');
  assert.deepEqual(f.job('a'), { status: 'scheduled', code: 'GMAIL_RATE_LIMITED' });
  assert.deepEqual(f.gmail.sent, ['a@corp-a.example']);
  assert.deepEqual((await outreachAlerts(f.env)).map(item => item.code), ['GMAIL_PAUSED']);
  assert.equal((await runSalesOutreach(f.env)).claimed, 0, 'the account stays paused until the saved time');

  f.db.prepare("UPDATE settings SET value='{}' WHERE key='sales_outreach_backoff'").run();
  f.gmail.responses.push(status(401));
  await runSalesOutreach(f.env);
  assert.deepEqual(f.job('a'), { status: 'scheduled', code: 'GMAIL_REAUTHORIZE' });
  assert.equal(f.db.prepare('SELECT status FROM sales_outreach_accounts').get().status, 'reauthorization');
  assert.deepEqual((await outreachAlerts(f.env)).map(item => item.code), ['GMAIL_REAUTHORIZE']);

  f.db.prepare("UPDATE sales_outreach_accounts SET status='connected'").run();
  f.gmail.responses.push(status(400));
  const run = await runSalesOutreach(f.env);
  assert.deepEqual([run.claimed, run.sent], [3, 2]);
  assert.deepEqual(f.job('a'), { status: 'failed', code: 'GMAIL_REJECTED' });
  assert.deepEqual([f.job('b').status, f.job('c').status], ['sent', 'sent']);

  // A daily quota pauses the account until the next day's window: Monday 17:55 → Tuesday 09:00 KST.
  f.queue('d', 'd@corp-d.example');
  f.gmail.responses.push(status(403, { error: { code: 403, errors: [{ reason: 'dailyLimitExceeded' }] } }));
  await runSalesOutreach(f.env);
  assert.deepEqual(f.job('d'), { status: 'scheduled', code: 'GMAIL_DAILY_LIMIT' });
  const pause = JSON.parse(f.db.prepare("SELECT value FROM settings WHERE key='sales_outreach_backoff'").get().value)[f.accountId];
  assert.ok(Math.abs(Date.parse(pause.until) - Date.now() - (15 * 3600e3 + 5 * 60e3)) < 60e3);
});

test('a server error leaves the result unknown; the mailbox search records it as sent or closes it as not sent', async t => {
  const f = await setup(t);
  f.queue('a', 'a@corp-a.example');
  f.gmail.responses.push(status(503));
  await runSalesOutreach(f.env);
  assert.deepEqual(f.job('a'), { status: 'uncertain', code: 'GMAIL_RESULT_UNKNOWN' });
  assert.deepEqual((await outreachAlerts(f.env)).map(item => item.code), ['GMAIL_PAUSED', 'UNCERTAIN']);

  f.queue('b', 'b@corp-b.example');
  f.queue('c', 'c@corp-c.example');
  const hourAgo = new Date(Date.now() - 61 * 60e3).toISOString();
  f.db.prepare("UPDATE sales_outreach_jobs SET status='uncertain',error_code='GMAIL_RESULT_UNKNOWN',claimed_at=?,updated_at=? WHERE id='b'").run(hourAgo, hourAgo);
  f.db.prepare("UPDATE sales_outreach_jobs SET status='uncertain',error_code='GMAIL_RESULT_UNKNOWN',claimed_at=?,updated_at=? WHERE id='c'")
    .run(new Date().toISOString(), new Date().toISOString());
  f.gmail.search = (query) => query.includes('rfc822msgid:outreach-a@megaspot.kr') ? [{ id: 'found-a', threadId: 'thread-found' }] : [];
  const run = await runSalesOutreach(f.env, { syncOnly: true });
  assert.equal(run.settled, 2);
  assert.ok(f.gmail.searches.includes('in:anywhere rfc822msgid:outreach-a@megaspot.kr'));
  assert.equal(f.job('a').status, 'sent', 'found in the mailbox: it went out');
  assert.equal(f.db.prepare("SELECT provider_thread_id AS t FROM sales_outreach_jobs WHERE id='a'").get().t, 'thread-found');
  assert.deepEqual(f.job('b'), { status: 'failed', code: 'GMAIL_NOT_SENT' }, 'absent an hour after the attempt: never re-sent');
  assert.equal(f.job('c').status, 'uncertain', 'a recent attempt is checked again later');
  assert.ok(Date.parse(f.db.prepare("SELECT next_sync_at AS n FROM sales_outreach_jobs WHERE id='c'").get().n) > Date.now());
  assert.equal(f.gmail.sent.length, 1);
});

test('the daily limit counts customer mail only, spreads over the window and spaces mail to one company', async t => {
  const window = sendWindow({});
  assert.equal(pacedLimit(window, 100, kst('2026-12-14T07:00:00')), 1);
  assert.equal(pacedLimit(window, 100, kst('2026-12-14T09:00:00')), 1);
  assert.equal(pacedLimit(window, 100, kst('2026-12-14T13:30:00')), 51);
  assert.equal(pacedLimit(window, 100, kst('2026-12-14T17:55:00')), 100);
  assert.equal(pacedLimit(window, 20, kst('2026-12-14T12:00:00')), 7);

  const f = await setup(t, { SALES_OUTREACH_DAILY_LIMIT: '2' });
  for (let index = 0; index < 3; index++) {
    const at = new Date(Date.now() - index * 60e3).toISOString();
    f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,recipient,subject,body,mode,status,scheduled_at,claimed_at,sent_at,
      rfc_message_id,created_at,updated_at) VALUES (?,?,?,?,'시험','본문','test','sent',?,?,?,?,?,?)`)
      .run(`test-${index}`, `test-${index}`, f.accountId, from, at, at, at, `<test-${index}@megaspot.kr>`, at, at);
  }
  f.queue('a', 'a@corp-a.example');
  f.queue('b', 'b@corp-b.example');
  f.queue('c', 'c@corp-c.example');
  assert.equal((await runSalesOutreach(f.env)).sent, 2, 'three test mails today do not use up the customer limit');
  assert.equal(f.job('c').status, 'scheduled');
  assert.equal((await outreachToday(f.env)).usedToday, 2);
  assert.equal((await f.api(root)).accounts[0].usedToday, 2);

  f.db.prepare("DELETE FROM sales_outreach_jobs WHERE mode='campaign'").run();
  f.env.SALES_OUTREACH_DAILY_LIMIT = '20';
  outreachPacing.domainGapMs = 15 * 60e3;
  f.queue('d', 'one@sports.example');
  f.queue('e', 'two@sports.example');
  f.queue('g', 'x@naver.com');
  f.queue('h', 'y@naver.com');
  await runSalesOutreach(f.env);
  assert.deepEqual(f.gmail.sent.slice(-3), ['one@sports.example', 'x@naver.com', 'y@naver.com'], 'free mail domains have no gap');
  assert.equal(f.job('e').status, 'scheduled');
  f.db.prepare("UPDATE sales_outreach_jobs SET claimed_at=? WHERE id='d'").run(new Date(Date.now() - 16 * 60e3).toISOString());
  await runSalesOutreach(f.env);
  assert.equal(f.job('e').status, 'sent');
});

test('a reply written as a new mail, or by a colleague at the customer company, is linked and stops follow-ups', async t => {
  const f = await setup(t);
  f.sent('a', 'lead@corp-a.example');
  f.sent('b', 'one@shared.example');
  f.customer('c', 'two@shared.example');
  const inbound = [
    { id: 'colleague', threadId: 'new-1', sender: '김담당 <kim@corp-a.example>' },
    { id: 'shared', threadId: 'new-2', sender: 'other@shared.example' },
    { id: 'stranger', threadId: 'new-3', sender: 'news@elsewhere.example' },
  ];
  for (const item of inbound) {
    f.gmail.messages[item.id] = { id: item.id, threadId: item.threadId, internalDate: String(Date.now()), snippet: '견적 문의드립니다.',
      labelIds: ['INBOX'], payload: { headers: [header('From', item.sender), header('Subject', '대관 문의')] } };
  }
  f.gmail.search = (query) => query.includes('-in:sent') ? inbound.map(({ id, threadId }) => ({ id, threadId })) : [];
  const run = await runSalesOutreach(f.env, { syncOnly: true });
  assert.equal(run.received, 1);
  const replies = f.db.prepare('SELECT job_id AS job, sender, kind FROM sales_outreach_replies').all().map(row => ({ ...row }));
  assert.deepEqual(replies, [{ job: 'a', sender: 'kim@corp-a.example', kind: 'reply' }]);
  assert.equal(f.db.prepare("SELECT status FROM sales_opportunities WHERE id='o-a'").get().status, '회신');
  assert.equal(f.db.prepare("SELECT status FROM sales_opportunities WHERE id='o-b'").get().status, '연락 완료',
    'a domain two customers share does not say which one wrote');
  assert.ok(f.gmail.reads.every(id => f.gmail.searches.length && ['colleague', 'shared', 'stranger'].includes(id)));
  await runSalesOutreach(f.env, { syncOnly: true });
  assert.equal(f.gmail.reads.length, 3, 'each inbound mail is read once');
});

test('right before a follow-up, mail from the customer outside the thread stops it', async t => {
  const f = await setup(t);
  f.sent('a', 'lead@corp-a.example', { thread: 'thread-a', ago: 4 * 864e5 });
  const rfc = '<outreach-a@megaspot.kr>';
  f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,rfc_message_id,created_at,updated_at,step,thread_id,in_reply_to,reference_ids)
    VALUES ('a2','followup-a',?,'a','o-a','lead@corp-a.example','(광고) 제목','두 번째','campaign','scheduled',?,'<outreach-a2@megaspot.kr>',?,?,2,'thread-a',?,?)`)
    .run(f.accountId, new Date(Date.now() - 60e3).toISOString(), stamp, stamp, rfc, rfc);
  f.db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,job_id,created_at,updated_at)
    VALUES ('f2','o-a','a',2,3,'두 번째','queued','a2',?,?)`).run(stamp, stamp);
  f.gmail.threads['thread-a'] = [{ id: 'msg-a', threadId: 'thread-a', internalDate: String(Date.now() - 4 * 864e5), labelIds: ['SENT'],
    payload: { headers: [header('From', from), header('Message-ID', rfc)] } }];
  f.gmail.messages.answer = { id: 'answer', threadId: 'thread-new', internalDate: String(Date.now() - 864e5), snippet: '자료 잘 받았습니다.',
    labelIds: ['INBOX'], payload: { headers: [header('From', 'lead@corp-a.example'), header('Subject', '메가스팟 문의')] } };
  f.gmail.search = (query) => query.includes('from:(lead@corp-a.example') ? [{ id: 'answer', threadId: 'thread-new' }] : [];
  await runSalesOutreach(f.env);
  assert.deepEqual(f.job('a2'), { status: 'blocked', code: 'FOLLOWUP_OUTSIDE_REPLY' });
  assert.equal(f.gmail.sent.length, 0);
  const search = f.gmail.searches.find(query => query.includes('from:(lead@corp-a.example'));
  assert.match(search, /from:\(lead@corp-a\.example OR @corp-a\.example\)/, 'the customer alone uses its company domain');
  assert.equal(f.db.prepare("SELECT kind FROM sales_outreach_replies WHERE job_id='a'").get().kind, 'reply');
  assert.equal(f.db.prepare("SELECT status FROM sales_outreach_followups WHERE id='f2'").get().status, 'canceled');
});

test('one approval takes up to 100 drafts', async t => {
  const f = await setup(t);
  const items = Array.from({ length: 101 }, (_, index) => ({ opportunityId: `o-${index}`, email: `x${index}@example.test`, expectedUpdatedAt: stamp }));
  const refused = await f.api(`${root}/approve`, 'POST', { batchId: 'too-many', accountId: f.accountId, scheduledAt: new Date().toISOString(), items }, 400);
  assert.match(refused.error, /1~100개/);
});
