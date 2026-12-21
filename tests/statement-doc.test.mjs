import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../assets/js/statement-doc.js');

test('금액을 한글로 읽습니다', () => {
  assert.equal(D.hangul(2880000), '이백팔십팔만');
  assert.equal(D.hangul(2930000), '이백구십삼만');
  assert.equal(D.hangul(110000), '십일만');
  assert.equal(D.hangul(1500), '천오백');
  assert.equal(D.hangul(0), '영');
});

test('구분별 소계, 공급가액, 부가세를 나눕니다', () => {
  const t = D.totals([
    { group: '공간 이용료', name: '1호점 대관', qty: 8, unit: '시간', price: 210000 },
    { group: '식비', name: '저녁 식사', qty: 30, unit: '명', price: 40000 },
    { group: '공간 이용료', name: '음향', amount: '100,000' },
    { group: '식비', name: '' },
  ]);
  assert.equal(t.total, 2980000);
  assert.deepEqual(t.groups.map(g => [g.name, g.sum]), [['공간 이용료', 1780000], ['식비', 1200000]]);
  assert.equal(t.supply + t.vat, t.total);
  assert.equal(t.supply, Math.round(2980000 / 1.1));
});

test('본문에 공급자·도장·결제 표시가 들어가고 글자는 이스케이프됩니다', () => {
  const html = D.html({ supplier: { company: '주식회사 블랭크', bizno: '161-86-03494' }, seal: 'data:image/png;base64,AAAA',
    buyer: { name: '<b>한양대</b>' }, use_date: '2026-12-23', issued: '2026-12-21', paid: true,
    items: [{ group: '공간 이용료', name: '대관', amount: 1680000 }] });
  assert.match(html, /주식회사 블랭크/);
  assert.match(html, /class="sd-seal" src="data:image\/png;base64,AAAA"/);
  assert.match(html, /&lt;b&gt;한양대&lt;\/b&gt;/);
  assert.match(html, /금 백육십팔만 원정/);
  assert.match(html, /결제 완료/);
  assert.match(html, /2026년 12월 23일\(수\)/);
  assert.doesNotMatch(html, /소계/);
});
