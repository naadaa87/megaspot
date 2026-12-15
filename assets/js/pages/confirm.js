/* 고객용 예약확정서 (/confirm/) — 링크(?c=예약번호&k=토큰) 또는 예약번호 + 휴대폰 뒷 4자리로 열고, PDF·이미지로 저장하거나 공유합니다 */
(function(){
  var M = window.MEGASPOT, X = window.MEGASPOT_CONFIRM; if (!M || !X) return;
  var $ = function(s){ return document.querySelector(s); };
  var form = $('#cfd-find'), view = $('#cfd-view'), errBox = $('#cfd-err'), canvas = $('#cfd-canvas'), cur = null, link = '';
  var requestId = 0, pending = null, checkOnReturn = false;
  function fail(msg){cur=null; errBox.textContent = msg; errBox.hidden = false; form.hidden = false; view.hidden = true; }
  function show(doc, k, nextCanvas){
    cur = doc; link = location.origin + '/confirm/?c=' + encodeURIComponent(doc.code) + '&k=' + encodeURIComponent(k || '');
    try { if (k) history.replaceState(null, '', '/confirm/?c=' + encodeURIComponent(doc.code) + '&k=' + encodeURIComponent(k)); } catch (e) {}
    var hub = $('#cfd-hub'); if (hub) hub.href = k ? '/my-booking/#c=' + encodeURIComponent(doc.code) + '&k=' + encodeURIComponent(k) : '/my-booking/';
    $('#cfd-title').textContent = (doc.doc_type==='cancellation'?'취소·환불 정산서 · ':'예약번호 ') + doc.code;
    $('#cfd-sub').textContent = ' · ' + (X.periodDate ? X.periodDate(doc) : X.dateText(doc.date)) + ' · ' + X.timeText(doc);
    form.hidden = true; errBox.hidden = true; view.hidden = false;
    var esc = M.esc, rows = [['예약자', doc.customer], [doc.food_event?'행사 장소':'공간', (doc.space && doc.space.name) || '메가스팟 건대'], [doc.period && doc.period.days && doc.period.days.length > 1 ? '이용 기간' : '이용일', X.periodDate ? X.periodDate(doc) : X.dateText(doc.date)], ['이용 시간', X.timeText(doc) + (doc.time_note ? ' · ' + doc.time_note : '')], ['인원', doc.headcount ? doc.headcount + '명' : ''], ['행사', doc.event]];
    if (doc.doc_type!=='cancellation'&&doc.show_amount && doc.amount != null) rows.push(['확정 금액', doc.amount.toLocaleString('ko-KR') + '원' + (doc.amount_note ? ' (' + doc.amount_note + ')' : '') + ' · ' + X.paymentText(doc)]);
    rows=rows.concat(X.settlementRows(doc),X.receptionRows(doc),window.MEGASPOT_FOOD_SERVICES.documentRows(doc));
    $('#cfd-info').innerHTML = rows.filter(function(r){ return r[1]; }).map(function(r){ return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('');
    nextCanvas.setAttribute('aria-label', '메가스팟 예약확정서 — 예약번호 ' + doc.code + ', ' + (X.periodDate ? X.periodDate(doc) : X.dateText(doc.date)) + ' ' + X.timeText(doc));
    canvas.replaceWith(nextCanvas); canvas = nextCanvas;
    document.title = (doc.doc_type==='cancellation'?'취소·환불 정산서 ':'예약확정서 ') + doc.code + ' · 메가스팟';
  }
  function load(p, path){
    var id = ++requestId, current = { path: path };
    pending = current;
    current.promise = p.then(function(r){
      if (id !== requestId) return false;
      // Draw into a separate canvas until both the lookup and the preview are current.
      var preview = canvas.cloneNode(false);
      return X.render(r.doc, preview).then(function(){
        if (id !== requestId) return false;
        show(r.doc, r.k, preview);
        return true;
      });
    }).catch(function(e){
      if (id !== requestId) return false;
      fail(e.code === 'NO_API' ? '지금은 확정서를 불러올 수 없습니다. 잠시 후 다시 시도하거나 카카오톡으로 문의해 주세요.' : e.message || '확정서를 찾지 못했습니다.');
      throw e;
    }).finally(function(){ if (pending === current) pending = null; });
    return current.promise;
  }
  function linkPath(){
    var q = new URLSearchParams(location.search), c = q.get('c'), k = q.get('k');
    return c && k ? '/confirm?c=' + encodeURIComponent(c) + '&k=' + encodeURIComponent(k) : '';
  }
  function loadLink(path){
    return pending && pending.path === path ? pending.promise : load(M.api(path), path);
  }
  function checkReturnedLink(){
    if (document.hidden || !checkOnReturn) return;
    checkOnReturn = false;
    var path = linkPath();
    if (path && (!pending || pending.path)) loadLink(path).catch(function(){});
  }
  var c = new URLSearchParams(location.search).get('c'), path = linkPath();
  if (c) $('#cfd-code').value = c;
  if (path) { form.hidden = true; loadLink(path).catch(function(){}); }
  document.addEventListener('visibilitychange', function(){
    if (document.hidden) checkOnReturn = true;
    else checkReturnedLink();
  });
  window.addEventListener('pagehide', function(){
    checkOnReturn = true; requestId++; pending = null;
  });
  window.addEventListener('pageshow', function(e){ if (e.persisted) checkReturnedLink(); });
  $('#cfd-last4').addEventListener('input', function(){ this.value = this.value.replace(/\D/g, '').slice(0, 4); });
  form.addEventListener('submit', function(e){
    e.preventDefault(); errBox.hidden = true;
    var code = $('#cfd-code').value.trim().toUpperCase(), last4 = $('#cfd-last4').value.trim();
    if (!code || !/^\d{4}$/.test(last4)) return fail('예약번호와 휴대폰 뒷 4자리를 확인해 주세요.');
    var b = $('#cfd-submit'); b.disabled = true;
    load(M.api('/confirm', { method: 'POST', body: { booking_code: code, phone_last4: last4 } }), null).catch(function(){}).finally(function(){ b.disabled = false; });
  });
  $('#cfd-again').addEventListener('click', function(){
    requestId++; pending = null; cur = null; link = '';
    view.hidden = true; form.hidden = false; $('#cfd-last4').value = '';
    try { history.replaceState(null, '', '/confirm/'); } catch (e) {} $('#cfd-code').focus();
  });
  function refresh(){
    var path = linkPath();
    if (!cur || !path) return Promise.reject(new Error('확정서를 다시 조회해 주세요.'));
    var code = cur.code;
    return loadLink(path).then(function(loaded){
      if (!loaded || !cur || cur.code !== code || view.hidden) throw new Error('다른 예약을 조회 중입니다. 현재 확정서를 확인해 주세요.');
      return { doc: cur, canvas: canvas, link: link };
    });
  }
  view.addEventListener('click', function(e){
    var b = e.target.closest('[data-cfd]'); if (!b || !cur) return;
    var a = b.dataset.cfd; b.disabled = true;
    var job = refresh().then(function(current){
      var doc = current.doc, canvas = current.canvas, link = current.link;
      return a === 'pdf' ? X.pdfBlob(canvas, (doc.doc_type==='cancellation'?'메가스팟 취소·환불 정산서 ':'메가스팟 예약확정서 ') + doc.code).then(function(bl){ X.download(bl, X.fileName(doc, 'pdf')); M.toast('PDF를 저장했습니다.'); })
      : a === 'png' ? X.pngBlob(canvas).then(function(bl){ X.download(bl, X.fileName(doc, 'png')); M.toast('이미지를 저장했습니다.'); })
      : X.share(canvas, doc, link).then(function(res){
          if (res === 'shared' || res === 'shared-link') return;
          if (res === 'cancel') return;
          return (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function(){ M.toast('확정서 주소를 복사했습니다. 카카오톡이나 메일에 붙여 넣어 보내 주세요.'); }, function(){ window.prompt('아래 주소를 복사해 주세요.', link); });
        });});
    job.catch(function(err){ M.toast(err.message || '처리하지 못했습니다.'); }).then(function(){ b.disabled = false; });
  });
})();
