/* 홈 대학(원)생 단체 안내 창 (2026-12-26)
   - 홈 화면이 보이고 0.6초 뒤에 한 번 뜹니다. 모바일은 아래에서 올라오는 판, PC(768px 이상)는 화면 가운데 모달입니다(창 내용: tools/univ/band.mjs 의 univSheet).
   - X · 바깥 어두운 곳 · Esc 로 닫으면 이번 방문(탭) 동안 다시 띄우지 않고, '7일 동안 보지 않기'는 이 브라우저에서 7일 동안 숨깁니다.
   - 대학생 혜택 화면(/univ/)에서 돌아왔거나 다른 창(사진 크게 보기 등)이 열려 있으면 띄우지 않습니다.
   - 네이티브 <dialog> 의 showModal 을 써서 키보드 이동이 창 안에 머물고, 닫으면 원래 자리로 돌아갑니다. */
(function(){
  var d=document.getElementById('univ-sheet');
  if(!d || typeof d.showModal!=='function') return;
  var HIDE='ms_univ_hide', SES='ms_univ_closed', WEEK=7*864e5;
  var reduce=!!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function hidden(){ try{ return !!sessionStorage.getItem(SES) || (+localStorage.getItem(HIDE)||0)>Date.now(); }catch(e){ return false; } }
  function fromUniv(){ try{ var r=document.referrer?new URL(document.referrer):null; return !!r && r.host===location.host && /^\/univ\//.test(r.pathname); }catch(e){ return false; } }
  function remember(week){ try{ sessionStorage.setItem(SES,'1'); if(week) localStorage.setItem(HIDE,String(Date.now()+WEEK)); }catch(e){} }
  if(hidden() || fromUniv()) return;

  var closing=false;
  function open(){
    if(hidden() || document.querySelector('dialog[open]') || document.querySelector('.lightbox.open')) return;
    // showModal 은 창 안으로 초점을 옮기면서, 화면 밖에 내려가 있는 판이 보이도록 창 안쪽을 스크롤합니다.
    // 그러면 판이 위에서 내려오는 것처럼 보이므로, 투명한 채로 제자리에 두고 연 다음 아래로 내려 놓고 올립니다.
    var panel=d.querySelector('.univ-sheet-panel'), st=panel.style;
    st.transition='none'; st.opacity='0'; st.transform='none';
    d.showModal();
    d.scrollTop=0;
    st.opacity=''; st.transform='';
    panel.getBoundingClientRect(); // 시작 위치를 먼저 확정합니다
    st.transition='';
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ d.classList.add('is-in'); }); });
  }
  function close(week){
    remember(week);
    if(closing || !d.open) return; closing=true;
    d.classList.remove('is-in'); d.classList.add('is-out');
    var wide=!!(window.matchMedia && matchMedia('(min-width: 768px)').matches); // PC 는 가운데 모달(0.25초), 모바일은 바텀시트(0.7초)
    setTimeout(function(){ if(d.open) d.close(); }, reduce?0:(wide?250:700));
  }
  // Esc: 내려가는 움직임을 보여 준 뒤 닫습니다. 브라우저가 바로 닫아 버리는 경우는 아래 close 이벤트에서 정리합니다.
  d.addEventListener('cancel', function(e){ e.preventDefault(); close(false); });
  d.addEventListener('close', function(){ remember(false); closing=false; d.classList.remove('is-in','is-out'); });
  // Tab 으로 움직일 때 창 안 첫 칸·끝 칸에서 반대쪽으로 돌아가게 합니다(포커스 가두기)
  d.addEventListener('keydown', function(e){
    if(e.key!=='Tab') return;
    var f=[].slice.call(d.querySelectorAll('a[href],button:not([disabled])')); if(!f.length) return;
    var first=f[0], last=f[f.length-1], a=document.activeElement;
    if(e.shiftKey && (a===first || f.indexOf(a)<0)){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && (a===last || f.indexOf(a)<0)){ e.preventDefault(); first.focus(); }
  });
  d.addEventListener('click', function(e){
    var t=e.target;
    if(t.closest('[data-univ-hide]')) close(true);
    else if(t.closest('[data-univ-close]')) close(false);
    else if(t.closest('[data-kakao]')) close(false);
    else if(t.closest('.univ-sheet-btn')) remember(false);
  });
  // 첫 화면을 먼저 보여 준 뒤 0.6초 뒤에 띄웁니다(2026-12-28 운영자 요청 — 이전에는 들어오자마자 떴습니다)
  setTimeout(open, 600);
})();
