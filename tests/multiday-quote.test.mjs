import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load() {
  const ctx = vm.createContext({ window: {} });
  for (const file of ['data/holidays-kr.js', 'data/pricing-gundae.js', 'data/pricing-gundae2.js', 'pricing-engine-v3.2.js', 'multiday-quote.js'])
    vm.runInContext(readFileSync(new URL('../assets/js/' + file, import.meta.url), 'utf8'), ctx);
  return { E: ctx.window.MEGASPOT_PRICE.forSpace('megaspot-gundae-2'), E1: ctx.window.MEGASPOT_PRICE, MD: ctx.window.MEGASPOT_MULTIDAY };
}
const range = (MD, E, from, to, start, end) => MD.dateRange(E, from, to).map(date => ({ date, start, end }));

test('입주박람회 예시: 2호 2/11(목)–14(일) 10–19시 최대 동시 250명 = 12,960,000원', () => {
  const { E, MD } = load();
  const r = MD.quote(E, { days: range(MD, E, '2027-02-11', '2027-02-14', 10, 19), people: 250 });
  assert.equal(r.ok, true);
  assert.deepEqual(Array.from(r.days.map(d => d.fee), x => Array.isArray(x) ? Array.from(x) : x), [580000, 720000, 1310000, 1250000]);
  assert.equal(r.operating, 3860000);
  assert.equal(r.baseFee, 300000);
  assert.deepEqual(Array.from(r.nights.map(n => [n.high, n.amount]), x => Array.isArray(x) ? Array.from(x) : x), [[false, 200000], [true, 300000], [true, 300000]]);
  assert.equal(r.peopleFee, 8000000);
  assert.equal(r.total, 12960000);
  assert.equal(r.deposit, 300000);
  assert.match(MD.text(E, r, '테스트'), /합계 12,960,000원/);
  const text = MD.text(E, r);
  assert.match(text, /인원: 201–300명 구간 \(최대 동시 250명\)/);
  assert.match(text, /2월 11일\(목\) 대관 월–목 · 10:00–19:00 2,580,000원/);
  assert.doesNotMatch(text, /단독 점유/);
});

test('운영 시간이 패키지와 같으면 패키지 금액을 쓰고 기본료를 따로 더하지 않음', () => {
  const { E, MD } = load();
  const day = MD.quote(E, { days: range(MD, E, '2027-02-11', '2027-02-14', 10, 17), people: 250 });
  assert.equal(day.operating, 3200000); assert.equal(day.baseFee, 0); assert.equal(day.total, 12000000);
  const all = MD.quote(E, { days: range(MD, E, '2027-02-11', '2027-02-14', 10, 24), people: 250 });
  assert.equal(all.operating, 4750000); assert.equal(all.baseFee, 0); assert.equal(all.total, 13550000);
});

test('최대 동시 인원 구간별 하루 금액 (100명까지 50만 · 200명 150만 · 300명 200만 · 400명 250만 · 500명 300만)', () => {
  const { E, MD } = load();
  const days = range(MD, E, '2027-02-11', '2027-02-14', 10, 19), fixed = 3860000 + 300000 + 800000;
  for (const [people, perDay] of [[1, 500000], [100, 500000], [101, 1500000], [200, 1500000], [201, 2000000], [300, 2000000], [301, 2500000], [400, 2500000], [401, 3000000], [500, 3000000]]) {
    const r = MD.quote(E, { days, people });
    assert.equal(r.peopleFee, perDay * 4, people + '명');
    assert.equal(r.total, fixed + perDay * 4, people + '명');
    assert.equal(r.warnings.length, 0, people + '명');
  }
  const over = MD.quote(E, { days, people: 600 });
  assert.equal(over.peopleFee, 3000000 * 4); assert.ok(over.warnings.length >= 1);
  assert.equal(MD.peopleTier(100).label, '100명까지'); assert.equal(MD.peopleTier(250).label, '201–300명');
});

test('청소·추가 항목·할인 반영', () => {
  const { E, MD } = load();
  const r = MD.quote(E, { days: range(MD, E, '2027-02-11', '2027-02-14', 10, 19), people: 250, cleaning: true,
    extras: [{ label: '설치일', amount: 220000 }], discount: { amount: 100000, reason: '테스트' } });
  assert.equal(r.total, 3860000 + 300000 + 800000 + 8000000 + 200000 + 220000 - 100000);
});

test('밤새 이어서 운영하면 그 밤은 보관료가 없고, 다음 날 시작보다 늦게 끝나면 오류', () => {
  const { E, MD } = load();
  const days = [{ date: '2027-02-15', start: 10, end: 34 }, { date: '2027-02-16', start: 10, end: 19 }];
  const r = MD.quote(E, { days, people: 50 });
  assert.equal(r.ok, true); assert.equal(r.nights.length, 0); assert.equal(r.peopleFee, 1000000);
  const bad = MD.quote(E, { days: [{ date: '2027-02-15', start: 10, end: 36 }, { date: '2027-02-16', start: 10, end: 19 }], people: 50 });
  assert.equal(bad.ok, false);
});

test('공휴일 전날 밤은 금·토 밤 보관료, 날짜가 끊기면 오류', () => {
  const { E, MD } = load();
  // 2027-02-05(금)–02-10(수): 2/6–9 설 연휴, 2/9(화) 대체공휴일 → 2/8(월) 밤도 쉬는 날 전날
  const r = MD.quote(E, { days: range(MD, E, '2027-02-05', '2027-02-10', 10, 19), people: 50 });
  assert.equal(r.ok, true);
  assert.deepEqual(Array.from(r.nights.map(n => n.high), x => Array.isArray(x) ? Array.from(x) : x), [true, true, true, true, false]);
  const gap = MD.quote(E, { days: [{ date: '2027-02-11', start: 10, end: 19 }, { date: '2027-02-13', start: 10, end: 19 }], people: 50 });
  assert.equal(gap.ok, false); assert.match(gap.error, /이어져야/);
  assert.equal(MD.quote(E, { days: [{ date: '2027-02-11', start: 10, end: 19 }], people: 50 }).ok, false);
});

test('성수기 날짜는 성수기 요금표로 계산', () => {
  const { E1, MD } = load();
  const r = MD.quote(E1, { days: range(MD, E1, '2027-01-14', '2027-01-17', 10, 19), people: 50 });
  assert.deepEqual(Array.from(r.days.map(d => d.fee), x => Array.isArray(x) ? Array.from(x) : x), [635000, 850000, 1965000, 1625000]);
  assert.equal(r.baseFee, 300000);
});

test('관리자 화면에 연속 대관 견적 화면과 스크립트가 탐색 스크립트보다 먼저 붙음', () => {
  const html = readFileSync(new URL('../admin/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="view-multiday"/);
  const md = html.indexOf('/assets/js/pages/admin-multiday.js'), nav = html.indexOf('/assets/js/pages/admin-navigation.js'), calc = html.indexOf('/assets/js/multiday-quote.js');
  assert.ok(calc > 0 && md > calc && nav > md);
  const navJs = readFileSync(new URL('../assets/js/pages/admin-navigation.js', import.meta.url), 'utf8');
  assert.match(navJs, /multiday:'quote'/);
  for (const page of ['../index.html', '../booking/index.html'])
    assert.doesNotMatch(readFileSync(new URL(page, import.meta.url), 'utf8'), /multiday/);
});
