/* 메가스팟 관리자 — 연속 대관 견적 (2026-12-15)
   박람회·전시처럼 여러 날 이어서 쓰는 대관을 계산합니다. 계산은 multiday-quote.js, 요금은 pricing-engine-v3.2.js 를 씁니다.
   관리자 화면에서만 보입니다. 저장하면 /api/admin/multiday-quotes 가 문의·견적·달력 가예약을 함께 반영합니다(_multiday_quotes.js). 견적서는 하루 대관과 같은 양식(#quote-print)으로 인쇄합니다. */
(function(){
  'use strict';
  var X=window.MEGASPOT_ADMIN, M=window.MEGASPOT, P=window.MEGASPOT_PRICE, MD=window.MEGASPOT_MULTIDAY;
  if(!X||!M||!P||!MD) return;
  var $=function(s){ return document.querySelector(s); }, esc=M.esc;
  var view=$('#view-multiday'); if(!view) return;
  var form=$('#md-form'), rowsBox=$('#md-days'), result=$('#md-result');
  var edits={}, R=null, ready=false;

  function E(){ return P.forSpace($('#md-space').value); }
  function hourOpts(from,to,sel){ var h,out=''; for(h=from;h<=to;h++) out+='<option value="'+h+'"'+(h===sel?' selected':'')+'>'+esc(P.hourLabel(h))+'</option>'; return out; }
  function num(id){ var v=$(id).value; return v===''?null:Number(v); }

  function init(){
    if(ready) return; ready=true;
    $('#md-space').innerHTML=P.spaces().map(function(s){ return '<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>'; }).join('');
    $('#md-space').value='megaspot-gundae-2';
    $('#md-start').innerHTML=hourOpts(0,23,MD.defaults.defaultStart);
    $('#md-end').innerHTML=hourOpts(1,47,MD.defaults.defaultEnd);
    $('#md-night').value=MD.defaults.nightRate; $('#md-night-high').value=MD.defaults.nightRateHigh; $('#md-deposit').value=MD.defaults.deposit;
    $('#md-tiers').textContent=MD.defaults.peopleTiers.map(function(t){ return MD.peopleTier(t.max).label+' '+P.man(t.amount); }).join(' · ');
    var t=P.todayIso(); $('#md-from').value=P.addDays(t,7); $('#md-to').value=P.addDays(t,10);
    form.addEventListener('input',onChange); form.addEventListener('change',onChange);
    $('#md-apply-all').addEventListener('click',function(){ edits={}; buildRows(); calc(); });
    $('#md-copy').addEventListener('click',copy);
    $('#md-print').addEventListener('click',print);
    $('#md-save').addEventListener('click',function(){ save(false); });
    $('#md-load').addEventListener('click',function(){ var ref=$('#md-ref').value.trim().toUpperCase(); if(ref) openInquiry(ref,true); });
    $('#md-open').addEventListener('click',function(){ var ref=$('#md-ref').value.trim().toUpperCase(); if(ref&&X.openInquiry) X.openInquiry(ref); });
    buildRows(); calc();
  }
  function onChange(e){
    var t=e.target;
    if(t.matches('[data-md-day]')){ var d=t.dataset.mdDay; edits[d]={ start:+rowsBox.querySelector('[data-md-day="'+d+'"][data-k="start"]').value, end:+rowsBox.querySelector('[data-md-day="'+d+'"][data-k="end"]').value }; if(e.type==='change'){ var k=t.dataset.k; buildRows(); var again=rowsBox.querySelector('[data-md-day="'+d+'"][data-k="'+k+'"]'); if(again) again.focus(); } }
    else if(t.matches('#md-from,#md-to,#md-start,#md-end')) buildRows();
    calc();
  }
  function dates(){ return MD.dateRange(E(),$('#md-from').value,$('#md-to').value,MD.defaults.maxDays); }
  function buildRows(){
    var s=+$('#md-start').value, e=+$('#md-end').value, list=dates();
    rowsBox.innerHTML=list.length?'<div class="md-day md-day-head" aria-hidden="true"><span>날짜</span><span>시작</span><span>종료</span><span>요금 구분</span></div>'+list.map(function(date){
      var v=edits[date]||{start:s,end:e}, info=E().dayInfo(date);
      return '<div class="md-day"><b>'+esc(E().kdate(date))+'</b>'
        +'<select class="select" aria-label="'+esc(E().kdate(date))+' 시작" data-md-day="'+date+'" data-k="start">'+hourOpts(0,23,v.start)+'</select>'
        +'<select class="select" aria-label="'+esc(E().kdate(date))+' 종료" data-md-day="'+date+'" data-k="end">'+hourOpts(1,47,v.end)+'</select>'
        +'<span class="small muted">'+esc(info?info.colLabel:'')+(info&&info.holiday?' · '+esc(info.holiday):'')+(edits[date]?' · 직접 수정':'')+'</span></div>';
    }).join(''):'<p class="small muted">시작일과 종료일을 고르면 날마다 운영 시간을 정할 수 있습니다.</p>';
  }
  function input(){
    return {
      days:dates().map(function(date){ var v=edits[date]||{start:+$('#md-start').value,end:+$('#md-end').value}; return {date:date,start:v.start,end:v.end}; }),
      people:num('#md-people'),
      nightRate:num('#md-night'), nightRateHigh:num('#md-night-high'), deposit:num('#md-deposit'),
      cleaning:$('#md-cleaning').checked,
      extras:[{label:$('#md-extra-label').value,amount:num('#md-extra-amount')}],
      discount:{amount:num('#md-discount'),reason:$('#md-discount-why').value}
    };
  }
  function row(label,detail,amount,cls){ return '<tr'+(cls?' class="'+cls+'"':'')+'><th scope="row">'+esc(label)+(detail?'<small>'+esc(detail)+'</small>':'')+'</th><td>'+amount+'</td></tr>'; }
  function calc(){
    var e=E(); R=MD.quote(e,input());
    $('#md-copy').disabled=$('#md-print').disabled=$('#md-save').disabled=!R.ok;
    if(!R.ok){ result.innerHTML='<h2>견적</h2><p class="small" role="alert">'+esc(R.error)+'</p>'; return; }
    var won=e.won, h='';
    R.days.forEach(function(d){ h+=row(d.label+' 운영',d.colLabel+' · '+e.hourLabel(d.start)+'–'+e.hourLabel(d.end)+' ('+d.hours+'시간)'+(d.pkg?' · '+d.pkg.label:''),won(d.fee)); });
    h+=row('기본료',R.baseFeeIncluded?'패키지 금액에 들어 있음':'예약 1건으로 보고 한 번만',R.baseFee?won(R.baseFee):'포함');
    R.nights.forEach(function(n){ h+=row('야간 보관 '+n.label,n.from+'–'+n.to+(n.high?' · 금·토 밤':' · 평일 밤'),won(n.amount)); });
    if(!R.nights.length) h+=row('야간 보관','밤새 이어서 운영해 보관료 없음','0원');
    h+=row('단독 점유·인원','최대 동시 '+e.fmt(R.people)+'명 · '+MD.peopleText(e,R),won(R.peopleFee));
    if(R.cleaning) h+=row('뒷정리·청소 지원','',won(R.cleaning));
    R.extras.forEach(function(x){ h+=row(x.label,'',won(x.amount)); });
    if(R.discount) h+=row('할인',R.discountReason,'−'+won(R.discount));
    h+=row('합계',R.vatNote,'<b>'+won(R.total)+'</b>','md-total');
    result.innerHTML='<h2>'+esc(R.spaceName)+' · '+esc(e.kdate(R.from))+' – '+esc(e.kdate(R.to))+' ('+R.dayCount+'일)</h2>'
      +'<table class="md-table"><tbody>'+h+'</tbody></table>'
      +'<p class="small">보증금 '+esc(won(R.deposit))+' 별도 (이용 뒤 반환)</p>'
      +R.warnings.map(function(w){ return '<p class="small md-warn">'+esc(w)+'</p>'; }).join('')
      +'<p class="tiny muted">'+esc(R.version)+' · 운영 시간은 날마다 요일·공휴일·성수기 요금표로 계산하고, 시간이 패키지와 같으면 패키지 금액을 씁니다.</p>';
  }
  function copy(){
    if(!R||!R.ok) return; var t=MD.text(E(),R,$('#md-customer').value.trim());
    (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){ M.toast('견적 안내문을 복사했습니다.'); }).catch(function(){ window.prompt('아래 내용을 복사해 주세요.',t); });
  }
  // 취소 시 환불 기준: 하루 대관 견적서와 같은 요금표 기준, 첫 이용일 기준
  function refundRows(e,date){
    var r=e.data().refund||[], t=e.todayIso(); if(r.length<6) return [];
    var rows=[{k:r[0].k,rate:r[0].rate}], spans=[[r[1],null,15],[r[2],14,8],[r[3],7,6],[r[4],5,4],[r[5],3,0]];
    spans.forEach(function(s){ var last=e.addDays(date,-s[2]), first=s[1]==null?null:e.addDays(date,-s[1]); if(last<t) return;
      if(first==null) rows.push({k:e.kdate(last)+'까지',rate:s[0].rate}); else { var f=first<t?t:first; rows.push({k:f===last?e.kdate(f):e.kdate(f)+' ~ '+e.kdate(last),rate:s[0].rate}); } });
    return rows;
  }
  // 하루 대관 견적서와 같은 양식(#quote-print · .qp)으로 그립니다.
  function renderSheet(){
    var e=E(), D=e.data(), C=M.CONFIG||{}, now=new Date(), stamp=now.getFullYear()+'.'+(now.getMonth()+1)+'.'+now.getDate();
    var customer=$('#md-customer').value.trim(), contact=[$('#md-phone').value.trim(),$('#md-email').value.trim()].filter(Boolean).join(' · '), valid=e.addDays(e.todayIso(),+$('#md-valid').value||7);
    var same=R.days.every(function(d){ return d.start===R.days[0].start&&d.end===R.days[0].end; });
    var hours=same?'매일 '+e.hourLabel(R.days[0].start)+' – '+e.hourLabel(R.days[0].end)+' ('+R.days[0].hours+'시간)':'날짜별 운영 시간은 아래 표 참고';
    var holidays=R.days.filter(function(d){ return d.holiday; }).map(function(d){ return d.label+' '+d.holiday; });
    var line=function(a,b,c){ return '<tr><td>'+esc(a)+'</td><td>'+b+'</td><td>'+c+'</td></tr>'; }, won=e.won, rows='';
    // 인원 구간 금액은 따로 적지 않고 날짜별 대관료에 더해 보여 줍니다 (2026-12-15 요청). 구간은 위 조건 표에 표시합니다.
    R.days.forEach(function(d){ rows+=line(d.label+' 대관',esc(e.hourLabel(d.start)+' – '+e.hourLabel(d.end)+' ('+d.hours+'시간)')+' <span class="qp-tag">'+esc(d.colLabel)+' 요금</span>'+(d.pkg?'<br>'+esc(d.pkg.label)+' 기준':''),esc(won(d.fee+R.peopleTier.amount))); });
    rows+=line('기본료',R.baseFeeIncluded?'패키지 금액에 포함':'예약 1건 기준 1회',R.baseFee?esc(won(R.baseFee)):'포함');
    R.nights.forEach(function(n){ rows+=line('야간 보관 · '+n.label,esc(n.from+' – '+n.to)+' · 물품을 둔 채 문을 닫는 시간'+(n.high?' (금·토 밤)':''),esc(won(n.amount))); });
    if(R.cleaning) rows+=line('뒷정리·청소 지원','마지막 날 행사 뒤 정리와 청소',esc(won(R.cleaning)));
    R.extras.forEach(function(x){ rows+=line(x.label,'',x.amount<0?'−'+esc(won(-x.amount)):esc(won(x.amount))); });
    if(R.discount) rows+=line('할인',esc(R.discountReason||''),'−'+esc(won(R.discount)));
    var refund=refundRows(e,R.from).map(function(x){ return '<span>'+esc(x.k)+' <b>'+Math.round(x.rate*100)+'%</b></span>'; }).join('');
    var notes=['운영 시간은 날마다 요일·공휴일·성수기 요금표로 계산했으며, 운영 시간이 패키지와 같은 날은 패키지 금액을 적용했습니다.','운영하지 않는 밤에는 행사 물품을 둔 채 문을 닫습니다. 야간 보관료는 1박 정액이며 이 시간에는 출입하지 않습니다.','대관료는 '+R.peopleTier.label+' 구간 기준입니다. 인원은 가장 붐비는 시간에 공간 안에 있는 최대 동시 인원이며, 하루 누적 방문객 수와 다릅니다.'].concat(R.warnings);
    var note=$('#md-note').value.trim(); if(note) notes.push(note);
    var space=X.spaceName?X.spaceName(e.space):R.spaceName;
    $('#quote-print').innerHTML='<div class="qp qp-multiday">'
      +'<header class="qp-head"><div><div class="qp-logo">MEGA<b>SPOT</b></div><div class="qp-sub">'+esc(space)+' · '+esc(D.address||'')+'</div></div><div class="qp-meta"><b>연속 대관 견적서</b><span>작성일 '+esc(stamp)+'</span><span>유효기간 '+esc(e.kdateY(valid))+'까지</span></div></header>'
      +'<h1 class="qp-title">'+esc(customer?customer+' 귀하':space+' 연속 대관 견적')+'</h1>'
      +'<table class="qp-cond"><tbody>'
      +'<tr><th>이용 기간</th><td colspan="3">'+esc(e.kdateY(R.from)+' – '+e.kdate(R.to))+' <span class="qp-tag">'+R.dayCount+'일 연속</span>'+(holidays.length?' · '+esc(holidays.join(', ')):'')+'</td></tr>'
      +'<tr><th>운영 시간</th><td>'+esc(hours)+'</td><th>인원</th><td>'+esc(R.peopleTier.label)+' 구간 <span class="qp-small">(최대 동시 '+esc(e.fmt(R.people))+'명)</span></td></tr>'
      +(contact?'<tr><th>연락처</th><td colspan="3">'+esc(contact)+'</td></tr>':'')
      +'</tbody></table>'
      +'<table class="qp-lines"><thead><tr><th>항목</th><th>내용</th><th>금액</th></tr></thead><tbody>'+rows+'</tbody>'
      +'<tfoot><tr><th colspan="2">합계 <small>'+esc(String(R.vatNote||'').replace('표시 금액은 ','').replace(' 기준입니다.',''))+'</small></th><th>'+esc(won(R.total))+'</th></tr><tr><td colspan="2">'+esc((D.deposit&&D.deposit.label)||'이용 보증금')+' (별도 · 이용 뒤 확인 후 반환)</td><td>'+esc(won(R.deposit))+'</td></tr></tfoot></table>'
      +'<ul class="qp-notes">'+notes.map(function(n){ return '<li>'+esc(n).replace(/\n/g,'<br>')+'</li>'; }).join('')+'</ul>'
      +'<div class="qp-grid"><div><h3>기본 제공 (무료)</h3><p>'+(D.included||[]).map(function(i){ return esc(i.label); }).join(' · ')+'</p><h3>취소 시 환불 기준 (첫 이용일 '+esc(e.kdate(R.from))+' 기준)</h3><p class="qp-refund">'+(refund||'—')+'</p><p class="qp-small">'+esc(D.refundNote||'')+' '+esc(D.corporate||'')+'</p></div>'
      +'<div class="qp-contact"><h3>문의</h3><p>전화 '+esc(C.phone||'')+'<br>이메일 '+esc(C.email||'')+'<br>카카오톡 '+esc(String(C.kakaoChannel||'').replace(/^https?:\/\//,''))+'<br>홈페이지 megaspot.kr</p><img src="/assets/img/brand/kakao-qr.svg" alt="카카오톡 문의 채널 QR코드" width="88" height="88"></div></div>'
      +'<footer class="qp-foot">이 견적은 유효기간까지 같은 조건으로 적용합니다. 예약금 결제가 끝나면 예약이 확정되며, 날짜·시간·인원이 바뀌면 금액을 다시 안내드립니다. '+esc(R.version)+(X.photographyNotice?X.photographyNotice():'')+'</footer></div>'
      +(window.MEGASPOT_QUOTE_POLICY?window.MEGASPOT_QUOTE_POLICY.html(space):'');
    return (D.fileTag||'메가스팟')+'_연속대관견적서_'+R.from+(customer?'_'+customer.split('·')[0].trim():'');
  }
  function print(){
    if(!R||!R.ok) return;
    var name=renderSheet(), old=document.title; document.title=name;
    setTimeout(function(){ window.print(); setTimeout(function(){ document.title=old; },500); },60);
  }
  /* ---------- 저장·불러오기 ---------- */
  var FIELDS=['md-space','md-from','md-to','md-start','md-end','md-people','md-night','md-night-high','md-deposit','md-extra-label','md-extra-amount','md-discount','md-discount-why','md-customer','md-phone','md-email','md-valid','md-note'];
  function snapshot(){ var o={edits:JSON.parse(JSON.stringify(edits)),cleaning:$('#md-cleaning').checked}; FIELDS.forEach(function(id){ o[id]=$('#'+id).value; }); return o; }
  function restore(o){
    init(); o=o||{};
    if(o['md-space']) $('#md-space').value=o['md-space'];
    FIELDS.forEach(function(id){ if(id!=='md-space'&&o[id]!=null) $('#'+id).value=o[id]; });
    $('#md-cleaning').checked=!!o.cleaning; edits=o.edits||{}; buildRows(); calc();
  }
  function msg(text,bad){ var n=$('#md-msg'); n.hidden=!text; n.textContent=text||''; n.classList.toggle('error',!!bad); }
  function setRef(ref){ $('#md-ref').value=ref||''; $('#md-open').hidden=!ref; }
  function save(force){
    if(!R||!R.ok) return;
    var b=$('#md-save'), ref=$('#md-ref').value.trim().toUpperCase();
    var body={ inquiry_ref:ref, space_id:$('#md-space').value, force:force===true,
      customer:{ name:$('#md-customer').value.trim(), phone:$('#md-phone').value.trim(), email:$('#md-email').value.trim() },
      result:R, input:snapshot(), text:MD.text(E(),R,$('#md-customer').value.trim()), purpose:'popup' };
    b.disabled=true; msg('저장하는 중입니다…');
    X.A('/multiday-quotes',{method:'POST',body:body}).then(function(r){
      b.disabled=false; setRef(r.ref);
      msg('견적 '+r.quote_no+'을(를) '+(r.created?'새 문의 ':'문의 ')+r.ref+'에 저장했습니다. 달력 가예약 '+r.holds.length+'일'+(r.skipped&&r.skipped.length?' (이미 막힌 '+r.skipped.join(', ')+' 제외)':'')+'.');
      M.toast('연속 대관 견적을 저장했습니다.');
    }).catch(function(e){
      b.disabled=false;
      if(X.guard&&X.guard(e)) return;
      if(e.code==='DATE_BLOCKED'&&confirm(e.message+'\n\n이 날짜들은 그대로 두고, 나머지 날짜만 가예약해 저장할까요?')) return save(true);
      msg(e.message||'저장하지 못했습니다.',true);
    });
  }
  // 문의를 불러옵니다. 연속 대관으로 저장한 문의면 마지막 견적 조건을 그대로 펼칩니다.
  function openInquiry(ref,stay){
    init();
    return X.A('/inquiries/'+encodeURIComponent(ref)).then(function(r){
      var it=r.item||{}, d=it.data||{}, last=(r.quotes||[]).filter(function(q){ return q.data&&q.data.multiday; })[0];
      if(last&&last.data.input) restore(last.data.input);
      else {
        restore({'md-space':it.space_id||d.space_id,'md-customer':d.name||it.name||'','md-phone':d.phone||it.phone||'','md-email':d.email||it.email||'','md-people':String(d.headcount||it.headcount||100),
          'md-from':(d.multiday&&d.multiday.from)||d.date||it.event_date||$('#md-from').value,'md-to':(d.multiday&&d.multiday.to)||$('#md-to').value});
      }
      setRef(it.ref||ref); msg(last?'문의 '+(it.ref||ref)+'의 마지막 연속 대관 견적('+last.quote_no+')을 불러왔습니다. 고친 뒤 다시 저장하면 새 견적으로 남습니다.':'문의 '+(it.ref||ref)+'의 고객 정보를 불러왔습니다.');
      if(!stay) X.go('multiday');
    }).catch(function(e){ if(!(X.guard&&X.guard(e))) msg(e.message||'문의를 불러오지 못했습니다.',true); });
  }
  function openQuote(q){
    init(); if(q&&q.data&&q.data.input) restore(q.data.input);
    setRef(q&&q.inquiry_ref||''); msg('저장한 연속 대관 견적 '+(q&&q.quote_no||'')+'을(를) 불러왔습니다.'); X.go('multiday');
  }
  window.MEGASPOT_MULTIDAY_UI={ openInquiry:openInquiry, openQuote:openQuote };

  X.register('multiday',init);
})();
