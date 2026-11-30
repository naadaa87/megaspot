// 공통 머리말·꼬리말(tools/site-chrome)과 스크립트·스타일 판 번호(tools/asset-version)가 모든 화면에서 맞는지 (2026-11-24)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
const run = (...args) => { try { return { code: 0, out: execFileSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' }) }; } catch (e) { return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') }; } };

test('모든 화면의 머리말·모바일 메뉴·꼬리말이 tools/site-chrome/partials 와 같다', () => {
  const r = run('tools/site-chrome/build.mjs', '--check');
  assert.equal(r.code, 0, r.out);
});

test('스크립트·스타일 판 번호가 파일 내용과 맞다', () => {
  const r = run('tools/asset-version.mjs', '--check');
  assert.equal(r.code, 0, r.out);
});

test('한국어 홈과 주요 고객 화면에 같은 머리말과 모바일 메뉴가 있다', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const header = read('tools/site-chrome/partials/header.html').trimEnd();
  const mobile = read('tools/site-chrome/partials/mobile-nav.html').trimEnd();
  assert.match(header, /<header class="site-header gnb-header">/);
  assert.match(mobile, /<nav class="mobile-nav gnb-mobile-nav" id="mobile-nav"/);
  for (const path of [
    'index.html',
    'spaces/megaspot-gundae/index.html',
    'spaces/megaspot-gundae-2/index.html',
    'spaces/megaspot-gundae/pricing/index.html',
    'spaces/megaspot-gundae-2/pricing/index.html',
    'inquiry/index.html',
    'guide/index.html',
  ]) {
    const page = read(path);
    assert.ok(page.includes(header), path + ' 머리말');
    assert.ok(page.includes(mobile), path + ' 모바일 메뉴');
  }
  const links = ['/spaces/megaspot-gundae/', '/spaces/megaspot-gundae-2/', '/#help', '/my-booking/'];
  for (const href of links) {
    assert.ok(header.includes('href="' + href + '"'), href);
    assert.ok(mobile.includes('href="' + href + '"'), href);
  }
  for (const menus of [header, mobile]) {
    const foodMenu = menus.match(/<details[^>]*data-gnb-disclosure[^>]*>([\s\S]*?)<\/details>/)?.[1];
    assert.match(foodMenu, /<summary(?: [^>]*)?>식음료 서비스<\/summary>/);
    assert.deepEqual([...foodMenu.matchAll(/href="([^"]+)"/g)].map(match => match[1]), [
      '/catering/', '/reception/', '/cocktail/',
    ]);
  }
  assert.match(mobile, /href="\/catering\/#food-compare">식음료 서비스 비교<\/a>/);
  assert.match(header, /aria-expanded="false" aria-controls="mobile-nav"/);
  assert.match(header, /class="gnb-menu-label">전체 메뉴<\/span>/);
  const secondaryLinks = [
    '/catering/', '/reception/', '/cocktail/', '/mc/', '/planning/',
    '/visit/', '/parking/purchase/', '/help/', '/event-guide/',
    '/community/', '/community/free/', '/kit/', '/invite/new/', '/play/', '/host/', '/login/',
  ];
  for (const href of secondaryLinks) {
    assert.ok(mobile.includes('href="' + href + '"'), href);
  }
  assert.match(header, /class="gnb-booking-link" href="\/my-booking\/"/);
  assert.match(header, /class="[^"]*\bgnb-date-link\b[^"]*" href="\/#date-first"/);
  const home = read('index.html');
  assert.match(home, /id="date-first"/);
  assert.match(home, /id="help"/);
});
