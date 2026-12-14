import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const list = (f, filters = {}) => f.api(`sales-crm?${new URLSearchParams(filters)}`);

test('contact coverage recognizes representative routes and saved channels without counting a homepage alone', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const { customer: email } = await f.api('sales-crm/customers', 'POST', { name: '대표 이메일', email: 'office@example.test' }, 201);
  const { customer: phone } = await f.api('sales-crm/customers', 'POST', { name: '대표 전화', phone: '02-123-4567' }, 201);
  const { customer: inquiry } = await f.api('sales-crm/customers', 'POST', { name: '공식 문의', contactUrl: 'https://example.test/inquiry' }, 201);
  const { customer: saved } = await f.api('sales-crm/customers', 'POST', { name: '저장 채널', type: 'agency' }, 201);
  const { customer: homepage } = await f.api('sales-crm/customers', 'POST', { name: '홈페이지만', websiteUrl: 'https://example.test/' }, 201);
  const { customer: empty } = await f.api('sales-crm/customers', 'POST', { name: '미등록 고객' }, 201);

  await f.api('sales-crm/contacts', 'POST', { customerId: saved.id, channel: 'sns', value: '@fixture' }, 201);
  await f.api('sales-crm/contacts', 'POST', { customerId: saved.id, channel: 'messenger', value: 'fixture' }, 201);

  const unfiltered = await list(f);
  assert.equal(unfiltered.total, 6);
  const present = await list(f, { contactCoverage: 'present' });
  assert.equal(present.total, 4);
  assert.deepEqual(new Set(present.items.map(item => item.id)), new Set([email.id, phone.id, inquiry.id, saved.id]));
  const missing = await list(f, { contactCoverage: 'missing' });
  assert.equal(missing.total, 2);
  assert.deepEqual(new Set(missing.items.map(item => item.id)), new Set([homepage.id, empty.id]));
  assert.equal((await list(f, { contactCoverage: 'present', type: 'direct' })).total, 3);
  // 메일 있음: the customer's own business address or a saved email channel.
  const { customer: channelMail } = await f.api('sales-crm/customers', 'POST', { name: '채널 메일만' }, 201);
  await f.api('sales-crm/contacts', 'POST', { customerId: channelMail.id, channel: 'email', value: 'team@example.test' }, 201);
  const mail = await list(f, { contactCoverage: 'email' });
  assert.deepEqual(new Set(mail.items.map(item => item.id)), new Set([email.id, channelMail.id]));
  assert.equal(present.counts.customers, unfiltered.counts.customers);
  await f.api('sales-crm?contactCoverage=unknown', 'GET', undefined, 400);
});

test('priority applies to the same sales record as status and due date; event format to the customer', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const { taxonomies } = await f.api('sales-crm/taxonomy');
  const format = taxonomies.event[0].id;
  const otherFormat = taxonomies.event[1].id;
  const { customer } = await f.api('sales-crm/customers', 'POST', { name: '우선 연락 검증', email: 'team@example.test' }, 201);
  await f.api('sales-crm/customers', 'POST', { name: '기회 없는 신규 고객' }, 201);
  const { opportunity: high } = await f.api('sales-crm/opportunities', 'POST', {
    customerId: customer.id, title: '우선 제안', priority: '높음', status: '미접촉', eventCategoryId: otherFormat, nextContactDate: '2099-01-01'
  }, 201);
  await f.api('sales-crm/opportunities', 'POST', {
    customerId: customer.id, title: '예정일 도래 제안', priority: '보통', status: '답사 협의', eventCategoryId: format, nextContactDate: '2025-01-01'
  }, 201);
  await f.api('sales-crm/events', 'POST', {
    customerId: customer.id, title: '이전 개최', eventCategoryId: format, occurredOn: '2025-01-01'
  }, 201);

  assert.equal((await list(f, { status: '미접촉' })).total, 2);
  const urgent = await list(f, { status: '미접촉', priority: 'high' });
  assert.equal(urgent.total, 1);
  assert.equal(urgent.items[0].opportunity.id, high.id);
  assert.equal((await list(f, { priority: 'high', status: '답사 협의' })).total, 0);
  assert.equal((await list(f, { priority: 'high', due: '1' })).total, 0);
  assert.equal((await list(f, { priority: 'high', eventCategoryId: format })).total, 1);
  assert.equal((await list(f, { priority: 'high', eventCategoryId: otherFormat, contactCoverage: 'present' })).total, 1);
  assert.equal((await list(f, { priority: 'high', due: '1', eventCategoryId: format })).total, 0);
  // Simple stages: 미발송 covers 미접촉 and customers without a record; 상담 중 covers the visit and quote steps.
  const stages = await list(f, { status: '미발송' });
  assert.equal(stages.total, 2);
  // The counts take each customer once, at the stage of its newest open record. Both records here can share a
  // timestamp, so only the record-less customer's stage is fixed.
  assert.equal(stages.counts.byGroup['미발송'] + stages.counts.byGroup['상담 중'], 2);
  assert.ok(stages.counts.byGroup['미발송'] >= 1);
  assert.equal((await list(f, { status: '상담 중' })).total, 1);
  assert.ok(stages.statusGroups['상담 중'].includes('답사 협의'));
  await f.api('sales-crm?priority=low', 'GET', undefined, 400);
});
