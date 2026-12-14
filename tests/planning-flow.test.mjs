// 행사 준비 맡기기 — 브리프 · 견적·제안 · 진행 결정 · 준비 일정 · 주고받은 글 · 관리자 직접 등록 (2026-12-15)
//   node --test tests/planning-flow.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import Flow from '../assets/js/planning-flow.js';
import { onRequest as hqApi } from '../functions/api/hq/[[path]].js';
import { onRequestPost, onRequestGet, onRequestPut } from '../functions/api/planning.js';
import { PLANNING_STATUS } from '../functions/api/_hostplat.js';
import { kstToday } from '../functions/api/_lib.js';

const ORIGIN = 'https://megaspot.test', read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
function fixture() {
  const db = new DatabaseSync(':memory:'); db.exec(read('schema.sql'));
  const env = { ADMIN_KEY: 'test-only', DB: { prepare(sql) { const st = db.prepare(sql); let a = [];
    return { bind(...v) { a = v; return this; }, async first() { return st.get(...a) ?? null; }, async all() { return { results: st.all(...a) }; }, async run() { return st.run(...a); } }; } } };
  let ip = 1;
  const req = (path, method, body) => new Request(ORIGIN + path, { method, headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-admin-key': 'test-only', 'cf-connecting-ip': '10.9.0.' + (ip++ % 250) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const out = async res => ({ status: res.status, json: await res.json() });
  return { db, env,
    post: async body => out(await onRequestPost({ env, request: req('/api/planning', 'POST', body) })),
    put: async body => out(await onRequestPut({ env, request: req('/api/planning', 'PUT', body) })),
    get: async qs => out(await onRequestGet({ env, request: req('/api/planning?' + qs, 'GET') })),
    hq: async (path, method = 'GET', body) => out(await hqApi({ env, params: { path: path.split('?')[0].split('/') }, request: req('/api/hq/' + path, method, body) })) };
}
const REQ = { name: '이담당', phone: '010-2468-1357', org: '㈜테스트', date: kstToday(40), people: 100, budget_pp: 60000, purpose: 'party', needs: ['space', 'buffet', 'mc', 'design'], agree_privacy: true };
const QUOTE = { vat: 'excluded', valid_until: kstToday(7), deposit_pct: 30, options: [
  { name: '기본안', lines: [{ cat: 'space', label: '1일 대관', qty: 1, unit: '식', price: 2000000 }, { cat: 'food', label: '출장뷔페', qty: 100, unit: '명', price: 30000 }, { cat: 'bogus', label: '', qty: 1, price: 1 }] },
  { name: '간소화안', lines: [{ cat: 'space', label: '저녁 대관', qty: 1, unit: '식', price: 1500000 }] }, { name: '빈 안', lines: [] }] };

test('단계·질문·준비 일정 정의: 상태가 서버와 같고, 필수 질문과 기한 계산이 맞음', () => {
  assert.deepEqual(Flow.STATUS, PLANNING_STATUS);
  assert.deepEqual(Flow.STAGES.map(s => s.id), ['new', 'planning', 'proposed', 'won', 'preparing', 'done']);
  const ids = Flow.SECTIONS.flatMap(s => s.q.map(q => q.id)); assert.equal(new Set(ids).size, ids.length, '질문 id 중복 없음');
  assert.equal(Flow.briefProgress({}).total, Flow.SECTIONS.flatMap(s => s.q).filter(q => q.core).length);
  // 정의에 없는 질문·보기는 버리고, 글자 수를 자름
  assert.deepEqual(Flow.cleanBrief({ title: '  신년회 ', mood: ['편안하게', '없는 보기', '편안하게'], repeat: '없는 보기', nope: 'x', goal: 'a'.repeat(3000) }), { title: '신년회', mood: ['편안하게'], goal: 'a'.repeat(1500) });
  const t = Flow.timeline('2027-03-20', ['space', 'buffet'], { count2: '2027-03-12' }, '2027-03-01');
  assert.equal(t.find(x => x.id === 'count2').due, '2027-03-13'); assert.equal(t.find(x => x.id === 'count2').done, '2027-03-12');
  assert.equal(t.some(x => x.id === 'design1'), false, '맡기지 않은 제작물 일정은 나오지 않음'); assert.ok(t.some(x => x.id === 'menu'));
  assert.equal(t.find(x => x.id === 'cue1').late, true, 'D-30 이 이미 지남'); assert.equal(t.find(x => x.id === 'contract').due, '');
  assert.equal(Flow.addBizDays('2026-12-18', 1), '2026-12-21', '금요일 다음 영업일은 월요일');
  // 견적 합계: 부가세 별도 / 포함
  assert.deepEqual(Flow.quoteSum({ lines: [{ qty: 100, price: 30000 }, { qty: 1, price: 500000 }] }, 'excluded'), { lines: 3500000, vat: 350000, total: 3850000, included: false });
  assert.equal(Flow.quoteSum({ lines: [{ qty: 2, price: 55000 }] }, 'included').total, 110000);
  assert.deepEqual(Flow.draftLines(['buffet', 'mc'], 80).map(l => [l.label, l.qty, l.price]), [['출장뷔페', 80, null], ['출장·세팅비', 1, null], ['사회자', 1, null]]);
});

test('고객: 접수 → 브리프 저장(부분 저장·작성률) → 제안 전에는 견적이 보이지 않음', async () => {
  const f = fixture();
  let r = await f.post(REQ); assert.equal(r.status, 200); const { ref, k } = r.json; assert.equal(r.json.mailed, false, '메일 설정이 없으면 보내지 않음');
  r = await f.get('ref=' + ref + '&k=' + k); assert.equal(r.json.item.stage, 0); assert.equal(r.json.item.brief_progress.pct, 0); assert.deepEqual(r.json.item.tasks, []);
  assert.equal((await f.put({ ref, k: 'wrong', answers: { title: 'x' } })).status, 404);
  r = await f.put({ ref, k, answers: { title: '2027 신년의 밤', who: ['임직원', '없는 보기'], hack: '<script>' } });
  assert.equal(r.status, 200); assert.deepEqual(r.json.item.brief, { title: '2027 신년의 밤', who: ['임직원'] }); assert.equal(r.json.item.brief_progress.done, 2);
  // 다른 섹션만 보내도 앞에서 저장한 답은 남고, 빈 값을 보내면 그 답만 지워짐
  r = await f.put({ ref, p: '1357', answers: { meal: '뷔페', who: [] } });
  assert.deepEqual(r.json.item.brief, { title: '2027 신년의 밤', meal: '뷔페' });
  // 관리자 초안 저장은 고객에게 보이지 않음
  await f.hq('planning/' + ref, 'PATCH', { quote: QUOTE, proposal: { summary: '초안' } });
  r = await f.get('ref=' + ref + '&k=' + k); assert.equal(r.json.item.status, 'planning', '견적을 쓰기 시작하면 상담·기획 중'); assert.equal(r.json.item.quote, null); assert.equal(r.json.item.proposal, null);
});

test('관리자: 직접 등록 → 상담 → 제안 보내기 → 고객 수정 요청 → 다시 보내기 → 고객 진행 결정 → 준비 일정', async () => {
  const f = fixture();
  assert.equal((await f.hq('planning', 'POST', { name: '', phone: '010-1111-2222' })).status, 400);
  let r = await f.hq('planning', 'POST', { channel: 'kakao', name: '신고객', phone: '010-1111-2222', date: kstToday(20), people: 80, needs: ['space', 'buffet', 'nope'], message: '카카오톡으로 문의', owner: '줄리' });
  assert.equal(r.status, 200); const ref = r.json.item.ref; assert.match(ref, /^PL-\d{4}-[A-Z0-9]{4}$/);
  assert.equal(r.json.item.channel_label, '카카오톡'); assert.equal(r.json.item.source, 'admin'); assert.deepEqual(r.json.item.need_ids, ['space', 'buffet']); assert.equal(r.json.item.work.owner, '줄리');
  const link = r.json.item.customer_url; assert.match(link, /\/planning\/status\/\?ref=PL-/); const k = new URL(link).searchParams.get('k');
  assert.ok(r.json.templates.find(t => t.id === 'hello').text.includes(link), '첫 안내문에 고객 현황 주소가 들어감');
  assert.equal((await f.hq('summary')).json.planning_todo, 1);
  // 목록의 다음 할 일
  r = await f.hq('planning?status=open'); assert.equal(Flow.teamNext(r.json.items[0], r.json.today).label, '첫 연락 · 접수 확인과 브리프 안내');
  // 상담 기록 → 상담·기획 중, 기본 정보 고치기
  r = await f.hq('planning/' + ref, 'PATCH', { work: { contacted: true, consulted: true, consult_note: '예산 상한 600' }, basics: { people: 100, budget_pp: 50000, purpose: 'party' } });
  assert.equal(r.json.item.status, 'planning'); assert.equal(r.json.item.people, 100); assert.equal(r.json.item.budget_total, 5000000); assert.ok(r.json.item.work.consulted_at);
  // 보낼 내용 없이 보내기는 거절
  assert.equal((await f.hq('planning/' + ref, 'PATCH', { send: true })).status, 400);
  r = await f.hq('planning/' + ref, 'PATCH', { quote: QUOTE, proposal: { summary: '대관 + 뷔페' }, send: true });
  assert.equal(r.json.item.status, 'proposed'); assert.equal(r.json.item.quote.options.length, 2, '줄이 없는 안은 뺌'); assert.equal(r.json.item.quote.options[0].lines.length, 2, '이름 없는 줄은 뺌');
  assert.equal(r.json.item.proposal.amount, 5500000, '제안 금액 = 첫 번째 안의 부가세 포함 합계'); assert.equal(r.json.mailed, false);
  // 고객 화면: 견적이 열리고 메모·연락처는 없음
  r = await f.get('ref=' + ref + '&k=' + k); assert.equal(r.json.item.quote.options[0].sum.total, 5500000); assert.equal(r.json.item.memo, undefined); assert.equal(r.json.item.phone, undefined); assert.equal(r.json.item.work, undefined);
  // 수정 요청 → 관리자에 새 글
  assert.equal((await f.post({ action: 'message', ref, k, kind: 'change', body: ' ' })).status, 400);
  r = await f.post({ action: 'message', ref, k, kind: 'change', body: '사회자는 빼 주세요.' }); assert.equal(r.json.item.messages.length, 1);
  r = await f.hq('planning?status=open'); assert.equal(r.json.items[0].unread, 1); assert.match(Flow.teamNext(r.json.items[0], r.json.today).label, /고객이 남긴 글/);
  assert.equal((await f.hq('summary')).json.planning_todo, 1);
  r = await f.hq('planning/' + ref); assert.equal(r.json.item.unread, 0, '열면 읽음으로 표시'); assert.equal(r.json.item.messages[0].kind, 'change');
  await f.hq('planning/' + ref, 'PATCH', { reply: '사회자를 빼고 다시 보냈습니다.', quote: { ...QUOTE, options: QUOTE.options.slice(0, 1) }, send: true });
  // 진행 결정
  assert.equal((await f.post({ action: 'task', ref, k, id: 'deposit', done: true })).status, 409, '확정 전에는 할 일을 체크할 수 없음');
  r = await f.post({ action: 'accept', ref, k, option: 'A', note: '세금계산서 부탁드립니다.' });
  assert.equal(r.json.item.status, 'won'); assert.equal(r.json.item.accepted.name, '기본안'); assert.ok(r.json.item.tasks.length > 10); assert.equal(r.json.item.messages.at(-1).kind, 'accept');
  assert.equal((await f.post({ action: 'accept', ref, k, option: 'A' })).status, 409, '두 번 정할 수 없음');
  // 준비 일정: 고객은 자기 할 일만, 관리자는 모두 체크
  assert.equal((await f.post({ action: 'task', ref, k, id: 'hold', done: true })).status, 400);
  r = await f.post({ action: 'task', ref, k, id: 'deposit', done: true }); assert.ok(r.json.item.tasks.find(t => t.id === 'deposit').done);
  r = await f.hq('planning/' + ref, 'PATCH', { status: 'preparing', work: { tasks: { hold: true, deposit: false } } });
  assert.ok(r.json.item.tasks.find(t => t.id === 'hold').done); assert.equal(r.json.item.tasks.find(t => t.id === 'deposit').done, '');
  assert.ok(r.json.log.some(l => l.kind === 'planning.accepted'));
  // 마무리된 뒤에는 브리프를 고칠 수 없음
  await f.hq('planning/' + ref, 'PATCH', { status: 'done' });
  assert.equal((await f.put({ ref, k, answers: { title: 'x' } })).status, 409);
  assert.equal((await f.hq('planning?status=open')).json.items.length, 0);
  // 삭제는 ‘종료’ 상태에서만 (시험 건 정리)
  assert.equal((await f.hq('planning/' + ref, 'DELETE')).status, 409);
  await f.hq('planning/' + ref, 'PATCH', { status: 'closed' });
  assert.equal((await f.hq('planning/' + ref, 'DELETE')).status, 200); assert.equal((await f.hq('planning/' + ref)).status, 404);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM planning_messages').get().n, 0);
});

test('화면 연결: 현황 화면·관리자 화면이 같은 정의 파일을 쓰고, 안내문에 금액·주소가 들어감', () => {
  const status = read('planning/status/index.html'), admin = read('admin/index.html');
  for (const f of ['/assets/js/planning-flow.js', '/assets/js/pages/planning-status.js', '/assets/css/planning.css']) assert.ok(status.includes(f), f);
  for (const f of ['/assets/js/planning-flow.js', '/assets/js/pages/admin-planning.js', '/assets/css/admin-planning.css']) assert.ok(admin.includes(f), f);
  assert.ok(admin.indexOf('admin-hostplat.js') < admin.indexOf('admin-planning.js'), '화면 틀을 만드는 파일이 먼저');
  assert.match(read('assets/js/pages/admin-hostplat.js'), /id=\\?"pla\\?"/); assert.match(read('assets/js/pages/admin-navigation.js'), /\['hp-planning','행사 준비 요청'\]/);
  assert.match(read('planning/index.html'), /여섯 단계로 진행합니다/);
  const it = { ref: 'PL-2612-TEST', name: '김담당', date: '2027-01-22', people: 100, purpose_label: '세미나·강연', brief_progress: { missing: [{ label: '행사 이름' }] }, accepted: { option: 'B' },
    quote: { vat: 'excluded', deposit_pct: 30, valid_until: '2026-12-22', options: [{ id: 'A', lines: [{ qty: 1, price: 1000000 }] }, { id: 'B', lines: [{ qty: 1, price: 2000000 }] }] } };
  const msgs = Object.fromEntries(Flow.messages(it, 'https://megaspot.kr/x').map(m => [m.id, m.text]));
  assert.ok(msgs.hello.includes('PL-2612-TEST') && msgs.hello.includes('https://megaspot.kr/x')); assert.ok(msgs.brief.includes('· 행사 이름'));
  assert.ok(msgs.contract.includes('660,000원'), '고객이 고른 안(B)의 30%'); assert.ok(msgs.proposal.includes('12월 22일(화)까지'));
});
