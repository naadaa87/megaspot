import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const root = 'https://local.test/api/admin/sales-crm';
const agency = {
  id: 'MS-901', type: 'agency', name: '테스트 이벤트 기획', email: 'hello@example.test',
  representativeEvent: '테스트 행사', representativeEventUrl: 'https://example.test/event',
  opportunities: [{ id: 'MS-901-FIRST', title: '다음 행사 장소 제안', priority: '높음', status: '미접촉',
    subject: '장소 제안', body: '안녕하세요.\n\n첫 번째 제안입니다.' }]
};

test('sales data requires the existing admin session and rejects another web origin', async () => {
  const app = fixture();
  const anonymous = await app.handle(new Request(root));
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get('cache-control'), 'no-store');
  const crossOrigin = await app.handle(new Request(`${root}/customers`, {
    method: 'POST', headers: { 'x-admin-key': app.env.ADMIN_KEY, origin: 'https://outside.test', 'content-type': 'application/json' },
    body: JSON.stringify({ name: '테스트 고객' })
  }));
  assert.equal(crossOrigin.status, 403);
  const response = await app.api('sales-crm');
  assert.equal(response.total, 0);
});

test('a repeated agency import preserves its customer identifier and edited outreach', async () => {
  const { api } = fixture();
  const first = await api('sales-crm/import', 'POST', { customers: [agency] });
  assert.deepEqual(first.inserted, { customers: 1, opportunities: 1, activities: 0 });
  const initial = await api('sales-crm/customers/MS-901');
  assert.equal(initial.customer.emailPermission, false);
  assert.equal(initial.opportunities[0].body, agency.opportunities[0].body);
  const version = initial.opportunities[0].updatedAt;
  await api('sales-crm/opportunities/MS-901-FIRST', 'PATCH', { subject: '수정한 제목', expectedUpdatedAt: version });
  await api('sales-crm/opportunities/MS-901-FIRST', 'PATCH', { subject: '오래된 화면의 제목', expectedUpdatedAt: version }, 409);
  const repeat = await api('sales-crm/import', 'POST', { customers: [agency] });
  assert.deepEqual(repeat.inserted, { customers: 0, opportunities: 0, activities: 0 });
  const data = await api('sales-crm/customers/MS-901');
  assert.equal(data.opportunities[0].subject, '수정한 제목');
  assert.equal((await api('sales-crm?type=agency&status=' + encodeURIComponent('미접촉'))).total, 1);
});

test('a repeat inquiry can be followed through an existing Megaspot booking', async () => {
  const { api } = fixture({ booking: true });
  const { customer } = await api('sales-crm/customers', 'POST', {
    type: 'direct', name: '테스트 대학', organizationUnit: '창업지원단', category: '대학·교육', email: 'office@example.test'
  }, 201);
  assert.equal((await api('sales-crm/opportunities', 'POST', { customerId: customer.id, title: '대학 해커톤', bookingCode: 'BK-MISSING' }, 400)).ok, false);
  const { opportunity } = await api('sales-crm/opportunities', 'POST', {
    customerId: customer.id, title: '대학 해커톤', eventType: '해커톤', status: '답사 협의',
    leadType: '재문의', bookingCode: 'BK-TEST', inquiryRef: 'MS-TEST', nextContactDate: '2020-01-01'
  }, 201);
  await api('sales-crm/activities', 'POST', {
    customerId: customer.id, opportunityId: opportunity.id, direction: 'inbound', channel: 'phone', note: '다음 회차 문의'
  }, 201);
  const records = await api(`sales-crm/customers/${customer.id}`);
  assert.equal(records.opportunities[0].bookingCode, 'BK-TEST');
  assert.equal(records.activities[0].opportunityId, opportunity.id);
  const list = await api('sales-crm?type=direct&due=1&status=' + encodeURIComponent('재문의'));
  assert.equal(list.total, 1);
  assert.equal(list.counts.inProgress, 1);
  assert.equal(list.counts.byStatus['재문의'], 1);
});
