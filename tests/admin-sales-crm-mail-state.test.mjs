import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const now = '2026-12-14T00:00:00.000Z';

// Customers with one opportunity each, in different mail states.
function seed(t) {
  const f = fixture();
  t.after(() => f.db.close());
  const customer = f.db.prepare(`INSERT INTO sales_customers(id,type,name,email,created_at,updated_at) VALUES (?, 'direct', ?, ?, ?, ?)`);
  const opportunity = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,status,created_at,updated_at) VALUES (?, ?, '행사', ?, ?, ?)`);
  const permission = f.db.prepare(`INSERT INTO sales_outreach_permissions(email,status,reason,proof,expires_on,created_at,updated_at) VALUES (?, ?, '근거', '출처', ?, ?, ?)`);
  const job = f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,claimed_at,sent_at,rfc_message_id,step,created_at,updated_at) VALUES (?,?,'sender',?,?,?,'제목','본문','campaign',?,?,?,?,?,?,?,?)`);
  f.db.prepare(`INSERT INTO sales_outreach_accounts(id,email,status,created_at,updated_at) VALUES ('sender','sender@example.test','connected',?,?)`).run(now, now);
  const add = (id, email, status = '미접촉') => {
    customer.run(id, `고객 ${id}`, email, now, now);
    opportunity.run(`${id}-o`, id, status, now, now);
  };
  add('noemail', '');
  add('needed', 'needed@example.test');
  add('allowed', 'allowed@example.test');
  permission.run('allowed@example.test', 'allowed', '', now, now);
  add('expired', 'expired@example.test');
  permission.run('expired@example.test', 'allowed', '2026-01-01', now, now);
  add('blocked', 'blocked@example.test');
  permission.run('blocked@example.test', 'blocked', '', now, now);
  // A blocked main address with an allowed extra channel can still be sent to.
  add('channel', 'main@example.test');
  permission.run('main@example.test', 'blocked', '', now, now);
  f.db.prepare(`INSERT INTO sales_contact_channels(id,customer_id,channel,value,normalized_value,created_at,updated_at)
    VALUES ('ch','channel','email','Team@Example.test','team@example.test',?,?)`).run(now, now);
  permission.run('team@example.test', 'allowed', '', now, now);
  add('sequence', 'seq@example.test', '연락 완료');
  job.run('seq-1', 'b1', 'sequence', 'sequence-o', 'seq@example.test', 'sent', now, now, '2026-12-14T01:00:00.000Z', 'seq-1@x.test', 1, now, now);
  job.run('seq-2', 'b2', 'sequence', 'sequence-o', 'seq@example.test', 'scheduled', '2026-12-17T00:00:00.000Z', '', '', 'seq-2@x.test', 2, now, now);
  add('replied', 'reply@example.test', '회신');
  job.run('reply-1', 'b3', 'replied', 'replied-o', 'reply@example.test', 'sent', now, now, now, 'reply-1@x.test', 1, now, now);
  f.db.prepare(`INSERT INTO sales_outreach_replies(id,account_id,job_id,provider_message_id,sender,kind,subject,snippet,received_at,created_at)
    VALUES ('r1','sender','reply-1','m1','reply@example.test','reply','Re','견적 문의','2026-12-15T01:00:00.000Z',?)`).run(now);
  add('unsub', 'unsub@example.test');
  job.run('unsub-1', 'b4', 'unsub', 'unsub-o', 'unsub@example.test', 'sent', now, now, now, 'unsub-1@x.test', 1, now, now);
  f.db.prepare(`INSERT INTO sales_outreach_replies(id,account_id,job_id,provider_message_id,sender,kind,subject,snippet,received_at,handled_at,created_at)
    VALUES ('r2','sender','unsub-1','m2','unsub@example.test','unsubscribe','Re','수신거부',?,?,?)`).run(now, now, now);
  return f;
}

