// 대학(원)생 단체 할인 배너 · 안내 화면 · 출처 꼬리표 (2026-12-26)
//   node --test tests/univ.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { univBand, univLink, univSheet, UNIV_BANDS, UNIV_LINKS, UNIV_HOME } from '../tools/univ/band.mjs';
import { cameFrom, REF_TAG, onRequestPost as inquire } from '../functions/api/inquiry.js';
import { fixture } from './helpers/admin-fixture.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('배너: 정해 둔 화면마다 같은 문구와 각자의 꼬리표로 한 번씩', () => {
  const tags = new Set();
  for (const [page, ref] of Object.entries(UNIV_BANDS)) {
    const flat = x => x.replace(/\s+/g, ' '); // 화면마다 들여쓰기만 다를 수 있습니다
    const html = flat(read(page)), band = flat(univBand(ref));
    assert.equal(html.split(band).length - 1, 1, page + ' 배너');
    assert.ok(REF_TAG.test(ref) && ref.startsWith('ms-'), ref);
    assert.ok(!tags.has(ref), '꼬리표 중복 ' + ref); tags.add(ref);
  }
  assert.match(univBand('ms-home'), /href="\/univ\/\?ref=ms-home"/);
  assert.throws(() => univBand('sf-home'));
});

test('띠 배너 대신 한 줄 링크를 쓰는 화면은 공용 문구와 같다', () => {
  for (const [page, ref] of Object.entries(UNIV_LINKS)) {
    const html = read(page);
    assert.equal(html.split(univLink(ref)).length - 1, 1, page + ' 한 줄 링크');
    assert.ok(!html.includes('class="univ-band"'), page + ' 에 띠 배너를 함께 두지 않음');
  }
});

test('홈: 띠 배너 대신 한 줄 링크와 아래에서 올라오는 안내 창', () => {
  const html = read(UNIV_HOME.page);
  assert.equal(html.split(univLink(UNIV_HOME.link)).length - 1, 1, '한 줄 링크');
  assert.equal(html.split(univSheet(UNIV_HOME.sheet)).length - 1, 1, '안내 창');
  assert.ok(!html.includes('class="univ-band"'), '홈에는 띠 배너를 두지 않음');
  assert.match(html, /<script src="\/assets\/js\/univ-sheet\.js\?v=[^"]+" defer><\/script>/);
  const sheet = univSheet(UNIV_HOME.sheet);
  assert.match(sheet, /<dialog class="univ-sheet"[^>]*aria-labelledby="univ-sheet-title"/);
  assert.match(sheet, /data-univ-close aria-label="닫기"/);
  assert.match(sheet, /href="\/univ\/\?ref=ms-home-pop">혜택 신청하기</);
  assert.match(sheet, /data-univ-hide>7일 동안 보지 않기</);
  assert.ok(!Object.values(UNIV_BANDS).includes(UNIV_HOME.sheet) && UNIV_HOME.link !== UNIV_HOME.sheet);
});

test('할인 숫자에는 늘 "최대"를 붙이고, 위치는 1번 출구 도보 5분', () => {
  const texts = [univBand('ms-home'), univLink('ms-home'), univSheet('ms-home-pop'), read('univ/index.html'), read('assets/js/pricing-ui-v3.2.js')];
  for (const t of texts) for (const m of t.matchAll(/(\S*)\s?(40|20)%/g)) assert.match(m[1], /최대$/, m[0]);
  assert.match(univBand('ms-home'), /건대입구역 1번 출구 도보 5분/);
  assert.match(read('univ/index.html'), /건대입구역 1번 출구 도보 5분/);
});

test('안내 화면: 검색 허용 · 사이트맵 · 양식 다섯 칸과 개인정보 동의', () => {
  const html = read('univ/index.html');
  assert.match(html, /<link rel="canonical" href="https:\/\/megaspot.kr\/univ\/">/);
  assert.ok(read('sitemap.xml').includes('<loc>https://megaspot.kr/univ/</loc>'));
  for (const name of ['org', 'name', 'phone', 'headcount', 'date', 'agree_privacy']) assert.match(html, new RegExp(`name="${name}"`), name);
  assert.match(html, /pages\/univ\.js\?v=/);
});

