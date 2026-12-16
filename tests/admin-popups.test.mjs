// 관리자 팝업은 두 종류(서랍·확인 창)만 씁니다 (기획안 6단계, 2026-12-16).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const html = read('admin/index.html');
const css = read('assets/css/admin-popups.css');

// [파일, 팝업을 찾을 문자열, 종류]
const POPUPS = [
  ['admin/index.html', 'id="record-delete-dialog"', 'confirm'],
  ['assets/js/pages/admin-receipt-review.js', "dialog.id='receipt-review-dialog'", 'confirm'],
  ['assets/js/pages/admin-deposit-refunds.js', "reminderModal.id='rf-reminder-dialog'", 'confirm'],
  ['assets/js/pages/admin-booking-notifications.js', "dialog.className='bn-preview", 'confirm'],
  ['assets/js/pages/admin-booking-notifications.js', "contentDialog.className='bn-preview bn-content-dialog", 'drawer'],
  // ② 매출
  ['admin/index.html', '<dialog id="revenue-booking-dialog"', 'drawer'],
  ['admin/index.html', '<dialog id="revenue-classify-dialog"', 'drawer'],
  ['assets/js/pages/admin-revenue-composition.js', "detail.className='revenue-composition-dialog", 'drawer'],
  ['assets/js/pages/admin-revenue-composition.js', "policy.className='revenue-composition-dialog revenue-cost-policy-dialog", 'drawer'],
  ['assets/js/pages/admin-revenue-services.js', "dialog.className='revenue-services-dialog", 'drawer'],
  // ③ 돈
  ['assets/js/pages/admin-deposit-refunds.js', "modal.className='rf-modal adm-pop", 'drawer'],
  ['assets/js/pages/admin-payout-tasks.js', "modal.className = 'rf-modal payout-modal", 'drawer'],
  ['assets/js/pages/admin-settlement.js', "dialog.id='payment-dialog'", 'drawer'],
  ['assets/js/pages/admin-cancellation.js', "modal.id='cancellation-dialog'", 'drawer'],
  ['assets/js/pages/admin-ledger.js', "D.id='lg-dialog'", 'drawer'],
  // ④ 예약·고객
  ['assets/js/pages/admin-sales-crm.js', '<dialog class="sc-dialog sc-customer-dialog', 'drawer'],
  ['assets/js/pages/admin-sales-crm.js', '<dialog class="sc-dialog sc-taxonomy-dialog', 'drawer'],
  ['assets/js/pages/admin-sales-promo-review.js', "dialog.className = 'sc-dialog", 'drawer'],
  ['assets/js/pages/admin-contacts.js', "dialog.className='contacts-dialog", 'drawer'],
  ['assets/js/pages/admin-booking-portal.js', "dialog.id='portal-dialog'", 'drawer'],
  ['assets/js/pages/admin-food-operations.js', "dialog.className = 'adm-card food-ops-dialog", 'drawer'],
  ['assets/js/pages/admin-payment-editor.js', "dialog.id='adm-payment-editor'", 'confirm'],
];

test('공통 팝업 CSS가 관리자 화면에 연결되고 두 종류만 정의함', () => {
  assert.match(html, /<link rel="stylesheet" href="\/assets\/css\/admin-popups\.css\?v=[0-9a-f]{12}">/);
  const kinds = [...new Set([...css.matchAll(/\.adm-pop-([a-z]+)/g)].map(m => m[1]))].sort();
  assert.deepEqual(kinds, ['confirm', 'drawer']);
  assert.match(css, /@media\(max-width:600px\)/, '폰 기준 폭은 600px');
});

for (const [file, marker, kind] of POPUPS) {
  test(`${file} ${marker} → ${kind === 'drawer' ? '서랍' : '확인 창'}`, () => {
    const src = file === 'admin/index.html' ? html : read(file);
    const at = src.indexOf(marker);
    assert.ok(at >= 0, '팝업을 찾지 못함: ' + marker);
    const near = src.slice(Math.max(0, at - 120), at + 200);
    assert.match(near, new RegExp('adm-pop adm-pop-' + kind));
  });
}

test('옮긴 확인 창은 예전 위치·폭 덮어쓰기를 남기지 않음', () => {
  assert.doesNotMatch(read('assets/css/admin-action-menus.css'), /#record-delete-dialog\[open\]\{position/);
  assert.doesNotMatch(read('assets/css/deposit-refunds.css'), /#rf-reminder-dialog\{width/);
  assert.doesNotMatch(read('assets/css/admin-settlement.css'), /#receipt-review-dialog\{max-width/);
  for (const file of ['assets/css/admin-revenue.css', 'assets/css/admin-revenue-services.css', 'assets/css/admin-revenue-composition.css'])
    assert.doesNotMatch(read(file), /-dialog \{ width:min\(/, file + ' 팝업 폭은 --adm-pop-w로');
  assert.doesNotMatch(read('assets/css/admin-ledger.css'), /\.lg-dialog\{width:/);
  assert.doesNotMatch(read('assets/css/admin-settlement.css'), /#payment-dialog\{width:/);
});

test('관리자 화면의 모든 <dialog>가 두 종류 중 하나를 씀', () => {
  const files = ['admin/index.html', ...new Set(POPUPS.map(p => p[0]))];
  const sources = files.map(f => f === 'admin/index.html' ? html : read(f)).join('\n');
  const literal = [...sources.matchAll(/<dialog\b[^>]*>/g)].map(m => m[0]);
  for (const tag of literal) assert.match(tag, /adm-pop adm-pop-(drawer|confirm)/, tag);
  // 새 팝업을 만드는 관리자 스크립트는 위 목록에 올려 종류를 정해야 합니다
  const listed = new Set(POPUPS.map(p => p[0]));
  for (const name of readdirSync(new URL('../assets/js/pages/', import.meta.url)).filter(n => /^admin.*\.js$/.test(n))) {
    const file = 'assets/js/pages/' + name, src = read(file);
    if (/createElement\(['"]dialog['"]\)|<dialog\b/.test(src)) assert.ok(listed.has(file), file + ' 팝업이 목록에 없음');
  }
  assert.doesNotMatch(read('assets/js/pages/admin-booking-portal.js'), /style\.cssText='width:/, '통합 안내 폭은 인라인으로 정하지 않음');
  assert.doesNotMatch(read('assets/js/pages/admin-payment-editor.js'), /dialog\.style\.(left|top|width)=/, '결제 상태 창 위치는 CSS가 정함');
});
