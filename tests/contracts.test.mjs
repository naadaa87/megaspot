// 공간대관 계약서 점검 (2026-11-24)
//  · 예약·문의에서 대관자·이용일·시간·금액을 불러오고, 예약 1건에 진행 중인 계약서는 1장
//  · 링크 열쇠가 맞아야 열리고, '링크 다시 만들기' 뒤에는 예전 링크가 막힌다
//  · 대관자 서명: 동의·서명 그림·필수 정보 확인, 서명 기록(시각·IP·확인값), 서명 뒤 잠김, 취소된 예약은 서명 불가
//  · 계약서 링크로 모임 초대장 만들기(확정 예약만), 관리자 카카오톡 발송은 등록된 번호로만
//   node --test tests/contracts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequest as api } from '../functions/api/contracts/[[path]].js';
import { onRequest as adminApi } from '../functions/api/admin/[[path]].js';
import { kstToday } from '../functions/api/_lib.js';
import { CONTRACT_TEMPLATE, cleanContract, contractEmail, linkKey, purgeContracts } from '../functions/api/_contracts.js';
import { templateVars, renderTemplate } from '../functions/api/_custom_alimtalk.js';
import CD from '../assets/js/kit/contract-doc.js';

const ORIGIN = 'https://megaspot.test';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const day = n => kstToday(n);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const ALIGO = { ALIGO_API_KEY: 'k', ALIGO_USERID: 'u', ALIGO_SENDER_KEY: 'sender-profile', ALIGO_SENDER: '0212345678', ALIGO_LIVE_ENABLED: 'true' };
function fixture(t, extra = {}) {
  const db = new DatabaseSync(':memory:'); db.exec(read('schema.sql')); t.after(() => db.close());
  const env = { ADMIN_KEY: 'test-only', CONFIRM_SECRET: 'confirm-secret-for-tests-0123456789', ...extra,
    DB: { prepare(sql) { const st = db.prepare(sql); let a = []; return { bind(...v) { a = v; return this; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; }, async run() { const r = st.run(...a); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; } }; } } };
  db.prepare('INSERT INTO inquiries (ref, space_id, status, name, phone, email, event_date, headcount, data, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run('MS-2611-AAAA', 'megaspot-gundae-2', '예약 확정', '홍길동', '010-1234-5678', 'hong@example.com', day(20), 120, JSON.stringify({ org: '조직문화팀', theme: '연말 송년회', options: { manager: { count: 2 }, xbanner: true }, reception: { course: 'x' } }), '2026-11-01 10:00:00');
  db.prepare('INSERT INTO inquiries (ref, space_id, status, name, phone, email, event_date, headcount, data, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run('MS-2611-BBBB', 'megaspot-gundae', '문의 접수', '김영희', '010-3333-4444', 'kim@example.com', day(40), 80, JSON.stringify({ start_h: 13, end_h: 18, total: 900000 }), new Date().toISOString().slice(0, 19).replace('T', ' '));
  const booking = (code, o = {}) => db.prepare('INSERT INTO bookings (booking_code, space_id, inquiry_ref, customer_name, phone, phone_last4, date, slot, headcount, status, start_h, end_h, amount, confirm_doc, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, o.space || 'megaspot-gundae-2', o.ref ?? null, o.name || '홍길동', o.phone || '010-1234-5678', '5678', o.date || day(20), 'custom', 120, o.status || 'confirmed', o.start ?? 18, o.end ?? 22, o.amount ?? 2400000, o.doc ? JSON.stringify(o.doc) : null, '2026-11-01 10:00:00');
  let ip = 0;
  const call = async (path, { method = 'GET', body, admin = false, cookie } = {}) => {
    const headers = { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '10.2.0.' + (++ip % 200), 'user-agent': 'test-agent' };
    if (admin) headers['x-admin-key'] = 'test-only'; if (cookie) headers.cookie = cookie;
    const res = await api({ env, params: { path: path.split('?')[0].split('/') }, request: new Request(ORIGIN + '/api/contracts/' + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }) });
    return { status: res.status, json: await res.json() };
  };
  const link = l => { const p = new URLSearchParams(l.split('#')[1]); return { id: p.get('id'), k: p.get('k') }; };
  return { db, env, call, booking, link };
}
const sign = (f, o, extra = {}) => f.call('sign', { method: 'POST', body: { ...o, renter: { address: '서울시 성동구 1', bizno: '123-45-67890' }, signer: '홍길동', agree: true, signature: PNG, ...extra } });

test('불러오기: 예약·문의·예약확정서에서 대관자·이용일·시간·금액·옵션을 채운다', async t => {
  const f = fixture(t);
  f.booking('BK-A', { ref: 'MS-2611-AAAA', start: 18, end: 22, doc: { event: '조직문화팀 송년회', amount: 2600000, paid: 500000 } });
  f.booking('BK-N', { space: 'megaspot-gundae', date: day(10), start: 25, end: 29 });
  assert.equal((await f.call('admin/prefill?booking_code=BK-A')).status, 401);
  let r = await f.call('admin/prefill?booking_code=BK-A', { admin: true });
  const d = r.json.data;
  assert.deepEqual(d.renter, { name: '조직문화팀', rep: '홍길동', bizno: '', address: '', phone: '010-1234-5678', email: 'hong@example.com' });
  assert.deepEqual([d.space, d.date, d.start, d.end, d.event, d.headcount, d.booking_code], ['megaspot-gundae-2', day(20), '18:00', '22:00', '조직문화팀 송년회', 120, 'BK-A']);
  assert.deepEqual([d.fee.space, d.fee.deposit, d.fee.security, d.fee.balance_days], [2600000, 500000, 150000, 15]);
  assert.deepEqual(d.fee.options.sort(), ['banner', 'catering', 'manager']);
  assert.equal(d.fee.bank.holder, '주식회사 블랭크'); assert.equal(r.json.inquiry_ref, 'MS-2611-AAAA');
  r = await f.call('admin/prefill?booking_code=BK-N', { admin: true });   // 자정 넘긴 예약은 실제 날짜로
  assert.deepEqual([r.json.data.date, r.json.data.start, r.json.data.end], [day(11), '01:00', '05:00']);
  r = await f.call('admin/prefill?inquiry_ref=MS-2611-BBBB', { admin: true });
  assert.deepEqual([r.json.data.renter.name, r.json.data.start, r.json.data.end, r.json.data.fee.space, r.json.data.booking_code], ['김영희', '13:00', '18:00', 900000, '']);
  const s = await f.call('admin/sources', { admin: true });
  assert.deepEqual(s.json.bookings.map(x => x.booking_code), ['BK-N', 'BK-A']); assert.ok(s.json.inquiries.some(x => x.ref === 'MS-2611-BBBB'));
  assert.equal((await f.call('admin/sources?q=3333', { admin: true })).json.inquiries[0].ref, 'MS-2611-BBBB');
});

test('저장한 대관·식음료 산출 내역을 계약서에 불러오고 고객에게 최신 계약을 표시한다', async t => {
  const f = fixture(t), ref = 'MS-2611-AAAA', date = day(20), space = 'megaspot-gundae-2';
  const catering = { course_name: '베이직', people: 45, meal_time: '19:00', total: 2200000, supply: 2000000, vat: 200000, fee: 200000,
    lines: [{ key: 'course', unitPrice: 40000, amount: 1800000 }, { key: 'delivery', amount: 200000 }], note: '발주 내부 메모' };
  const reception = { courseName: '라이트', formatName: '테이블 세팅 케이터링', people: 45, total: 1512500, food: 1125000,
    feeName: '출장세팅비', fee: 250000, unitPrice: 25000, supply: 1375000, vat: 137500, vat_excluded: true };
  const cocktail = { cups: 100, price: 500000, unit: 5000, bartender_fee: 200000, subtotal: 700000, vat: 70000, total: 770000, vat_excluded: true };
  const extras = [
    { label: '출장뷔페 · 베이직 45명', amount: catering.total, kind: 'catering', catering },
    { label: '케이터링 · 라이트 45명', amount: reception.total, kind: 'reception', reception },
    { label: '출장 칵테일 · 100잔', amount: cocktail.total, kind: 'cocktail', cocktail },
    { label: '추가 장비', amount: 80000 },
    { label: '현장 조율 할인', amount: -20000 }
  ];
  const lines = [
    { label: '공간료 · 저녁', desc: '18:00–20:00 · 2시간 × 350,000원', amount: 700000 },
    { label: '공간료 · 심야', desc: '20:00–22:00 · 2시간 × 250,000원', amount: 500000 },
    { label: '인원', desc: '120명 (기준 100명 포함 · 추가 20명 × 10,000원)', amount: 200000 },
    { label: '청소 지원', desc: '1회 · 200,000원 / 1회', amount: 200000 }
  ];
  const total = 6042500, quoteNo = 'Q-CONTRACT';
  const input = { space, date, extras };
  f.db.prepare('INSERT INTO quotes (quote_no,inquiry_ref,event_date,total,data,created_at) VALUES (?,?,?,?,?,?)')
    .run(quoteNo, ref, date, total, JSON.stringify({ space, date, input, total, lines, extras, discount: 100000 }), '2026-11-02 03:00:00');
  f.db.prepare('UPDATE inquiries SET data=? WHERE ref=?').run(JSON.stringify({ quote_no: quoteNo, total, quote_input: input, catering, reception, cocktail,
    included_catering_amount: catering.total, included_reception_amount: reception.total, included_cocktail_amount: cocktail.total }), ref);
  f.booking('BK-ITEMS', { ref, amount: total, doc: { amount: 2100000, paid: 100000 } });
  const ledger = f.db.prepare('INSERT INTO booking_payment_entries (booking_code,request_id,kind,amount,created_at) VALUES (?,?,?,?,?)');
  ledger.run('BK-ITEMS', 'test-receipt', 'receipt', 800000, '2026-11-03 03:00:00');
  ledger.run('BK-ITEMS', 'test-refund', 'refund', 100000, '2026-11-04 03:00:00');
  const { data } = (await f.call('admin/prefill?booking_code=BK-ITEMS', { admin: true })).json;
  assert.equal(data.fee.space, 1200000);
  assert.deepEqual(data.fee.space_items, lines.slice(0, 2).map(({ label, amount, desc }) => ({ label, amount, detail: desc })));
  assert.equal(data.fee.discount, 120000);
  for (const [name, amount] of [['출장뷔페', catering.total], ['케이터링', reception.total], ['칵테일', cocktail.total], ['추가 장비', 80000], ['청소 지원', 200000]]) {
    assert.deepEqual(data.fee.option_items.filter(item => item.label.includes(name)).map(item => item.amount), [amount]);
  }
  assert.equal(CD.totals(data.fee).total, total);
  assert.equal(data.fee.deposit, 700000);
  assert.equal(CD.totals(data.fee).balance, total - 700000);
  const detail = name => data.fee.option_items.find(item => item.label.includes(name)).detail;
  assert.match(detail('출장뷔페'), /1인당 40,000원 × 45명 = 1,800,000원/);
  assert.match(detail('출장뷔페'), /출장·세팅비 200,000원\n공급가액 2,000,000원\n부가세 200,000원/);
  assert.match(detail('케이터링'), /1인당 25,000원 × 45명/);
  assert.match(detail('케이터링'), /출장세팅비 250,000원\n공급가액 1,375,000원\n부가세 137,500원/);
  assert.match(detail('칵테일'), /1잔당 5,000원 × 100잔/);
  assert.match(detail('칵테일'), /바텐더 출장·제조비 200,000원\n공급가액 700,000원\n부가세 70,000원/);
  assert.equal(detail('청소 지원'), '1회 · 200,000원 / 1회');
  assert.doesNotMatch(JSON.stringify(data), /발주 내부 메모/);
  assert.equal(cleanContract({ ...data, fee: { ...data.fee, space: 1300000 } }).fee.space_items, undefined);

  const change = 50000;
  const manual = '출장 포함 협의 금액\n요청 메뉴 <한식> 구성';
  const rows = data.fee.option_items.map(item => item.label.includes('출장뷔페') ? { label: '출장뷔페 · 행사 맞춤 메뉴', amount: item.amount + change, detail: manual } : item);
  const saved = await f.call('admin/save', { method: 'POST', admin: true, body: { data: { ...data, fee: { ...data.fee, option_items: rows } }, inquiry_ref: ref } });
  assert.equal(saved.status, 200);
  const { id, k } = f.link(saved.json.link);
  const viewPath = `view?id=${id}&k=${k}`;
  const { contract: viewed, revision } = (await f.call(viewPath)).json;
  assert.equal(viewed.totals.total, total + change);
  assert.deepEqual(viewed.data.fee.option_items, rows);
  const html = CD.html(viewed.data);
  assert.match(html, /세부 견적/);
  assert.match(html, /18:00–20:00 · 2시간 × 350,000원/);
  assert.match(html, /초과 20명 × 10,000원/);
  assert.match(html, /출장뷔페 · 행사 맞춤 메뉴/);
  assert.match(html, /출장 포함 협의 금액<br>요청 메뉴 &lt;한식&gt; 구성/);
  assert.match(html, /부가세 137,500원/);
  assert.doesNotMatch(html, /첨부: 견적서 1부|1인당 40,000원/);
  assert.equal(f.db.prepare('SELECT amount FROM bookings WHERE booking_code=?').get('BK-ITEMS').amount, total);
  assert.equal((await f.call('admin/prefill?booking_code=BK-ITEMS', { admin: true })).json.existing, id);
  assert.equal((await f.call('admin/detail?id=' + id, { admin: true })).json.contract.totals.total, total + change);

  const edited = { ...viewed.data, fee: { ...viewed.data.fee, option_items: rows.map(item => ({ ...item, detail: item.detail === manual ? '출장 포함 최종 협의 금액' : item.detail })) } };
  assert.equal((await f.call('admin/save', { method: 'POST', admin: true, body: { id, data: edited } })).status, 200);
  assert.equal((await sign(f, { id, k, revision })).json.code, 'CHANGED');
  const current = (await f.call(viewPath)).json;
  assert.notEqual(current.revision, revision);
  const signed = await sign(f, { id, k, revision: current.revision });
  assert.equal(signed.json.contract.status, 'signed');
  assert.match(CD.html(signed.json.contract.data), /출장 포함 최종 협의 금액/);
});

test('예약에서 취소한 식음료와 상담 중 금액을 계약 항목에 다시 넣지 않는다', async t => {
  const f = fixture(t), ref = 'MS-2611-AAAA', date = day(20), space = 'megaspot-gundae-2';
  const reception = { courseName: '클래식', people: 30, total: 1210000 };
  const catering = { course_name: '베이직', people: 30, total: 1650000, status: 'cancelled' };
  const cocktail = { cups: 100, price: 700000 };
  const live = [{ label: '케이터링 · 클래식 30명', amount: reception.total, kind: 'reception', reception }];
  const extras = [...live, { label: '출장뷔페 · 베이직 30명', amount: catering.total, kind: 'catering', catering: { ...catering, status: 'confirmed' } }];
  const total = 2210000, quoteNo = 'Q-OLD-FOOD';
  f.db.prepare('INSERT INTO quotes (quote_no,inquiry_ref,event_date,total,data,created_at) VALUES (?,?,?,?,?,?)')
    .run(quoteNo, ref, date, total + catering.total, JSON.stringify({ space, date, lines: [{ label: '공간료', amount: 1000000 }], extras,
      input: { space, date, extras }, total: total + catering.total }), '2026-11-02 03:00:00');
  f.db.prepare('UPDATE inquiries SET data=? WHERE ref=?').run(JSON.stringify({ quote_no: quoteNo, total, quote_input: { space, date, extras: live }, catering, reception, cocktail,
    included_catering_amount: 0, included_reception_amount: reception.total, included_cocktail_amount: 0 }), ref);
  f.booking('BK-CHANGED', { ref, amount: total });
  const { data } = (await f.call('admin/prefill?booking_code=BK-CHANGED', { admin: true })).json;
  assert.equal(data.fee.space, 1000000);
  assert.deepEqual(data.fee.option_items.map(item => item.amount), [1210000]);
  assert.match(data.fee.option_items[0].label, /케이터링/);
  assert.equal(CD.totals(data.fee).total, total);
});

test('문의 없는 예약은 금액에 포함해 저장한 출장뷔페만 별도 줄로 가져온다', async t => {
  const f = fixture(t), date = day(20), space = 'megaspot-gundae-2';
  f.booking('BK-DIRECT', { amount: 3000000, doc: { amount: 1350000 } });
  const order = f.db.prepare(`INSERT INTO catering_orders
    (ref,booking_code,space_id,event_date,customer,people,status,total,data,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`);
  order.run('CO-DIRECT', 'BK-DIRECT', space, date, '테스트', 30, 'confirmed', 1650000,
    JSON.stringify({ course_name: '베이직', include_in_booking: true, included_amount: 1650000 }), '2026-11-03 03:00:00');
  const prefill = async () => (await f.call('admin/prefill?booking_code=BK-DIRECT', { admin: true })).json.data;
  const data = await prefill();
  assert.equal(data.fee.space, 1350000);
  assert.deepEqual(data.fee.option_items.map(item => item.amount), [1650000]);
  assert.match(data.fee.option_items[0].label, /출장뷔페/);
  assert.equal(CD.totals(data.fee).total, 3000000);

  f.db.prepare('UPDATE catering_orders SET status=?,data=? WHERE ref=?').run('pending', JSON.stringify({ include_in_booking: false, included_amount: 0 }), 'CO-DIRECT');
  f.db.prepare('UPDATE bookings SET amount=? WHERE booking_code=?').run(1350000, 'BK-DIRECT');
  const pending = await prefill();
  assert.equal(pending.fee.options_amount, 0);
  assert.equal(CD.totals(pending.fee).total, 1350000);
});

test('만들기·고치기: 필수 확인, 예약 1건에 진행 중 계약서 1장, 서명 뒤 잠김', async t => {
  const f = fixture(t);
  f.booking('BK-A', { ref: 'MS-2611-AAAA' });
  const data = (await f.call('admin/prefill?booking_code=BK-A', { admin: true })).json.data;
  assert.equal((await f.call('admin/save', { method: 'POST', admin: true, body: { data: { ...data, space: '' } } })).status, 400);
  assert.equal((await f.call('admin/save', { method: 'POST', admin: true, body: { data: { ...data, booking_code: 'BK-NONE' } } })).json.code, 'NO_BOOKING');
  const c = await f.call('admin/save', { method: 'POST', admin: true, body: { data: { ...data, fee: { ...data.fee, extra_people: 5, discount: 100000 } }, inquiry_ref: 'MS-2611-AAAA' } });
  assert.equal(c.status, 200); assert.match(c.json.id, /^RC-\d{4}-[A-Z2-9]{4}$/); assert.match(c.json.link, /^\/contract\/#id=RC-[^&]+&k=[\w-]{22}$/);
  assert.equal((await f.call('admin/save', { method: 'POST', admin: true, body: { data } })).json.code, 'DUPLICATE');
  const det = await f.call('admin/detail?id=' + c.json.id, { admin: true });
  assert.equal(det.json.contract.totals.total, 2400000 + 50000 - 100000);
  assert.equal(det.json.contract.data.operator.company, '주식회사 지유공간개발');
  assert.deepEqual(det.json.recipients.map(x => x.phone), ['01012345678']);
  const up = await f.call('admin/save', { method: 'POST', admin: true, body: { id: c.json.id, data: { ...data, special: '현수막은 오전에 설치' } } });
  assert.equal(up.status, 200);
  const o = f.link(c.json.link);
  assert.equal((await sign(f, o)).status, 200);
  assert.equal((await f.call('admin/save', { method: 'POST', admin: true, body: { id: c.json.id, data } })).json.code, 'LOCKED');
  assert.equal((await f.call('admin/relink', { method: 'POST', admin: true, body: { id: c.json.id } })).json.code, 'LOCKED');
  // 취소하면 같은 예약으로 새로 만들 수 있다
  assert.equal((await f.call('admin/void', { method: 'POST', admin: true, body: { id: c.json.id } })).status, 200);
  assert.equal((await f.call('admin/save', { method: 'POST', admin: true, body: { data } })).status, 200);
  const list = await f.call('admin/list', { admin: true });
  assert.deepEqual(list.json.counts, { ready: 1, signed: 0, void: 1 });
});

test('대관자 화면: 링크 열쇠·열람 기록·서명 확인·서명 기록·다시 만든 링크', async t => {
  const f = fixture(t);
  f.booking('BK-A', { ref: 'MS-2611-AAAA' });
  const data = (await f.call('admin/prefill?booking_code=BK-A', { admin: true })).json.data;
  const c = (await f.call('admin/save', { method: 'POST', admin: true, body: { data } })).json, o = f.link(c.link);
  assert.equal((await f.call('view?id=' + o.id + '&k=' + 'x'.repeat(22))).status, 403);
  let v = await f.call('view?id=' + o.id + '&k=' + o.k);
  assert.equal(v.status, 200); assert.equal(v.json.contract.status, 'ready'); assert.equal(v.json.contract.signature, '');
  assert.equal(v.json.invite.available, true); assert.equal(v.json.invite.invite, null);
  assert.ok(f.db.prepare('SELECT viewed_at FROM rental_contracts').get().viewed_at);
  // 서명 확인
  assert.equal((await sign(f, o, { agree: false })).status, 400);
  assert.equal((await sign(f, o, { signature: 'data:image/png;base64,AAAA' })).status, 400);
  assert.equal((await sign(f, o, { signer: '홍', renter: { rep: '홍' } })).status, 400);
  assert.equal((await sign(f, o, { renter: { phone: '12' } })).status, 400);
  // 링크를 다시 만들면 예전 링크는 막힌다
  const re = await f.call('admin/relink', { method: 'POST', admin: true, body: { id: o.id } });
  assert.equal((await sign(f, o)).status, 403);
  const o2 = f.link(re.json.link);
  const s = await sign(f, o2);
  assert.equal(s.status, 200); assert.equal(s.json.contract.status, 'signed'); assert.equal(s.json.contract.signed.signer, '홍길동');
  assert.equal(s.json.contract.data.renter.address, '서울시 성동구 1'); assert.equal(s.json.contract.data.renter.name, '조직문화팀');
  assert.match(s.json.contract.signed.hash, /^[0-9a-f]{64}$/); assert.equal(s.json.contract.signature, PNG);
  const row = f.db.prepare('SELECT signed_ip, signed_ua, terms_version FROM rental_contracts').get();
  assert.match(row.signed_ip, /^10\.2\.0\./); assert.equal(row.signed_ua, 'test-agent'); assert.equal(row.terms_version, CD.TERMS_VERSION);
  assert.equal((await sign(f, o2)).json.code, 'SIGNED');
  v = await f.call('view?id=' + o2.id + '&k=' + o2.k);
  assert.equal(v.json.contract.status, 'signed'); assert.ok(v.json.contract.signed.at);
});

test('입력하고 확인만 눌러도 계약 완료 — 서명 그림 없이 대표자 이름으로 전자 서명', async t => {
  const f = fixture(t);
  f.booking('BK-A', { ref: 'MS-2611-AAAA' });
  const data = (await f.call('admin/prefill?booking_code=BK-A', { admin: true })).json.data;
  const o = f.link((await f.call('admin/save', { method: 'POST', admin: true, body: { data } })).json.link);
  const r = await f.call('sign', { method: 'POST', body: { ...o, renter: { rep: '김담당' }, agree: true } });
  assert.equal(r.status, 200); assert.equal(r.json.contract.status, 'signed'); assert.equal(r.json.contract.status_label, '계약 완료');
  assert.equal(r.json.contract.signed.signer, '김담당'); assert.equal(r.json.contract.signature, '');
  assert.equal(f.db.prepare('SELECT signature FROM rental_contracts').get().signature, null);
  const html = CD.html(r.json.contract.data, { signed_at: r.json.contract.signed.at, signer: '김담당' });
  assert.ok(html.includes('cdoc-esign') && html.includes('김담당<small>전자서명</small>'));
});

test('취소된 예약은 서명할 수 없고, 취소한 계약서는 취소로 보인다', async t => {
  const f = fixture(t);
  f.booking('BK-A');
  const data = (await f.call('admin/prefill?booking_code=BK-A', { admin: true })).json.data;
  const c = (await f.call('admin/save', { method: 'POST', admin: true, body: { data } })).json, o = f.link(c.link);
  f.db.prepare("UPDATE bookings SET status = 'cancelled'").run();
  assert.equal((await sign(f, o)).json.code, 'CANCELLED');
  await f.call('admin/void', { method: 'POST', admin: true, body: { id: o.id } });
  const v = await f.call('view?id=' + o.id + '&k=' + o.k);
  assert.equal(v.json.contract.status, 'void'); assert.equal(v.json.invite, null);
  assert.equal((await sign(f, o)).json.code, 'VOID');
});

test('계약서 링크로 모임 초대장 만들기 — 확정 예약만, 예약 1건에 1장', async t => {
  const f = fixture(t);
  f.booking('BK-A'); f.booking('BK-R', { status: 'payment_review', date: day(25) });
  const make = async code => { const data = (await f.call('admin/prefill?booking_code=' + code, { admin: true })).json.data; return f.link((await f.call('admin/save', { method: 'POST', admin: true, body: { data } })).json.link); };
  const a = await make('BK-A'), r = await make('BK-R');
  assert.equal((await f.call('invite', { method: 'POST', body: { ...r, data: { title: '모임' } } })).json.code, 'NOT_CONFIRMED');
  assert.equal((await f.call('view?id=' + r.id + '&k=' + r.k)).json.invite.available, false);
  assert.equal((await f.call('invite', { method: 'POST', body: { ...a, data: { title: 'a' } } })).status, 400);
  const iv = await f.call('invite', { method: 'POST', body: { ...a, data: { title: '송년의 밤', host: '조직문화팀' } } });
  assert.equal(iv.status, 200); assert.equal(iv.json.invite.invite.title, '송년의 밤'); assert.match(iv.json.invite.public_url, /^\/invite\/\?c=/); assert.match(iv.json.invite.manage_url, /^\/invite\/manage\//);
  await f.call('invite', { method: 'POST', body: { ...a, data: { title: '다른 이름' } } });
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM invites').get().n, 1);
  assert.equal((await f.call('view?id=' + a.id + '&k=' + a.k)).json.invite.invite.title, '송년의 밤');
  // 문의만 있는 계약서는 초대장 안내만
  const q = (await f.call('admin/prefill?inquiry_ref=MS-2611-BBBB', { admin: true })).json.data;
  const qc = f.link((await f.call('admin/save', { method: 'POST', admin: true, body: { data: q, inquiry_ref: 'MS-2611-BBBB' } })).json.link);
  assert.equal((await f.call('view?id=' + qc.id + '&k=' + qc.k)).json.invite.available, false);
});

test('카카오톡: 승인·시험 전에는 막고, 예약·문의·계약서 번호로만 보낸다', async t => {
  const f = fixture(t, ALIGO), real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url); if (!u.startsWith('https://kakaoapi.aligo.in/akv10/')) return real(url, opts);
    const path = u.slice(32).replace(/\/$/, ''), data = Object.fromEntries(new URLSearchParams(opts.body)); calls.push({ path, data });
    if (path === 'template/list') return Response.json({ code: 0, list: [{ templtCode: data.tpl_code, templtContent: CONTRACT_TEMPLATE.content, senderKey: 'sender-profile', inspStatus: 'APR', status: 'R', buttons: CONTRACT_TEMPLATE.buttons }] });
    return Response.json({ code: 0, info: { mid: String(700 + calls.length), scnt: 1, fcnt: 0 } });
  };
  t.after(() => { globalThis.fetch = real; });
  f.booking('BK-A', { ref: 'MS-2611-AAAA' });
  const data = (await f.call('admin/prefill?booking_code=BK-A', { admin: true })).json.data;
  const c = (await f.call('admin/save', { method: 'POST', admin: true, body: { data: { ...data, renter: { ...data.renter, phone: '010-5555-6666' } }, inquiry_ref: 'MS-2611-AAAA' } })).json;
  assert.equal((await f.call('admin/send', { method: 'POST', admin: true, body: { id: c.id, channel: 'kakao', receivers: ['01012345678'] } })).json.code, 'KAKAO_OFF');
  for (const b of [{ action: 'save', code: 'UN_9100' }, { action: 'check' }, { action: 'test', receiver: '01022223333' }, { action: 'confirm' }]) assert.equal((await f.call('admin/kakao', { method: 'POST', admin: true, body: b })).status, 200, JSON.stringify(b));
  assert.equal((await f.call('admin/kakao', { admin: true })).json.admin_ready, true);
  assert.equal((await f.call('admin/send', { method: 'POST', admin: true, body: { id: c.id, channel: 'kakao', receivers: ['01099998888'] } })).json.code, 'NOT_CONTACT');
  const r = await f.call('admin/send', { method: 'POST', admin: true, body: { id: c.id, channel: 'kakao', receivers: ['01012345678', '01055556666'] } });
  assert.deepEqual(r.json.results.map(x => x.status), ['accepted', 'accepted']);
  const sent = calls.filter(x => x.path === 'alimtalk/send').slice(-1)[0].data;
  assert.equal(sent.tpl_code, 'UN_9100'); assert.match(sent.message_1, /계약 번호: RC-/); assert.doesNotMatch(sent.message_1, /#\{/);
  assert.match(JSON.parse(sent.button_1).button[0].linkMo, /^https:\/\/megaspot\.kr\/contract\/#id=RC-[^&]+&k=[\w-]{22}$/);
  assert.equal((await f.call('admin/send', { method: 'POST', admin: true, body: { id: c.id, channel: 'kakao', receivers: ['01012345678'] } })).json.results[0].status, 'skipped');
  assert.equal((await f.call('admin/send', { method: 'POST', admin: true, body: { id: c.id, channel: 'email', to: 'hong@example.com' } })).json.code, 'EMAIL_OFF');
  assert.ok(f.db.prepare('SELECT sent_at FROM rental_contracts').get().sent_at);
  // 고객 쪽 카카오톡 설정과 서로 섞이지 않는다
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM invite_messages").get().n, 0);
});

test('설정·도장 · 보관 기간 · 본문 모듈', async t => {
  const f = fixture(t);
  let s = await f.call('admin/settings', { admin: true });
  assert.equal(s.json.operator.bizno, '757-86-04159'); assert.equal(s.json.bank.number, '298-910064-39104'); assert.equal(s.json.seal, '');
  s = await f.call('admin/settings', { method: 'POST', admin: true, body: { operator: { name: '주식회사 블랭크 (메가스팟)', address: '서울 새 주소' }, bank: { bank: '국민은행', number: '1-2-3', holder: '주식회사 블랭크' }, balance_days: 10, methods: ['card', 'x'] } });
  assert.deepEqual([s.json.operator.address, s.json.bank.bank, s.json.balance_days, s.json.methods.join()], ['서울 새 주소', '국민은행', 10, 'card']);
  // 예전 기본값(블랭크)으로 저장된 운영자 칸은 지유공간개발로 읽고, 직접 고친 칸(주소)은 그대로 (2026-12-01)
  assert.deepEqual([s.json.operator.name, s.json.operator.company, s.json.operator.bizno], ['주식회사 지유공간개발 (메가스팟)', '주식회사 지유공간개발', '757-86-04159']);
  f.db.prepare("UPDATE settings SET value = ? WHERE key = (SELECT key FROM settings WHERE value LIKE '%operator%' LIMIT 1)").run(JSON.stringify({ operator: { ...CD.OLD_OPERATOR, phone: '010-0000-0000' } }));
  s = await f.call('admin/settings', { admin: true });
  assert.deepEqual([s.json.operator.company, s.json.operator.bizno, s.json.operator.address, s.json.operator.phone], ['주식회사 지유공간개발', '757-86-04159', CD.OPERATOR.address, '010-0000-0000']);
  // 이미 만든 계약서는 만들 때 저장한 운영자로 머리 문장까지 그대로
  assert.match(CD.html({ operator: CD.OLD_OPERATOR }), /주식회사 블랭크\(이하 &#39;운영자&#39;\)/);
  assert.match(CD.html({}), /주식회사 지유공간개발\(이하 &#39;운영자&#39;\)/);
  assert.equal((await f.call('admin/seal', { method: 'POST', admin: true, body: { image: 'data:image/jpeg;base64,AAAA' } })).status, 400);
  assert.equal((await f.call('admin/seal', { method: 'POST', admin: true, body: { image: PNG } })).json.seal, PNG);
  // 보관 기간
  f.db.prepare("INSERT INTO rental_contracts (id, status, data, event_date, created_at) VALUES ('RC-2001-AAAA','ready','{}',?,'x'),('RC-2001-BBBB','signed','{}',?,'x'),('RC-2001-CCCC','signed','{}',?,'x')").run(day(-400), day(-400), day(-1900));
  await purgeContracts(f.env);   // 기본: 보관
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM rental_contracts').get().n, 3);
  await purgeContracts({ ...f.env, CUSTOMER_DATA_PURGE: 'on' });
  assert.deepEqual(f.db.prepare('SELECT id FROM rental_contracts ORDER BY id').all().map(r => r.id), ['RC-2001-BBBB']);
  // 본문 모듈
  assert.deepEqual(CD.totals({ space: 1000000, extra_people: 3, options_amount: 200000, discount: 50000, deposit: 1180000 }), { extra_amount: 30000, total: 1180000, balance: 0, paid_full: true });
  assert.equal(CD.hours('22:00', '02:00'), 4);
  const html = CD.html({ id: 'RC-1', renter: { name: '<b>x</b>' }, space: 'megaspot-gundae', fee: { security: 200000 } }, {});
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;') && html.includes('보증금 200,000원을 결제한다.') && html.includes('제9조 (기타)') && html.includes('특약 사항은 위 조항보다 우선한다.'));
  assert.equal(cleanContract({ fee: { space: '1,200,000', methods: ['card', 'bad'], options: ['etc', 'x'] } }).fee.space, 1200000);
  assert.deepEqual(templateVars(CONTRACT_TEMPLATE).sort(), ['계약번호', '고객명', '공간명', '이용일', '확인키'].sort());
  assert.doesNotMatch(renderTemplate(CONTRACT_TEMPLATE, { 고객명: 'a', 공간명: 'b', 이용일: 'c', 계약번호: 'd', 확인키: 'e' }).message, /#\{/);
});

test('화면 연결: 계약서 페이지·관리자 메뉴·개인정보처리방침·검색 제외', () => {
  const page = read('contract/index.html');
  for (const s of ['contract-doc.js?v=', 'sign-pad.js?v=', 'contract-view.js?v=', 'invite-pdf.js?v=', 'contract-doc.css?v=', 'noindex']) assert.ok(page.includes(s), s);
  const admin = read('admin/index.html');
  for (const s of ['/assets/js/pages/admin-contracts.js?v=', '/assets/js/kit/contract-doc.js?v=', '/assets/css/admin-contracts.css?v=', '/assets/css/contract-doc.css?v=']) assert.ok(admin.includes(s), s);
  assert.match(read('assets/js/pages/admin-navigation.js'), /\['contracts','계약서'\]/);
  assert.match(read('privacy/index.html'), /id="contract"/); assert.match(read('terms/index.html'), /제8조의4 \(공간대관 계약서와 전자 서명\)/);
  assert.match(read('robots.txt'), /Disallow: \/contract\//); assert.match(read('_headers'), /\/contract\/\*\n {2}X-Robots-Tag: noindex/);
});

// 잔금 결제일·시점·메모 (2026-12-01) — 이용일 뒤 결제도 적을 수 있고, 비워 두면 예전 문구·데이터 모양 그대로
test('잔금 결제일을 따로 적고 이용 후 결제도 계약서에 나온다', () => {
  const base = { renter: { name: '홍길동' }, space: 'megaspot-gundae', date: '2026-12-20', start: '18:00', end: '22:00', fee: { space: 1000000, deposit: 300000, balance_days: 15 } };
  const old = cleanContract(base);
  assert.ok(!('balance_date' in old.fee) && !('balance_when' in old.fee) && !('balance_note' in old.fee));
  assert.match(CD.html(old), /700,000원 \(이용일 15일 전까지/);
  const c = cleanContract({ ...base, fee: { ...base.fee, balance_date: '2026-12-26', balance_when: 'nope', balance_note: '행사 후 세금계산서 발행 뒤 입금' } });
  assert.deepEqual([c.fee.balance_date, c.fee.balance_when, c.fee.balance_note], ['2026-12-26', undefined, '행사 후 세금계산서 발행 뒤 입금']);
  const h = CD.html(c);
  assert.match(h, /700,000원 \(결제일 2026\. 12\. 26\., 이용 후 결제\)/);
  assert.match(h, /행사 후 세금계산서 발행 뒤 입금/);
  assert.equal(CD.balanceText({ ...c.fee, balance_when: 'day' }, c.date), '700,000원 (결제일 2026. 12. 26., 이용 당일 결제)');
  assert.equal(CD.balanceText({ space: 100, deposit: 100, balance_date: '2026-12-26' }, c.date), '해당 없음 (전액 결제)');
});

// 계약자(운영자) 고르기 (2026-12-01) — 지유공간개발·블랭크 중 계약서마다 선택, 고르지 않으면 설정값, 고칠 때 바꿀 수 있음
test('계약자를 지유공간개발 또는 블랭크로 고른다', async t => {
  const f = fixture(t); f.booking('BK-OPKEY');
  const data = { renter: { name: '홍길동' }, space: 'megaspot-gundae', date: day(20), start: '18:00', end: '22:00', booking_code: 'BK-OPKEY', fee: { space: 1000000 } };
  const a = await f.call('admin/save', { method: 'POST', admin: true, body: { data, operator_key: 'blank' } });
  assert.equal(a.status, 200);
  let det = (await f.call('admin/detail?id=' + a.json.id, { admin: true })).json.contract.data;
  assert.deepEqual([det.operator.company, det.operator.bizno, det.operator.phone], ['주식회사 블랭크', '161-86-03494', '010-2384-9580']);
  assert.match(CD.html(det), /주식회사 블랭크\(이하 &#39;운영자&#39;\)/);
  await f.call('admin/save', { method: 'POST', admin: true, body: { id: a.json.id, data, operator_key: 'jiyu' } });
  det = (await f.call('admin/detail?id=' + a.json.id, { admin: true })).json.contract.data;
  assert.deepEqual([det.operator.company, det.operator.bizno], ['주식회사 지유공간개발', '757-86-04159']);
  await f.call('admin/save', { method: 'POST', admin: true, body: { id: a.json.id, data: { ...data, special: 'x' } } });
  assert.equal((await f.call('admin/detail?id=' + a.json.id, { admin: true })).json.contract.data.operator.company, '주식회사 지유공간개발');
  assert.equal(CD.operatorKey({ bizno: '161-86-03494' }), 'blank'); assert.equal(CD.operatorKey({ bizno: 'x' }), '');
});

// 법인 도장 (2026-12-01) — 계약자 회사별 도장, 블랭크만 예전 공통 도장으로 대신, 서명 순간의 도장을 남김
test('회사별 법인 도장과 서명 순간의 도장', async t => {
  const f = fixture(t);
  const PNG2 = PNG.replace('AAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'AAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggx==');
  let s = await f.call('admin/settings', { admin: true });
  assert.deepEqual(s.json.companies.map(c => c.key), ['jiyu', 'blank']);
  assert.deepEqual([s.json.seals.jiyu, s.json.seals.blank], ['', '']);
  assert.equal((await f.call('admin/seal', { method: 'POST', admin: true, body: { image: PNG, company: 'nope' } })).status, 400);
  // 예전 공통 도장만 있을 때: 블랭크 계약서에는 공통 도장, 지유공간개발 계약서에는 (인)
  await f.call('admin/seal', { method: 'POST', admin: true, body: { image: PNG } });
  f.booking('BK-SEAL1'); f.booking('BK-SEAL2');
  const base = { renter: { name: '홍길동', rep: '홍길동', phone: '010-1234-5678' }, space: 'megaspot-gundae', date: day(20), start: '18:00', end: '22:00', fee: { space: 1000000 } };
  const cj = await f.call('admin/save', { method: 'POST', admin: true, body: { data: { ...base, booking_code: 'BK-SEAL1' }, operator_key: 'jiyu' } });
  const cb = await f.call('admin/save', { method: 'POST', admin: true, body: { data: { ...base, booking_code: 'BK-SEAL2' }, operator_key: 'blank' } });
  const oj = f.link(cj.json.link), ob = f.link(cb.json.link);
  assert.equal((await f.call('view?id=' + oj.id + '&k=' + oj.k)).json.seal, '');
  assert.equal((await f.call('view?id=' + ob.id + '&k=' + ob.k)).json.seal, PNG);
  // 회사 도장을 넣으면 그 회사 계약서에 찍힘 (관리자 미리보기도 같음)
  const r = await f.call('admin/seal', { method: 'POST', admin: true, body: { image: PNG2, company: 'jiyu' } });
  assert.equal(r.json.seals.jiyu, PNG2); assert.equal(r.json.seal, PNG);
  assert.equal((await f.call('view?id=' + oj.id + '&k=' + oj.k)).json.seal, PNG2);
  assert.equal((await f.call('admin/detail?id=' + oj.id, { admin: true })).json.seal, PNG2);
  // 서명하면 그때 도장이 남고, 나중에 도장을 바꾸거나 지워도 그대로
  assert.equal((await sign(f, oj)).status, 200);
  assert.equal(f.db.prepare('SELECT operator_seal FROM rental_contracts WHERE id = ?').get(oj.id).operator_seal, PNG2);
  await f.call('admin/seal', { method: 'POST', admin: true, body: { image: '', company: 'jiyu' } });
  assert.equal((await f.call('admin/settings', { admin: true })).json.seals.jiyu, '');
  assert.equal((await f.call('view?id=' + oj.id + '&k=' + oj.k)).json.seal, PNG2);
  // 계약서 그림: 도장은 '(인)' 위에 겹쳐 찍힘
  const h = CD.html({ operator: CD.OPERATOR }, { seal: PNG2 });
  assert.match(h, /cdoc-stamp cdoc-sealed"><span class="cdoc-in">\(인\)<\/span><img class="cdoc-seal"/);
});

const serviceSave = (f, body) => f.call('admin/service-save', { method: 'POST', admin: true, body });
const serviceDetail = (f, id) => f.call('admin/detail?id=' + id, { admin: true });
function serviceData(prefill, details = {}) {
  return { ...prefill, event: prefill.event || '고객 행사', after: prefill.after || '행사 7일 전까지 수수료 없음', change: prefill.change || '일정 변경은 서면 합의',
    renter: { name: '검증용 고객사', rep: '운영 테스트', phone: '010-2222-3333', email: 'customer@example.com', ...details.renter },
    billing: 'separate', payment: '행사 5일 전까지 계좌이체', ...details };
}
function saveFoodQuote(f, { ref = 'Q-2612-TEST', inquiry = null, foodOnly = true, kinds = ['catering', 'reception', 'cocktail'] } = {}) {
  const buffet = { course_name: '베이직', people: 30, meal_time: '19:00', supply: 1620000, vat: 162000, total: 1782000, fee: 100000, beer: 1, bbq: 'rotary', bbq_name: '돼지고기',
    lines: [{ key: 'course', unitPrice: 40000, amount: 1200000 }, { key: 'bbq', amount: 200000 }, { key: 'beer', unitPrice: 120000, amount: 120000 }, { key: 'delivery', amount: 100000 }] };
  const reception = { courseName: '핑거푸드', people: 30, food: 900000, fee: 100000, supply: 1000000, vat: 100000, total: 1100000, vat_excluded: true };
  const cocktail = { cups: 100, price: 550000, bartender_fee: 100000, subtotal: 650000, vat: 65000, total: 715000, vat_excluded: true };
  const extras = Object.entries({ catering: buffet, reception, cocktail }).filter(([kind]) => kinds.includes(kind)).map(([kind, value]) => ({ kind, [kind]: value, amount: value.total }));
  const date = day(20), total = extras.reduce((sum, row) => sum + row.amount, 0);
  const input = { foodOnly, location: '테스트 행사장', date, people: 30, foodStartTime: '17:00', foodEndTime: '01:00', start: 17, end: 21, space: 'megaspot-gundae-2',
    cancellationTerms: { fee: 10000, cancellation: '계약 조건에 따른 환불', change: '최종 인원은 5일 전까지' } };
  f.db.prepare('INSERT INTO quotes(quote_no,inquiry_ref,customer,event_date,total,data,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(ref, inquiry, '검증용 고객사', date, total + (foodOnly ? 0 : 900000), JSON.stringify({ input, extras }), '2026-12-01');
  return { ref, date, total };
}

test('식음료 계약은 저장 견적의 세 종류와 세금을 불러오고 초안 발급·전자서명·변경 계약을 구분한다', async t => {
  const f = fixture(t), quote = saveFoodQuote(f);
  assert.equal((await f.call('admin/service-sources?type=food')).status, 401);
  const list = await f.call('admin/service-sources?type=food&q=TEST', { admin: true });
  assert.match(list.json.items[0].detail, /출장뷔페.*케이터링.*칵테일/);
  const src = (await f.call('admin/service-prefill?type=food&ref=' + quote.ref, { admin: true })).json;
  assert.equal(src.lockedPrice, true);
  assert.deepEqual(CD.serviceTotals(src.data), { supply: 3270000, vat: 327000, total: quote.total, additional: quote.total });
  assert.match(src.data.after, /10,000원/);
  const data = serviceData(src.data, { service: { ...src.data.service, schedule: '15:00 세팅, 19:00 배식, 다음 날 01:00 철수', deadline: day(15), extra: '추가 인원은 1인 40,000원' } });
  const auth = { operator_key: 'blank', source_ref: quote.ref };
  assert.match((await serviceSave(f, { data, issue: true, source_ref: quote.ref })).json.error, /공급 사업자/);
  const draft = await serviceSave(f, { data, ...auth });
  assert.equal(draft.status, 200, JSON.stringify(draft.json));
  const id = draft.json.id;
  const saved = (await serviceDetail(f, id)).json;
  assert.equal(saved.contract.status, 'draft');
  assert.equal(saved.link, '');
  assert.equal((await f.call('admin/sent', { method: 'POST', admin: true, body: { id } })).json.code, 'NOT_ISSUED');
  assert.equal((await serviceSave(f, { data, ...auth })).json.code, 'DUPLICATE');
  const draftKey = await linkKey(f.env, id, 1);
  assert.equal((await f.call('view?id=' + id + '&k=' + draftKey)).json.code, 'NOT_ISSUED');
  const tampered = { ...data, price: { items: [{ label: '변조된 금액', amount: 1 }], vat: 0 } };
  assert.equal((await serviceSave(f, { id, data: tampered, ...auth, revision: saved.revision, issue: true })).status, 200);
  assert.equal((await serviceSave(f, { id, data, ...auth, revision: saved.revision, issue: true })).json.code, 'CHANGED');
  const issued = (await serviceDetail(f, id)).json, key = f.link(issued.link);
  const view = (await f.call('view?' + new URLSearchParams(key))).json;
  assert.equal(view.invite, null);
  assert.equal(view.contract.data.source, undefined);
  assert.equal(view.contract.totals.total, quote.total);
  assert.equal(view.contract.data.operator.company, '주식회사 블랭크');
  assert.equal(view.contract.terms_version, CD.SERVICE_TERMS_VERSION);
  const paper = CD.html(view.contract.data);
  for (const label of ['베이직', '40,000원', '생맥주', '통돌이 바비큐', '핑거푸드', '바텐더', '327,000원', '3,597,000원', '다음 날', '서비스 총액']) assert.ok(paper.includes(label), label);
  assert.doesNotMatch(paper, /대관료|변조된 금액/);
  assert.equal((await f.call('admin/send', { method:'POST', admin:true, body:{ id, channel:'kakao' } })).json.code, 'TEMPLATE_UNAVAILABLE');
  assert.equal((await sign(f, key)).json.code, 'CHANGED');
  const done = await sign(f, key, { revision: view.revision });
  assert.equal(done.json.contract.status, 'signed');
  assert.match(CD.html(done.json.contract.data, { signed_at: done.json.contract.signed.at }), /전자서명 기록/);
  assert.equal((await serviceSave(f, { id, data, ...auth, revision: issued.revision })).json.code, 'LOCKED');
  const amendment = await serviceSave(f, { amends: id, data: { ...data, price: { items: [{ label: '합의 후 수정된 항목', amount: 1000000 }], vat: 100000 } }, ...auth });
  assert.equal(amendment.status, 200);
  const newest = (await serviceDetail(f, amendment.json.id)).json;
  assert.equal(newest.contract.data.amends, id);
  assert.equal(newest.contract.totals.total, 1100000);
  assert.equal((await serviceDetail(f, id)).json.contract.status, 'signed');
  assert.equal((await serviceDetail(f, id)).json.successor, amendment.json.id);
  assert.equal((await f.call('admin/list', { admin:true })).json.items.length, 0);
  assert.equal((await f.call('admin/list?type=food', { admin:true })).json.items.length, 2);
});

test('대관 포함 식음료는 대응하는 기존 계약을 선택하면 추가 청구 0원으로 표시한다', async t => {
  const f = fixture(t), inquiry = 'MS-2611-AAAA', quote = saveFoodQuote(f, { inquiry, foodOnly: false, kinds: ['reception'] });
  const rental = await f.call('admin/save', { method:'POST', admin:true, body: {
    operator_key: 'blank', inquiry_ref: inquiry, data: { renter: { name:'검증용 고객사', rep:'운영 테스트', phone:'010-2222-3333' },
      space:'megaspot-gundae-2', date:quote.date, start:'17:00', end:'21:00', fee:{space:3000000} }
  } });
  assert.equal((await sign(f, f.link(rental.json.link))).status, 200);
  const src = (await f.call('admin/service-prefill?type=food&ref=' + quote.ref, { admin:true })).json;
  assert.equal(src.combined, true);
  const base = serviceData(src.data, { service: { ...src.data.service, schedule:'행사 시작 한 시간 전 세팅', deadline:day(15), extra:'추가 주문 없음' }, billing:'included', payment:'' });
  assert.equal((await serviceSave(f, { data:base, issue:true, source_ref:quote.ref, operator_key:'blank' })).status, 400);
  const issued = await serviceSave(f, { data:{ ...base, parent:rental.json.id }, issue:true, source_ref:quote.ref, operator_key:'blank' });
  assert.equal(issued.status, 200, JSON.stringify(issued.json));
  const detail = (await serviceDetail(f, issued.json.id)).json;
  assert.equal(detail.contract.totals.additional, 0);
  assert.equal(detail.settlement, null);
  assert.match(CD.html(detail.contract.data), /별도 청구 0원/);
});

test('MC 계약서는 배정 진행자와 고객 견적만 발급하고 요청 예산·출연료·내부 메모를 분리한다', async t => {
  const f = fixture(t), ref = 'TR-2612-TEST', date = day(10);
  f.db.prepare('INSERT INTO talents(slug,status,sort,data,private,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('test-host', 'published', 1, '{"name":"확정 진행자"}', '{"phone":"010-9000-9000"}', '2026-12-01', '2026-12-01');
  f.db.prepare('INSERT INTO talent_requests(ref,name,phone,email,event_date,data,admin,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(ref, '테스트 담당자', '010-5555-6666', 'client@example.com', date, JSON.stringify({ org:'테스트 회사', event_name:'시무식',
      start_t:'17:00', end_t:'21:00', place:'other', place_detail:'외부 행사장', headcount:60, roles:['mc', 'recreation'], budget:'b200',
      picks:[{name:'희망 진행자'}], message:'게임은 진행자가 준비' }),
    JSON.stringify({ assigned:['test-host'], quote_amount:1540000, vat:'incl', talent_fee:837421, memo:'내부 정산 금액' }), '2026-12-01');
  const src = (await f.call('admin/service-prefill?type=mc&ref=' + ref, { admin:true })).json;
  assert.match(src.requested.message, /게임/);
  assert.deepEqual(src.requested.names, ['희망 진행자']);
  assert.equal(src.data.service.host, '확정 진행자');
  const data = serviceData(src.data, { service:{ ...src.data.service, start:'17:20', end:'20:50', rehearsal:'16:30 도착', prep:'진행자가 게임 준비',
    extra:'30분 초과 단위 별도 합의', replacement:'고객 확인 후 대체 진행자 배정' } });
  assert.equal((await serviceSave(f, { data:{ ...data, service:{ ...data.service, host:'' } }, source_ref:ref, issue:true, operator_key:'blank' })).status, 400);
  const issued = await serviceSave(f, { data, source_ref:ref, issue:true, operator_key:'blank' });
  assert.equal(issued.status, 200);
  const detail = (await serviceDetail(f, issued.json.id)).json, key = f.link(detail.link);
  const view = (await f.call('view?' + new URLSearchParams(key))).json;
  assert.equal(view.contract.totals.total, 1540000);
  const paper = CD.html(view.contract.data);
  assert.match(paper, /17:00 ~ 21:00/);
  assert.match(paper, /17:20 ~ 20:50/);
  assert.match(paper, /진행자가 게임 준비/);
  assert.doesNotMatch(JSON.stringify(view) + paper, /837421|내부 정산|010-9000-9000|희망 진행자|b200|대관료/);
  assert.equal((await sign(f, key, { revision:view.revision })).json.contract.status, 'signed');
});

test('같은 저장 견적의 식음료 단독 예약만 현재 수납과 잔금을 관리자에게 표시한다', async t => {
  const f = fixture(t), quote = saveFoodQuote(f, { kinds: ['catering'] }), ref = 'MS-2612-FOOD', code = 'MS-2612-PAYM';
  f.db.prepare('INSERT INTO inquiries (ref,space_id,status,name,phone,event_date,headcount,data,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(ref, 'food-only', '예약 확정', '검증 고객', '010-2222-3333', quote.date, 30, JSON.stringify({ food_event:{ quote_no:quote.ref }, total:quote.total }), '2026-12-01');
  f.db.prepare('INSERT INTO food_quote_links(quote_no,inquiry_ref) VALUES (?,?)').run(quote.ref, ref);
  f.booking(code, { ref, date:quote.date, amount:quote.total, space:'food-only' });
  f.db.prepare("INSERT INTO booking_payment_entries(booking_code,request_id,kind,amount,created_at) VALUES (?,?,'receipt',?,?)").run(code, 'sample-receipt', 300000, '2026-12-01');
  const src = (await f.call('admin/service-prefill?type=food&ref=' + quote.ref, { admin:true })).json;
  const data = serviceData(src.data, { service:{ ...src.data.service, schedule:'19:00 제공', deadline:day(15), extra:'추가 인원 1인 40,000원' } });
  const issued = await serviceSave(f, { data, source_ref:quote.ref, issue:true, operator_key:'blank' });
  assert.equal(issued.status, 200, JSON.stringify(issued.json));
  const detail = (await serviceDetail(f, issued.json.id)).json;
  assert.deepEqual(detail.settlement, { booking:code, received:300000, balance:quote.total-300000 });
  assert.equal((await f.call('view?' + new URLSearchParams(f.link(detail.link)))).json.settlement, undefined);
  f.db.prepare("UPDATE inquiries SET data=json_set(data,'$.food_event.quote_no',?) WHERE ref=?").run('Q-2612-NEWR', ref);
  assert.equal((await serviceDetail(f, issued.json.id)).json.settlement, null);
});

test('연속 대관 문의를 불러오면 계약서에 기간과 날짜별 시간이 들어가고 저장·조회까지 유지된다', async t => {
  const f = fixture(t);
  const days = [day(30), day(31), day(32)].map((date, i) => ({ date, start: i === 0 ? 14 : 10, end: i === 2 ? 18 : 22 }));
  f.db.prepare('INSERT INTO inquiries (ref,space_id,status,name,phone,event_date,headcount,data,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run('MS-2612-MDAY', 'megaspot-gundae', '견적 발송', '박람회팀', '010-5555-6666', day(30), 300, JSON.stringify({ multiday: { from: day(30), to: day(32), days, people: 300 }, total: 6000000 }), new Date().toISOString().slice(0, 19).replace('T', ' '));
  const r = await f.call('admin/prefill?inquiry_ref=MS-2612-MDAY', { admin: true });
  const d = r.json.data;
  assert.deepEqual([d.date, d.start, d.end], [day(30), '14:00', '22:00']);
  assert.deepEqual(d.period.days, [{ date: day(30), start: '14:00', end: '22:00' }, { date: day(31), start: '10:00', end: '22:00' }, { date: day(32), start: '10:00', end: '18:00' }]);
  const html = CD.html(d, { draft: true });
  assert.match(html, /이용 기간/); assert.match(html, /· 3일 \(연속 대관\)/); assert.match(html, /날짜별 이용 시간/);
  assert.match(html, /총 28시간, 준비·정리 시간 포함/); assert.doesNotMatch(html, /<th scope="row">이용일<\/th>/);
  const saved = await f.call('admin/save', { method: 'POST', admin: true, body: { data: d, inquiry_ref: 'MS-2612-MDAY' } });
  assert.equal(saved.status, 200);
  const det = (await f.call('admin/detail?id=' + saved.json.id, { admin: true })).json.contract.data;
  assert.equal(det.period.days.length, 3); assert.equal(det.date, day(30));
});

test('계약서 저장은 연속 대관 날짜를 정렬·중복 제거하고 2일 미만이면 하루 대관으로 저장한다', () => {
  const base = { renter: { name: '가' }, space: 'megaspot-gundae', date: '2027-01-01', start: '09:00', end: '12:00', fee: {} };
  const c = cleanContract({ ...base, period: { days: [{ date: '2027-01-22', start: '10:00', end: '18:00' }, { date: '2027-01-20', start: '12:00', end: '22:00' }, { date: '2027-01-20', start: '01:00', end: '02:00' }, { date: 'x' }] } });
  assert.deepEqual(c.period.days.map(x => x.date), ['2027-01-20', '2027-01-22']);
  assert.deepEqual([c.date, c.start, c.end], ['2027-01-20', '12:00', '22:00']);
  const one = cleanContract({ ...base, period: { days: [{ date: '2027-01-20', start: '10:00', end: '18:00' }] } });
  assert.equal(one.period, undefined); assert.deepEqual([one.date, one.start, one.end], ['2027-01-01', '09:00', '12:00']);
  assert.equal(CD.periodText(c), '2027년 1월 20일 (수) ~ 1월 22일 (금) · 2일');
  assert.equal(CD.periodText(one), CD.dateText('2027-01-01'));
});

test('계약서 메일은 연속 대관이면 이용 기간을, 하루 대관이면 이용 날짜를 적는다', () => {
  const base = { renter: { name: '테스트팀', rep: '담당자' }, space: 'megaspot-gundae-2', date: '2027-01-21', start: '14:00', end: '22:00', fee: {} };
  const multi = cleanContract({ ...base, period: { days: ['2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24'].map(date => ({ date, start: '10:00', end: '22:00' })) } });
  const m = contractEmail({ id: 'RC-2612-TEST' }, multi, 'https://megaspot.kr/contract/#id=RC-2612-TEST&k=x');
  assert.match(m.text, /이용 기간: 2027년 1월 21일 \(목\) ~ 1월 24일 \(일\) · 4일/); assert.doesNotMatch(m.text, /이용 날짜/);
  assert.match(m.html, /이용 기간: 2027년 1월 21일 \(목\) ~ 1월 24일 \(일\) · 4일/);
  const one = contractEmail({ id: 'RC-2612-ONE1' }, cleanContract(base), 'https://megaspot.kr/contract/#id=RC-2612-ONE1&k=x');
  assert.match(one.text, /이용 날짜: 2027년 1월 21일 \(목요일\)/);
});

test('출장뷔페 계약: 저장한 진행 건에서 고객·메뉴·금액·약속 문구를 채우고, 고객 확정이 진행 현황에 보인다', async t => {
  const f = fixture(t), date = day(30);
  f.booking('MS-2611-FFFF', { space: 'megaspot-gundae', name: '테스트학과 사무국', phone: '010-7777-8888', date, start: 18, end: 21, amount: 1650000 });
  const admin = async (path, method = 'GET', body) => {
    const res = await adminApi({ env: f.env, params: { path: path.split('?')[0].split('/') }, request: new Request(ORIGIN + '/api/admin/' + path, { method, headers: { 'x-admin-key': 'test-only', origin: ORIGIN, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }) });
    return { status: res.status, json: await res.json() };
  };
  // 같은 예약의 대관 계약서(블랭크)가 있으면 고객 정보와 계약자를 이어 쓴다
  const rental = await f.call('admin/save', { method: 'POST', admin: true, body: { operator_key: 'blank', data: { renter: { name: '테스트학과', rep: '김담당', phone: '010-7777-8888', address: '서울시 테스트구 1' }, space: 'megaspot-gundae', date, start: '18:00', end: '21:00', booking_code: 'MS-2611-FFFF', fee: { space: 1650000 } } } });
  assert.equal(rental.status, 200, JSON.stringify(rental.json));

  // 출장뷔페를 저장하기 전에는 '구성 저장 필요'로만 보이고 계약서를 만들 수 없다
  const search = q => f.call('admin/service-sources?type=food&q=' + encodeURIComponent(q), { admin: true });
  assert.deepEqual((await search('7777-8888')).json.items.map(x => [x.ref, x.kind]), [['MS-2611-FFFF', 'booking']]);
  assert.equal((await f.call('admin/service-prefill?type=food&ref=MS-2611-FFFF', { admin: true })).status, 404);

  const saved = await admin('catering/orders', 'POST', { booking_code: 'MS-2611-FFFF', config: { course: 'basic', people: 80, note: '견과류 알레르기 1명' }, meal_time: '18:30' });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const co = saved.json.item.ref;
  assert.equal(saved.json.item.contract, null);
  assert.deepEqual((await search('테스트학과')).json.items.map(x => [x.ref, x.kind]), [[co, 'order']]);

  const src = (await f.call('admin/service-prefill?type=food&ref=' + co, { admin: true })).json;
  assert.equal(src.lockedPrice, true);
  assert.deepEqual(CD.serviceTotals(src.data), { supply: 3300000, vat: 330000, total: 3630000, additional: 3630000 });
  assert.equal(src.data.renter.name, '테스트학과');
  assert.equal(CD.operatorKey(src.data.operator), 'blank');
  assert.equal(src.data.service.course, 'basic');
  assert.match(src.data.service.scope, /베이직 코스 · 80명 · 요리 30종/);
  assert.match(src.data.service.scope, /전통한방소갈비찜/);
  assert.doesNotMatch(src.data.service.scope, /즉석 코너/, '100명 미만');
  assert.match(src.data.service.schedule, /세팅 16:30부터/);
  assert.equal(src.data.service.dietary, '견과류 알레르기 1명');
  assert.equal(src.data.service.deadline, day(23));
  assert.match(src.data.service.extra, /44,000원/);
  assert.match(src.data.after, /50% 환불/);
  assert.match(src.data.payment, /계좌이체/);
  assert.doesNotMatch(src.data.payment, /\d월/, '결제일은 적지 않는다');
  assert.match(src.notices.join(' '), /대관은 18:00부터인데/, '세팅이 대관 시작보다 빠르면 알림');

  // 채워진 그대로 바로 발급할 수 있다
  const issued = await f.call('admin/service-save', { method: 'POST', admin: true, body: { data: src.data, source_ref: co, operator_key: 'blank', issue: true } });
  assert.equal(issued.status, 200, JSON.stringify(issued.json));
  assert.equal((await f.call('admin/service-save', { method: 'POST', admin: true, body: { data: src.data, source_ref: co, operator_key: 'blank', issue: true } })).json.code, 'DUPLICATE');
  const order = async () => (await admin('catering/orders/' + co)).json.item;
  assert.equal((await order()).contract.status, 'ready');
  assert.equal((await order()).contract.outdated, false);

  const key = f.link((await f.call('admin/detail?id=' + issued.json.id, { admin: true })).json.link);
  const view = (await f.call('view?' + new URLSearchParams(key))).json;
  const paper = CD.html(view.contract.data);
  for (const label of ['5. 서명', '3,630,000원', '4. 함께 지킬 내용', '전액 환불']) assert.ok(paper.includes(label), label);
  assert.equal(view.contract.data.source, undefined);
  const amount = () => f.db.prepare("SELECT amount FROM bookings WHERE booking_code='MS-2611-FFFF'").get().amount;
  const before = amount();
  const done = await f.call('sign', { method: 'POST', body: { ...key, revision: view.revision, renter: {}, agree: true } });
  assert.equal(done.json.contract?.status, 'signed', JSON.stringify(done.json));

  // 고객 확정은 진행 현황에 표시만 하고, 주문 확정(예약 금액 반영)은 관리자가 누른다
  assert.equal((await order()).contract.status, 'signed');
  assert.equal((await order()).status, 'pending');
  assert.equal(amount(), before);
  assert.equal((await admin('dashboard')).json.catering.catering_contract_signed, 1);
  const revised = await admin('catering/orders', 'POST', { booking_code: 'MS-2611-FFFF', config: { course: 'basic', people: 90 }, meal_time: '18:30' });
  assert.equal(revised.json.item.contract.outdated, true, '계약 뒤 금액이 바뀌면 표시');
});

test('식음료 계약 기본 조건: 설정값·지난 확정일·일부 환불 없음', async t => {
  const f = fixture(t), post = body => f.call('admin/settings', { method: 'POST', admin: true, body });
  assert.deepEqual((await f.call('admin/settings', { admin: true })).json.food_terms, { confirm_days: 7, partial_days: 4, partial_rate: 50 });
  assert.deepEqual((await post({ food_terms: { confirm_days: 10, partial_days: 15, partial_rate: 30 } })).json.food_terms, { confirm_days: 10, partial_days: 10, partial_rate: 30 });
  assert.equal((await post({ balance_days: 10 })).json.food_terms.confirm_days, 10, '예전 화면에서 저장해도 유지');
  const base = { date: '2027-01-16', kinds: ['catering'] };
  assert.equal(CD.foodTerms(base).deadline, '2027-01-09');
  assert.equal(CD.foodTerms(base, { today: '2027-01-14' }).deadline, '2027-01-14');
  assert.equal(CD.foodTerms(base, { terms: { partial_rate: 0 } }).after.split('\n')[1], '1월 10일(일)부터 행사 당일 취소: 환불 없음');
  assert.equal(CD.foodTerms({ date: '2027-01-16', kinds: ['cocktail'] }).schedule, '');
  assert.equal(CD.foodTerms({ date: '' }), null);
});
