// 입점·등록·이용 무료 (기간 제한 없음, 2026-12-25)
//  - 공개한 공간은 등록 기간과 상관없이 검색·상세에 계속 보인다
//  - 이용료 신청·결제를 받지 않고, 등록 연장 안내를 보내지 않는다
//  - 예전 결제 기록과 미결제 신청은 지우지 않는다 (신청 취소만 가능)
// Run: node --test tests/host-free.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequest as hostsApi } from '../functions/api/hosts/[[path]].js';
import { onRequest as venuesApi } from '../functions/api/venues/[[path]].js';
import { onRequest as hqApi } from '../functions/api/hq/[[path]].js';
import { PLATFORM, isListed, visibleSql } from '../functions/api/_hostplat.js';
import { hostRenewalDue, hostRenewalTick } from '../functions/api/_hostrenewal.js';
import { hostNoticeText } from '../functions/api/_hostnotify.js';
import { kstToday } from '../functions/api/_lib.js';

const ORIGIN = 'https://megaspot.test', day = n => kstToday(n);
const JPEG = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const SPACE = { name: '무료 그랜드홀', region: 'seoul', address: '서울 성동구 성수이로 100', capacity: 180, area: 120, types: ['conference', 'banquet'] };
const FULL = { ...SPACE, summary: '성수역 3분, 층고 5m 단독 홀', intro: '성수역에서 걸어서 3분, 층고 5m의 단독 홀입니다. 컨퍼런스와 연회 모두 가능합니다.',
  price: { modes: ['hourly'], hourly: { weekday: 150000, weekend: 200000, min_hours: 3 } }, payment: { methods: ['bank'], bank: '국민', account: '123-45-6789', holder: '성수홀' } };
const SIGNUP = { email: 'free@example.com', password: 'host-pass-1234', name: '김호스트', phone: '010-5555-1111', company: '성수홀', agree_terms: true, agree_privacy: true, space: SPACE };

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const env = { ADMIN_KEY: 'test-only', DB: { prepare(sql) { const st = db.prepare(sql); let a = [];
    return { bind(...v) { a = v; return this; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; }, async run() { return st.run(...a); } }; } } };
  let ip = 1, cookie = '';
  const call = async (api, base, path, method, body, headers) => {
    const res = await api({ env, params: { path: path.split('?')[0].split('/') }, request: new Request(ORIGIN + base + path, { method, headers: { 'content-type': 'application/json', origin: ORIGIN, 'cf-connecting-ip': '10.9.0.' + (ip++ % 250), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }) });
    return { status: res.status, json: (res.headers.get('content-type') || '').includes('json') ? await res.json() : null, res };
  };
  const host = async (path, method = 'GET', body) => {
    const r = await call(hostsApi, '/api/hosts/', path, method, body, cookie ? { cookie } : {});
    const c = (r.res.headers.getSetCookie ? r.res.headers.getSetCookie() : []).map(x => x.split(';')[0]).filter(x => x.startsWith('ms_host=')); if (c.length) cookie = c[0];
    return r;
  };
  return { db, env, host, venues: (path) => call(venuesApi, '/api/venues/', path, 'GET', undefined, {}), hq: (path, method = 'GET', body) => call(hqApi, '/api/hq/', path, method, body, { 'x-admin-key': 'test-only' }) };
}
async function liveSpace(f) {
  let r = await f.host('signup', 'POST', SIGNUP); assert.equal(r.status, 200, JSON.stringify(r.json));
  const ref = r.json.space;
  r = await f.host('spaces/' + ref, 'PUT', FULL); assert.equal(r.status, 200, JSON.stringify(r.json));
  for (let i = 0; i < 3; i++) assert.equal((await f.host('spaces/' + ref + '/photos', 'POST', { body: 'data:image/jpeg;base64,' + JPEG, thumb: JPEG, w: 1600, h: 900 })).status, 200);
  assert.equal((await f.host('spaces/' + ref + '/submit', 'POST')).json.status, 'review');
  r = await f.hq('spaces/' + ref, 'PATCH', { action: 'approve' }); assert.equal(r.status, 200, JSON.stringify(r.json));
  return ref;
}

