import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';
import { outreachClock, sendDailySummary } from '../functions/api/_sales_outreach.js';

const root = 'sales-crm/outreach';
const time = '2026-12-12T00:00:00.000Z';
const recent = new Date(Date.now() - 2 * 864e5).toISOString();
const old = new Date(Date.now() - 60 * 864e5).toISOString();

function seed(f) {
  const customer = f.db.prepare(`INSERT INTO sales_customers(id,type,name,organizer_category_id,email,created_at,updated_at)
    VALUES (?,?,?,'',?,?,?)`);
  const opportunity = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,status,subject,body,created_at,updated_at)
    VALUES (?,?,'제안서 발송',?,'제안','본문',?,?)`);
  const job = f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,sent_at,rfc_message_id,step,error_code,created_at,updated_at) VALUES (?,?,'acc',?,?,?,?,'본문','campaign',?,?,?,?,?,?,?,?)`);
  const reply = f.db.prepare(`INSERT INTO sales_outreach_replies(id,account_id,job_id,provider_message_id,sender,kind,received_at,created_at)
    VALUES (?,'acc',?,?,?,?,?,?)`);
  f.db.prepare(`INSERT INTO sales_outreach_accounts(id,email,scopes,status,created_at,updated_at)
    VALUES ('acc','sender@example.test','https://www.googleapis.com/auth/gmail.send','connected',?,?)`).run(time, time);
  f.db.prepare(`INSERT INTO sales_outreach_templates(id,name,subject,body,created_at,updated_at) VALUES
    ('tc','C · 협회','{행사유형|정기총회} 장소로 홀을 소개드립니다','본문',?,?)`).run(time, time);
  const people = [
    // id, type, status, subject, extra steps, reply [kind, step]
    ['a', 'agency', '연락 완료', '(광고) 기업행사 장소 안내', 2, null],
    ['b', 'direct', '답사 협의', '송년회 장소로 홀을 소개드립니다', 1, ['reply', 2]],
    ['c', 'direct', '연락 완료', '정기총회 장소로 홀을 소개드립니다', 0, ['unsubscribe', 1]],
    ['d', 'agency', '연락 완료', '기업행사 장소 안내', 0, ['bounce', 1]],
  ];
  for (const [id, type, status, subject, extra, answer] of people) {
    customer.run(id, type, `고객 ${id}`, `${id}@example.test`, time, time);
    opportunity.run(`${id}-o`, id, status, time, time);
    job.run(`${id}1`, `${id}b1`, id, `${id}-o`, `${id}@example.test`, subject, 'sent', recent, recent, `<${id}1@x>`, 1, '', recent, recent);
    for (let step = 2; step < 2 + extra; step++) {
      job.run(`${id}${step}`, `${id}b${step}`, id, `${id}-o`, `${id}@example.test`, subject, 'sent', recent, recent, `<${id}${step}@x>`, step, '', recent, recent);
    }
    if (answer) reply.run(`r-${id}`, `${id}${answer[1]}`, `m-${id}`, `${id}@example.test`, answer[0], recent, recent);
  }
  // A first mail sent long ago is outside the 30-day window.
  customer.run('old', 'direct', '고객 old', 'old@example.test', time, time);
  opportunity.run('old-o', 'old', '연락 완료', time, time);
  job.run('old1', 'oldb1', 'old', 'old-o', 'old@example.test', '제안', 'sent', old, old, '<old1@x>', 1, '', old, old);
}

test('performance counts first mails of the period by template and type', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  seed(f);
  const stats = await f.api(`${root}/stats?days=30`);
  assert.equal(stats.days, 30);
  assert.equal(stats.total.customers, 4, 'the 60-day-old first mail is left out');
  assert.deepEqual(stats.total.sent, { 1: 4, 2: 2, 3: 1 });
  assert.equal(stats.total.replied, 1);
  assert.equal(stats.total.repliedBy[2], 1, 'the reply came to the second mail');
  assert.equal(stats.total.unsubscribed, 1);
  assert.equal(stats.total.bounced, 1);
  assert.equal(stats.total.advanced, 1, '답사 협의 counts as moved on to talks');
  const template = Object.fromEntries(stats.byTemplate.map(item => [item.label, item.customers]));
  assert.deepEqual(template, { 'C · 협회': 2, '직접 작성·기타': 2 }, 'subjects made from the template match it, with or without (광고)');
  const type = Object.fromEntries(stats.byType.map(item => [item.key, item.customers]));
  assert.deepEqual(type, { agency: 2, direct: 2 });
  assert.equal((await f.api(`${root}/stats?days=90`)).total.customers, 5);
});

