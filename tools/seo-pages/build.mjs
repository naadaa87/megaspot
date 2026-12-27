#!/usr/bin/env node
// 공간 모음(/venues/…)과 행사 준비 가이드(/event-guide/…) 페이지를 만듭니다.
//   node tools/seo-pages/build.mjs           HTML 을 다시 만들고 sitemap.xml · rss.xml 의 해당 구간을 고칩니다
//   node tools/seo-pages/build.mjs --check   저장된 파일이 최신인지 확인만 합니다 (다르면 종료 코드 1)
//  · 내용은 venues.mjs(공간 모음) · guides.mjs(가이드 글) · capacity.mjs(면적 기준)에 있습니다.
//  · 머리말·꼬리말과 자산 버전은 about/index.html · planning/index.html 에서 읽어 오므로, 공통 메뉴가 바뀌면 다시 실행하면 됩니다.
//  · 직영 공간의 면적·최대 인원은 assets/js/data/spaces.js, 입점 기준은 functions/api/_hostplat.js 의 값을 씁니다(입점은 무료).
//  · 가이드 글 속 금액 예시(시간당 요금·패키지·보증금·환불 기준)는 assets/js/data/pricing-gundae.js 에서 계산합니다. 요금표를 고치면 다시 실행하세요.
//  · 소개 화면(about/)의 '한눈에 보는 메가스팟'과 각 서비스의 관련 글 구역도 갱신합니다.
import { publicDesign } from '../public-design.mjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { HUBS, INDEX as HUB_INDEX, NAV, DIRECT_COPY, UPDATED as HUB_UPDATED } from './venues.mjs';
import { GUIDES, INDEX as GUIDE_INDEX, UPDATED as GUIDE_UPDATED, RELATED } from './guides.mjs';
import { CONTENTS, INDEX as CONTENT_INDEX, UPDATED as CONTENT_UPDATED } from './contents.mjs';
import { GROUP, groupPage } from './group.mjs';
import { univBand, UNIV_BANDS } from '../univ/band.mjs';
import * as cap from './capacity.mjs';
import { PLATFORM } from '../../functions/api/_hostplat.js';
import { PLACE, TOUR_3D } from '../../functions/api/_site_info.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = 'https://megaspot.kr', ASSET_V = '20261113seo1';
const read = p => readFileSync(path.join(ROOT, p), 'utf8');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const text = s => String(s).replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const won = n => Number(n || 0).toLocaleString('ko-KR') + '원';
const man = n => { n = Number(n || 0); if (n >= 10000 && n % 1000 === 0) { const m = n / 10000; return (m % 1 === 0 ? m.toLocaleString('ko-KR') : m.toFixed(1)) + '만 원'; } return won(n); };
const ld = o => JSON.stringify(o).replace(/</g, '\\u003c');