test('무료 운영: 승인하면 등록 기간 없이 공개되고, 예전 등록 기간이 지나도 계속 보인다', async () => {
  assert.equal(PLATFORM.free, true);
  const f = fixture(), ref = await liveSpace(f);
  const row = f.db.prepare('SELECT status, free_until, paid_until FROM host_spaces WHERE ref = ?').get(ref);
  assert.deepEqual({ ...row }, { status: 'live', free_until: null, paid_until: null }, '등록 기간을 넣지 않는다');
  let me = (await f.host('me')).json.spaces[0];
  assert.deepEqual([me.visible, me.free, me.days_left, me.listed_until], [true, true, null, '']);
  assert.equal((await f.venues('search')).json.items.length, 1);
  assert.equal((await f.venues('item/' + ref)).status, 200);
  // 예전 기준으로 공개해 무료 등록 기간이 이미 끝난 공간도 다시 보인다
  f.db.prepare('UPDATE host_spaces SET free_until = ? WHERE ref = ?').run(day(-10), ref);
  me = (await f.host('me')).json.spaces[0];
  assert.deepEqual([me.visible, me.days_left], [true, null]);
  assert.equal((await f.venues('search')).json.items.length, 1);
  assert.equal((await f.venues('item/' + ref)).status, 200);
  assert.equal(isListed({ status: 'live', free_until: day(-10) }), true);
  assert.equal(isListed({ status: 'paused' }), false, '잠시 멈춘 공간은 보이지 않는다');
  assert.match(visibleSql('s'), /^s\.status = 'live' AND \? = \?$/);
  // 본사 화면: 끝나 가는 공간·끝난 공간이 없다
  const sum = (await f.hq('summary')).json;
  assert.deepEqual([sum.free, sum.live, sum.expiring], [true, 1, 0]);
  assert.deepEqual((await f.hq('spaces?status=expired')).json.items, []);
  assert.equal((await f.hq('spaces')).json.items[0].visible, true);
  // 호스트가 멈추면 내려간다
  f.db.prepare("UPDATE host_spaces SET status = 'paused' WHERE ref = ?").run(ref);
  assert.equal((await f.venues('search')).json.items.length, 0);
});

test('무료 운영: 이용료 신청·결제를 받지 않고, 남아 있던 미결제 신청은 취소만 할 수 있다', async () => {
  const f = fixture(), ref = await liveSpace(f);
  let r = await f.host('billing');
  assert.deepEqual([r.json.free, r.json.plans, r.json.items], [true, [], []]);
  for (const body of [{ space: ref, plan: 'm12', method: 'online' }, { space: ref, plan: 'm1', method: 'bank' }]) {
    r = await f.host('billing', 'POST', body);
    assert.deepEqual([r.status, r.json.code], [409, 'FREE']); assert.match(r.json.error, /무료/);
  }
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM host_billing').get().n, 0, '신청 기록이 생기지 않는다');
  // 무료로 바꾸기 전에 만들어 둔 미결제 신청
  const hostId = f.db.prepare('SELECT host_id FROM host_spaces WHERE ref = ?').get(ref).host_id;
  f.db.prepare(`INSERT INTO host_billing (ref, host_id, space_ref, plan, months, amount, status, period_from, period_to, data, created_at)
    VALUES ('BL-2612-OLD1', ?, ?, 'm1', 1, 275000, 'requested', ?, ?, '{}', '2026-12-20 01:00:00')`).run(hostId, ref, day(40), day(70));
  f.db.prepare("INSERT INTO host_billing_pay (ref, method, supply, vat, updated_at) VALUES ('BL-2612-OLD1', 'online', 250000, 25000, '2026-12-20 01:00:00')").run();
  r = await f.host('billing'); assert.equal(r.json.items.length, 1, '예전 신청은 그대로 보인다');
  r = await f.host('billing/BL-2612-OLD1/pay', 'POST', {});
  assert.deepEqual([r.status, r.json.code], [409, 'FREE'], '결제창을 열지 않는다');
  r = await f.host('billing/BL-2612-OLD1/withdraw', 'POST', {}); assert.equal(r.json.ok, true);
  assert.equal(f.db.prepare("SELECT status FROM host_billing WHERE ref = 'BL-2612-OLD1'").get().status, 'cancelled');
});

test('무료 운영: 등록 연장 안내를 보내지 않고, 공개 안내에는 끝나는 날짜가 없다', async () => {
  const f = fixture(), ref = await liveSpace(f);
  f.db.prepare('UPDATE host_spaces SET free_until = ? WHERE ref = ?').run(day(5), ref);   // 예전 기준이라면 '7일 전' 안내 대상
  const before = f.db.prepare('SELECT COUNT(*) AS n FROM host_notifications').get().n;
  assert.deepEqual(await hostRenewalDue(f.env), []);
  const tick = await hostRenewalTick(f.env, { force: true });
  assert.equal(tick.sent, 0);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM host_notifications').get().n, before, '새 알림 기록이 없다');
  const sms = hostNoticeText('review', { result: 'live', ref, space: '무료 그랜드홀', until: '' });
  assert.match(sms, /등록 기간: 해지하실 때까지/);
  assert.doesNotMatch(sms, /\d{4}년/);
});
