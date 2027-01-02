// 행사 사례 (/events/ · 2026-12-02 · 2027-01-02 행사마다 대표 사진 한 장으로 개편)
//  · tools/events/build.mjs 결과물이 저장소와 같다 (행사 사례 화면 · 첫 화면 띠 · sitemap · rss · llms.txt)
//  · 지난 행사만 나오고, 목록에는 행사마다 대표 사진 한 장만 있고, 행사마다 사진 창이 있다
//  · 기사·주최 측 게시물은 행사마다 한 장으로 묶이고, 후기·날짜·연락처·계좌·금액은 나오지 않는다
//  · 예전 개별 페이지 주소는 사진 창으로 이어진다
//   node --test tests/events.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { buildAll } from '../tools/events/build.mjs';
import { EVENTS, VENUES, TYPES, HUB, ASOF, KINDS, PINNED, STEP, NEWS_ORDER } from '../tools/events/events.mjs';
import { POSTAL_ADDRESS } from '../functions/api/_site_info.js';

const at = p => new URL('../' + p, import.meta.url), read = p => readFileSync(at(p), 'utf8');
const lds = s => [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const href = u => `href="${u.replace(/&/g, '&amp;')}"`, esc = s => s.replace(/&/g, '&amp;');
const { files } = buildAll(), hub = read('events/index.html'), main = hub.split('<main id="main">')[1].split('</main>')[0];
const isPast = e => e.done || Date.parse(`${e.date}T${e.end || '23:59'}:00+09:00`) < Date.parse(ASOF + 'T00:00:00+09:00');
const past = EVENTS.filter(isPast), dialog = slug => main.split(`<dialog class="ev-dialog" id="e-${slug}"`)[1].split('</dialog>')[0];
const OLD = ['air-year-end-party-2026', 'gsis-winter-gala-2026', 'gwangjin-jci-inauguration-2026', 'gwangjin-solo-christmas-2026', 'hanatour-global-mingling-time-2026', 'new-year-party-2026', 'rocky-fanmeeting-2026', 'shadowverse-wgp-viewing-2026', 'the-table-2026'];

test('생성 결과가 저장소와 같다 (node tools/events/build.mjs)', () => {
  const stale = Object.entries(files).filter(([f, body]) => !existsSync(at(f)) || read(f) !== body).map(([f]) => f);
  assert.deepEqual(stale, [], '다시 만들어 주세요: node tools/events/build.mjs');
  assert.ok(files['events/index.html']);
});

test('행사 자료: 호점·유형·날짜·출처·공간 활용 한 줄이 있고 두 호점에 행사가 있다', () => {
  assert.ok(EVENTS.length >= 8);
  const slugs = new Set();
  for (const e of EVENTS) {
    assert.ok(!slugs.has(e.slug), e.slug + ' 중복'); slugs.add(e.slug);
    assert.ok(VENUES[e.venue] && TYPES[e.type], e.slug); assert.match(e.date, /^\d{4}-\d\d-\d\d$/);
    assert.ok(e.title && e.name && e.host && e.summary.length >= 30 && e.use.length >= 15, e.slug + ' 기본 내용');
    assert.ok((e.sources.length || e.private) && e.sources.every(s => /^https:\/\//.test(s.url) && ['press', 'host'].includes(s.kind) && s.where), e.slug + ' 출처');
  }
  for (const k of Object.keys(VENUES)) assert.ok(past.some(e => e.venue === k), k + ' 행사');
});

test('행사 사례 화면: 제목·필터·구조화 데이터가 있고 뺀 구간은 없다', () => {
  assert.ok(hub.includes(`<title>${esc(HUB.title)}</title>`));
  assert.match(hub, /<link rel="canonical" href="https:\/\/megaspot\.kr\/events\/">/);
  assert.match(hub, /<meta name="robots" content="index,follow/);
  assert.equal((main.match(/<h1/g) || []).length, 1); assert.ok(main.includes(`>${HUB.h1}</h1>`));
  assert.deepEqual([...main.matchAll(/data-ev-hall-btn="(\w+)" aria-pressed="(\w+)">([^<]+)</g)].map(m => m.slice(1)), [['all', 'true', '전체'], ['g1', 'false', '건대 1호점'], ['g2', 'false', '건대 2호점']]);
  assert.doesNotMatch(main, /다가오는|곧 열릴|후기|자주 묻는 질문|당일 흐름|이런 행사가 열립니다|두 공간|모자이크|가림 처리/);
  const g = lds(hub)[0]['@graph'], list = g.find(x => x['@type'] === 'CollectionPage').mainEntity.itemListElement.map(x => x.item);
  assert.ok(!g.some(x => x['@type'] === 'FAQPage'));
  assert.equal(list.length, past.filter(e => !e.undated).length);
  for (const e of past.filter(x => x.undated)) assert.ok(read('llms.txt').includes(`- 메가스팟 ${VENUES[e.venue].label} · ${e.title}`), e.slug + ' 은 달을 적지 않는다');
  for (const ev of list) { assert.match(ev.startDate, /^\d{4}-\d\d$/); assert.equal(ev.endDate, undefined); assert.deepEqual(ev.location.address, POSTAL_ADDRESS); assert.match(ev.location.name, /^메가스팟 건대 [12]호$/); }
  assert.match(hub, /\/assets\/js\/pages\/events\.js\?v=[0-9a-f]{12}" defer><\/script>/);
});

test('행사 목록: 행사마다 대표 사진 한 장, 맨 앞 행사 다음은 최신순, 유형마다 필터가 있다', () => {
  const tiles = [...main.split('<ul class="ev-list"')[1].split('</ul>')[0].matchAll(/<li class="([^"]+)" data-ev-hall="(\w+)" data-ev-kind="(\w+)"><a href="#e-([^"]+)"/g)].map(m => m.slice(1));
  const shown = past.filter(e => e.photos?.length || e.videos || e.listed), slugs = tiles.map(t => t[3]);
  assert.deepEqual([...slugs].sort(), shown.map(e => e.slug).sort());
  assert.deepEqual(slugs.slice(0, PINNED.length), PINNED);
  const dates = slugs.slice(PINNED.length).map(s => shown.find(e => e.slug === s).date);
  assert.deepEqual(dates, [...dates].sort().reverse());
  tiles.forEach(([cls, hall, kind, slug], i) => {
    const e = shown.find(x => x.slug === slug);
    assert.equal(hall, e.venue); assert.ok(KINDS[kind].types.includes(e.type), slug);
    assert.equal(/\bbig\b/.test(cls), i === 0); assert.equal(/is-more/.test(cls), i >= STEP);
    assert.ok(main.includes(`data-ev-kind-btn="${kind}"`), kind);
  });
  for (const t of Object.keys(TYPES)) assert.equal(Object.values(KINDS).filter(k => k.types.includes(t)).length, 1, t);
  assert.equal(STEP % 3, 0); for (const v of Object.keys(VENUES)) assert.ok(PINNED.some(p => shown.find(e => e.slug === p)?.venue === v), v);
  for (const m of main.matchAll(/(?:src|href|poster|data-ev-photo)="(\/assets\/img\/events\/[^"]+)"/g)) assert.ok(existsSync(new URL('..' + m[1], import.meta.url)), m[1]);
});

test('행사마다 사진 창이 있고 사진·영상·출처가 묶여 있다', () => {
  for (const e of past) {
    const d = dialog(e.slug);
    assert.ok(d.includes(`>${esc(e.title)}</h2>`) && d.includes(esc(e.use)) && d.includes(`href="${VENUES[e.venue].path}"`), e.slug);
    for (const s of e.sources) assert.ok(d.includes(href(s.url)), e.slug + ' → ' + s.url);
    for (const g of e.photos || []) assert.ok(d.includes(`photo-${String(g.n).padStart(2, '0')}.webp" data-event-photo`), e.slug + ' ' + g.n);
    for (const v of e.videos || []) assert.ok(d.includes(`<source src="${v.src}" type="video/mp4">`), v.src);
  }
  assert.equal((dialog('new-year-party-2026').match(/<video controls playsinline muted preload="none"/g) || []).length, 4);
  assert.doesNotMatch(main, /(사진|영상) 출처/);   // 화면에는 적지 않고 events.mjs 의 credit 에만 남긴다 (2027-01-02 운영자 결정)
  for (const m of main.matchAll(/data-ev-open="([^"]+)"/g)) assert.ok(main.includes(`<dialog class="ev-dialog" id="e-${m[1]}"`), m[1]);
});

test('기사와 주최 측 게시물: 행사마다 카드 한 장, 썸네일은 서로 다르다', () => {
  const block = main.split('id="news"')[1].split('</section>')[0], cards = block.split('<li class="ev-nc"').slice(1);
  assert.equal(cards.length, NEWS_ORDER.length);
  assert.deepEqual([...NEWS_ORDER].sort(), past.filter(e => e.sources.length).map(e => e.slug).sort());
  const thumbs = cards.map(c => c.match(/<img src="([^"]+)"/)[1]); assert.equal(new Set(thumbs).size, thumbs.length);
  const urls = EVENTS.flatMap(e => e.sources.map(s => s.url)); assert.equal(new Set(urls).size, urls.length);
});

test('주최 측 연락처·계좌·금액은 화면에 넣지 않는다', () => {
  assert.doesNotMatch(main.replace(/010-2384-9580|01023849580/g, ''), /01[016789][- ]?\d{3,4}[- ]?\d{4}/);
  assert.doesNotMatch(main, /예금주|입금 계좌|계좌번호|참가비|[0-9,]+\s?원\b|undefined|NaN|\$\{/);
});

test('지난 행사의 날짜·요일·시각은 어느 화면에도 나가지 않는다', () => {
  for (const [f, body] of Object.entries(files)) for (const e of past) {
    const [y, m, d] = e.date.split('-').map(Number);
    for (const re of [new RegExp(`${m}월 ${d}일`), new RegExp(`${y}\\.${String(m).padStart(2, '0')}\\.${String(d).padStart(2, '0')}`), new RegExp(`(?<!dateModified":"|<lastmod>)${e.date}`)]) assert.doesNotMatch(body, re, `${f} 에 ${e.slug} 의 날짜`);
  }
  assert.doesNotMatch(main.replace(/<[^>]+>/g, '|'), /\d{1,2}월 ?\d{1,2}일|\b\d{1,2}:\d{2}\b|[월화수목금토일]요일/);
  for (const f of ['spaces/megaspot-gundae/index.html', 'spaces/megaspot-gundae-2/index.html']) assert.doesNotMatch(read(f), /행사 현장 · \d{4}년 \d{1,2}월 \d{1,2}일/, f);
  assert.doesNotMatch(read('index.html'), /건대 [12]호점 &nbsp;·&nbsp; \d{4}\.\d\d\.\d\d/);
});

test('예전 개별 페이지는 없고, 주소는 그 행사의 사진 창으로 보낸다', () => {
  const r = read('_redirects');
  for (const s of OLD) {
    assert.ok(!existsSync(at(`events/${s}/index.html`)), s);
    assert.ok(r.includes(`/events/${s}/ /events/#e-${s} 301`) && r.includes(`/events/${s} /events/#e-${s} 301`), s);
    assert.ok(main.includes(`id="e-${s}"`), s);
  }
  for (const f of ['index.html', 'spaces/megaspot-gundae/index.html', 'spaces/megaspot-gundae-2/index.html', 'contents/fan-meeting-venue/index.html', 'sitemap.xml', 'rss.xml', 'llms.txt'])
    assert.doesNotMatch(read(f), /\/events\/[a-z0-9-]+-2026\//, f);
});

test('머리말·전체 메뉴·꼬리말·첫 화면·공간 상세·사이트맵·llms.txt 에서 행사 사례로 이어진다', () => {
  assert.match(read('tools/site-chrome/partials/header.html'), /<a class="nav-primary" href="\/events\/">행사 사례<\/a>/);
  assert.match(read('tools/site-chrome/partials/mobile-nav.html'), /<a href="\/events\/">행사 사례 /);
  assert.match(read('tools/site-chrome/partials/footer.html'), /<a href="\/events\/">행사 사례<\/a>/);
  const home = read('index.html').split('<!-- events:home:start')[1].split('<!-- events:home:end -->')[0];
  assert.ok(home.includes('href="/events/"') && home.includes('href="/events/#news"')); assert.doesNotMatch(home, /다가오는|후기/);
  for (const [k, v] of Object.entries(VENUES)) {
    // 공간 상세에는 행사 목록 없이 사진 섹션 끝의 링크 한 줄만 둔다
    const s = read(v.path.slice(1) + 'index.html'), gallery = s.slice(s.indexOf('id="event-gallery"'), s.indexOf(k === 'g1' ? 'id="layout"' : 'id="intro"'));
    assert.ok(gallery.includes(`href="/events/?hall=${k}"`), v.label);
    const shots = [...gallery.matchAll(/(?:href|src)="(\/assets\/img\/[^"]+)"/g)].map(m => m[1]);
    assert.equal((gallery.match(/data-event-photo/g) || []).length, 6, v.label + ' 대표 사진 6장'); assert.equal(new Set(shots).size, 12);
    for (const f of shots) assert.ok(existsSync(at(f.slice(1))), f);
    assert.ok(s.includes('href="#event-gallery"') && !s.includes('#events"') && !s.includes('id="events"') && !s.includes('events:venue'), v.label);
  }
  assert.match(read('cases/index.html'), /href="\/events\/"/);
  assert.ok(read('sitemap.xml').includes('<loc>https://megaspot.kr/events/</loc>') && read('rss.xml').includes('<link>https://megaspot.kr/events/</link>'));
  assert.match(read('llms.txt'), /## 행사 사례[\s\S]*\(https:\/\/megaspot\.kr\/events\/\)/);
});

test('싣지 않기로 한 행사는 어디에도 없다 (12월 4일 2호점 행사 · 세종대 포워드톤)', () => {
  assert.ok(!EVENTS.some(e => e.venue === 'g2' && e.date === '2026-12-04'));
  assert.ok(!existsSync(at('assets/img/events/instagram/campus-year-end.webp')));
  for (const f of ['events/index.html', 'index.html', 'spaces/megaspot-gundae-2/index.html', 'club/index.html', 'llms.txt', 'rss.xml', 'help/index.html'])
    assert.doesNotMatch(read(f), /campus-year-end|대학생 연말 모임|forwardthon|포워드톤|devevent\.app\/event\/detail\/3609/i, f);
});
