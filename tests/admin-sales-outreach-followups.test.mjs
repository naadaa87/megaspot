import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';
import { kstToday } from '../functions/api/_lib.js';
import { runSalesOutreach } from '../functions/api/_sales_outreach.js';
import { assets, SEND_URL, UPLOAD_URL, sentMail } from './helpers/outreach-mail.mjs';

const root = 'sales-crm/outreach';
const from = 'sender@example.test';
const target = 'team@example.test';
const sendScope = 'https://www.googleapis.com/auth/gmail.send';
const readScope = 'https://www.googleapis.com/auth/gmail.readonly';
const updatedAt = '2026-12-12T00:00:00.000Z';
const gmailMessageId = '<CAgmail-first@mail.gmail.com>';

function setup(t, { scopes = `openid email ${sendScope} ${readScope}` } = {}) {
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
  f.db.prepare(`INSERT INTO sales_customers(id,type,name,organization_unit,email,contact_source_url,created_at,updated_at)
    VALUES ('customer','direct','테스트 고객','행사팀',?,'https://example.test/contact',?,?)`).run(target, updatedAt, updatedAt);
  f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,created_at,updated_at)
    VALUES ('opportunity','customer','연말 워크숍','첫 메일 제목','첫 메일 본문',?,?)`).run(updatedAt, updatedAt);
  const post = (path, data, status) => f.api(`${root}/${path}`, 'POST', data, status);

  const mail = { sent: [], thread: [] };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return Response.json({ access_token: 'test-access-token', refresh_token: 'test-refresh-token', scope: scopes });
    }
    if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return Response.json({ email: from, email_verified: true });
    if (url === SEND_URL || url === UPLOAD_URL) {
      const { request, mime, upload } = sentMail(url, init);
      const id = `message-${mail.sent.length + 1}`;
      mail.sent.push({ request, mime, upload });
      const rfc = mail.sent.length === 1 ? gmailMessageId : mime.match(/^Message-ID: (<[^>]+>)/m)[1];
      mail.thread.push(message(id, [{ name: 'From', value: from }, { name: 'Message-ID', value: rfc }], ['SENT']));
      return Response.json({ id, threadId: 'thread-1' });
    }
    if (url === 'https://gmail.googleapis.com/gmail/v1/users/me/threads/thread-1?format=full') {
      return Response.json({ messages: mail.thread });
    }
    assert.fail(`Unexpected request ${url}`);
  });

  async function connect() {
    for (const mode of ['send', 'read']) {
      const accountId = mode === 'read' ? (await f.api(root)).accounts[0].id : undefined;
      const response = await f.handle(new Request(`https://local.test/api/admin/${root}/connect`, {
        method: 'POST', headers: { 'x-admin-key': f.env.ADMIN_KEY, origin: 'https://local.test', 'content-type': 'application/json' },
        body: JSON.stringify({ mode, accountId }),
      }));
      const { authorizeUrl } = await response.json();
      const cookie = response.headers.get('set-cookie').split(';')[0];
      const state = new URL(authorizeUrl).searchParams.get('state');
      const callback = await f.handle(new Request(`https://local.test/api/admin/${root}/oauth/callback?code=mock&state=${state}`, { headers: { cookie } }));
      if (!/salesGmail=connected/.test(callback.headers.get('location'))) {
        if (mode === 'read') return (await f.api(root)).accounts[0].id;
        assert.fail(callback.headers.get('location'));
      }
    }
    return (await f.api(root)).accounts[0].id;
  }

  const plan = async (steps, status = 200) => {
    const { drafts, threads } = await f.api(root);
    const item = [...drafts, ...threads].find(entry => entry.opportunityId === 'opportunity');
    return post('followups/save', { opportunityId: 'opportunity', expectedVersion: item.followupVersion, steps }, status);
  };
  const approveFirst = async (accountId, followups = true, status = 201) => {
    const draft = (await f.api(root)).drafts.find(entry => entry.opportunityId === 'opportunity');
    return post('approve', { batchId: crypto.randomUUID(), accountId, scheduledAt: new Date().toISOString(),
      items: [{ opportunityId: 'opportunity', email: target, expectedUpdatedAt: draft.updatedAt, followups, followupVersion: draft.followupVersion }] }, status);
  };
  const allow = () => post('permission', { customerId: 'customer', email: target, status: 'allowed', reason: '공개 업무 이메일', proof: 'https://example.test/contact' });
  const followupRows = () => f.db.prepare('SELECT step,status,cancel_reason FROM sales_outreach_followups ORDER BY step').all().map(row => ({ ...row }));
  const opportunity = () => f.db.prepare("SELECT * FROM sales_opportunities WHERE id='opportunity'").get();
  const ageFirstMail = (days) => f.db.prepare("UPDATE sales_outreach_jobs SET sent_at=? WHERE step=1 AND status='sent'")
    .run(new Date(Date.now() - days * 864e5).toISOString());
  return { ...f, post, mail, connect, plan, approveFirst, allow, followupRows, opportunity, ageFirstMail };
}