test('the customer list carries each opportunity\'s mail state', async t => {
  const f = seed(t);
  const { items } = await f.api('sales-crm?limit=50');
  const mail = Object.fromEntries(items.map(item => [item.id, item.opportunity.mail]));
  assert.equal(mail.noemail.access, 'none');
  assert.equal(mail.needed.access, 'allowed', 'an address with no record may be mailed');
  assert.equal(mail.allowed.access, 'allowed');
  assert.equal(mail.expired.access, 'allowed', 'an old expiry date no longer stops mail');
  assert.equal(mail.blocked.access, 'blocked');
  assert.equal(mail.channel.access, 'allowed', 'an allowed extra email channel counts');
  assert.deepEqual({ ...mail.sequence, access: undefined, replyKind: undefined, replyAt: undefined }, {
    sentStep: 1, sentAt: '2026-12-14T01:00:00.000Z', nextStep: 2, nextAt: '2026-12-17T00:00:00.000Z',
    uncertain: 0, replyOpen: 0, access: undefined, replyKind: undefined, replyAt: undefined,
  });
  assert.equal(mail.sequence.replyKind, null);
  assert.equal(mail.replied.replyKind, 'reply');
  assert.equal(mail.replied.replyOpen, 1);
  assert.equal(mail.replied.replyAt, '2026-12-15T01:00:00.000Z');
  assert.equal(mail.unsub.replyKind, 'unsubscribe');
  assert.equal(mail.unsub.replyOpen, 0);
});

test('the mail overview reports today\'s use of the daily limit per sender', async t => {
  const f = seed(t);
  const today = new Date().toISOString();
  f.db.prepare("UPDATE sales_outreach_jobs SET claimed_at='2026-01-01T00:00:00.000Z'").run();
  f.db.prepare("UPDATE sales_outreach_jobs SET claimed_at=? WHERE id IN ('seq-1','reply-1')").run(today);
  f.db.prepare("UPDATE sales_outreach_jobs SET scheduled_at=? WHERE id='seq-2'").run(today);
  const overview = await f.api('sales-crm/outreach');
  assert.equal(overview.configuration.dailyLimit, 20);
  const [sender] = overview.accounts;
  assert.equal(sender.usedToday, 2);
  assert.equal(sender.queuedToday, 1);
});

