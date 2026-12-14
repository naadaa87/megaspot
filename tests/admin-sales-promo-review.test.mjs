import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './helpers/admin-fixture.mjs';

test('the source review is admin-only and filters both linked and unresolved rows', async () => {
  const { db, api, handle } = fixture();
  db.prepare("INSERT INTO sales_customers(id,type,name,created_at,updated_at) VALUES ('P-0123456789AB','direct','검증 고객','','')").run();
  const insert = db.prepare(`INSERT INTO sales_promo_reviews
    (source_row,source_id,name,outcome,reason,customer_id,evidence_json,created_at) VALUES (?,?,?,?,?,?,?,?)`);
  insert.run(6,'PROMO-1','검증 단체','linked','계정 일치','P-0123456789AB','[]','');
  insert.run(7,'PROMO-2','검증 보류','review','동일 기관 확인',null,'[{"channel":"sns","value":"https://example.test/profile"}]','');
  const denied = await handle(new Request('https://local.test/api/admin/sales-crm/promo-review'));
  assert.equal(denied.status, 401);
  const linked = await api('sales-crm/promo-review?q=PROMO-1&outcome=linked');
  assert.equal(linked.rows[0].customer_name,'검증 고객');
  assert.equal(linked.total,1);
  const review = await api('sales-crm/promo-review?outcome=review');
  assert.equal(review.rows[0].customer_id,null);
  assert.equal(review.rows[0].evidence[0].channel,'sns');
  assert.equal((await api('sales-crm/promo-review?outcome=invalid','GET',undefined,400)).ok,false);
});
