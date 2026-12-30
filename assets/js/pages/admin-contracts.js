/* 관리자 · 공간대관 계약서 (2026-11-24)
   예약·문의 정보를 불러와 계약서를 채우고, 대관자에게 링크를 보냅니다(카카오톡 알림톡 · 이메일 · 링크 복사).
   대관자가 링크에서 대관자 정보를 확인하고 '확인'을 누르면 '계약 완료'로 바뀌고, 같은 링크에서 계약서 PDF·이미지를 내려받을 수 있습니다.
   · 계약 완료된 계약서는 고칠 수 없습니다. 바꿀 내용이 있으면 취소하고 새로 만듭니다(예약 1건에 진행 중인 계약서 1장).
   · 계약서 설정: 운영자 정보 · 입금 계좌 · 기본 잔금 기한·결제 방법 · 운영자 도장(서명) · 카카오톡 템플릿
   서버: /api/contracts/admin/* (functions/api/contracts/[[path]].js) · 계약서 본문: assets/js/kit/contract-doc.js */
(function () {
  'use strict';
  var X = window.MEGASPOT_ADMIN, M = window.MEGASPOT, C = window.MEGASPOT_CONTRACT; if (!X || !M || !C) return;
  var main = document.querySelector('.adm-main'); if (!main) return;
  var esc = X.esc;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function A(path, body) { return M.api('/contracts/admin/' + path, body ? { method: 'POST', body: body } : {}); }
  function oops(e) { if (X.guard(e)) return; M.toast((e && e.message) || '처리하지 못했습니다.'); }
  function copy(t, msg) { (M.copy ? M.copy(t) : navigator.clipboard.writeText(t).then(function () { return true; })).then(function (ok) { M.toast(ok === false ? '복사하지 못했습니다. 직접 선택해 복사해 주세요.' : msg); }); }
  var WD = ['일', '월', '화', '수', '목', '금', '토'];
  function kd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? +m[2] + '/' + +m[3] + ' (' + WD[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] + ')' : '-'; }
  function hh(h) { h = Number(h); if (h == null || !isFinite(h)) return ''; var x = h % 24; return ('0' + Math.floor(x)).slice(-2) + ':' + (x % 1 ? '30' : '00'); }
  function kst(ts) { var t = Date.parse(String(ts || '').replace(' ', 'T') + 'Z'); return isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace('T', ' ') : ''; }
  function phone(p) { p = String(p || '').replace(/\D/g, ''); return p.length === 11 ? p.slice(0, 3) + '-' + p.slice(3, 7) + '-' + p.slice(7) : p.length === 10 ? p.slice(0, 3) + '-' + p.slice(3, 6) + '-' + p.slice(6) : p; }
  function won(n) { return Number(n || 0).toLocaleString('ko-KR') + '원'; }
  function abs(u) { return /^https?:/.test(u) ? u : location.origin + u; }
  var ST = { draft: 'st-pay', ready: 'st-pay', signed: 'st-ok', void: 'st-cancel' };
  var SENT = { sending: '보내는 중', accepted: '접수', failed: '실패', unknown: '결과 확인 필요', skipped: '건너뜀' };
  var PURPOSE = {}; (window.MEGASPOT_PURPOSES || []).forEach(function (p) { PURPOSE[p.id] = p.label; });

  /* ---------- 화면 틀 ---------- */
  var sec = document.createElement('section'); sec.className = 'adm-view act-view'; sec.id = 'view-contracts'; sec.hidden = true;
  sec.innerHTML = '<header class="adm-head"><div><h1>계약서</h1><p class="small muted">대관·식음료·MC 계약서를 작성하고, 고객 서명과 PDF를 확인합니다.</p></div>' +
    '<div class="row act-head-act"><button class="btn btn-primary btn-sm" type="button" data-ca="new">새 대관 계약서</button><button class="btn btn-light btn-sm" type="button" data-ca="settings">계약서 설정</button><button class="btn btn-light btn-sm" type="button" data-ca="reload">새로고침</button></div></header>' +
    '<div class="act-types" id="act-types" role="group" aria-label="계약서 종류"><button type="button" data-type="" aria-pressed="true">공간대관</button><button type="button" data-type="food" aria-pressed="false">식음료</button><button type="button" data-type="mc" aria-pressed="false">행사 진행(MC)</button></div>' +
    '<div class="act-tiles" id="act-tiles"></div>' +
    '<form class="adm-card act-filter" id="act-filter"><input type="hidden" name="type"><label>상태 <select class="input" name="status"><option value="">전체</option><option value="draft" hidden>초안</option><option value="ready">확인 대기</option><option value="signed">계약 완료</option><option value="void">취소</option></select></label>' +
    '<label class="grow">찾기 <input class="input" name="q" maxlength="40" placeholder="대관자·연락처·계약 번호·예약번호"></label><button class="btn btn-primary" type="submit">조회</button></form>' +
    '<p class="small muted" id="act-status" role="status"></p><div class="act-list" id="act-list"></div>';
  main.appendChild(sec);
  var dr = document.createElement('div'); dr.className = 'adm-drawer act-drawer'; dr.id = 'act-drawer'; dr.hidden = true;
  dr.innerHTML = '<div class="adm-drawer-bg" data-close></div><div class="adm-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="act-d-title"><div class="adm-drawer-head"><h2 id="act-d-title"></h2><button class="btn btn-light btn-sm" type="button" data-close>닫기 ✕</button></div><div class="adm-drawer-body" id="act-d-body"></div><div class="act-drawer-footer" id="act-d-footer" hidden></div></div>';
  document.body.appendChild(dr);
  var footer = $('#act-d-footer', dr);
  dr.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) X.closeDrawer(dr, true); });
  function drawer(title) {
    $('#act-d-title').textContent = title;
    var b = $('#act-d-body');
    b.innerHTML = '<p class="small muted">불러오는 중…</p>';
    b.onclick = null; b.oninput = null; b.onchange = null; b.onsubmit = null;
    footer.hidden = true; footer.replaceChildren(); footer.onclick = null;
    dr.classList.remove('act-drawer-editing');
    if (dr.hidden) X.openDrawer('#act-drawer');
    b.scrollTop = 0;
    return b;
  }
  var f = $('#act-filter'), S = { cur: '', type: '', loadId: 0 };

  /* ---------- 목록 ---------- */
  function load() {
    var current = ++S.loadId;
    $('#act-status').textContent = '불러오는 중…';
    return A('list?' + new URLSearchParams(new FormData(f)).toString()).then(function (r) {
      if (current !== S.loadId) return;
      $('#act-status').textContent = '';
      $('#act-tiles').classList.toggle('act-tiles-service', !!S.type);
      $('#act-tiles').innerHTML = (S.type ? [['초안', r.counts.draft]] : []).concat([['확인 대기', r.counts.ready], ['계약 완료', r.counts.signed], ['취소', r.counts.void]]).map(function (t) { return '<div class="act-tile"><span>' + t[0] + '</span><b>' + t[1] + '<small>건</small></b></div>'; }).join('');
      $('#act-list').innerHTML = r.items.length ? r.items.map(row).join('') : '<div class="adm-card empty small">이 조건에 맞는 계약서가 없습니다.</div>';
    }, function (e) { if (current === S.loadId) { $('#act-status').textContent = ''; oops(e); } });
  }
  function row(x) {
    var sub = x.status === 'signed' ? '계약 완료 ' + x.signed_at + ' · ' + x.signer : x.status === 'ready' ? (x.viewed_at ? '대관자가 열어 봄 ' + kst(x.viewed_at) : x.sent_at ? '보냄 ' + kst(x.sent_at) + ' · 아직 안 열어 봄' : '아직 보내지 않음') : x.status === 'draft' ? '발급 전' : '취소됨';
    return '<button type="button" class="act-row" data-open="' + esc(x.id) + '"><span class="act-when"><b>' + esc(kd(x.date)) + '</b><small>' + esc((x.start || '') + (x.end ? '~' + x.end : '')) + ' · ' + esc(x.space.replace('메가스팟 ', '')) + '</small></span>' +
      '<span class="act-who"><b>' + esc(x.renter || '-') + (x.rep && x.rep !== x.renter ? ' · ' + esc(x.rep) : '') + '</b><small>' + esc(x.id) + (x.booking_code || x.source_ref ? ' · ' + esc(x.booking_code || x.source_ref) : '') + (x.event ? ' · ' + esc(x.event) : '') + '</small></span>' +
      '<span class="act-amt"><b>' + esc(won(x.total)) + '</b><small>' + esc(sub) + '</small></span><span class="st ' + (ST[x.status] || '') + '">' + esc(x.status_label) + '</span></button>';
  }

  /* ---------- 새 계약서: 예약·문의 불러오기 ---------- */
  function picker() {
    var body = drawer('새 계약서 — 예약·문의 불러오기'); S.cur = '';
    body.innerHTML = '<div class="adm-card"><p class="small muted">예약이나 문의를 고르면 대관 조건과 저장된 금액 내역이 채워집니다. 항목명과 금액은 계약서를 만들기 전에 고칠 수 있습니다.</p>' +
      '<form class="act-search" data-search><input class="input" name="q" maxlength="40" placeholder="예약번호·문의번호·이름·연락처"><button class="btn btn-primary" type="submit">찾기</button><button class="btn btn-light" type="button" data-blank>빈 계약서로 시작</button></form></div><div data-results><p class="small muted">불러오는 중…</p></div>';
    var run = function (q) {
      $('[data-results]', body).innerHTML = '<p class="small muted">찾는 중…</p>';
      A('sources?q=' + encodeURIComponent(q || '')).then(function (r) {
        var bk = r.bookings.map(function (b) {
          return '<button type="button" class="act-src" data-bk="' + esc(b.booking_code) + '"><b>' + esc(kd(b.date)) + ' ' + esc(b.start_h != null ? hh(b.start_h) + '~' + hh(b.end_h) : '') + ' · ' + esc(b.name) + '</b><small>' + esc(b.booking_code) + ' · ' + esc(b.space) + ' · ' + esc(phone(b.phone)) + (b.headcount ? ' · ' + b.headcount + '명' : '') + (b.status === 'payment_review' ? ' · 확정 보류' : '') + '</small>' + (b.has_contract ? '<span class="st st-ok">계약서 있음</span>' : '') + '</button>';
        }).join('');
        var iq = r.inquiries.map(function (q) {
          return '<button type="button" class="act-src" data-iq="' + esc(q.ref) + '"><b>' + esc(q.date ? kd(q.date) : '날짜 미정') + ' · ' + esc(q.name || '') + (q.org ? ' (' + esc(q.org) + ')' : '') + '</b><small>' + esc(q.ref) + ' · ' + esc(q.space || '') + ' · ' + esc(phone(q.phone)) + ' · ' + esc(q.status || '') + '</small></button>';
        }).join('');
        $('[data-results]', body).innerHTML = '<div class="adm-card"><h3>예약 ' + (q ? '' : '(다가오는 확정 예약)') + '</h3><div class="act-srcs">' + (bk || '<p class="small muted">맞는 예약이 없습니다.</p>') + '</div></div>' +
          '<div class="adm-card"><h3>문의 ' + (q ? '' : '(최근 45일)') + '</h3><div class="act-srcs">' + (iq || '<p class="small muted">맞는 문의가 없습니다.</p>') + '</div></div>';
      }, oops);
    };
    body.onsubmit = function (e) { e.preventDefault(); run($('[data-search] input', body).value.trim()); };
    body.onclick = function (e) {
      var b = e.target.closest('[data-bk],[data-iq],[data-blank]'); if (!b) return;
      var path = b.dataset.bk ? 'prefill?booking_code=' + encodeURIComponent(b.dataset.bk) : b.dataset.iq ? 'prefill?inquiry_ref=' + encodeURIComponent(b.dataset.iq) : 'prefill';
      A(path).then(function (r) {
        if (r.existing && !window.confirm('이 예약에는 이미 계약서(' + r.existing + ')가 있습니다. 그 계약서를 열까요?')) return;
        if (r.existing) return open(r.existing);
        if (!r.data.event && r.data.purpose && PURPOSE[r.data.purpose]) r.data.event = PURPOSE[r.data.purpose];
        form(null, r.data, r.inquiry_ref);
      }, oops);
    };
    run('');
  }

  /* ---------- 부가 옵션 항목 (여러 줄 · 2026-11-25) ----------
     항목이 없던 예전 계약서는 부가 옵션 금액을 한 줄로 보여 줍니다. 저장하기 전에는 계약서 내용이 바뀌지 않습니다. */
  var MAX_OPTION_ITEMS = 20;
  function optRows(fe) {
    var items = (fe.option_items || []).filter(function (x) { return x && (x.label || x.amount); });
    if (items.length) return items;
    if (Number(fe.options_amount) > 0) return [{ label: fe.options_etc || '부가 옵션', amount: fe.options_amount }];
    return [{}];
  }
  function priceRow(x, venue) {
    var key = venue ? ' data-si=' : ' data-oi=', detail = x.detail || '';
    return '<div class="act-opt-row' + (venue ? ' act-space-row' : '') + '" data-fee-line>' +
      '<label class="act-opt-name">항목명<input class="input"' + key + '"label" maxlength="80" placeholder="예: 현장 매니저" value="' + esc(x.label || '') + '"></label>' +
      '<label class="act-opt-amount">금액<span class="act-unit"><input class="input"' + key + '"amount" inputmode="numeric" data-money value="' + esc(x.amount ? Number(x.amount).toLocaleString('ko-KR') : '') + '"><em>원</em></span></label>' +
      (venue ? '' : '<button type="button" class="btn btn-light btn-sm" data-optdel aria-label="이 항목 지우기">✕</button>') +
      '<details class="act-opt-detail"' + (detail ? ' open' : '') + '><summary>산출 내역</summary>' +
      '<textarea class="input"' + key + '"detail" aria-label="산출 내역" rows="' + Math.max(2, Math.min(5, detail.split('\n').length)) + '" maxlength="600" placeholder="예: 45명 × 40,000원 = 1,800,000원">' + esc(detail) + '</textarea>' +
      '<p class="tiny act-detail-nudge" data-detail-nudge hidden>항목명 또는 금액이 바뀌었습니다. 산출 내역을 수정하면 계약서에 넣을 수 있습니다.</p></details></div>';
  }
  function optRow(x) { return priceRow(x, false); }
  function spaceDetails(fee) {
    var rows = fee.space_items || [];
    if (!rows.length) return '';
    return '<details class="act-space-details" open><summary>공간 이용료 산출 내역</summary><div class="act-opt-items" data-spaceitems>' +
      rows.map(function (item) { return priceRow(item, true); }).join('') + '</div>' +
      '<div class="act-space-review" data-space-review hidden><p class="tiny act-detail-nudge" data-space-note role="status"></p>' +
      '<button class="btn btn-light btn-sm" type="button" data-space-apply>산출 내역 적용</button></div></details>';
  }

  /* ---------- 계약서 쓰기·고치기 ---------- */
  // 시각 고르기: 브라우저 시간 칸은 기기 설정에 따라 오전·오후로 보여서 24시간제 목록(30분 단위)으로 받습니다 (2026-12-28).
  // 목록에 없는 예전 값(예: 18:15)은 그대로 한 줄 더해 지키고, 값은 언제나 'HH:MM'입니다.
  function timeOptions(val) {
    var list = [], out = '<option value="">--:--</option>';
    for (var m = 0; m < 1440; m += 30) list.push(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
    if (val && /^\d{2}:\d{2}$/.test(val) && list.indexOf(val) < 0) { list.push(val); list.sort(); }
    return out + list.map(function (t) { return '<option value="' + t + '"' + (t === val ? ' selected' : '') + '>' + t + '</option>'; }).join('');
  }
  function timeSelect(attrs, val) { return '<select class="select act-time" ' + attrs + '>' + timeOptions(val || '') + '</select>'; }
  // 연속 대관 날짜 한 줄 (2026-12-28)
  function periodRow(x) {
    x = x || {};
    return '<div class="act-period-row" data-period-row><label class="act-field"><span class="act-field-caption">날짜</span><input class="input" type="date" data-pd="date" value="' + esc(x.date || '') + '"></label>' +
      '<label class="act-field"><span class="act-field-caption">시작</span>' + timeSelect('data-pd="start" aria-label="시작 시각"', x.start) + '</label>' +
      '<label class="act-field"><span class="act-field-caption">끝</span>' + timeSelect('data-pd="end" aria-label="끝 시각"', x.end) + '</label>' +
      '<button class="btn btn-light btn-sm" type="button" data-period-del aria-label="이 날짜 빼기">빼기</button></div>';
  }
  function nextDate(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return ''; var t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1)); return t.toISOString().slice(0, 10); }
  function form(id, d, inquiryRef) {
    var body = drawer(id ? '계약서 고치기 · ' + id : '새 계약서'); S.cur = id || '';
    var r = d.renter || {}, fe = d.fee || {}, bank = fe.bank || C.BANK, opKey = d.operator ? C.operatorKey(d.operator) : 'jiyu';   // 예전에 직접 적은 운영자면 아무것도 고르지 않은 채로 두어 그대로 유지
    var fromSource = !id && (d.booking_code || inquiryRef);
    var required = '<span class="act-required-badge" aria-hidden="true">필수</span>';
    var requiredWhenDue = '<span class="act-required-badge" data-required-when-due hidden>필수</span>';
    var field = function (label, control, cls) {
      return '<label class="act-field' + (cls ? ' ' + cls : '') + '"><span class="act-field-caption">' + label + '</span>' + control + '</label>';
    };
    var inp = function (name, label, val, attrs, cls) {
      return field(label, '<input class="input" name="' + name + '" value="' + esc(val == null ? '' : val) + '" ' + (attrs || '') + '>', cls);
    };
    var num = function (name, label, val, unit) {
      return field(label, '<span class="act-unit' + (unit && unit.length > 1 ? ' act-unit-wide' : '') + '"><input class="input" name="' + name + '" inputmode="numeric" value="' + esc(val ? Number(val).toLocaleString('ko-KR') : '') + '" data-money><em aria-hidden="true">' + (unit || '원') + '</em></span>');
    };
    var periodDays = C.period(d);
    var checks = function (name, list, on) { return '<div class="act-checks">' + list.map(function (x) { return '<label><input type="checkbox" name="' + name + '" value="' + x[0] + '"' + ((on || []).indexOf(x[0]) >= 0 ? ' checked' : '') + '> ' + esc(x[1]) + '</label>'; }).join('') + '</div>'; };
    body.innerHTML = '<form class="act-form" id="act-contract-form" data-cf novalidate>' +
      '<div class="adm-card"><h3>계약자 (운영자) <small class="muted">계약서의 운영자 칸·첫 문장·서명란에 들어갑니다</small></h3><div class="act-checks">' + C.COMPANIES.map(function (x) { return '<label><input type="radio" name="operator_key" value="' + x[0] + '"' + (opKey === x[0] ? ' checked' : '') + '> ' + esc(x[1].company) + ' <small class="muted">' + esc(x[1].bizno) + '</small></label>'; }).join('') + '</div></div>' +
      '<div class="adm-card"><h3>1. 대관자 <small class="muted">대관자가 확인할 때 고칠 수 있습니다</small></h3><div class="act-2">' +
      inp('r_name', '상호·성명 ' + required, r.name, 'maxlength="60" required') + inp('r_rep', '대표자·담당자', r.rep, 'maxlength="40"') + inp('r_bizno', '사업자등록번호', r.bizno, 'maxlength="20"') + inp('r_phone', '연락처', r.phone, 'maxlength="20" type="tel"') +
      inp('r_email', '이메일', r.email, 'maxlength="80" type="email"') + inp('r_address', '주소', r.address, 'maxlength="120"') + '</div></div>' +
      '<div class="adm-card"><h3>2. 대관 내용</h3><fieldset class="act-required-group" data-required-venue><legend>대관 공간 <span class="act-required-badge">필수</span></legend><div class="act-checks">' + Object.keys(C.SPACES).map(function (k) { return '<label><input type="radio" name="space" value="' + k + '" required' + (d.space === k ? ' checked' : '') + '> ' + esc(C.SPACES[k]) + '</label>'; }).join('') + '</div></fieldset>' +
      '<div class="act-3 act-schedule"' + (periodDays ? ' hidden' : '') + '>' + inp('date', '이용일 ' + required, d.date, 'type="date" required', 'act-date') + field('시작 ' + required, timeSelect('name="start" required', d.start)) + field('끝 ' + required, timeSelect('name="end" required', d.end)) + '</div>' +
      '<div class="act-period" data-period' + (periodDays ? '' : ' hidden') + '><p class="small"><b>연속 대관 기간</b> <span class="muted">날짜마다 시작·끝 시각을 적습니다. 계약서에는 기간과 날짜별 시간이 함께 들어갑니다.</span></p><div data-period-rows>' + (periodDays || []).map(periodRow).join('') + '</div>' +
        '<div class="act-period-actions"><button class="btn btn-light btn-sm" type="button" data-period-add>날짜 추가</button><button class="btn btn-light btn-sm" type="button" data-period-off>하루 대관으로 바꾸기</button></div></div>' +
      '<p data-period-on-wrap' + (periodDays ? ' hidden' : '') + '><button class="btn btn-light btn-sm" type="button" data-period-on>여러 날 연속 대관으로 바꾸기</button></p>' +
      '<div class="act-3">' + inp('event', '행사명·목적', d.event, 'maxlength="80"', 'span2') + inp('headcount', '계약 인원', d.headcount || '', 'inputmode="numeric" maxlength="5"') + '</div>' +
      inp('booking_code', '예약번호', d.booking_code, 'maxlength="20" autocapitalize="characters"') + '<p class="small muted" data-hours></p></div>' +
      '<div class="adm-card"><h3>3. 대관료와 결제</h3>' +
      (fromSource ? '<p class="small muted">불러온 요금과 부가 옵션은 계약에 맞게 고칠 수 있습니다.</p>' : '') +
      '<div class="act-3">' + num('f_space', '공간 이용료', fe.space) +
      field('요금 방식', '<select class="select" name="f_type"><option value="hourly"' + (fe.type !== 'package' ? ' selected' : '') + '>시간제</option><option value="package"' + (fe.type === 'package' ? ' selected' : '') + '>패키지</option></select>') + inp('f_pkg', '패키지 이름', fe.pkg, 'maxlength="40"') + '</div>' + spaceDetails(fe) +
      '<div class="act-3">' + num('f_base', '기본 포함 인원', fe.base_people, '명') + num('f_extra', '초과 인원', fe.extra_people, '명') + field('추가 인원 금액', '<output class="input act-out" data-extra></output>') + '</div>' +
      '<div class="act-3">' + field('부가 옵션 금액', '<output class="input act-out" data-optsum></output>') + num('f_discount', '할인·협찬', fe.discount) + num('f_security', '이용 보증금', fe.security == null ? C.SECURITY : fe.security) + '</div>' +
      '<p class="small" style="margin:10px 0 4px">부가 옵션</p>' + checks('f_options', C.OPTIONS, fe.options) + inp('f_options_etc', '기타 옵션 내용', fe.options_etc, 'maxlength="40"') +
      '<div class="act-opt-head"><h4>부가 옵션 항목</h4><p class="small muted">부가세 포함 금액과 산출 내역이 계약서에 표시됩니다.</p></div>' +
      '<div class="act-opt-items" data-optitems>' + optRows(fe).map(optRow).join('') + '</div>' +
      '<div class="act-opt-actions"><button type="button" class="btn btn-light btn-sm" data-optadd>+ 항목 추가</button><span class="tiny muted" data-optlimit role="status" hidden>최대 ' + MAX_OPTION_ITEMS + '개까지 추가할 수 있습니다.</span></div>' +
      '<div class="act-2">' + num('f_deposit', '예약금', fe.deposit) + inp('f_deposit_date', '예약금 결제일', fe.deposit_date, 'type="date"') + '</div>' +
      '<fieldset class="act-required-group" data-required-balance aria-describedby="act-balance-help"><legend>잔금 결제일·기한 ' + requiredWhenDue + '</legend>' +
      '<p class="act-required-note" id="act-balance-help">잔금이 있으면 결제일, 결제 시점, 이용일 기준 기한 중 하나를 정해 주세요. 이용 후 날짜도 지정할 수 있습니다.</p>' +
      '<div class="act-3">' + inp('f_balance_date', '잔금 결제일', fe.balance_date, 'type="date"') +
      field('잔금 결제 시점', '<select class="select" name="f_balance_when"><option value="">결제일 보고 자동</option>' + C.BALANCE_WHEN.map(function (x) { return '<option value="' + x[0] + '"' + (fe.balance_when === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select>') +
      num('f_balance_days', '이용일 기준 기한', fe.balance_days, '일 전') + '</div>' +
      inp('f_balance_note', '잔금 메모', fe.balance_note, 'maxlength="60" placeholder="예: 행사 후 세금계산서 발행 뒤 입금"') + '</fieldset>' +
      '<div class="act-total" data-total></div>' +
      '<fieldset class="act-required-group" data-required-payment aria-describedby="act-payment-help"><legend>결제 방법 ' + requiredWhenDue + '</legend>' +
      '<p class="act-required-note" id="act-payment-help">잔금이 있으면 한 가지 이상 선택해 주세요.</p>' + checks('f_methods', C.METHODS, fe.methods) + '</fieldset>' +
      '<div class="act-3">' + inp('b_bank', '입금 은행', bank.bank, 'maxlength="20"') + inp('b_number', '계좌번호', bank.number, 'maxlength="30"') + inp('b_holder', '예금주', bank.holder, 'maxlength="40"') + '</div></div>' +
      '<div class="adm-card"><h3 id="act-special-title">5. 특약 사항</h3><textarea class="input act-special-input" aria-labelledby="act-special-title" name="special" rows="3" maxlength="1000" placeholder="없으면 비워 두세요. 특약은 계약 조항보다 우선합니다.">' + esc(d.special || '') + '</textarea>' +
      '<p class="small muted">4. 계약 조항과 6. 서명란은 정해진 양식이 그대로 들어갑니다. 계약일은 대관자가 확인한 날로 적힙니다.</p></div></form>';
    footer.innerHTML = '<p class="small act-err" id="act-form-error" data-err role="alert"></p><div class="act-footer-actions" role="group" aria-label="계약서 작성">' +
      (id ? '<button class="btn btn-light" type="button" data-back>취소</button>' : '') +
      '<button class="btn btn-primary" type="submit" form="act-contract-form" data-act-submit>' + (id ? '고친 내용 저장' : '계약서 만들기') + '</button></div>';
    footer.hidden = false;
    dr.classList.add('act-drawer-editing');
    footer.onclick = function (e) { if (e.target.closest('[data-back]')) open(id); };
    var fm = $('[data-cf]', body), optList = $('[data-optitems]', fm), optAdd = $('[data-optadd]', fm), optLimit = $('[data-optlimit]', fm);
    var dueBadges = $$('[data-required-when-due]', fm), errEl = $('[data-err]', footer), btn = $('[data-act-submit]', footer), activeProblem;
    var spaceList = $('[data-spaceitems]', fm);
    var inputMoney = function (el) { return Number(el.value.replace(/[^\d]/g, '')) || 0; };
    var itemsTotal = function (items) { return items.reduce(function (sum, item) { return sum + item.amount; }, 0); };
    var priceItems = function (list, key) {
      return $$('[data-fee-line]', list).map(function (row) {
        var name = $('[' + key + '=label]', row), price = $('[' + key + '=amount]', row), detail = $('[' + key + '=detail]', row);
        var label = name.value.trim(), amount = inputMoney(price);
        var outdated = !!detail.defaultValue && detail.value.trim() === detail.defaultValue.trim() &&
          (label !== name.defaultValue.trim() || amount !== (Number(price.defaultValue.replace(/,/g, '')) || 0));
        $('[data-detail-nudge]', row).hidden = !outdated;
        return { label: label, amount: amount, detail: outdated ? '' : detail.value.trim() };
      }).filter(function (item) { return item.label || item.amount || item.detail; }).map(function (item) {
        if (!item.label) item.label = key === 'data-si' ? '공간 이용료' : '부가 옵션';
        return item;
      });
    };
    var venueConditions = function () {
      var fields = fm.elements, venue = $('input[name=space]:checked', fm);
      return [venue && venue.value, fields.date.value, fields.start.value, fields.end.value, fields.f_type.value, JSON.stringify(periodValue())].join('|');
    };
    var periodBox = $('[data-period]', fm), periodRows = $('[data-period-rows]', fm);
    var periodOn = function () { return !periodBox.hidden; };
    var periodValue = function () {
      if (!periodOn()) return null;
      return $$('[data-period-row]', periodRows).map(function (row) { return { date: $('[data-pd=date]', row).value, start: $('[data-pd=start]', row).value, end: $('[data-pd=end]', row).value }; });
    };
    var setPeriod = function (on) {
      periodBox.hidden = !on; $('.act-schedule', fm).hidden = on; $('[data-period-on-wrap]', fm).hidden = on;
    };
    var appliedVenue = venueConditions(), followVenueTotal = true;
    var val = function () {
      var v = fm.elements, m = function (n) { return inputMoney(v[n]); }, all = function (n) { return $$('input[name="' + n + '"]:checked', fm).map(function (x) { return x.value; }); };
      var items = priceItems(optList, 'data-oi'), spaceItems = spaceList ? priceItems(spaceList, 'data-si') : [];
      var roomTotal = m('f_space'), venueMismatch = spaceItems.length && itemsTotal(spaceItems) !== roomTotal;
      var venueChanged = spaceItems.length && venueConditions() !== appliedVenue;
      if (spaceList) {
        $('[data-space-review]', fm).hidden = !venueMismatch && !venueChanged;
        $('[data-space-note]', fm).textContent = venueChanged ? '이용일·시간 또는 요금 방식이 바뀌었습니다. 확인한 내역을 계약서에 적용해 주세요.' :
          '산출 합계 ' + won(itemsTotal(spaceItems)) + '와 공간 이용료 ' + won(roomTotal) + '이 다릅니다. 이용료와 일치할 때 산출 내역이 표시됩니다.';
      }
      var pd = periodValue(), first = pd && pd[0] || null;
      return { renter: { name: v.r_name.value.trim(), rep: v.r_rep.value.trim(), bizno: v.r_bizno.value.trim(), phone: v.r_phone.value.trim(), email: v.r_email.value.trim(), address: v.r_address.value.trim() },
        space: (fm.querySelector('input[name=space]:checked') || {}).value || '', date: first ? first.date : v.date.value, start: first ? first.start : v.start.value, end: first ? first.end : v.end.value, period: pd ? { days: pd } : undefined, event: v.event.value.trim(), headcount: m('headcount'), booking_code: v.booking_code.value.trim().toUpperCase(),
        fee: { space: roomTotal, space_items: venueMismatch || venueChanged ? [] : spaceItems, type: v.f_type.value, pkg: v.f_pkg.value.trim(), base_people: m('f_base'), extra_people: m('f_extra'), option_items: items, options_amount: itemsTotal(items), discount: m('f_discount'), security: m('f_security'),
          options: all('f_options'), options_etc: v.f_options_etc.value.trim(), deposit: m('f_deposit'), deposit_date: v.f_deposit_date.value, balance_days: m('f_balance_days'), balance_date: v.f_balance_date.value, balance_when: v.f_balance_when.value, balance_note: v.f_balance_note.value.trim(), methods: all('f_methods'),
          bank: { bank: v.b_bank.value.trim(), number: v.b_number.value.trim(), holder: v.b_holder.value.trim() } }, special: v.special.value };
    };
    var hasDueTerm = function (fee) {
      return fee.balance_date || fee.balance_when || (fee.balance_days >= 1 && fee.balance_days <= 90);
    };
    var invalid = function (v, totals) {
      var fields = fm.elements;
      if (!v.renter.name) return { field: fields.r_name, message: '대관자 상호·성명을 적어 주세요.' };
      if (!v.space) return { field: $('[name=space]', fm), message: '대관 공간을 골라 주세요.' };
      if (v.period) {
        var rows = $$('[data-period-row]', periodRows), seen = {};
        if (rows.length < 2) return { field: $('[data-period-add]', fm), message: '연속 대관은 날짜를 2일 이상 적어 주세요. 하루만 쓰면 하루 대관으로 바꿔 주세요.' };
        for (var i = 0; i < v.period.days.length; i++) {
          var x = v.period.days[i], prow = rows[i];
          if (!x.date) return { field: $('[data-pd=date]', prow), message: (i + 1) + '번째 날짜를 적어 주세요.' };
          if (seen[x.date]) return { field: $('[data-pd=date]', prow), message: '같은 날짜가 두 번 있습니다: ' + x.date };
          seen[x.date] = true;
          if (!x.start) return { field: $('[data-pd=start]', prow), message: (i + 1) + '번째 날의 시작 시각을 적어 주세요.' };
          if (!x.end) return { field: $('[data-pd=end]', prow), message: (i + 1) + '번째 날의 끝 시각을 적어 주세요.' };
        }
      }
      if (!v.date) return { field: fields.date, message: '이용일을 적어 주세요.' };
      if (!v.start) return { field: fields.start, message: '시작 시각을 적어 주세요.' };
      if (!v.end) return { field: fields.end, message: '종료 시각을 적어 주세요.' };
      if (totals.balance > 0 && !hasDueTerm(v.fee)) {
        if (v.fee.balance_days > 90) return { field: fields.f_balance_days, message: '이용일 기준 기한은 1~90일 사이로 적어 주세요.' };
        return { field: fields.f_balance_date, message: '잔금 결제일, 결제 시점, 이용일 기준 기한 중 하나를 정해 주세요.' };
      }
      if (totals.balance > 0 && !v.fee.methods.length) {
        return { field: $('[name=f_methods]', fm), message: '결제 방법을 한 가지 이상 선택해 주세요.' };
      }
      return null;
    };
    var showProblem = function (problem) {
      var groupFor = function (field) { return field.closest('.act-required-group') || field.closest('.act-field'); };
      if (activeProblem) {
        activeProblem.field.removeAttribute('aria-invalid');
        activeProblem.field.removeAttribute('aria-errormessage');
        groupFor(activeProblem.field).classList.remove('act-field-invalid');
      }
      activeProblem = problem;
      errEl.textContent = problem ? problem.message : '';
      if (problem) {
        problem.field.setAttribute('aria-invalid', 'true');
        problem.field.setAttribute('aria-errormessage', errEl.id);
        groupFor(problem.field).classList.add('act-field-invalid');
      }
    };
    var calc = function () {
      var v = val(), t = C.totals(v.fee), h = C.periodHours(v);
      var dueLabel = v.fee.balance_date || v.fee.balance_when ? C.balanceText(v.fee, v.date, t).replace(/^[^(]*\(|\)$/g, '') : '이용일 ' + v.fee.balance_days + '일 전까지';
      $('[data-extra]', fm).textContent = won(t.extra_amount); $('[data-optsum]', fm).textContent = won(v.fee.options_amount);
      $('[data-total]', fm).innerHTML = '<span>대관료 합계 <b>' + won(t.total) + '</b> <small>(부가세 포함)</small></span><span>잔금 <b>' + (t.paid_full ? '해당 없음' : won(t.balance)) + '</b>' + (t.balance > 0 && hasDueTerm(v.fee) ? ' <small>' + esc(dueLabel) + '</small>' : '') + '</span><span>보증금 <b>' + won(v.fee.security) + '</b> <small>별도</small></span>';
      dueBadges.forEach(function (badge) { badge.hidden = t.balance <= 0; });
      if (activeProblem) {
        var problem = invalid(v, t);
        if (!problem || problem.field !== activeProblem.field || problem.message !== activeProblem.message) showProblem(null);
      }
      $('[data-hours]', fm).textContent = h != null ? (C.period(v) ? C.periodText(v) + ' · ' : '') + '총 ' + h + '시간' + (!C.period(v) && v.end && v.start && v.end <= v.start ? ' (끝 시각은 다음 날)' : '') : '';
      fm.elements.f_pkg.disabled = v.fee.type !== 'package';
    };
    var syncOptionRows = function () {
      $$('.act-opt-row', optList).forEach(function (row, index) {
        var name = '부가 옵션 ' + (index + 1);
        $('[data-oi=label]', row).setAttribute('aria-label', name + ' 항목명');
        $('[data-oi=amount]', row).setAttribute('aria-label', name + ' 금액');
        $('[data-oi=detail]', row).setAttribute('aria-label', name + ' 산출 내역');
        $('[data-optdel]', row).setAttribute('aria-label', name + ' 지우기');
      });
      optAdd.disabled = optList.children.length >= MAX_OPTION_ITEMS;
      optLimit.hidden = !optAdd.disabled;
    };
    body.oninput = function (e) {
      if (e.target.hasAttribute && e.target.hasAttribute('data-money')) { var raw = e.target.value.replace(/[^\d]/g, ''); e.target.value = raw ? Number(raw).toLocaleString('ko-KR') : ''; }
      if (spaceList && e.target.name === 'f_space') followVenueTotal = inputMoney(e.target) === itemsTotal(priceItems(spaceList, 'data-si'));
      if (followVenueTotal && e.target.matches('[data-si=amount]')) fm.elements.f_space.value = itemsTotal(priceItems(spaceList, 'data-si')).toLocaleString('ko-KR');
      calc();
    };
    body.onchange = calc; calc(); syncOptionRows();
    body.onclick = function (e) {
      if (e.target.closest('[data-period-on]')) {
        var f0 = fm.elements, d0 = { date: f0.date.value, start: f0.start.value, end: f0.end.value };
        periodRows.innerHTML = periodRow(d0) + periodRow({ date: nextDate(d0.date), start: d0.start, end: d0.end });
        setPeriod(true); calc(); $('[data-pd=date]', periodRows).focus(); return;
      }
      if (e.target.closest('[data-period-off]')) {
        var firstRow = $('[data-period-row]', periodRows);
        if (firstRow) { fm.elements.date.value = $('[data-pd=date]', firstRow).value; fm.elements.start.value = $('[data-pd=start]', firstRow).value; fm.elements.end.value = $('[data-pd=end]', firstRow).value; }
        periodRows.innerHTML = ''; setPeriod(false); calc(); fm.elements.date.focus(); return;
      }
      if (e.target.closest('[data-period-add]')) {
        var rowsNow = $$('[data-period-row]', periodRows), last = rowsNow[rowsNow.length - 1];
        if (rowsNow.length >= 14) { M.toast('연속 대관은 14일까지 적을 수 있습니다.'); return; }
        periodRows.insertAdjacentHTML('beforeend', periodRow(last ? { date: nextDate($('[data-pd=date]', last).value), start: $('[data-pd=start]', last).value, end: $('[data-pd=end]', last).value } : {}));
        calc(); periodRows.lastElementChild.querySelector('input').focus(); return;
      }
      var pdel = e.target.closest('[data-period-del]');
      if (pdel) { var drow = pdel.closest('[data-period-row]'), near = drow.nextElementSibling || drow.previousElementSibling; drow.parentNode.removeChild(drow); calc(); (near ? near.querySelector('input') : $('[data-period-add]', fm)).focus(); return; }
      if (e.target.closest('[data-space-apply]')) {
        fm.elements.f_space.value = itemsTotal(priceItems(spaceList, 'data-si')).toLocaleString('ko-KR');
        followVenueTotal = true; appliedVenue = venueConditions(); calc(); fm.elements.f_space.focus();
      }
      if (e.target.closest('[data-optadd]') && optList.children.length < MAX_OPTION_ITEMS) {
        optList.insertAdjacentHTML('beforeend', optRow({}));
        syncOptionRows(); calc(); optList.lastElementChild.querySelector('input').focus();
      }
      var del = e.target.closest('[data-optdel]');
      if (del) {
        var row = del.closest('.act-opt-row'), sibling = row.nextElementSibling || row.previousElementSibling;
        row.remove(); syncOptionRows(); calc(); (sibling ? sibling.querySelector('input') : optAdd).focus();
      }
    };
    fm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (btn.disabled) return;
      var v = val(), problem = invalid(v, C.totals(v.fee));
      showProblem(problem);
      if (problem) { problem.field.focus(); return; }
      if (v.fee.option_items.length > MAX_OPTION_ITEMS) { errEl.textContent = '부가 옵션 항목을 ' + MAX_OPTION_ITEMS + '개 이하로 정리해 주세요.'; return; }
      errEl.textContent = ''; btn.disabled = true;
      A('save', { id: id || undefined, data: v, operator_key: ((fm.querySelector('input[name=operator_key]:checked') || {}).value) || undefined, inquiry_ref: inquiryRef || undefined }).then(function (j) {
        M.toast(id ? '계약서를 고쳤습니다.' : '계약서를 만들었습니다. 이제 대관자에게 보내 주세요.'); load(); open(j.id);
      }, function (er) { btn.disabled = false; errEl.textContent = er.message; if (X.guard(er)) return; });
    });
  }

  /* ---------- 계약서 1건 ---------- */
  function open(id) {
    S.cur = id; var body = drawer('계약서 · ' + id);
    return A('detail?id=' + encodeURIComponent(id)).then(function (d) { if (S.cur !== id || dr.hidden) return; if (C.isService(d.contract.data)) drawService(body, d); else draw(body, d); }, function (e) { body.innerHTML = '<p class="small">' + esc(e.message) + '</p>'; oops(e); });
  }
  function logHtml(list) {
    if (!list || !list.length) return '<p class="small muted">아직 카카오톡으로 보낸 기록이 없습니다.</p>';
    return '<ul class="act-log">' + list.map(function (m) { return '<li><span>' + esc(kst(m.created_at)) + '</span><span>' + esc(m.receiver_mask) + '</span><span class="st ' + (m.status === 'failed' ? 'st-cancel' : m.status === 'accepted' ? 'st-ok' : 'st-pay') + '">' + esc(SENT[m.status] || m.status) + '</span>' + (m.error ? '<small>' + esc(m.error) + '</small>' : '') + '</li>'; }).join('') + '</ul>';
  }
  function draw(body, d) {
    var c = d.contract, data = c.data, r = data.renter || {}, t = c.totals, link = abs(d.link), k = d.kakao;
    var msg = (r.rep || r.name || '') + '님, 메가스팟 공간대관 계약서를 보내드립니다.\n' + (C.SPACES[data.space] || '') + ' · ' + (C.periodText(data) || '') + '\n아래 링크에서 내용과 대관자 정보를 확인하고 ‘확인하고 계약 완료’를 눌러 주세요. 완료 후 같은 화면에서 계약서 PDF·이미지를 내려받을 수 있습니다.\n' + link;
    var head = '<div class="adm-card act-sum"><div><span class="st ' + (ST[c.status] || '') + '">' + esc(c.status_label) + '</span><h3>' + esc(r.name || '-') + (r.rep && r.rep !== r.name ? ' · ' + esc(r.rep) : '') + '</h3>' +
      '<p class="small muted">' + esc(C.SPACES[data.space] || '') + ' · ' + esc(C.periodText(data)) + (C.period(data) ? '' : ' ' + esc(data.start + '~' + data.end)) + (data.booking_code ? ' · 예약 ' + esc(data.booking_code) : '') + (c.inquiry_ref ? ' · 문의 ' + esc(c.inquiry_ref) : '') + (data.operator && data.operator.company ? ' · 계약자 ' + esc(data.operator.company) : '') + '</p></div>' +
      '<div class="act-sum-amt"><b>' + esc(won(t.total)) + '</b><span>예약금 ' + esc(won(data.fee.deposit)) + ' · 잔금 ' + esc(t.paid_full ? '없음' : won(t.balance)) + (!t.paid_full && data.fee.balance_date ? ' (' + data.fee.balance_date.slice(5).replace('-', '/') + (C.balanceWhen(data.fee, data.date) === '이용 후' ? ' · 이용 후' : '') + ')' : '') + '</span></div></div>';
    var stateLine = c.status === 'signed' ? '<div class="adm-card act-signed"><h3>계약 완료</h3><dl><div><dt>확인한 분</dt><dd>' + esc(c.signed.signer) + '</dd></div><div><dt>확인 시각</dt><dd>' + esc(c.signed.at) + '</dd></div><div><dt>접속 IP</dt><dd>' + esc(c.signed_ip || '-') + '</dd></div><div><dt>문서 확인값</dt><dd><code>' + esc(String(c.signed.hash).slice(0, 32)) + '</code></dd></div></dl>' +
        '<div class="act-acts"><a class="btn btn-dark btn-sm" href="' + esc(link) + '" target="_blank" rel="noopener">계약서 보기·PDF 내려받기 ↗</a><button type="button" class="btn btn-light btn-sm" data-copy="' + esc(link) + '">링크 복사</button><button type="button" class="btn btn-light btn-sm act-danger" data-void>계약 취소 처리</button></div></div>'
      : c.status === 'void' ? '<div class="adm-card"><p class="small">취소한 계약서입니다. 링크를 열면 ‘취소된 계약서’로 보입니다.</p></div>'
      : '<div class="adm-card"><h3>대관자에게 보내기</h3><p class="small muted">' + (c.viewed_at ? '대관자가 ' + esc(kst(c.viewed_at)) + '에 처음 열어 봤습니다.' : c.sent_at ? esc(kst(c.sent_at)) + '에 보냈고 아직 열어 보지 않았습니다.' : '아직 보내지 않았습니다.') + '</p>' +
        '<div class="act-link"><code>' + esc(link) + '</code><button type="button" class="btn btn-light btn-sm" data-copy="' + esc(link) + '" data-mark>링크 복사</button></div>' +
        '<div class="act-acts"><button type="button" class="btn btn-light btn-sm" data-copymsg>안내 문구와 함께 복사</button><a class="btn btn-light btn-sm" href="' + esc(link) + '" target="_blank" rel="noopener">고객 화면 미리 보기 ↗</a><button type="button" class="btn btn-light btn-sm" data-edit>내용 고치기</button><button type="button" class="btn btn-light btn-sm" data-relink>링크 다시 만들기</button><button type="button" class="btn btn-light btn-sm act-danger" data-void>계약서 취소</button></div>' +
        '<div class="act-grid"><div class="act-box"><h4>카카오톡 (알림톡)</h4>' + (k.admin_ready && d.recipients.length ? '<div class="act-recips">' + d.recipients.map(function (x, i) { return '<label><input type="checkbox" name="to" value="' + esc(x.phone) + '"' + (i ? '' : ' checked') + '> ' + esc(phone(x.phone)) + ' <small class="muted">' + esc(x.label) + '</small></label>'; }).join('') + '</div><button type="button" class="btn btn-primary btn-sm" data-kakao>카카오톡 보내기</button>'
          : '<p class="small muted">' + (!d.recipients.length ? '보낼 수 있는 휴대폰 번호가 없습니다.' : '카카오톡 계약서 템플릿 준비가 끝나지 않았습니다. ‘계약서 설정’에서 승인·시험을 마치면 보낼 수 있습니다. 그전에는 링크를 복사해 카카오톡 채널 대화방에 붙여 넣어 주세요.') + '</p>') +
        '<p class="small" data-kmsg role="status"></p>' + logHtml(d.messages) + '</div>' +
        '<div class="act-box"><h4>이메일</h4><div class="act-inline"><input class="input" type="email" data-mailto value="' + esc(d.email.to || '') + '" placeholder="받는 사람 이메일"></div>' +
        (d.email.ready ? '<button type="button" class="btn btn-light btn-sm" data-email>이메일 보내기</button>' : '<button type="button" class="btn btn-light btn-sm" data-mailapp>메일 프로그램으로 보내기</button><p class="small muted">Cloudflare에 RESEND_API_KEY·MAIL_FROM을 넣으면 여기서 바로 보냅니다.</p>') + '<p class="small" data-emsg role="status"></p></div></div></div>';
    body.innerHTML = head + stateLine + '<div class="adm-card"><h3>계약서 미리보기</h3><div class="act-paper">' + C.html(Object.assign({}, data, { id: c.id }), { seal: d.seal || '', signature: c.signature, signed_at: c.signed && c.signed.at, signer: c.signed && c.signed.signer, hash: c.signed && c.signed.hash, draft: c.status === 'ready' }) + '</div></div>';
    body.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-copy')) { copy(b.dataset.copy, '링크를 복사했습니다.'); if (b.hasAttribute('data-mark')) A('sent', { id: c.id }).then(load, function () {}); return; }
      if (b.hasAttribute('data-copymsg')) { copy(msg, '안내 문구를 복사했습니다. 카카오톡 채널 대화방이나 문자에 붙여 넣어 주세요.'); A('sent', { id: c.id }).then(load, function () {}); return; }
      if (b.hasAttribute('data-edit')) { form(c.id, data, c.inquiry_ref); return; }
      if (b.hasAttribute('data-relink')) { if (!window.confirm('새 링크를 만들면 지금까지 보낸 링크는 열리지 않습니다. 새 링크를 만들까요?')) return; A('relink', { id: c.id }).then(function () { M.toast('새 링크를 만들었습니다. 대관자에게 다시 보내 주세요.'); open(c.id); load(); }, oops); return; }
      if (b.hasAttribute('data-void')) { if (!window.confirm(c.status === 'signed' ? '계약 완료된 계약서를 취소 처리할까요? 대관자 화면에도 ‘취소’로 보입니다.' : '이 계약서를 취소할까요? 보낸 링크는 ‘취소된 계약서’로 열립니다.')) return; A('void', { id: c.id }).then(function () { M.toast('취소 처리했습니다.'); open(c.id); load(); }, oops); return; }
      if (b.hasAttribute('data-kakao')) {
        var to = $$('input[name=to]:checked', body).map(function (x) { return x.value; }); if (!to.length) { M.toast('보낼 번호를 골라 주세요.'); return; }
        if (!window.confirm(to.map(phone).join(', ') + ' 번호로 계약서 카카오톡을 보낼까요?')) return;
        b.disabled = true; var km = $('[data-kmsg]', body); km.textContent = '보내는 중…';
        A('send', { id: c.id, channel: 'kakao', receivers: to }).then(function (j) { b.disabled = false; km.textContent = j.results.map(function (x) { return x.receiver + ' ' + (SENT[x.status] || x.status) + (x.note ? ' — ' + x.note : ''); }).join(' / '); load(); }, function (er) { b.disabled = false; km.textContent = er.message; oops(er); });
        return;
      }
      if (b.hasAttribute('data-email')) {
        var addr = $('[data-mailto]', body).value.trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) { M.toast('이메일 주소를 확인해 주세요.'); return; }
        if (!window.confirm(addr + ' 로 계약서 링크를 보낼까요?')) return;
        b.disabled = true; var em = $('[data-emsg]', body); em.textContent = '보내는 중…';
        A('send', { id: c.id, channel: 'email', to: addr }).then(function (j) { b.disabled = false; em.textContent = j.results.map(function (x) { return x.receiver + ' ' + (SENT[x.status] || x.status) + (x.note ? ' — ' + x.note : ''); }).join(' / '); load(); }, function (er) { b.disabled = false; em.textContent = er.message; oops(er); });
        return;
      }
      if (b.hasAttribute('data-mailapp')) {
        var to2 = $('[data-mailto]', body).value.trim();
        location.href = 'mailto:' + encodeURIComponent(to2) + '?subject=' + encodeURIComponent('[메가스팟] 공간대관 계약서 확인 안내 (' + c.id + ')') + '&body=' + encodeURIComponent(msg);
        A('sent', { id: c.id }).then(load, function () {});
      }
    };
  }

  /* ---------- 계약서 설정 ---------- */
  function settings() {
    var body = drawer('계약서 설정'); S.cur = '';
    Promise.all([A('settings'), A('kakao')]).then(function (r) { drawSettings(body, r[0], r[1]); }, function (e) { body.innerHTML = '<p class="small">' + esc(e.message) + '</p>'; oops(e); });
  }
  function step(n, done, title, html) { return '<li class="' + (done ? 'done' : '') + '"><span class="no">' + (done ? '✓' : n) + '</span><div><b>' + title + '</b>' + html + '</div></li>'; }
  function drawSettings(body, s, k) {
    var op = s.operator, bk = s.bank, t = k.template;
    var inp = function (name, label, val, attrs) { return '<label>' + label + '<input class="input" name="' + name + '" value="' + esc(val || '') + '" ' + (attrs || '') + '></label>'; };
    body.innerHTML = '<form class="adm-card act-form" data-sf><h3>운영자 정보 <small class="muted">새로 만드는 계약서에 들어갑니다</small></h3><div class="act-2">' +
      inp('o_name', '상호', op.name, 'maxlength="60"') + inp('o_rep', '대표자 (표시)', op.rep, 'maxlength="40"') + inp('o_rep_name', '서명란 대표 이름', op.rep_name, 'maxlength="20"') + inp('o_bizno', '사업자등록번호', op.bizno, 'maxlength="20"') +
      inp('o_address', '주소', op.address, 'maxlength="120"') + inp('o_phone', '연락처', op.phone, 'maxlength="20"') + inp('o_email', '이메일', op.email, 'maxlength="80"') + '</div>' +
      '<h3 style="margin-top:14px">입금 계좌 · 기본값</h3><div class="act-3">' + inp('b_bank', '은행', bk.bank, 'maxlength="20"') + inp('b_number', '계좌번호', bk.number, 'maxlength="30"') + inp('b_holder', '예금주', bk.holder, 'maxlength="40"') + '</div>' +
      '<div class="act-3">' + inp('balance_days', '잔금 기한 기본값 (이용일 며칠 전)', s.balance_days, 'inputmode="numeric" maxlength="2"') + '</div>' +
      '<h3 style="margin-top:14px">식음료 계약 기본 조건 <small class="muted">새 식음료 계약서의 약속 문구에 들어갑니다</small></h3><div class="act-3">' +
      inp('f_confirm', '인원 확정·결제·전액 환불 (행사 며칠 전까지)', s.food_terms.confirm_days, 'inputmode="numeric" maxlength="2"') +
      inp('f_partial', '일부 환불 (행사 며칠 전까지)', s.food_terms.partial_days, 'inputmode="numeric" maxlength="2"') +
      '<label>일부 환불 비율 (%)<input class="input" name="f_rate" value="' + esc(s.food_terms.partial_rate) + '" inputmode="numeric" maxlength="3"></label></div>' +
      '<p class="small" style="margin:6px 0 4px">기본 결제 방법</p><div class="act-checks">' + C.METHODS.map(function (x) { return '<label><input type="checkbox" name="methods" value="' + x[0] + '"' + (s.methods.indexOf(x[0]) >= 0 ? ' checked' : '') + '> ' + esc(x[1]) + '</label>'; }).join('') + '</div>' +
      '<div class="act-sticky"><button class="btn btn-primary" type="submit">설정 저장</button></div></form>' +
      '<div class="adm-card"><h3>법인 도장 <small class="muted">계약서 운영자 서명란 ‘(인)’ 위에 찍힙니다</small></h3><p class="small muted">계약서마다 고른 계약자 회사의 도장이 들어갑니다. 실제 사용인감을 흰 종이에 찍어 사진으로 올리면 가장 정확하고, ‘도장 만들기’로 전자 계약서용 도장을 새로 만들 수도 있습니다. 서명을 마친 계약서는 서명할 때의 도장이 그대로 남습니다.</p>' +
      '<div class="act-seals">' + (s.companies || []).map(function (co) { var img = (s.seals || {})[co.key]; return '<div class="act-seal-co"><div class="act-seal-img">' + (img ? '<img src="' + esc(img) + '" alt="' + esc(co.company) + ' 도장">' : '아직 없음<br>(인)으로 표시') + '</div><div><b>' + esc(co.company) + '</b><small>사업자등록번호 ' + esc(co.bizno) + '</small><div class="act-acts"><button type="button" class="btn btn-primary btn-sm" data-seal-make="' + esc(co.key) + '">' + (img ? '다시 만들기' : '도장 만들기') + '</button><button type="button" class="btn btn-light btn-sm" data-seal-photo="' + esc(co.key) + '">인감 사진 올리기</button>' + (img ? '<button type="button" class="btn btn-light btn-sm act-danger" data-seal-off="' + esc(co.key) + '">지우기</button>' : '') + '</div></div></div>'; }).join('') + '</div></div>' +
      '<div class="adm-card"><h3>공통 서명·도장 <small class="muted">예전 방식</small></h3><p class="small muted">회사 도장이 없을 때 블랭크 계약서와 회사를 알 수 없는 계약서의 ‘(인)’ 자리에 들어갑니다. 아래 칸에 직접 쓰거나, 배경이 투명한 PNG 도장 이미지를 올려 주세요.</p>' +
      '<div class="act-seal"><div class="act-seal-now">' + (s.seal ? '<img src="' + esc(s.seal) + '" alt="지금 쓰는 도장">' : '<span class="muted small">아직 없음 · (인)으로 표시</span>') + '</div>' +
      '<div class="act-pad"><canvas data-seal-pad aria-label="도장·서명 칸"></canvas></div></div><div class="act-acts"><button type="button" class="btn btn-light btn-sm" data-seal-clear>다시 쓰기</button><button type="button" class="btn btn-primary btn-sm" data-seal-save>쓴 서명 저장</button>' +
      '<label class="btn btn-light btn-sm act-file">PNG 올리기<input type="file" accept="image/png" data-seal-file hidden></label>' + (s.seal ? '<button type="button" class="btn btn-light btn-sm act-danger" data-seal-del>도장 지우기</button>' : '') + '</div></div>' +
      '<div class="adm-card"><h3>카카오톡으로 계약서 보내기</h3><p class="small muted">대관자 번호로 계약서 링크를 알림톡으로 보내려면 아래 순서가 필요합니다. 준비 전에도 링크 복사·이메일로 보낼 수 있습니다.</p><ol class="aiv-steps">' +
      step(1, !!k.code, '알리고에 템플릿 등록', '<p class="small muted">알리고 → 카카오톡 → 템플릿 등록에서 아래 본문과 버튼을 그대로 넣고 검수를 요청합니다. 템플릿 이름: <b>' + esc(t.name) + '</b></p><pre class="aiv-tpl">' + esc(t.content) + '</pre><button type="button" class="btn btn-light btn-sm" data-copy-tpl>본문 복사</button>' +
        '<table class="aiv-btns"><thead><tr><th>버튼 이름</th><th>모바일·PC 링크</th></tr></thead><tbody>' + t.buttons.map(function (x) { return '<tr><td>' + esc(x.name) + '</td><td><code>' + esc(x.linkMo) + '</code></td></tr>'; }).join('') + '</tbody></table>') +
      step(2, !!k.code, '연결 서버에 코드 허용', '<p class="small muted">승인 코드를 알리고 연결 서버 환경 변수 <code>' + esc(k.relay_env) + '</code>에 쉼표로 덧붙이고 다시 시작합니다.</p>') +
      step(3, !!k.code, '템플릿 코드 저장', '<div class="aiv-inline"><input class="input" id="act-kcode" maxlength="30" placeholder="UN_0000" value="' + esc(k.code || '') + '"><button type="button" class="btn btn-light btn-sm" data-k="save">저장</button></div>') +
      step(4, k.approved, '승인 확인', '<button type="button" class="btn btn-light btn-sm" data-k="check"' + (k.code ? '' : ' disabled') + '>승인 확인</button><p class="small" data-kcheck></p>') +
      step(5, k.tested, '운영자 번호로 시험 발송', '<div class="aiv-inline"><input class="input" id="act-ktest" type="tel" maxlength="20" placeholder="운영자 휴대폰 번호"><button type="button" class="btn btn-light btn-sm" data-k="test"' + (k.approved && k.live ? '' : ' disabled') + '>시험 발송</button><button type="button" class="btn btn-light btn-sm" data-k="confirm"' + (k.approved ? '' : ' disabled') + '>받았어요</button></div><p class="small" data-ktest></p>' + (k.live ? '' : '<p class="small act-err">서버의 알림톡 발송(ALIGO_LIVE_ENABLED)이 꺼져 있습니다.</p>')) +
      '</ol><p class="small ' + (k.admin_ready ? '' : 'muted') + '">' + (k.admin_ready ? '준비 완료 — 계약서 화면에서 카카오톡 보내기를 쓸 수 있습니다.' : '준비 전') + '</p></div>' +
      '<div class="adm-card"><h3>이메일</h3><p class="small muted">' + (s.email.ready ? '이메일 발송 사용 중 · 보내는 주소 ' + esc(s.email.from) : '이메일 발송 설정이 없습니다. Cloudflare 환경 변수 RESEND_API_KEY와 MAIL_FROM을 넣으면 계약서 화면에서 바로 보낼 수 있습니다. 그전에는 ‘메일 프로그램으로 보내기’를 씁니다.') + '</p></div>';
    var pad = window.SignPad ? window.SignPad($('[data-seal-pad]', body), { color: '#C0262D', width: 3 }) : null;
    var again = function () { settings(); };
    body.onsubmit = function (e) {
      e.preventDefault(); var v = e.target.elements;
      A('settings', { operator: { name: v.o_name.value, rep: v.o_rep.value, rep_name: v.o_rep_name.value, bizno: v.o_bizno.value, address: v.o_address.value, phone: v.o_phone.value, email: v.o_email.value, company: op.company },
        bank: { bank: v.b_bank.value, number: v.b_number.value, holder: v.b_holder.value }, balance_days: Number(v.balance_days.value) || 0,
        food_terms: { confirm_days: v.f_confirm.value, partial_days: v.f_partial.value, partial_rate: v.f_rate.value }, methods: $$('input[name=methods]:checked', e.target).map(function (x) { return x.value; }) })
        .then(function () { M.toast('설정을 저장했습니다. 새로 만드는 계약서부터 들어갑니다.'); again(); }, oops);
    };
    body.onchange = function (e) {
      var fi = e.target.closest('[data-seal-file]'); if (!fi || !fi.files[0]) return;
      var file = fi.files[0]; if (file.type !== 'image/png' || file.size > 130000) { M.toast('130KB 이하 PNG 파일만 올릴 수 있습니다.'); return; }
      var rd = new FileReader(); rd.onload = function () { A('seal', { image: rd.result }).then(function () { M.toast('도장 이미지를 저장했습니다.'); again(); }, oops); }; rd.readAsDataURL(file);
    };
    body.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-copy-tpl')) { copy(t.content, '템플릿 본문을 복사했습니다.'); return; }
      if (b.hasAttribute('data-seal-clear') && pad) { pad.clear(); return; }
      var mk = b.getAttribute('data-seal-make') || b.getAttribute('data-seal-photo'), off = b.getAttribute('data-seal-off');
      if (mk) {
        var co = (s.companies || []).filter(function (x) { return x.key === mk; })[0]; if (!co || !window.SealMaker) { M.toast('도장 만들기 화면을 불러오지 못했습니다. 새로고침해 주세요.'); return; }
        window.SealMaker.open({ company: co.company, tab: b.hasAttribute('data-seal-photo') ? 'photo' : 'make', onSave: function (url) {
          return A('seal', { image: url, company: co.key }).then(function () { M.toast(co.company + ' 도장을 저장했습니다. 계약서에 바로 찍힙니다.'); again(); }, function (er) { oops(er); throw er; });
        } });
        return;
      }
      if (off) { if (!window.confirm('이 회사 도장을 지울까요? 서명 전 계약서에는 (인)으로 표시됩니다. 서명을 마친 계약서는 그대로입니다.')) return; A('seal', { image: '', company: off }).then(again, oops); return; }
      if (b.hasAttribute('data-seal-save')) { if (!pad || pad.isEmpty()) { M.toast('칸 안에 서명이나 도장을 그려 주세요.'); return; } A('seal', { image: pad.toDataURL() }).then(function () { M.toast('운영자 서명을 저장했습니다.'); again(); }, oops); return; }
      if (b.hasAttribute('data-seal-del')) { if (!window.confirm('도장 이미지를 지울까요? 계약서에는 (인)으로 표시됩니다.')) return; A('seal', { image: '' }).then(again, oops); return; }
      var a = b.dataset.k; if (!a) return; b.disabled = true;
      if (a === 'save') A('kakao', { action: 'save', code: $('#act-kcode', body).value.trim() }).then(function () { M.toast('저장했습니다.'); again(); }, function (er) { b.disabled = false; oops(er); });
      if (a === 'check') A('kakao', { action: 'check' }).then(function (r) { settings(); setTimeout(function () { var p = $('[data-kcheck]'); if (p) p.textContent = r.check.message; }, 400); }, function (er) { b.disabled = false; oops(er); });
      if (a === 'test') A('kakao', { action: 'test', receiver: $('#act-ktest', body).value }).then(function (r) { settings(); setTimeout(function () { var p = $('[data-ktest]'); if (p) p.textContent = '시험 메시지 ' + (SENT[r.result.status] || r.result.status) + '. 받으셨으면 ‘받았어요’를 눌러 주세요.'; }, 400); }, function (er) { b.disabled = false; var p = $('[data-ktest]', body); if (p) p.textContent = er.message; if (X.guard(er)) return; });
      if (a === 'confirm') A('kakao', { action: 'confirm' }).then(function () { M.toast('시험 수신을 확인했습니다. 이제 계약서를 카카오톡으로 보낼 수 있습니다.'); again(); }, function (er) { b.disabled = false; var p = $('[data-ktest]', body); if (p) p.textContent = er.message; if (X.guard(er)) return; });
    };
  }

  function selectType(type) {
    S.type = type;
    f.elements.type.value = type;
    f.elements.q.value = '';
    f.elements.q.placeholder = type === 'food' ? '고객명·계약 번호·견적 번호' : type === 'mc' ? '고객명·계약 번호·섭외 요청 번호' : '대관자·연락처·계약 번호·예약번호';
    $('[value="draft"]', f).hidden = !type;
    f.elements.status.value = '';
    $$('#act-types button', sec).forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.type === type)); });
    $('[data-ca="new"]', sec).textContent = type ? '새 ' + C.title({ type: type }) : '새 대관 계약서';
    load();
  }

  function servicePicker(type) {
    var body = drawer('새 ' + C.title({ type: type })); S.cur = '';
    var food = type === 'food', label = food ? '출장뷔페·식음료 견적' : 'MC 섭외 요청';
    body.innerHTML = '<div class="adm-card"><h3>' + label + ' 불러오기</h3><p class="small muted">' +
      (food ? '출장뷔페 화면에 저장한 건과 식음료가 들어간 견적을 불러옵니다. 고객 정보·메뉴·금액·약속 문구가 채워집니다.' : '고객 요청과 저장한 진행자 배정·고객 견적을 불러옵니다.') +
      '</p><form class="act-search"><input class="input" name="q" maxlength="60" aria-label="' + label + ' 검색" placeholder="' +
      (food ? '고객명·연락처·예약번호·견적 번호' : '요청 번호·행사명·고객명') +
      '"><button class="btn btn-primary" type="submit">검색</button><button type="button" class="btn btn-light" data-svc-blank>직접 작성</button></form></div><div data-svc-results class="act-srcs" aria-live="polite"></div>';
    var results = $('[data-svc-results]', body), search = $('.act-search', body), seq = 0;
    function run() {
      var current = ++seq;
      results.textContent = '불러오는 중…';
      A('service-sources?' + new URLSearchParams({ type: type, q: search.elements.q.value.trim() })).then(function (res) {
        if (current !== seq) return;
        results.innerHTML = res.items.map(function (item) {
          return '<button type="button" class="act-src" ' + (item.kind === 'booking' ? 'data-svc-booking' : 'data-svc-ref') + '="' + esc(item.ref) + '"><b>' + esc(item.name || item.ref) +
            '</b><small>' + esc([item.ref, kd(item.date), item.detail].filter(Boolean).join(' · ')) + '</small>' + (item.kind === 'booking' ? '<span class="st st-pay">구성 저장 필요</span>' : item.kind === 'order' ? '<span class="st st-ok">출장뷔페</span>' : '') + '</button>';
        }).join('') || '<p class="small muted">일치하는 ' + label + '이 없습니다.</p>';
      }, function (e) { if (current === seq) { results.textContent = e.message; oops(e); } });
    }
    search.onsubmit = function (e) { e.preventDefault(); run(); };
    body.onclick = function (e) {
      var source = e.target.closest('[data-svc-ref]');
      if (source) fetchService(type, source.dataset.svcRef);
      // 출장뷔페를 아직 저장하지 않은 예약은 계산기로 보내 코스·인원·식사 시각부터 저장합니다
      var bare = e.target.closest('[data-svc-booking]');
      if (bare) { X.closeDrawer(dr, true); X.go('catering'); window.dispatchEvent(new CustomEvent('admin-catering-pick', { detail: { code: bare.dataset.svcBooking } })); }
      if (e.target.closest('[data-svc-blank]')) serviceForm({ type: type }, {});
    };
    run();
  }

  function fetchService(type, ref) {
    S.cur = '';
    var body = drawer(C.title({ type: type })), pending = body.firstElementChild;
    A('service-prefill?' + new URLSearchParams({ type: type, ref: ref })).then(function (res) {
      if (dr.hidden || S.cur || body.firstElementChild !== pending) return;
      if (res.existing) { open(res.existing); return; }
      serviceForm(res.data, { source: res, requested: res.requested });
    }, function (e) {
      if (body.firstElementChild === pending) { body.textContent = e.message; oops(e); }
    });
  }

  function serviceForm(d, state) {
    var food = d.type === 'food', svc = d.service || {}, r = d.renter || {}, p = d.price || {}, source = state.source || {};
    var body = drawer(C.title(d) + (state.id ? ' · ' + state.id : state.amends ? ' · 변경 계약' : ' 작성'));
    S.cur = state.id || '';
    dr.classList.add('act-drawer-editing');
    function input(name, label, value, type, attrs) {
      return '<label class="act-field">' + label + '<input class="input" name="' + name + '" type="' + (type || 'text') + '" value="' + esc(value ?? '') + '" ' + (attrs || '') + '></label>';
    }
    function area(name, label, value, example, limit) {
      // 채워진 문구가 잘려 보이지 않게 줄 수에 맞춰 칸을 키웁니다
      var rows = Math.max(2, Math.min(9, String(value || '').split('\n').reduce(function (sum, row) { return sum + Math.max(1, Math.ceil(row.length / 42)); }, 0)));
      return '<label class="act-field">' + label + '<textarea class="input" name="' + name + '" rows="' + rows + '" maxlength="' + (limit || 1000) +
        '" placeholder="' + esc(example || '') + '">' + esc(value || '') + '</textarea></label>';
    }
    function check(name, label, on) { return '<label><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '> ' + label + '</label>'; }
    function card(label, html) { return '<section class="adm-card"><h3>' + label + '</h3>' + html + '</section>'; }
    function times(prefix, start, end, overnight) {
      return '<div class="act-2"><label class="act-field">시작 시각' + timeSelect('name="' + prefix + 'start"', start) + '</label><label class="act-field">종료 시각' + timeSelect('name="' + prefix + 'end"', end) + '</label>' +
        '</div><div class="act-checks">' + check(prefix + 'overnight', '다음 날 종료', overnight) + '</div>';
    }
    function priceRow(row) {
      var lock = source.lockedPrice ? 'readonly' : '';
      return '<div class="act-svc-price-row" data-svc-row>' + input('item_label', '항목', row.label, 'text', 'maxlength="90" ' + lock) +
        input('item_detail', '산출 내역', row.detail, 'text', 'maxlength="180" ' + lock) + input('item_amount', '금액 (원)', row.amount, 'number', 'min="0" step="1" max="9000000000" ' + lock) +
        (lock ? '' : '<button class="btn btn-light btn-sm" type="button" data-svc-remove aria-label="이 견적 항목 삭제">삭제</button>') + '</div>';
    }
    var operator = C.operatorKey(d.operator);
    var about = '<fieldset class="act-required-group"><legend>공급 사업자</legend><div class="act-checks">' + C.COMPANIES.map(function (entry) {
      return '<label><input type="radio" name="operator" value="' + esc(entry[0]) + '"' + (operator === entry[0] ? ' checked' : '') +
        '> ' + esc(entry[1].company) + ' <small>' + esc(entry[1].bizno) + '</small></label>';
    }).join('') + '</div></fieldset>';
    var rFields = '<div class="act-2">' + input('name', '고객 상호·성명', r.name, 'text', 'maxlength="60"') + input('rep', '담당자', r.rep, 'text', 'maxlength="40"') +
      input('phone', '연락처', r.phone, 'tel', 'maxlength="20"') + input('email', '이메일', r.email, 'email', 'maxlength="80"') +
      input('bizno', '사업자등록번호', r.bizno, 'text', 'maxlength="20"') + input('address', '고객 주소', r.address, 'text', 'maxlength="120"') + '</div>';
    var event = '<div class="act-2">' + input('event', '행사명', d.event, 'text', 'maxlength="80"') + input('date', '행사일', d.date, 'date') +
      input('location', '장소·주소', d.location, 'text', 'maxlength="200"') + input('headcount', '행사 인원', d.headcount, 'number', 'min="1" max="20000"') +
      '</div>' + times('', d.start, d.end, d.overnight);
    var scope = food ? '<fieldset class="act-required-group"><legend>서비스 종류</legend><div class="act-checks">' + Object.keys(C.FOOD_LABELS).map(function (key) {
      var on = (svc.kinds || []).includes(key);
      return '<label><input type="checkbox" name="kind" value="' + key + '"' + (on ? ' checked' : '') + (source.ref ? ' disabled' : '') + '> ' + C.FOOD_LABELS[key] + '</label>';
    }).join('') + '</div></fieldset>' + area('scope', '메뉴·수량 및 제공 범위', svc.scope, '메뉴, 인당 또는 잔 수량, 포함된 서비스', 1800) +
      area('schedule', '세팅·제공·철수 일정', svc.schedule, '반입·세팅 시각, 식사 또는 음료 제공 시간, 철수 시간') +
      area('dietary', '알레르기·식이 및 현장 요청 (선택)', svc.dietary, '필요한 대응·안내 내용만 적어 주세요.') +
      input('deadline', '인원·구성 최종 확정일', svc.deadline, 'date') + area('extra', '추가 인원·옵션 조건', svc.extra, '추가 단가와 요청 기한 또는 해당 없음')
      : input('host', '확정 진행자', svc.host, 'text', 'maxlength="120"') + '<p class="small muted">아래에는 실제 MC 진행 시간을 적어 주세요.</p>' +
        times('mc_', svc.start, svc.end, svc.overnight) + area('rehearsal', '도착·리허설', svc.rehearsal, '도착 시각, 리허설 시각과 방식 또는 해당 없음') +
        area('scope', '진행 범위', svc.scope, '전체 진행, 레크리에이션, 시상식 등', 1800) +
        area('prep', '대본·큐시트·준비물 분담', svc.prep, '게임 준비, 상품, 시상 자료, 음향 등을 누가 준비하는지') +
        area('extra', '시간 초과·추가 업무 조건', svc.extra, '추가 진행 가능 여부, 계산 단위와 금액') +
        area('replacement', '대체 진행 조건', svc.replacement, '대체 진행자를 제안하는 절차와 고객 확인 방식');
    var savedNotice = source.ref ? '<p class="small muted">연결 ' + esc(source.ref) + (/^CO-/.test(source.ref) ? ' · 저장한 출장뷔페 구성을 불러왔습니다.' : source.combined ? ' · 대관 포함 견적에서 식음료 항목만 불러왔습니다.' : '') +
      (source.estimate ? ' · 예산 기준으로 저장된 항목이 있습니다. 확정한 구성과 금액을 검토해 주세요.' : '') + '</p>' : '';
    var req = state.requested;
    var proposal = req && (req.names.length || req.message) ? '<details class="act-svc-reference"><summary>고객 요청 참고</summary>' +
      (req.names.length ? '<p>희망 진행자 ' + esc(req.names.join(', ')) + '</p>' : '') + '<p>' + esc(req.message) + '</p></details>' : '';
    var pricing = '<div data-svc-prices>' + (p.items?.length ? p.items : [{}]).map(priceRow).join('') + '</div>' + (source.lockedPrice ? '<p class="small muted">저장 견적의 항목과 부가세를 사용합니다.</p>' :
      '<button type="button" class="btn btn-light btn-sm" data-svc-add>항목 추가</button>') +
      input('vat', '부가세 (원, 없으면 0)', p.vat, 'number', 'min="0" step="1" max="9000000000" ' + (source.lockedPrice ? 'readonly' : '')) +
      '<p class="act-total" aria-live="polite"><span>공급가액 <b data-svc-supply></b></span><span>서비스 총액 <b data-svc-total></b></span>' +
      (p.expected == null ? '' : '<span>저장 견적의 식음료 합계 <b>' + won(p.expected) + '</b></span>') + '</p>';
    var billing = '<label class="act-field">청구 방식<select class="select" name="billing"><option value="">선택</option><option value="separate"' +
      (d.billing === 'separate' ? ' selected' : '') + '>서비스 금액 별도 청구</option><option value="included"' +
      (d.billing === 'included' ? ' selected' : '') + '>서명 완료된 대관 계약에 이미 포함 · 별도 청구 0원</option></select></label>' +
      '<div data-svc-parent>' + input('parent', '기존 대관 계약번호', d.parent, 'text', 'maxlength="20" placeholder="RC-…"') + '</div>' +
      area('payment', '결제 방법·기한', d.payment, '선금·잔금, 결제 기한, 결제 방법. 포함 청구일 때는 필요한 안내만 적습니다.');
    var notices = (source.notices || []).length ? '<div class="act-svc-notice" role="note"><b>보내기 전에 확인해 주세요</b><ul>' + source.notices.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : '';
    var fillTerms = food ? '<div class="act-svc-fill"><button type="button" class="btn btn-light btn-sm" data-svc-terms>행사일 기준으로 약속 문구 채우기</button><span class="small muted">확정일·취소 환불·변경·결제 문구를 계약서 설정의 기본 조건으로 다시 씁니다.</span></div>' : '';
    body.innerHTML = '<form id="act-service" class="act-form act-service-form" novalidate>' + notices + savedNotice + proposal +
      card('계약 당사자', about + rFields) + card('행사 정보', event) + card('서비스 범위', scope) + card('서비스 금액', pricing) +
      card('청구 및 결제 약정', billing) + card('취소·변경 및 특약', fillTerms + area('after', '취소 및 환불 조건', d.after, '취소 시점별 수수료·환불 기준') +
        area('change', '일정·구성 변경 조건', d.change, '변경 요청 기한, 가능 범위와 비용') + area('special', '특약 (선택)', d.special)) + '</form>';
    var fm = $('#act-service', body), el = fm.elements, rows = $('[data-svc-prices]', fm);
    var ready = state.status === 'ready';
    footer.hidden = false;
    footer.innerHTML = '<p data-err role="alert" hidden></p><div class="act-footer-actions">' +
      (ready ? '<button class="btn btn-primary" type="submit" form="act-service">수정 저장</button>' :
        '<button class="btn btn-light" type="submit" form="act-service">초안 저장</button><button class="btn btn-primary" type="submit" form="act-service" data-issue>발급하고 링크 만들기</button>') + '</div>';
    function val(name) { return el[name].value.trim(); }
    function number(field) { return field.value === '' || field.validity.badInput ? null : Number(field.value); }
    function price() {
      return { items: $$('[data-svc-row]', rows).map(function (row) { return {
        label: $('[name=item_label]', row).value.trim(), detail: $('[name=item_detail]', row).value.trim(), amount: number($('[name=item_amount]', row))
      }; }), vat: number(el.vat) };
    }
    function recalc() {
      var t = C.serviceTotals({ price: price(), billing: val('billing') });
      $('[data-svc-parent]', fm).hidden = val('billing') !== 'included';
      $('[data-svc-supply]', fm).textContent = won(t.supply);
      $('[data-svc-total]', fm).textContent = won(t.total);
    }
    fm.addEventListener('input', recalc);
    fm.addEventListener('click', function (e) {
      if (e.target.closest('[data-svc-terms]')) {
        A('settings').then(function (s) {
          var kinds = $$('[name=kind]:checked', fm).map(function (x) { return x.value; });
          var course = $$('[name=item_detail]', fm).map(function (x) { return /1인당 ([\d,]+)원/.exec(x.value); }).filter(Boolean)[0], sums = C.serviceTotals({ price: price() });
          var unit = course && sums.supply ? Math.round(Number(course[1].replace(/,/g, '')) * sums.total / sums.supply) : null;
          var t = C.foodTerms({ date: val('date'), kinds: kinds, unit: unit }, { terms: s.food_terms, bank: s.bank, today: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) });
          if (!t) { M.toast('행사일을 먼저 적어 주세요.'); el.date.focus(); return; }
          ['deadline', 'extra', 'after', 'change', 'payment'].forEach(function (name) { el[name].value = t[name]; });
          ['schedule', 'special'].forEach(function (name) { if (!val(name)) el[name].value = t[name]; });
          M.toast('기본 조건으로 채웠습니다. 문구를 확인해 주세요.');
        }, oops);
        return;
      }
      if (e.target.closest('[data-svc-add]') && rows.children.length < 40) {
        rows.insertAdjacentHTML('beforeend', priceRow({}));
        $('input', rows.lastElementChild).focus();
      }
      var remove = e.target.closest('[data-svc-remove]');
      if (remove) { remove.closest('[data-svc-row]').remove(); recalc(); }
    });
    fm.onsubmit = function (e) {
      e.preventDefault();
      var issue = !!e.submitter?.hasAttribute('data-issue');
      var renter = {};
      ['name', 'rep', 'phone', 'email', 'bizno', 'address'].forEach(function (name) { renter[name] = val(name); });
      var service = food ? { kinds: $$('[name=kind]:checked', fm).map(function (x) { return x.value; }), scope: val('scope'), schedule: val('schedule'),
        dietary: val('dietary'), deadline: val('deadline'), extra: val('extra'), course: svc.course } : { host: val('host'), start: val('mc_start'), end: val('mc_end'),
        overnight: el.mc_overnight.checked, scope: val('scope'), rehearsal: val('rehearsal'), prep: val('prep'), extra: val('extra'), replacement: val('replacement') };
      var data = { type: d.type, renter: renter, event: val('event'), date: val('date'), location: val('location'), headcount: number(el.headcount), start: val('start'),
        end: val('end'), overnight: el.overnight.checked, service: service, price: price(), billing: val('billing'), parent: val('parent'),
        payment: val('payment'), after: val('after'), change: val('change'), special: val('special') };
      var error = $('[data-err]', footer), buttons = $$('button', footer);
      buttons.forEach(function (button) { button.disabled = true; }); error.hidden = true;
      A('service-save', { id: state.id, revision: state.revision, source_ref: source.ref, amends: state.amends, operator_key: el.operator.value, issue: issue, data: data })
        .then(function (res) { load(); open(res.id); M.toast(issue ? '계약서를 발급했습니다. 고객에게 보낼 링크를 확인해 주세요.' : ready ? '수정 내용을 저장했습니다.' : '초안을 저장했습니다.'); },
          function (ex) { buttons.forEach(function (button) { button.disabled = false; }); error.textContent = ex.message; error.hidden = false; X.guard(ex); });
    };
    recalc();
  }

  function drawService(body, d) {
    var c = d.contract, data = c.data, r = data.renter, link = d.link && abs(d.link);
    $('#act-d-title').textContent = C.title(data) + ' · ' + c.id;
    var heading = '<div class="adm-card act-sum"><div><span class="st ' + (ST[c.status] || '') + '">' + esc(c.status_label) + '</span><h3>' + esc(data.event || '행사명 미정') +
      '</h3><p class="small muted">' + esc([r.name, C.dateText(data.date), data.location, d.source?.ref].filter(Boolean).join(' · ')) + '</p></div><div class="act-sum-amt"><b>' +
      won(c.totals.total) + '</b>' + (data.billing === 'included' ? '<span>대관 계약에 포함 · 별도 청구 0원</span>' : '') + '</div></div>';
    function action(key, label, style) { return '<button type="button" class="btn btn-' + (style || 'light') + ' btn-sm" data-svc-action="' + key + '">' + label + '</button>'; }
    var actions = '', context = '', smsTo = String(r.phone || '').replace(/\D/g, '');
    if (!/^01\d{8,9}$/.test(smsTo)) smsTo = '';
    if (c.status === 'draft') {
      context = '<p class="small muted">초안을 열어 필수 항목을 확인한 뒤 발급하면 고객용 링크가 만들어집니다.</p>';
      actions = action('edit', '초안 열기', 'primary') + action('void', '초안 취소');
    } else if (c.status === 'ready') {
      context = '<p class="small muted">' + (c.viewed_at ? '고객이 ' + esc(kst(c.viewed_at)) + '에 열었습니다.' : c.sent_at ? esc(kst(c.sent_at)) + '에 발송을 기록했습니다.' : '고객에게 보낸 기록이 없습니다.') + '</p>';
      actions = action('copy', '안내 문구와 링크 복사', 'primary') + (smsTo ? action('sms', '문자로 보내기') : '') + action('edit', '내용 수정') + action('relink', '링크 다시 만들기') + action('void', '계약서 취소');
    } else if (c.status === 'signed') {
      context = '<p class="small muted">서명 ' + esc(c.signed.signer) + ' · ' + esc(c.signed.at) + (c.signed.hash ? ' · 문서 확인값 ' + esc(c.signed.hash.slice(0, 16)) : '') + '</p>';
      actions = d.successor ? action('successor', '변경 계약 열기') : action('amend', '변경 계약 초안 만들기');
      actions += action('copy', '안내 문구와 링크 복사') + action('void', '취소 처리');
    } else context = '<p class="small muted">취소된 계약서입니다.</p>';
    if (link && c.status !== 'void') {
      actions += '<a class="btn btn-light btn-sm" href="' + esc(link) + '" target="_blank" rel="noopener">' +
        (c.status === 'signed' ? '계약서 보기·PDF 내려받기 ↗' : '고객 화면 미리보기 ↗') + '</a>';
    }
    var mail = c.status === 'ready' ? '<div class="act-acts act-svc-email"><label class="sr-only" for="act-svc-mail">받는 사람 이메일</label>' +
      '<input class="input" id="act-svc-mail" type="email" placeholder="받는 사람 이메일" value="' + esc(d.email.to) + '">' +
      action('email', d.email.ready ? '이메일 발송' : '메일 프로그램으로 열기') + '</div><p class="small" data-svc-status role="status"></p>' : '';
    var payment = d.settlement ? '<div class="adm-card"><h3>현재 수납 현황</h3><p class="small muted">식음료 단독 예약 ' +
      esc(d.settlement.booking) + ' · 조회 시점 기준</p><div class="act-total"><span>현재 수납액 <b>' + won(d.settlement.received) +
      '</b></span><span>남은 잔금 <b>' + won(d.settlement.balance) + '</b></span></div></div>' : '';
    body.innerHTML = heading + payment + '<div class="adm-card">' + context + '<div class="act-acts">' + actions + '</div>' + mail + '</div>' +
      '<div class="adm-card"><h3>계약서 미리보기</h3><div class="act-paper">' + C.html(data, { seal: d.seal, signature: c.signature,
        signed_at: c.signed?.at, signer: c.signed?.signer, hash: c.signed?.hash, draft: c.status !== 'signed' }) + '</div></div>';
    var message = (r.rep || r.name || '고객') + '님, 메가스팟 ' + C.title(data) + '를 보내드립니다.\n' +
      (data.type === 'food' ? [C.dateText(data.date), data.headcount ? data.headcount + '명' : '', '총액 ' + won(c.totals.total) + ' (부가세 포함)'].filter(Boolean).join(' · ') + '\n' : '') +
      (c.status === 'signed' ? '아래에서 완료된 계약서 PDF를 내려받을 수 있습니다.' : data.type === 'food' ? '아래 링크에서 내용을 확인하고 ‘확인하고 계약 확정’을 눌러 주세요.' : '아래에서 계약 내용을 확인하고 서명해 주세요.') + '\n' + link;
    function markSent() { if (c.status === 'ready') A('sent', { id: c.id }).then(load, function () {}); }
    body.onclick = function (e) {
      var button = e.target.closest('[data-svc-action]'); if (!button) return;
      var key = button.dataset.svcAction;
      if (key === 'edit') return serviceForm(data, { id: c.id, status: c.status, source: d.source, revision: d.revision });
      if (key === 'amend') {
        var replacement = Object.assign({}, data, { price: Object.assign({}, data.price, { expected: null }) });
        return serviceForm(replacement, { amends: c.id, source: d.source && Object.assign({}, d.source, { lockedPrice: false }) });
      }
      if (key === 'successor') return open(d.successor);
      if (key === 'copy') { copy(message, '안내 문구와 링크를 복사했습니다. 카카오톡이나 문자에 붙여 넣어 주세요.'); markSent(); return; }
      if (key === 'sms') { location.href = 'sms:' + smsTo + '?&body=' + encodeURIComponent(message); markSent(); return; }
      if (key === 'void' || key === 'relink') {
        var confirmText = key === 'void' ? '이 계약서를 취소 처리할까요?' : '이전 링크는 열리지 않습니다. 링크를 다시 만들까요?';
        if (!window.confirm(confirmText)) return;
        button.disabled = true;
        return A(key, { id: c.id }).then(function () { open(c.id); load(); }, function (ex) { button.disabled = false; oops(ex); });
      }
      var address = $('#act-svc-mail', body), status = $('[data-svc-status]', body);
      if (!address.value.trim() || !address.checkValidity()) { address.focus(); status.textContent = '받는 사람 이메일을 확인해 주세요.'; return; }
      if (!d.email.ready) {
        location.href = 'mailto:' + encodeURIComponent(address.value.trim()) + '?subject=' + encodeURIComponent('[메가스팟] ' + C.title(data)) + '&body=' + encodeURIComponent(message);
        return;
      }
      if (!window.confirm(address.value.trim() + '에 계약서 링크를 보낼까요?')) return;
      button.disabled = true;
      A('send', { id: c.id, channel: 'email', to: address.value.trim() }).then(function (res) {
        button.disabled = false;
        status.textContent = res.results.map(function (item) { return item.receiver + ' · ' + (SENT[item.status] || item.status); }).join(' / ');
        load();
      }, function (ex) { button.disabled = false; status.textContent = ex.message; X.guard(ex); });
    };
  }

  /* ---------- 이벤트 ---------- */
  f.addEventListener('submit', function (e) { e.preventDefault(); load(); });
  sec.addEventListener('click', function (e) {
    var tab = e.target.closest('#act-types [data-type]'); if (tab) { selectType(tab.dataset.type); return; }
    var b = e.target.closest('[data-open]'); if (b) { open(b.dataset.open); return; }
    var a = e.target.closest('[data-ca]'); if (!a) return;
    if (a.dataset.ca === 'new') { if (S.type) servicePicker(S.type); else picker(); }
    if (a.dataset.ca === 'settings') settings();
    if (a.dataset.ca === 'reload') load();
  });
  document.addEventListener('click', function (e) {
    var control = e.target.closest('[data-service-contract]');
    if (!control || !X.visible()) return;
    e.preventDefault();
    var type = control.dataset.serviceContract, ref = control.dataset.sourceRef;
    X.go('contracts');
    selectType(type);
    if (ref) fetchService(type, ref); else servicePicker(type);
  });
  X.register('contracts', load);
})();
