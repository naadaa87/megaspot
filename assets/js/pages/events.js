/* 메가스팟 이벤트 — 행사 목록을 방문한 날 기준으로 다시 나누고, 호점별로 골라 봅니다 (2026-12-02)
   화면은 tools/events/build.mjs 가 저장한 날(ASOF) 기준으로 만들어져 있습니다.
   이 스크립트가 없어도 목록은 모두 보이고, 있으면 지난 행사를 '지난 행사'로 옮기고 D-day 를 붙입니다. */
(function () {
  'use strict';
  var items = [].slice.call(document.querySelectorAll('[data-ev-item]'));
  if (!items.length) return;
  var now = Date.now(), DAY = 864e5;
  var dateOnly = function (el) { return el.getAttribute('data-ev-start').length === 10; };
  var startOf = function (el) { return Date.parse(el.getAttribute('data-ev-start') + (dateOnly(el) ? 'T00:00:00+09:00' : '')); };
  var endOf = function (el) { return Date.parse(el.getAttribute('data-ev-end')); };
  var kday = function (ms) { var d = new Date(ms + 9 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };   // 한국 날짜

  items.forEach(function (el) {
    var s = startOf(el), e = endOf(el);
    if (isNaN(s) || isNaN(e)) return;
    var up = now <= e;
    el.classList.toggle('is-upcoming', up);
    el.setAttribute('data-ev-state', up ? 'upcoming' : 'past');
    var dd = el.querySelector('[data-ev-dday]');
    if (dd) {
      var n = Math.round((kday(s) - kday(now)) / DAY);
      dd.textContent = !up ? '' : (!dateOnly(el) && now >= s ? '진행 중' : (n === 0 ? '오늘' : 'D-' + n));
    }
  });

  // 묶음(첫 화면 띠 · 공간 상세 구역 · 이벤트 화면)마다 '다가오는 / 지난' 목록을 다시 맞춥니다
  [].slice.call(document.querySelectorAll('[data-ev-root]')).forEach(function (root) {
    var lists = {};
    [].slice.call(root.querySelectorAll('[data-ev-list]')).forEach(function (l) { lists[l.getAttribute('data-ev-list')] = l; });
    var mine = [].slice.call(root.querySelectorAll('[data-ev-item]'));
    mine.forEach(function (el) {
      var st = el.getAttribute('data-ev-state'), to = lists[st];
      if (to && el.parentNode !== to) to.appendChild(el);
    });
    Object.keys(lists).forEach(function (k) {
      var l = lists[k], kids = [].slice.call(l.querySelectorAll('[data-ev-item]'));
      kids.sort(function (a, b) { return k === 'past' ? startOf(b) - startOf(a) : startOf(a) - startOf(b); });
      kids.forEach(function (el) { l.appendChild(el); });
    });

    var filter = 'all';
    function apply() {
      Object.keys(lists).forEach(function (k) {
        var l = lists[k], max = parseInt(l.getAttribute('data-ev-max') || '0', 10), shown = 0;
        [].slice.call(l.querySelectorAll('[data-ev-item]')).forEach(function (el) {
          var ok = filter === 'all' || el.getAttribute('data-ev-venue') === filter;
          if (ok && max && shown >= max) ok = false;
          el.hidden = !ok; if (ok) shown++;
        });
        var empty = root.querySelector('[data-ev-empty="' + k + '"]'); if (empty) empty.hidden = shown > 0;
        var wrap = root.querySelector('[data-ev-wrap="' + k + '"]'); if (wrap && !empty) wrap.hidden = shown === 0;
      });
      [].slice.call(root.querySelectorAll('[data-ev-count]')).forEach(function (c) {
        var key = c.getAttribute('data-ev-count'), n = 0;
        mine.forEach(function (el) {
          if (key === 'upcoming' || key === 'past') { if (el.getAttribute('data-ev-state') === key) n++; }
          else if (key === 'all' || el.getAttribute('data-ev-venue') === key) n++;
        });
        c.textContent = n;
      });
    }

    var tabs = root.querySelector('[data-ev-tabs]');
    if (tabs) {
      var links = [].slice.call(tabs.querySelectorAll('a[data-ev-filter]'));
      var byHash = function () { var h = location.hash, hit = links.filter(function (a) { return a.getAttribute('href') === h; })[0]; return hit ? hit.getAttribute('data-ev-filter') : null; };
      var set = function (f, push) {
        filter = f;
        links.forEach(function (a) { if (a.getAttribute('data-ev-filter') === f) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
        apply();
        if (push && history.replaceState) history.replaceState(null, '', f === 'all' ? location.pathname + location.search : tabs.querySelector('a[data-ev-filter="' + f + '"]').getAttribute('href'));
      };
      tabs.addEventListener('click', function (e) {
        var a = e.target.closest('a[data-ev-filter]'); if (!a) return;
        e.preventDefault(); set(a.getAttribute('data-ev-filter'), true);
        var top = root.querySelector('[data-ev-top]'); if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' });
      });
      window.addEventListener('hashchange', function () { var f = byHash(); if (!f) return; set(f, false); var top = root.querySelector('[data-ev-top]'); if (top) top.scrollIntoView({ block: 'start' }); });
      set(byHash() || 'all', false);
    } else apply();
  });

  // 주소에 행사 위치(#e-…)가 있으면 목록을 옮긴 뒤 그 자리로 다시 맞춥니다
  if (/^#e-/.test(location.hash)) { var t = document.getElementById(location.hash.slice(1)); if (t) { t.hidden = false; t.scrollIntoView({ block: 'start' }); } }
})();