function message(id, headers, labels = ['INBOX'], body = '본문') {
  return { id, threadId: 'thread-1', labelIds: labels, internalDate: String(Date.now()), snippet: body,
    payload: { mimeType: 'text/plain', headers, body: { data: Buffer.from(body).toString('base64url') } } };
}

test('approved follow-ups go out in the same Gmail thread and a reply cancels what is left', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  await f.allow();
  await f.plan([{ step: 3, delayDays: 5, body: '세 번째 안내' }], 400);
  const saved = await f.plan([{ step: 2, delayDays: 3, body: '두 번째 안내' }, { step: 3, delayDays: 5, body: '세 번째 안내' }]);
  assert.deepEqual(saved.followups.map(item => [item.step, item.status]), [[2, 'planned'], [3, 'planned']]);
  const draft = (await f.api(root)).drafts[0];
  const stale = await f.post('approve', { batchId: 'stale', accountId, scheduledAt: new Date().toISOString(),
    items: [{ opportunityId: 'opportunity', email: target, expectedUpdatedAt: draft.updatedAt, followups: true, followupVersion: 'old' }] }, 409);
  assert.equal(stale.code, 'OUTREACH_FOLLOWUP_CHANGED');
  await f.approveFirst(accountId);
  assert.deepEqual(f.followupRows().map(row => row.status), ['approved', 'approved']);
  await f.plan([{ step: 2, delayDays: 1, body: '변경' }], 409);

  assert.equal((await runSalesOutreach(f.env)).sent, 1);
  assert.equal(f.mail.sent[0].upload, false, 'the first mail links the proposal instead of attaching it');
  assert.doesNotMatch(f.mail.sent[0].mime, /In-Reply-To/);
  assert.equal(f.mail.sent[0].request.threadId, undefined);
  f.ageFirstMail(4);
  const tick = await runSalesOutreach(f.env);
  assert.equal(tick.sent, 1, 'the second step is due once the first mail is three days old');
  const second = f.mail.sent[1];
  assert.equal(second.request.threadId, 'thread-1');
  assert.match(second.mime, new RegExp(`In-Reply-To: ${gmailMessageId}`));
  assert.match(second.mime, /References: <CAgmail-first@mail\.gmail\.com>/);
  const secondJob = f.db.prepare('SELECT * FROM sales_outreach_jobs WHERE step=2').get();
  assert.equal(secondJob.subject, '(광고) 첫 메일 제목');
  assert.match(secondJob.body, /^두 번째 안내\n\n공간 소개 자료 \(PDF 13\.7MB\)\nhttps:\/\/megaspot\.kr\/proposal\/megaspot-space-proposal-detail\.pdf\n\n[\s\S]*수신거부[\s\S]*https:\/\/megaspot\.kr\//);
  assert.doesNotMatch(secondJob.body, /요약본/, 'follow-ups link only the detailed proposal');
  assert.equal(secondJob.attachment, '', 'follow-ups link the proposal and do not attach it');
  assert.equal(second.upload, false);
  assert.doesNotMatch(second.mime, /multipart\/mixed/);
  assert.equal(secondJob.status, 'sent');
  assert.deepEqual(f.followupRows().map(row => row.status), ['sent', 'approved']);

  await runSalesOutreach(f.env);
  const third = f.db.prepare('SELECT * FROM sales_outreach_jobs WHERE step=3').get();
  assert.equal(third.status, 'scheduled');
  const thirdDay = new Date(Date.parse(secondJob.sent_at) + 5 * 864e5 + 9 * 3600e3).toISOString().slice(0, 10);
  assert.equal(f.opportunity().next_contact_date, thirdDay);
  assert.match(f.opportunity().next_action, /후속 메일 3차 발송 예정 \(자동 예약\)/);

  f.mail.thread.push(message('reply-1', [{ name: 'From', value: target }, { name: 'Subject', value: 'Re: 첫 메일 제목' },
    { name: 'In-Reply-To', value: secondJob.rfc_message_id }, { name: 'References', value: `${gmailMessageId} ${secondJob.rfc_message_id}` }]));
  const sync = await f.post('sync', {});
  assert.equal(sync.received, 1);
  assert.equal(f.db.prepare('SELECT status FROM sales_outreach_jobs WHERE step=3').get().status, 'blocked');
  assert.deepEqual(f.followupRows().map(row => [row.status, row.cancel_reason]), [['sent', ''], ['canceled', 'RECIPIENT_REPLIED']]);
  assert.equal(f.opportunity().status, '회신');
  assert.equal(f.opportunity().next_action, '메일 회신 확인');
  assert.equal(f.opportunity().next_contact_date, kstToday());
  const due = await f.api('sales-crm?due=1');
  assert.equal(due.items.length, 1);
  assert.equal(f.mail.sent.length, 2);
});

