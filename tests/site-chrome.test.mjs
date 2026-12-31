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
  for (const [path, quoteTarget] of [
    ['index.html', '/#date-first'],
    ['spaces/megaspot-gundae/index.html', '#estimate'],
    ['spaces/megaspot-gundae-2/index.html', '#estimate'],
    ['spaces/megaspot-gundae/pricing/index.html', '#estimate'],
    ['spaces/megaspot-gundae-2/pricing/index.html', '#estimate'],
    ['inquiry/index.html', '#reserve'],
    ['guide/index.html', '/#date-first'],
  ]) {
    const page = read(path);
    assert.ok(page.includes(header.replace('href="/#date-first"', 'href="' + quoteTarget + '"')), path + ' 머리말');
    assert.ok(page.includes(mobile), path + ' 모바일 메뉴');
    if (quoteTarget.startsWith('#')) assert.ok(page.includes('id="' + quoteTarget.slice(1) + '"'), path + ' 견적 위치');
  }
  const links = ['/spaces/megaspot-gundae/', '/spaces/megaspot-gundae-2/', '/events/', '/club/', '/univ/?ref=ms-menu', '/guide/', '/my-booking/'];
  for (const href of links) {
    assert.ok(header.includes('href="' + href + '"'), href);
    assert.ok(mobile.includes('href="' + href + '"'), href);
  }
  const servicesMenu = header.match(/<details[^>]*data-gnb-disclosure[^>]*>([\s\S]*?)<\/details>/)?.[1];
  assert.match(servicesMenu, /<summary(?: [^>]*)?>기타 행사 서비스<\/summary>/);
  const serviceLinks = ['/catering/', '/reception/', '/cocktail/', '/mc/', '/planning/'];
  const hrefs = markup => [...markup.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(hrefs(servicesMenu), serviceLinks);
  const groups = [...mobile.matchAll(/<section [^>]*>([\s\S]*?)<\/section>/g)].map(match => match[1]);
  assert.deepEqual(groups.map(group => group.match(/<h2 [^>]*>([^<]+)<\/h2>/)[1]), [
    '공간·예약', '방문·이용', '기타 행사 서비스', '모임·도구', '메가스팟 소개', '계정·운영', '언어 · Language',
  ]);
  assert.deepEqual(hrefs(groups[0]), ['/spaces/megaspot-gundae/', '/spaces/megaspot-gundae-2/', '/univ/?ref=ms-menu', '/group/', '/events/', '/my-booking/', '/visit/']);
  assert.deepEqual(hrefs(groups[1]), ['/guide/', '/parking/', '/parking/purchase/']);
  assert.deepEqual(hrefs(groups[2]), serviceLinks);
  assert.deepEqual(hrefs(groups[3]), ['/club/', '/community/', '/meetups/start/', '/invite/new/', '/play/']);
  assert.deepEqual(hrefs(groups[4]), ['/brand/', '/about/team/', '/instagram/', '/contents/', '/about/']);
  assert.deepEqual(hrefs(groups[5]), ['/login/', '/host/']);
  assert.match(header, /aria-expanded="false" aria-controls="mobile-nav"/);
  assert.match(header, /class="gnb-menu-label">전체 메뉴<\/span>/);
  assert.match(header, /class="gnb-booking-link" href="\/my-booking\/">내 예약 조회/);
  assert.match(header, /class="[^"]*\bgnb-date-link\b[^"]*" href="\/#date-first">날짜·견적 확인/);
  const home = read('index.html');
  assert.match(home, /href="\/reservation-calendar\/">예약 달력 보기<\/a>/);
  assert.match(home, /id="date-first"/);
  assert.match(home, /id="help"/);
});
