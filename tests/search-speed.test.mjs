// 검색·AI 수집 로봇이 보는 화면과 첫 화면 속도 (2026-12-24)
//  - 글꼴: 2MB 통짜 파일 대신 필요한 글자 묶음만 받는 스타일, 제목용 글꼴은 화면 그리기를 막지 않게
//  - 건대 1호·2호 상세의 첫 사진 구역은 HTML 에 미리 들어 있어 스크립트 없이도 사진과 설명이 보인다
// Run: node --test tests/search-speed.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const read = p => readFileSync(join(ROOT, p), 'utf8');
const SKIP = new Set(['node_modules', '.git', '.wrangler', 'tests', 'docs', 'deploy', 'functions', 'migrations', 'scripts']);
const pages = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p); else if (name.endsWith('.html')) pages.push(relative(ROOT, p));
  }
})(ROOT);

test('모든 화면이 필요한 글자만 받는 본문 글꼴 스타일을 쓴다', () => {
  const full = /pretendardvariable\.min\.css/, subset = /pretendardvariable-dynamic-subset\.min\.css/;
  const sources = pages.concat(['tools/seo-pages/build.mjs', 'tools/kit-pages/build.mjs', 'tools/events/build.mjs', 'tools/i18n/build.mjs']);
  assert.deepEqual(sources.filter(p => full.test(read(p))), [], '통짜 글꼴 파일(약 2MB)을 부르는 화면');
  assert.ok(pages.filter(p => subset.test(read(p))).length > 150);
});

test('제목용 글꼴 스타일은 화면 그리기를 막지 않고, 스크립트가 꺼져 있어도 불러온다', () => {
  const tag = /<link rel="stylesheet" href="(https:\/\/fonts\.googleapis\.com\/css2\?family=Anton[^"]*)"([^>]*)>/g;
  let count = 0;
  for (const p of pages) {
    if (p.startsWith('payment/')) continue;   // 결제 화면은 바깥 스타일을 쓰지 않습니다 (CSP)
    const html = read(p), found = [...html.matchAll(tag)];
    if (!found.length) continue;
    count++;
    const [first] = found;
    assert.match(first[2], /media="print" onload="this\.media='all'"/, p);
    assert.ok(html.includes(`<noscript><link rel="stylesheet" href="${first[1]}"></noscript>`), p + ': noscript 대체');
  }
  assert.ok(count > 150);
});

test('건대 1호·2호 상세의 첫 사진 구역이 사진 자료와 같게 HTML 에 들어 있다', () => {
  let code = 0, out = '';
  try { out = execFileSync(process.execPath, ['tools/space-gallery/build.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' }); }
  catch (e) { code = e.status; out = String(e.stdout || '') + String(e.stderr || ''); }
  assert.equal(code, 0, out);
  for (const [file, name, min] of [['spaces/megaspot-gundae/index.html', '메가스팟 건대 1호', 9], ['spaces/megaspot-gundae-2/index.html', '메가스팟 건대 2호', 15]]) {
    const gallery = read(file).match(/<div class="gallery" id="gallery"[^>]*>([\s\S]*?)<\/div>/)[1];
    const imgs = [...gallery.matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
    assert.ok(imgs.length >= min, file + ': 사진 ' + imgs.length + '장');
    assert.match(imgs[0], /fetchpriority="high"/, '첫 사진은 바로 불러온다');
    assert.doesNotMatch(imgs[0], /loading="lazy"/);
    for (const [i, img] of imgs.entries()) {
      assert.match(img, new RegExp('alt="' + name + ' — [^"]{4,}"'), file + ' 사진 설명');
      assert.match(img, /width="\d+" height="\d+"/, file + ' 자리 크기');
      if (i) assert.match(img, /loading="lazy"/, file + ' 나머지 사진은 늦게 불러온다');
      const src = img.match(/src="([^"]+)"/)[1];
      assert.ok(statSync(join(ROOT, src)).size > 1000, src);
    }
  }
});

test('화면 스크립트는 미리 들어 있는 첫 사진 구역을 다시 그리지 않는다', () => {
  for (const file of ['assets/js/pages/space.js', 'assets/js/pages/space2.js']) {
    const source = read(file);
    assert.match(source, /first\.getAttribute\('src'\)===M\.imgSrc\(show\[0\]\.id,'m'\)/, file);
    assert.match(source, /if\(!pre\) g\.innerHTML=/, file);
  }
});
