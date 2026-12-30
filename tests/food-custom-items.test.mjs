import test from 'node:test';
import assert from 'node:assert/strict';
import {cateringQuote,cateringAdmin,preserveCateringPrice} from '../functions/api/_catering.js';
import F from '../assets/js/food-services.js';
import O from '../assets/js/inquiry-overview.js';

const items = [{name:' 얼음 추가 ', qty:2, unit_price:15000}, {name:'테이블보 대여', qty:1, unit_price:0}];

test('직접 추가 품목은 이름·수량·단가가 맞는 줄만 남기고 10개까지 받는다', () => {
  assert.deepEqual(F.customItems(items), [{name:'얼음 추가', qty:2, unit_price:15000}, {name:'테이블보 대여', qty:1, unit_price:0}]);
  assert.deepEqual(F.customItems([{name:'', qty:1, unit_price:1000}, {name:'a', qty:0, unit_price:1000}, {name:'b', qty:1, unit_price:-1}, {name:'c', qty:1.5, unit_price:1}, null, 'x']), []);
  assert.equal(F.customItems(Array.from({length:12}, (_, i) => ({name:'품목'+i, qty:1, unit_price:1000}))).length, 10);
  assert.equal(F.customItems([{name:'가'.repeat(60), qty:1, unit_price:1}])[0].name.length, 40);
  assert.deepEqual(F.customItems('bad'), []);
});

test('출장뷔페 견적에 직접 추가 품목이 줄·합계·요약으로 들어간다', () => {
  const q = cateringQuote({course:'classic', people:60, custom_items:items});
  const base = cateringQuote({course:'classic', people:60});
  const custom = q.lines.filter(line => line.key.startsWith('custom.'));
  assert.deepEqual(custom, [
    {key:'custom.1', label:'얼음 추가', qty:'2개', unitPrice:15000, amount:30000},
    {key:'custom.2', label:'테이블보 대여', qty:'1개', unitPrice:0, amount:0}
  ]);
  assert.equal(q.supply, base.supply + 30000);
  assert.equal(q.total, q.supply + q.vat);
  assert.deepEqual(q.custom_items, F.customItems(items));
  assert.match(q.summary, /얼음 추가 2개 · 테이블보 대여 1개/);
  assert.equal(base.custom_items, undefined);
});

test('직접 추가 품목만 있어도 출장뷔페 금액이 계산되고 출장·세팅비가 붙는다', () => {
  const q = cateringQuote({custom_items:[{name:'와인잔 대여', qty:50, unit_price:1000}]});
  assert.deepEqual(q.lines.map(line => [line.key, line.amount]), [['custom.1', 50000], ['delivery', q.fee]]);
  assert.equal(q.supply, 50000 + q.fee);
});

test('관리자 저장값과 저장 단가 보존은 직접 추가 품목이 같을 때만 유지된다', () => {
  const saved = cateringAdmin({course:'classic', people:60, custom_items:items, meal_time:'18:00'});
  assert.ok(saved, '저장 구성이 만들어져야 합니다');
  assert.equal(saved.custom_items.length, 2);
  const oldPrice = {...saved, supply:saved.supply + 1000, total:saved.supply + 1000 + saved.vat, lines:undefined};
  const same = preserveCateringPrice({...saved}, oldPrice);
  assert.equal(same.supply, oldPrice.supply);
  const changed = preserveCateringPrice(cateringAdmin({course:'classic', people:60, custom_items:[{name:'얼음 추가', qty:3, unit_price:15000}], meal_time:'18:00'}), oldPrice);
  assert.notEqual(changed.supply, oldPrice.supply);
});

test('식음료 구성 식별값은 직접 추가 품목이 바뀌면 달라지고, 없으면 예전 값과 같다', () => {
  const plain = {course:'classic', people:60, total:100000};
  assert.equal(F.key('catering', plain), F.key('catering', {...plain, custom_items:[]}));
  assert.notEqual(F.key('catering', plain), F.key('catering', {...plain, custom_items:items}));
  assert.notEqual(F.key('cocktail', {cups:100}), F.key('cocktail', {cups:100, custom_items:items}));
});

