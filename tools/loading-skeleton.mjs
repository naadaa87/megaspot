#!/usr/bin/env node
// 로딩 스켈레톤을 공개 화면에 넣습니다.
//   node tools/loading-skeleton.mjs          넣거나 고치기
//   node tools/loading-skeleton.mjs --check  점검만 (빠졌거나 오래된 파일이 있으면 실패)
//
//  1) 덮개(BOOT): 스크립트가 첫 화면을 다시 짜는 페이지. 다 짜일 때까지 완성 모양의 스켈레톤으로 덮습니다.
//     assets/js/site.js 가 걷어 내고, 스크립트가 실패해도 skeleton.css 의 애니메이션이 6초 뒤 걷습니다.
//  2) 자리(SLOTS): 데이터를 불러오는 목록·상세. '불러오는 중…' 글자 대신 보여 줍니다.
//     스크립트가 다시 그릴 때는 같은 모양을 MEGASPOT.skeleton(종류, 문구) 로 만듭니다.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const b = (cls, n = 1) => `<i class="sk ${cls}"></i>`.repeat(n);
const HALL = `<div class="bs-hall"><div class="bs-head"><div>${b('bs-k')}${b('bs-h')}${b('bs-l')}</div><div class="bs-btns">${b('bs-btn', 2)}</div></div><div class="bs-mosaic">${b('', 3)}</div><div class="bs-facts">${b('', 4)}</div></div>`;
const FOOD = `<div class="container bs-food"><div class="bs-copy">${b('bs-l')}${b('bs-h')}${b('bs-l bs-wide')}${b('bs-l')}<div class="bs-btns">${b('bs-btn', 2)}</div></div>${b('bs-cover')}${b('bs-bar')}</div>`;
const FORM = `<div class="container bs-form">${b('bs-k')}${b('bs-h')}${b('bs-l bs-wide')}${b('bs-band')}<div class="bs-cols"><div>${b('bs-field', 5)}</div>${b('bs-panel')}</div></div>`;
export const BOOT = {
  'spaces/megaspot-gundae/index.html': HALL, 'spaces/megaspot-gundae-2/index.html': HALL,
  'reception/index.html': FOOD, 'catering/index.html': FOOD, 'cocktail/index.html': FOOD,
  'inquiry/index.html': FORM
};
const COUNT = { cards: 3, list: 4, detail: 1, calendar: 2 };
export const slot = (kind, text) => `<div class="sk-slot sk-${kind}" role="status"><span class="sr-only">${text}</span>${'<i></i>'.repeat(COUNT[kind])}</div>`;
// 파일 → [원래 자리, 종류, 문구]
const T = (cls, text) => `<div class="${cls}">${text}</div>`;
export const SLOTS = {
  'community/index.html': [['id="cm-hub-groups">', 'empty small', 'cards', '불러오는 중…'], ['id="cm-hub-free">', 'empty small', 'list', '불러오는 중…'], ['id="cm-hub-hot">', '', 'list', '인기 글을 불러오는 중…']],
  'purpose/index.html': [['id="purpose-detail">', '', 'list', '목적별 안내를 불러오는 중…']],
  'spaces/index.html': [['id="results">', '', 'cards', '공간을 불러오는 중…']],
  'spaces/view/index.html': [['id="vn-loading">', null, 'detail', '공간 정보를 불러오는 중…']],
  'community/my/index.html': [['id="cm-my">', 'empty small', 'list', '불러오는 중…']],
  'community/write/index.html': [['id="cm-write">', 'empty small', 'detail', '불러오는 중…']],
  'community/free/index.html': [['id="cm-f-list">', 'empty small', 'list', '글을 불러오는 중…']],
  'community/free/view/index.html': [['id="cm-fview">', 'empty small', 'detail', '글을 불러오는 중…']],
  'community/groups/index.html': [['id="cm-g-list">', 'empty small', 'cards', '모임을 불러오는 중…']],
  'community/groups/view/index.html': [['id="cm-gview">', 'empty small', 'detail', '모임 정보를 불러오는 중…']],
  'cases/index.html': [['<!--cases:list-->', 'empty small', 'cards', '사례를 불러오는 중…']],
  'cases/view/index.html': [['id="cs-view">', 'empty small', 'detail', '사례를 불러오는 중…']],
  'mc/index.html': [['<!--talent:list-->', 'empty small', 'cards', '진행자 정보를 불러오는 중…']],
  'mc/view/index.html': [['id="tv-view">', 'empty small', 'detail', '진행자 정보를 불러오는 중…']],
  'meetups/index.html': [['id="mt-list">', 'empty small', 'cards', '모임을 불러오는 중…']],
  'meetups/view/index.html': [['id="mv-root">', 'empty small', 'detail', '모임 정보를 불러오는 중…']],
  'spaces/listing/index.html': [['id="ls-root">', 'empty small', 'detail', '공간 정보를 불러오는 중…']],
  'my-booking/index.html': [['id="mb-root" aria-live="polite">', 'card mb-loading', 'detail', '예약 정보를 불러오는 중…']],
  'visit/index.html': [['id="vs-root" aria-live="polite">', 'card', 'detail', '불러오는 중…']],
  'mypage/index.html': [['id="my-inquiries" class="grid" style="gap:12px">', 'empty', 'list', '불러오는 중…']],
  'planning/status/index.html': [['id="ps-loading">', null, 'detail', '요청 내용을 불러오는 중…']],
  'spaces/booking/index.html': [['id="vb-loading">', null, 'detail', '예약 내용을 불러오는 중…']],
  'parking/purchase/index.html': [['id="pk-loading"', null, 'detail', '구매 정보를 불러오는 중입니다.']],
  'reservation-calendar/index.html': [['data-reservation-calendar>', '', 'calendar', '예약 현황을 불러오는 중…']]
};
// 스크립트가 자리를 직접 만드는 화면 (CSS 만 필요)
export const CSS_ONLY = ['host/center/index.html'];
const MARK = ['<!-- boot-skeleton:start · tools/loading-skeleton.mjs -->', '<!-- boot-skeleton:end -->'];
const css = () => '/assets/css/skeleton.css?v=' + createHash('sha256').update(readFileSync(path.join(ROOT, 'assets/css/skeleton.css'))).digest('hex').slice(0, 12);

