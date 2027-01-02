#!/usr/bin/env node
// 행사 사례(/events/) 화면 만들기 (2026-12-02 · 2027-01-02 사진 그리드로 개편)
//
//   node tools/events/build.mjs           → 행사 사례 화면과 다른 화면에 넣는 구간을 다시 만듭니다
//   node tools/events/build.mjs --check   → 저장된 파일이 최신인지 확인만 합니다 (다르면 종료 코드 1 · 테스트용)
//
// 만드는 것
//  · events/index.html                    사진 그리드(전체 · 1호점 · 2호점) · 기사와 주최 측 게시물 · 행사별 사진 창
//  · index.html                           첫 화면의 '행사 사례' 띠            (<!-- events:home:start --> … end)
//  · spaces/megaspot-gundae(-2)/…         공간 상세의 '이 공간에서 열린 행사' (<!-- events:venue:start --> … end)
//  · sitemap.xml · rss.xml · llms.txt     행사 사례 구간
// 내용은 events.mjs 한 곳에 있습니다. 머리말·꼬리말은 about/index.html 에서 가져오므로
// 공통 메뉴를 고쳤다면 `node tools/site-chrome/build.mjs` 를 먼저 돌린 뒤 이 도구를 돌립니다.
import { publicDesign } from '../public-design.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ASOF, VENUES, TYPES, HUB, GRID, MOBILE_FIRST, NEWS_ORDER, EVENTS } from './events.mjs';
import { PLACE, POSTAL_ADDRESS, VENUE_NAME } from '../../functions/api/_site_info.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = 'https://megaspot.kr';
const read = p => readFileSync(path.join(ROOT, p), 'utf8');
const has = p => existsSync(path.join(ROOT, p.replace(/^\//, '')));
const hashOf = p => createHash('sha256').update(readFileSync(path.join(ROOT, p))).digest('hex').slice(0, 12);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const text = s => String(s).replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const ld = o => JSON.stringify(o).replace(/</g, '\\u003c');

// ---------- 날짜 ----------
// 지난 행사만, 몇 월에 열렸는지까지만 내보냅니다 (2026-12-08 결정) — 날짜·요일·시각은 구조화 데이터와 llms.txt 에도 넣지 않습니다
const plusDay = d => new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
const startIso = e => e.start ? `${e.date}T${e.start}:00+09:00` : e.date;
const endIso = e => e.end ? `${e.endNextDay ? plusDay(e.date) : e.date}T${e.end}:00+09:00` : `${e.date}T23:59:59+09:00`;
const isPast = e => e.done || Date.parse(endIso(e)) < Date.parse(ASOF + 'T00:00:00+09:00');
const monthOf = d => d.slice(0, 7);   // 2026-11
const EXACT = /\d{1,2}월 ?\d{1,2}일|\d{4}[.\-/] ?\d{1,2}[.\-/] ?\d{1,2}|\b\d{1,2}:\d{2}\b|\d{1,2}시(?!간)( ?\d{1,2}분)?|[월화수목금토일]요일/;
const PAST = EVENTS.filter(isPast).sort((a, b) => startIso(b).localeCompare(startIso(a)));

// ---------- 자료 확인 ----------
const bySlug = Object.fromEntries(PAST.map(e => [e.slug, e]));
function pic(i) {   // { dir, n } 또는 { src, thumb } → 큰 사진·작은 사진 주소
  const o = i.src ? { src: i.src, thumb: i.thumb || i.src } : { src: `/assets/img/events/${i.dir}/photo-${String(i.n).padStart(2, '0')}.webp`, thumb: `/assets/img/events/${i.dir}/thumb-${String(i.n).padStart(2, '0')}.webp` };
  for (const p of [o.src, o.thumb]) if (!has(p)) throw new Error('사진이 없습니다: ' + p);
  return o;
}
function validate() {
  const seen = new Set(), urls = new Set();
  for (const e of EVENTS) {
    if (seen.has(e.slug)) throw new Error('slug 가 겹칩니다: ' + e.slug); seen.add(e.slug);
    if (!/^[a-z0-9-]+$/.test(e.slug)) throw new Error('slug 는 영문 소문자·숫자·-만: ' + e.slug);
    if (!VENUES[e.venue]) throw new Error(e.slug + ': 호점 값 ' + e.venue);
    if (!TYPES[e.type]) throw new Error(e.slug + ': 유형 값 ' + e.type);
    if (!/^\d{4}-\d\d-\d\d$/.test(e.date) || (e.start != null && !/^\d\d:\d\d$/.test(e.start)) || (e.end && (!e.start || !/^\d\d:\d\d$/.test(e.end)))) throw new Error(e.slug + ': 날짜·시간 형식');
    if (!e.name || !e.use || !e.summary || !e.cover) throw new Error(e.slug + ': name · use · summary · cover 가 있어야 합니다');
    if (!e.sources.length && !e.private) throw new Error(e.slug + ': 확인한 출처가 하나는 있어야 합니다 (출처를 싣지 않는 행사는 private: true)');
    for (const s of e.sources) {
      if (!/^https:\/\//.test(s.url) || !['press', 'host'].includes(s.kind) || !s.where || !s.label) throw new Error(e.slug + ': 출처 형식 ' + s.url);
      if (urls.has(s.url)) throw new Error('같은 주소가 두 번 들어 있습니다: ' + s.url); urls.add(s.url);
    }
    pic(e.cover);
    for (const g of e.photos || []) pic({ dir: e.dir, n: g.n });
    if ((e.photos || []).length > 1 && (e.photos.length + 3) % 4 === 1) throw new Error(e.slug + ': 사진 수를 한 장 더하거나 빼 주세요 — 사진 창 마지막 줄에 한 장만 남습니다');
    for (const x of e.videos || []) for (const f of [x.src, x.poster]) if (!has(f)) throw new Error(e.slug + ': 영상 파일이 없습니다 ' + f);
  }
  for (const e of PAST) for (const v of [e.title, e.name, e.summary, e.use, e.cover.alt, ...(e.photos || []).flatMap(g => [g.title, g.alt]), ...(e.videos || []).map(x => x.cap)])
    if (EXACT.test(text(v))) throw new Error(`${e.slug}: 지난 행사라 날짜·시각을 뺄 곳 — ${text(v)}`);
  for (const [k, g] of Object.entries(GRID)) for (const [slug, n] of [...g.first, ...g.more]) {
    const e = bySlug[slug]; if (!e) throw new Error(`사진 그리드(${k})에 없는 행사: ${slug}`);
    if (k !== 'all' && e.venue !== k) throw new Error(`사진 그리드(${k})에 다른 호점 행사: ${slug}`);
    shot(e, n);
  }
  for (const s of NEWS_ORDER) if (!bySlug[s]) throw new Error('기사 카드에 없는 행사: ' + s);
  for (const e of PAST) if (e.sources.length && !NEWS_ORDER.includes(e.slug)) throw new Error('기사 카드 순서(NEWS_ORDER)에 빠진 행사: ' + e.slug);
  if (text(HUB.title).length > 60 || HUB.desc.length > 160) throw new Error('행사 사례 화면 제목·설명 길이');
}
const eventUrl = e => `/events/#e-${e.slug}`;
function shot(e, n) {   // 그리드 한 칸의 사진 또는 영상
  if (typeof n === 'string') { const v = (e.videos || [])[Number(n.slice(1))]; if (!v) throw new Error(`${e.slug}: 없는 영상 ${n}`); return { ...pic(e.cover), alt: e.cover.alt, video: true }; }
  const g = (e.photos || []).find(x => x.n === n); if (!g) throw new Error(`${e.slug}: photos 에 없는 사진 ${n}`);
  return { ...pic({ dir: e.dir, n }), alt: g.alt };
}

// ---------- 기사·주최 측 게시물 ----------
const press = e => e.sources.filter(s => s.kind === 'press');
const host = e => e.sources.filter(s => s.kind === 'host');
const channel = s => /^Instagram/.test(s.where) ? '인스타그램' : /^X · /.test(s.where) ? 'X(옛 트위터)' : s.where.split(' · ')[0];
const out = (s, label) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
function hostByChannel(e) {   // 카드에는 채널마다 하나씩만
  const seen = new Set(); return host(e).filter(s => !seen.has(channel(s)) && seen.add(channel(s)));
}
function newsCard(e) {
  const p = press(e), h = hostByChannel(e), c = pic(e.cover), rest = p.length - 3;
  return `<li class="ev-nc" data-ev-hall="${e.venue}">
        <a class="ev-nc-ph" href="#e-${e.slug}" data-ev-open="${e.slug}" tabindex="-1" aria-hidden="true"><img src="${c.thumb}" alt="" width="96" height="96" loading="lazy" decoding="async"></a>
        <div><small>${VENUES[e.venue].label}</small><h3><a href="#e-${e.slug}" data-ev-open="${e.slug}">${esc(e.name)}</a></h3>${p.length ? `
          <p><b>기사</b>${p.slice(0, 3).map(s => out(s, s.where)).join(' · ')}${rest > 0 ? ` <a class="rest" href="#e-${e.slug}" data-ev-open="${e.slug}">외 ${rest}곳</a>` : ''}</p>` : ''}${h.length ? `
          <p><b>주최 측</b>${h.map(s => out(s, channel(s))).join(' · ')}</p>` : ''}
        </div>
      </li>`;
}
function pressStrip(list, title, href) {   // 첫 화면 띠 · 공간 상세 구역 — 행사마다 기사 한 건
  const pick = NEWS_ORDER.map(s => bySlug[s]).filter(e => list.includes(e) && press(e).length).slice(0, 4);
  if (!pick.length) return '';
  return `
      <div class="ev-band-news">
        <div class="ev-band-news-head"><h3 class="h-s">${title}</h3><a class="read-more" href="${href}">기사·게시물 모두 보기</a></div>
        <ul class="ev-src news two">
          ${pick.map(e => { const s = press(e)[0]; return `<li><a href="${esc(s.url)}" target="_blank" rel="noopener"><span class="l">${esc(s.label)}</span><span class="w">${esc(s.where)} · ${esc(e.name)}</span><span class="x" aria-hidden="true">↗</span></a></li>`; }).join('\n          ')}
        </ul>
      </div>`;
}

// ---------- 공통 틀 ----------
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
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Black+Han+Sans&display=swap">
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
function eventLd(e) {
  const v = VENUES[e.venue];
  return { '@type': 'Event', name: e.title, description: e.summary, startDate: monthOf(e.date),
    eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', url: SITE + eventUrl(e),
    location: { '@type': 'Place', name: VENUE_NAME[v.space], url: SITE + v.path, address: POSTAL_ADDRESS },
    organizer: { '@type': 'Organization', name: e.host }, image: SITE + pic(e.cover).src };
}

// ---------- 행사 사례 화면 ----------
const SIZES = { b: '(max-width:759px) 100vw, 640px', w: '(max-width:759px) 100vw, 640px', t: '(max-width:759px) 75vw, 620px', '': '(max-width:759px) 50vw, 320px' };
function tile(k, [slug, n, size], i, more) {
  const e = bySlug[slug], s = shot(e, n), cls = ['ev-tile', size, more ? 'is-more' : i >= MOBILE_FIRST ? 'is-late' : ''].filter(Boolean).join(' ');
  return `<li class="${cls}"><a href="#e-${slug}" data-ev-open="${slug}"${s.video ? '' : ` data-ev-photo="${s.src}"`}><img src="${s.thumb}" srcset="${s.thumb} 720w, ${s.src} 1600w" sizes="${SIZES[size]}" alt="${esc(s.alt)}" ${k === 'all' && !more && i < 3 ? (i ? '' : 'fetchpriority="high" ') : 'loading="lazy" '}decoding="async"><span class="ev-tile-cap"><b>${esc(e.name)}</b><small>${VENUES[e.venue].label.replace('건대 ', '')}</small></span>${s.video ? '<span class="ev-tile-play">영상</span>' : ''}</a></li>`;
}
function panel(k) {
  const g = GRID[k];
  return `<div class="ev-panel" data-ev-panel="${k}"${k === 'all' ? '' : ' hidden'}>
      <ul class="ev-bento">
        ${[...g.first.map((t, i) => tile(k, t, i, false)), ...g.more.map((t, i) => tile(k, t, i, true))].join('\n        ')}
      </ul>
      <button type="button" class="btn btn-light ev-more-btn" data-ev-more>사진 더 보기</button>
    </div>`;
}
function dialog(e) {
  const v = VENUES[e.venue], photos = (e.photos || []).map(g => ({ ...pic({ dir: e.dir, n: g.n }), ...g })), solo = !photos.length && !e.videos;
  const list = solo ? [{ ...pic(e.cover), title: e.name, alt: e.cover.alt }] : photos;
  const fill = list.length > 1 ? 1 + (4 - (list.length + 3) % 4) % 4 : 0;   // 마지막 사진이 남는 칸을 채웁니다
  const p = press(e), h = host(e), duo = photos.length === 4 && e.videos?.length === 1;
  return `<dialog class="ev-dialog" id="e-${e.slug}" aria-labelledby="t-${e.slug}">
  <div class="ev-dialog-box">
    <header><div><small><a href="${v.path}">${v.label}</a> · ${esc(TYPES[e.type])}</small><h2 id="t-${e.slug}">${esc(e.title)}</h2><p>${esc(e.use)}</p></div><button type="button" class="ev-dialog-x" data-ev-close aria-label="닫기">×</button></header>${duo ? '\n    <div class="ev-duo">' : ''}${list.length ? `
    <div class="ev-photos${solo ? ' solo' : ` f${fill}`}${e.cover.poster && solo ? ' poster' : ''}" data-event-gallery data-event-caption="메가스팟 ${v.label} · ${esc(e.name)}">
      ${list.map((g, i) => `<a href="${g.src}" data-event-photo data-title="${esc(g.title)}" aria-label="${esc(g.title)} 크게 보기"><img src="${g.thumb}" srcset="${g.thumb} 720w, ${g.src} 1600w" sizes="(max-width:759px) ${i ? '50vw' : '100vw'}, ${i ? '240px' : '480px'}" alt="${esc(g.alt)}" loading="lazy" decoding="async"></a>`).join('\n      ')}
    </div>` : ''}${e.videos ? `
    <div class="ev-videos">
      ${e.videos.map(x => `<figure class="photo-video tall"><video controls playsinline muted preload="none" width="${x.width}" height="${x.height}" poster="${x.poster}" aria-label="${esc(x.cap)}"><source src="${x.src}" type="video/mp4"></video><figcaption>${esc(x.cap)}</figcaption></figure>`).join('\n      ')}
    </div>` : ''}${duo ? '\n    </div>' : ''}${p.length || h.length || e.credit ? `
    <dl class="ev-links">${p.length ? `<div><dt>기사</dt><dd>${p.map(s => out(s, s.where)).join('')}</dd></div>` : ''}${h.length ? `<div><dt>주최 측</dt><dd>${h.map(s => out(s, channel(s) + ' · ' + s.label)).join('')}</dd></div>` : ''}${e.credit ? `<div><dt>${photos.length || solo ? '사진' : '영상'} 출처</dt><dd>${e.credit.map(([n, u]) => u ? out({ url: u }, n) : `<span>${esc(n)}</span>`).join('')}</dd></div>` : ''}</dl>` : ''}
  </div>
</dialog>`;
}
function renderHub(S) {
  const p = '/events/', url = SITE + p;
  const main = `
<section class="ev-top" aria-labelledby="ev-title">
  <div class="container">
    ${crumbs([['행사 사례']])}
    <h1 id="ev-title">${esc(HUB.h1)}</h1>
    <p class="lead">${esc(HUB.lead)}</p>
    <div class="ev-filter" role="group" aria-label="호점별로 보기">
      <button type="button" data-ev-hall-btn="all" aria-pressed="true">전체</button>
      ${Object.entries(VENUES).map(([k, v]) => `<button type="button" data-ev-hall-btn="${k}" aria-pressed="false">${v.label}</button>`).join('\n      ')}
    </div>
    ${Object.keys(GRID).map(panel).join('\n    ')}
  </div>
</section>

<section class="ev-press" id="news" aria-labelledby="ev-news-title">
  <div class="container">
    <h2 id="ev-news-title">기사와 주최 측 게시물</h2>
    <ul class="ev-ncs">
      ${NEWS_ORDER.map(s => newsCard(bySlug[s])).join('\n      ')}
    </ul>
    <button type="button" class="btn btn-light ev-more-btn" data-ev-news-more>더 보기</button>
    <p class="ev-policy">사진과 게시물의 권리는 각 작성자에게 있습니다. 고치거나 내릴 내용은 <a href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡 채널</a>로 알려 주세요.</p>
  </div>
</section>

<section class="ev-end" aria-labelledby="ev-cta-title">
  <div class="container">
    <div class="ev-cta">
      <h2 id="ev-cta-title">이 공간에서 행사를 열어 보세요</h2>
      <div class="row"><a class="btn btn-primary" href="/#date-first">날짜·견적 확인</a><a class="btn btn-light" href="/visit/">사전답사 신청</a></div>
    </div>
  </div>
</section>

${PAST.map(dialog).join('\n')}`;
  const graph = [
    { '@type': 'CollectionPage', '@id': url + '#webpage', url, name: HUB.title, description: HUB.desc, inLanguage: 'ko', isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' }, about: { '@id': SITE + '/#org' }, breadcrumb: { '@id': url + '#breadcrumb' }, dateModified: ASOF,
      mainEntity: { '@type': 'ItemList', name: '메가스팟에서 열린 행사', numberOfItems: PAST.length, itemListElement: PAST.map((e, i) => ({ '@type': 'ListItem', position: i + 1, item: eventLd(e) })) } },
    crumbsLd(url, [['홈', '/'], ['행사 사례', p]]),
  ];
  const c = pic(bySlug[GRID.all.first[0][0]].cover);
  return page(S, { path: p, title: HUB.title, desc: HUB.desc, og: HUB.og, keywords: HUB.keywords, bodyClass: 'page-events', graph, main, gallery: true, image: c.src, imageAlt: HUB.h1 });
}

// ---------- 다른 화면에 넣는 구간 ----------
// 날짜·요일·시각은 넣지 않습니다. 행사명·호점·유형만 보여 줍니다
function row(e, showVenue) {
  return `<li class="ev-row"><a href="${eventUrl(e)}"><span class="ti">${esc(e.title)}</span><span class="me">${showVenue ? `<span class="ev-tag v-${e.venue}">${VENUES[e.venue].label}</span>` : ''}<span>${esc(TYPES[e.type])}</span></span><span class="ar" aria-hidden="true">→</span></a></li>`;
}
const rows = (list, showVenue) => `<ul class="ev-rows two">${list.slice(0, 4).map(e => row(e, showVenue)).join('')}</ul>`;
function band(cls, id, title, desc, href, body) {
  return `<section class="${cls}" id="events" aria-labelledby="${id}">
  <div class="container">
    <div class="ev-band-head">
      <div>
        <div class="eyebrow">EVENT CASES</div>
        <h2 id="${id}">${title}</h2>
        <p>${desc}</p>
      </div>
      <a class="btn btn-light" href="${href}">행사 사례 보기 <span class="arrow">→</span></a>
    </div>
      ${body}
  </div>
</section>`;
}
const homeBlock = () => band('ev-band', 'home-events-title', '메가스팟 행사 사례', '건대 1호점과 2호점에서 열린 행사를 현장 사진으로 살펴보세요.', '/events/',
  rows(PAST, true) + pressStrip(PAST, '언론에 소개된 행사', '/events/#news'));
function venueBlock(k) {
  const v = VENUES[k], list = PAST.filter(e => e.venue === k);
  return band('ev-band white', 'venue-events-title', `${v.label}에서 열린 행사`, '이 공간을 어떻게 꾸몄는지 현장 사진으로 살펴보세요.', `/events/?hall=${k}`,
    rows(list, false) + pressStrip(list, '언론에 소개된 행사', `/events/?hall=${k}#news`));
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
  const css = `<link rel="stylesheet" href="/assets/css/events.css?v=${V().ev}">`, re = /<link rel="stylesheet" href="\/assets\/css\/events\.css\?v=[^"]+">/;
  return re.test(html) ? html.replace(re, css) : html.replace('</head>', css + '\n</head>');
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
  const pages = [{ path: '/events/', title: HUB.title, desc: HUB.desc, pri: '0.8', freq: 'weekly', img: [pic(bySlug[GRID.all.first[0][0]].cover).src, HUB.h1] }];
  const sm = pages.map(p => `  <url><loc>${SITE}${p.path}</loc><lastmod>${ASOF}</lastmod><changefreq>${p.freq}</changefreq><priority>${p.pri}</priority>${p.img ? `\n    <image:image><image:loc>${SITE}${p.img[0]}</image:loc><image:title>${esc(p.img[1])}</image:title></image:image>\n  ` : ''}</url>`).join('\n');
  const items = pages.map(p => `  <item>\n   <title>${esc(p.title)}</title>\n   <link>${SITE}${p.path}</link>\n   <guid isPermaLink="true">${SITE}${p.path}</guid>\n   <description>${esc(p.desc)}</description>\n   <pubDate>${rfc822(ASOF)}</pubDate>\n  </item>`).join('\n');
  let rss = feedBlock(read('rss.xml'), items, '</channel>', '  ');
  rss = rss.replace(/<lastBuildDate>([^<]*)<\/lastBuildDate>/, (m, d) => new Date(d).getTime() >= new Date(ASOF + 'T09:00:00+09:00').getTime() ? m : `<lastBuildDate>${rfc822(ASOF)}</lastBuildDate>`);
  const llmsBody = `## 행사 사례

- [메가스팟 행사 사례](${SITE}/events/): 메가스팟 건대 1호점·2호점에서 열린 행사의 현장 사진과 공간을 꾸민 방식, 기사·주최 측 게시물
${PAST.map(e => `- ${monthOf(e.date)} · 메가스팟 ${VENUES[e.venue].label} · ${e.title} (주최 ${e.host}) — ${e.use}`).join('\n')}
`;
  let llms = read('llms.txt');
  const re = /## (?:메가스팟 이벤트|행사 사례)[^\n]*\n[\s\S]*?(?=\n## )/;
  if (re.test(llms)) llms = llms.replace(re, () => llmsBody);
  else { const at = llms.indexOf('## 외국어 안내'); if (at < 0) throw new Error('llms.txt 에서 넣을 자리를 찾지 못했습니다'); llms = llms.slice(0, at) + llmsBody + '\n' + llms.slice(at); }
  return { 'sitemap.xml': feedBlock(read('sitemap.xml'), sm, '</urlset>', '  '), 'rss.xml': rss, 'llms.txt': llms };
}

// ---------- 모으기 ----------
export function buildAll() {
  validate();
  const S = shell(), files = {};
  files['events/index.html'] = renderHub(S);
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
  if (check) { if (stale.length) { console.log('다시 만들어야 하는 파일:\n' + stale.join('\n') + '\n→ node tools/events/build.mjs'); process.exit(1); } console.log('행사 사례 화면이 모두 최신입니다.'); }
  else console.log(stale.length ? `행사 사례 화면 ${stale.length}개 파일을 고쳤습니다:\n` + stale.join('\n') : '바뀐 것이 없습니다.');
}