test('a message already in the Gmail thread stops a follow-up right before it is sent', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  await f.allow();
  await f.plan([{ step: 2, delayDays: 2, body: '두 번째 안내' }]);
  await f.approveFirst(accountId);
  await runSalesOutreach(f.env);
  assert.equal((await f.api('sales-crm?due=1')).items.length, 0);
  f.db.prepare("UPDATE sales_outreach_jobs SET sent_at=? WHERE step=1").run(new Date(Date.now() - 2 * 864e5 - 60e3).toISOString());
  // The periodic sync has not stored this auto-reply yet; the check right before sending still sees it.
  f.mail.thread.push(message('auto', [{ name: 'From', value: target }, { name: 'Subject', value: 'Out of office' },
    { name: 'Auto-Submitted', value: 'auto-replied' }]));
  const tick = await runSalesOutreach(f.env);
  assert.equal(tick.sent, 0);
  const detail = await f.api('sales-crm/customers/customer');
  assert.equal(detail.followups.length, 1);
  assert.equal(detail.followups[0].status, 'canceled');
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM sales_outreach_jobs WHERE step=2 AND status=\'scheduled\'').get().n, 0);
  assert.equal(f.opportunity().next_action, '', 'automatic schedule is cleared when the follow-up stops');
});

test('scheduled follow-ups appear in the due list and stop on opt-out, admin cancel or status change', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  await f.allow();
  await f.plan([{ step: 2, delayDays: 1, body: '두 번째 안내' }]);
  await f.approveFirst(accountId);
  await runSalesOutreach(f.env);
  f.db.prepare("UPDATE sales_outreach_jobs SET sent_at=? WHERE step=1").run(new Date(Date.now() - 864e5 + 3600e3).toISOString());
  f.db.prepare("UPDATE sales_outreach_jobs SET next_sync_at=? WHERE step=1").run(new Date(Date.now() + 3600e3).toISOString());
  await runSalesOutreach(f.env);
  const queued = f.db.prepare('SELECT * FROM sales_outreach_jobs WHERE step=2').get();
  assert.equal(queued.status, 'scheduled');
  assert.equal(f.opportunity().next_contact_date, new Date(Date.parse(queued.scheduled_at) + 9 * 3600e3).toISOString().slice(0, 10));
  f.db.prepare("UPDATE sales_opportunities SET next_contact_date=?").run(kstToday());
  const due = await f.api('sales-crm?due=1');
  assert.equal(due.items[0].opportunity.nextAction, '후속 메일 2차 발송 예정 (자동 예약)');

  await f.post('permission', { customerId: 'customer', email: target, status: 'blocked' });
  assert.equal(f.db.prepare('SELECT status FROM sales_outreach_jobs WHERE step=2').get().status, 'blocked');
  assert.deepEqual(f.followupRows().map(row => [row.status, row.cancel_reason]), [['canceled', 'PERMISSION_BLOCKED']]);
  assert.equal(f.opportunity().next_contact_date, '');

  // A new plan after the operator re-checks the address; this time the operator moves the deal forward.
  await f.allow();
  await f.plan([{ step: 2, delayDays: 1, body: '다시 안내' }]);
  const thread = (await f.api(root)).threads[0];
  assert.equal(thread.readConnected, true);
  assert.equal((await f.post('followups/approve', { opportunityId: 'opportunity', expectedVersion: thread.followupVersion })).queued, 1);
  const row = f.opportunity();
  await f.api('sales-crm/opportunities/opportunity', 'PATCH', { status: '답사 협의', expectedUpdatedAt: row.updated_at });
  assert.equal(f.db.prepare("SELECT status FROM sales_outreach_jobs WHERE step=2 ORDER BY created_at DESC").get().status, 'canceled');
  assert.deepEqual(f.followupRows().map(item => item.cancel_reason), ['OPPORTUNITY_PROGRESSED']);
  assert.equal(f.mail.sent.length, 1);
});