export function withSkeleton(file, html) {
  if (!BOOT[file] && !SLOTS[file] && !CSS_ONLY.includes(file)) return html;
  if (BOOT[file]) {
    const block = `${MARK[0]}<div class="boot-sk" aria-hidden="true">${BOOT[file]}</div><noscript><style>.boot-sk{display:none}</style></noscript>${MARK[1]}\n`;
    html = html.replace(new RegExp(`${MARK[0]}[\\s\\S]*?${MARK[1]}\\n`), '');
    if (!/<main id="main"/.test(html)) throw new Error(file + ': <main id="main"> 이 없습니다');
    html = html.replace(/<main id="main"/, block + '<main id="main"');
  }
  for (const [at, cls, kind, text] of SLOTS[file] || []) {
    const want = slot(kind, text);
    if (html.includes(want)) continue;
    let from;
    if (at === 'id="pk-loading"') { from = '<p id="pk-loading" class="pk-help">구매 정보를 불러오는 중입니다.</p>'; html = put(file, html, from, `<div id="pk-loading">${want}</div>`); continue; }
    if (at === 'id="ps-loading">' || at === 'id="vb-loading">' || at === 'id="vn-loading">') { from = `<div class="hc-empty" ${at}${text}</div>`; html = put(file, html, from, `<div ${at}${want}</div>`); continue; }
    html = put(file, html, at + (cls ? T(cls, text) : ''), at + want);
  }
  if (!html.includes('/assets/css/skeleton.css?')) html = html.replace('</head>', `<link rel="stylesheet" href="${css()}">\n</head>`);
  return html;
}
function put(file, html, from, to) {
  if (html.split(from).length !== 2) throw new Error(`${file}: 자리를 찾지 못했습니다 — ${from}`);
  return html.replace(from, () => to);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check'), stale = [];
  for (const file of new Set([...Object.keys(BOOT), ...Object.keys(SLOTS), ...CSS_ONLY])) {
    const p = path.join(ROOT, file), cur = readFileSync(p, 'utf8'), next = withSkeleton(file, cur);
    if (next === cur) continue;
    stale.push(file);
    if (!check) writeFileSync(p, next);
  }
  console.log(stale.length ? `${check ? '스켈레톤을 다시 넣어야 하는' : '스켈레톤을 넣은'} 파일 ${stale.length}개:\n${stale.join('\n')}` : '스켈레톤이 모두 최신입니다.');
  if (check && stale.length) process.exit(1);
}