test('cameFrom: ms-·sf- 꼬리표만 남기고, 소셜팩토리 꼬리표는 패밀리 유입으로', () => {
  assert.equal(cameFrom({ tag: 'ms-home' }).tag, 'ms-home');
  assert.equal(cameFrom({ tag: 'MS-Group' }).tag, 'ms-group');
  assert.equal(cameFrom({ tag: 'evil-x' }).tag, undefined);
  assert.equal(cameFrom({ tag: 'ms-<script>' }).tag, undefined);
  const sf = cameFrom({ tag: 'sf-for' });
  assert.equal(sf.src, 'family'); assert.equal(sf.label, '패밀리 · 소셜팩토리');
  const naver = cameFrom({ ref: 'https://search.naver.com/x', tag: 'sf-for' });
  assert.equal(naver.src, 'naver'); assert.equal(naver.tag, 'sf-for');
  assert.equal(cameFrom({}).tag, undefined);
});

test('브라우저: ?ref= 꼬리표를 30일 보관하고 사이트 안 배너는 처음 들어온 경로를 지키며 꼬리표만 바꿈', () => {
  const src = read('assets/js/site.js');
  const start = src.indexOf("  var SRC_KEY='ms_src'"), end = src.indexOf('  /* ---------- 방문 통계');
  const run = (search, referrer, store) => {
    const ctx = { URLSearchParams, URL, Date, JSON, localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, location: { search, hostname: 'megaspot.kr', pathname: '/univ/' }, document: { referrer } };
    vm.createContext(ctx); vm.runInContext(src.slice(start, end) + ';this.refTag=refTag;', ctx); return ctx;
  };
  const store = {};
  run('?ref=sf-for', 'https://socialfactory.co.kr/for/', store);
  assert.equal(JSON.parse(store.ms_src).tag, 'sf-for');
  const c = run('?ref=ms-home', 'https://megaspot.kr/', store);
  const v = JSON.parse(store.ms_src);
  assert.equal(v.tag, 'ms-home'); assert.equal(v.ref, 'https://socialfactory.co.kr/for/');
  assert.equal(c.refTag(), 'ms-home');
  run('?ref=bad', 'https://megaspot.kr/', store);
  assert.equal(JSON.parse(store.ms_src).tag, 'ms-home');
});

test('접수: 안내 화면 양식 내용이 꼬리표와 함께 문의함에 저장됨', async t => {
  const f = fixture(); t.after(() => f.db.close());
  const body = { inquiry_type: 'event', space_id: 'megaspot-gundae-2', org: '가상대학교 총학생회', name: '가상 담당자', phone: '010-0000-0000', headcount: 250, date: '',
    agree_privacy: true, contact_pref: 'kakao', source: '/univ/', came_from: { tag: 'sf-for' }, message: '대학(원)생 단체 할인 문의 · 공간: 건대 2호' };
  const res = await inquire({ request: new Request('https://local.test/api/inquiry', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env: f.env });
  const out = await res.json(); assert.equal(res.status, 200, JSON.stringify(out));
  const row = f.db.prepare('SELECT * FROM inquiries WHERE ref = ?').get(out.ref), d = JSON.parse(row.data);
  assert.equal(row.space_id, 'megaspot-gundae-2'); assert.equal(row.headcount, 250);
  assert.equal(d.org, '가상대학교 총학생회'); assert.equal(d.source, '/univ/');
  assert.equal(d.came_from.tag, 'sf-for'); assert.equal(d.came_from.label, '패밀리 · 소셜팩토리');
});

test('홈 안내 창은 첫 화면을 보여 준 뒤 뜨고, 여는 순간 안쪽이 스크롤되지 않는다', () => {
  const js = readFileSync(new URL('../assets/js/univ-sheet.js', import.meta.url), 'utf8');
  const delay = Number(js.match(/setTimeout\(open, (\d+)\)/)?.[1]);
  assert.ok(delay >= 300 && delay <= 1000, '진입 뒤 1초 안에 뜬다');
  const place = js.indexOf("st.transform='none'"), show = js.indexOf('d.showModal();');
  assert.ok(place >= 0 && place < show, '판을 제자리에 둔 채로 창을 연다');
});
