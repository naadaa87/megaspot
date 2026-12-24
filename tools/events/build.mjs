#!/usr/bin/env node
// 메가스팟 이벤트(/events/) 화면 만들기 (2026-12-02 · 2026-12-24 행사 포트폴리오로 개편)
//
//   node tools/events/build.mjs           → 이벤트 화면과 행사 사례, 다른 화면에 넣는 구간을 다시 만듭니다
//   node tools/events/build.mjs --check   → 저장된 파일이 최신인지 확인만 합니다 (다르면 종료 코드 1 · 테스트용)
//
// 만드는 것
//  · events/index.html                    행사 포트폴리오 (사진 사례 · 그 밖의 행사 · 후기 · 준비 노하우 · 유형 · 자주 묻는 질문)
//  · events/<slug>/index.html             행사 사례 화면 (STORIES)
//  · index.html                           첫 화면의 '메가스팟 이벤트' 띠      (<!-- events:home:start --> … end)
//  · spaces/megaspot-gundae(-2)/…         공간 상세의 '이런 행사가 열렸습니다' (<!-- events:venue:start --> … end)
//  · sitemap.xml · rss.xml · llms.txt     이벤트 구간
// 내용은 events.mjs 한 곳에 있습니다. 날짜와 주최 측 이름은 싣지 않습니다. 머리말·꼬리말은 about/index.html 에서 가져오므로
// 공통 메뉴를 고쳤다면 `node tools/site-chrome/build.mjs` 를 먼저 돌린 뒤 이 도구를 돌립니다.
// 자주 묻는 질문 모음(/help/)에도 들어가므로 마지막에 `node tools/faq/build.mjs` 를 돌려 주세요.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { ASOF, VENUES, GROUPS, HUB, REFS, REVIEWS, KNOWHOW, STORIES } from './events.mjs';
import { PLACE } from '../../functions/api/_site_info.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = 'https://megaspot.kr';
const read = p => readFileSync(path.join(ROOT, p), 'utf8');
const has = p => existsSync(path.join(ROOT, p.replace(/^\//, '')));
const hashOf = p => createHash('sha256').update(readFileSync(path.join(ROOT, p))).digest('hex').slice(0, 12);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const text = s => String(s).replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const ld = o => JSON.stringify(o).replace(/</g, '\\u003c');

// ---------- 자료 확인 ----------
const REF = Object.fromEntries(REFS.map(r => [r.id, r]));
const STORY = Object.fromEntries(STORIES.map(s => [s.slug, s]));
function pic(i) {   // { dir, n, ext } → 큰 사진·작은 사진 주소
  const f = k => `/assets/img/events/${i.dir}/${k}-${String(i.n).padStart(2, '0')}.${i.ext || 'webp'}`, o = { src: f('photo'), thumb: f('thumb') };
  for (const p of [o.src, o.thumb]) if (!has(p)) throw new Error('사진이 없습니다: ' + p);
  return o;
}
// 화면에 날짜·요일·시각이나 바깥 주소가 들어가면 멈춥니다. 이름은 자동으로 가릴 수 없으니 올리기 전에 직접 확인해 주세요
const EXACT = /\d{1,2}월|\d{4}년|20\d\d|\b\d{1,2}:\d{2}\b|(오전|오후) ?\d|\d{1,2}시(?!간)|[월화수목금토일]요일|https?:|@[a-z]/;
function validate() {
  const walk = (o, at) => { if (typeof o === 'string') { const m = text(o).match(EXACT); if (m) throw new Error(`${at}: 날짜·시각이나 바깥 주소는 넣지 않습니다 — ${m[0]}`); } else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (k !== 'until') walk(v, at + '.' + k); };
  for (const [k, v] of Object.entries({ HUB, GROUPS, REFS, REVIEWS, KNOWHOW, STORIES })) walk(v, k);
  const seen = new Set();
  for (const r of REFS) {
    if (seen.has(r.id) || !/^[a-z0-9-]+$/.test(r.id)) throw new Error('id 확인: ' + r.id); seen.add(r.id);
    if (!VENUES[r.venue] || !GROUPS[r.group]) throw new Error(r.id + ': 호점·묶음 값');
    if (!r.title || !r.kind || !r.text || !r.chips.length || !r.seen.length) throw new Error(r.id + ': 빈 칸');
    if (r.until && !/^\d{4}-\d\d$/.test(r.until)) throw new Error(r.id + ': until 은 YYYY-MM');
    if (r.cover) pic(r.cover);
    if (r.story && !STORY[r.story]) throw new Error(r.id + ': 없는 사례 화면 ' + r.story);
  }
  for (const v of REVIEWS) if (!REF[v.ref]) throw new Error('후기의 행사: ' + v.ref);
  for (const s of STORIES) {
    if (!REF[s.ref] || REF[s.ref].story !== s.slug) throw new Error(s.slug + ': ref 확인');
    if (s.title.length > 60 || s.desc.length > 160) throw new Error(s.slug + ': 제목·설명 길이');
    for (const i of [...s.zones.map(z => z.img), ...s.gallery]) pic(i);
    for (const [href] of s.related) if (!has(href + 'index.html')) throw new Error(s.slug + ': 없는 화면 ' + href);
  }
  for (const g of Object.values(GROUPS)) if (!has(g.link + 'index.html')) throw new Error('없는 화면 ' + g.link);
  if (HUB.title.length > 60 || HUB.desc.length > 160) throw new Error('이벤트 화면 제목·설명 길이');
}
const refUrl = r => r.story ? `/events/${r.story}/` : `/events/#e-${r.id}`;
const withPhoto = REFS.filter(r => r.cover), textOnly = REFS.filter(r => !r.cover);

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

// ---------- 조각 ----------
const venueTag = r => r.venue === 'gd' ? `<span class="ev-tag t">${VENUES.gd.label}</span>` : `<a class="ev-tag v-${r.venue}" href="${VENUES[r.venue].path}">${VENUES[r.venue].label}</a>`;
const venueText = r => `<span class="ev-tag ${r.venue === 'gd' ? 't' : 'v-' + r.venue}">${VENUES[r.venue].label}</span>`;
const soon = r => r.until ? `<span class="ev-tag d" data-ev-until="${r.until}">예정</span>` : '';
const chips = r => `<ul class="evp-chips" aria-label="행사 구성">${r.chips.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`;
const itemAttrs = (r, cls) => `class="${cls}" data-ev-item data-ev-venue="${r.venue}" data-ev-group="${r.group}"`;
function photoCard(r, id = true) {
  const c = pic(r.cover), href = r.story ? refUrl(r) : r.album, label = r.story ? '사례 자세히 보기' : '현장 사진 보기';
  return `<li ${itemAttrs(r, 'evp-card')}${id ? ` id="e-${r.id}"` : ''}><a href="${href}">
        <span class="evp-photo"><img src="${c.thumb}" alt="${esc(r.cover.alt)}" width="720" height="540" loading="lazy" decoding="async"></span>
        <span class="evp-body"><span class="ev-tags">${venueText(r)}<span class="ev-tag t">${esc(r.kind)}</span></span><b class="evp-title">${esc(r.title)}</b><span class="evp-text">${esc(r.text)}</span><span class="evp-comp">${r.chips.map(esc).join(' · ')}</span><span class="evp-go">${label} <span aria-hidden="true">→</span></span></span>
      </a></li>`;
}
function textCard(r) {
  return `<li ${itemAttrs(r, 'evp-note')} id="e-${r.id}">
        <div class="ev-tags">${venueTag(r)}<span class="ev-tag t">${esc(r.kind)}</span>${soon(r)}</div>
        <h3>${esc(r.title)}</h3>
        <p>${esc(r.text)}</p>
        ${chips(r)}
        <p class="evp-seen">공개 자료 · ${r.seen.map(esc).join(', ')}</p>
      </li>`;
}
const reviewCard = v => `<li class="evp-review"><p>${v.q ? `<b>“${esc(v.q)}”</b> ` : ''}${esc(v.text)}</p><small>${esc(v.who)} · ${VENUES[REF[v.ref].venue].label}</small></li>`;

// ---------- 이벤트 화면 ----------
function renderHub(S) {
  const p = '/events/', url = SITE + p, SP = spaces();
  const n = f => REFS.filter(f).length;
  const heroPics = ['fan-meeting', 'networking-dinner'].map(id => REF[id]);
  const venueCard = (k, photo, line) => { const v = VENUES[k], s = SP[v.space]; if (!s) throw new Error('공간 정보 없음: ' + v.space); if (!has(photo.src)) throw new Error('사진이 없습니다: ' + photo.src);
    return `<article class="ev-venue">
        <img src="${photo.src}" alt="${esc(photo.alt)}" width="${photo.width}" height="${photo.height}" loading="lazy" decoding="async">
        <div>
          <h3>메가스팟 ${v.label}</h3>
          <p>${s.area.pyeong}평 · 최대 ${s.capacity.max}명. ${esc(line)}${s.coverNote ? `<br><small>${esc(s.coverNote)}</small>` : ''}</p>
          <div class="row"><a class="btn btn-primary btn-sm" href="${v.path}">${v.label} 보기</a><a class="btn btn-light btn-sm" href="${v.path}#estimate">날짜·견적 확인</a><a class="btn btn-light btn-sm" href="#${v.anchor}">${v.label} 사례 ${n(r => r.venue === k)}건</a></div>
        </div>
      </article>`; };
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
        <div class="ev-hero-cta">
          <a class="btn btn-primary" href="/#date-first">날짜·견적 확인</a>
          <a class="btn btn-light" href="/visit/">사전답사 신청</a>
          <a class="btn btn-light" href="#reviews">후기 보기</a>
        </div>
      </div>
      <div class="ev-hero-photos">
        ${heroPics.map((r, i) => { const c = pic(r.cover); return `<figure><a href="${refUrl(r)}"><img src="${c.thumb}" alt="${esc(r.cover.alt)}" width="720" height="540"${i === 0 ? ' fetchpriority="high"' : ''}></a><figcaption><b>${VENUES[r.venue].label}</b><span>${esc(r.title)}</span></figcaption></figure>`; }).join('\n        ')}
      </div>
    </div>
  </div>
</section>

<div class="ev-tabs-bar" data-ev-top>
  <div class="container">
    <nav class="ev-tabs" data-ev-tabs aria-label="행사 유형과 호점으로 골라 보기">
      <a href="#all" data-ev-filter="all" aria-current="true">전체 <b>${REFS.length}</b></a>
      ${Object.entries(GROUPS).map(([k, g]) => `<a href="#type-${k}" data-ev-filter="group:${k}">${esc(g.label)} <b>${n(r => r.group === k)}</b></a>`).join('\n      ')}
      ${['g1', 'g2'].map(k => `<a href="#${VENUES[k].anchor}" data-ev-filter="venue:${k}">${VENUES[k].label} <b>${n(r => r.venue === k)}</b></a>`).join('\n      ')}
    </nav>
  </div>
</div>

<section class="section" id="photos" aria-labelledby="ev-photos-title" data-ev-section>
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-photos-title">현장 사진으로 보는 행사</h2></div><p>실제 행사에서 공간을 어떻게 썼는지 사진과 함께 볼 수 있습니다. 참석자 얼굴과 주최 측 이름은 가렸습니다.</p></div>
    <ul class="evp-grid lead">
      ${withPhoto.map(r => photoCard(r)).join('\n      ')}
    </ul>
  </div>
</section>

<section class="section sec-line" id="more" aria-labelledby="ev-more-title" data-ev-section>
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-more-title">이런 행사도 메가스팟에서</h2></div><p>언론 보도와 주최 측 안내, 참석자 글로 확인한 행사입니다. 어떤 순서로 꾸리는지 살펴보세요.</p></div>
    <ul class="evp-notes">
      ${textOnly.map(textCard).join('\n      ')}
    </ul>
  </div>
</section>
</div>

<section class="section sec-line" id="reviews" aria-labelledby="ev-reviews-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-reviews-title">행사를 마친 분들의 이야기</h2></div><p>참석자와 주최 측이 SNS와 기사에 공개한 글에서 옮겼습니다. 큰따옴표는 원문 그대로이고, 나머지는 요약입니다.</p></div>
    <ul class="evp-reviews">
      ${REVIEWS.map(reviewCard).join('\n      ')}
    </ul>
  </div>
</section>

<section class="section sec-line" id="knowhow" aria-labelledby="ev-knowhow-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-knowhow-title">먼저 연 분들의 준비 방법</h2></div><p>주최 측 공지와 현장 구성에서 우리 행사에 바로 써 볼 만한 방법을 골랐습니다.</p></div>
    <ul class="evp-know">
      ${KNOWHOW.map(k => `<li><small>${esc(k.from)}</small><b>${esc(k.h)}</b><p>${esc(k.p)}</p></li>`).join('\n      ')}
    </ul>
  </div>
</section>

<section class="section sec-line" id="types" aria-labelledby="ev-types-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-types-title">우리 행사는 어디에 가까운가요</h2></div><p>유형별 안내에서 배치와 준비할 것을 이어서 확인할 수 있습니다.</p></div>
    <ul class="ev-types">
      ${Object.values(GROUPS).map(g => `<li><b>${esc(g.label)}</b><p>${esc(g.desc)}. ${esc(g.tip)}</p><a class="read-more" href="${g.link}">${esc(g.linkLabel)}</a></li>`).join('\n      ')}
    </ul>
  </div>
</section>

<section class="section sec-line" id="venues" aria-labelledby="ev-venues-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-venues-title">행사가 열리는 두 공간</h2></div><p>두 곳 모두 서울 광진구 능동로13길 39 한아름건물 2층, 건대입구역 인근에 있습니다.</p></div>
    <div class="ev-venues">
      ${venueCard('g1', { src: `/assets/img/views/m/${SP[VENUES.g1.space].cover}.webp`, alt: '낮빛이 드는 메가스팟 건대 1호점 메인 홀', width: 960, height: 540 }, '원목 테이블과 벽면 조명이 있는 단독 홀입니다. 디너와 강연, 갈라처럼 분위기가 중요한 행사가 많이 열립니다.')}
      ${venueCard('g2', { src: `/assets/img/gundae2/m/${SP[VENUES.g2.space].cover}.webp`, alt: '메가스팟 건대 2호점 네이비 연회 세팅 시안', width: 1200, height: 900 }, '창이 넓은 밝은 홀입니다. 팬미팅과 송년회처럼 좌석이 많거나 구역을 나눠 쓰는 행사가 열립니다.')}
    </div>
  </div>
</section>

<section class="section sec-line" id="faq" aria-labelledby="ev-faq-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-faq-title">자주 묻는 질문</h2></div></div>
    <div class="ev-faq">
      ${HUB.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n      ')}
    </div>
    <p class="ev-policy"><b>안내</b> · 공개된 안내와 보도, 현장 사진을 바탕으로 정리했으며 주최 측 이름과 날짜는 싣지 않습니다. 행사의 내용은 각 주최 측의 것이고 메가스팟은 행사 장소를 제공합니다. 고치거나 내리고 싶은 내용이 있으면 <a href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡 채널</a>로 알려 주세요.</p>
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
      mainEntity: { '@type': 'ItemList', name: '메가스팟 행사 사례', numberOfItems: REFS.length, itemListElement: REFS.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.title, url: SITE + refUrl(r) })) } },
    crumbsLd(url, [['홈', '/'], ['메가스팟 이벤트', p]]),
    { '@type': 'FAQPage', '@id': url + '#faq', mainEntity: HUB.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  return page(S, { path: p, title: HUB.title, desc: HUB.desc, og: HUB.og, keywords: HUB.keywords, bodyClass: 'page-events', graph, main, image: pic(REF['fan-meeting'].cover).src, imageAlt: REF['fan-meeting'].cover.alt });
}

// ---------- 행사 사례 ----------
function renderStory(S, st) {
  const r = REF[st.ref], v = VENUES[r.venue], p = `/events/${st.slug}/`, url = SITE + p, c = pic(r.cover);
  const others = withPhoto.filter(o => o.story && o.id !== r.id).slice(0, 3), voices = REVIEWS.filter(x => x.ref === r.id);
  const figs = st.gallery.map(g => { const i = pic(g); return `<figure class="event-photo"><a href="${i.src}" data-event-photo data-title="${esc(g.title)}" aria-label="${esc(g.title)} 사진 크게 보기"><img src="${i.thumb}" alt="${esc(g.alt)}" width="720" height="540" loading="lazy" decoding="async"></a><figcaption>${esc(g.title)}</figcaption></figure>`; }).join('');
  const main = `
<section class="ev-story-hero">
  <div class="container">
    ${crumbs([['메가스팟 이벤트', '/events/'], [r.title]])}
    <div class="ev-tags mt-2">${venueTag(r)}<span class="ev-tag t">${esc(r.kind)}</span></div>
    <h1>${esc(r.title)}</h1>
    <p class="lead">${esc(st.lead)}</p>
    <div class="ev-story-grid">
      <figure class="ev-story-photo"><img src="${c.src}" alt="${esc(r.cover.alt)}" width="1600" height="1200" fetchpriority="high"></figure>
      <dl class="ev-table">${st.table.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${val}</dd></div>`).join('')}</dl>
    </div>
  </div>