test('reply snippets are saved in settings and checked', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  let state = await f.api(`${root}/assistant`);
  assert.deepEqual(state.snippets, []);
  assert.equal(state.summary.enabled, false, 'the daily summary starts switched off');
  const saved = await f.api(`${root}/snippets`, 'POST', { items: [{ title: '답사 안내', body: '답사 가능한 날짜를 알려 주세요.' }] });
  assert.equal(saved.items.length, 1);
  assert.ok(saved.items[0].id);
  state = await f.api(`${root}/assistant`);
  assert.equal(state.snippets[0].title, '답사 안내');
  await f.api(`${root}/snippets`, 'POST', { items: [{ title: '', body: '내용' }] }, 400);
  await f.api(`${root}/snippets`, 'POST', { items: Array.from({ length: 21 }, () => ({ title: 'a', body: 'b' })) }, 400);
});

test('the daily summary waits for its switch, a weekday morning and one claim a day', async t => {
  const f = fixture();
  const realNow = outreachClock.now;
  const realFetch = globalThis.fetch;
  t.after(() => { outreachClock.now = realNow; globalThis.fetch = realFetch; f.db.close(); });
  seed(f);
  // No Gmail call may leave the test.
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  const mondayAt = (hour) => Date.parse(`2026-12-14T${String(hour).padStart(2, '0')}:00:00+09:00`);

  outreachClock.now = () => mondayAt(10);
  assert.equal(await sendDailySummary(f.env), 'off');

  assert.equal((await f.api(`${root}/summary`, 'POST', { enabled: true })).summary.enabled, true);
  await f.api(`${root}/summary`, 'POST', { enabled: 'yes' }, 400);

  outreachClock.now = () => mondayAt(8);
  assert.equal(await sendDailySummary(f.env), 'later', 'not before 09:00 KST');
  outreachClock.now = () => Date.parse('2026-12-13T10:00:00+09:00');
  assert.equal(await sendDailySummary(f.env), 'later', 'not on Sunday');

  outreachClock.now = () => mondayAt(10);
  // Offline, Gmail is never reached: the day is given back so a later run tries again.
  await assert.rejects(sendDailySummary(f.env));
  const stored = () => JSON.parse(f.db.prepare("SELECT value FROM settings WHERE key='sales_outreach_daily_summary'").get().value);
  assert.equal(stored().lastSentOn, '');
  assert.equal(stored().enabled, true);
  // Once a run has claimed the day, no other run sends it again.
  f.db.prepare("UPDATE settings SET value=? WHERE key='sales_outreach_daily_summary'").run(JSON.stringify({ enabled: true, lastSentOn: '2026-12-14' }));
  assert.equal(await sendDailySummary(f.env), 'done', 'one mail a day at most');
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM sales_outreach_jobs WHERE mode='test'").get().n, 0, 'the summary is not a job and does not count toward the daily limit');
});

test('replies carry what the Gmail link needs, and the customer list sorts', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  seed(f);
  const overview = await f.api(root);
  const reply = overview.replies.find(item => item.id === 'r-b');
  assert.equal(reply.messageId, 'm-b');
  assert.equal(reply.accountEmail, 'sender@example.test');

  const names = async (sort) => (await f.api(`sales-crm?limit=50&sort=${sort}`)).items.map(item => item.id);
  assert.deepEqual(await names('name'), ['a', 'b', 'c', 'd', 'old']);
  assert.equal((await names('sent')).at(-1), 'old', 'the customer mailed longest ago comes last');
  await f.api('sales-crm?sort=random', 'GET', undefined, 400);
  assert.equal(typeof (await f.api('sales-crm?limit=1')).mailToday.readyToSend, 'number');
});
