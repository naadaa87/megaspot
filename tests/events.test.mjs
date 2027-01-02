// 메가스팟 이벤트 (/events/ · 2026-12-02)
//  · tools/events/build.mjs 결과물이 저장소와 같다 (이벤트 화면 · 행사 기록 · 첫 화면 띠 · 공간 상세 구역 · sitemap · rss · llms.txt)
//  · 행사마다 호점·유형·날짜·확인한 출처가 있고, 화면의 구조화 데이터가 목록과 같다
//  · 주최 측 담당자 연락처·입금 계좌 같은 정보가 화면에 들어가지 않는다
//  · 소식·후기(#news): 행사마다 적은 출처와 NEWS 가 후기·보도·공지 세 묶음으로 빠짐없이 나온다 (2026-12-05)
//  · 머리말·전체 메뉴·꼬리말·첫 화면·공간 상세에서 이벤트 화면으로 이어진다
//   node --test tests/events.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { buildAll } from '../tools/events/build.mjs';
import { EVENTS, VENUES, TYPES, HUB, ASOF, SAME_DAY, NEWS, NEWS_GROUPS } from '../tools/events/events.mjs';
import { POSTAL_ADDRESS } from '../functions/api/_site_info.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const lds = s => [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const { files } = buildAll();
const stories = EVENTS.filter(e => e.story);

test('생성 결과가 저장소와 같다 (node tools/events/build.mjs)', () => {
  const stale = Object.entries(files).filter(([f, body]) => !existsSync(new URL('../' + f, import.meta.url)) || read(f) !== body).map(([f]) => f);
  assert.deepEqual(stale, [], '다시 만들어 주세요: node tools/events/build.mjs');
  for (const f of ['events/index.html', ...stories.map(e => `events/${e.slug}/index.html`)]) assert.ok(files[f], f);
});

