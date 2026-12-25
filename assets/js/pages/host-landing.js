/* 입점 안내(/host/) — 수수료 비교 계산, 공간 유형, 본사 부가서비스 목록 (입점은 무료 · 요금표 없음) */
(function(){
  'use strict';
  var M=window.MEGASPOT, S=window.MSP; if(!M||!S) return;
  var $=M.$, esc=M.esc, P=S.P, won=S.won;
  $('#hl-types').innerHTML=P.typeGroups.map(function(g){ return '<div><b>'+esc(g.label)+'</b>'+g.types.map(function(t){ return '<span>'+esc(t[1])+'</span>'; }).join('')+'</div>'; }).join('');
  $('#hl-addons').innerHTML=P.addons.map(function(a){ return '<li>'+esc(a.label)+'</li>'; }).join('');
  // 수수료 10% 방식과 비교 — 메가스팟은 입점·등록·이용료·수수료가 모두 0원입니다 (2026-12-25)
  function calc(){
    var avg=Math.max(0, +$('#hc-avg').value||0), cnt=Math.max(0, Math.min(200, +$('#hc-cnt').value||0));
    var sales=avg*cnt, fee=Math.round(sales*0.1);
    $('#hc-out').innerHTML='<div class="hl-vs"><small>수수료 10% 방식이라면</small><b>월 '+esc(won(fee))+'</b><span>한 달 예약 금액 '+esc(won(sales))+'의 10%</span></div>'
      +'<div class="hl-vs us"><small>메가스팟</small><b>월 0원</b><span>입점·등록·이용료·수수료 없음 · 예약이 늘어도 그대로</span></div>'
      +(fee>0?'<div class="hl-save">한 달에 '+esc(won(fee))+', 1년이면 '+esc(won(fee*12))+'을 아낍니다.</div>'
        :'<div class="hl-save zero">예약 금액과 건수를 넣어 보세요.</div>');
  }
  ['#hc-avg','#hc-cnt'].forEach(function(s){ $(s).addEventListener('input', calc); $(s).addEventListener('change', calc); });
  calc();
})();
