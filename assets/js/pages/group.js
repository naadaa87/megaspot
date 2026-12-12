/* 단체 행사 담당자 안내 (/group/) — 찾기 · 대상별 탭 · 달별 요금표 · 인원 계산 · 복사 (2026-12-12)
   이 스크립트가 없어도 모든 내용이 펼쳐진 채로 보입니다. 있으면 탭으로 접고, 찾기와 계산이 켜집니다. */
(function () {
  'use strict';
  var d = document, M = window.MEGASPOT || {};
  var $ = function (s, r) { return (r || d).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || d).querySelectorAll(s)); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var norm = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
  var toast = function (msg) { if (M.toast) M.toast(msg); };

  /* ---------- 대상별 탭 ---------- */
  var who = $('[data-gp-tabs]'), tabs = who ? $$('[role="tab"]', who) : [], panels = who ? $$('.gp-who-panel', who) : [];
  function pickWho(id, opt) {
    var hit = false;
    tabs.forEach(function (t) { var on = t.getAttribute('aria-controls') === id; if (on) hit = true; });
    if (!hit) return false;
    tabs.forEach(function (t) {
      var on = t.getAttribute('aria-controls') === id;
      t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1;
      if (on && opt && opt.reveal && t.scrollIntoView) { var box = t.parentNode; box.scrollLeft = Math.max(0, t.offsetLeft - box.offsetLeft - 16); }
    });
    panels.forEach(function (p) { p.hidden = p.id !== id; });
    return true;
  }
  if (who && tabs.length) {
    who.classList.add('is-tabs');
    var first = tabs[0].getAttribute('aria-controls'), fromHash = (location.hash || '').slice(1);
    if (!pickWho(fromHash, { reveal: true })) pickWho(first); else setTimeout(function () { var s = d.getElementById('who'); if (s) s.scrollIntoView({ block: 'start' }); }, 60);
    who.addEventListener('click', function (e) {
      var t = e.target.closest('[role="tab"]'); if (!t) return;
      e.preventDefault(); var id = t.getAttribute('aria-controls'); pickWho(id);
      if (history.replaceState) history.replaceState(null, '', '#' + id);
    });
    who.addEventListener('keydown', function (e) {
      var t = e.target.closest('[role="tab"]'); if (!t || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      var i = tabs.indexOf(t), n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      e.preventDefault(); pickWho(n.getAttribute('aria-controls'), { reveal: true }); n.focus();
    });
    window.addEventListener('hashchange', function () { var id = (location.hash || '').slice(1); if (pickWho(id, { reveal: true })) { var s = d.getElementById('who'); if (s) s.scrollIntoView({ block: 'start' }); } });
  }

  /* ---------- 달별 요금표 ---------- */
  var mtabs = $('[data-gp-months]'), months = $$('[data-gp-month]');
  function pickMonth(ym) {
    if (!mtabs) return;
    $$('button', mtabs).forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-ym') === ym ? 'true' : 'false'); });
    months.forEach(function (m) { m.hidden = m.getAttribute('data-gp-month') !== ym; });
    var sel = d.querySelector('[data-gp-calc] [data-k="ym"]');   // 계산기의 달도 같이 맞춥니다
    if (sel && sel.value !== ym) { sel.value = ym; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  if (mtabs && months.length > 1) {
    mtabs.hidden = false; pickMonth(months[0].getAttribute('data-gp-month'));
    mtabs.addEventListener('click', function (e) { var b = e.target.closest('button[data-ym]'); if (b) pickMonth(b.getAttribute('data-ym')); });
  }

  /* ---------- 우리 인원으로 계산 ---------- */
  var calc = $('[data-gp-calc]');
  if (calc) {
    var R = null; try { R = JSON.parse($('[data-gp-rates]', calc).textContent); } catch (e) { R = null; }
    if (R) {
      calc.hidden = false;
      var f = {}; $$('[data-k]', calc).forEach(function (el) { f[el.getAttribute('data-k')] = el; });
      var o = {}; $$('[data-o]', calc).forEach(function (el) { o[el.getAttribute('data-o')] = el; });
      var won = function (n) { return Math.round(n).toLocaleString('ko-KR') + '원'; };
      var run = function () {
        var n = parseInt(f.n.value, 10), ym = f.ym.value, b = ((R.months[ym] || {})[f.col.value] || {})[f.kind.value];
        if (!n || n < 1 || !b) { o.sum.textContent = '—'; o.per.textContent = '—'; o.hall.textContent = '인원을 넣어 주세요.'; return; }
        if (n > R.max2) { o.sum.textContent = '문의'; o.per.textContent = '—'; o.hall.textContent = R.max2 + '명이 넘는 행사는 두 홀을 함께 쓰는 방법을 상담해 드립니다.'; return; }
        var sum = b + Math.max(0, n - R.base) * R.extra, per = sum / n;
        o.sum.textContent = won(sum);
        o.per.textContent = (per % 1 ? '약 ' : '') + won(per % 1 ? Math.round(per / 100) * 100 : per);
        o.hall.textContent = n <= R.max1 ? '1호점과 2호점 모두 이용할 수 있습니다. 요금은 같습니다.' : '2호점에서 이용할 수 있습니다 (1호점은 최대 ' + R.max1 + '명).';
        if (n < R.base) o.hall.textContent += ' 기준 인원 ' + R.base + '명까지는 대관료가 같습니다.';
      };
      calc.addEventListener('input', run); calc.addEventListener('change', function (e) { run(); if (e.target === f.ym && mtabs && !mtabs.hidden) pickMonth(f.ym.value); }); run();
    }
  }

  /* ---------- 복사 ---------- */
  function copy(text) {
    if (M.copy) return M.copy(text);
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    return Promise.resolve(false);
  }
  d.addEventListener('click', function (e) {
    var b = e.target.closest('[data-gp-copy],[data-gp-copy-text]'); if (!b) return;
    var sel = b.getAttribute('data-gp-copy'), src = sel ? $(sel) : null;
    var text = src ? (src.value != null && src.value !== undefined && 'value' in src ? src.value : src.textContent) : b.getAttribute('data-gp-copy-text');
    if (!text) return;
    copy(text).then(function (ok) { toast(ok === false ? '복사하지 못했습니다. 글을 길게 눌러 직접 복사해 주세요.' : (b.getAttribute('data-gp-done') || '복사했습니다.')); });
  });

  /* ---------- 순서 줄 — 지금 보는 구간 표시 ---------- */
  var nav = $('.gp-nav'), links = nav ? $$('a', nav) : [];
  var secs = links.map(function (a) { return d.getElementById(a.getAttribute('href').slice(1)); }).filter(Boolean);
  var label = {}; links.forEach(function (a) { label[a.getAttribute('href').slice(1)] = norm(a.textContent); });
  if (secs.length && 'IntersectionObserver' in window) {
    var cur = null, seen = {};
    var io = new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { seen[en.target.id] = en.isIntersecting; });
      var id = null; secs.forEach(function (s) { if (seen[s.id] && !id) id = s.id; });
      if (id === cur) return; cur = id;
      links.forEach(function (a) {
        var on = a.getAttribute('href') === '#' + id;
        if (on) { a.setAttribute('aria-current', 'true'); nav.scrollLeft = Math.max(0, a.offsetLeft - nav.offsetLeft - 24); } else a.removeAttribute('aria-current');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    secs.forEach(function (s) { io.observe(s); });
  }

  /* ---------- 찾기 ---------- */
  var input = $('#gp-q'), box = $('#gp-results'), form = $('[data-gp-find-form]');
  if (!input || !box) return;
  var items = [];
  function secOf(el) { var s = el.closest('section[id]'); return s ? (label[s.id] || '') : ''; }
  $$('details[data-gp-faq]').forEach(function (el) {
    items.push({ el: el, group: '자주 묻는 질문', title: norm($('summary', el).textContent), body: norm($('.body', el).textContent), kw: '', faq: true });
  });
  $$('[data-find]').forEach(function (el) {
    var tmp = d.createElement('div'); tmp.innerHTML = el.innerHTML.replace(/</g, ' <'); $$('script', tmp).forEach(function (x) { x.remove(); });
    var h = $('h3, dt, b, th', el), body = norm(tmp.textContent);
    items.push({ el: el, group: secOf(el), title: norm(h ? h.textContent : body.slice(0, 40)), body: body, kw: el.getAttribute('data-find') || '' });
  });
  items.forEach(function (it) { it.t = it.title.toLowerCase(); it.k = it.kw.toLowerCase(); it.b = it.body.toLowerCase(); });

  function search(q) {
    var toks = norm(q).toLowerCase().split(' ').filter(Boolean); if (!toks.length) return null;
    return items.map(function (it) {
      var score = 0;
      for (var i = 0; i < toks.length; i++) {
        var w = toks[i], s = it.t.indexOf(w) >= 0 ? 4 : it.k.indexOf(w) >= 0 ? 3 : it.b.indexOf(w) >= 0 ? 1 : 0;
        if (!s) return null; score += s;
      }
      return { it: it, score: score + (it.faq ? 0.5 : 0) };
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score; });
  }
  function snippet(it, toks) {
    var at = -1; toks.forEach(function (w) { var i = it.b.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; });
    var from = Math.max(0, (at < 0 ? 0 : at) - 28), text = it.body.slice(from, from + 110);
    var html = esc((from ? '…' : '') + text + (from + 110 < it.body.length ? '…' : ''));
    toks.forEach(function (w) { if (!w) return; html = html.replace(new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), function (m) { return '<mark>' + m + '</mark>'; }); });
    return html;
  }
  var faqSec = d.getElementById('faq');
  function filterFaq(found) {
    if (!faqSec) return;
    var on = {}; if (found) found.forEach(function (r) { if (r.it.faq) on[r.it.el.id] = 1; });
    $$('details[data-gp-faq]', faqSec).forEach(function (el) { el.hidden = !!found && !on[el.id]; });
    $$('.gp-faq-group', faqSec).forEach(function (g) { g.hidden = !!found && !$$('details[data-gp-faq]', g).some(function (el) { return !el.hidden; }); });
    var st = $('[data-gp-faq-state]', faqSec);
    if (st) { st.hidden = !found; if (found) st.innerHTML = '<b>' + esc(norm(input.value)) + '</b>(으)로 찾은 질문 ' + Object.keys(on).length + '개만 보여 드리고 있습니다. <button type="button" data-gp-clear>질문 모두 보기</button>'; }
  }
  var last = [];
  function render() {
    var q = input.value, found = search(q);
    if (!found) { box.hidden = true; box.innerHTML = ''; last = []; filterFaq(null); return; }
    var toks = norm(q).toLowerCase().split(' ').filter(Boolean);
    last = found.slice(0, 12);
    filterFaq(found.some(function (r) { return r.it.faq; }) ? found : null);
    box.hidden = false;
    box.innerHTML = '<div class="hd"><span><b>' + esc(norm(q)) + '</b> · ' + (found.length ? found.length + '곳에서 찾았습니다' : '찾은 내용이 없습니다') + '</span><button type="button" data-gp-clear>지우기</button></div>' +
      (found.length ? last.map(function (r, i) { return '<a href="#' + esc(r.it.el.id || '') + '" data-gp-go="' + i + '"><small>' + esc(r.it.group) + '</small><b>' + esc(r.it.title) + '</b><span>' + snippet(r.it, toks) + '</span></a>'; }).join('')
        : '<p class="none">다른 낱말로 찾아보거나 <a href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>카카오톡으로 물어봐 주세요</a>. 날짜와 인원만 알려 주셔도 됩니다.</p>');
  }
  function go(it) {
    var el = it.el, p = el.closest('.gp-who-panel'), m = el.closest('[data-gp-month]');
    if (p && p.hidden) pickWho(p.id, { reveal: true });
    if (m && m.hidden) pickMonth(m.getAttribute('data-gp-month'));
    if (el.hidden) { el.hidden = false; var g = el.closest('.gp-faq-group'); if (g) g.hidden = false; }
    if (el.tagName === 'DETAILS') el.open = true;
    box.hidden = true; input.blur();
    el.scrollIntoView({ block: 'start' });
    el.classList.remove('gp-hit'); void el.offsetWidth; el.classList.add('gp-hit');
    setTimeout(function () { el.classList.remove('gp-hit'); }, 2200);
  }
  var timer = null;
  input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(render, 90); });
  input.addEventListener('focus', function () { if (norm(input.value)) render(); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Escape') { box.hidden = true; input.blur(); } });
  if (form) form.addEventListener('submit', function (e) { e.preventDefault(); render(); if (last.length) go(last[0].it); });
  if (faqSec) faqSec.addEventListener('click', function (e) { if (e.target.closest('[data-gp-clear]')) { input.value = ''; render(); } });
  box.addEventListener('click', function (e) {
    if (e.target.closest('[data-gp-clear]')) { input.value = ''; render(); input.focus(); return; }
    var a = e.target.closest('[data-gp-go]'); if (!a) return;
    e.preventDefault(); var r = last[+a.getAttribute('data-gp-go')]; if (r) go(r.it);
  });
  d.addEventListener('click', function (e) {
    var b = e.target.closest('[data-gp-q]');
    if (b) { input.value = b.getAttribute('data-gp-q'); render(); var bar = $('[data-gp-bar]'); if (bar && bar.getBoundingClientRect().top > 140) bar.scrollIntoView({ block: 'start' }); input.focus({ preventScroll: true }); return; }
    if (!box.hidden && !e.target.closest('[data-gp-bar]')) box.hidden = true;
  });
  var pre = ''; try { pre = new URLSearchParams(location.search).get('q') || ''; } catch (e) { pre = ''; }
  if (pre) { input.value = pre.slice(0, 40); render(); }
})();
