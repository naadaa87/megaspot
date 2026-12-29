// node --test tests/loading-skeleton.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { BOOT, SLOTS, CSS_ONLY, slot, withSkeleton } from '../tools/loading-skeleton.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('스켈레톤이 필요한 화면에 한 번씩 들어 있고 CSS 도 불러온다', () => {
  for (const file of new Set([...Object.keys(BOOT), ...Object.keys(SLOTS), ...CSS_ONLY])) {
    const html = read(file);
    assert.equal(withSkeleton(file, html), html, file + ' → node tools/loading-skeleton.mjs');
    assert.equal(html.split('/assets/css/skeleton.css?').length, 2, file);
    assert.equal(html.split('class="boot-sk"').length, BOOT[file] ? 2 : 1, file);
  }
});
test('덮개는 스크립트가 걷고, 스크립트가 실패해도 CSS 가 걷는다', () => {
  assert.match(read('assets/js/site.js'), /querySelector\('\.boot-sk'\)[\s\S]*?cover\.remove\(\)/);
  assert.match(read('assets/css/skeleton.css'), /\.boot-sk\{[^}]*animation:boot-sk-end 1ms 6s forwards/);
  for (const file of Object.keys(BOOT)) assert.match(read(file), /<noscript><style>\.boot-sk\{display:none\}<\/style><\/noscript>/);
});
test('스크립트가 만드는 스켈레톤은 HTML 의 것과 같다', () => {
  const s = read('assets/js/site.js'), i = s.indexOf('function skeleton('), end = "bones+'</div>';\n  }";
  const make = vm.runInNewContext('var esc=function(x){return x;};(' + s.slice(i, s.indexOf(end, i) + end.length) + ')');
  for (const kind of ['cards', 'list', 'detail', 'calendar']) assert.equal(make(kind, '불러오는 중…'), slot(kind, '불러오는 중…'));
});
