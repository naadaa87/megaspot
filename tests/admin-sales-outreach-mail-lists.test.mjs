import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const time = '2026-12-12T00:00:00.000Z';

test('the mail tab lists 예약 soonest first and 발송됨 newest first, with problems marked', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  f.db.prepare(`INSERT INTO sales_outreach_accounts(id,email,scopes,status,created_at,updated_at) VALUES ('acc','s@example.test','','connected',?,?)`).run(time, time);
  const customer = f.db.prepare(`INSERT INTO sales_customers(id,type,name,organizer_category_id,email,created_at,updated_at) VALUES (?,'direct',?,'',?,?,?)`);
  const draft = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,created_at,updated_at) VALUES (?,?,'제안',?,?)`);
  const job = f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,sent_at,rfc_message_id,step,created_at,updated_at) VALUES (?,?,'acc',?,?,?,'제목','본문',?,?,?,?,?,1,?,?)`);
  const rows = [
    ['late', 'scheduled', '2026-12-20T01:00:00.000Z', ''],
    ['soon', 'scheduled', '2026-12-18T01:00:00.000Z', ''],
    ['going', 'sending', '2026-12-17T01:00:00.000Z', ''],
    ['old', 'sent', '2026-12-10T01:00:00.000Z', '2026-12-10T01:05:00.000Z'],
    ['new', 'sent', '2026-12-14T01:00:00.000Z', '2026-12-14T01:05:00.000Z'],
    ['bounced', 'sent', '2026-12-12T01:00:00.000Z', '2026-12-12T01:05:00.000Z'],
    ['unsure', 'uncertain', '2026-12-13T01:00:00.000Z', ''],
    ['broken', 'failed', '2026-12-11T01:00:00.000Z', ''],
    ['dropped', 'canceled', '2026-12-19T01:00:00.000Z', ''],
  ];
  for (const [id, status, scheduled, sent] of rows) {
    customer.run(id, `고객 ${id}`, `${id}@example.test`, time, time);
    draft.run(`${id}-o`, id, time, time);
    job.run(id, `b-${id}`, id, `${id}-o`, `${id}@example.test`, 'campaign', status, scheduled, sent, `<${id}@x>`, time, time);
  }
  f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,recipient,subject,body,mode,status,scheduled_at,rfc_message_id,created_at,updated_at)
    VALUES ('test-mail','b-test','acc','s@example.test','제목','본문','test','scheduled','2026-12-16T01:00:00.000Z','<t@x>',?,?)`).run(time, time);
  f.db.prepare(`INSERT INTO sales_outreach_replies(id,account_id,job_id,provider_message_id,kind,received_at,created_at) VALUES ('r','acc','bounced','m','bounce',?,?)`).run(time, time);

  const view = await f.api('sales-crm/outreach');
  assert.deepEqual(view.upcoming.map(item => item.id), ['going', 'soon', 'late'], '예약: not sent yet, soonest first; test mail and canceled ones stay out');
  assert.equal(view.upcomingTotal, 3);
  // Sent time, or the last change for a send that did not finish (failed and uncertain ones: 12/12 00:00 here).
  assert.deepEqual(view.sentMail.map(item => [item.id, item.status, item.bounced]),
    [['new', 'sent', false], ['bounced', 'sent', true], ['unsure', 'uncertain', false], ['broken', 'failed', false], ['old', 'sent', false]],
    '발송됨: newest first, with bounce, failure and uncertain ones kept and marked');
  assert.equal(view.sentTotal, 5);
});

test('a draft whose mail is already scheduled or sent leaves 발송 가능', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  f.db.prepare(`INSERT INTO sales_outreach_accounts(id,email,scopes,status,created_at,updated_at) VALUES ('acc','s@example.test','','connected',?,?)`).run(time, time);
  const customer = f.db.prepare(`INSERT INTO sales_customers(id,type,name,organizer_category_id,email,created_at,updated_at) VALUES (?,'direct',?,'',?,?,?)`);
  const draft = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,created_at,updated_at) VALUES (?,?,'제안','제목','본문',?,?)`);
  const job = f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,rfc_message_id,step,created_at,updated_at) VALUES (?,?,'acc',?,?,?,'제목','본문','campaign',?,?,?,1,?,?)`);
  for (const [id, status] of [['free', ''], ['queued', 'scheduled'], ['going', 'sending'], ['dropped', 'canceled'], ['broken', 'failed']]) {
    customer.run(id, `고객 ${id}`, `${id}@example.test`, time, time);
    draft.run(`${id}-o`, id, time, time);
    if (status) job.run(id, `b-${id}`, id, `${id}-o`, `${id}@example.test`, status, '2026-12-18T01:00:00.000Z', `<${id}@x>`, time, time);
  }
  const view = await f.api('sales-crm/outreach');
  assert.deepEqual(view.drafts.map(item => item.opportunityId).sort(), ['broken-o', 'dropped-o', 'free-o'],
    'scheduled and sending drafts are in 예약 only; canceled and failed ones can be sent again');
  assert.equal(view.draftPage.groups.ready, 3);
});
