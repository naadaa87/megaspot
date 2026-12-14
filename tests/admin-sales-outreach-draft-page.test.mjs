import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const time = '2026-12-12T00:00:00.000Z';

test('the mail tab lists every draft in pages, with real totals, filters and the subjects in use', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const customer = f.db.prepare(`INSERT INTO sales_customers(id,type,name,organizer_category_id,email,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?)`);
  const draft = f.db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,status,subject,body,created_at,updated_at)
    VALUES (?,?,'제안서 발송','미접촉',?,'본문',?,?)`);
  // 150 agencies (two subjects) and 30 direct customers, one of them unclassified, plus mail-less and blocked drafts.
  for (let i = 0; i < 180; i++) {
    const agency = i < 150;
    const id = `c${String(i).padStart(3, '0')}`;
    customer.run(id, agency ? 'agency' : 'direct', `${agency ? '대행사' : '대학'} ${i}`,
      agency ? (i % 2 ? 'agency-brand-promotion' : 'agency-conferences') : (i === 179 ? '' : 'education'),
      `${id}@example.test`, time, time);
    draft.run(`${id}-o`, id, agency ? (i % 3 ? '대행사 제안' : '대행사 2차 문안') : '학교 제안', time, `2026-12-12T00:${String(i % 60).padStart(2, '0')}:00.000Z`);
  }
  customer.run('noemail', 'direct', '이메일 없음', '', '', time, time);
  draft.run('noemail-o', 'noemail', '학교 제안', time, time);
  customer.run('stopped', 'direct', '수신거부', '', 'stop@example.test', time, time);
  draft.run('stopped-o', 'stopped', '학교 제안', time, time);
  f.db.prepare(`INSERT INTO sales_outreach_permissions(email,status,reason,proof,created_at,updated_at)
    VALUES ('stop@example.test','blocked','수신거부','회신',?,?)`).run(time, time);

  const page = async (query = '') => f.api(`sales-crm/outreach${query ? `?${query}` : ''}`);
  const first = await page();
  assert.equal(first.drafts.length, 100, 'one page of 100');
  assert.deepEqual(first.draftPage.groups, { ready: 180, noemail: 1, blocked: 1 });
  assert.equal(first.draftPage.total, 180);
  assert.deepEqual(first.draftPage.subjects, [
    { subject: '대행사 제안', count: 100 }, { subject: '대행사 2차 문안', count: 50 }, { subject: '학교 제안', count: 30 }]);
  assert.ok(first.organizerOptions.some(item => item.id === 'agency' && item.depth === 0));
  const second = await page('page=2');
  assert.equal(second.drafts.length, 80);
  assert.equal(new Set([...first.drafts, ...second.drafts].map(item => item.opportunityId)).size, 180, 'pages do not overlap');

  const agencies = await page('type=agency');
  assert.equal(agencies.draftPage.total, 150);
  assert.deepEqual(agencies.draftPage.groups, { ready: 150, noemail: 0, blocked: 0 });
  assert.equal((await page('type=agency&subject=' + encodeURIComponent('대행사 2차 문안'))).draftPage.total, 50);
  assert.equal((await page('organizer=agency-brand')).draftPage.total, 75, 'a parent category takes its children');
  assert.equal((await page('organizer=unclassified')).draftPage.total, 1);
  assert.equal((await page('q=' + encodeURIComponent('대학 17'))).draftPage.total, 10, 'by name: 대학 170~179');
  const blocked = await page('group=blocked');
  assert.deepEqual(blocked.drafts.map(item => item.customerId), ['stopped']);
  assert.equal((await page('group=noemail')).drafts[0].recipients.length, 0);

  await f.api('sales-crm/outreach?type=other', 'GET', undefined, 400);
  await f.api('sales-crm/outreach?group=sent', 'GET', undefined, 400);
  await f.api('sales-crm/outreach?organizer=nope', 'GET', undefined, 400);
  assert.equal((await f.api('sales-crm?limit=1')).mailToday.readyToSend, 180, 'the today line counts every sendable draft');
});