test('follow-ups need a sender that can read replies', async t => {
  const f = setup(t, { scopes: `openid email ${sendScope}` });
  const accountId = await f.connect();
  await f.allow();
  await f.plan([{ step: 2, delayDays: 3, body: '두 번째 안내' }]);
  assert.equal((await f.approveFirst(accountId, true, 409)).code, 'OUTREACH_READ_SCOPE');
  assert.equal((await f.approveFirst(accountId, false)).queued, 1);
  assert.deepEqual(f.followupRows().map(row => row.status), ['planned']);
});

test('templates and find-and-replace change only drafts without an approved job', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  await f.allow();
  f.db.prepare(`INSERT INTO sales_customers(id,type,name,email,created_at,updated_at)
    VALUES ('second','agency','둘째 고객','second@example.test',?,?)`).run(updatedAt, updatedAt);
  f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,created_at,updated_at)
    VALUES ('draft-two','second','신년회','기존 제목','안녕하세요\n메가스팟 영업팀 드림',?,?)`).run(updatedAt, updatedAt);
  f.db.prepare("UPDATE sales_opportunities SET body='첫 메일 본문\n메가스팟 영업팀 드림' WHERE id='opportunity'").run();
  await f.plan([{ step: 2, delayDays: 3, body: '후속 안내\n메가스팟 영업팀 드림' }]);

  const created = await f.post('templates/save', { name: '기본 소개', subject: '{업체명} {행사명} 장소 제안',
    body: '{담당부서|담당자}님께\n{업체명}의 {행사명}을 위한 공간을 소개합니다.' }, 201);
  const preview = await f.post('drafts/preview', { mode: 'template', templateId: created.id, opportunityIds: ['opportunity', 'draft-two'] });
  const byId = Object.fromEntries(preview.items.map(item => [item.opportunityId, item]));
  assert.equal(byId.opportunity.after.subject, '테스트 고객 연말 워크숍 장소 제안');
  assert.match(byId.opportunity.after.body, /^행사팀님께/);
  assert.match(byId['draft-two'].after.body, /^담당자님께\n둘째 고객의 신년회/);
  assert.equal(f.opportunity().subject, '첫 메일 제목', 'preview does not change drafts');

  const unknown = await f.post('templates/save', { name: '오타', subject: '{업채명} 안내', body: '본문' }, 201);
  const broken = await f.post('drafts/preview', { mode: 'template', templateId: unknown.id, opportunityIds: ['draft-two'] });
  assert.deepEqual(broken.items[0].problems, ['알 수 없는 변수 {업채명}']);
  assert.equal((await f.post('drafts/apply', { mode: 'template', templateId: unknown.id, opportunityIds: ['draft-two'],
    items: [{ opportunityId: 'draft-two', hash: broken.items[0].hash }] }, 409)).code, 'OUTREACH_DRAFT_LOCKED');

  const replace = { mode: 'replace', find: '메가스팟 영업팀 드림', replace: '메가스팟 대관팀 드림', includeFollowups: true, opportunityIds: ['opportunity', 'draft-two'] };
  const replacing = await f.post('drafts/preview', replace);
  assert.deepEqual(replacing.items.map(item => [item.opportunityId, item.matches]).sort(), [['draft-two', 1], ['opportunity', 2]]);
  const staleHash = replacing.items.map(item => ({ opportunityId: item.opportunityId, hash: 'x' }));
  assert.equal((await f.post('drafts/apply', { ...replace, items: staleHash }, 409)).code, 'OUTREACH_DRAFT_CHANGED');
  assert.equal((await f.post('drafts/apply', { ...replace, items: replacing.items.map(({ opportunityId, hash }) => ({ opportunityId, hash })) })).updated, 2);
  assert.match(f.opportunity().body, /대관팀 드림$/);
  assert.match(f.db.prepare('SELECT body FROM sales_outreach_followups').get().body, /대관팀 드림$/);

  // Once the first mail and its follow-up are approved, their content is final.
  await f.approveFirst(accountId);
  const job = f.db.prepare('SELECT body FROM sales_outreach_jobs').get();
  const locked = await f.post('drafts/preview', { ...replace, find: '대관팀', replace: '영업팀' });
  const lockedItem = locked.items.find(item => item.opportunityId === 'opportunity');
  assert.equal(lockedItem.locked, true);
  assert.deepEqual(lockedItem.followups, []);
  assert.equal((await f.post('drafts/apply', { ...replace, find: '대관팀', replace: '영업팀',
    items: [{ opportunityId: 'opportunity', hash: lockedItem.hash }] }, 409)).code, 'OUTREACH_DRAFT_LOCKED');
  assert.equal(f.db.prepare('SELECT body FROM sales_outreach_jobs').get().body, job.body);

  const applyTemplate = await f.post('drafts/preview', { mode: 'template', templateId: created.id, opportunityIds: ['draft-two'] });
  assert.equal((await f.post('drafts/apply', { mode: 'template', templateId: created.id, opportunityIds: ['draft-two'],
    items: [{ opportunityId: 'draft-two', hash: applyTemplate.items[0].hash }] })).updated, 1);
  assert.equal(f.db.prepare("SELECT subject FROM sales_opportunities WHERE id='draft-two'").get().subject, '둘째 고객 신년회 장소 제안');
  assert.equal((await f.api(root)).templates.length, 2);
  await f.post('templates/delete', { id: unknown.id });
  assert.equal((await f.api(root)).templates.length, 1);
});

test('a sequence template sets the 1st mail and replaces the planned 2nd/3rd mail in one apply', async t => {
  const f = setup(t);
  f.db.prepare(`INSERT INTO sales_customers(id,type,name,email,created_at,updated_at)
    VALUES ('second','agency','둘째 고객','second@example.test',?,?)`).run(updatedAt, updatedAt);
  f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,created_at,updated_at)
    VALUES ('draft-two','second','신년회','기존 제목','기존 본문',?,?)`).run(updatedAt, updatedAt);
  await f.plan([{ step: 2, delayDays: 5, body: '예전 2차' }, { step: 3, delayDays: 9, body: '예전 3차' }]);

  assert.equal((await f.post('templates/save', { name: '잘못', subject: '제목', body: '본문',
    followups: [{ step: 3, delayDays: 7, body: '3차만' }] }, 400)).error.includes('2차'), true);
  await f.post('templates/save', { name: '잘못', subject: '제목', body: '본문', followups: [{ step: 2, delayDays: 31, body: 'x' }] }, 400);

  const sequence = await f.post('templates/save', { name: '3단계 소개', subject: '{업체명} 장소 제안', body: '{업체명} 담당자님께',
    followups: [{ step: 2, delayDays: 3, body: '{행사명} 관련 다시 연락드립니다.' }] }, 201);
  const listed = (await f.api(root)).templates.find(item => item.id === sequence.id);
  assert.deepEqual(listed.followups, [{ step: 2, delayDays: 3, body: '{행사명} 관련 다시 연락드립니다.' }]);
  const plain = await f.post('templates/save', { name: '1차만', subject: '{업체명} 안내', body: '본문' }, 201);
  assert.deepEqual((await f.api(root)).templates.find(item => item.id === plain.id).followups, []);

  const request = { mode: 'template', templateId: sequence.id, opportunityIds: ['opportunity', 'draft-two'] };
  const preview = await f.post('drafts/preview', request);
  const byId = Object.fromEntries(preview.items.map(item => [item.opportunityId, item]));
  assert.deepEqual(byId.opportunity.followups, [
    { step: 2, delayDays: 3, before: '예전 2차', beforeDelayDays: 5, after: '연말 워크숍 관련 다시 연락드립니다.' },
    { step: 3, delayDays: 0, before: '예전 3차', beforeDelayDays: 9, after: '' },
  ], 'the old 3rd mail goes because the template has none');
  assert.deepEqual(byId['draft-two'].followups.map(item => [item.step, item.after]), [[2, '신년회 관련 다시 연락드립니다.']]);
  await f.post('drafts/apply', { ...request, items: preview.items.map(({ opportunityId, hash }) => ({ opportunityId, hash })) });
  const plans = f.db.prepare('SELECT opportunity_id, step, delay_days, body, status FROM sales_outreach_followups ORDER BY opportunity_id, step').all();
  assert.deepEqual(plans.map(row => ({ ...row })), [
    { opportunity_id: 'draft-two', step: 2, delay_days: 3, body: '신년회 관련 다시 연락드립니다.', status: 'planned' },
    { opportunity_id: 'opportunity', step: 2, delay_days: 3, body: '연말 워크숍 관련 다시 연락드립니다.', status: 'planned' },
  ]);
  assert.equal(f.opportunity().subject, '테스트 고객 장소 제안');

  // Applying the same template again changes nothing; a template without follow-ups keeps the plan.
  const again = await f.post('drafts/preview', request);
  assert.deepEqual(again.items.map(item => item.changed), [false, false]);
  const onlyFirst = await f.post('drafts/preview', { mode: 'template', templateId: plain.id, opportunityIds: ['opportunity'] });
  assert.deepEqual(onlyFirst.items[0].followups, []);
  await f.post('drafts/apply', { mode: 'template', templateId: plain.id, opportunityIds: ['opportunity'],
    items: [{ opportunityId: 'opportunity', hash: onlyFirst.items[0].hash }] });
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM sales_outreach_followups WHERE opportunity_id='opportunity'").get().n, 1);
});

