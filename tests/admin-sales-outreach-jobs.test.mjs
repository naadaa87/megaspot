import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';
import { runSalesOutreach } from '../functions/api/_sales_outreach.js';
import { assets, SEND_URL, UPLOAD_URL, sentMail } from './helpers/outreach-mail.mjs';

const root = 'sales-crm/outreach';
const from = 'sender@example.test';
const target = 'team@example.test';
const sendScope = 'https://www.googleapis.com/auth/gmail.send';
const readScope = 'https://www.googleapis.com/auth/gmail.readonly';
const scopes = `openid email ${sendScope} ${readScope}`;
const updatedAt = '2026-12-12T00:00:00.000Z';

function setup(t) {
  const f = fixture();
  t.after(() => f.db.close());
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
  f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,created_at,updated_at)
    VALUES ('opportunity','customer','워크숍','고유 메일 제목','개별 메일 본문',?,?)`).run(updatedAt, updatedAt);
  const post = (path, data, status) => f.api(`${root}/${path}`, 'POST', data, status);
  const permission = (status, extras = {}) => ({
    customerId: 'customer', email: target, status, reason: '행사 장소 정보 수신을 요청함', proof: '확인된 내부 수신 기록', ...extras,
  });
  const approval = (batchId, accountId, time = Date.now() + 3600e3) => ({
    batchId, accountId, scheduledAt: new Date(time).toISOString(),
    items: [{ opportunityId: 'opportunity', email: target, expectedUpdatedAt: updatedAt }],
  });
  return { ...f, post, permission, approval };
}

test('campaign approval uses current individual drafts and address proof, with immutable normalized content', async t => {
  const { db, env, api, handle, post, permission, approval } = setup(t);
  db.prepare(`INSERT INTO sales_outreach_accounts(id,email,status,scopes,refresh_cipher,created_at,updated_at)
    VALUES ('account',?,'connected',?,'internal-cipher',?,?)`).run(from, sendScope, updatedAt, updatedAt);
  const unauthorized = await handle(new Request(`https://local.test/api/admin/${root}`));
  assert.equal(unauthorized.status, 401);
  const initial = await api(root + '?q=' + encodeURIComponent('고유 메일 제목'));
  assert.equal(initial.drafts[0].recipients[0].permissionStatus, 'allowed', 'an address with no record may be mailed');
  assert.equal(initial.configuration.campaignReady, true);
  assert.doesNotMatch(JSON.stringify(initial), /internal-cipher|mock-secret|mock-runner-secret/);
  await post('permission', permission('blocked'));
  assert.equal((await post('approve', approval('batch', 'account'), 409)).code, 'OUTREACH_PERMISSION_REQUIRED', 'only a blocked address stops approval');
  await post('permission', permission('allowed', { email: 'arbitrary@example.test' }), 400);
  assert.equal((await post('permission', permission('allowed'))).permissionStatus, 'allowed');
  const submission = approval('batch', 'account');
  const stale = { ...submission, items: [{ ...submission.items[0], expectedUpdatedAt: 'stale version' }] };
  assert.equal((await post('approve', stale, 409)).code, 'OUTREACH_DRAFT_CHANGED');
  const noRunner = env.SALES_OUTREACH_RUNNER_SECRET;
  env.SALES_OUTREACH_RUNNER_SECRET = 'short';
  assert.equal((await api(root)).configuration.runnerConfigured, false);
  assert.equal((await post('approve', submission, 503)).code, 'OUTREACH_UNCONFIGURED');
  env.SALES_OUTREACH_RUNNER_SECRET = noRunner;
  db.prepare("UPDATE sales_opportunities SET send_state='발송 완료'").run();
  assert.equal((await post('approve', submission, 409)).code, 'OUTREACH_CONTACTED');
  db.prepare("UPDATE sales_opportunities SET send_state='Gmail 초안 열림'").run();
  assert.equal((await post('approve', submission, 201)).queued, 1);
  assert.equal((await post('approve', submission)).existing, 1);
  assert.equal((await post('approve', approval('batch-two', 'account'), 409)).code, 'OUTREACH_ACTIVE_RECIPIENT');
  const job = db.prepare('SELECT * FROM sales_outreach_jobs').get();
  assert.equal(job.subject, '고유 메일 제목', 'the subject goes as written, without (광고)');
  assert.match(job.body, /^개별 메일 본문[\s\S]*수신거부[\s\S]*https:\/\/megaspot\.kr\//);
  const shown = (await api(`${root}/jobs/${job.id}`)).job;
  assert.deepEqual({ subject: shown.subject, body: shown.body, recipient: shown.recipient, customerName: shown.customerName },
    { subject: job.subject, body: job.body, recipient: target, customerName: '테스트 고객' }, 'the scheduled list shows the mail as it will go out');
  assert.equal((await api(`${root}/jobs/missing-job`, 'GET', undefined, 404)).code, 'OUTREACH_JOB');
  await post('permission', permission('blocked'));
  assert.equal(db.prepare('SELECT status FROM sales_outreach_jobs WHERE id=?').get(job.id).status, 'blocked');
  assert.equal(db.prepare('SELECT email_permission FROM sales_customers').get().email_permission, 1);
});

