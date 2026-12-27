#!/usr/bin/env node
// 메가스팟 이벤트(/events/) 화면 만들기 (2026-12-02)
//
//   node tools/events/build.mjs           → 이벤트 화면과 행사 기록, 다른 화면에 넣는 구간을 다시 만듭니다
//   node tools/events/build.mjs --check   → 저장된 파일이 최신인지 확인만 합니다 (다르면 종료 코드 1 · 테스트용)
//
// 만드는 것
//  · events/index.html                    호점별 행사 소식 (다가오는 행사 · 지난 행사 · 소식·후기 · 유형 · 자주 묻는 질문)
//  · events/<slug>/index.html             story 가 있는 행사의 기록 화면
//  · index.html                           첫 화면의 '메가스팟 이벤트' 띠      (<!-- events:home:start --> … end · 행사 목록 + 후기·보도)
//  · spaces/megaspot-gundae(-2)/…         공간 상세의 '이 공간에서 열리는 행사' (<!-- events:venue:start --> … end)
//  · sitemap.xml · rss.xml · llms.txt     이벤트 구간
// 내용은 events.mjs 한 곳에 있습니다. 머리말·꼬리말은 about/index.html 에서 가져오므로
// 공통 메뉴를 고쳤다면 `node tools/site-chrome/build.mjs` 를 먼저 돌린 뒤 이 도구를 돌립니다.
// 자주 묻는 질문 모음(/help/)에도 들어가므로 마지막에 `node tools/faq/build.mjs` 를 돌려 주세요.
import { publicDesign } from '../public-design.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { ASOF, VENUES, TYPES, HUB, SAME_DAY, EVENTS, INSTAGRAM_GALLERY, NEWS_GROUPS, NEWS } from './events.mjs';
import { PLACE, POSTAL_ADDRESS, VENUE_NAME } from '../../functions/api/_site_info.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = 'https://megaspot.kr';
const read = p => readFileSync(path.join(ROOT, p), 'utf8');
const has = p => existsSync(path.join(ROOT, p.replace(/^\//, '')));
const hashOf = p => createHash('sha256').update(readFileSync(path.join(ROOT, p))).digest('hex').slice(0, 12);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const text = s => String(s).replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const ld = o => JSON.stringify(o).replace(/</g, '\\u003c');
const DOW = ['일', '월', '화', '수', '목', '금', '토'];

// ---------- 날짜 ----------
const parts = d => { const [y, m, day] = d.split('-').map(Number); return { y, m, day, dow: DOW[new Date(Date.UTC(y, m - 1, day)).getUTCDay()] }; };
const plusDay = d => new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
const startIso = e => e.start ? `${e.date}T${e.start}:00+09:00` : e.date;
const endIso = e => e.end ? `${e.endNextDay ? plusDay(e.date) : e.date}T${e.end}:00+09:00` : `${e.date}T23:59:59+09:00`;
const isUpcoming = e => Date.parse(endIso(e)) >= Date.parse(ASOF + 'T00:00:00+09:00');
const dateLong = e => { const p = parts(e.date); return `${p.y}년 ${p.m}월 ${p.day}일(${p.dow})`; };
const dateShort = d => { const p = parts(d); return `${p.m}월 ${p.day}일(${p.dow})`; };
const dotDate = d => { const p = parts(d); return `${p.y}.${String(p.m).padStart(2, '0')}.${String(p.day).padStart(2, '0')}`; };
// 지난 행사는 몇 월에 열렸는지만 보입니다 (2026-12-08 결정) — 날짜·요일·시각을 화면·구조화 데이터·llms.txt 어디에도 내보내지 않습니다
const isPast = e => !isUpcoming(e);
const monthOf = d => d.slice(0, 7);                                        // 2026-11
const monthKo = d => { const p = parts(d); return `${p.y}년 ${p.m}월`; };   // 2026년 11월
const dotMonth = d => { const p = parts(d); return `${p.y}.${String(p.m).padStart(2, '0')}`; };
const EXACT = /\d{1,2}월 ?\d{1,2}일|\d{4}[.\-/] ?\d{1,2}[.\-/] ?\d{1,2}|\b\d{1,2}:\d{2}\b|\d{1,2}시(?!간)( ?\d{1,2}분)?|[월화수목금토일]요일/;
const pastFacts = e => e.facts.filter(([, v]) => !EXACT.test(text(v)));   // 마감일처럼 날짜가 든 항목은 지난 행사에서 뺍니다

// ---------- 자료 확인 ----------
const bySlug = Object.fromEntries(EVENTS.map(e => [e.slug, e]));
function pic(i) {   // { dir, n } 또는 { src, thumb } → 큰 사진·작은 사진 주소
  const o = i.src ? { src: i.src, thumb: i.thumb || i.src } : { src: `/assets/img/events/${i.dir}/photo-${String(i.n).padStart(2, '0')}.webp`, thumb: `/assets/img/events/${i.dir}/thumb-${String(i.n).padStart(2, '0')}.webp` };
  for (const p of [o.src, o.thumb]) if (!has(p)) throw new Error('사진이 없습니다: ' + p);
  return o;
}
function validate() {
  const seen = new Set();
  for (const e of EVENTS) {
    if (seen.has(e.slug)) throw new Error('slug 가 겹칩니다: ' + e.slug); seen.add(e.slug);
    if (!/^[a-z0-9-]+$/.test(e.slug)) throw new Error('slug 는 영문 소문자·숫자·-만: ' + e.slug);
    if (!VENUES[e.venue]) throw new Error(e.slug + ': 호점 값 ' + e.venue);
    if (!TYPES[e.type]) throw new Error(e.slug + ': 유형 값 ' + e.type);
    if (!/^\d{4}-\d\d-\d\d$/.test(e.date) || (e.start != null && !/^\d\d:\d\d$/.test(e.start)) || (e.end && (!e.start || !/^\d\d:\d\d$/.test(e.end)))) throw new Error(e.slug + ': 날짜·시간 형식');
    if (!e.sources || (!e.sources.length && !e.private)) throw new Error(e.slug + ': 확인한 출처가 하나는 있어야 합니다 (주최 측을 밝히지 않는 행사는 private: true)');
    for (const s of e.sources) if (!/^https:\/\//.test(s.url)) throw new Error(e.slug + ': 출처 주소 ' + s.url);
    if (e.cover) pic(e.cover);
    if (e.cardPoster) pic(e.cardPoster);
    if (e.hero) pic(e.hero);
    if (e.story) {
      if (text(e.story.title).length > 60) throw new Error(e.slug + ': 제목 60자 초과 (' + text(e.story.title).length + ')');
      if (e.story.desc.length > 160) throw new Error(e.slug + ': 설명 160자 초과 (' + e.story.desc.length + ')');
      for (const z of e.story.zones || []) pic(z.img);
      for (const g of e.story.gallery || []) pic(g);
      for (const [href] of e.story.related || []) if (!has(href + 'index.html')) throw new Error(e.slug + ': 없는 화면 ' + href);
    }
  }
  const kinds = Object.values(NEWS_GROUPS).flatMap(g => g.kinds), urls = new Set();
  for (const n of [...EVENTS.flatMap(e => e.sources), ...NEWS]) {
    if (!kinds.includes(n.kind)) throw new Error('소식 묶음(NEWS_GROUPS)에 없는 종류: ' + n.kind + ' — ' + n.url);
    if (urls.has(n.url)) throw new Error('같은 주소가 두 번 들어 있습니다: ' + n.url); urls.add(n.url);
    if (n.date && !/^\d{4}-\d\d-\d\d$/.test(n.date)) throw new Error('게시일 형식: ' + n.url);
  }
  for (const n of NEWS) if (!/^https:\/\//.test(n.url) || !/^\d{4}-\d\d-\d\d$/.test(n.order || '') || !n.about) throw new Error('NEWS 항목에는 url · order · about 이 있어야 합니다: ' + n.label);
  for (const t of Object.values(TYPES)) if (!has(t.link + 'index.html')) throw new Error('없는 화면 ' + t.link);
  for (const [, slugs] of SAME_DAY) for (const s of slugs) if (!bySlug[s]) throw new Error('같은 날 묶음에 없는 행사: ' + s);
  if (text(HUB.title).length > 60 || HUB.desc.length > 160) throw new Error('이벤트 화면 제목·설명 길이');
  // 지난 행사의 글에는 날짜·요일·시각을 쓰지 않습니다 — 행사가 지나 ASOF 를 바꿀 때 걸리면 그 문장을 '몇 월' 수준으로 고쳐 주세요
  for (const e of EVENTS.filter(isPast)) {
    const st = e.story || {}, bits = [['제목', e.title], ['요약', e.summary], ['장소 메모', e.venueNote], ['대표 사진 설명', e.cover && e.cover.alt], ['설명', st.desc], ['첫 문단', st.lead], ['한 줄 정리', st.voices],
      ...(st.table || []).map(([k, v]) => ['표 · ' + k, v]), ...(st.flow || []).map(([, h, d]) => ['흐름', h + ' ' + d]), ...(st.tips || []).map(x => ['팁', x]),
      ...(st.zones || []).map(z => ['구역', z.h + ' ' + z.p + ' ' + z.img.alt]), ...(st.gallery || []).map(g => ['사진', g.title + ' ' + g.alt]), ['안내 사진', st.notice && st.notice.alt + ' ' + st.notice.cap]];
    for (const [k, v] of bits) if (v && EXACT.test(text(v))) throw new Error(`${e.slug}: 지난 행사라 날짜·시각을 뺄 곳 — ${k}: ${text(v).match(EXACT)[0]}`);
  }
  for (const [q, a] of HUB.faq) for (const e of EVENTS.filter(isPast)) { const p = parts(e.date); if (new RegExp(`${p.m}월 ${p.day}일`).test(q + a)) throw new Error('자주 묻는 질문에 지난 행사 날짜: ' + q); }
}
const sorted = () => {
  const up = EVENTS.filter(isUpcoming).sort((a, b) => startIso(a).localeCompare(startIso(b)));
  const past = EVENTS.filter(e => !isUpcoming(e)).sort((a, b) => startIso(b).localeCompare(startIso(a)));
  return { up, past };
};
const eventUrl = e => e.story ? `/events/${e.slug}/` : `/events/#e-${e.slug}`;

// ---------- 소식·후기 ----------
// 보도는 확인된 게시일 최신순으로 두고 게시일이 없는 기사는 뒤에 모읍니다.
const groupOf = kind => Object.keys(NEWS_GROUPS).find(g => NEWS_GROUPS[g].kinds.includes(kind));
function newsAll() {
  const list = [...EVENTS.flatMap(e => e.sources.map(s => ({ ...s, event: e }))), ...NEWS.map(n => ({ ...n, event: null }))];
  return list.map((n, i) => {
    const group = groupOf(n.kind);
    const eventOrder = n.event && (group === 'notice' ? n.event.date : n.date || n.event.date);
    const order = group === 'press' ? n.date || '' : eventOrder || n.order;
    return { ...n, group, i, order };
  }).sort((a, b) => b.order.localeCompare(a.order) || a.i - b.i);
}
const instagramByUrl = new Map(INSTAGRAM_GALLERY.filter(post => post.url).map(post => [post.url, post]));
function instagramPhoto(post) {
  return post.photo || `/assets/img/events/instagram/${post.image}.webp`;
}
function newsThumbnail(n) {
  const post = instagramByUrl.get(n.url);
  if (post) return { src: instagramPhoto(post), poster: Boolean(post.image) };
  const e = n.event;
  if (e?.newsThumbnail) return e.newsThumbnail;
  if (e?.cover) return { src: pic(e.cover).thumb, poster: e.cover.poster };
  const related = e?.sources.map(s => instagramByUrl.get(s.url)).find(Boolean);
  if (related) return { src: instagramPhoto(related), poster: Boolean(related.image) };
  return { src: '/assets/img/brand/apple-touch-icon.png', mark: true };
}
function newsRow(n, preview = false, showAbout = true) {
  const e = n.event, about = e ? `${VENUES[e.venue].label} · ${e.title}` : n.about;
  const copy = `<span class="k">${esc(n.kind)}</span><span class="l">${esc(n.label)}</span><span class="w">${esc(n.where)}${n.date ? ' · ' + (e && isPast(e) ? dotMonth(n.date) : dotDate(n.date)) : ''}</span>${showAbout ? `<span class="e">${esc(about)}</span>` : ''}`;
  let details = copy;
  if (preview) {
    const { src, poster, credit, mark } = newsThumbnail(n);
    if (!src.startsWith('/assets/img/') || !has(src)) throw new Error('소식 썸네일을 찾을 수 없습니다: ' + src);
    details = `<span class="ev-news-thumb${poster ? ' is-poster' : ''}${mark ? ' is-mark' : ''}"><img src="${esc(src)}" width="126" height="87" alt="" loading="lazy" decoding="async"></span><span class="ev-news-copy">${copy}${credit ? `<span class="ev-news-credit">이미지 · ${esc(credit)}</span>` : ''}</span>`;
  }
  return `<li><a href="${esc(n.url)}" target="_blank" rel="noopener">${details}<span class="x" aria-hidden="true">↗</span></a></li>`;
}
function pickDiverse(list, n) {   // 한 행사·한 종류에 몰리지 않게 고릅니다
  const out = [], pass = key => { const seen = new Set(out.map(key)); for (const x of list) { if (out.length >= n) return; if (out.includes(x) || seen.has(key(x))) continue; seen.add(key(x)); out.push(x); } };
  const who = x => x.event?.slug || x.about || x.url;
  pass(who); pass(x => who(x) + '|' + x.kind); pass(x => x.url);
  return out.sort((a, b) => list.indexOf(a) - list.indexOf(b));
}
function newsStrip(list, title) {   // 첫 화면 띠 · 공간 상세 구역에 넣는 후기·보도 몇 건
  const pick = pickDiverse(list.filter(n => n.group !== 'notice'), 4);
  if (!pick.length) return '';
  return `
      <div class="ev-band-news">
        <div class="ev-band-news-head"><h3 class="h-s">${title}</h3><a class="read-more" href="/events/#news">소식·후기 ${list.length}건 모두 보기</a></div>
        <ul class="ev-src news two">
          ${pick.map(n => newsRow(n)).join('\n          ')}
        </ul>
      </div>`;
}

// ---------- 공통 틀 ----------
function spaces() {
  const ctx = { window: {} }; vm.runInNewContext(read('assets/js/data/spaces.js'), ctx);
  return Object.fromEntries((ctx.window.MEGASPOT_SPACES || []).map(s => [s.id, s]));
}
function shell() {
  const about = read('about/index.html');
  const hs = about.indexOf('<a class="skip-link"'), he = about.indexOf('<main'), fs = about.indexOf('<footer class="site-footer">'), fe = about.indexOf('</footer>');
  if (hs < 0 || he < 0 || fs < 0 || fe < 0) throw new Error('about/index.html 에서 머리말·꼬리말을 찾지 못했습니다');
  const tail = about.slice(fe + '</footer>'.length).match(/<script defer src="https:\/\/choisijun\.com\/k1\.js"[^>]*><\/script>/);
  return { header: about.slice(hs, he).trimEnd(), footer: about.slice(fs, fe + '</footer>'.length), stats: tail ? tail[0] : '',
    naver: (about.match(/<meta name="naver-site-verification" content="[^"]*">/) || [''])[0] };
}
const V = () => ({ site: hashOf('assets/css/site.css'), ev: hashOf('assets/css/events.css'), gal: hashOf('assets/css/event-gallery.css'), mvCss: hashOf('assets/css/mobile-viewport.css'),
  mvJs: hashOf('assets/js/mobile-viewport.js'), siteJs: hashOf('assets/js/site.js'), galJs: hashOf('assets/js/event-gallery.js'), evJs: hashOf('assets/js/pages/events.js') });

function page(S, o) {
  const url = SITE + o.path, v = V(), image = SITE + (o.image || '/assets/img/brand/og-megaspot.jpg');
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.desc)}">
<meta name="keywords" content="${esc(o.keywords)}">
<meta name="author" content="메가스팟 MEGASPOT">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta name="NaverBot" content="All">
<meta name="Yeti" content="All">
<meta name="theme-color" content="#F1EFEB">
<meta name="geo.region" content="KR-11">
<meta name="geo.placename" content="서울특별시 광진구 화양동">
<meta name="geo.position" content="${PLACE.geo.latitude};${PLACE.geo.longitude}">
<meta name="ICBM" content="${PLACE.geo.latitude}, ${PLACE.geo.longitude}">
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="메가스팟 안내 페이지 RSS" href="${SITE}/rss.xml">
<meta property="og:type" content="${o.article ? 'article' : 'website'}">
<meta property="og:site_name" content="메가스팟 MEGASPOT">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(o.og)}">
<meta property="og:description" content="${esc(o.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:alt" content="${esc(o.imageAlt || '메가스팟 — 큰 모임에 맞는 공간을 찾다')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(o.og)}">
<meta name="twitter:description" content="${esc(o.desc)}">
<meta name="twitter:image" content="${image}">
${S.naver}
<link rel="icon" href="/assets/img/brand/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/img/brand/apple-touch-icon.png">
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Black+Han+Sans&display=swap" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Black+Han+Sans&display=swap"></noscript>
<link rel="stylesheet" href="/assets/css/site.css?v=${v.site}">
<link rel="stylesheet" href="/assets/css/events.css?v=${v.ev}">
${o.gallery ? `<link rel="stylesheet" href="/assets/css/event-gallery.css?v=${v.gal}">\n` : ''}<script type="application/ld+json">${ld({ '@context': 'https://schema.org', '@graph': o.graph })}</script>

<link rel="stylesheet" href="/assets/css/mobile-viewport.css?v=${v.mvCss}">
<script src="/assets/js/mobile-viewport.js?v=${v.mvJs}" defer></script>
</head>
<body class="${o.bodyClass}">
${S.header}
<main id="main">
${o.main.trim()}
</main>


${S.footer}
<script src="/assets/js/site.js?v=${v.siteJs}"></script>
${o.gallery ? `<script src="/assets/js/event-gallery.js?v=${v.galJs}"></script>\n` : ''}<script src="/assets/js/pages/events.js?v=${v.evJs}" defer></script>

${S.stats}
</body>
</html>
`;
}
const crumbs = trail => `<div class="crumbs"><a href="/">홈</a>${trail.map(([n, h]) => `<span>/</span>${h ? `<a href="${h}">${esc(n)}</a>` : `<span>${esc(n)}</span>`}`).join('')}</div>`;
const crumbsLd = (url, trail) => ({ '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: trail.map(([n, h], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: SITE + h })) });

// ---------- 구조화 데이터 ----------
function eventLd(e, withId) {
  const v = VENUES[e.venue], url = SITE + eventUrl(e);
  return { '@type': 'Event', ...(withId ? { '@id': SITE + `/events/${e.slug}/#event` } : {}), name: e.title, description: e.summary, ...(isPast(e) ? { startDate: monthOf(e.date) } : { startDate: startIso(e), ...(e.end ? { endDate: endIso(e) } : {}) }),
    eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', url,
    location: { '@type': 'Place', name: VENUE_NAME[v.space], url: SITE + v.path, address: POSTAL_ADDRESS },
    organizer: { '@type': 'Organization', name: e.host },
    ...(e.cover ? { image: SITE + pic(e.cover).src } : {}) };
}

// ---------- 이벤트 화면의 카드 ----------
function attrs(e, cls) {
  if (isPast(e)) return `class="${cls}" data-ev-item data-ev-venue="${e.venue}" data-ev-start="${monthOf(e.date)}" data-ev-end="${monthOf(e.date)}" data-ev-state="past"`;
  return `class="${cls} is-upcoming" data-ev-item data-ev-venue="${e.venue}" data-ev-start="${startIso(e)}" data-ev-end="${endIso(e)}" data-ev-state="upcoming"`;
}
function sourceLinks(e, max) {   // 카드에는 종류·매체가 다른 출처를 하나씩만
  const seen = new Set(), pick = e.sources.filter(s => { const k = s.kind + '|' + s.where; if (seen.has(k)) return false; seen.add(k); return true; });
  return pick.slice(0, max).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener"><b>${esc(s.kind)}</b><small>${esc(s.where)}</small><span aria-hidden="true">↗</span></a>`).join('');
}
function card(e) {
  const p = parts(e.date), v = VENUES[e.venue], t = TYPES[e.type];
  const image = e.cardPoster || e.cover;
  const c = image ? pic(image) : null;
  const poster = Boolean(e.cardPoster || image?.poster);
  const title = e.story ? `<a href="/events/${e.slug}/">${esc(e.title)}</a>` : esc(e.title);
  const opensImage = poster || !e.story;
  const coverLink = opensImage ? c?.src : eventUrl(e);
  const coverLabel = poster ? '포스터 크게 보기 (새 창)' : opensImage ? '사진 크게 보기 (새 창)' : '행사 기록 보기';
  const past = isPast(e);
  // 다가오는 행사도 방문한 날 지나면(events.js) 날짜·시간을 숨기고 '몇 월'만 보이게 data-ev-exact / data-ev-month 를 붙입니다
  const facts = past ? pastFacts(e).map(f => [f, '']) : [...(e.timeText ? [[['시간', e.timeText], ' data-ev-exact']] : []), ...e.facts.map(f => [f, EXACT.test(f[1]) ? ' data-ev-exact' : ''])];
  const date = past ? `<div class="ev-date is-month"><b>${p.m}월</b><small>${p.y}</small></div>`
    : `<div class="ev-date"><b data-ev-exact>${p.day}</b><span data-ev-exact>${p.m}월 · ${p.dow}</span><b class="ev-month" data-ev-month>${p.m}월</b><small>${p.y}</small></div>`;
  return `<article ${attrs(e, 'ev-card' + (c ? ' has-cover' : ''))} id="e-${e.slug}">
      ${date}${c ? `\n      <a class="ev-cover${poster ? ' is-poster' : ''}" href="${esc(coverLink)}"${opensImage ? ' target="_blank" rel="noopener"' : ''} aria-label="${esc(e.title)} ${coverLabel}"><img src="${esc(c.thumb)}" alt="${esc(image.alt)}" width="${image.width || 720}" height="${image.height || 540}" loading="lazy" decoding="async">${image.credit ? `<small class="ev-cover-credit">사진 · ${esc(image.credit)}</small>` : ''}</a>` : ''}
      <div class="ev-body">
        <div class="ev-tags"><a class="ev-tag v-${e.venue}" href="${v.path}">${v.label}</a><span class="ev-tag t">${esc(t.label)}</span><span class="ev-tag d" data-ev-dday></span></div>
        <h3>${title}</h3>
        <p class="ev-host">주최 ${esc(e.host)}</p>
        <p class="ev-sum">${esc(e.summary)}</p>
        <dl class="ev-facts">${facts.map(([[k, val], a]) => `<div${a}><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>${e.venueNote ? `\n        <p class="ev-note">${esc(e.venueNote)}</p>` : ''}
        <p class="ev-links">${e.story ? `<a class="go" href="/events/${e.slug}/">행사 기록 보기 <span aria-hidden="true">→</span></a>` : ''}${sourceLinks(e, e.story ? 2 : 3)}</p>
      </div>
    </article>`;
}

// ---------- 이벤트 화면 ----------
function renderHub(S) {
  const p = '/events/', url = SITE + p, { up, past } = sorted(), SP = spaces();
  const n = k => EVENTS.filter(e => e.venue === k).length;
  const usedTypes = Object.keys(TYPES).filter(k => EVENTS.some(e => e.type === k));
  const heroPics = EVENTS.filter(e => e.story && e.cover).slice(0, 2);
  const asof = parts(ASOF);
  const same = SAME_DAY.map(([d, slugs]) => { const evs = slugs.map(s => bySlug[s]), past = evs.every(isPast);
    return `<div class="ev-day">
        <h3>${past ? `${monthKo(d)} · 같은 날` : dateShort(d)}</h3>
        <ul>${evs.sort((a, b) => startIso(a).localeCompare(startIso(b)) || a.venue.localeCompare(b.venue)).map(e => `<li><a class="ev-tag v-${e.venue}" href="${VENUES[e.venue].path}">${VENUES[e.venue].label}</a><b><a href="${eventUrl(e)}">${esc(e.title)}</a></b>${past || !e.timeText ? '' : `<span class="when">${esc(e.timeText)}</span>`}</li>`).join('')}</ul>
      </div>`; }).join('\n      ');
  const types = usedTypes.map(k => { const t = TYPES[k], list = EVENTS.filter(e => e.type === k);
    return `<li><b>${esc(t.label)}</b><p>${esc(t.desc)}</p><small>${list.map(e => `${VENUES[e.venue].label} · ${esc(e.title)}`).join('<br>')}</small><a class="read-more" href="${t.link}">${esc(t.linkLabel)} →</a></li>`; }).join('\n      ');
  const venueCard = (k, photo, line) => { const v = VENUES[k], s = SP[v.space]; if (!s) throw new Error('공간 정보 없음: ' + v.space);
    const { src } = pic(photo);
    return `<article class="ev-venue">
        <img src="${src}" alt="${esc(photo.alt)}" width="${photo.width}" height="${photo.height}" loading="lazy" decoding="async">
        <div>
          <h3>메가스팟 ${v.label}</h3>
          <p>${s.area.pyeong}평 · 최대 ${s.capacity.max}명. ${esc(line)}${s.coverNote ? `<br><small>${esc(s.coverNote)}</small>` : ''}</p>
          <div class="row"><a class="btn btn-primary btn-sm" href="${v.path}">${v.label} 보기</a><a class="btn btn-light btn-sm" href="${v.path}#estimate">날짜·견적 확인</a><a class="btn btn-light btn-sm" href="#${v.anchor}" data-ev-jump="${k}">${v.label} 행사 ${n(k)}건</a></div>
        </div>
      </article>`; };
  const news = newsAll();
  const newsGroup = (g, max) => { const G = NEWS_GROUPS[g], list = news.filter(x => x.group === g), rest = list.slice(max);
    return `<div class="ev-news-group" id="news-${g}">
          <h3>${esc(G.label)} <small>${list.length}건</small></h3>
          <p>${esc(G.note)}</p>
          <ul class="ev-src news with-thumbnails">
            ${list.slice(0, max).map(n => newsRow(n, true)).join('\n            ')}
          </ul>${rest.length ? `
          <details class="ev-news-more">
            <summary>${esc(G.label)} ${rest.length}건 더 보기</summary>
            <ul class="ev-src news with-thumbnails">
            ${rest.map(n => newsRow(n, true)).join('\n            ')}
            </ul>
          </details>` : ''}
        </div>`; };
  const gallery = INSTAGRAM_GALLERY.map(post => {
    const { title, source, url } = post;
    const { src } = pic({ src: instagramPhoto(post) });
    if (!url) return `<li><div class="ev-instagram-card">
        <span class="ev-instagram-photo"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"></span>
        <span class="ev-instagram-caption"><strong>${esc(title)}</strong><small>${esc(source)}</small></span>
      </div></li>`;   // 주최 측을 밝히지 않는 행사는 바깥 링크 없이
    return `<li><a class="ev-instagram-card" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
        <span class="ev-instagram-photo"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"></span>
        <span class="ev-instagram-caption"><strong>${esc(title)}</strong><small>${esc(source)}</small><span class="ev-instagram-arrow" aria-hidden="true">↗</span></span>
      </a></li>`;
  }).join('\n      ');
  const main = `
<div data-ev-root>
<section class="ev-hero">
  <div class="container">
    ${crumbs([['메가스팟 이벤트']])}
    <div class="ev-hero-grid">
      <div>
        <div class="eyebrow mt-2">MEGASPOT EVENTS</div>
        <h1 class="ev-h1">${HUB.h1}</h1>
        <p class="lead">${esc(HUB.lead)}</p>
        <ul class="ev-stats" aria-label="${asof.m}월 ${asof.day}일 기준 행사 수">
          <li><b data-ev-count="upcoming">${up.length}</b>다가오는 행사</li>
          <li><b data-ev-count="past">${past.length}</b>지난 행사</li>
          <li><b>${usedTypes.length}</b>행사 유형</li>
          <li><a href="#news"><b>${news.length}</b>소식·후기</a></li>
        </ul>
        <div class="ev-hero-cta">
          <a class="btn btn-light ms-promo-link" href="/univ/?ref=ms-events">대학(원)생 단체 할인</a>
          <a class="btn btn-primary" href="/#date-first">날짜·견적 확인</a>
          <a class="btn btn-light" href="/visit/">사전답사 신청</a>
          <a class="btn btn-light" href="#instagram">인스타그램 사진 보기</a>
        </div>
      </div>
      <div class="ev-hero-photos">
        ${heroPics.map((e, i) => { const c = pic(e.cover); return `<figure><a href="/events/${e.slug}/"><img src="${c.thumb}" alt="${esc(e.cover.alt)}" width="720" height="540"${e.cover.pos ? ` style="object-position:${e.cover.pos}"` : ''}${i === 0 ? ' fetchpriority="high"' : ''}></a><figcaption><b>${VENUES[e.venue].label} · ${isPast(e) ? dotMonth(e.date) : dotDate(e.date)}</b><span>${esc(e.title)}</span></figcaption></figure>`; }).join('\n        ')}
      </div>
    </div>
  </div>
</section>

<div class="ev-tabs-bar" data-ev-top>
  <div class="container">
    <nav class="ev-tabs" data-ev-tabs aria-label="호점별로 보기">
      <a href="#all" data-ev-filter="all" aria-current="true">전체 <b data-ev-count="all">${EVENTS.length}</b></a>
      ${Object.entries(VENUES).map(([k, v]) => `<a href="#${v.anchor}" data-ev-filter="${k}">${v.label} <b data-ev-count="${k}">${n(k)}</b></a>`).join('\n      ')}
    </nav>
  </div>
</div>

<section class="section" id="upcoming" aria-labelledby="ev-upcoming-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">01</span>Upcoming</div><h2 class="h-l mt-1" id="ev-upcoming-title">다가오는 행사</h2></div><p>곧 메가스팟에서 열리는 행사입니다. 참가 신청과 문의는 각 행사의 주최 측 안내에서 확인해 주세요.</p></div>
    <div class="ev-list" data-ev-list="upcoming">
    ${up.map(card).join('\n    ')}
    </div>
    <p class="ev-empty" data-ev-empty="upcoming"${up.length ? ' hidden' : ''}>지금 공개된 예정 행사가 없습니다. 새 일정이 잡히면 이곳에 올립니다.</p>
    <p class="ev-asof">${asof.y}년 ${asof.m}월 ${asof.day}일 기준으로 정리했습니다. 일정과 참가 방법은 주최 측 사정으로 바뀔 수 있습니다.</p>
  </div>
</section>

<section class="section sec-white sec-line" id="past" aria-labelledby="ev-past-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">02</span>References</div><h2 class="h-l mt-1" id="ev-past-title">지난 행사</h2></div><p>메가스팟에서 열린 행사입니다. 행사 기록에는 당일 흐름과 공간 구성, 현장 사진을 함께 담았습니다.</p></div>
    <div class="ev-list" data-ev-list="past">
    ${past.map(card).join('\n    ')}
    </div>
    <p class="ev-empty" data-ev-empty="past"${past.length ? ' hidden' : ''}>이 호점의 지난 행사는 아직 올라오지 않았습니다.</p>
  </div>
</section>
</div>

<section class="section sec-line" id="news" aria-labelledby="ev-news-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">03</span>News &amp; reviews</div><h2 class="h-l mt-1" id="ev-news-title">온라인에 올라온 소식·후기</h2></div><p>행사 후기와 언론 보도, 주최 측 공지를 원문으로 연결했습니다. 누르면 해당 게시물이 새 창에서 열립니다.</p></div>
    <div class="ev-news">
      ${newsGroup('press', 8)}
      ${newsGroup('review', 8)}
      ${newsGroup('notice', 8)}
    </div>
    <p class="ev-asof">게시물의 내용과 사진은 각 작성자의 것입니다. 게시일은 확인한 것만 적었습니다.</p>
  </div>
</section>

<section class="section sec-white sec-line" id="instagram" aria-labelledby="ev-instagram-title">
  <div class="container">
    <div class="ev-sec-head">
      <h2 class="h-l" id="ev-instagram-title">인스타그램 행사 사진</h2>
      <p>포스터나 현장 사진을 누르면 인스타그램 원본 게시물이 열립니다.</p>
    </div>
    <ul class="ev-instagram-grid">
      ${gallery}
    </ul>
  </div>
</section>

<section class="section sec-line" id="same-day" aria-labelledby="ev-same-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">04</span>Two halls</div><h2 class="h-l mt-1" id="ev-same-title">같은 날, 두 홀에서 따로</h2></div><p>1호점과 2호점은 같은 층의 서로 다른 호실입니다. 예약도 홀도 따로여서, 같은 날 서로 다른 행사가 각자 일정대로 열립니다.</p></div>
    <div class="ev-days">
      ${same}
    </div>
  </div>
</section>

<section class="section sec-white sec-line" id="types" aria-labelledby="ev-types-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">05</span>Formats</div><h2 class="h-l mt-1" id="ev-types-title">이런 행사가 열립니다</h2></div><p>비슷한 행사를 준비하고 있다면 유형별 공간 안내에서 배치와 준비할 것을 함께 확인해 보세요.</p></div>
    <ul class="ev-types">
      ${types}
    </ul>
  </div>
</section>

<section class="section sec-line" id="venues" aria-labelledby="ev-venues-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">06</span>Venues</div><h2 class="h-l mt-1" id="ev-venues-title">행사가 열리는 두 공간</h2></div><p>두 곳 모두 서울 광진구 능동로13길 39 한아름건물 2층, 건대입구역 인근에 있습니다.</p></div>
    <div class="ev-venues">
      ${venueCard('g1', {
        src: `/assets/img/views/m/${SP[VENUES.g1.space].cover}.webp`,
        alt: '낮빛이 드는 메가스팟 건대 1호점 메인 홀', width: 960, height: 540
      }, '원목 테이블과 벽면 조명이 있는 단독 홀로, 디너와 강연, 뷰잉파티처럼 한자리에 모여 진행하는 행사가 열립니다.')}
      ${venueCard('g2', {
        src: `/assets/img/gundae2/m/${SP[VENUES.g2.space].cover}.webp`,
        alt: '메가스팟 건대 2호점 네이비 연회 세팅 시안', width: 1200, height: 900
      }, '창이 넓은 밝은 홀로, 팬미팅과 해커톤처럼 좌석이 많거나 구역을 나눠 쓰는 행사가 열립니다.')}
    </div>
  </div>
</section>

<section class="section sec-white sec-line" id="faq" aria-labelledby="ev-faq-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">07</span>FAQ</div><h2 class="h-l mt-1" id="ev-faq-title">자주 묻는 질문</h2></div></div>
    <div class="ev-faq">
      ${HUB.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n      ')}
    </div>
    <p class="ev-policy"><b>올리는 기준</b> · 메가스팟 이벤트는 주최 측이 공개한 안내와 언론 보도, 현장 기록을 바탕으로 정리합니다. 행사의 내용과 참가 신청·문의는 각 주최 측에 있고, 메가스팟은 행사 장소를 제공합니다. 올라온 내용을 고치거나 내리고 싶으시면 <a href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡 채널</a>로 알려 주세요.</p>
  </div>
</section>

<section class="section sec-line" aria-labelledby="ev-cta-title">
  <div class="container">
    <div class="ev-cta">
      <div>
        <h2 id="ev-cta-title">다음 행사는 우리 차례로</h2>
        <p>날짜와 시간, 인원을 넣으면 예상 금액이 바로 나옵니다. 공간을 먼저 보고 싶다면 사전답사 시간을 직접 골라 신청해 보세요.</p>
      </div>
      <div class="row"><a class="btn btn-primary" href="/#date-first">날짜·견적 확인</a><a class="btn btn-light" href="/visit/">사전답사 신청</a></div>
    </div>
  </div>
</section>`;
  const graph = [
    { '@type': 'CollectionPage', '@id': url + '#webpage', url, name: HUB.title, description: HUB.desc, inLanguage: 'ko', isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' }, about: { '@id': SITE + '/#org' }, breadcrumb: { '@id': url + '#breadcrumb' }, dateModified: ASOF,
      mainEntity: { '@type': 'ItemList', name: '메가스팟에서 열리는 행사', numberOfItems: EVENTS.length, itemListElement: [...up, ...past].map((e, i) => ({ '@type': 'ListItem', position: i + 1, item: eventLd(e) })) } },
    crumbsLd(url, [['홈', '/'], ['메가스팟 이벤트', p]]),
    { '@type': 'FAQPage', '@id': url + '#faq', mainEntity: HUB.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  return page(S, { path: p, title: HUB.title, desc: HUB.desc, og: HUB.og, keywords: HUB.keywords, bodyClass: 'page-events', graph, main });
}

// ---------- 행사 기록 ----------
function renderStory(S, e) {
  const st = e.story, v = VENUES[e.venue], t = TYPES[e.type], p = `/events/${e.slug}/`, url = SITE + p, c = pic(e.hero || e.cover), cAlt = (e.hero || e.cover).alt;
  const kinds = [...new Set(e.sources.map(s => s.kind))];
  const others = EVENTS.filter(o => o.slug !== e.slug).sort((a, b) => (a.venue === e.venue ? 0 : 1) - (b.venue === e.venue ? 0 : 1) || startIso(b).localeCompare(startIso(a))).slice(0, 3);
  const figs = (st.gallery || []).map(g => { const i = pic(g); return `<figure class="event-photo"><a href="${i.src}" data-event-photo data-title="${esc(g.title)}" aria-label="${esc(g.title)} 사진 크게 보기"><img src="${i.thumb}" alt="${esc(g.alt)}" width="720" height="540" loading="lazy" decoding="async"></a><figcaption>${esc(g.title)}</figcaption></figure>`; }).join('');
  let n = 0; const idx = () => String(++n).padStart(2, '0');
  const main = `
<section class="ev-story-hero">
  <div class="container">
    ${crumbs([['메가스팟 이벤트', '/events/'], [e.title]])}
    <div class="ev-tags mt-2"><a class="ev-tag v-${e.venue}" href="${v.path}">${v.label}</a><span class="ev-tag t">${esc(t.label)}</span><span class="ev-tag t">${isPast(e) ? monthKo(e.date) : `${dotDate(e.date)} ${parts(e.date).dow}요일`}</span></div>
    <h1>${esc(e.title)}</h1>
    <p class="lead">${esc(st.lead)}</p>
    <div class="ev-story-grid">
      <figure class="ev-story-photo"><img src="${c.src}" alt="${esc(cAlt)}" width="1600" height="1200" fetchpriority="high"></figure>
      <dl class="ev-table">${st.table.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${val}</dd></div>`).join('')}</dl>
    </div>
  </div>
</section>

<section class="section" id="flow" aria-labelledby="ev-flow-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">${idx()}</span>Timeline</div><h2 class="h-l mt-1" id="ev-flow-title">당일 흐름</h2></div><p>${esc(st.flowNote)}으로 ${isPast(e) ? '순서만 ' : ''}정리했습니다.</p></div>
    <ol class="ev-flow">
      ${st.flow.map(([time, h, d], i) => `<li>${isPast(e) ? `<span class="t">${String(i + 1).padStart(2, '0')}</span>` : /^\d\d:\d\d$/.test(time) ? `<time datetime="${e.date}T${time}">${time}</time>` : `<span class="t ko">${esc(time)}</span>`}<div><b>${esc(h)}</b>${d ? `<p>${esc(d)}</p>` : ''}</div></li>`).join('\n      ')}
    </ol>${st.programs ? `
    <h3 class="h-m" style="margin-top:36px">프로그램</h3>
    <p class="small" style="color:var(--ink-3);margin:6px 0 14px">${esc(st.programsNote)}</p>
    <ul class="ev-programs">${st.programs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  </div>
</section>

<section class="section sec-white sec-line" id="space" aria-labelledby="ev-space-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">${idx()}</span>Layout</div><h2 class="h-l mt-1" id="ev-space-title">공간을 이렇게 썼습니다</h2></div><p>메가스팟 ${v.label}을 구역별로 어떻게 나눠 썼는지 사진과 함께 정리했습니다.</p></div>
    <div class="ev-zones n${st.zones.length}">
      ${st.zones.map(z => { const i = pic(z.img); return `<figure class="ev-zone"><img src="${i.thumb}" alt="${esc(z.img.alt)}" width="720" height="540" loading="lazy" decoding="async"><figcaption><b>${esc(z.h)}</b><p>${esc(z.p)}</p></figcaption></figure>`; }).join('\n      ')}
    </div>${st.notice ? `
    <figure class="ev-notice"><img src="${st.notice.src}" alt="${esc(st.notice.alt)}" width="${st.notice.width}" height="${st.notice.height}" loading="lazy" decoding="async"><figcaption>${esc(st.notice.cap)}</figcaption></figure>` : ''}
  </div>
</section>

<section class="section sec-line" id="photos" aria-labelledby="ev-photos-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">${idx()}</span>Photos</div><h2 class="h-l mt-1" id="ev-photos-title">현장 사진</h2></div><p>사진을 누르면 크게 볼 수 있습니다.</p></div>
    <div data-event-gallery data-event-caption="${esc(st.galleryCaption)}">
      <div class="event-photo-grid">${figs}</div>
    </div>
    <p class="tiny mt-3" style="color:var(--ink-3)">${esc(st.galleryNote)}</p>
  </div>
</section>
${st.stories ? `
<section class="section sec-line" id="stories" aria-labelledby="ev-stories-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">${idx()}</span>Stories</div><h2 class="h-l mt-1" id="ev-stories-title">${esc(st.stories.title)}</h2></div><p>${esc(st.stories.desc)}</p></div>
    <div data-event-gallery data-event-caption="${esc(st.stories.caption)}">
      <div class="ev-stories">${st.stories.items.map(g => `<figure class="event-photo"><a href="${g.src}" data-event-photo data-title="${esc(g.title)}" aria-label="${esc(g.title)} 크게 보기"><img src="${g.thumb}" alt="${esc(g.alt)}" width="480" height="854" loading="lazy" decoding="async"></a><figcaption>${esc(g.title)}</figcaption></figure>`).join('')}</div>
    </div>
    <p class="tiny mt-3" style="color:var(--ink-3)">${esc(st.stories.note)}</p>
  </div>
</section>
` : ''}
<section class="section sec-white sec-line" id="sources" aria-labelledby="ev-src-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">${idx()}</span>Online</div><h2 class="h-l mt-1" id="ev-src-title">온라인에 올라온 소식</h2></div><p>주최 측 안내와 보도, 후기를 원문으로 연결했습니다.</p></div>
    <p class="ev-voices">${esc(st.voices)}</p>
    <ul class="ev-src with-thumbnails">
      ${kinds.flatMap(k => e.sources.filter(s => s.kind === k)).map(s => newsRow({ ...s, event: e }, true, false)).join('\n      ')}
    </ul>
  </div>
</section>

<section class="section sec-line" id="tips" aria-labelledby="ev-tips-title">
  <div class="container">
    <div class="ev-sec-head"><div><div class="eyebrow"><span class="idx">${idx()}</span>Plan yours</div><h2 class="h-l mt-1" id="ev-tips-title">비슷한 행사를 준비한다면</h2></div><p>이 행사에서 눈여겨볼 점을 준비하는 분의 입장에서 정리했습니다.</p></div>
    <ol class="ev-tips">
      ${st.tips.map(x => `<li><span>${esc(x)}</span></li>`).join('\n      ')}
    </ol>
    <div class="ev-related"><a class="btn btn-primary" href="${v.path}#estimate">${v.label} 날짜·견적 확인</a><a class="btn btn-light" href="/visit/">사전답사 신청</a>${st.related.map(([h, l]) => `<a class="btn btn-light" href="${h}">${esc(l)}</a>`).join('')}</div>
  </div>
</section>

<section class="section sec-white sec-line" aria-labelledby="ev-more-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-m" id="ev-more-title">메가스팟의 다른 행사</h2></div><a class="read-more" href="/events/">메가스팟 이벤트 모두 보기 →</a></div>
    <div class="ev-more">
      ${others.map(o => `<a href="${eventUrl(o)}"><small>${VENUES[o.venue].label} · ${isPast(o) ? monthKo(o.date) : dateShort(o.date)}</small><b>${esc(o.title)}</b></a>`).join('\n      ')}
    </div>
    <p class="ev-policy">행사의 내용과 주장은 주최 측의 것이며, 메가스팟은 행사 장소를 제공했습니다. 이 글은 주최 측이 공개한 안내와 현장 기록을 바탕으로 정리했습니다. 고치거나 내릴 내용이 있으면 <a href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡 채널</a>로 알려 주세요.</p>
  </div>
</section>`;
  const graph = [
    { '@type': 'WebPage', '@id': url + '#webpage', url, name: st.title, description: st.desc, inLanguage: 'ko', isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' }, breadcrumb: { '@id': url + '#breadcrumb' },
      primaryImageOfPage: SITE + c.src, dateModified: ASOF, mainEntity: { '@id': url + '#event' } },
    { ...eventLd(e, true), url },
    crumbsLd(url, [['홈', '/'], ['메가스팟 이벤트', '/events/'], [e.title, p]]),
  ];
  return page(S, { path: p, title: st.title, desc: st.desc, og: st.og, keywords: `${e.title}, 메가스팟 ${v.label}, 메가스팟 이벤트, ${t.label}, 건대 행사장`, bodyClass: 'page-events page-event-story', graph, main, gallery: true, article: true, image: c.src, imageAlt: cAlt });
}

// ---------- 다른 화면에 넣는 구간 ----------
function row(e, showVenue) {
  const p = parts(e.date), v = VENUES[e.venue], past = isPast(e);
  const dt = past ? `<span class="dt is-month"><b>${p.m}월</b><span>${p.y}</span></span>` : `<span class="dt"><b data-ev-exact>${p.day}</b><span data-ev-exact>${p.m}월 · ${p.dow}</span><b class="ev-month" data-ev-month>${p.m}월</b></span>`;
  return `<li ${attrs(e, 'ev-row')}><a href="${eventUrl(e)}">${dt}<span class="ti">${esc(e.title)}</span><span class="me">${showVenue ? `<span class="ev-tag v-${e.venue}">${v.label}</span>` : ''}<span>${esc(TYPES[e.type].label)}</span>${past || !e.start ? '' : `<span data-ev-exact>${esc(e.start)}</span>`}</span><span class="ar" aria-hidden="true">→</span></a></li>`;
}
function lists(events, showVenue, maxUp, maxPast) {
  const up = events.filter(isUpcoming).sort((a, b) => startIso(a).localeCompare(startIso(b))), past = events.filter(e => !isUpcoming(e)).sort((a, b) => startIso(b).localeCompare(startIso(a)));
  const one = (k, label, list, max) => `<div data-ev-wrap="${k}"${list.length ? '' : ' hidden'}>
        <h3 class="h-s" style="margin:0 0 10px">${label}</h3>
        <ul class="ev-rows two" data-ev-list="${k}" data-ev-max="${max}">${list.map((e, i) => row(e, showVenue).replace('<li ', i >= max ? '<li hidden ' : '<li ')).join('')}</ul>
      </div>`;
  return `${one('upcoming', '다가오는 행사', up, maxUp)}
      ${one('past', '지난 행사', past, maxPast).replace('<div data-ev-wrap="past"', '<div style="margin-top:22px" data-ev-wrap="past"')}`;
}
function homeBlock() {
  return `<section class="ev-band" id="events" aria-labelledby="home-events-title" data-ev-root>
  <div class="container">
    <div class="ev-band-head">
      <div>
        <div class="eyebrow">MEGASPOT EVENTS</div>
        <h2 id="home-events-title">메가스팟에서 열리는 행사</h2>
        <p>팬미팅과 네트워킹 디너, 뷰잉파티, 해커톤까지. 건대 1호점과 2호점에서 열렸거나 곧 열릴 행사를 모았습니다.</p>
      </div>
      <a class="btn btn-light" href="/events/">메가스팟 이벤트 모두 보기 <span class="arrow">→</span></a>
    </div>
      ${lists(EVENTS, true, 4, 4)}${newsStrip(newsAll(), '온라인에 올라온 후기·보도')}
  </div>
</section>`;
}
function venueBlock(k) {
  const v = VENUES[k], list = EVENTS.filter(e => e.venue === k);
  return `<section class="ev-band white" id="events" aria-labelledby="venue-events-title" data-ev-root>
  <div class="container">
    <div class="ev-band-head">
      <div>
        <div class="eyebrow">MEGASPOT EVENTS</div>
        <h2 id="venue-events-title">${v.label}에서 열리는 행사</h2>
        <p>이 공간에서 열렸거나 곧 열릴 행사입니다. 어떤 행사가 어떤 구성으로 열리는지 참고해 보세요.</p>
      </div>
      <a class="btn btn-light" href="/events/#${v.anchor}">${v.label} 행사 모두 보기 <span class="arrow">→</span></a>
    </div>
      ${lists(list, false, 4, 4)}${newsStrip(newsAll().filter(n => n.event && n.event.venue === k), `${v.label} 행사의 후기·보도`)}
  </div>
</section>`;
}
const MARK = name => [`<!-- events:${name}:start · tools/events/build.mjs 가 만드는 구간입니다. 손으로 고치지 마세요 -->`, `<!-- events:${name}:end -->`];
function patch(src, name, body, anchor, after, file) {
  const [a, b] = MARK(name), re = new RegExp(`<!-- events:${name}:start[^>]*-->[\\s\\S]*?<!-- events:${name}:end -->`);
  const next = `${a}\n${body}\n${b}`;
  if (re.test(src)) return src.replace(re, () => next);
  const i = src.indexOf(anchor); if (i < 0) throw new Error(`${file}: 넣을 자리를 찾지 못했습니다 — ${anchor}`);
  return after ? src.slice(0, i + anchor.length) + '\n\n' + next + src.slice(i + anchor.length) : src.slice(0, i) + next + '\n\n' + src.slice(i);
}
function withAssets(html) {
  const v = V(), css = `<link rel="stylesheet" href="/assets/css/events.css?v=${v.ev}">`, js = `<script src="/assets/js/pages/events.js?v=${v.evJs}" defer></script>`;
  html = /<link rel="stylesheet" href="\/assets\/css\/events\.css\?v=[^"]+">/.test(html) ? html.replace(/<link rel="stylesheet" href="\/assets\/css\/events\.css\?v=[^"]+">/, css) : html.replace('</head>', css + '\n</head>');
  html = /<script src="\/assets\/js\/pages\/events\.js\?v=[^"]+" defer><\/script>/.test(html) ? html.replace(/<script src="\/assets\/js\/pages\/events\.js\?v=[^"]+" defer><\/script>/, js) : html.replace('</body>', js + '\n</body>');
  return html;
}

// ---------- sitemap · rss · llms.txt ----------
function feedBlock(src, body, before, indent) {
  const re = /[ \t]*<!-- events:start[^>]*-->[\s\S]*?<!-- events:end -->\n?/;
  const next = `${indent}<!-- events:start · tools/events/build.mjs 가 만드는 구간입니다. 손으로 고치지 마세요 -->\n${body}\n${indent}<!-- events:end -->\n`;
  if (re.test(src)) return src.replace(re, () => next);
  const i = src.lastIndexOf(before); if (i < 0) throw new Error(before + ' 를 찾지 못했습니다');
  return src.slice(0, i) + next + src.slice(i);
}
const rfc822 = d => { const t = new Date(d + 'T09:00:00+09:00'), k = new Date(t.getTime() + 9 * 3600e3); return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][k.getUTCDay()]}, ${String(k.getUTCDate()).padStart(2, '0')} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][k.getUTCMonth()]} ${k.getUTCFullYear()} 09:00:00 +0900`; };
function feeds() {
  const stories = EVENTS.filter(e => e.story);
  const pages = [{ path: '/events/', title: HUB.title, desc: HUB.desc, pri: '0.8', freq: 'weekly', img: null }, ...stories.map(e => ({ path: `/events/${e.slug}/`, title: e.story.title, desc: e.story.desc, pri: '0.7', freq: 'monthly', img: [pic(e.cover).src, `메가스팟 ${VENUES[e.venue].label} — ${e.title}`] }))];
  const sm = pages.map(p => `  <url><loc>${SITE}${p.path}</loc><lastmod>${ASOF}</lastmod><changefreq>${p.freq}</changefreq><priority>${p.pri}</priority>${p.img ? `\n    <image:image><image:loc>${SITE}${p.img[0]}</image:loc><image:title>${esc(p.img[1])}</image:title></image:image>\n  ` : ''}</url>`).join('\n');
  const items = pages.map(p => `  <item>\n   <title>${esc(p.title)}</title>\n   <link>${SITE}${p.path}</link>\n   <guid isPermaLink="true">${SITE}${p.path}</guid>\n   <description>${esc(p.desc)}</description>\n   <pubDate>${rfc822(ASOF)}</pubDate>\n  </item>`).join('\n');
  let rss = feedBlock(read('rss.xml'), items, '</channel>', '  ');
  rss = rss.replace(/<lastBuildDate>([^<]*)<\/lastBuildDate>/, (m, d) => new Date(d).getTime() >= new Date(ASOF + 'T09:00:00+09:00').getTime() ? m : `<lastBuildDate>${rfc822(ASOF)}</lastBuildDate>`);
  const { up, past } = sorted(), news = newsAll(), line = e => `- ${isPast(e) ? monthOf(e.date) : e.date} · 메가스팟 ${VENUES[e.venue].label} · ${e.title} (주최 ${e.host})`;
  const llmsBody = `## 메가스팟 이벤트 (행사 소식)

- [메가스팟 이벤트](${SITE}/events/): 메가스팟 건대 1호점·2호점에서 열렸거나 열릴 행사 소식과 레퍼런스. 호점별로 골라 볼 수 있고, 참가 신청은 각 행사의 주최 측에서 받습니다
${stories.map(e => `- [${e.title} 행사 기록](${SITE}/events/${e.slug}/): ${isPast(e) ? monthKo(e.date) : dateLong(e)} 메가스팟 ${VENUES[e.venue].label}. 당일 흐름, 공간 구성, 현장 사진, 주최 측 안내`).join('\n')}
- [소식·후기](${SITE}/events/#news): ${Object.entries(NEWS_GROUPS).map(([g, G]) => `${G.label} ${news.filter(n => n.group === g).length}건`).join(' · ')}을 원문 링크로 정리
- 다가오는 행사 (${ASOF} 기준)
${up.map(e => '  ' + line(e)).join('\n') || '  - 공개된 예정 행사 없음'}
- 지난 행사
${past.map(e => '  ' + line(e)).join('\n')}
`;
  let llms = read('llms.txt');
  const re = /## 메가스팟 이벤트[^\n]*\n[\s\S]*?(?=\n## )/;
  if (re.test(llms)) llms = llms.replace(re, () => llmsBody);
  else { const at = llms.indexOf('## 외국어 안내'); if (at < 0) throw new Error('llms.txt 에서 넣을 자리를 찾지 못했습니다'); llms = llms.slice(0, at) + llmsBody + '\n' + llms.slice(at); }
  return { 'sitemap.xml': feedBlock(read('sitemap.xml'), sm, '</urlset>', '  '), 'rss.xml': rss, 'llms.txt': llms };
}

// ---------- 모으기 ----------
export function buildAll() {
  validate();
  const S = shell(), files = {};
  files['events/index.html'] = renderHub(S);
  for (const e of EVENTS) if (e.story) files[`events/${e.slug}/index.html`] = renderStory(S, e);
  files['index.html'] = withAssets(patch(read('index.html'), 'home', homeBlock(), '<!-- EVENT_GALLERY_START -->', false, 'index.html'));
  files['spaces/megaspot-gundae/index.html'] = withAssets(patch(read('spaces/megaspot-gundae/index.html'), 'venue', venueBlock('g1'), '<!-- VENUE_EVENT_GALLERY_END -->', true, '건대 1호 상세'));
  files['spaces/megaspot-gundae-2/index.html'] = withAssets(patch(read('spaces/megaspot-gundae-2/index.html'), 'venue', venueBlock('g2'), '<!-- ===== 공간 구조와 동선 ===== -->', false, '건대 2호 상세'));
  for (const file of Object.keys(files)) files[file] = publicDesign(file, files[file]);
  Object.assign(files, feeds());
  return { files, events: EVENTS };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'), { files } = buildAll(), stale = [];
  for (const [f, body] of Object.entries(files)) {
    const p = path.join(ROOT, f), cur = existsSync(p) ? readFileSync(p, 'utf8') : null;
    if (cur === body) continue;
    stale.push(f);
    if (!check) { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, body); }
  }
  if (check) { if (stale.length) { console.log('다시 만들어야 하는 파일:\n' + stale.join('\n') + '\n→ node tools/events/build.mjs'); process.exit(1); } console.log('이벤트 화면이 모두 최신입니다.'); }
  else console.log(stale.length ? `이벤트 화면 ${stale.length}개 파일을 고쳤습니다:\n` + stale.join('\n') : '바뀐 것이 없습니다.');
}
