/* 관리자 · 거래명세서 만들기 (2026-12-21)
   공급자(계약서와 같은 회사 목록)·공급받는 자·항목을 적으면 오른쪽에 거래명세서가 바로 그려지고, [PDF 저장]으로 내려받습니다.
   · 공급자 도장은 계약서 설정에 올린 회사별 도장을 그대로 씁니다(/api/contracts/admin/settings). 이 화면에서 올린 도장은 이번 한 장에만 쓰고 저장하지 않습니다.
   · 서버·DB에는 아무것도 저장하지 않습니다. 쓰던 내용은 이 브라우저에만 임시로 남깁니다(localStorage).
   본문·계산: assets/js/statement-doc.js · 모양: assets/css/statement-doc.css · PDF 도구: assets/js/vendor/html2pdf.bundle.min.js */
(function () {
  'use strict';
  var X = window.MEGASPOT_ADMIN, M = window.MEGASPOT, D = window.MEGASPOT_STATEMENT, C = window.MEGASPOT_CONTRACT;
  if (!X || !M || !D) return;
  var main = document.querySelector('.adm-main'); if (!main) return;
  var esc = X.esc, KEY = 'megaspot.admin.statement.v1';
  function $(s, r) { return (r || document).querySelector(s); }
  function today() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  // 공급자 기본값: 계약서의 회사 목록. 업태·종목은 아는 것만 채웁니다(화면에서 고칠 수 있습니다).
  var EXTRA = { blank: { type: '서비스업', item: '경영컨설팅 및 관련서비스업' } };
  var COMPANIES = (C && C.COMPANIES || []).map(function (x) { var c = x[1]; return { key: x[0], company: c.company, rep: c.rep_name || '', bizno: c.bizno, address: c.address, type: (EXTRA[x[0]] || {}).type || '', item: (EXTRA[x[0]] || {}).item || '' }; });
  var GROUPS = ['공간 이용료', '식비', '부대 서비스', '기타'];
  var seals = {}, oneSeal = '', phone = '';
  function blankItem() { return { group: '공간 이용료', name: '', note: '', qty: '', unit: '', price: '', amount: '' }; }
  function fresh() {
    var co = COMPANIES[0] || {};
    return { co: co.key || '', supplier: Object.assign({}, co), buyer: { name: '', rep: '', bizno: '', address: '', event: '' }, use_date: '', use_time: '', space: '메가스팟 건대 1호점', issued: today(), traded: '', paid: false, memo: '', items: [blankItem()] };
  }
  var S; try { S = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { S = null; }
  if (!S || !Array.isArray(S.items)) S = fresh();
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }

  var sec = document.createElement('section'); sec.className = 'adm-view'; sec.id = 'view-statements'; sec.hidden = true;
  sec.innerHTML = '<header class="adm-head"><div><h1>거래명세서</h1><p class="small muted">공급자·공급받는 자·항목을 적으면 오른쪽에 바로 그려집니다. 서버에는 저장하지 않고, 쓰던 내용은 이 브라우저에만 남습니다.</p></div>' +
    '<div class="row"><button class="btn btn-light btn-sm" type="button" data-stm="reset">새로 쓰기</button></div></header>' +
    '<div class="stm-wrap"><form class="adm-card stm-form" data-stm-form autocomplete="off"></form><div class="stm-preview" data-stm-preview></div></div>';
  main.appendChild(sec);
  var form = $('[data-stm-form]', sec), preview = $('[data-stm-preview]', sec);

  function inp(path, label, val, attrs) { return '<label>' + label + '<input class="input" data-k="' + path + '" value="' + esc(val == null ? '' : val) + '" ' + (attrs || '') + '></label>'; }
  function itemHtml(r, i) {
    return '<div class="stm-item" data-i="' + i + '">' +
      '<select class="input" data-f="group">' + GROUPS.concat(GROUPS.indexOf(r.group) < 0 && r.group ? [r.group] : []).map(function (g) { return '<option' + (g === r.group ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select>' +
      '<input class="input stm-wide" data-f="name" placeholder="항목 (예: 1호점 대관)" value="' + esc(r.name) + '">' +
      '<input class="input" data-f="qty" placeholder="수량" inputmode="numeric" value="' + esc(r.qty) + '">' +
      '<input class="input" data-f="unit" placeholder="단위 (시간·명·식)" value="' + esc(r.unit) + '">' +
      '<input class="input" data-f="price" placeholder="단가" inputmode="numeric" value="' + esc(r.price) + '">' +
      '<input class="input stm-wide" data-f="note" placeholder="설명 (선택)" value="' + esc(r.note) + '">' +
      '<input class="input" data-f="amount" placeholder="금액 (비우면 수량×단가)" inputmode="numeric" value="' + esc(r.amount) + '">' +
      '<span></span><span></span><button type="button" class="btn btn-light btn-sm" data-stm="del">항목 빼기</button></div>';
  }
  function drawForm() {
    var s = S.supplier, b = S.buyer;
    form.innerHTML = '<h3>공급자</h3><div class="stm-co">' + COMPANIES.map(function (c) { return '<label><input type="radio" name="stm-co" value="' + esc(c.key) + '"' + (S.co === c.key ? ' checked' : '') + '> ' + esc(c.company) + ' <small class="muted">' + esc(c.bizno) + '</small></label>'; }).join('') + '</div>' +
      '<div class="stm-2">' + inp('supplier.rep', '대표자', s.rep) + inp('supplier.bizno', '등록번호', s.bizno) + '</div>' + inp('supplier.address', '주소', s.address) +
      '<div class="stm-2">' + inp('supplier.type', '업태', s.type) + inp('supplier.item', '종목', s.item) + '</div>' +
      '<p class="small muted" data-stm-seal></p><label class="btn btn-light btn-sm" style="display:inline-block">이번 한 장에만 쓸 도장 올리기<input type="file" accept="image/png,image/jpeg" data-stm-file hidden></label>' +
      '<h3>공급받는 자</h3>' + inp('buyer.name', '상호(성명)', b.name, 'maxlength="80"') + '<div class="stm-2">' + inp('buyer.rep', '대표자 (선택)', b.rep) + inp('buyer.bizno', '등록번호 (선택)', b.bizno) + '</div>' +
      inp('buyer.address', '주소 (선택)', b.address) + inp('buyer.event', '행사명 (선택)', b.event) +
      '<h3>이용·날짜</h3><div class="stm-2">' + inp('use_date', '이용일', S.use_date, 'type="date"') + inp('use_time', '이용 시간', S.use_time, 'placeholder="13:00–21:00"') + '</div>' + inp('space', '이용 공간', S.space) +
      '<div class="stm-2">' + inp('issued', '작성일', S.issued, 'type="date"') + inp('traded', '거래일 (비우면 이용일)', S.traded, 'type="date"') + '</div>' +
      '<h3>거래 내역 <small class="muted">금액은 부가세 포함</small></h3><div data-stm-items>' + S.items.map(itemHtml).join('') + '</div>' +
      '<button type="button" class="btn btn-light btn-sm" data-stm="add">항목 더하기</button>' +
      '<h3>기타</h3><label><input type="checkbox" data-k="paid"' + (S.paid ? ' checked' : '') + '> 결제 완료 표시 넣기</label>' +
      '<label>메모 (아래쪽에 한 줄씩)<textarea class="input" rows="2" data-k="memo">' + esc(S.memo) + '</textarea></label>' +
      '<div class="stm-acts"><button type="button" class="btn btn-primary" data-stm="pdf">PDF 저장</button><button type="button" class="btn btn-light" data-stm="png">이미지 저장</button></div>';
    drawPreview();
  }
  function sealFor() { if (oneSeal) return oneSeal; return seals[S.co] || (S.co === 'blank' ? seals.common || '' : ''); }
  function doc() { return Object.assign({}, S, { supplier: Object.assign({}, S.supplier, { phone: phone }), seal: sealFor(), traded: S.traded || S.use_date }); }
  function drawPreview() {
    preview.innerHTML = D.html(doc());
    fit();
    var note = $('[data-stm-seal]', form);
    if (note) note.textContent = oneSeal ? '이번에 올린 도장을 씁니다(저장하지 않음).' : sealFor() ? '계약서 설정에 저장된 이 회사 도장을 찍습니다.' : '이 회사 도장이 없어 (인)으로 나옵니다. 계약서 → 계약서 설정에서 올려 두면 다음부터 자동으로 찍힙니다.';
  }
  // 미리보기는 A4 폭(794px) 그대로 그린 뒤 칸 너비에 맞게 줄입니다
  function fit() {
    var page = preview.firstChild; if (!page || !preview.clientWidth) return;
    var k = Math.min(1, (preview.clientWidth - 32) / 794);
    page.style.transform = 'scale(' + k + ')'; preview.style.height = Math.ceil(page.offsetHeight * k + 32) + 'px';
  }
  window.addEventListener('resize', function () { if (!sec.hidden) fit(); });
  function set(path, v) { var p = path.split('.'); if (p.length === 2) S[p[0]][p[1]] = v; else S[p[0]] = v; }
  form.addEventListener('input', function (e) {
    var t = e.target, it = t.closest('[data-i]');
    if (it && t.dataset.f) S.items[+it.dataset.i][t.dataset.f] = t.value;
    else if (t.dataset.k) set(t.dataset.k, t.type === 'checkbox' ? t.checked : t.value);
    keep(); drawPreview();
  });
  form.addEventListener('change', function (e) {
    var t = e.target;
    if (t.name === 'stm-co') { var c = COMPANIES.filter(function (x) { return x.key === t.value; })[0] || {}; S.co = c.key; S.supplier = Object.assign({}, c); oneSeal = ''; keep(); drawForm(); return; }
    if (t.hasAttribute('data-stm-file') && t.files[0]) {
      var f = t.files[0]; if (f.size > 1500000) { M.toast('도장 그림은 1.5MB 이하로 올려 주세요.'); return; }
      var rd = new FileReader(); rd.onload = function () { oneSeal = rd.result; drawPreview(); }; rd.readAsDataURL(f);
    }
  });
  var lib = null;
  function loadPdf() {
    if (window.html2pdf) return Promise.resolve(window.html2pdf);
    if (!lib) lib = new Promise(function (res, rej) { var s = document.createElement('script'); s.src = '/assets/js/vendor/html2pdf.bundle.min.js'; s.onload = function () { res(window.html2pdf); }; s.onerror = function () { lib = null; rej(new Error('PDF 도구를 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요.')); }; document.head.appendChild(s); });
    return lib;
  }
  function fileName(ext) { return ('거래명세서_' + (S.buyer.name || '고객') + '_' + String(S.traded || S.use_date || S.issued || '').replace(/-/g, '')).replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_') + '.' + ext; }
  function download(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
  function exportDoc(kind, btn) {
    if (!D.totals(S.items).lines.length) { M.toast('거래 내역을 한 줄 이상 적어 주세요.'); return; }
    if (!String(S.buyer.name || '').trim()) { M.toast('공급받는 자 상호(성명)를 적어 주세요.'); return; }
    var box = document.createElement('div'); box.className = 'stm-shot'; box.setAttribute('aria-hidden', 'true'); box.innerHTML = D.html(doc()); document.body.appendChild(box);
    var label = btn.textContent; btn.disabled = true; btn.textContent = '만드는 중…';
    var done = function () { box.remove(); btn.disabled = false; btn.textContent = label; };
    loadPdf().then(function (h2p) {
      return (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function () {
        var w = h2p().set({ margin: 0, filename: fileName('pdf'), image: { type: 'jpeg', quality: 0.96 }, html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false }, jsPDF: { unit: 'px', format: [794, 1123], orientation: 'portrait', hotfixes: ['px_scaling'] } }).from(box.firstChild);
        if (kind === 'pdf') return w.outputPdf('blob').then(function (b) { download(b, fileName('pdf')); });
        return w.toCanvas().get('canvas').then(function (cv) { return new Promise(function (res, rej) { cv.toBlob(function (b) { if (!b) return rej(new Error('이미지를 만들지 못했습니다.')); download(b, fileName('png')); res(); }, 'image/png'); }); });
      });
    }).then(function () { done(); M.toast(kind === 'pdf' ? 'PDF를 내려받았습니다.' : '이미지를 내려받았습니다.'); }, function (e) { done(); M.toast((e && e.message) || '파일을 만들지 못했습니다.'); });
  }
  sec.addEventListener('click', function (e) {
    var b = e.target.closest('[data-stm]'); if (!b) return;
    var a = b.dataset.stm;
    if (a === 'add') { S.items.push(blankItem()); keep(); drawForm(); }
    if (a === 'del') { S.items.splice(+b.closest('[data-i]').dataset.i, 1); if (!S.items.length) S.items.push(blankItem()); keep(); drawForm(); }
    if (a === 'reset') { if (!window.confirm('쓰던 내용을 지우고 새로 쓸까요?')) return; S = fresh(); oneSeal = ''; keep(); drawForm(); }
    if (a === 'pdf' || a === 'png') exportDoc(a, b);
  });
  var loaded = false;
  function load() {
    drawForm(); requestAnimationFrame(fit);
    if (loaded) return; loaded = true;
    M.api('/contracts/admin/settings').then(function (r) { seals = r.seals || {}; phone = (r.operator && r.operator.phone) || ''; drawPreview(); }, function (e) { loaded = false; if (X.guard(e)) return; M.toast('도장을 불러오지 못했습니다. (인)으로 표시합니다.'); });
  }
  X.register('statements', load);
})();
