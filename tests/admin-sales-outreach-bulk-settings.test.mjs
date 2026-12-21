import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const root = 'sales-crm/outreach';
const time = '2026-12-12T00:00:00.000Z';

// `count` fresh drafts with two planned follow-ups each, plus one draft whose first mail is already out.
function seed(f, count, { planned = true } = {}) {
  const customer = f.db.prepare(`INSERT INTO sales_customers(id,type,name,organizer_category_id,email,created_at,updated_at) VALUES (?,?,?,'',?,?,?)`);
  const draft = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,status,subject,body,next_contact_date,next_action,created_at,updated_at)
    VALUES (?,?,'제안서 발송','미접촉','제안','본문',?,?,?,?)`);
  const step = f.db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,created_at,updated_at)
    VALUES (?,?,?,?,?,?,'planned',?,?)`);
  f.db.exec('BEGIN');
  for (let index = 0; index < count; index++) {
    const id = `c${index}`;
    customer.run(id, index % 2 ? 'direct' : 'agency', `가상 고객 ${index}`, `${id}@example.test`, time, time);
    draft.run(`${id}-o`, id, index % 10 ? '' : '2026-12-20', index % 10 ? '' : '2차 메일 확인 (자동 예약)', time, time);
    if (planned) {
      step.run(`${id}-2`, `${id}-o`, id, 2, 3, '2차', time, time);
      step.run(`${id}-3`, `${id}-o`, id, 3, 7, '3차', time, time);
    }
  }
  f.db.exec('COMMIT');
  customer.run('sent', 'direct', '보낸 고객', 'sent@example.test', time, time);
  draft.run('sent-o', 'sent', '', '', time, time);
  f.db.prepare(`INSERT INTO sales_outreach_accounts(id,email,scopes,status,created_at,updated_at) VALUES ('acc','s@example.test','','connected',?,?)`).run(time, time);
  f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,sent_at,rfc_message_id,step,created_at,updated_at) VALUES ('j','b','acc','sent','sent-o','sent@example.test','제안','본문','campaign','sent',?,?,'<j@x>',1,?,?)`)
    .run(time, time, time, time);
}

// Counts the D1 round trips one request makes; a batch is one.
function countCalls(f) {
  const calls = { queries: 0, batches: 0 };
  const prepare = f.env.DB.prepare.bind(f.env.DB);
  const batch = f.env.DB.batch.bind(f.env.DB);
  f.env.DB.prepare = (sql) => {
    const statement = prepare(sql);
    for (const name of ['first', 'all', 'run']) {
      const call = statement[name].bind(statement);
      statement[name] = (...args) => { calls.queries++; return call(...args); };
    }
    return statement;
  };
  f.env.DB.batch = (statements) => { calls.batches++; calls.queries -= statements.length; return batch(statements); };
  return calls;
}

const states = (f) => Object.fromEntries(f.db.prepare(`SELECT status || COALESCE('/' || NULLIF(cancel_reason,''), '') AS s, COUNT(*) AS n
  FROM sales_outreach_followups GROUP BY s`).all().map(row => [row.s, row.n]));

for (const size of [1431, 2000]) {
  test(`follow-ups switch off and on for all ${size} drafts in a few D1 calls`, async t => {
    const f = fixture();
    t.after(() => f.db.close());
    seed(f, size - 1);
    const all = { all: true, filters: { group: 'ready' } };

    const calls = countCalls(f);
    let result = await f.api(`${root}/drafts/settings`, 'POST', { followups: false, ...all });
    assert.equal(result.total, size - 1, 'the draft whose mail went out is under 발송됨, not 발송 가능');
    assert.equal(result.changed, size - 1);
    assert.deepEqual(result.reasons, {});
    assert.deepEqual(states(f), { 'canceled/FOLLOWUP_OFF': (size - 1) * 2 });
    assert.ok(calls.queries + calls.batches <= 12, `D1 calls: ${JSON.stringify(calls)}`);
    assert.equal(calls.batches, 1, 'all changes are written in one transaction');
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM sales_opportunities WHERE next_action LIKE '%(자동 예약)'").get().n, 0,
      'the automatic next-contact note goes with the follow-ups');

    result = await f.api(`${root}/drafts/settings`, 'POST', { followups: false, ...all });
    assert.equal(result.changed, 0);
    assert.equal(result.reasons['이미 꺼져 있음'], size - 1);

    result = await f.api(`${root}/drafts/settings`, 'POST', { followups: true, ...all });
    assert.equal(result.changed, size - 1);
    assert.deepEqual(states(f), { planned: (size - 1) * 2 }, 'switching on restores the same plans');
  });
}

test('drafts without a plan get one from the template in one batch', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  seed(f, 1430, { planned: false });
  f.db.prepare(`INSERT INTO sales_outreach_templates(id,name,subject,body,followups,created_at,updated_at) VALUES
    ('ta','대행사 기본','제목','본문',?,?,?), ('td','직접 고객 기본','제목','본문',?,?,?)`).run(
    JSON.stringify([{ step: 2, delayDays: 4, body: '{업체명} 대행사 후속' }]), time, time,
    JSON.stringify([{ step: 2, delayDays: 3, body: '{업체명} 2차' }, { step: 3, delayDays: 7, body: '{업체명} 3차' }]), time, time);
  const calls = countCalls(f);
  const result = await f.api(`${root}/drafts/settings`, 'POST', { followups: true, all: true, filters: { group: 'ready' } });
  assert.equal(result.changed, 1430);
  assert.equal(calls.batches, 1);
  assert.ok(calls.queries <= 12, `D1 calls: ${JSON.stringify(calls)}`);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM sales_outreach_followups WHERE status='planned'").get().n, 715 + 715 * 2);
  assert.equal(f.db.prepare("SELECT body FROM sales_outreach_followups WHERE opportunity_id='c1-o' AND step=3").get().body, '가상 고객 1 3차');
});

test('the proposal link is set for 2,000 drafts in one statement, sent ones left out', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  seed(f, 1999, { planned: false });
  const before = f.db.prepare("SELECT updated_at FROM sales_opportunities WHERE id='c5-o'").get().updated_at;
  const calls = countCalls(f);
  const result = await f.api(`${root}/drafts/settings`, 'POST', { attach: false, all: true, filters: { group: 'ready' } });
  assert.equal(result.total, 1999, 'the draft whose mail went out is under 발송됨, not 발송 가능');
  assert.equal(result.changed, 1999);
  assert.deepEqual(result.reasons, {});
  assert.equal(calls.batches, 1);
  assert.ok(calls.queries <= 12, `D1 calls: ${JSON.stringify(calls)}`);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM sales_opportunities WHERE attach_proposal=0').get().n, 1999);
  assert.notEqual(f.db.prepare("SELECT updated_at FROM sales_opportunities WHERE id='c5-o'").get().updated_at, before, 'the draft version moves on');
  assert.equal((await f.api(`${root}/drafts/settings`, 'POST', { attach: false, all: true, filters: { group: 'ready' } })).reasons['이미 같은 설정'], 1999);
});