test('행사 목록: 호점·유형·날짜·출처가 모두 있고 두 호점에 행사가 있다', () => {
  assert.ok(EVENTS.length >= 8);
  assert.match(ASOF, /^\d{4}-\d\d-\d\d$/);
  const slugs = new Set();
  for (const e of EVENTS) {
    assert.ok(!slugs.has(e.slug), e.slug + ' 중복'); slugs.add(e.slug);
    assert.ok(VENUES[e.venue], e.slug + ' 호점'); assert.ok(TYPES[e.type], e.slug + ' 유형');
    assert.match(e.date, /^\d{4}-\d\d-\d\d$/);
    if (e.start != null) { assert.match(e.start, /^\d\d:\d\d$/); assert.ok(e.timeText, e.slug + ' 시간 안내'); }
    assert.ok(e.title && e.host && e.summary.length >= 30, e.slug + ' 기본 내용');
    assert.ok((e.sources.length >= 1 || e.private) && e.sources.every(s => /^https:\/\//.test(s.url) && s.kind && s.where), e.slug + ' 출처');
  }
  for (const k of Object.keys(VENUES)) assert.ok(EVENTS.some(e => e.venue === k), k + ' 행사');
  for (const [, pair] of SAME_DAY) { const [a, b] = pair.map(s => EVENTS.find(e => e.slug === s)); assert.equal(a.date, b.date); assert.notEqual(a.venue, b.venue); }
  // 사용자가 지정한 두 행사: 2호점 팬미팅 · 1호점 디너쇼
  assert.equal(EVENTS.find(e => e.slug === 'rocky-fanmeeting-2026').venue, 'g2');
  assert.equal(EVENTS.find(e => e.slug === 'the-table-2026').venue, 'g1');
});

test('이벤트 화면: 제목·주소·카드·구조화 데이터·질문', () => {
  const s = read('events/index.html');
  assert.ok(s.includes(`<title>${HUB.title.replace(/&/g, '&amp;')}</title>`));
  assert.match(s, /<link rel="canonical" href="https:\/\/megaspot\.kr\/events\/">/);
  assert.match(s, /<meta name="robots" content="index,follow/);
  assert.match(s, /<h1 class="ev-h1">/);
  assert.doesNotMatch(s, /data-ev-tabs|data-ev-filter|class="ev-hero-cta"|#gundae-[12]"/);   // 호점 고르기 칩과 첫 화면 버튼은 두지 않음
  for (const e of EVENTS) {
    assert.ok(s.includes(`id="e-${e.slug}"`), e.slug + ' 카드');
    const past = e.done || Date.parse(`${e.date}T${e.end || '23:59'}:00+09:00`) < Date.parse(ASOF + 'T00:00:00+09:00');
    assert.ok(s.includes(`data-ev-venue="${e.venue}" data-ev-start="${past ? e.date.slice(0, 7) : e.start ? `${e.date}T${e.start}:00+09:00` : e.date}"`), e.slug + ' 날짜 값');
    if (e.sources.length) assert.ok(s.includes(e.sources[0].url.replace(/&/g, '&amp;')), e.slug + ' 출처 링크');
  }
  const g = lds(s)[0]['@graph'], page = g.find(x => x['@type'] === 'CollectionPage'), list = page.mainEntity.itemListElement.map(x => x.item);
  assert.equal(list.length, EVENTS.length);
  for (const ev of list) { assert.equal(ev['@type'], 'Event'); assert.deepEqual(ev.location.address, POSTAL_ADDRESS); assert.match(ev.startDate, /\+09:00$|^\d{4}-\d\d(?:-\d\d)?$/); assert.match(ev.location.name, /^메가스팟 건대 [12]호$/); }
  const faq = g.find(x => x['@type'] === 'FAQPage').mainEntity;
  assert.equal(faq.length, HUB.faq.length);
  assert.equal(faq.length, (s.split('class="ev-faq"')[1].split('</section>')[0].match(/<details/g) || []).length);
  assert.match(s, /\/assets\/js\/pages\/events\.js\?v=[0-9a-f]{12}" defer><\/script>/);
});

test('하나투어 일정은 건대 1호점으로 표시하고, 지난 행사라 구조화 데이터에도 몇 월인지만 기록한다', () => {
  const hub = read('events/index.html'), event = EVENTS.find(e => e.slug === 'hanatour-global-mingling-time-2026');
  const card = hub.split(`id="e-${event.slug}"`)[1].split('</article>')[0];
  assert.match(card, /v-g1[^>]*>건대 1호점/);
  assert.doesNotMatch(card, /<dt>시간<\/dt>/);
  const page = lds(hub)[0]['@graph'].find(x => x['@type'] === 'CollectionPage');
  const entry = page.mainEntity.itemListElement.find(x => x.item.name === event.title).item;
  assert.equal(entry.startDate, '2026-12');
  assert.equal(entry.location.name, '메가스팟 건대 1호');
  assert.equal(entry.endDate, undefined);
});

test('지난 행사의 포스터는 확대하고 라키 팬미팅 현장 사진은 행사 기록으로 연결한다', () => {
  const past = files['events/index.html'].split('id="past"')[1].split('</section>')[0];
  for (const slug of ['the-table-2026', 'apex-talk-2026-11']) {
    const event = EVENTS.find(e => e.slug === slug);
    const poster = event.cardPoster || event.cover;
    const card = past.split(`id="e-${slug}"`)[1].split('</article>')[0];
    assert.ok(card.includes(`class="ev-cover is-poster" href="${poster.src}" target="_blank"`), slug);
    assert.ok(card.includes(`<img src="${poster.src}"`), slug);
    if (event.story) assert.ok(card.includes(`class="go" href="/events/${slug}/"`), slug);
  }
  const rockyCard = past.split('id="e-rocky-fanmeeting-2026"')[1].split('</article>')[0];
  assert.match(rockyCard, /class="ev-cover" href="\/events\/rocky-fanmeeting-2026\/"[^>]*><img src="\/assets\/img\/events\/2026-11-fanmeeting\/thumb-17\.webp"/);
  assert.doesNotMatch(rockyCard, /notice-poster/);
  assert.doesNotMatch(files['events/rocky-fanmeeting-2026/index.html'], /notice-poster/);
});

test('행사 기록: 흐름·공간 구성·사진·출처가 있고 사진 파일이 모두 있다', () => {
  assert.ok(stories.length >= 2);
  for (const e of stories) {
    const s = read(`events/${e.slug}/index.html`), v = VENUES[e.venue];
    assert.ok(s.includes(`<link rel="canonical" href="https://megaspot.kr/events/${e.slug}/">`), e.slug);
    for (const id of ['flow', 'space', e.story.videos ? 'videos' : 'photos', 'sources', 'tips']) assert.ok(s.includes(`id="${id}"`), e.slug + ' #' + id);
    assert.ok(s.includes(`href="${v.path}#estimate"`), e.slug + ' 견적 버튼'); assert.ok(s.includes('href="/visit/"'), e.slug + ' 답사 버튼');
    for (const src of e.sources) assert.ok(s.includes(src.url.replace(/&/g, '&amp;')), e.slug + ' → ' + src.url);
    for (const m of s.matchAll(/(?:src|href)="(\/assets\/img\/events\/[^"]+)"/g)) assert.ok(existsSync(new URL('..' + m[1], import.meta.url)), m[1]);
    const g = lds(s)[0]['@graph'], ev = g.find(x => x['@type'] === 'Event');
    assert.equal(ev.name, e.title); assert.equal(ev.organizer.name, e.host); assert.deepEqual(ev.location.address, POSTAL_ADDRESS);
    assert.ok(g.find(x => x['@type'] === 'BreadcrumbList').itemListElement.length === 3);
  }
});

test('소식·후기: 출처가 세 묶음으로 빠짐없이 나오고 첫 화면·공간 상세에도 후기·보도가 이어진다', () => {
  const s = read('events/index.html'), block = s.split('<section class="section sec-line" id="news"')[1].split('</section>')[0];
  const all = [...EVENTS.flatMap(e => e.sources), ...NEWS], kinds = Object.values(NEWS_GROUPS).flatMap(g => g.kinds);
  const link = u => `href="${u.replace(/&/g, '&amp;')}" target="_blank" rel="noopener"`;
  assert.equal(new Set(all.map(n => n.url)).size, all.length, '같은 주소가 두 번 들어 있습니다');
  for (const n of all) { assert.ok(kinds.includes(n.kind), '묶음에 없는 종류: ' + n.kind); assert.ok(block.includes(link(n.url)), n.url); }
  for (const n of NEWS) assert.ok(/^https:\/\//.test(n.url) && n.label && n.where && n.about && /^\d{4}-\d\d-\d\d$/.test(n.order), n.label);
  assert.equal((block.match(/<li>/g) || []).length, all.length, '소식 줄 수');
  const previews = [...block.matchAll(/class="ev-news-thumb[^"]*"><img src="([^"]+)"/g)];
  assert.equal(previews.length, all.length, '모든 보도·후기·공지에 썸네일이 표시된다');
  for (const [, src] of previews) assert.ok(src.startsWith('/assets/img/') && existsSync(new URL('..' + src, import.meta.url)), src);
  assert.match(block, /hanatour-mingling-2026[.]webp/);
  for (const [g, G] of Object.entries(NEWS_GROUPS)) {
    const n = all.filter(x => G.kinds.includes(x.kind)).length;
    assert.ok(n >= 1, G.label); assert.ok(block.includes(`id="news-${g}"`) && block.includes(`<h3>${G.label} <small>${n}건</small></h3>`), G.label + ' 묶음');
  }
  assert.ok(s.includes(`<a href="#news"><b>${all.length}</b>소식·후기</a>`), '맨 위 숫자');
  const strip = html => html.split('class="ev-band-news"')[1].split('</section>')[0];
  const home = strip(read('index.html').split('<!-- events:home:start')[1].split('<!-- events:home:end -->')[0]);
  assert.ok(home.includes('href="/events/#news"') && home.includes(`소식·후기 ${all.length}건 모두 보기`));
  assert.ok((home.match(/<li>/g) || []).length >= 2);
  for (const [k, v] of Object.entries(VENUES)) {
    const band = strip(read(v.path.slice(1) + 'index.html').split('<!-- events:venue:start')[1].split('<!-- events:venue:end -->')[0]);
    const mine = new Set(EVENTS.filter(e => e.venue === k).flatMap(e => e.sources.map(x => x.url.replace(/&/g, '&amp;'))));
    const shown = [...band.matchAll(/<li><a href="([^"]+)"/g)].map(m => m[1]);
    assert.ok(shown.length >= 1, v.label + ' 후기·보도'); for (const u of shown) assert.ok(mine.has(u), v.label + ' 의 행사가 아닌 소식: ' + u);
  }
  assert.match(read('llms.txt'), /\[소식·후기\]\(https:\/\/megaspot\.kr\/events\/#news\)/);
});

test('주최 측 연락처·계좌·금액은 화면에 넣지 않는다', () => {
  const own = /010-2384-9580|01023849580|010-8540-1886|01085401886/g;   // 메가스팟 상담 전화(머리말·꼬리말)
  for (const f of ['events/index.html', ...stories.map(e => `events/${e.slug}/index.html`)]) {
    const main = read(f).split('<main id="main">')[1].split('</main>')[0];
    assert.doesNotMatch(main.replace(own, ''), /01[016789][- ]?\d{3,4}[- ]?\d{4}/, f + ' 휴대폰 번호');
    assert.doesNotMatch(main, /예금주|입금 계좌|계좌번호|\d{3,4}-\d{2,6}-\d{5,}/, f + ' 계좌');
    assert.doesNotMatch(main, /참가비|[0-9,]+\s?원\b/, f + ' 금액');   // 참가비·요금은 주최 측 안내와 견적 화면에서 봅니다
    assert.doesNotMatch(main, /undefined|NaN|\$\{/, f);
  }
});

test('머리말·전체 메뉴·꼬리말·첫 화면·공간 상세·사이트맵·llms.txt 에서 이벤트 화면으로 이어진다', () => {
  assert.match(read('tools/site-chrome/partials/header.html'), /<a class="nav-primary" href="\/events\/">메가스팟 이벤트<\/a>/);
  assert.match(read('tools/site-chrome/partials/mobile-nav.html'), /<a href="\/events\/">메가스팟 이벤트 /);
  assert.match(read('tools/site-chrome/partials/footer.html'), /href="\/events\/"/);
  const home = read('index.html');
  assert.match(home, /<!-- events:home:start[\s\S]*id="events"[\s\S]*href="\/events\/"[\s\S]*<!-- events:home:end -->/);
  assert.ok(home.indexOf('<!-- events:home:end -->') < home.indexOf('<!-- EVENT_GALLERY_START -->'));
  // 첫 화면과 공간 상세 목록에는 날짜·요일·시각을 넣지 않습니다
  const homeRows = home.split('<!-- events:home:start')[1].split('<div class="ev-band-news">')[0];
  assert.doesNotMatch(homeRows, /class="dt|data-ev-exact|data-ev-month/);
  assert.doesNotMatch(homeRows.replace(/<[^>]+>/g, '|'), /\|\s*(\d{1,2}:\d{2}|\d{1,2}월[^|]{0,5}|\d{1,2})\s*\|/);
  for (const e of EVENTS) assert.ok(homeRows.includes(`<span class="ev-tag v-${e.venue}">`) && homeRows.includes(`>${e.title.replace(/&/g, '&amp;')}<`), e.slug);
  for (const [k, v] of Object.entries(VENUES)) {
    const s = read(v.path.slice(1) + 'index.html'), block = s.split('<!-- events:venue:start')[1].split('<!-- events:venue:end -->')[0];
    assert.ok(block.includes('href="/events/"'), v.label);
    assert.doesNotMatch(block.split('<div class="ev-band-news">')[0], /class="dt|data-ev-exact|data-ev-month/, v.label);
    for (const e of EVENTS) assert.equal(block.includes(`>${e.title.replace(/&/g, '&amp;')}<`), e.venue === k, v.label + ' · ' + e.slug);
    assert.match(s, /\/assets\/css\/events\.css\?v=[0-9a-f]{12}">/);
  }
  assert.match(read('cases/index.html'), /href="\/events\/"/);
  const sm = read('sitemap.xml'), llms = read('llms.txt'), rss = read('rss.xml');
  for (const p of ['/events/', ...stories.map(e => `/events/${e.slug}/`)]) {
    assert.ok(sm.includes(`<loc>https://megaspot.kr${p}</loc>`), 'sitemap ' + p);
    assert.ok(llms.includes(`(https://megaspot.kr${p})`), 'llms.txt ' + p);
    assert.ok(rss.includes(`<link>https://megaspot.kr${p}</link>`), 'rss ' + p);
  }
  assert.match(llms, /## 메가스팟 이벤트/);
});

test('삭제 요청을 받은 12월 4일 2호점 행사는 어디에도 싣지 않는다 (2026-12-08)', async () => {
  const { INSTAGRAM_GALLERY } = await import('../tools/events/events.mjs');
  assert.ok(!EVENTS.some(e => e.venue === 'g2' && e.date === '2026-12-04'), '행사 카드 없음');
  assert.ok(!INSTAGRAM_GALLERY.some(x => x.image === 'campus-year-end'), '사진 모음 없음');
  assert.ok(!existsSync(new URL('../assets/img/events/instagram/campus-year-end.webp', import.meta.url)), '사진 파일 없음');
  for (const f of ['events/index.html', 'index.html', 'spaces/megaspot-gundae-2/index.html', 'events/rocky-fanmeeting-2026/index.html', 'llms.txt', 'rss.xml', 'help/index.html'])
    assert.doesNotMatch(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), /campus-year-end|대학생 연말 모임/, f);
});

test('세종대학교에서 열리는 포워드톤은 메가스팟 행사로 표시하지 않는다', () => {
  for (const path of ['events/index.html', 'index.html', 'spaces/megaspot-gundae-2/index.html', 'events/rocky-fanmeeting-2026/index.html', 'club/index.html', 'llms.txt']) {
    assert.doesNotMatch(read(path), /forwardthon|포워드톤|devevent\.app\/event\/detail\/3609/i, path);
  }
  assert.match(read('events/index.html').split('id="past"')[1].split('</section>')[0], /id="e-shadowverse-wgp-viewing-2026"/);
});

test('행사 카드에 날짜·요일·시각이 없고, 지난 행사의 날짜는 어느 화면에도 나가지 않는다', async () => {
  const { buildAll: build } = await import('../tools/events/build.mjs');
  const { files } = build();
  const past = EVENTS.filter(e => e.done || Date.parse(`${e.end && e.endNextDay ? e.date : e.date}T${e.end || '23:59'}:00+09:00`) < Date.parse(ASOF + 'T00:00:00+09:00'));
  assert.ok(past.length >= 1);
  const day = e => { const [y, m, d] = e.date.split('-').map(Number); return [new RegExp(`${m}월 ${d}일`), new RegExp(`${y}\\.${String(m).padStart(2, '0')}\\.${String(d).padStart(2, '0')}`), new RegExp(`(?<!dateModified":"|<lastmod>)${e.date}`), new RegExp(`${e.date}T${e.start}`)]; };   // 화면 자체의 수정일·lastmod 는 행사 날짜가 아님
  for (const [f, body] of Object.entries(files)) for (const e of past) for (const re of day(e)) assert.doesNotMatch(body, re, `${f} 에 ${e.slug} 의 날짜·시각`);
  const hub = files['events/index.html'];
  for (const e of past) {
    const card = hub.split(`id="e-${e.slug}"`)[1].split('</article>')[0];
    assert.doesNotMatch(card, /<dt>시간<\/dt>/, e.slug + ' 시간 줄 없음');
  }
  // 다가오는 행사와 지난 행사 카드 모두 날짜 칸·시간·D-day 를 두지 않는다 (2026-12-29)
  for (const e of EVENTS) {
    const card = hub.split(`id="e-${e.slug}"`)[1].split('</article>')[0];
    assert.doesNotMatch(card, /class="ev-date|data-ev-exact|data-ev-month|data-ev-dday|<dt>시간<\/dt>/, e.slug);
    assert.doesNotMatch(card.replace(/<[^>]+>/g, '|'), /\d{1,2}월 ?\d{1,2}일|\d{1,2}:\d{2}|[월화수목금토일]요일/, e.slug);
  }
});

test('미리크리스마스 행사 기록: 현장 사진 4장과 무음 영상, 카드 대표 사진 (2026-12-30)', () => {
  const page = read('events/gwangjin-solo-christmas-2026/index.html'), dir = '/assets/img/events/2026-gwangjin-christmas-mosaic-v3/';
  for (const n of [1, 2, 3, 4]) assert.ok(page.includes(`href="${dir}photo-0${n}.webp" data-event-photo`), n + '번 사진');
  assert.ok(page.includes(`<source src="${dir}buffet.mp4" type="video/mp4">`));
  assert.doesNotMatch(page, /모자이크|가림 처리/);
  const card = read('events/index.html').split('id="e-gwangjin-solo-christmas-2026"')[1].split('</article>')[0];
  assert.ok(card.includes(`${dir}thumb-02.webp`) && card.includes('href="/events/gwangjin-solo-christmas-2026/"'));
});

test('새해맞이 파티 행사 기록: 현장 영상 4개와 카드 대표 사진 (2027-01-02)', () => {
  const page = read('events/new-year-party-2026/index.html'), dir = '/assets/img/events/2026-new-year-party-mosaic/';
  for (const n of ['countdown', 'dj', 'venue', 'hall']) {
    assert.ok(page.includes(`<source src="${dir}${n}.mp4" type="video/mp4">`) && page.includes(`poster="${dir}${n}-poster.webp"`), n);
  }
  assert.equal((page.match(/<video controls playsinline muted preload="none"/g) || []).length, 4);
  assert.doesNotMatch(page, /모자이크|가림 처리|id="photos"/);
  const card = read('events/index.html').split('id="e-new-year-party-2026"')[1].split('</article>')[0];
  assert.ok(card.includes(`${dir}thumb-01.webp`) && card.includes('href="/events/new-year-party-2026/"'));
  assert.match(read('events/index.html'), /data-ev-state="past" id="e-new-year-party-2026"/);
});

test("행사 기록의 '다른 행사' 목록에도 월·날짜·요일을 쓰지 않는다 (2027-01-02)", () => {
  for (const e of stories) {
    const more = read(`events/${e.slug}/index.html`).split('<div class="ev-more">')[1].split('</div>')[0];
    const labels = [...more.matchAll(/<small>([^<]*)<\/small>/g)].map(m => m[1]);
    assert.equal(labels.length, 3, e.slug);
    for (const l of labels) assert.doesNotMatch(l, /\d{1,2}월|\d{1,2}일|\([월화수목금토일]\)|요일/, e.slug + ' ' + l);
  }
});

test('지난 행사 화면: 참석자 얼굴 처리 안내 문구와 공간 상세·첫 화면의 행사 날짜를 두지 않는다 (2027-01-02)', () => {
  for (const e of stories) assert.doesNotMatch(read(`events/${e.slug}/index.html`).replace(/<[^>]+>/g, '|'), /모자이크|가림 처리|흐림 처리/, e.slug);
  for (const f of ['spaces/megaspot-gundae/index.html', 'spaces/megaspot-gundae-2/index.html']) assert.doesNotMatch(read(f), /행사 현장 · \d{4}년 \d{1,2}월 \d{1,2}일/, f);
  assert.doesNotMatch(read('index.html'), /건대 [12]호점 &nbsp;·&nbsp; \d{4}\.\d\d\.\d\d/);
});
