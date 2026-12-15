import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const time = '2026-12-12T00:00:00.000Z';
const root = 'sales-crm/outreach';

function seed(f) {
  const customer = f.db.prepare(`INSERT INTO sales_customers(id,type,name,organizer_category_id,email,created_at,updated_at)
    VALUES (?,?,?,'',?,?,?)`);
  const draft = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,status,subject,body,created_at,updated_at)
    VALUES (?,?,'제안서 발송','미접촉','제안','본문',?,?)`);
  const step = f.db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,job_id,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`);
  for (const [id, type] of [['a1', 'agency'], ['a2', 'agency'], ['d1', 'direct'], ['sent', 'direct']]) {
    customer.run(id, type, `고객 ${id}`, `${id}@example.test`, time, time);
    draft.run(`${id}-o`, id, time, time);
  }
  step.run('a1-2', 'a1-o', 'a1', 2, 3, '2차 본문', 'planned', '', time, time);
  step.run('a1-3', 'a1-o', 'a1', 3, 7, '3차 본문', 'planned', '', time, time);
  // The first mail of "sent" is already out and its second step is queued.
  f.db.prepare(`INSERT INTO sales_outreach_accounts(id,email,scopes,status,created_at,updated_at)
    VALUES ('acc','sender@example.test','','connected',?,?)`).run(time, time);
  const job = f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,sent_at,rfc_message_id,step,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,'campaign',?,?,?,?,?,?,?)`);
  job.run('j1', 'b1', 'acc', 'sent', 'sent-o', 'sent@example.test', '제안', '본문', 'sent', time, time, '<j1@example.test>', 1, time, time);
  job.run('j2', 'b2', 'acc', 'sent', 'sent-o', 'sent@example.test', '제안', '2차', 'scheduled', time, '', '<j2@example.test>', 2, time, time);
  step.run('sent-2', 'sent-o', 'sent', 2, 3, '2차 본문', 'queued', 'j2', time, time);
  step.run('sent-3', 'sent-o', 'sent', 3, 7, '3차 본문', 'approved', '', time, time);
}

const plan = (f, id) => f.db.prepare('SELECT step,status,cancel_reason FROM sales_outreach_followups WHERE opportunity_id=? ORDER BY step').all(id)
  .map(row => `${row.step}:${row.status}${row.cancel_reason ? `/${row.cancel_reason}` : ''}`);

test('follow-ups switch off and back on without losing the plan', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  seed(f);

  let result = await f.api(`${root}/followups/switch`, 'POST', { opportunityId: 'a1-o', on: false });
  assert.equal(result.followupSwitch, 'off');
  assert.deepEqual(plan(f, 'a1-o'), ['2:canceled/FOLLOWUP_OFF', '3:canceled/FOLLOWUP_OFF']);
  const drafts = (await f.api(root)).drafts;
  assert.equal(drafts.find(item => item.opportunityId === 'a1-o').followupSwitch, 'off', 'the mail list shows follow-ups off');

  result = await f.api(`${root}/followups/switch`, 'POST', { opportunityId: 'a1-o', on: true });
  assert.equal(result.followupSwitch, 'on');
  assert.deepEqual(plan(f, 'a1-o'), ['2:planned', '3:planned'], 'switching on restores the same plan');

  // Queued and approved steps after the first mail: the scheduled job is canceled, and both come back approved.
  await f.api(`${root}/followups/switch`, 'POST', { opportunityId: 'sent-o', on: false });
  assert.deepEqual(plan(f, 'sent-o'), ['2:canceled/FOLLOWUP_OFF_APPROVED', '3:canceled/FOLLOWUP_OFF_APPROVED']);
  assert.equal(f.db.prepare("SELECT status FROM sales_outreach_jobs WHERE id='j2'").get().status, 'canceled');
  await f.api(`${root}/followups/switch`, 'POST', { opportunityId: 'sent-o', on: true });
  assert.deepEqual(plan(f, 'sent-o'), ['2:approved', '3:approved']);

  // No plan: switching on builds one from the template for the customer's type.
  f.db.prepare(`INSERT INTO sales_outreach_templates(id,name,subject,body,followups,created_at,updated_at) VALUES
    ('t-agency','대행사 기본','제목','본문',?,?,?), ('t-direct','직접 고객 기본','제목','본문',?,?,?)`).run(
    JSON.stringify([{ step: 2, delayDays: 4, body: '{업체명} 대행사 후속' }]), time, time,
    JSON.stringify([{ step: 2, delayDays: 5, body: '{업체명} 직접 후속' }, { step: 3, delayDays: 9, body: '마지막' }]), time, time);
  await f.api(`${root}/followups/switch`, 'POST', { opportunityId: 'd1-o', on: true });
  assert.deepEqual(f.db.prepare("SELECT step,delay_days,body FROM sales_outreach_followups WHERE opportunity_id='d1-o' ORDER BY step").all()
    .map(row => ({ ...row })), [{ step: 2, delay_days: 5, body: '고객 d1 직접 후속' }, { step: 3, delay_days: 9, body: '마지막' }]);
  await f.api(`${root}/followups/switch`, 'POST', { opportunityId: 'd1-o', on: true }, 409);
});

test('bulk settings change chosen or filtered drafts and skip mail already scheduled', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  seed(f);

  let result = await f.api(`${root}/drafts/settings`, 'POST', { attach: false, opportunityIds: ['a1-o', 'a2-o', 'sent-o'], refreshIds: ['a1-o'] });
  assert.equal(result.changed, 2);
  assert.equal(result.skipped, 1);
  assert.deepEqual(result.reasons, { '예약·발송됨': 1 });
  assert.equal(result.drafts[0].attachProposal, false, 'the chosen drafts come back fresh for the review');
  assert.equal(f.db.prepare("SELECT attach_proposal FROM sales_opportunities WHERE id='sent-o'").get().attach_proposal, 1);

  await f.api(`${root}/drafts/settings`, 'POST', { attach: true, followups: true, opportunityIds: ['a1-o'] }, 400);
  result = await f.api(`${root}/drafts/settings`, 'POST', { followups: false, all: true, filters: { type: 'agency' } });
  assert.equal(result.changed, 1, 'only a1 has follow-ups to switch off');
  assert.deepEqual(result.reasons, { '후속 메일 없음': 1 });
  assert.deepEqual(plan(f, 'a1-o'), ['2:canceled/FOLLOWUP_OFF', '3:canceled/FOLLOWUP_OFF']);
});
