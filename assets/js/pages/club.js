/* 단체·모임 제휴 안내 (/club/) — 안내 주소 복사 버튼 (2026-12-08) */
(function(){
  document.addEventListener('click', function(e){
    var b = e.target.closest('[data-copy-url]'); if(!b) return;
    var M = window.MEGASPOT || {}, url = b.getAttribute('data-copy-url');
    var done = function(ok){
      var msg = ok ? '안내 주소를 복사했습니다. 메일·메시지에 붙여 넣어 보내세요.' : '주소를 복사하지 못했습니다. ' + url + ' 를 직접 복사해 주세요.';
      if(M.toast) M.toast(msg); else b.textContent = ok ? '복사했습니다' : '복사 실패';
    };
    if(M.copy) M.copy(url).then(done); else if(navigator.clipboard) navigator.clipboard.writeText(url).then(function(){ done(true); }, function(){ done(false); }); else done(false);
  });
})();