test('bulk proof uses each published source and never touches blocked addresses', async t => {
  const f = setup(t);
  const now = '2026-12-13T00:00:00.000Z';
  const channel = f.db.prepare(`INSERT INTO sales_contact_channels(id,customer_id,channel,value,normalized_value,source_url,verified_on,created_at,updated_at)
    VALUES (?,'customer','email',?,?,?,?,?,?)`);
  channel.run('ch-1', 'events@example.test', 'events@example.test', 'https://example.test/events', '2026-12-10', now, now);
  channel.run('ch-2', 'blocked@example.test', 'blocked@example.test', 'https://example.test/blocked', '', now, now);
  channel.run('ch-3', 'nosource@example.test', 'nosource@example.test', '', '', now, now);
  channel.run('ch-4', 'done@example.test', 'done@example.test', 'https://example.test/done', '', now, now);
  const grant = f.db.prepare(`INSERT INTO sales_outreach_permissions(email,status,reason,proof,created_at,updated_at) VALUES (?,?,?,?,?,?)`);
  grant.run('blocked@example.test', 'blocked', '무단수집 거부 문구', '출처 사이트 고지', now, now);
  grant.run('done@example.test', 'allowed', '수신 동의', '동의서', now, now);

  const pick = address => ({ customerId: 'customer', email: address });
  assert.equal((await f.post('permissions/bulk', { items: Array(101).fill(pick(target)) }, 400)).code, 'OUTREACH_INVALID');
  const result = await f.post('permissions/bulk', { items: [target, 'events@example.test', 'blocked@example.test', 'nosource@example.test',
    'done@example.test', 'other@example.test'].map(pick) });
  assert.equal(result.saved, 2);
  assert.deepEqual(result.skipped.map(item => [item.email, item.reason]), [
    ['blocked@example.test', 'blocked'], ['nosource@example.test', 'no_source'], ['done@example.test', 'allowed'], ['other@example.test', 'not_customer'],
  ]);
  const rows = Object.fromEntries(f.db.prepare('SELECT * FROM sales_outreach_permissions').all().map(row => [row.email, row]));
  assert.equal(rows[target].reason, '공식 홈페이지 등에 공개된 업무용 이메일');
  assert.match(rows[target].proof, /^출처 https:\/\/example\.test\/contact · 관리자 일괄 입력/);
  assert.match(rows['events@example.test'].proof, /^출처 https:\/\/example\.test\/events \(확인일 2026-12-10\)/);
  assert.equal(rows['blocked@example.test'].status, 'blocked');
  assert.equal(rows['blocked@example.test'].reason, '무단수집 거부 문구');
  assert.equal(rows['done@example.test'].reason, '수신 동의');
  const draft = (await f.api(root)).drafts[0];
  assert.deepEqual(draft.recipients.map(item => [item.email, item.permissionStatus, item.sourceUrl]), [
    [target, 'allowed', 'https://example.test/contact'],
    ['events@example.test', 'allowed', 'https://example.test/events'],
    ['blocked@example.test', 'blocked', 'https://example.test/blocked'],
    ['nosource@example.test', 'unverified', ''],
    ['done@example.test', 'allowed', 'https://example.test/done'],
  ]);
});

