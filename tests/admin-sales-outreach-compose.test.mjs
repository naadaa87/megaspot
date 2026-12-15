import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const root = 'sales-crm/outreach';
const time = '2026-12-12T00:00:00.000Z';

test('proposal drafts are made for picked customers from a template, skipping those that cannot get a first mail', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const post = (path, body, status) => f.api(`${root}/${path}`, 'POST', body, status);
  const customer = f.db.prepare(`INSERT INTO sales_customers(id,type,name,organization_unit,contact_name,email,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?)`);
  customer.run('fresh', 'agency', '가상 대행사', '기획팀', '김담당', 'plan@agency.example.test', time, time);
  customer.run('record', 'direct', '가상 대학', '총학생회', '', 'council@univ.example.test', time, time);
  customer.run('noemail', 'direct', '이메일 없는 곳', '', '', '', time, time);
  customer.run('blocked', 'direct', '수신거부한 곳', '', '', 'stop@example.test', time, time);
  customer.run('drafted', 'direct', '초안 있는 곳', '', '', 'draft@example.test', time, time);
  customer.run('mailed', 'direct', '이미 보낸 곳', '', '', 'sent@example.test', time, time);
  customer.run('channel', 'direct', '채널만 있는 곳', '행사팀', '', '', time, time);
  customer.run('nocontact', 'direct', '담당자 모르는 곳', '', '', 'office@example.test', time, time);
  f.db.prepare(`INSERT INTO sales_contact_channels(id,customer_id,channel,value,normalized_value,created_at,updated_at)
    VALUES ('ch','channel','email','Team@Example.test','team@example.test',?,?)`).run(time, time);
  f.db.prepare(`INSERT INTO sales_outreach_permissions(email,status,reason,proof,created_at,updated_at)
    VALUES ('stop@example.test','blocked','수신거부','회신',?,?)`).run(time, time);
  const record = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,status,subject,body,last_sent_at,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  record.run('record-o', 'record', '신입생 환영회', '미접촉', '', '', '', time, time);
  record.run('drafted-o', 'drafted', '제안서 발송', '미접촉', '기존 제목', '기존 본문', '', time, time);
  record.run('mailed-o', 'mailed', '제안서 발송', '연락 완료', '보낸 제목', '보낸 본문', time, time, time);
  f.db.prepare(`INSERT INTO sales_outreach_accounts(id,email,status,created_at,updated_at) VALUES ('acc','sender@example.test','connected',?,?)`).run(time, time);
  f.db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,subject,body,mode,status,scheduled_at,sent_at,rfc_message_id,created_at,updated_at)
    VALUES ('job','b','acc','mailed','mailed-o','sent@example.test','보낸 제목','보낸 본문','campaign','sent',?,?,'job@x.test',?,?)`).run(time, time, time, time);

  const { id: templateId } = await post('templates/save', {
    name: '3단계 소개', subject: '[메가스팟] {업체명} 행사 공간 제안', body: '{업체명} {담당부서|담당자님}께\n\n{행사명} 공간을 제안드립니다.',
    attachProposal: true, followups: [{ step: 2, delayDays: 4, body: '{업체명} 다시 연락드립니다.' }, { step: 3, delayDays: 7, body: '마지막 안내입니다.' }]
  }, 201);
  const { id: strict } = await post('templates/save', { name: '담당자 필수', subject: '{담당자}님께', body: '본문' }, 201);

  await post('drafts/compose', { customerIds: [], templateId }, 400);
  await post('drafts/compose', { customerIds: ['fresh'], templateId: 'missing' }, 404);

  const result = await post('drafts/compose', {
    customerIds: ['fresh', 'record', 'noemail', 'blocked', 'drafted', 'mailed', 'channel'], templateId
  });
  assert.equal(result.created, 2);
  assert.equal(result.filled, 1);
  assert.deepEqual(Object.fromEntries(result.skipped.map(item => [item.customerId, item.reason])), {
    noemail: '이메일 없음', blocked: '수신거부·발송 차단', drafted: '이미 메일 초안이 있음', mailed: '이미 제안서를 보냄'
  });

  // A new record named "제안서 발송" carries the filled text and the template's 2nd/3rd mail as a plan.
  const made = f.db.prepare("SELECT * FROM sales_opportunities WHERE customer_id='fresh'").all();
  assert.equal(made.length, 1);
  assert.equal(made[0].title, '제안서 발송');
  assert.equal(made[0].status, '미접촉');
  assert.equal(made[0].subject, '[메가스팟] 가상 대행사 행사 공간 제안');
  assert.equal(made[0].body, '가상 대행사 기획팀께\n\n제안서 발송 공간을 제안드립니다.');
  // Each company gets the first mail only: the template's follow-ups are kept, switched off.
  const plan = f.db.prepare('SELECT step,delay_days,body,status,cancel_reason FROM sales_outreach_followups WHERE opportunity_id=? ORDER BY step').all(made[0].id);
  assert.deepEqual(plan.map(item => ({ ...item })), [
    { step: 2, delay_days: 4, body: '가상 대행사 다시 연락드립니다.', status: 'canceled', cancel_reason: 'FOLLOWUP_OFF' },
    { step: 3, delay_days: 7, body: '마지막 안내입니다.', status: 'canceled', cancel_reason: 'FOLLOWUP_OFF' }
  ]);
  const switched = await post('drafts/settings', { followups: true, opportunityIds: [made[0].id] });
  assert.equal(switched.changed, 1, 'switching follow-ups on brings the template plan back');
  assert.deepEqual(f.db.prepare("SELECT DISTINCT status FROM sales_outreach_followups WHERE opportunity_id=?").all(made[0].id).map(row => row.status), ['planned']);
  // An open record without text is reused, and its own title fills {행사명}; the fallback covers an empty field.
  const reused = f.db.prepare("SELECT subject,body FROM sales_opportunities WHERE id='record-o'").get();
  assert.equal(reused.body, '가상 대학 총학생회께\n\n신입생 환영회 공간을 제안드립니다.');
  assert.equal(f.db.prepare("SELECT body FROM sales_opportunities WHERE id='drafted-o'").get().body, '기존 본문');
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM sales_opportunities WHERE customer_id IN ('noemail','blocked','mailed','drafted')").get().n, 2);

  // The new drafts show up in the mail screen, ready for review.
  const overview = await f.api(root);
  const ready = new Set(overview.drafts.map(item => item.customerId));
  for (const customerId of ['fresh', 'record', 'channel']) assert.ok(ready.has(customerId), customerId);

  // Running it again finds the drafts and skips them; a template with an empty variable writes nothing.
  const again = await post('drafts/compose', { customerIds: ['fresh'], templateId });
  assert.equal(again.created + again.filled, 0);
  assert.equal(again.skipped[0].reason, '이미 메일 초안이 있음');
  const empty = await post('drafts/compose', { customerIds: ['nocontact'], templateId: strict });
  assert.equal(empty.created + empty.filled, 0);
  assert.match(empty.skipped[0].reason, /담당자/);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM sales_opportunities WHERE customer_id='nocontact'").get().n, 0);
});
