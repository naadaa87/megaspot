import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

const importPath = 'sales-crm/import';
const customersPath = 'sales-crm/customers';
const contactsPath = 'sales-crm/contacts';

test('sheet IDs keep units distinct and repeated imports preserve contact edits and past events', async t => {
  const { api, db } = fixture();
  t.after(() => db.close());
  const first = 'P-123456789ABC';
  const second = 'P-BA9876543210';
  const firstContact = {
    id: `${first}-C-001`, channel: 'phone', value: '02-4567-1234', department: '운영 문의',
    contactName: '가상 담당자', contactRole: '팀장',
    sourceUrl: 'https://example.test/staff', verifiedOn: '2025-10-02'
  };
  const sheet = { customers: [
    {
      id: first, type: 'direct', name: '창업 지원팀', parentOrganization: '가상 교육기관', organizationUnit: '창업센터',
      contacts: [firstContact, { id: `${first}-C-002`, channel: 'email', value: 'venture@example.test' }],
      events: [{ id: `${first}-E-001`, title: '창업 세미나', occurredOn: '2025-10', sourceUrl: 'https://example.test/event' }]
    },
    {
      id: second, type: 'direct', name: '교육 지원팀', parentOrganization: '가상 교육기관', organizationUnit: '교육센터',
      contacts: [{ id: `${second}-C-001`, channel: 'phone', value: '+82 (2) 4567-1234' }]
    }
  ] };
  const imported = await api(importPath, 'POST', sheet);
  assert.equal(imported.submitted, 2);
  assert.deepEqual(imported.inserted, { customers: 2, opportunities: 0, activities: 0, contacts: 3, events: 1 });
  const existingDetail = await api(`${customersPath}/${first}`);
  assert.equal(existingDetail.customer.organizationUnit, '창업센터');
  assert.equal(existingDetail.customer.emailPermission, false);
  const phone = existingDetail.contacts.find(contact => contact.id === firstContact.id);
  assert.ok(phone);
  for (const key of Object.keys(firstContact)) assert.equal(phone[key], firstContact[key], key);
  assert.equal((await api(`${customersPath}/${second}`)).contacts.length, 1);
  const options = new URLSearchParams({ q: '가상 교육기관' });
  const byParent = await api(`sales-crm?${options}`);
  assert.deepEqual(byParent.items.map(customer => customer.id).sort(), [first, second].sort());

  await api(`${contactsPath}/${phone.id}`, 'PATCH', { contactRole: '검증 담당', expectedUpdatedAt: phone.updatedAt });
  const repeated = await api(importPath, 'POST', sheet);
  assert.deepEqual(repeated.inserted, { customers: 0, opportunities: 0, activities: 0, contacts: 0, events: 0 });
  const repeatedDetail = await api(`${customersPath}/${first}`);
  assert.equal(repeatedDetail.contacts.length, 2);
  assert.equal(repeatedDetail.contacts.find(contact => contact.id === phone.id).contactRole, '검증 담당');
  assert.deepEqual(repeatedDetail.events, existingDetail.events);

  const alternateSpelling = await api(importPath, 'POST', { customers: [{
    ...sheet.customers[0], events: [], contacts: [{ ...firstContact, id: `${first}-C-003`, value: '+82 (2) 4567-1234' }]
  }] });
  assert.equal(alternateSpelling.inserted.contacts, 0);
  assert.equal((await api(`${customersPath}/${first}`)).contacts.length, 2);
});

test('an agency import adds only new contact routes and keeps its representative contact and draft', async t => {
  const { api, db } = fixture();
  t.after(() => db.close());
  const id = 'MS-901';
  const agency = { id, type: 'agency', name: '기존 행사대행사', email: 'main@example.test', emailPermission: true,
    phone: '02-4567-1234', contactUrl: 'https://example.test/contact', websiteUrl: 'https://example.test',
    opportunities: [{ id: `${id}-FIRST`, title: '제안', subject: '기존 제목', body: '기존 초안\n추가 문단' }] };
  const oldImport = await api(importPath, 'POST', { customers: [agency] });
  assert.deepEqual(oldImport.inserted, { customers: 1, opportunities: 1, activities: 0 });
  const before = await api(`${customersPath}/${id}`);
  const enriched = await api(importPath, 'POST', { customers: [{
    ...agency, name: '바뀐 이름', email: 'changed@example.test', emailPermission: false,
    opportunities: [{ ...agency.opportunities[0], subject: '바뀐 제목' }],
    contacts: [
      { id: `${id}-C-001`, channel: 'email', value: ' MAIN@EXAMPLE.TEST ' },
      { id: `${id}-C-002`, channel: 'phone', value: '+82 (2) 4567-1234' },
      { id: `${id}-C-003`, channel: 'form', value: 'https://EXAMPLE.test/contact' },
      { id: `${id}-C-004`, channel: 'web', value: 'https://example.test/' },
      { id: `${id}-C-005`, channel: 'email', value: 'team@example.test', sourceUrl: 'https://example.test/who' }
    ]
  }] });
  assert.deepEqual(enriched.inserted, { customers: 0, opportunities: 0, activities: 0, contacts: 1 });
  const after = await api(`${customersPath}/${id}`);
  assert.deepEqual(after.customer, before.customer);
  assert.deepEqual(after.opportunities, before.opportunities);
  assert.deepEqual(after.contacts.map(contact => contact.value), ['team@example.test']);
  assert.equal((await api(importPath, 'POST', { customers: [{ ...agency, contacts: [] }] })).inserted.contacts, 0);
});

test('ownership, source validation and the batch limit are checked before saving any customer', async t => {
  const { api, db } = fixture();
  t.after(() => db.close());
  const first = { id: 'P-123456789ABC', type: 'direct', name: '첫 번째 검증 고객' };
  const second = { id: 'P-BA9876543210', type: 'direct', name: '두 번째 검증 고객' };
  const contact = { id: `${second.id}-C-001`, channel: 'email', value: 'office@example.test' };

  for (const invalid of [
    { ...second, id: 'P-ba9876543210' },
    { ...second, contacts: null },
    { ...second, contacts: [{ ...contact, id: `${first.id}-C-001` }] },
    { ...second, contacts: [{ ...contact, customerId: first.id }] },
    { ...second, contacts: [{ ...contact, sourceUrl: 'file:///invalid' }] },
    { ...second, contacts: [contact, contact] },
    { ...second, contacts: Array.from({ length: 59 }, (_, index) => ({ ...contact, id: `${second.id}-C-${index}`, value: `route-${index}@example.test` })) }
  ]) {
    await api(importPath, 'POST', { customers: [first, invalid] }, 400);
    assert.equal((await api('sales-crm')).total, 0);
  }
});
