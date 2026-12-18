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

test('입주박람회 예시: 2호 2/11(목)–14(일) 종일 대관 최대 동시 250명 = 13,850,000원', () => {
  const { E, MD } = load();
  const r = MD.quote(E, { days: range(MD, E, '2027-02-11', '2027-02-14', 10, 19), people: 250 });
  assert.equal(r.ok, true);
  // 하루 대관료 = 그날 올데이 패키지 금액 (월–목 80만 · 금 100만 · 토 160만 · 일 135만)
  assert.deepEqual(Array.from(r.days.map(d => d.fee), x => Array.isArray(x) ? Array.from(x) : x), [800000, 1000000, 1600000, 1350000]);
  assert.deepEqual(Array.from(r.days.map(d => d.pkg.pct)), [42, 44, 39, 41]);
  assert.equal(r.operating, 4750000);
  assert.equal(r.baseFee, 300000);
  assert.deepEqual(Array.from(r.nights.map(n => [n.high, n.amount]), x => Array.isArray(x) ? Array.from(x) : x), [[false, 200000], [true, 300000], [true, 300000]]);
  assert.equal(r.peopleFee, 8000000);
  assert.equal(r.total, 13850000);
  assert.equal(r.deposit, 300000);
  assert.match(MD.text(E, r, '테스트'), /합계 13,850,000원/);
  const text = MD.text(E, r);
  assert.match(text, /인원: 201–300명 구간 \(최대 동시 250명\)/);
  assert.match(text, /2월 11일\(목\) 종일 대관 월–목 2,800,000원 \(올데이 패키지 800,000원 \+ 인원 구간 2,000,000원\)/);
  assert.match(text, /야간 보관 2월 12일\(금\) 밤 \(1박 정액\) 300,000원/);
  assert.doesNotMatch(text, /10:00–19:00|단독 점유/);
});

test('운영 시간과 관계없이 하루 대관료는 올데이 패키지 금액이고 기본료는 따로 한 번', () => {
  const { E, MD } = load();
  for (const [start, end] of [[10, 17], [9, 20], [10, 24], [8, 22]]) {
    const r = MD.quote(E, { days: range(MD, E, '2027-02-11', '2027-02-14', start, end), people: 250 });
    assert.equal(r.operating, 4750000, start + '–' + end); assert.equal(r.baseFee, 300000, start + '–' + end); assert.equal(r.total, 13850000, start + '–' + end);
  }
});

test('최대 동시 인원 구간별 하루 금액 (100명까지 50만 · 200명 150만 · 300명 200만 · 400명 250만 · 500명 300만)', () => {
  const { E, MD } = load();
  const days = range(MD, E, '2027-02-11', '2027-02-14', 10, 19), fixed = 4750000 + 300000 + 800000;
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
  assert.equal(r.total, 4750000 + 300000 + 800000 + 8000000 + 200000 + 220000 - 100000);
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

test('성수기 날짜는 성수기 올데이 패키지 금액으로 계산', () => {
  const { E1, MD } = load();
  const r = MD.quote(E1, { days: range(MD, E1, '2027-01-14', '2027-01-17', 10, 19), people: 50 });
  assert.deepEqual(Array.from(r.days.map(d => d.fee), x => Array.isArray(x) ? Array.from(x) : x), [880000, 1200000, 2850000, 2150000]);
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

test('날짜별 최대 동시 인원: 설치일(첫날)만 50명이면 그날은 100명까지 구간, 나머지는 기본 인원 구간', () => {
  const { E, MD } = load();
  const days = range(MD, E, '2027-02-11', '2027-02-14', 10, 19); days[0].people = 50;
  const r = MD.quote(E, { days, people: 250 });
  assert.equal(r.ok, true);
  assert.deepEqual(Array.from(r.days.map(d => d.peopleAmount)), [500000, 2000000, 2000000, 2000000]);
  assert.equal(r.peopleFee, 6500000); assert.equal(r.total, 13850000 - 1500000);
  assert.equal(r.people, 250); assert.equal(r.peopleMixed, true); assert.equal(r.peopleTier.label, '201–300명');
  assert.equal(MD.peopleText(E, r), '100명까지 구간 50만 원 × 1일 + 201–300명 구간 200만 원 × 3일');
  const text = MD.text(E, r);
  assert.match(text, /인원: 날짜별 구간 \(최대 동시 50–250명\)/);
  assert.match(text, /2월 11일\(목\) 종일 대관 월–목 1,300,000원 \(올데이 패키지 800,000원 \+ 인원 구간 500,000원 · 최대 동시 50명\)/);
  assert.match(text, /2월 12일\(금\) 종일 대관 금 3,000,000원 \(올데이 패키지 1,000,000원 \+ 인원 구간 2,000,000원 · 최대 동시 250명\)/);
  // 기본 인원보다 많은 날이 있으면 그날이 대표 인원
  const peak = range(MD, E, '2027-02-11', '2027-02-14', 10, 19); peak[2].people = 450;
  const p = MD.quote(E, { days: peak, people: 250 });
  assert.equal(p.people, 450); assert.equal(p.peopleFee, 2000000 * 3 + 3000000);
  // 모든 날이 같으면 예전과 같은 표기
  const same = range(MD, E, '2027-02-11', '2027-02-14', 10, 19).map(d => ({ ...d, people: 250 }));
  const s = MD.quote(E, { days: same });
  assert.equal(s.ok, true); assert.equal(s.peopleMixed, false); assert.equal(s.total, 13850000);
  assert.match(MD.text(E, s), /인원: 201–300명 구간 \(최대 동시 250명\)/);
  // 잘못된 날짜별 인원은 그 날짜를 알려 줌
  const bad = range(MD, E, '2027-02-11', '2027-02-14', 10, 19); bad[1].people = 0;
  assert.match(MD.quote(E, { days: bad, people: 250 }).error, /2월 12일\(금\) 인원/);
});
