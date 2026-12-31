#!/usr/bin/env node
// 인스타그램 게시물 화면 만들기 (2026-12-31)
//
//   node tools/instagram/build.mjs           → 아래 파일을 다시 만듭니다
//   node tools/instagram/build.mjs --check   → 저장된 파일이 최신인지 확인만 합니다 (다르면 종료 코드 1 · 테스트용)
//
// 만드는 것
//  · instagram/index.html                      모아보기 화면
//  · index.html                                첫 화면 구간      (<!-- instagram:home:start --> … end)
//  · spaces/megaspot-gundae(-2)/index.html     호점 상세 구간    (<!-- instagram:venue:start --> … end)
//  · functions/api/_instagram_known.js         저장소에 담은 게시물 번호 (자동으로 가져올 때 겹치지 않게)
//  · sitemap.xml · llms.txt                    인스타그램 구간
// 내용은 posts.mjs 한 곳에 있습니다. 머리말·꼬리말은 about/index.html 에서 가져옵니다.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { publicDesign } from '../public-design.mjs';
import { ACCOUNT, CATS, POSTS, SKIP, VENUE_PICKS } from './posts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = 'https://megaspot.kr';
const read = p => readFileSync(path.join(ROOT, p), 'utf8');
const has = p => existsSync(path.join(ROOT, p.replace(/^\//, '')));
const hashOf = p => createHash('sha256').update(readFileSync(path.join(ROOT, p))).digest('hex').slice(0, 12);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ld = o => JSON.stringify(o).replace(/</g, '\\u003c');
const img = (code, n) => `/assets/img/instagram/${code}-${n}.webp`;
const permalink = p => `https://www.instagram.com/${p.kind === 'reel' ? 'reel' : 'p'}/${p.code}/`;
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const LATEST = POSTS.map(p => p.at).sort().pop();

// 화면(assets/js/instagram.js)과 서버(_instagram.js)가 함께 쓰는 모양
export const view = p => ({ code: p.code, kind: p.kind, cats: p.cats, tag: p.cats.map(c => CATS[c]).join(' · '), title: p.title, text: p.text, ...(p.note ? { note: p.note } : {}), cta: p.cta,
  cover: img(p.code, 'cover'), link: permalink(p),
  ...(p.kind === 'reel' ? { video: `/assets/video/instagram/${p.code}.mp4`, len: clock(p.sec) } : { slides: p.slides.map(([n, alt]) => ({ src: img(p.code, n), alt })) }) });

function validate() {
  const seen = new Set();
  for (const p of POSTS) {
    if (seen.has(p.code)) throw new Error('게시물이 겹칩니다: ' + p.code); seen.add(p.code);
    for (const c of p.cats) if (!CATS[c]) throw new Error('없는 분류: ' + c);
    const v = view(p);
    for (const f of [v.cover, v.video, ...(v.slides || []).map(s => s.src)].filter(Boolean)) if (!has(f)) throw new Error('파일이 없습니다: ' + f);
  }
  for (const c of Object.values(VENUE_PICKS).flat()) if (!seen.has(c)) throw new Error('없는 게시물: ' + c);
}
const card = (p, h = 'h3') => { const v = view(p), reel = p.kind === 'reel';
  return `<a class="ig-card is-${p.kind}" href="${v.link}" target="_blank" rel="noopener" data-ig="${p.code}" data-cats="${p.cats.join(' ')}"><span class="ig-ph"><img src="${v.cover}" alt="" width="640" height="${reel ? 1136 : 640}" loading="lazy" decoding="async">`
    + (reel ? `<span class="ig-badge"><svg viewBox="0 0 10 12" aria-hidden="true"><path d="M0 0l10 6-10 6z"/></svg><span class="ig-sr">영상 길이 </span>${v.len}</span>` : p.slides.length > 1 ? `<span class="ig-badge">사진 ${p.slides.length}장</span>` : '')
    + `</span><${h}>${esc(p.title)}</${h}><span class="ig-tag">${esc(v.tag)}</span></a>`; };
const data = list => `<script type="application/json" data-ig-data>${ld(list.map(view))}</script>`;
const pick = codes => codes.map(c => POSTS.find(p => p.code === c));
const follow = `<a class="ig-follow" href="${ACCOUNT.url}" target="_blank" rel="noopener">@${ACCOUNT.handle}<span class="ig-sr"> 인스타그램 새 창으로 열기</span> <span aria-hidden="true">↗</span></a>`;

const homeBlock = () => { const list = POSTS.filter(p => p.home);
  return `<section class="ig-band" id="instagram" aria-labelledby="home-ig-title" data-ig-root data-ig-live="home">
    <div class="ms-wrap">
      <div class="ig-head"><div><p class="ms-kicker">INSTAGRAM</p><h2 id="home-ig-title">영상으로 먼저 둘러보기</h2></div>${follow}</div>
      <div class="ig-row" data-ig-list="reel">${list.map(p => card(p)).join('')}</div>
      <a class="ig-more" href="/instagram/">릴스·사진 모두 보기</a>
    </div>
    ${data(list)}
  </section>`; };
const venueBlock = n => { const list = pick(VENUE_PICKS[n]);
  return `<section class="section ig-band" id="instagram" aria-labelledby="venue-ig-title" data-ig-root>
  <div class="container">
    <div class="ig-head"><h2 class="h-l" id="venue-ig-title">영상으로 보는 ${n}호점</h2>${follow}</div>
    <div class="ig-row three" data-ig-list="reel">${list.map(p => card(p)).join('')}</div>
    <a class="ig-more" href="/instagram/#hall${n}">${n}호점 릴스·사진 더 보기</a>
  </div>
  ${data(list)}
</section>`; };

function patch(file, name, block, before) {
  const src = read(file), a = `<!-- instagram:${name}:start · tools/instagram/build.mjs 가 만드는 구간입니다. 손으로 고치지 마세요 -->`, b = `<!-- instagram:${name}:end -->`;
  const re = new RegExp(`<!-- instagram:${name}:start[^>]*-->[\\s\\S]*?<!-- instagram:${name}:end -->`), next = `${a}\n${block}\n${b}`;
  let out;
  if (re.test(src)) out = src.replace(re, () => next);
  else { const i = src.indexOf(before); if (i < 0) throw new Error(file + ' 에서 넣을 자리를 찾지 못했습니다: ' + before); out = src.slice(0, i) + next + '\n' + src.slice(i); }
  const css = `<link rel="stylesheet" href="/assets/css/instagram.css?v=${hashOf('assets/css/instagram.css')}">`, js = `<script src="/assets/js/instagram.js?v=${hashOf('assets/js/instagram.js')}" defer></script>`;
  out = /<link rel="stylesheet" href="\/assets\/css\/instagram\.css[^>]*>/.test(out) ? out.replace(/<link rel="stylesheet" href="\/assets\/css\/instagram\.css[^>]*>/, css) : out.replace('</head>', css + '\n</head>');
  return /<script src="\/assets\/js\/instagram\.js[^>]*><\/script>/.test(out) ? out.replace(/<script src="\/assets\/js\/instagram\.js[^>]*><\/script>/, js) : out.replace('</body>', js + '\n</body>');
}

function hub() {
  const about = read('about/index.html');
  const hs = about.indexOf('<a class="skip-link"'), he = about.indexOf('<main'), fs = about.indexOf('<footer class="site-footer">'), fe = about.indexOf('</footer>');
  if (hs < 0 || he < 0 || fs < 0 || fe < 0) throw new Error('about/index.html 에서 머리말·꼬리말을 찾지 못했습니다');
  const stats = (about.slice(fe).match(/<script defer src="https:\/\/choisijun\.com\/k1\.js"[^>]*><\/script>/) || [''])[0], naver = (about.match(/<meta name="naver-site-verification" content="[^"]*">/) || [''])[0];
  const url = SITE + '/instagram/', title = '메가스팟 인스타그램 | 건대 1·2호점 릴스·사진 모아보기', desc = '메가스팟 건대 1호점과 2호점의 공간 소개 릴스, 연회 세팅과 식음료 사진을 한곳에서 볼 수 있습니다. 마음에 드는 장면을 고르면 그 호점의 날짜와 견적을 바로 확인할 수 있습니다.';
  const reels = POSTS.filter(p => p.kind === 'reel'), posts = POSTS.filter(p => p.kind === 'post');
  const graph = [{ '@type': 'CollectionPage', '@id': url + '#webpage', url, name: title, description: desc, inLanguage: 'ko-KR', isPartOf: { '@id': SITE + '/#website' }, about: { '@id': SITE + '/#org' }, dateModified: LATEST,
      mainEntity: { '@type': 'ItemList', numberOfItems: reels.length, itemListElement: reels.map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'VideoObject', '@id': url + '#' + p.code, name: '메가스팟 ' + p.title, description: p.text, thumbnailUrl: SITE + img(p.code, 'cover'), contentUrl: `${SITE}/assets/video/instagram/${p.code}.mp4`, uploadDate: p.at + 'T12:00:00+09:00', duration: `PT${p.sec}S`, url: url + '#' + p.code } })) } },
    { '@type': 'BreadcrumbList', itemListElement: [['메가스팟', SITE + '/'], ['인스타그램', url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) }];
  const main = `<div class="ig-page" data-ig-root data-ig-live="all">
  <section class="ig-hero"><div class="container">
    <h1>우리 행사와 비슷한<br>장면을 찾아보세요</h1>
    <p>메가스팟 인스타그램에 올린 릴스와 사진입니다. 누르면 크게 보고, 그 자리에서 날짜와 견적을 확인할 수 있습니다.</p>
    ${follow}
  </div></section>
  <div class="ig-filter" role="group" aria-label="골라 보기"><div class="container">
    <button type="button" data-ig-cat="" aria-pressed="true">전체</button>${Object.entries(CATS).map(([k, v]) => `<button type="button" data-ig-cat="${k}" aria-pressed="false"${POSTS.some(p => p.cats.includes(k)) ? '' : ' hidden'}>${v}</button>`).join('')}
  </div></div>
  <section class="section ig-sec" data-ig-sec aria-labelledby="ig-reels"><div class="container">
    <h2 id="ig-reels">릴스</h2>
    <div class="ig-grid is-reels" data-ig-list="reel">${reels.map(p => card(p)).join('')}</div>
  </div></section>
  <section class="section ig-sec" data-ig-sec aria-labelledby="ig-posts"><div class="container">
    <h2 id="ig-posts">사진</h2>
    <div class="ig-grid is-posts" data-ig-list="post">${posts.map(p => card(p)).join('')}</div>
  </div></section>
  <section class="section ig-end"><div class="container"><div><h2>날짜와 인원이 정해졌나요?</h2><p>두 호점의 예약 현황과 예상 금액을 바로 비교할 수 있습니다.</p></div><div class="ig-end-cta"><a class="btn btn-primary" href="/#date-first">날짜·견적 확인</a><a class="btn btn-light" href="/visit/">사전답사 신청</a></div></div></section>
  ${data(POSTS)}
</div>`;
  const image = SITE + '/assets/img/brand/og-megaspot.jpg';
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="author" content="메가스팟 MEGASPOT">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<meta name="NaverBot" content="All">
<meta name="Yeti" content="All">
<meta name="theme-color" content="#F1EFEB">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="메가스팟 MEGASPOT">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="메가스팟 인스타그램 모아보기">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:alt" content="메가스팟 건대 1·2호점">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="메가스팟 인스타그램 모아보기">
<meta name="twitter:description" content="${desc}">
<meta name="twitter:image" content="${image}">
${naver}
<link rel="icon" href="/assets/img/brand/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/img/brand/apple-touch-icon.png">
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Black+Han+Sans&display=swap">
<link rel="stylesheet" href="/assets/css/site.css?v=${hashOf('assets/css/site.css')}">
<link rel="stylesheet" href="/assets/css/instagram.css?v=${hashOf('assets/css/instagram.css')}">
<script type="application/ld+json">${ld({ '@context': 'https://schema.org', '@graph': graph })}</script>
<link rel="stylesheet" href="/assets/css/mobile-viewport.css?v=${hashOf('assets/css/mobile-viewport.css')}">
<script src="/assets/js/mobile-viewport.js?v=${hashOf('assets/js/mobile-viewport.js')}" defer></script>
</head>
<body class="page-instagram">
${about.slice(hs, he).trimEnd()}
<main id="main">
${main}
</main>

