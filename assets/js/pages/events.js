/* 메가스팟 이벤트(/events/) — 행사 유형·호점으로 골라 보기, 예정 표시 정리
   주소 끝에 #type-corp, #gundae-1 처럼 적으면 그 묶음만 보입니다. 자바스크립트가 꺼져 있으면 모두 보입니다. */
(function () {
  'use strict';
  // '예정' 표시: 적어 둔 달(YYYY-MM, 한국 시각)이 되면 숨깁니다
  var now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
  document.querySelectorAll('[data-ev-until]').forEach(function (el) { if (now >= el.getAttribute('data-ev-until')) el.hidden = true; });

  var root = document.querySelector('[data-ev-root]');
  if (!root) return;
  var tabs = [].slice.call(root.querySelectorAll('[data-ev-filter]')), items = [].slice.call(root.querySelectorAll('[data-ev-item]'));
  var sections = [].slice.call(root.querySelectorAll('[data-ev-section]')), top = root.querySelector('[data-ev-top]');
  function find(hash) { return tabs.filter(function (t) { return t.getAttribute('href') === hash; })[0]; }
  function apply(tab) {
    var f = tab.getAttribute('data-ev-filter').split(':');
    if (f[0] === 'all') root.removeAttribute('data-ev-on'); else root.setAttribute('data-ev-on', '');
    tabs.forEach(function (t) { if (t === tab) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); });
    items.forEach(function (i) { i.hidden = f[0] !== 'all' && i.getAttribute('data-ev-' + f[0]) !== f[1]; });
    sections.forEach(function (s) { s.hidden = !s.querySelector('[data-ev-item]:not([hidden])'); });
    var bar = tab.parentNode; if (bar.scrollWidth > bar.clientWidth) bar.scrollLeft = tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2;
  }
  function onHash(first) {
    var tab = find(location.hash);
    if (tab) { apply(tab); if (top && !(first && location.hash === '#all')) top.scrollIntoView({ block: 'start' }); return; }
    var target = location.hash.indexOf('#e-') === 0 && document.getElementById(location.hash.slice(1));
    if (target && target.hidden) { apply(tabs[0]); target.scrollIntoView(); }
  }
  tabs.forEach(function (t) {
    t.addEventListener('click', function (e) { e.preventDefault(); if (history.replaceState) history.replaceState(null, '', t.getAttribute('href')); apply(t); if (top && top.getBoundingClientRect().top <= 80) top.scrollIntoView({ block: 'start' }); });
  });
  window.addEventListener('hashchange', function () { onHash(false); });
  if (location.hash) onHash(true);
})();