test('follow-up copy fills CRM variables when saved and again right before it is queued', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  await f.allow();
  const missing = await f.plan([{ step: 2, delayDays: 1, body: '{담당자}님께 다시 안내드립니다.' }], 400);
  assert.equal(missing.code, 'OUTREACH_FOLLOWUP_VARIABLE');
  assert.match(missing.error || missing.message || '', /\{담당자\} 값이 비어 있음/);
  const saved = await f.plan([
    { step: 2, delayDays: 1, body: '안녕하세요, {업체명} {담당부서|담당자님}.\n{행사명|행사} 관련 안내입니다.\nhttps://megaspot.kr/proposal/megaspot-space-proposal-detail.pdf' },
    { step: 3, delayDays: 1, body: '{업체명} {담당자|담당자님}께 마지막 안내' },
  ]);
  assert.deepEqual(saved.followups.map(item => item.body), [
    '안녕하세요, 테스트 고객 행사팀.\n연말 워크숍 관련 안내입니다.\nhttps://megaspot.kr/proposal/megaspot-space-proposal-detail.pdf',
    '테스트 고객 담당자님께 마지막 안내',
  ]);
  await f.approveFirst(accountId);
  await runSalesOutreach(f.env);
  // A plan written before variables were filled on save is filled when it is queued.
  f.db.prepare("UPDATE sales_outreach_followups SET body='{업체명} 담당자님, 두 번째 안내' WHERE step=2").run();
  f.ageFirstMail(2);
  await runSalesOutreach(f.env);
  const second = f.db.prepare('SELECT body FROM sales_outreach_jobs WHERE step=2').get();
  assert.match(second.body, /^테스트 고객 담당자님, 두 번째 안내\n/);
  assert.equal((second.body.match(/megaspot-space-proposal-detail\.pdf/g) || []).length, 1, 'no second proposal link');
});

test('a follow-up whose variable has no value stops instead of sending the braces', async t => {
  const f = setup(t);
  const accountId = await f.connect();
  await f.allow();
  await f.plan([{ step: 2, delayDays: 1, body: '두 번째 안내' }]);
  await f.approveFirst(accountId);
  await runSalesOutreach(f.env);
  f.db.prepare("UPDATE sales_outreach_followups SET body='{담당자}님께 두 번째 안내' WHERE step=2").run();
  f.ageFirstMail(2);
  await runSalesOutreach(f.env);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM sales_outreach_jobs WHERE step=2').get().n, 0);
  assert.deepEqual(f.followupRows().map(row => [row.status, row.cancel_reason]), [['canceled', 'FOLLOWUP_VARIABLE']]);
  assert.equal(f.mail.sent.length, 1);
});