${about.slice(fs, fe + '</footer>'.length)}
<script src="/assets/js/site.js?v=${hashOf('assets/js/site.js')}"></script>
<script src="/assets/js/instagram.js?v=${hashOf('assets/js/instagram.js')}" defer></script>
${stats}
</body>
</html>
`;
}
function sitemap() {
  const src = read('sitemap.xml'), re = /[ \t]*<!-- instagram:start[^>]*-->[\s\S]*?<!-- instagram:end -->\n?/;
  const next = `  <!-- instagram:start · tools/instagram/build.mjs 가 만드는 구간입니다. 손으로 고치지 마세요 -->\n  <url><loc>${SITE}/instagram/</loc><lastmod>2026-12-31</lastmod><changefreq>weekly</changefreq><priority>0.6</priority></url>\n  <!-- instagram:end -->\n`;
  if (re.test(src)) return src.replace(re, () => next);
  const i = src.lastIndexOf('</urlset>'); return src.slice(0, i) + next + src.slice(i);
}
function llms() {
  const src = read('llms.txt'), body = `## 메가스팟 인스타그램\n\n- [메가스팟 인스타그램 모아보기](${SITE}/instagram/): 공식 계정 @${ACCOUNT.handle}의 공간 소개 릴스 ${POSTS.filter(p => p.kind === 'reel').length}편과 연회 세팅·식음료 사진\n`;
  const re = /## 메가스팟 인스타그램\n[\s\S]*?(?=\n## )/;
  if (re.test(src)) return src.replace(re, () => body);
  const at = src.indexOf('## 외국어 안내'); if (at < 0) throw new Error('llms.txt 에서 넣을 자리를 찾지 못했습니다');
  return src.slice(0, at) + body + '\n' + src.slice(at);
}
export function buildAll() {
  validate();
  const files = { 'instagram/index.html': hub(),
    'index.html': patch('index.html', 'home', homeBlock(), '<section class="home-help" id="help"'),
    'spaces/megaspot-gundae/index.html': patch('spaces/megaspot-gundae/index.html', 'venue', venueBlock(1), '<!-- ===== ② 내부 배치와 동선 ===== -->'),
    'spaces/megaspot-gundae-2/index.html': patch('spaces/megaspot-gundae-2/index.html', 'venue', venueBlock(2), '<!-- ===== 공간 구조와 동선 ===== -->') };
  for (const f of Object.keys(files)) files[f] = publicDesign(f, files[f]);
  files['functions/api/_instagram_known.js'] = `// tools/instagram/build.mjs 가 만드는 파일입니다. 손으로 고치지 마세요.\n// 저장소에 담아 둔 게시물 — 자동으로 가져올 때 건너뜁니다.\nexport const KNOWN_CODES = ${JSON.stringify([...POSTS.map(p => p.code), ...Object.keys(SKIP)])};\nexport const BUILT_IN = ${POSTS.length};\n`;
  files['sitemap.xml'] = sitemap(); files['llms.txt'] = llms();
  return { files, posts: POSTS };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check'), { files } = buildAll(), stale = [];
  for (const [f, body] of Object.entries(files)) {
    const p = path.join(ROOT, f); if (existsSync(p) && readFileSync(p, 'utf8') === body) continue;
    stale.push(f); if (!check) { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, body); }
  }
  if (check && stale.length) { console.log('다시 만들어야 하는 파일:\n' + stale.join('\n') + '\n→ node tools/instagram/build.mjs'); process.exit(1); }
  console.log(check ? '인스타그램 화면이 모두 최신입니다.' : stale.length ? '고친 파일:\n' + stale.join('\n') : '바뀐 것이 없습니다.');
}