test('the customer detail carries the customer\'s mail jobs, replies, follow-up plans and address permissions', async t => {
  const f = seed(t);
  f.db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,job_id,approved_at,created_at,updated_at)
    VALUES ('plan-2','sequence-o','sequence',2,3,'후속 본문','queued','seq-2',?,?,?)`).run(now, now, now);
  const sequence = (await f.api('sales-crm/customers/sequence')).outreach;
  assert.deepEqual(sequence.jobs.map(job => [job.id, job.step, job.status]), [['seq-2', 2, 'scheduled'], ['seq-1', 1, 'sent']]);
  assert.deepEqual(sequence.plans['sequence-o'].steps.map(step => [step.step, step.status, step.body]), [[2, 'queued', '후속 본문']]);
  assert.match(sequence.plans['sequence-o'].version, /^plan-2@/);
  assert.deepEqual(sequence.permissions, [{ email: 'seq@example.test', status: 'allowed', reason: '', proof: '', expiresOn: '', updatedAt: '' }]);
  assert.equal(sequence.settings.proposal.summaryUrl, 'https://megaspot.kr/proposal/megaspot-space-proposal-summary.pdf');

  const replied = (await f.api('sales-crm/customers/replied')).outreach;
  assert.deepEqual(replied.replies.map(reply => [reply.kind, reply.opportunityId, reply.snippet, reply.handledAt]), [['reply', 'replied-o', '견적 문의', '']]);

  const channel = (await f.api('sales-crm/customers/channel')).outreach;
  assert.deepEqual(channel.permissions.map(item => [item.email, item.status]), [['main@example.test', 'blocked'], ['team@example.test', 'allowed']]);
});

test('the customer list filters by mail state and counts the day\'s mail work', async t => {
  const f = seed(t);
  f.db.prepare("UPDATE sales_opportunities SET subject='제목', body='본문' WHERE id IN ('needed-o','allowed-o','expired-o')").run();
  f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,
    scheduled_at,rfc_message_id,step,created_at,updated_at) VALUES ('unsure','b9','sender','allowed','allowed-o','allowed@example.test','제목','본문','campaign','uncertain',?,'u@x.test',1,?,?),
    ('failed','b9','sender','needed','needed-o','needed@example.test','제목','본문','campaign','failed',?,'f@x.test',1,?,?),
    ('failed-old','b8','sender','expired','expired-o','expired@example.test','제목','본문','campaign','failed',?,'fo@x.test',1,?,?),
    ('resent','b10','sender','expired','expired-o','expired@example.test','제목','본문','campaign','scheduled','2026-12-20T00:00:00.000Z','r@x.test',1,?,?)`)
    .run(now, now, now, now, now, now, now, now, now, now, now);
  const ids = async (mail) => (await f.api(`sales-crm?limit=50&mail=${mail}`)).items.map(item => item.id).sort();
  assert.deepEqual(await ids('reply'), ['replied']);
  assert.deepEqual(await ids('scheduled'), ['expired', 'sequence']);
  assert.deepEqual(await ids('attention'), ['allowed', 'needed'], 'a failure that was scheduled again needs no look');
  await f.api('sales-crm?mail=other', 'GET', undefined, 400);

  const { mailToday } = await f.api('sales-crm?limit=1');
  assert.equal(mailToday.openReplies, 1);
  assert.equal(mailToday.scheduled, 2);
  assert.equal(mailToday.attention, 2);
  assert.equal(mailToday.dailyLimit, 20);
  assert.equal(mailToday.permissionNeeded, undefined);
  assert.equal(mailToday.readyToSend, 1, 'drafts with an address that is not blocked and no mail scheduled, sending or to check');
});

test('handling the last open reply clears only the automatic reply-check next contact', async t => {
  const f = seed(t);
  const { replies } = await f.api('sales-crm/outreach');
  const reply = replies.find(item => item.id === 'r1');
  assert.equal(reply.opportunityId, 'replied-o');
  assert.equal(reply.customerId, 'replied');
  assert.equal(reply.opportunityStatus, '회신');
  assert.ok(reply.opportunityUpdatedAt);

  f.db.prepare("UPDATE sales_opportunities SET next_contact_date='2026-12-15', next_action='메일 회신 확인' WHERE id='replied-o'").run();
  f.db.prepare(`INSERT INTO sales_outreach_replies(id,account_id,job_id,provider_message_id,sender,kind,subject,snippet,received_at,created_at)
    VALUES ('r3','sender','reply-1','m3','reply@example.test','reply','Re','추가 문의','2026-12-15T02:00:00.000Z',?)`).run(now);
  const first = await f.api('sales-crm/outreach/replies/handled', 'POST', { replyId: 'r1' });
  assert.equal(first.clearedNextContact, false, 'another reply is still open');
  const second = await f.api('sales-crm/outreach/replies/handled', 'POST', { replyId: 'r3' });
  assert.equal(second.clearedNextContact, true);
  const row = f.db.prepare("SELECT next_contact_date, next_action FROM sales_opportunities WHERE id='replied-o'").get();
  assert.deepEqual({ ...row }, { next_contact_date: '', next_action: '' });

  f.db.prepare("UPDATE sales_outreach_replies SET handled_at='' WHERE id='r1'").run();
  f.db.prepare("UPDATE sales_opportunities SET next_contact_date='2026-12-18', next_action='견적서 보내기' WHERE id='replied-o'").run();
  assert.equal((await f.api('sales-crm/outreach/replies/handled', 'POST', { replyId: 'r1' })).clearedNextContact, false);
  assert.equal(f.db.prepare("SELECT next_action FROM sales_opportunities WHERE id='replied-o'").get().next_action, '견적서 보내기');
});
