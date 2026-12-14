import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

function nodes(roots) {
  return roots.flatMap(root => [root, ...nodes(root.children || [])]);
}

function selectPath(taxonomy, label) {
  const root = taxonomy.find(item => item.label.includes(label) || nodes(item.children || []).some(child => child.label.includes(label)));
  assert.ok(root, `missing taxonomy for ${label}`);
  const selected = nodes([root]).find(item => item.label.includes(label));
  const leaf = nodes([selected]).at(-1);
  return { root, leaf };
}

function query(filters) {
  return 'sales-crm?' + new URLSearchParams(filters).toString();
}

test('taxonomy is restricted to administrators and maps legacy agency rows without losing outreach text', async t => {
  const f = fixture(); t.after(() => f.db.close());
  const denied = await f.handle(new Request('https://local.test/api/admin/sales-crm/taxonomy'));
  assert.equal(denied.status, 401);
  const data = { id: 'MS-921', name: '검증 대행사', type: 'agency', category: '팬·문화', opportunities: [
    { id: 'MS-921-first', title: '장소 후보 제안', eventType: '팬·문화', subject: '원문 제목', body: '인사\n\n원문 본문' }
  ] };
  await f.api('sales-crm/import', 'POST', { customers: [data] });
  const out = await f.api('sales-crm/customers/MS-921');
  assert.equal(out.customer.organizerCategoryId, 'agency');
  assert.equal(out.customer.category, '팬·문화');
  assert.equal(out.opportunities[0].eventCategoryId, '');
  assert.equal(out.opportunities[0].body, data.opportunities[0].body);
  const { counts, taxonomies } = await f.api('sales-crm/taxonomy');
  assert.equal(taxonomies.organizer.find(root => root.id === 'agency').label, '행사대행·기획');
  assert.equal(counts.organizer.agency, 1);
});

test('a parent category matches descendants; the event format matches any record of the customer', async t => {
  const f = fixture(); t.after(() => f.db.close());
  const { taxonomies } = await f.api('sales-crm/taxonomy');
  const university = selectPath(taxonomies.organizer, '대학');
  const hackathon = selectPath(taxonomies.event, '해커톤');
  const { leaf: runway } = selectPath(taxonomies.event, '런웨이');
  const fair = selectPath(taxonomies.event, '박람회');
  assert.notEqual(university.root.id, university.leaf.id);
  const { customer } = await f.api('sales-crm/customers', 'POST', {
    name: '검증용 대학 조직', type: 'direct', organizationUnit: '창업지원단', organizerCategoryId: university.leaf.id
  }, 201);
  const { opportunity: hack } = await f.api('sales-crm/opportunities', 'POST', {
    customerId: customer.id, title: '해커톤 제안', eventCategoryId: hackathon.leaf.id, status: '미접촉'
  }, 201);
  await f.api('sales-crm/opportunities', 'POST', {
    customerId: customer.id, title: '런웨이 제안', eventCategoryId: runway.id, status: '답사 협의'
  }, 201);
  const filters = { type: 'direct', organizerCategoryId: university.root.id, eventCategoryId: hackathon.leaf.id, status: '상담 중' };
  // The format is found on one record and the stage on another: the customer still matches.
  assert.equal((await f.api(query(filters))).total, 1);
  assert.equal((await f.api(query({ ...filters, status: '종료' }))).total, 0);
  assert.equal((await f.api(query({ ...filters, eventCategoryId: fair.leaf.id }))).total, 0);
  await f.api(`sales-crm/opportunities/${hack.id}`, 'PATCH', { status: '답사 협의', expectedUpdatedAt: hack.updatedAt });
  const match = await f.api(query(filters));
  assert.equal(match.total, 1);
  assert.equal(match.items[0].opportunity.id, hack.id);
  const parent = await f.api(query({ ...filters, eventCategoryId: hackathon.root.id }));
  assert.equal(parent.total, 1);
  await f.api(query({ organizerCategoryId: 'invalid-organizer-id' }), 'GET', undefined, 400);
});

test('event history stores multiple actual occurrences with source and independent edit conflicts', async t => {
  const f = fixture(); t.after(() => f.db.close());
  const { taxonomies } = await f.api('sales-crm/taxonomy');
  const { leaf } = selectPath(taxonomies.event, '박람회');
  const { customer } = await f.api('sales-crm/customers', 'POST', { name: '검증 전시 주최', type: 'direct' }, 201);
  const eventFields = {
    customerId: customer.id, title: '연례 박람회', eventCategoryId: leaf.id,
    occurredOn: '2025-11', location: '서울 전시장', headcount: 90, sourceUrl: 'https://example.test/fair'
  };
  const { event } = await f.api('sales-crm/events', 'POST', eventFields, 201);
  await f.api('sales-crm/events', 'POST', { ...eventFields, occurredOn: '2024' }, 201);
  await f.api('sales-crm/events', 'POST', { ...eventFields, occurredOn: '2025-02-30' }, 400);
  await f.api(`sales-crm/events/${event.id}`, 'PATCH', { headcount: 110, expectedUpdatedAt: event.updatedAt });
  await f.api(`sales-crm/events/${event.id}`, 'PATCH', { headcount: 120, expectedUpdatedAt: event.updatedAt }, 409);
  const detail = await f.api(`sales-crm/customers/${customer.id}`);
  assert.equal(detail.events.length, 2);
  assert.equal(detail.opportunities.length, 0);
  assert.equal(detail.events[0].headcount, 110);
  assert.equal(detail.events[0].occurredOn, '2025-11');
  assert.equal(detail.events[0].sourceUrl, 'https://example.test/fair');
  assert.equal((await f.api(query({ eventCategoryId: leaf.id }))).total, 1);
  assert.equal((await f.api(query({ eventCategoryId: leaf.id, status: '상담 중' }))).total, 0);
});