test('Gmail acceptance and replies update tracked campaign only, and ambiguous sends stay held', async t => {
  const { db, env, handle, api, post, permission, approval } = setup(t);
  let sendCount = 0;
  let mode = 'ok';
  let thread = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      if (mode === 'revoke' && init.body.get('grant_type') === 'refresh_token') {
        await post('permission', permission('blocked'));
      }
      return Response.json({ access_token: 'test-access-token', refresh_token: 'test-refresh-token', scope: scopes });
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return Response.json({ email: from, email_verified: true });
    if (url === SEND_URL || url === UPLOAD_URL) {
      sendCount++;
      const { mime } = sentMail(url, init);
      assert.match(mime, new RegExp(`To: <${sendCount === 1 ? from : target}>`));
      if (mode === 'unknown') throw new Error('mock network interruption');
      return Response.json({ id: `message-${sendCount}`, threadId: `thread-${sendCount}` });
    }
    if (/^https:\/\/gmail\.googleapis\.com\/gmail\/v1\/users\/me\/threads\/thread-[12]\?format=full$/.test(url)) {
      return Response.json({ messages: url.includes('thread-2') ? thread : [] });
    }
    assert.fail(`Unexpected request ${url}`);
  });
  async function consent(mode, accountId) {
    const request = new Request(`https://local.test/api/admin/${root}/connect`, {
      method: 'POST', headers: { 'x-admin-key': env.ADMIN_KEY, origin: 'https://local.test', 'content-type': 'application/json' },
      body: JSON.stringify({ mode, accountId }),
    });
    const connected = await handle(request);
    assert.equal(connected.status, 200);
    const { authorizeUrl, browserCookie } = await connected.json();
    assert.equal(browserCookie, undefined);
    const cookie = connected.headers.get('set-cookie').split(';')[0];
    const state = new URL(authorizeUrl).searchParams.get('state');
    const callback = await handle(new Request(`https://local.test/api/admin/${root}/oauth/callback?code=mock&state=${state}`, { headers: { cookie } }));
    assert.match(callback.headers.get('location'), /salesGmail=connected/);
  }
  await consent('send');
  const accountId = (await api(root)).accounts[0].id;
  await consent('read', accountId);
  const own = await post('test', { accountId, recipient: 'ignored@example.test' }, 201);
  assert.equal(own.job.status, 'sent');
  assert.equal(own.job.recipient, from);
  await post('test', { accountId }, 429);
  assert.equal(db.prepare('SELECT count(*) AS n FROM sales_activities').get().n, 0);

  await post('permission', permission('allowed'));
  mode = 'revoke';
  await post('approve', approval('revoked-during-refresh', accountId, Date.now()), 201);
  assert.equal((await runSalesOutreach(env)).sent, 0);
  assert.equal(db.prepare("SELECT status FROM sales_outreach_jobs WHERE batch_id='revoked-during-refresh'").get().status, 'blocked');
  assert.equal(sendCount, 1);
  mode = 'ok';
  await post('permission', permission('allowed'));
  await post('approve', approval('campaign', accountId, Date.now()), 201);
  assert.equal((await runSalesOutreach(env)).sent, 1);
  const sent = db.prepare("SELECT * FROM sales_outreach_jobs WHERE batch_id='campaign'").get();
  assert.equal(sent.status, 'sent');
  assert.equal(db.prepare('SELECT status FROM sales_opportunities').get().status, '연락 완료');
  const duplicate = approval('duplicate', accountId, Date.now());
  duplicate.items[0].expectedUpdatedAt = db.prepare('SELECT updated_at FROM sales_opportunities').get().updated_at;
  assert.equal((await post('approve', duplicate, 409)).code, 'OUTREACH_CONTACTED');
  const addOpportunity = db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,created_at,updated_at)
    VALUES (?,'customer','추가 행사','개별 제목','새 행사 본문',?,?)`);
  addOpportunity.run('upcoming', updatedAt, updatedAt);
  const follow = approval('upcoming-case', accountId, Date.now());
  follow.items[0].opportunityId = 'upcoming';
  await post('approve', follow, 201);
  const headers = [
    { name: 'From', value: target }, { name: 'Subject', value: '회신 제목' },
    { name: 'In-Reply-To', value: sent.rfc_message_id },
  ];
  const message = (id, messageHeaders) => ({ id, threadId: sent.provider_thread_id, labelIds: ['INBOX'], internalDate: String(Date.now()),
    snippet: '회신 미리보기', payload: { mimeType: 'text/plain', headers: messageHeaders,
      body: { data: Buffer.from('별도 원문을 확인합니다.').toString('base64url') } } });
  thread = [message('campaign-reply', headers), message('bad-from', [{ name: 'From', value: 'unrelated@example.test' }, ...headers.slice(1)])];
  const tick = await runSalesOutreach(env);
  assert.equal(tick.received, 1);
  assert.equal(tick.claimed, 0);
  assert.equal(db.prepare("SELECT status FROM sales_outreach_jobs WHERE batch_id='upcoming-case'").get().status, 'blocked');
  assert.equal((await post('sync', {})).received, 0);
  const { replies } = await api(root);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].kind, 'reply');
  assert.equal(replies[0].bodyAvailable, true);
  assert.equal((await api(`${root}/replies/${replies[0].id}/body`)).body, '별도 원문을 확인합니다.');
  const handled = await post('replies/handled', { replyId: replies[0].id });
  assert.equal((await post('replies/handled', { replyId: replies[0].id })).handledAt, handled.handledAt);
  assert.equal(db.prepare("SELECT status FROM sales_opportunities WHERE id='opportunity'").get().status, '회신');
  assert.deepEqual(db.prepare('SELECT direction FROM sales_activities ORDER BY occurred_at').all().map(row => row.direction), ['outbound', 'inbound']);

  mode = 'unknown';
  addOpportunity.run('unknown', updatedAt, updatedAt);
  const next = approval('unknown-case', accountId, Date.now());
  next.items[0].opportunityId = 'unknown';
  await post('approve', next, 201);
  assert.equal((await runSalesOutreach(env)).sent, 0);
  assert.equal(db.prepare("SELECT status FROM sales_outreach_jobs WHERE batch_id='unknown-case'").get().status, 'uncertain');
  assert.equal((await runSalesOutreach(env)).claimed, 0);
  assert.equal(sendCount, 3);
});
