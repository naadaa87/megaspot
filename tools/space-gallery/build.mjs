// 건대 1호·2호 상세의 첫 사진 구역(#gallery)을 HTML 에 미리 넣습니다 (2026-12-24).
//
// 왜: 이 구역은 스크립트(assets/js/pages/space.js · space2.js)가 화면에서 그립니다. 그래서
//  - 스크립트를 실행하지 않는 검색·AI 수집 로봇에게는 대표 사진이 한 장도 보이지 않았고
//  - 휴대폰에서 가장 큰 사진(LCP)이 스크립트를 다 읽은 뒤에야 뜨기 시작했습니다.
// 화면 스크립트가 그리는 것과 같은 모양을 HTML 에 먼저 넣어 두면, 스크립트가 같은 사진으로 다시 그려도 눈에 보이는 차이가 없습니다.
// 사진 목록은 화면이 쓰는 자료(assets/js/data/visuals.js · spaces.js)를 그대로 읽습니다. 사진을 바꾼 뒤 이 도구를 다시 실행하세요.
//
//   node tools/space-gallery/build.mjs           HTML 을 고칩니다
//   node tools/space-gallery/build.mjs --check   최신인지 확인만 합니다 (다르면 종료 코드 1)
import { readFileSync, writeFileSync, openSync, readSync, closeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = p => readFileSync(ROOT + p, 'utf8');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 화면과 같은 자료를 읽습니다
const window = {};
const ctx = vm.createContext({ window });
for (const f of ['assets/js/data/spaces.js', 'assets/js/data/visuals.js']) vm.runInContext(read(f), ctx);

// assets/js/site.js 의 imgSrc 와 같은 규칙 (중간 크기 WebP)
const IMG_DIR = { p: 'gundae', s: 'scenes', v: 'views', a: 'aerial', r: 'gundae2' };
const imgSrc = id => '/assets/img/' + (IMG_DIR[String(id).charAt(0)] || 'gundae') + '/m/' + id + '.webp';

// WebP 파일 머리말에서 가로·세로를 읽습니다 (자리 잡기용 width·height)
function webpSize(path) {
  const fd = openSync(ROOT + path.replace(/^\//, ''), 'r'), b = Buffer.alloc(32);
  readSync(fd, b, 0, 32, 0); closeSync(fd);
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  throw new Error('WebP 크기를 읽지 못했습니다: ' + path);
}

function button(photo, i, alt, note) {
  const src = imgSrc(photo.id), [w, h] = webpSize(src);
  // 첫 사진은 바로 불러오고(가장 큰 사진), 나머지는 화면에 가까워질 때 불러옵니다
  const load = i === 0 ? 'fetchpriority="high"' : 'loading="lazy"';
  return `<button type="button" class="${i === 0 ? 'big' : ''}" data-i="${i}" aria-label="${esc(photo.title)} 크게 보기"><img src="${src}" alt="${esc(alt)}" width="${w}" height="${h}" ${load}>${note ? `<span class="ph-note">${esc(note)}</span>` : ''}</button>`;
}

const space2 = window.MEGASPOT_GET_SPACE('megaspot-gundae-2');
const PAGES = [
  { file: 'spaces/megaspot-gundae/index.html',
    html: (window.MEGASPOT_VIEWS || []).map((p, i) => button(p, i, '메가스팟 건대 1호 — ' + p.title, '')).join('') },
  { file: 'spaces/megaspot-gundae-2/index.html',
    html: space2.photos.map((p, i) => { const tag = p.tag || '공간 이미지'; return button(p, i, `메가스팟 건대 2호 — ${p.title} (${tag})`, tag); }).join('') },
];

const GALLERY = /(<div class="gallery" id="gallery"[^>]*>)([\s\S]*?)(<\/div>)/;
const check = process.argv.includes('--check');
let stale = 0;
for (const page of PAGES) {
  const before = read(page.file);
  if (!GALLERY.test(before)) { console.error(page.file + ': #gallery 구역을 찾지 못했습니다.'); process.exit(1); }
  const after = before.replace(GALLERY, (_, open, __, close) => open + page.html + close);
  if (after === before) continue;
  stale++;
  if (check) console.error('최신이 아닙니다: ' + page.file);
  else { writeFileSync(ROOT + page.file, after); console.log('고쳤습니다: ' + page.file); }
}
if (check && stale) { console.error('node tools/space-gallery/build.mjs 를 실행해 주세요.'); process.exit(1); }
console.log(stale ? (check ? '' : stale + '개 화면을 고쳤습니다.') : '상세 화면의 첫 사진 구역이 모두 최신입니다.');
