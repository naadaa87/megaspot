/* 메가스팟 관리자 — 연속 대관 견적 (2026-12-15)
   박람회·전시처럼 여러 날 이어서 쓰는 대관을 계산합니다. 계산은 multiday-quote.js, 요금은 pricing-engine-v3.2.js 를 씁니다.
   관리자 화면에서만 보이며, 저장하지 않고 안내문 복사·인쇄만 합니다. */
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
    $('#md-copy').disabled=$('#md-print').disabled=!R.ok;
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
  function print(){
    if(!R||!R.ok) return;
    var e=E(), customer=$('#md-customer').value.trim(), w=window.open('','_blank');
    if(!w){ M.toast('팝업이 막혀 있습니다. 팝업을 허용한 뒤 다시 눌러 주세요.'); return; }
    var title=(e.data().fileTag||'메가스팟')+'_연속대관견적_'+R.from+(customer?'_'+customer.split('·')[0].trim():'');
    w.document.write('<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>'
      +'body{font-family:"Pretendard","Apple SD Gothic Neo",sans-serif;color:#111;margin:40px;font-size:13px}h1{font-size:22px;margin:0 0 4px}.meta{color:#555;margin:0 0 20px}'
      +'table{width:100%;border-collapse:collapse}th,td{padding:8px 6px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}td{text-align:right;white-space:nowrap}th small{display:block;color:#666;font-weight:400;margin-top:2px}'
      +'.md-total th,.md-total td{border-top:2px solid #111;font-size:15px}.note{color:#555;font-size:12px;margin-top:14px;line-height:1.6}@page{margin:16mm}</style></head><body>'
      +'<h1>'+esc(R.spaceName)+' 연속 대관 견적서</h1><p class="meta">'+(customer?esc(customer)+' · ':'')+esc(e.kdateY(R.from))+' – '+esc(e.kdate(R.to))+' ('+R.dayCount+'일) · 최대 동시 인원 '+esc(e.fmt(R.people))+'명'+' · 작성일 '+esc(e.kdateY(e.todayIso()))+'</p>'
      +result.querySelector('.md-table').outerHTML
      +'<p class="note">보증금 '+esc(e.won(R.deposit))+' 별도 (이용 뒤 반환)<br>운영하지 않는 밤에는 물품을 둔 채 문을 닫으며, 야간 보관료는 1박 정액입니다.<br>'+esc(R.version)+'</p>'
      +'</body></html>');
    w.document.close(); w.focus(); setTimeout(function(){ w.print(); },200);
  }
  X.register('multiday',init);
})();