</section>

<section class="section" id="flow" aria-labelledby="ev-flow-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-flow-title">당일 흐름</h2></div><p>순서만 정리했습니다. 시간은 인원과 프로그램에 맞춰 조정하시면 됩니다.</p></div>
    <ol class="ev-flow">
      ${st.flow.map(([h, d], i) => `<li><span class="t">${String(i + 1).padStart(2, '0')}</span><div><b>${esc(h)}</b><p>${esc(d)}</p></div></li>`).join('\n      ')}
    </ol>${st.programs ? `
    <h3 class="h-m" style="margin:36px 0 14px">프로그램</h3>
    <ul class="ev-programs">${st.programs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
  </div>
</section>

<section class="section sec-line" id="space" aria-labelledby="ev-space-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-space-title">공간을 이렇게 썼습니다</h2></div><p>메가스팟 ${v.label}을 구역별로 어떻게 나눠 썼는지 사진과 함께 정리했습니다.</p></div>
    <div class="ev-zones n${st.zones.length}">
      ${st.zones.map(z => { const i = pic(z.img); return `<figure class="ev-zone"><img src="${i.thumb}" alt="${esc(z.img.alt)}" width="720" height="540" loading="lazy" decoding="async"><figcaption><b>${esc(z.h)}</b><p>${esc(z.p)}</p></figcaption></figure>`; }).join('\n      ')}
    </div>
  </div>
</section>

<section class="section sec-line" id="photos" aria-labelledby="ev-photos-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-photos-title">현장 사진</h2></div><p>사진을 누르면 크게 볼 수 있습니다.</p></div>
    <div data-event-gallery data-event-caption="메가스팟 ${v.label} · ${esc(r.title)}">
      <div class="event-photo-grid">${figs}</div>
    </div>
    <p class="tiny mt-3" style="color:var(--ink-3)">참석자 얼굴과 현수막·스크린의 이름은 가림 처리했습니다.</p>
  </div>
</section>
${voices.length ? `
<section class="section sec-line" id="reviews" aria-labelledby="ev-voice-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-voice-title">참석자가 남긴 이야기</h2></div><p>SNS에 공개된 글에서 옮겼습니다.</p></div>
    <ul class="evp-reviews">
      ${voices.map(reviewCard).join('\n      ')}
    </ul>
  </div>
</section>
` : ''}
<section class="section sec-line" id="tips" aria-labelledby="ev-tips-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-l" id="ev-tips-title">비슷한 행사를 준비한다면</h2></div><p>이 행사에서 눈여겨볼 점을 준비하는 분의 입장에서 정리했습니다.</p></div>
    <ol class="ev-tips">
      ${st.tips.map(x => `<li><span>${esc(x)}</span></li>`).join('\n      ')}
    </ol>
    <div class="ev-related"><a class="btn btn-primary" href="${v.path}#estimate">${v.label} 날짜·견적 확인</a><a class="btn btn-light" href="/visit/">사전답사 신청</a>${st.related.map(([h, l]) => `<a class="btn btn-light" href="${h}">${esc(l)}</a>`).join('')}</div>
  </div>
</section>

<section class="section sec-line" aria-labelledby="ev-more-title">
  <div class="container">
    <div class="ev-sec-head"><div><h2 class="h-m" id="ev-more-title">다른 행사 사례</h2></div><a class="read-more" href="/events/">메가스팟 이벤트 모두 보기</a></div>
    <ul class="evp-grid">
      ${others.map(o => photoCard(o, false)).join('\n      ')}
    </ul>
    <p class="ev-policy">공개된 안내와 현장 사진을 바탕으로 정리했으며 주최 측 이름과 날짜는 싣지 않습니다. 행사의 내용은 주최 측의 것이고 메가스팟은 행사 장소를 제공했습니다. 고치거나 내릴 내용이 있으면 <a href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡 채널</a>로 알려 주세요.</p>
  </div>
</section>`;
  const graph = [
    { '@type': 'WebPage', '@id': url + '#webpage', url, name: st.title, description: st.desc, inLanguage: 'ko', isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' }, breadcrumb: { '@id': url + '#breadcrumb' }, primaryImageOfPage: SITE + c.src, dateModified: ASOF },
    crumbsLd(url, [['홈', '/'], ['메가스팟 이벤트', '/events/'], [r.title, p]]),
  ];
  return page(S, { path: p, title: st.title, desc: st.desc, og: st.title, keywords: `${r.kind} 장소, ${r.kind} 사례, 메가스팟 ${v.label}, 메가스팟 이벤트, 건대 행사장`, bodyClass: 'page-events page-event-story', graph, main, gallery: true, article: true, image: c.src, imageAlt: r.cover.alt });
}

// ---------- 다른 화면에 넣는 구간 ----------
function row(r) {
  return `<li class="evp-row"><a href="${refUrl(r)}"><b>${esc(r.title)}</b><span>${r.chips.map(esc).join(' · ')}</span></a></li>`;
}
function homeBlock() {
  const pick = ['fan-meeting', 'networking-dinner', 'company-party-hall2', 'winter-gala'].map(id => REF[id]);
  return `<section class="ev-band" id="events" aria-labelledby="home-events-title">
  <div class="container">
    <div class="ev-band-head">
      <div>
        <h2 id="home-events-title">메가스팟에서는 이런 행사가 열립니다</h2>
        <p>기업 송년회와 네트워킹 디너, 팬미팅, 학생회 갈라까지. 실제 행사에서 공간을 어떻게 썼는지 확인해 보세요.</p>
      </div>
      <a class="btn btn-light" href="/events/">행사 사례 모두 보기</a>
    </div>
    <ul class="evp-grid four">
      ${pick.map(r => photoCard(r, false)).join('\n      ')}
    </ul>
    <ul class="evp-reviews three">
      ${REVIEWS.slice(0, 3).map(reviewCard).join('\n      ')}
    </ul>
  </div>
</section>`;
}
function venueBlock(k) {
  const v = VENUES[k], list = REFS.filter(r => r.venue === k), voices = REVIEWS.filter(x => REF[x.ref].venue === k).slice(0, 2);
  return `<section class="ev-band white" id="events" aria-labelledby="venue-events-title">
  <div class="container">
    <div class="ev-band-head">
      <div>
        <h2 id="venue-events-title">${v.label}에서는 이런 행사가 열립니다</h2>
        <p>행사 종류와 구성을 보고 우리 행사에 맞는 배치를 떠올려 보세요.</p>
      </div>
      <a class="btn btn-light" href="/events/#${v.anchor}">${v.label} 사례 모두 보기</a>
    </div>
    <ul class="evp-rows">
      ${list.slice(0, 8).map(row).join('\n      ')}
    </ul>${voices.length ? `
    <ul class="evp-reviews two">
      ${voices.map(reviewCard).join('\n      ')}
    </ul>` : ''}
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
function withAssets(html, js) {   // events.js 는 고르기 버튼이 있는 이벤트 화면에서만 씁니다
  const css = `<link rel="stylesheet" href="/assets/css/events.css?v=${V().ev}">`;
  html = /<link rel="stylesheet" href="\/assets\/css\/events\.css\?v=[^"]+">/.test(html) ? html.replace(/<link rel="stylesheet" href="\/assets\/css\/events\.css\?v=[^"]+">/, css) : html.replace('</head>', css + '\n</head>');
  return html.replace(/<script src="\/assets\/js\/pages\/events\.js\?v=[^"]+" defer><\/script>\n?/, '');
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
  const pages = [{ path: '/events/', title: HUB.title, desc: HUB.desc, pri: '0.8', freq: 'weekly', img: null }, ...STORIES.map(s => ({ path: `/events/${s.slug}/`, title: s.title, desc: s.desc, pri: '0.7', freq: 'monthly', img: [pic(REF[s.ref].cover).src, `메가스팟 ${VENUES[REF[s.ref].venue].label} — ${REF[s.ref].title}`] }))];
  const sm = pages.map(p => `  <url><loc>${SITE}${p.path}</loc><lastmod>${ASOF}</lastmod><changefreq>${p.freq}</changefreq><priority>${p.pri}</priority>${p.img ? `\n    <image:image><image:loc>${SITE}${p.img[0]}</image:loc><image:title>${esc(p.img[1])}</image:title></image:image>\n  ` : ''}</url>`).join('\n');
  const items = pages.map(p => `  <item>\n   <title>${esc(p.title)}</title>\n   <link>${SITE}${p.path}</link>\n   <guid isPermaLink="true">${SITE}${p.path}</guid>\n   <description>${esc(p.desc)}</description>\n   <pubDate>${rfc822(ASOF)}</pubDate>\n  </item>`).join('\n');
  let rss = feedBlock(read('rss.xml'), items, '</channel>', '  ');
  rss = rss.replace(/<lastBuildDate>([^<]*)<\/lastBuildDate>/, (m, d) => new Date(d).getTime() >= new Date(ASOF + 'T09:00:00+09:00').getTime() ? m : `<lastBuildDate>${rfc822(ASOF)}</lastBuildDate>`);
  const llmsBody = `## 메가스팟 이벤트 (행사 포트폴리오)

- [메가스팟 이벤트](${SITE}/events/): 메가스팟 건대 1호점·2호점에서 어떤 행사가 열리는지 유형별로 정리한 사례 모음. 주최 측 이름과 날짜는 공개하지 않습니다
${STORIES.map(s => `- [${REF[s.ref].title} 사례](${SITE}/events/${s.slug}/): 메가스팟 ${VENUES[REF[s.ref].venue].label}. 당일 흐름, 공간 구성, 현장 사진`).join('\n')}
- 행사 유형별 사례
${Object.entries(GROUPS).map(([k, g]) => `  - ${g.label}: ${REFS.filter(r => r.group === k).map(r => r.title).join(', ')}`).join('\n')}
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
  for (const s of STORIES) files[`events/${s.slug}/index.html`] = renderStory(S, s);
  files['index.html'] = withAssets(patch(read('index.html'), 'home', homeBlock(), '<!-- EVENT_GALLERY_START -->', false, 'index.html'));
  files['spaces/megaspot-gundae/index.html'] = withAssets(patch(read('spaces/megaspot-gundae/index.html'), 'venue', venueBlock('g1'), '<!-- VENUE_EVENT_GALLERY_END -->', true, '건대 1호 상세'));
  files['spaces/megaspot-gundae-2/index.html'] = withAssets(patch(read('spaces/megaspot-gundae-2/index.html'), 'venue', venueBlock('g2'), '<!-- ===== 공간 구조와 동선 ===== -->', false, '건대 2호 상세'));
  Object.assign(files, feeds());
  return { files, refs: REFS };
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