// ---------- 공통 틀 ----------
function shell() {
  const about = read('about/index.html'), planning = read('planning/index.html');
  const v = (src, re, what) => { const m = src.match(re); if (!m) throw new Error('기준 페이지에서 ' + what + ' 을(를) 찾지 못했습니다'); return m[1]; };
  const hs = about.indexOf('<a class="skip-link"'), he = about.indexOf('<main'), fs = about.indexOf('<footer class="site-footer">'), fe = about.indexOf('</footer>');
  if (hs < 0 || he < 0 || fs < 0 || fe < 0) throw new Error('about/index.html 에서 머리말·꼬리말을 찾지 못했습니다');
  return { header: about.slice(hs, he).trimEnd(), footer: about.slice(fs, fe + '</footer>'.length),
    siteCss: v(about, /\/assets\/css\/site\.css\?v=([^"]+)"/, 'site.css 버전'), mobile: v(about, /\/assets\/css\/mobile-viewport\.css\?v=([^"]+)"/, 'mobile-viewport 버전'),
    mobileJs: v(about, /\/assets\/js\/mobile-viewport\.js\?v=([^"]+)"/, 'mobile-viewport.js 버전'),
    siteJs: v(about, /\/assets\/js\/site\.js\?v=([^"]+)"/, 'site.js 버전'), platformCss: v(planning, /\/assets\/css\/platform\.css\?v=([^"]+)"/, 'platform.css 버전'),
    naver: (about.match(/<meta name="naver-site-verification" content="[^"]*">/) || [''])[0] };
}
function spaces() {
  const ctx = { window: {} }; vm.runInNewContext(read('assets/js/data/spaces.js'), ctx);
  const feat = Object.fromEntries((ctx.window.MEGASPOT_FEATURES || []).map(f => [f.id, f.label]));
  return { list: ctx.window.MEGASPOT_SPACES || [], feat };
}
function pricing() {
  const ctx = { window: {} }; vm.runInNewContext(read('assets/js/data/pricing-gundae.js'), ctx);
  const P = (ctx.window.MEGASPOT_PRICING || {})['megaspot-gundae']; if (!P) throw new Error('요금표(assets/js/data/pricing-gundae.js)를 읽지 못했습니다'); return P;
}
const IMG_DIR = { p: 'gundae', s: 'scenes', v: 'views', a: 'aerial', r: 'gundae2' };
// 화면에는 WebP 를 씁니다 (tools/webp/make_webp.py 가 만든 것). 없으면 JPG
function thumb(id) { const p = `/assets/img/${IMG_DIR[String(id)[0]] || 'gundae'}/t/${id}.jpg`; if (!existsSync(path.join(ROOT, p))) throw new Error('대표 사진이 없습니다: ' + p); const w = p.replace(/\.jpg$/, '.webp'); return existsSync(path.join(ROOT, w)) ? w : p; }

function page(S, o) {
  const url = SITE + o.path, image = `${SITE}/assets/img/brand/og-megaspot.jpg`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.desc)}">
<meta name="author" content="메가스팟 MEGASPOT">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<meta name="NaverBot" content="All">
<meta name="Yeti" content="All">
<meta name="theme-color" content="#F1EFEB">
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="메가스팟 안내 페이지 RSS" href="${SITE}/rss.xml">
<meta property="og:type" content="${o.article ? 'article' : 'website'}">
<meta property="og:site_name" content="메가스팟 MEGASPOT">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(o.og)}">
<meta property="og:description" content="${esc(o.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="메가스팟 — 큰 모임에 맞는 공간을 찾다">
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
<link rel="stylesheet" href="/assets/css/site.css?v=${S.siteCss}">
<link rel="stylesheet" href="/assets/css/platform.css?v=${S.platformCss}">
<link rel="stylesheet" href="/assets/css/hub.css?v=${createHash('sha256').update(read('assets/css/hub.css')).digest('hex').slice(0,12)}">
<link rel="stylesheet" href="/assets/css/mobile-viewport.css?v=${S.mobile}">
<script src="/assets/js/mobile-viewport.js?v=${S.mobileJs}" defer></script>
<script type="application/ld+json">${ld({ '@context': 'https://schema.org', '@graph': o.graph })}</script>
${o.published ? `<meta property="article:published_time" content="${o.published}T09:00:00+09:00">\n<meta property="article:modified_time" content="${o.modified}T09:00:00+09:00">\n<meta property="article:author" content="메가스팟 운영팀">\n` : ''}${o.headExtra || ''}</head>
<body class="${o.bodyClass}">
${S.header}
<main id="main">
${o.main.trim()}
</main>
${S.footer}
<script src="/assets/js/site.js?v=${S.siteJs}"></script>
${o.scripts || ''}<script defer src="https://choisijun.com/k1.js" integrity="sha384-E7Xl7wiU1vNu5AUY41kJB1uV52L+UEvqwYRzRj4zdaBGAeyRfCll926ETRo39Jm6" crossorigin="anonymous"></script>
</body>
</html>
`;
}
const crumbsLd = (url, trail) => ({ '@type': 'BreadcrumbList', '@id': url + '#breadcrumb', itemListElement: trail.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + p })) });
const faqLd = (url, faq) => ({ '@type': 'FAQPage', '@id': url + '#faq', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const crumbs = trail => `<div class="crumbs"><a href="/">홈</a>${trail.map(([name, p], i) => `<span>/</span>${i < trail.length - 1 ? `<a href="${p}">${esc(name)}</a>` : `<span>${esc(name)}</span>`}`).join('')}</div>`;
const faqHtml = faq => `<div class="pf-faq">${faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`;

// ---------- 면적 표 · 계산기 ----------
function areaTable(ns) {
  return `<div class="hub-table-wrap"><table class="hub-table n${ns.length}">
<thead><tr><th>배치</th><th>1명당 면적</th><th>1평에 들어가는 인원</th>${ns.map(n => `<th>${n}명 좌석 면적</th>`).join('')}</tr></thead>
<tbody>${cap.LAYOUTS.map(l => `<tr><th>${esc(l.label)}<small>${esc(l.note)}</small></th><td>${cap.range(cap.m2Per(l).map(x => x.toFixed(2)), '㎡')}</td><td>${cap.range(cap.perPyeong(l).map(x => x.toFixed(1)), '명')}</td>${ns.map(n => `<td><b>${cap.need(n, l.id)}</b></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const areaSource = () => `<p class="hub-src">좌석 면적만 계산한 값입니다. 무대, 통로, 음식 테이블, 접수 자리는 따로 더해야 합니다. 기준 출처: ${esc(cap.SOURCE.name)}, “${esc(cap.SOURCE.title)}” (<a href="${cap.SOURCE.url}" target="_blank" rel="noopener">원문 보기</a>)를 ㎡·평으로 환산.</p>`;
function calc() {
  const data = { sqft: cap.SQFT, pyeong: cap.PYEONG, layouts: cap.LAYOUTS.map(l => ({ id: l.id, label: l.label, sqft: l.sqft })) }, d = cap.layout('theater'), py = cap.pyeongFor(100, d);
  return `<div class="cc-box" id="cc" data-calc="${esc(JSON.stringify(data))}">
<div class="cc-tabs" role="group" aria-label="계산 방식"><button type="button" data-mode="area" aria-pressed="true">인원으로 평수 계산</button><button type="button" data-mode="people" aria-pressed="false">평수로 인원 계산</button></div>
<div class="cc-in">
<div><label for="cc-n" id="cc-n-label">참석 인원 (명)</label><input class="input" id="cc-n" type="number" inputmode="numeric" min="1" max="99999" value="100"></div>
<div><label for="cc-layout">배치</label><select class="select" id="cc-layout">${cap.LAYOUTS.map(l => `<option value="${l.id}"${l.id === 'theater' ? ' selected' : ''}>${esc(l.label)} (${esc(l.note)})</option>`).join('')}</select></div>
<div><label for="cc-buffer">여유</label><select class="select" id="cc-buffer"><option value="0">좌석 면적만</option><option value="10">10% 더하기</option><option value="20">20% 더하기</option></select></div>
</div>
<div class="cc-out" id="cc-out" aria-live="polite"><small>100명 · ${esc(d.label)} · 좌석 면적</small><strong>${cap.range(py, '평')}</strong><p>약 ${Math.round(100 * d.sqft[0] * cap.SQFT)}~${Math.round(100 * d.sqft[1] * cap.SQFT)}㎡입니다. 무대와 통로, 음식 테이블 자리는 따로 더해야 합니다.</p><div class="row"><a class="btn btn-primary btn-sm" href="/spaces/?people=100">100명이 들어가는 공간 찾기 →</a></div></div>
</div>`;
}

// ---------- 공간 모음 ----------
const hubPath = slug => slug ? `/venues/${slug}/` : '/venues/';
const guidePath = slug => slug ? `/event-guide/${slug}/` : '/event-guide/';
function hubNav(current) {
  return `<nav class="hub-nav" aria-label="인원·목적·지역별 공간 모음">${NAV.map(g => `<div class="hub-nav-row"><b>${esc(g.group)}</b>${g.items.map(([slug, label]) => `<a href="${hubPath(slug)}"${slug === current ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</div>`).join('')}</nav>`;
}
function directCard(SP, id) {
  const s = SP.list.find(x => x.id === id); if (!s) throw new Error('직영 공간이 없습니다: ' + id);
  const c = DIRECT_COPY[id], tier = s.capacity.max >= 100 || s.area.pyeong >= 100 ? 'mega' : 'large';
  return `<a class="space-card" href="/spaces/${s.slug}/" data-direct="${esc(id)}" data-area="${s.area.pyeong}" data-cap="${s.capacity.max}">`
    + `<div class="ph"><img src="${thumb(s.cover)}" alt="${esc(s.name)} ${esc(s.coverNote || '대표 이미지')}" loading="lazy" width="640" height="480"><span class="badge badge-direct">직영 · 메가스팟 운영</span>${s.coverNote ? `<span class="ph-note">${esc(s.coverNote)}</span>` : ''}</div>`
    + `<div class="bd"><div class="row between"><h3>${esc(s.name)}</h3><span class="pf-tier t-${tier}">${tier === 'mega' ? '초대형' : '대형'}</span></div>`
    + `<div class="loc">${esc(c.loc)}</div><p class="mt-1 small muted">${esc(c.text)}</p>`
    + `<div class="specs"><span><b>${s.area.pyeong}</b>평</span><span>최대 <b>${s.capacity.max}</b>명</span>${s.parking && s.parking.spaces ? `<span>주차 최대 <b>${s.parking.spaces}</b>대</span>` : ''}</div>`
    + `<div class="tags mt-2">${(s.features || []).slice(0, 4).map(f => `<span class="tag">${esc(SP.feat[f] || f)}</span>`).join('')}</div>`
    + `<div class="foot"><span class="muted">${esc(c.foot)}</span><span style="font-weight:700;color:var(--cobalt)">공간 둘러보기 →</span></div></div></a>`;
}
function hubList(SP, h, heading, lead) {
  const items = h.direct.map(id => SP.list.find(x => x.id === id));
  const list = { '@context': 'https://schema.org', '@type': 'ItemList', name: heading, numberOfItems: items.length, itemListElement: items.map((s, i) => ({ '@type': 'ListItem', position: i + 1, name: s.name, url: `${SITE}/spaces/${s.slug}/` })) };
  return { head: `<script type="application/ld+json" id="hub-itemlist">${ld(list)}</script>\n`, html: `
<section class="section" id="list">
  <div class="container">
    <div class="pf-sec-head">
      <div class="eyebrow">01 · Spaces</div>
      <h2 class="h-l mt-1">${esc(heading)}</h2>
      <p class="hub-count mt-2" id="hub-count">지금 볼 수 있는 공간 <b>${items.length}</b>곳${lead ? ' · ' + esc(lead) : ''}</p>
    </div>
    <div class="grid grid-3 hub-list" id="hub-list" data-people="${h.people || ''}" data-types="${(h.types || []).join(',')}" data-region="${h.region || ''}"${h.directOnly ? ' data-direct-only="1"' : ''}>
${h.direct.map(id => directCard(SP, id)).join('\n')}
<!--hub:host-->
    </div>
    <div class="hub-after">
      <p>${h.directOnly ? '두 공간 모두 메가스팟이 직접 운영합니다. 날짜와 인원을 넣으면 예상 금액이 바로 계산되고, 다른 지역의 공간이 필요하면 조건을 남겨 주세요.' : '입점 공간은 심사를 마치는 대로 이 목록에 올라옵니다. 찾는 조건의 공간이 보이지 않으면 날짜와 인원을 남겨 주세요. 맞는 공간을 찾아 연락드립니다.'}</p>
      <div class="row"><a class="btn btn-primary btn-sm" href="${h.search[0]}">${esc(h.search[1])} →</a><a class="btn btn-light btn-sm" href="/planning/">조건 남기고 추천받기</a></div>
    </div>
  </div>
</section>` };
}
const guideLinks = (slugs, cls = '') => `<div class="hub-links ${cls}">${slugs.map(slug => { const g = GUIDES.find(x => x.slug === slug); if (!g) throw new Error('가이드가 없습니다: ' + slug); return `<a href="${guidePath(slug)}"><small>${g.tool ? '계산기' : '가이드'}</small><b>${esc(text(g.h1))}</b><span>${esc(g.card)}</span></a>`; }).join('')}</div>`;
const hostStrip = () => `
<section class="section">
  <div class="container">
    <div class="pf-strip light">
      <div>
        <h2>이런 공간을 운영하고 계신가요</h2>
        <p>50명 이상 모일 수 있거나 50평이 넘는 공간이라면 메가스팟에 무료로 올려 보세요. 입점·등록 비용, 이용료, 결제 수수료가 모두 없습니다.</p>
        <ul><li>입점·등록·이용료 0원</li><li>결제 수수료 0원</li><li>50명 또는 50평 이상</li></ul>
      </div>
      <div class="row"><a class="btn btn-primary" href="/host/register/">입점 신청</a><a class="btn btn-light" href="/host/">입점 안내</a></div>
    </div>
  </div>
</section>`;

function renderHub(S, SP, h) {
  const p = hubPath(h.slug), url = SITE + p, navLabel = NAV.flatMap(g => g.items).find(i => i[0] === h.slug)[1], trail = [['공간 모음', '/venues/'], [navLabel, p]];
  const list = hubList(SP, h, h.listTitle, '');
  const others = NAV.flatMap(g => g.items).filter(i => i[0] !== h.slug);
  const main = `
<section class="hl-hero hub-hero">
  <div class="container">
    ${crumbs(trail)}
    <div class="eyebrow mt-2">${esc(h.eyebrow)}</div>
    <h1 class="h-xl mt-1">${h.h1}</h1>
    <p class="lead">${esc(h.lead)}</p>
    <div class="row">
      <a class="btn btn-primary btn-lg" href="${h.search[0]}">${esc(h.search[1])} <span class="arrow">→</span></a>
      <a class="btn btn-light btn-lg" href="#list">공간 목록 보기</a>
    </div>${h.slug === 'campus' ? '\n    ' + univBand(UNIV_BANDS['venues/campus/index.html']) : ''}
    ${hubNav(h.slug)}
  </div>
</section>
${list.html}
${h.table ? `
<section class="section sec-white sec-line" id="area">
  <div class="container">
    <div class="pf-sec-head">
      <div class="eyebrow">02 · How much space</div>
      <h2 class="h-l mt-1">${h.table}명이면 몇 평이 필요할까</h2>
      <p class="lead">필요한 면적은 인원보다 배치가 정합니다. 아래는 ${h.table}명이 앉거나 서는 자리만 계산한 면적입니다.</p>
    </div>
    ${areaTable([h.table])}
    ${areaSource()}
    <p class="mt-2"><a class="pf-link" href="/event-guide/capacity/">다른 인원으로 계산해 보기 → 필요 평수 계산기</a></p>
  </div>
</section>` : ''}
<section class="section${h.table ? '' : ' sec-white sec-line'}" id="check">
  <div class="container">
    <div class="pf-sec-head">
      <div class="eyebrow">${h.table ? '03' : '02'} · Checklist</div>
      <h2 class="h-l mt-1">${esc(h.guideTitle)}</h2>
      <p class="lead">${esc(h.guideLead)}</p>
    </div>
    <ul class="hub-checks">${h.points.map(([b, t]) => `<li><b>${esc(b)}</b><span>${esc(t)}</span></li>`).join('')}</ul>
    ${h.after || ''}
  </div>
</section>
<section class="section sec-white sec-line" id="faq">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">${h.table ? '04' : '03'} · FAQ</div><h2 class="h-l mt-1">자주 묻는 질문</h2></div>
    ${faqHtml(h.faq)}
  </div>
</section>
<section class="section" id="more">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">${h.table ? '05' : '04'} · Read next</div><h2 class="h-l mt-1">함께 보면 좋은 글</h2></div>
    ${guideLinks(h.guides, 'c3')}
    <h3 class="mt-4" style="font-size:18px">다른 모음 보기</h3>
    <nav class="hub-nav" style="border-top:0;padding-top:0;margin-top:12px" aria-label="다른 공간 모음"><div class="hub-nav-row"><a href="/venues/">전체 모음</a>${others.map(([slug, label]) => `<a href="${hubPath(slug)}">${esc(label)}</a>`).join('')}<a href="/purpose/">건대 직영 공간 목적별 안내</a></div></nav>
  </div>
</section>
${hostStrip()}`;
  const graph = [
    { '@type': 'CollectionPage', '@id': url + '#webpage', url, name: h.title, description: h.desc, inLanguage: 'ko', dateModified: HUB_UPDATED, isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' }, breadcrumb: { '@id': url + '#breadcrumb' } },
    crumbsLd(url, [['메가스팟', '/'], ...trail]), faqLd(url, h.faq)
  ];
  return page(S, { path: p, title: h.title, desc: h.desc, og: h.og, graph, headExtra: list.head, bodyClass: 'page-hub page-hub-' + h.slug, main });
}
function renderHubIndex(S, SP) {
  const I = HUB_INDEX, p = '/venues/', url = SITE + p, trail = [['공간 모음', p]];
  const list = hubList(SP, { people: 0, types: [], region: '', direct: SP.list.filter(s => s.type === 'direct').map(s => s.id), search: ['/spaces/', '지역·인원·날짜로 검색'] }, '메가스팟에 등록된 공간', '');
  const main = `
<section class="hl-hero hub-hero">
  <div class="container">
    ${crumbs(trail)}
    <div class="eyebrow mt-2">${esc(I.eyebrow)}</div>
    <h1 class="h-xl mt-1">${I.h1}</h1>
    <p class="lead">${esc(I.lead)}</p>
    <div class="row">
      <a class="btn btn-primary btn-lg" href="/spaces/">지역·인원·날짜로 검색 <span class="arrow">→</span></a>
      <a class="btn btn-light btn-lg" href="/planning/">조건 남기고 추천받기</a>
    </div>
  </div>
</section>
<section class="section" id="by-size">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">01 · By headcount</div><h2 class="h-l mt-1">몇 명이 모이나요</h2><p class="lead">가까운 인원을 고르면 그 인원 이상을 받는 공간만 나옵니다. 정확한 인원으로 찾으려면 공간 검색에 인원을 넣어 보세요.</p></div>
    <div class="hub-tiles">${I.sizeTiles.map(([slug, n, b, t]) => `<a class="hub-tile" href="${hubPath(slug)}"><span class="n">${n}<small>명+</small></span><span>${esc(t)}</span><em>공간 둘러보기 →</em></a>`).join('')}</div>
  </div>
</section>
<section class="section sec-white sec-line" id="by-purpose">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">02 · By purpose</div><h2 class="h-l mt-1">어떤 모임인가요</h2><p class="lead">같은 인원이라도 파티와 세미나는 봐야 할 조건이 다릅니다. 목적별로 확인할 것을 함께 정리했습니다.</p></div>
    <div class="hub-tiles words">${I.purposeTiles.map(([slug, b, t]) => `<a class="hub-tile" href="${hubPath(slug)}"><b>${esc(b)}</b><span>${esc(t)}</span><em>공간 둘러보기 →</em></a>`).join('')}</div>
    <div class="hub-direct mt-4"><p class="small muted">메가스팟이 직접 운영하는 건대 1호·2호를 목적에 맞게 쓰는 방법은 <a href="/purpose/">모임 목적별 안내</a>에서 사진·배치·요금 예시와 함께 볼 수 있습니다.</p><nav class="hub-nav" style="border-top:0;padding-top:0;margin-top:8px" aria-label="건대 직영 공간 목적별 안내"><div class="hub-nav-row">${(I.directPurpose || []).map(([slug, label]) => `<a href="/purpose/${slug}/">${esc(label)}</a>`).join('')}</div></nav></div>
  </div>
</section>
${list.html.replace('01 · Spaces', '03 · Spaces')}
<section class="section sec-white sec-line" id="why">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">04 · Why Megaspot</div><h2 class="h-l mt-1">큰 공간만 모으는 이유</h2><p class="lead">50명이 넘는 모임은 찾는 방법부터 다릅니다. 작은 공간 사이에서 큰 공간을 골라내는 수고를 없앴습니다.</p></div>
    <ul class="hub-checks">${I.why.map(([b, t]) => `<li><b>${esc(b)}</b><span>${esc(t)}</span></li>`).join('')}</ul>
  </div>
</section>
<section class="section" id="faq">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">05 · FAQ</div><h2 class="h-l mt-1">자주 묻는 질문</h2></div>
    ${faqHtml(I.faq)}
  </div>
</section>
<section class="section sec-white sec-line" id="more">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">06 · Event guide</div><h2 class="h-l mt-1">행사 준비 가이드</h2><p class="lead">필요한 평수 계산부터 견적 확인, 답사, 당일 점검까지. 큰 모임을 준비하는 담당자를 위한 글입니다.</p></div>
    ${guideLinks(I.guides, 'c3')}
    <p class="mt-3"><a class="pf-link" href="/event-guide/">가이드 전체 보기 →</a></p>
  </div>
</section>
${hostStrip()}`;
  const graph = [
    { '@type': 'CollectionPage', '@id': url + '#webpage', url, name: I.title, description: I.desc, inLanguage: 'ko', dateModified: HUB_UPDATED, isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' }, breadcrumb: { '@id': url + '#breadcrumb' },
      hasPart: NAV.flatMap(g => g.items).map(([slug, label]) => ({ '@type': 'CollectionPage', name: label, url: SITE + hubPath(slug) })) },
    crumbsLd(url, [['메가스팟', '/'], ...trail]), faqLd(url, I.faq)
  ];
  return page(S, { path: p, title: I.title, desc: I.desc, og: I.og, graph, headExtra: list.head, bodyClass: 'page-hub page-hub-index', main });
}

// ---------- 행사 준비 가이드 ----------
function guideCtx() {
  const P = pricing(), pk = id => { const p = P.packages.find(x => x.id === id); if (!p) throw new Error('패키지 없음: ' + id); return p; };
  const total = (c, b, hours, people = P.people.base) => P.hourly[c][b] * hours + P.surcharge.amount + Math.max(0, people - P.people.base) * P.people.extra;
  return { areaTable, need: cap.need, calc, plans: PLATFORM.plans, freeMonths: PLATFORM.freeMonths, won, man, src: cap.SOURCE,
    // 직영 공간 요금표에서 읽는 값 — 글 속 금액 예시는 모두 여기서 계산합니다
    P, fee: man(P.surcharge.amount), extra: man(P.people.extra), base: P.people.base, deposit: man(P.deposit.amount),
    hourly: (c, b) => man(P.hourly[c][b]), pkg: (id, c) => man(pk(id).price[c]), pkgN: (id, c) => pk(id).price[c], pkgTime: id => pk(id).time, pkgHours: id => pk(id).hours,
    total: (c, b, hours, people) => man(total(c, b, hours, people)), totalN: total, extraFor: n => man(Math.max(0, n - P.people.base) * P.people.extra),
    opt: id => { const o = P.options.find(x => x.id === id); if (!o) throw new Error('옵션 없음: ' + id); return man(o.price); },
    refundTable: () => `<div class="hub-table-wrap"><table class="hub-table"><thead><tr><th>취소 시점</th><th>환불</th></tr></thead><tbody>${P.refund.map(r => `<tr><th scope="row">${esc(r.k)}</th><td>${Math.round(r.rate * 100)}%</td></tr>`).join('')}</tbody></table></div>`,
    peakLabel: P.peak.periods.filter(x => x.to >= '2026-11-27').map(x => x.label).join('·') };
}
const guideFaq = (g, c) => (g.faq || []).map(([q, a]) => [q, typeof a === 'function' ? a(c) : a]);
function renderGuide(S, g) {
  const p = guidePath(g.slug), url = SITE + p, c = guideCtx(), headline = text(g.h1), trail = [['행사 준비 가이드', '/event-guide/'], [headline, p]], faq = guideFaq(g, c);
  const pub = g.date || GUIDE_UPDATED, mod = g.updated || g.date || GUIDE_UPDATED;
  // 용어 사전: terms [[용어, 뜻, 관련 주소?]] 를 가나다순 목록으로 (용어마다 #t-번호 로 바로 갈 수 있습니다)
  const terms = g.terms ? g.terms.map(([t, d, href, more]) => ({ t, d: typeof d === 'function' ? d(c) : d, href, more })).sort((a, b) => a.t.localeCompare(b.t, 'ko')) : null;
  // 첫소리(ㄱ·ㄴ·ㄷ…)별로 건너뛰는 줄 — 그 첫소리로 시작하는 첫 용어로 갑니다
  const CHO = ['ㄱ', 'ㄱ', 'ㄴ', 'ㄷ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅂ', 'ㅅ', 'ㅅ', 'ㅇ', 'ㅈ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const cho = t => { const ch = t.codePointAt(0); return ch >= 0xAC00 && ch <= 0xD7A3 ? CHO[Math.floor((ch - 0xAC00) / 588)] : ch >= 0x3131 && ch <= 0x314E ? t[0] : 'A–Z'; };
  const idx = terms ? terms.reduce((a, x, i) => { const k = cho(x.t); if (!a.some(v => v[0] === k)) a.push([k, i + 1]); return a; }, []) : [];
  const termNav = terms ? `<nav class="eg-idx" aria-label="첫소리로 찾기">${idx.map(([k, n]) => `<a href="#t-${n}">${k}</a>`).join('')}</nav>` : '';
  const termHtml = terms ? termNav + `<dl class="eg-terms">${terms.map((x, i) => `<div id="t-${i + 1}"><dt>${esc(x.t)}</dt><dd>${esc(x.d)}${x.href ? ` <a href="${x.href}">${esc(x.more || '자세히 보기')} →</a>` : ''}</dd></div>`).join('')}</dl>` : '';
  const body = (g.body(c).trim() + (terms ? '\n' + termHtml : '')).trim(), toc = [...body.matchAll(/<h2 id="([^"]+)">([^<]+)<\/h2>/g)].map(m => [m[1], m[2]]);
  const answer = (g.answer || []).map(a => typeof a === 'function' ? a(c) : a);
  const hubs = (g.hubs || []).map(slug => { const h = HUBS.find(x => x.slug === slug); if (!h) throw new Error('모음이 없습니다: ' + slug); return h; });
  // 이어서 읽기: 같은 묶음에서 이 글 다음 순서 3개 (앞쪽 글에만 링크가 몰리지 않게 돌아가며 고릅니다)
  // 같은 갈래의 글을 먼저, 모자라면 다음 순서의 글로 채웁니다
  const pool = GUIDES.filter(x => g.host ? true : !x.host), at = pool.findIndex(x => x.slug === g.slug);
  const ring = [...pool.slice(at + 1), ...pool.slice(0, at)], related = (g.next || []).map(sl => { const x = GUIDES.find(y => y.slug === sl); if (!x) throw new Error(g.slug + ': 이어 읽을 글이 없습니다 — ' + sl); return x; });
  const others = [...related, ...ring.filter(x => x.cat === g.cat), ...ring].slice(0, 12).filter((x, i, arr) => x && x.slug !== g.slug && arr.indexOf(x) === i).slice(0, 3);
  const main = `
<article>
<header class="hl-hero eg-hero">
  <div class="container eg-narrow">
    ${crumbs(trail)}
    <div class="eyebrow mt-2">Event guide · ${esc(g.cat)}</div>
    <h1 class="h-xl mt-1" style="font-size:clamp(30px,5vw,50px)">${g.h1}</h1>
    <p class="lead">${esc(g.lead)}</p>
    <div class="eg-meta"><span><b><a href="/about/">메가스팟 운영팀</a></b></span><span>업데이트 <time datetime="${mod}">${mod.replace(/-/g, '.')}</time></span></div>
  </div>
</header>
<div class="container eg-narrow eg-body">
${answer.length ? `<div class="eg-answer"><b>한눈에 보기</b><ul>${answer.map(a => `<li>${a}</li>`).join('')}</ul></div>` : ''}
${toc.length > 3 && !g.tool ? `<nav class="eg-toc" aria-label="이 글의 순서"><b>이 글의 순서</b><ol>${toc.map(([id, t]) => `<li><a href="#${id}">${esc(t.replace(/^\d+\.\s*/, ''))}</a></li>`).join('')}</ol></nav>` : ''}
${body}
${faq.length ? `<h2 id="faq">자주 묻는 질문</h2>\n${faqHtml(faq)}` : ''}
<p class="eg-foot">이 글은 메가스팟이 대형 공간을 직접 운영하며 정리한 기준입니다. 공간마다 조건이 다르니 예약 전에 해당 공간의 안내를 확인하세요. 고칠 내용이 있으면 <a href="/inquiry/">문의</a>로 알려 주세요.</p>
</div>
</article>
<section class="section sec-white sec-line">
  <div class="container">
    ${hubs.length ? `<div class="pf-sec-head"><div class="eyebrow">Venues</div><h2 class="h-l mt-1">이 글과 관련된 공간 모음</h2></div>
    <div class="hub-links c3">${hubs.map(h => `<a href="${hubPath(h.slug)}"><small>공간 모음</small><b>${esc(h.og)}</b><span>${esc(h.listTitle)}을 한곳에서 봅니다.</span></a>`).join('')}</div>` : ''}
    <div class="pf-sec-head${hubs.length ? ' mt-4' : ''}"><div class="eyebrow">Read next</div><h2 class="h-l mt-1">이어서 읽기</h2></div>
    ${guideLinks(others.map(x => x.slug), 'c3')}
    <p class="mt-3"><a class="pf-link" href="/event-guide/">가이드 전체 보기 →</a></p>
    <p class="mt-2 small muted">${g.host ? '함께 보면 좋은 안내: <a class="pf-link" href="/host/">호스트 입점 안내</a> · <a class="pf-link" href="/host/register/">공간 등록 신청</a> · <a class="pf-link" href="/advertise/">배너 광고 안내</a>' : '함께 보면 좋은 안내: <a class="pf-link" href="/visit/">사전답사 신청</a> · <a class="pf-link" href="/parking/">주차 안내</a> · <a class="pf-link" href="/help/">자주 묻는 질문 검색</a>'}</p>
  </div>
</section>
${g.host ? '' : hostStrip()}`;
  const graph = [
    { '@type': 'Article', '@id': url + '#article', headline, description: g.desc, inLanguage: 'ko', datePublished: pub, dateModified: mod, ...(g.keywords ? { keywords: g.keywords.join(', ') } : {}), image: `${SITE}/assets/img/brand/og-megaspot.jpg`,
      author: { '@type': 'Organization', '@id': SITE + '/#org', name: '메가스팟 MEGASPOT', url: SITE + '/' }, publisher: { '@id': SITE + '/#org' }, mainEntityOfPage: { '@type': 'WebPage', '@id': url }, articleSection: g.cat, isPartOf: { '@id': SITE + '/#website' } },
    crumbsLd(url, [['메가스팟', '/'], ...trail]), ...(faq.length ? [faqLd(url, faq)] : []),
    ...(terms ? [{ '@type': 'DefinedTermSet', '@id': url + '#terms', name: headline, inLanguage: 'ko', hasDefinedTerm: terms.map((x, i) => ({ '@type': 'DefinedTerm', '@id': url + '#t-' + (i + 1), name: x.t, description: x.d, inDefinedTermSet: { '@id': url + '#terms' } })) }] : [])
  ];
  return page(S, { path: p, title: g.title, desc: g.desc, og: g.og, graph, article: true, published: pub, modified: mod, bodyClass: 'page-guide-article page-guide-' + g.slug, main,
    scripts: g.tool ? `<script src="/assets/js/pages/capacity-calc.js?v=${ASSET_V}"></script>\n` : '' });
}
function renderGuideIndex(S) {
  const I = GUIDE_INDEX, p = '/event-guide/', url = SITE + p, trail = [['행사 준비 가이드', p]];
  const cats = I.cats.filter(([cat]) => GUIDES.some(g => !g.host && g.cat === cat));
  for (const g of GUIDES) if (!g.host && !I.cats.some(([cat]) => cat === g.cat)) throw new Error(g.slug + ': 갈래가 목록에 없습니다 — ' + g.cat);
  const card = g => `<a class="eg-card${g.host ? ' host' : ''}" href="${guidePath(g.slug)}"><small>${esc(g.tool ? '계산기' : g.cat)}</small><b>${esc(text(g.h1))}</b><span>${esc(g.card)}</span><em>${g.tool ? '계산해 보기' : '읽어 보기'} →</em></a>`;
  const main = `
<section class="hl-hero eg-hero">
  <div class="container">
    ${crumbs(trail)}
    <div class="eyebrow mt-2">${esc(I.eyebrow)}</div>
    <h1 class="h-xl mt-1">${I.h1}</h1>
    <p class="lead" style="max-width:64ch">${esc(I.lead)}</p>
  </div>
</section>
<section class="section" id="planner">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">01 · For planners</div><h2 class="h-l mt-1">행사를 준비하는 분께</h2></div>
    <nav class="eg-cats" aria-label="가이드 갈래">${cats.map(([cat], i) => `<a href="#cat-${i + 1}">${esc(cat)} <b>${GUIDES.filter(g => !g.host && g.cat === cat).length}</b></a>`).join('')}</nav>
    ${cats.map(([cat, lead], i) => `<div class="eg-cat" id="cat-${i + 1}"><h3 class="h-m">${esc(cat)}</h3><p class="small muted">${esc(lead)}</p><div class="eg-list">${GUIDES.filter(g => !g.host && g.cat === cat).map(card).join('')}</div></div>`).join('\n    ')}
  </div>
</section>
<section class="section sec-white sec-line" id="host">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">02 · For hosts</div><h2 class="h-l mt-1">대형 공간을 운영하는 분께</h2><p class="lead">50명 이상을 받는 공간은 작은 공간과 알리는 방법이 다릅니다. 플랫폼 비용을 계산하는 법과 공간 소개에 넣을 정보를 정리했습니다.</p></div>
    <div class="eg-list">${GUIDES.filter(g => g.host).map(card).join('')}</div>
  </div>
</section>
<section class="section" id="venues">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">03 · Venues</div><h2 class="h-l mt-1">인원·목적별 공간 모음</h2><p class="lead">읽은 기준으로 바로 공간을 찾아보세요.</p></div>
    ${hubNav('')}
    <p class="mt-3"><a class="pf-link" href="/contents/">메가스팟 콘텐츠 전체 보기 →</a> <span class="small muted">메가스팟 소개·예약 방법·건대 대관·행사별 아이디어 글을 함께 모았습니다.</span></p>
  </div>
</section>`;
  const graph = [
    { '@type': 'CollectionPage', '@id': url + '#webpage', url, name: I.title, description: I.desc, inLanguage: 'ko', dateModified: GUIDES.map(g => g.updated || g.date || GUIDE_UPDATED).sort().pop(), isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' }, breadcrumb: { '@id': url + '#breadcrumb' },
      hasPart: GUIDES.map(g => ({ '@type': 'Article', headline: text(g.h1), url: SITE + guidePath(g.slug) })) },
    crumbsLd(url, [['메가스팟', '/'], ...trail])
  ];
  return page(S, { path: p, title: I.title, desc: I.desc, og: I.og, graph, bodyClass: 'page-guide page-guide-index', main });
}


// ---------- 메가스팟 콘텐츠 (/contents/…) — 2026-12-08 ----------
// 행사 준비 가이드와 같은 글 틀을 쓰고, 공간 정보(c.g1·c.g2)와 위치(c.place)를 더 넘깁니다.
const contentPath = slug => slug ? `/contents/${slug}/` : '/contents/';
function contentCtx() {
  const SP = spaces(), s = id => { const x = SP.list.find(v => v.id === id); if (!x) throw new Error('공간 정보 없음: ' + id); return x; };
  const c = guideCtx(), P = c.P, hh = h => String(h % 24).padStart(2, '0') + ':00';
  return { ...c, g1: s('megaspot-gundae'), g2: s('megaspot-gundae-2'), place: PLACE, tour: TOUR_3D, open: hh(P.openFrom), close: hh(P.openTo), minHours: P.minHours, included: P.includedShort, corporate: P.corporate };
}
const contentFaq = (g, c) => (g.faq || []).map(([q, a]) => [q, typeof a === 'function' ? a(c) : a]);
const contentLinks = (slugs, cls = '') => `<div class="hub-links ${cls}">${slugs.map(slug => { const g = CONTENTS.find(x => x.slug === slug); if (!g) throw new Error('콘텐츠가 없습니다: ' + slug); return `<a href="${contentPath(slug)}"><small>${esc(g.cat)}</small><b>${esc(text(g.h1))}</b><span>${esc(g.card)}</span></a>`; }).join('')}</div>`;
function renderContent(S, g) {
  const p = contentPath(g.slug), url = SITE + p, c = contentCtx(), headline = text(g.h1), trail = [['메가스팟 콘텐츠', '/contents/'], [headline, p]], faq = contentFaq(g, c);
  const pub = g.date || CONTENT_UPDATED, mod = g.updated || g.date || CONTENT_UPDATED;
  const body = g.body(c).trim(), toc = [...body.matchAll(/<h2 id="([^"]+)">([^<]+)<\/h2>/g)].map(m => [m[1], m[2]]);
  const answer = (g.answer || []).map(a => typeof a === 'function' ? a(c) : a);
  const hubs = (g.hubs || []).map(slug => { const h = HUBS.find(x => x.slug === slug); if (!h) throw new Error(g.slug + ': 모음이 없습니다 — ' + slug); return h; });
  const at = CONTENTS.findIndex(x => x.slug === g.slug), ring = [...CONTENTS.slice(at + 1), ...CONTENTS.slice(0, at)];
  const related = (g.next || []).map(sl => { const x = CONTENTS.find(y => y.slug === sl); if (!x) throw new Error(g.slug + ': 이어 읽을 글이 없습니다 — ' + sl); return x; });
  const others = [...related, ...ring.filter(x => x.cat === g.cat), ...ring].filter((x, i, arr) => x.slug !== g.slug && arr.indexOf(x) === i).slice(0, 3);
  const guideNext = (g.guides || ['capacity', 'site-visit', 'event-budget']).slice(0, 3);
  const main = `
<article>
<header class="hl-hero eg-hero">
  <div class="container eg-narrow">
    ${crumbs(trail)}
    <div class="eyebrow mt-2">MEGASPOT contents · ${esc(g.cat)}</div>
    <h1 class="h-xl mt-1" style="font-size:clamp(30px,5vw,50px)">${g.h1}</h1>
    <p class="lead">${esc(g.lead)}</p>
    <div class="eg-meta"><span><b><a href="/about/">메가스팟 운영팀</a></b></span><span>업데이트 <time datetime="${mod}">${mod.replace(/-/g, '.')}</time></span></div>
  </div>
</header>
<div class="container eg-narrow eg-body">
${answer.length ? `<div class="eg-answer"><b>한눈에 보기</b><ul>${answer.map(a => `<li>${a}</li>`).join('')}</ul></div>` : ''}
${toc.length > 3 ? `<nav class="eg-toc" aria-label="이 글의 순서"><b>이 글의 순서</b><ol>${toc.map(([id, t]) => `<li><a href="#${id}">${esc(t.replace(/^\d+\.\s*/, ''))}</a></li>`).join('')}</ol></nav>` : ''}
${body}
${faq.length ? `<h2 id="faq">자주 묻는 질문</h2>\n${faqHtml(faq)}` : ''}
<div class="eg-ask"><b>우리 행사 조건으로 바로 물어보세요</b><p>날짜·시간·인원·모임 성격을 알려 주시면 가능 여부와 금액을 안내해 드립니다.</p><div class="row"><a class="btn btn-kakao btn-sm" href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡 문의</a><a class="btn btn-primary btn-sm" href="/#date-first">날짜·견적 확인</a><a class="btn btn-light btn-sm" href="/visit/">사전답사 신청</a></div></div>
<p class="eg-foot">이 글은 메가스팟이 대형 공간을 직접 운영하며 정리한 내용입니다. 금액과 조건은 요금표 기준이며 날짜·인원에 따라 달라집니다. 고칠 내용이 있으면 <a href="/inquiry/">문의</a>로 알려 주세요.</p>
</div>
</article>
<section class="section sec-white sec-line">
  <div class="container">
    ${hubs.length ? `<div class="pf-sec-head"><div class="eyebrow">Venues</div><h2 class="h-l mt-1">이 글과 관련된 공간 모음</h2></div>
    <div class="hub-links c3">${hubs.map(h => `<a href="${hubPath(h.slug)}"><small>공간 모음</small><b>${esc(h.og)}</b><span>${esc(h.listTitle)}을 한곳에서 봅니다.</span></a>`).join('')}</div>` : ''}
    <div class="pf-sec-head${hubs.length ? ' mt-4' : ''}"><div class="eyebrow">Read next</div><h2 class="h-l mt-1">이어서 읽기</h2></div>
    ${contentLinks(others.map(x => x.slug), 'c3')}
    <div class="pf-sec-head mt-4"><div class="eyebrow">Event guide</div><h2 class="h-m mt-1">행사 준비 가이드</h2></div>
    ${guideLinks(guideNext, 'c3')}
    <p class="mt-3"><a class="pf-link" href="/contents/">메가스팟 콘텐츠 전체 보기 →</a> · <a class="pf-link" href="/event-guide/">행사 준비 가이드 →</a> · <a class="pf-link" href="/help/">자주 묻는 질문 검색 →</a></p>
  </div>
</section>`;
  const org = { '@type': 'Organization', '@id': SITE + '/#org', name: '메가스팟', url: SITE + '/' };
  const graph = [
    { '@type': 'Article', '@id': url + '#article', headline, description: g.desc, inLanguage: 'ko', datePublished: pub, dateModified: mod, ...(g.keywords ? { keywords: g.keywords.join(', ') } : {}), image: `${SITE}/assets/img/brand/og-megaspot.jpg`,
      author: org, publisher: { '@id': SITE + '/#org' }, mainEntityOfPage: { '@type': 'WebPage', '@id': url }, articleSection: g.cat, isPartOf: { '@id': SITE + '/contents/#webpage' }, about: { '@id': SITE + '/#org' },
      speakable: { '@type': 'SpeakableSpecification', cssSelector: ['.eg-answer', 'h1'] } },
    crumbsLd(url, [['메가스팟', '/'], ...trail]), ...(faq.length ? [faqLd(url, faq)] : []),
    ...(g.steps ? [{ '@type': 'HowTo', '@id': url + '#howto', name: headline, description: g.desc, inLanguage: 'ko', step: g.steps.map(([n, t], i) => ({ '@type': 'HowToStep', position: i + 1, name: n, text: t, url: `${url}#step${i + 1}` })) }] : [])
  ];
  return page(S, { path: p, title: g.title, desc: g.desc, og: g.og, graph, article: true, published: pub, modified: mod, bodyClass: 'page-guide-article page-content-article page-content-' + g.slug, main });
}
// 메가스팟 콘텐츠 첫 화면 — 새 글과 사이트 안의 모든 읽을거리(가이드·공간 모음·목적별 안내·이벤트·도구)를 한곳에 모읍니다
function pageTitle(file) {   // 손으로 만든 화면의 h1 글자 (모음 카드 제목용)
  const m = read(file).match(/<h1[^>]*>([\s\S]*?)<\/h1>/); if (!m) throw new Error('h1 이 없습니다: ' + file);
  return text(m[1].replace(/<(small|span)[^>]*class="[^"]*(sub|desc|meta)[^"]*"[^>]*>[\s\S]*?<\/\1>/g, ''));
}
function renderContentIndex(S) {
  const I = CONTENT_INDEX, p = contentPath(''), url = SITE + p, trail = [['메가스팟 콘텐츠', p]], c = contentCtx();
  for (const g of CONTENTS) if (!I.cats.some(([cat]) => cat === g.cat)) throw new Error(g.slug + ': 갈래가 목록에 없습니다 — ' + g.cat);
  for (const [, href] of I.keywords) if (!CONTENTS.some(g => contentPath(g.slug) === href) && !existsSync(path.join(ROOT, href.slice(1), 'index.html'))) throw new Error('검색어 칩의 화면이 없습니다: ' + href);
  const card = g => `<a class="eg-card" href="${contentPath(g.slug)}"><small>${esc(g.cat)}</small><b>${esc(text(g.h1))}</b><span>${esc(g.card)}</span><em>읽어 보기 →</em></a>`;
  const faq = I.faq.map(([q, a]) => [q, typeof a === 'function' ? a(c) : a]);
  const planner = GUIDES.filter(g => !g.host);
  const purpose = ['seminar', 'workshop', 'party', 'networking', 'culture', 'class', 'community', 'popup', 'shooting'].map(id => [`/purpose/${id}/`, pageTitle(`purpose/${id}/index.html`)]);
  const play = ['draw', 'teams', 'wheel', 'bingo', 'quiz', 'balance', 'welcome'].map(id => [`/play/${id}/`, pageTitle(`play/${id}/index.html`)]);
  const brand = [['/brand/', '메가스팟 브랜드 스토리', '이름의 뜻과 시작한 이유, 다른 점 여덟 가지'], ['/about/', '메가스팟 소개', '한눈에 보는 메가스팟과 운영 원칙'], ['/about/team/', '운영진 소개', '최시준·서영주 대표가 걸어온 길'], ['/events/', '메가스팟 이벤트', '건대 1호·2호에서 열렸거나 열릴 행사'], ['/help/', '자주 묻는 질문 검색', '예약·요금·주차·음식 질문을 검색'], ['/guide/', '이용 안내', '예약 절차·환불·이용 규칙']];
  const nShown = CONTENTS.length + planner.length + HUBS.length + purpose.length + play.length + brand.length;
  const main = `
<section class="hl-hero eg-hero ct-hero">
  <div class="container">
    ${crumbs(trail)}
    <div class="eyebrow mt-2">${esc(I.eyebrow)}</div>
    <h1 class="h-xl mt-1">${I.h1}</h1>
    <p class="lead" style="max-width:64ch">${esc(I.lead)}</p>
    <ul class="ct-stats" aria-label="콘텐츠 수"><li><b>${CONTENTS.length}</b>메가스팟 콘텐츠</li><li><b>${planner.length}</b>행사 준비 가이드</li><li><b>${HUBS.length}</b>인원·목적별 공간 모음</li><li><b>${play.length}</b>무료 모임 도구</li></ul>
    <nav class="ct-jump" aria-label="콘텐츠 갈래로 이동">${I.cats.map(([cat], i) => `<a href="#cat-${i + 1}">${esc(cat)}</a>`).join('')}<a href="#guides">행사 준비 가이드</a><a href="#venues">공간 모음</a><a href="#purpose">목적별 안내</a><a href="#tools">모임 도구</a><a href="#faq">자주 묻는 질문</a></nav>
  </div>
</section>
<section class="section" id="keywords" aria-labelledby="ct-kw">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">Search</div><h2 class="h-l mt-1" id="ct-kw">찾는 말로 바로 가기</h2><p class="lead">자주 찾는 말과 그 답이 있는 화면을 이어 두었습니다.</p></div>
    <ul class="ct-chips">${I.keywords.map(([k, href]) => `<li><a href="${href}">${esc(k)}</a></li>`).join('')}</ul>
  </div>
</section>
${I.cats.map(([cat, lead], i) => `<section class="section${i % 2 ? '' : ' sec-white sec-line'}" id="cat-${i + 1}">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">${String(i + 1).padStart(2, '0')} · Contents</div><h2 class="h-l mt-1">${esc(cat)}</h2><p class="lead">${esc(lead)}</p></div>
    <div class="eg-list">${CONTENTS.filter(g => g.cat === cat).map(card).join('')}</div>${i === 0 ? `
    <div class="hub-links c3 mt-3">${brand.map(([h, t, d]) => `<a href="${h}"><small>메가스팟</small><b>${esc(t)}</b><span>${esc(d)}</span></a>`).join('')}</div>` : ''}
  </div>
</section>`).join('\n')}
<section class="section sec-white sec-line" id="guides">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">${String(I.cats.length + 1).padStart(2, '0')} · Event guide</div><h2 class="h-l mt-1">행사 준비 가이드 ${planner.length}편</h2><p class="lead">장소 고르기부터 예산, 큐시트, 음식, 초대까지 큰 모임을 준비하는 담당자를 위한 글입니다.</p></div>
    ${GUIDE_INDEX.cats.filter(([cat]) => planner.some(g => g.cat === cat)).map(([cat]) => `<h3 class="h-m mt-3">${esc(cat)}</h3>${guideLinks(planner.filter(g => g.cat === cat).map(g => g.slug), 'c3')}`).join('\n    ')}
    <p class="mt-3"><a class="pf-link" href="/event-guide/">행사 준비 가이드 첫 화면 →</a></p>
  </div>
</section>
<section class="section" id="venues">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">${String(I.cats.length + 2).padStart(2, '0')} · Venues</div><h2 class="h-l mt-1">인원·목적·지역별 공간 모음</h2><p class="lead">50명·100명·200명 행사장부터 송년회·워크숍·팝업 장소까지, 조건별로 바로 공간을 찾아보세요.</p></div>
    ${hubNav('')}
  </div>
</section>
<section class="section sec-white sec-line" id="purpose">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">${String(I.cats.length + 3).padStart(2, '0')} · Purpose</div><h2 class="h-l mt-1">목적별 안내 · 메가스팟 건대</h2><p class="lead">건대 직영 홀에서 세미나, 워크숍, 파티, 공연, 촬영을 열 때의 배치와 요금 예시입니다.</p></div>
    <div class="hub-links c3">${purpose.map(([h, t]) => `<a href="${h}"><small>목적별 안내</small><b>${esc(t)}</b></a>`).join('')}</div>
  </div>
</section>
<section class="section" id="tools">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">${String(I.cats.length + 4).padStart(2, '0')} · Free tools</div><h2 class="h-l mt-1">무료 모임 도구</h2><p class="lead">경품 추첨, 팀 나누기, 돌림판, 빙고, 퀴즈, 밸런스 게임, 웰컴 스크린을 설치 없이 큰 화면에 띄워 씁니다.</p></div>
    <div class="hub-links c3">${play.map(([h, t]) => `<a href="${h}"><small>모임 도구</small><b>${esc(t)}</b></a>`).join('')}</div>
  </div>
</section>
<section class="section sec-white sec-line" id="faq">
  <div class="container">
    <div class="pf-sec-head"><div class="eyebrow">FAQ</div><h2 class="h-l mt-1">메가스팟에 대해 자주 묻는 질문</h2></div>
    ${faqHtml(faq)}
    <p class="mt-3 small muted">더 많은 질문은 <a class="pf-link" href="/help/">자주 묻는 질문 검색</a>에서 찾을 수 있습니다.</p>
  </div>
</section>
<section class="section" aria-labelledby="ct-cta">
  <div class="container">
    <div class="ct-cta"><div><h2 class="h-m" id="ct-cta">읽고 나서, 우리 행사로 물어보세요</h2><p>날짜·시간·인원·모임 성격을 알려 주시면 가능 여부와 금액을 안내해 드립니다. 상담 평일 10:00–19:00.</p></div>
    <div class="row"><a class="btn btn-kakao" href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡 문의</a><a class="btn btn-primary" href="/#date-first">날짜·견적 확인</a><a class="btn btn-light" href="/inquiry/">예약·견적 문의</a></div></div>
  </div>
</section>`;
  const parts = [...CONTENTS.map(g => ({ '@type': 'Article', headline: text(g.h1), url: SITE + contentPath(g.slug) })), ...planner.map(g => ({ '@type': 'Article', headline: text(g.h1), url: SITE + guidePath(g.slug) }))];
  const graph = [
    { '@type': 'CollectionPage', '@id': url + '#webpage', url, name: I.title, description: I.desc, inLanguage: 'ko', dateModified: CONTENTS.map(g => g.updated || g.date || CONTENT_UPDATED).sort().pop(), isPartOf: { '@id': SITE + '/#website' }, publisher: { '@id': SITE + '/#org' }, about: { '@id': SITE + '/#org' }, breadcrumb: { '@id': url + '#breadcrumb' },
      mainEntity: { '@type': 'ItemList', name: '메가스팟 콘텐츠', numberOfItems: parts.length, itemListElement: parts.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: x.url, name: x.headline })) } },
    crumbsLd(url, [['메가스팟', '/'], ...trail]), faqLd(url, faq)
  ];
  if (nShown < 40) throw new Error('콘텐츠 첫 화면 연결 수가 너무 적습니다: ' + nShown);
  return page(S, { path: p, title: I.title, desc: I.desc, og: I.og, graph, bodyClass: 'page-guide page-content-index', main,
    headExtra: `<link rel="stylesheet" href="/assets/css/contents.css?v=${createHash('sha256').update(read('assets/css/contents.css')).digest('hex').slice(0, 12)}">\n` });
}

// ---------- 모으기 ----------
// 만든 페이지 목록: [{ path, file, html, title, desc, updated, priority }]
export function buildPages() {
  const S = shell(), SP = spaces(), out = [];
  const add = (p, html, title, desc, updated, priority) => out.push({ path: p, file: p.slice(1) + 'index.html', html, title, desc, updated, priority });
  add('/venues/', renderHubIndex(S, SP), HUB_INDEX.title, HUB_INDEX.desc, HUB_UPDATED, '0.9');
  for (const h of HUBS) add(hubPath(h.slug), renderHub(S, SP, h), h.title, h.desc, HUB_UPDATED, '0.8');
  add('/event-guide/', renderGuideIndex(S), GUIDE_INDEX.title, GUIDE_INDEX.desc, GUIDES.map(g => g.updated || g.date || GUIDE_UPDATED).sort().pop(), '0.7');
  for (const g of GUIDES) add(guidePath(g.slug), renderGuide(S, g), g.title, g.desc, g.updated || g.date || GUIDE_UPDATED, '0.7');
  add('/contents/', renderContentIndex(S), CONTENT_INDEX.title, CONTENT_INDEX.desc, CONTENTS.map(g => g.updated || g.date || CONTENT_UPDATED).sort().pop(), '0.8');
  for (const g of CONTENTS) add(contentPath(g.slug), renderContent(S, g), g.title, g.desc, g.updated || g.date || CONTENT_UPDATED, '0.7');
  // 단체 행사 담당자 안내 (/group/) — 메일·공간 제안서와 함께 보내는 한 장 안내 (2026-12-12)
  const hashOf = f => createHash('sha256').update(read(f)).digest('hex').slice(0, 12);
  const gp = groupPage(contentCtx(), { esc, man, won, SITE, crumbs, crumbsLd, faqLd });
  add(GROUP.path, page(S, { path: GROUP.path, title: GROUP.title, desc: GROUP.desc, og: GROUP.og, graph: gp.graph, bodyClass: 'page-group', main: gp.main,
    headExtra: `<meta name="keywords" content="${esc(GROUP.keywords)}">\n<link rel="stylesheet" href="/assets/css/group.css?v=${hashOf('assets/css/group.css')}">\n`,
    scripts: `<script src="/assets/js/pages/group.js?v=${hashOf('assets/js/pages/group.js')}"></script>\n` }), GROUP.title, GROUP.desc, GROUP.updated, '0.9');
  return out;
}
const START = 'seo-pages:start', END = 'seo-pages:end';
function block(src, body, before) {   // 표시된 구간을 바꾸고, 없으면 before 앞에 넣습니다
  const re = new RegExp(`[ \\t]*<!-- ${START}[^>]*-->[\\s\\S]*?<!-- ${END} -->\\n?`);
  const next = `  <!-- ${START} · tools/seo-pages/build.mjs 가 만드는 구간입니다. 손으로 고치지 마세요 -->\n${body}\n  <!-- ${END} -->\n`;
  if (re.test(src)) return src.replace(re, next);
  const i = src.lastIndexOf(before); if (i < 0) throw new Error(before + ' 를 찾지 못했습니다');
  return src.slice(0, i) + next + src.slice(i);
}
const rfc822 = d => { const t = new Date(d + 'T09:00:00+09:00'), k = new Date(t.getTime() + 9 * 3600e3); return `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][k.getUTCDay()]}, ${String(k.getUTCDate()).padStart(2, '0')} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][k.getUTCMonth()]} ${k.getUTCFullYear()} 09:00:00 +0900`; };
export function buildFeeds(pages) {
  const sitemap = block(read('sitemap.xml'), pages.map(p => `  <url><loc>${SITE}${p.path}</loc><lastmod>${p.updated}</lastmod><changefreq>weekly</changefreq><priority>${p.priority}</priority></url>`).join('\n'), '</urlset>');
  const items = pages.map(p => `  <item>\n   <title>${esc(p.title)}</title>\n   <link>${SITE}${p.path}</link>\n   <guid isPermaLink="true">${SITE}${p.path}</guid>\n   <description>${esc(p.desc)}</description>\n   <pubDate>${rfc822(p.updated)}</pubDate>\n  </item>`).join('\n');
  const latest = pages.map(p => p.updated).sort().pop();
  let rss = block(read('rss.xml'), items, '</channel>');
  rss = rss.replace(/<lastBuildDate>([^<]*)<\/lastBuildDate>/, (m, d) => new Date(d).getTime() >= new Date(latest + 'T09:00:00+09:00').getTime() ? m : `<lastBuildDate>${rfc822(latest)}</lastBuildDate>`);
  return { 'sitemap.xml': sitemap, 'rss.xml': rss };
}
// ---------- 다른 화면에 넣는 구간 ----------
// 소개 화면의 '한눈에 보는 메가스팟' — 검색엔진과 AI 가 그대로 옮겨 적기 쉬운 사실 표 (값은 공간·요금 데이터에서)
function factsHtml() {
  const SP = spaces(), P = pricing(), s = id => { const x = SP.list.find(v => v.id === id); if (!x) throw new Error('공간 정보 없음: ' + id); return x; };
  const g1 = s('megaspot-gundae'), g2 = s('megaspot-gundae-2'), from = P.hourly.wd.morning + P.surcharge.amount, hh = h => String(h % 24).padStart(2, '0') + ':00';
  const rows = [
    ['메가스팟이란', '50명 이상 모이는 대형·초대형 공간을 찾고 예약하는 공간 대관 플랫폼입니다. 직접 운영하는 공간과 호스트가 등록한 공간을 같은 형식으로 보여 줍니다.'],
    ['직영 공간', `<a href="/spaces/megaspot-gundae/">메가스팟 건대 1호</a> — ${g1.area.pyeong}평(약 ${g1.area.m2.toLocaleString('ko-KR')}㎡) · 최대 ${g1.capacity.max}명<br><a href="/spaces/megaspot-gundae-2/">메가스팟 건대 2호</a> — ${g2.area.pyeong}평(약 ${g2.area.m2.toLocaleString('ko-KR')}㎡) · 최대 ${g2.capacity.max}명`],
    ['위치', `${esc(PLACE.withJibun).replace(/(\d+-\d+)/, '<span class="nw">$1</span>')} · ${esc(PLACE.transit)}`],   // 지번은 줄이 나뉘지 않게 (2026-12-12 모바일 줄바꿈 정리에 맞춤)
    ['이용 시간', `${hh(P.openFrom)}부터 다음 날 ${hh(P.openTo)}까지 · ${P.minHours}시간 단위 예약`],
    ['요금', `기준 인원 ${P.people.base}명 포함 1시간 총 ${man(from)}부터 (평소 월–목 아침, 시간당 ${man(P.hourly.wd.morning)} + 예약 1건당 ${man(P.surcharge.amount)}). ${P.people.base + 1}명째부터 1명당 ${man(P.people.extra)}. 부가세 포함. <a href="/spaces/megaspot-gundae/pricing/">요금표</a>`],
    ['보증금', `${man(P.deposit.amount)} (이용료와 따로 받고, 이용 뒤 확인하고 돌려 드립니다)`],
    ['공간료에 포함', esc(P.includedShort.replace(/은 공간료에 들어 있습니다\.$/, '')) + ' (건대 1호 기준 · 2호는 빔프로젝터 2대)'],
    ['주차', `건물 주차장 ${g1.parking.spaces}여 대 (유료) · <a href="/parking/">주차 안내</a>`],
    ['함께 준비하는 것', '<a href="/catering/">출장뷔페</a> · <a href="/reception/">케이터링</a> · <a href="/cocktail/">출장 칵테일</a> · <a href="/mc/">사회자 섭외</a> · <a href="/planning/">행사 준비 맡기기</a>'],
    ['문의', '<a href="tel:01023849580" data-phone>010-2384-9580</a> · <a href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡 채널</a> · <a href="/inquiry/">예약·견적 문의</a> (평일 10:00–19:00)'],
    ['공간 입점', `최대 인원 50명 이상 또는 면적 50평 이상인 공간. 입점·등록·이용료와 예약 수수료가 모두 무료(기간 제한 없음) · <a href="/host/">입점 안내</a>`]
  ];
  return `<section class="section sec-white sec-line" id="facts">
  <div class="container">
    <div class="eyebrow">At a glance</div>
    <h2 class="h-l mt-1">한눈에 보는 메가스팟</h2>
    <dl class="about-facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <p class="small muted mt-2">요금과 조건은 ${esc(P.version.replace(/^.*?(v[\d.]+).*$/, '요금표 $1'))} 기준이며, 날짜·요일·인원에 따라 달라집니다. 정확한 금액은 <a class="read-more" href="/inquiry/">예약 신청 화면</a>에서 계산됩니다.</p>
  </div>
</section>`;
}
function mark(src, name, body, anchor, where) {   // <!-- seo-pages:이름 --> 구간을 바꾸고, 없으면 anchor 앞(뒤)에 넣습니다
  const a = `<!-- seo-pages:${name} · tools/seo-pages/build.mjs 가 만드는 구간입니다. 손으로 고치지 마세요 -->`, b = `<!-- /seo-pages:${name} -->`;
  const re = new RegExp(`<!-- seo-pages:${name}[^>]*-->[\\s\\S]*?<!-- /seo-pages:${name} -->\\n?`), next = `${a}\n${body}\n${b}\n`;
  if (re.test(src)) return src.replace(re, () => next);
  const i = src.indexOf(anchor); if (i < 0) throw new Error(name + ': 넣을 자리를 찾지 못했습니다 — ' + anchor);
  const at = where === 'after' ? i + anchor.length : i;
  return src.slice(0, at) + (where === 'after' ? '\n' : '') + next + src.slice(at);
}
// llms.txt 의 ‘공간 모음’과 ‘행사 준비 가이드’ 목록 — 모음이나 글을 더하면 여기서 함께 늘어납니다 (나머지 내용은 손으로 씁니다)
function llmsText() {
  const src = read('llms.txt'), a = '## 인원·목적별 공간 모음', b = '## 식음료와 행사 준비', ci = src.indexOf('## 메가스팟 콘텐츠'), i = ci >= 0 && ci < src.indexOf(a) ? ci : src.indexOf(a), j = src.indexOf(b);   // 메가스팟 콘텐츠 구간(2026-12-08)도 이 도구가 씁니다
  if (i < 0 || j < i) throw new Error('llms.txt 에서 목록을 넣을 자리를 찾지 못했습니다');
  const hub = slug => HUBS.find(h => h.slug === slug), planner = GUIDES.filter(g => !g.host);
  const hubs = NAV.map(g => `### ${g.group}별\n\n${g.items.map(([slug]) => `- [${hub(slug).og}](${SITE}${hubPath(slug)})`).join('\n')}`).join('\n\n');
  const guides = GUIDE_INDEX.cats.filter(([cat]) => planner.some(g => g.cat === cat)).map(([cat]) => `### ${cat}\n\n${planner.filter(g => g.cat === cat).map(g => `- [${text(g.h1)}](${SITE}${guidePath(g.slug)}): ${g.card}`).join('\n')}`).join('\n\n');
  const ct = `## 메가스팟 콘텐츠\n\n- [메가스팟 콘텐츠 전체](${SITE}/contents/): 메가스팟 소개·예약 방법·건대 대관 가이드·행사별 아이디어·장소 비교 글 ${CONTENTS.length}편과 사이트 안의 가이드·공간 모음을 한곳에\n${CONTENTS.map(g => `- [${text(g.h1)}](${SITE}${contentPath(g.slug)}): ${g.card}`).join('\n')}\n\n`;
  return src.slice(0, i) + ct + `${a}\n\n- [초대형 공간 모음](${SITE}/venues/): 인원·목적·시간·지역별 대형 공간 모음의 첫 화면\n\n${hubs}\n\n## 행사 준비 가이드\n\n- [행사 준비 가이드 전체 목록](${SITE}/event-guide/): 큰 모임을 준비하는 담당자를 위한 글 ${planner.length}편\n\n${guides}\n\n` + src.slice(j);
}
// 서비스·공간 화면 아래쪽의 ‘함께 읽으면 좋은 글’ — 관련 글로 이어지는 길을 만들어 둡니다
function relatedHtml(slugs) {
  const pick = slugs.map(slug => { const g = GUIDES.find(x => x.slug === slug); if (!g) throw new Error('함께 읽을 글이 없습니다: ' + slug); return g; });
  return `<section class="section sec-white sec-line" id="read-next"><div class="container"><div class="eyebrow">Event guide</div><h2 class="h-m">함께 읽으면 좋은 글</h2><nav class="read-next" aria-label="관련 행사 준비 가이드">${pick.map(g => `<a href="${guidePath(g.slug)}"><b>${esc(text(g.h1))} →</b><span>${esc(g.card)}</span></a>`).join('')}</nav><p class="mt-2 small"><a class="read-more" href="/event-guide/">행사 준비 가이드 모두 보기 →</a></p></div></section>`;
}
export function buildBlocks() {
  return {
    ...Object.fromEntries(Object.entries(RELATED).map(([file, slugs]) => [file, mark(read(file), 'related', relatedHtml(slugs), '</main>', 'before')])),
    'llms.txt': llmsText(),
    'about/index.html': mark(read('about/index.html'), 'facts', factsHtml(), '<section class="section">', 'before')
  };
}
export function buildAll() {
  const pages = buildPages(), files = Object.fromEntries(pages.map(p => [p.file, publicDesign(p.file, p.html)]));
  return { pages, files: { ...files, ...buildFeeds(pages), ...buildBlocks() } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'), { files } = buildAll(); let changed = 0;
  for (const [file, body] of Object.entries(files)) {
    const full = path.join(ROOT, file), cur = existsSync(full) ? readFileSync(full, 'utf8') : null;
    if (cur === body) continue; changed++;
    if (check) { console.log('다름: ' + file); continue; }
    mkdirSync(path.dirname(full), { recursive: true }); writeFileSync(full, body); console.log('씀: ' + file);
  }
  console.log(check ? (changed ? `${changed}개 파일이 최신이 아닙니다. node tools/seo-pages/build.mjs 를 실행하세요.` : '모두 최신입니다.') : `${Object.keys(files).length}개 가운데 ${changed}개를 고쳤습니다.`);
  if (check && changed) process.exit(1);
}