test('견적 안내 문구에 직접 추가 품목이 단가와 함께 나온다', () => {
  const q = cateringQuote({course:'classic', people:60, custom_items:items});
  const text = O.buffetQuoteText({...q, amount:q.total, status:'pending'});
  assert.match(text, /얼음 추가 · 1개당 15,000원 × 2개 = 30,000원/);
  assert.doesNotMatch(text, /개별 품목 금액은 확인 후 안내/);
  const rows = F.rows({...q, kind:'catering', amount:q.total, status:'pending'});
  assert.ok(rows.some(([label, value]) => label === '직접 추가 품목' && /얼음 추가 2개 × 15,000원 = 30,000원/.test(value)));
});

test('출장 칵테일은 관리자 저장일 때만 직접 추가 품목을 받아 공급가·부가세·합계에 더한다', async () => {
  const {cocktailFrom} = await import('../functions/api/_cocktail.js');
  const {cocktailAdmin} = await import('../functions/api/_food_services.js');
  const base = cocktailFrom({cups:100});
  assert.equal(cocktailFrom({cups:100, custom_items:items}).custom_items, undefined, '고객 신청서 값은 버립니다');
  const admin = cocktailFrom({cups:100, custom_items:items}, undefined, undefined, {custom:true});
  assert.equal(admin.subtotal, base.subtotal + 30000);
  assert.equal(admin.vat, Math.round(admin.subtotal * 0.1));
  assert.equal(admin.total, admin.subtotal + admin.vat);
  assert.match(admin.summary, /직접 추가 얼음 추가 2개 · 테이블보 대여 1개 30,000원/);
  const saved = cocktailAdmin({cups:100, custom_items:items, meal_time:'18:00'});
  assert.equal(saved.custom_items.length, 2);
  assert.equal(F.amount('cocktail', saved), admin.total);
  const text = O.quoteFoodText('cocktail', O.quoteFoodBreakdown('cocktail', saved, saved.total)).join('\n');
  assert.match(text, /얼음 추가 · 1개당 15,000원 × 2개/);
  assert.doesNotMatch(text, /개별 품목 금액은 확인 후 안내/);
});

test('고객 출장뷔페 신청서에 직접 추가 품목을 넣어 보내도 버린다', async () => {
  const {cateringFrom} = await import('../functions/api/_catering.js');
  const q = cateringFrom({on:true, course:'classic', people:60, meal_time:'18:00', custom_items:items});
  assert.ok(q);
  assert.equal(q.custom_items, undefined);
  assert.ok(!q.lines.some(line => line.key.startsWith('custom.')));
});

test('케이터링(테이블·박스)은 관리자 저장 때 직접 추가 품목을 공급가·부가세·합계에 더한다', async () => {
  const {receptionAdmin, receptionExtra} = await import('../functions/api/_reception.js');
  const C = (await import('../assets/js/reception-calc.js')).default;
  const input = {course:'classic', format:'table', people:50, status:'pending', meal_time:'18:00'};
  const base = receptionAdmin(input);
  assert.ok(base && base.total > 0, '기준 견적이 계산돼야 합니다');
  const withItems = receptionAdmin({...input, custom_items:items});
  assert.equal(withItems.supply, base.supply + 30000);
  assert.equal(withItems.vat, Math.round(withItems.supply / 10));
  assert.equal(withItems.total, withItems.supply + withItems.vat);
  assert.deepEqual(withItems.custom_items, F.customItems(items));
  assert.match(withItems.summary, /직접 추가 얼음 추가 2개/);
  const doc = C.forDocument(withItems);
  assert.equal(doc.food, withItems.food, '직접 추가 품목이 있어도 메뉴·출장비 금액을 문서에 보여 줍니다');
  assert.deepEqual(doc.custom_items, withItems.custom_items);
  const text = O.quoteFoodText('reception', O.quoteFoodBreakdown('reception', withItems, withItems.total)).join('\n');
  assert.match(text, /얼음 추가 · 1개당 15,000원 × 2개 = 30,000원/);
  // 저장된 금액 그대로 쓰는 조건에 직접 추가 품목도 들어간다
  const changed = receptionExtra([{kind:'reception', amount:withItems.total, reception:{...input, custom_items:[]}}], undefined, {reception:withItems});
  assert.ok(changed.error, '품목을 지웠는데 예전 합계로 저장되면 안 됩니다');
  const same = receptionExtra([{kind:'reception', amount:withItems.total, reception:{...withItems}}], undefined, {reception:withItems});
  assert.equal(same.amount, withItems.total);
});
