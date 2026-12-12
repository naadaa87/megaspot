import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const contacts = 'sales-crm/contacts';
const customers = 'sales-crm/customers';

test('contact channels require an admin session and validate their values and sources', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const { customer } = await f.api(customers, 'POST', { name: '연락 채널 검증 업체' }, 201);
  const entry = { customerId: customer.id, channel: 'email', value: 'office@example.test' };
  const endpoint = `https://local.test/api/admin/${contacts}`;
  const anonymous = await f.handle(new Request(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(entry)
  }));
  assert.equal(anonymous.status, 401);
  const crossOrigin = await f.handle(new Request(endpoint, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://outside.test', 'x-admin-key': f.env.ADMIN_KEY },
    body: JSON.stringify(entry)
  }));
  assert.equal(crossOrigin.status, 403);

  for (const fields of [
    { channel: 'unknown' },
    { value: 'not-an-email' },
    { channel: 'phone', value: '기관 상담' },
    { channel: 'form', value: 'javascript:alert(1)' },
    { channel: 'sns', value: 'data:text/plain,hello' },
    { sourceUrl: 'file:///source.txt' },
    { sourceUrl: 'https://name:password@example.test/contact' },
    { verifiedOn: '2026-02-31' }
  ]) {
    await f.api(contacts, 'POST', { ...entry, ...fields }, 400);
  }
  assert.deepEqual((await f.api(`${customers}/${customer.id}`)).contacts, []);
});

test('parent institution, individual unit and additional contact values are searchable without duplicating customers', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const { customer: admissions } = await f.api(customers, 'POST', {
    name: '입학 설명 행사 운영팀', parentOrganization: '테스트 서울대학교', organizationUnit: '입학 학생지원실', type: 'direct'
  }, 201);
  const { customer: startup } = await f.api(customers, 'POST', {
    name: '창업 행사 운영팀', parentOrganization: '테스트 서울대학교', organizationUnit: '창업 산학협력실', type: 'direct'
  }, 201);
  await f.api(contacts, 'POST', {
    customerId: admissions.id, channel: 'email', value: 'fresh-route@example.test', department: '행사 접수 운영실', contactName: '가상 담당자'
  }, 201);
  await f.api(contacts, 'POST', {
    customerId: admissions.id, channel: 'form', value: 'https://example.test/fresh-route'
  }, 201);

  async function matches(term, expected) {
    const result = await f.api(`sales-crm?${new URLSearchParams({ q: term })}`);
    assert.equal(result.total, expected.length, term);
    assert.deepEqual(result.items.map(item => item.id).sort(), [...expected].sort(), term);
  }

  await matches('테스트 서울대학교', [admissions.id, startup.id]);
  await matches('입학 학생지원실', [admissions.id]);
  await matches('창업 산학협력실', [startup.id]);
  await matches('fresh-route', [admissions.id]);
  await matches('행사 접수 운영실', [admissions.id]);
  await matches('가상 담당자', [admissions.id]);
  const detail = await f.api(`${customers}/${admissions.id}`);
  assert.equal(detail.customer.parentOrganization, '테스트 서울대학교');
  assert.equal(detail.customer.organizationUnit, '입학 학생지원실');
  assert.equal(detail.contacts.length, 2);
  assert.deepEqual((await f.api(`${customers}/${startup.id}`)).contacts, []);
});

test('multiple channels and independent edits preserve the representative contact and existing mail draft', async t => {
  const f = fixture();
  t.after(() => f.db.close());
  const legacy = {
    id: 'MS-771', type: 'agency', name: '기존 테스트 행사 대행사', email: 'primary@example.test', phone: '02-555-0123',
    contactName: '기존 담당자', contactRole: '대표 문의팀',
    contactUrl: 'https://example.test/primary-form', contactSourceUrl: 'https://example.test/primary-source', emailPermission: true,
    opportunities: [{ id: 'MS-771-FIRST', title: '기존 대관 제안', subject: '보존할 메일 제목', body: '보존할 메일 본문\n\n추가 문단' }]
  };
  await f.api('sales-crm/import', 'POST', { customers: [legacy] });
  const before = await f.api(`${customers}/${legacy.id}`);
  assert.equal(before.customer.emailPermission, true);
  assert.deepEqual(before.contacts, []);
  const entry = {
    customerId: legacy.id, channel: 'email', value: 'secondary@example.test', department: '현장 운영팀',
    contactName: '가상 책임자', contactRole: '운영 담당', sourceUrl: 'https://example.test/contact-evidence', verifiedOn: '2025-12-12'
  };
  const { contact } = await f.api(contacts, 'POST', entry, 201);
  for (const key of Object.keys(entry)) assert.equal(contact[key], entry[key], key);
  await f.api(contacts, 'POST', { ...entry, value: ' SECONDARY@EXAMPLE.TEST ' }, 409);

  const phone = { customerId: legacy.id, channel: 'phone', value: '02-3456-7890' };
  await f.api(contacts, 'POST', phone, 201);
  await f.api(contacts, 'POST', { ...phone, value: '+82 (2) 3456-7890' }, 409);
  await f.api(contacts, 'POST', { customerId: legacy.id, channel: 'sns', value: 'https://example.test/social' }, 201);
  const { customer: another } = await f.api(customers, 'POST', { name: '다른 테스트 조직' }, 201);
  await f.api(contacts, 'POST', { ...entry, customerId: another.id }, 201);

  const { contact: changed } = await f.api(`${contacts}/${contact.id}`, 'PATCH', {
    customerId: legacy.id, department: '예약 지원팀', expectedUpdatedAt: contact.updatedAt
  });
  assert.equal(changed.department, '예약 지원팀');
  assert.equal(changed.value, entry.value);
  assert.equal(changed.sourceUrl, entry.sourceUrl);
  await f.api(`${contacts}/${contact.id}`, 'PATCH', { contactRole: '오래된 화면', expectedUpdatedAt: contact.updatedAt }, 409);
  await f.api(`${contacts}/${contact.id}`, 'PATCH', { customerId: another.id, expectedUpdatedAt: changed.updatedAt }, 400);

  const after = await f.api(`${customers}/${legacy.id}`);
  assert.equal(after.contacts.length, 3);
  assert.equal(after.contacts.find(item => item.id === contact.id).department, '예약 지원팀');
  for (const key of ['email', 'phone', 'contactName', 'contactRole', 'contactUrl', 'contactSourceUrl', 'emailPermission']) {
    assert.equal(after.customer[key], before.customer[key], key);
  }
  assert.deepEqual(after.opportunities, before.opportunities);
  const otherDetail = await f.api(`${customers}/${another.id}`);
  assert.equal(otherDetail.contacts.length, 1);
  assert.equal(otherDetail.contacts[0].department, entry.department);
});
