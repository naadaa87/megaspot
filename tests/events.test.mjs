// 메가스팟 이벤트 (/events/ · 2026-12-02, 2026-12-24 행사 포트폴리오로 개편)
//  · tools/events/build.mjs 결과물이 저장소와 같다
//  · 날짜·시각, 바깥 링크, 연락처·금액이 이벤트 화면에 나오지 않는다
//  · 사례·후기·구조화 데이터가 자료와 같고 사진 파일이 모두 있다
//  · 예전 주소(이름이 들어간 행사 기록)는 새 사례 화면으로 넘어간다
//   node --test tests/events.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { buildAll } from '../tools/events/build.mjs';
import { REFS, STORIES, REVIEWS, KNOWHOW, GROUPS, VENUES, HUB, ASOF } from '../tools/events/events.mjs';

const at = p => new URL('../' + p, import.meta.url), read = p => readFileSync(at(p), 'utf8');
const lds = s => [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const main = s => s.split('<main id="main">')[1].split('</main>')[0];
const { files } = buildAll(), pages = ['events/index.html', ...STORIES.map(s => `events/${s.slug}/index.html`)];
const between = (s, name) => s.split(`<!-- events:${name}:start`)[1].split(`<!-- events:${name}:end -->`)[0];

test('생성 결과가 저장소와 같다 (node tools/events/build.mjs)', () => {
  const stale = Object.entries(files).filter(([f, body]) => !existsSync(at(f)) || read(f) !== body).map(([f]) => f);
  assert.deepEqual(stale, [], '다시 만들어 주세요: node tools/events/build.mjs');
  for (const f of pages) assert.ok(files[f], f);
  assert.deepEqual(readdirSync(at('events'), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort(), STORIES.map(s => s.slug).sort(), '만들지 않은 행사 화면이 남아 있지 않다');
});

test('자료: 사례·묶음·호점·후기가 서로 맞는다', () => {
  assert.match(ASOF, /^\d{4}-\d\d-\d\d$/);
  assert.ok(REFS.length >= 15 && KNOWHOW.length >= 4);
  assert.equal(new Set(REFS.map(r => r.id)).size, REFS.length);
  for (const r of REFS) { assert.ok(VENUES[r.venue] && GROUPS[r.group], r.id); assert.ok(r.cover ? r.story || r.album : true, r.id + ' 사진 연결'); }
  for (const k of ['g1', 'g2']) assert.ok(REFS.some(r => r.venue === k), k);
  for (const k of Object.keys(GROUPS)) assert.ok(REFS.some(r => r.group === k), k);
  for (const v of REVIEWS) assert.ok(REFS.some(r => r.id === v.ref) && v.who && v.text, v.who);
});

test('이벤트 화면: 제목·골라 보기·카드·후기·구조화 데이터', () => {
  const s = read('events/index.html');
  assert.ok(s.includes(`<title>${HUB.title}</title>`));
  assert.match(s, /<link rel="canonical" href="https:\/\/megaspot\.kr\/events\/">/);
  for (const k of Object.keys(GROUPS)) assert.ok(s.includes(`href="#type-${k}" data-ev-filter="group:${k}"`), k);
  for (const k of ['g1', 'g2']) assert.ok(s.includes(`href="#${VENUES[k].anchor}" data-ev-filter="venue:${k}"`), k);
  for (const r of REFS) assert.ok(s.includes(`data-ev-venue="${r.venue}" data-ev-group="${r.group}" id="e-${r.id}"`), r.id);
  assert.equal((s.match(/data-ev-until=/g) || []).length, REFS.filter(r => r.until).length);
  assert.equal((s.match(/class="evp-review"/g) || []).length, REVIEWS.length);
  const g = lds(s)[0]['@graph'];
  assert.equal(g.find(x => x['@type'] === 'CollectionPage').mainEntity.itemListElement.length, REFS.length);
  assert.ok(!g.some(x => x['@type'] === 'Event'), '날짜와 주최가 필요한 Event 는 쓰지 않는다');
  assert.equal(g.find(x => x['@type'] === 'FAQPage').mainEntity.length, HUB.faq.length);
});

test('행사 사례 화면: 흐름·공간·사진·팁이 있고 사진 파일이 모두 있다', () => {
  for (const st of STORIES) {
    const s = read(`events/${st.slug}/index.html`), v = VENUES[REFS.find(r => r.id === st.ref).venue];
    assert.ok(s.includes(`<link rel="canonical" href="https://megaspot.kr/events/${st.slug}/">`));
    for (const id of ['flow', 'space', 'photos', 'tips']) assert.ok(s.includes(`id="${id}"`), st.slug + ' #' + id);
    assert.ok(s.includes(`href="${v.path}#estimate"`) && s.includes('href="/visit/"'), st.slug + ' 버튼');
  }
  for (const f of [...pages, 'index.html', 'spaces/megaspot-gundae/index.html', 'spaces/megaspot-gundae-2/index.html'])
    for (const m of read(f).matchAll(/(?:src|href|poster)="(\/assets\/img\/events\/[^"?]+)"/g)) assert.ok(existsSync(at(m[1].slice(1))), f + ' → ' + m[1]);
});

test('날짜·시각, 바깥 링크, 연락처, 금액을 싣지 않는다', () => {
  const blocks = [...pages.map(f => [f, main(read(f))]), ['첫 화면 띠', between(read('index.html'), 'home')],
    ...['megaspot-gundae', 'megaspot-gundae-2'].map(k => [k, between(read(`spaces/${k}/index.html`), 'venue')])];
  for (const [f, html] of blocks) {
    const txt = html.replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(txt, /\d{1,2}월|\d{4}년|20\d\d|\b\d{1,2}:\d{2}\b|(오전|오후) ?\d|[월화수목금토일]요일/, f + ' 날짜·시각');
    assert.doesNotMatch(txt, /01[016789][- ]?\d{3,4}[- ]?\d{4}|예금주|계좌|참가비|[0-9,]+\s?원(?![가-힣])|undefined|NaN/, f);
    for (const m of html.matchAll(/href="(https?:[^"]+)"/g)) assert.match(m[1], /^https:\/\/pf\.kakao\.com\//, f + ' 바깥 링크');
    assert.doesNotMatch(html, /assets\/img\/events\/[^"]*\d{4}/, f + ' 사진 주소에 날짜');
  }
  for (const d of ['instagram', 'news']) assert.ok(!existsSync(at('assets/img/events/' + d)), '포스터 폴더 ' + d);
});

test('삭제 요청을 받은 2호점 대학 행사는 이름을 빼고도 싣지 않는다 (2026-12-08)', () => {
  assert.ok(!REFS.some(r => r.venue === 'g2' && /대학|학과|학생/.test(r.title + r.kind + r.text)));
  for (const f of [...pages, 'index.html', 'spaces/megaspot-gundae-2/index.html', 'llms.txt', 'rss.xml', 'help/index.html']) assert.doesNotMatch(read(f), /campus-year-end|대학생 연말 모임/, f);
});

test('예전 주소는 새 화면으로 넘어가고, 메뉴·첫 화면·공간 상세·사이트맵에서 이어진다', () => {
  const rules = read('_redirects').split('\n').map(l => l.trim().split(/\s+/)).filter(x => x[2] === '301' && x[0].startsWith('/events/'));
  assert.deepEqual(rules.map(x => x[1]).sort(), STORIES.map(s => `/events/${s.slug}/`).sort());
  for (const p of ['header', 'mobile-nav', 'footer']) assert.match(read(`tools/site-chrome/partials/${p}.html`), /href="\/events\/"/);
  assert.match(between(read('index.html'), 'home'), /href="\/events\/"/);
  for (const k of ['g1', 'g2']) { const b = between(read(VENUES[k].path.slice(1) + 'index.html'), 'venue'); assert.ok(b.includes(`href="/events/#${VENUES[k].anchor}"`)); for (const r of REFS.filter(x => x.venue !== k)) assert.ok(!b.includes(`>${r.title}<`), r.id); }
  const sm = read('sitemap.xml'), llms = read('llms.txt'), rss = read('rss.xml');
  for (const p of ['/events/', ...STORIES.map(s => `/events/${s.slug}/`)]) { assert.ok(sm.includes(`<loc>https://megaspot.kr${p}</loc>`)); assert.ok(llms.includes(`(https://megaspot.kr${p})`)); assert.ok(rss.includes(`<link>https://megaspot.kr${p}</link>`)); }
});
