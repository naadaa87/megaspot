/* 메가스팟 건대 2호 상세의 공간 사진, 배치, 이용 안내를 data/spaces.js에서 불러옵니다. */
(function(){
  var M=window.MEGASPOT, $=M.$, $$=M.$$, esc=M.esc;
  var S=window.MEGASPOT_GET_SPACE('megaspot-gundae-2'); if(!S) return;
  var photoById={}; S.photos.forEach(function(p){ photoById[p.id]=p; });
  function photoTag(p){ return p&&p.tag||'공간 이미지'; }
  function photoCaption(p){ return p&&(p.isBasicFurniture||p.isIllustration) ? p.cap : ((p&&p.cap)||'')+' '+S.photoNote; }


  /* ---------- 갤러리: 세팅 예시 · 현장 사진 · 3D 조감도 (사진마다 무엇인지 표시) ---------- */
  (function(){
    var g=$('#gallery'); if(!g) return;
    var list=S.photos, summary=$('#media-tabs');
    if(summary) summary.textContent='세팅 예시·현장 사진·3D 조감도 '+list.length+'장';
    var items=list.map(function(p){ return { src:M.imgSrc(p.id,'m'), title:p.title, cap:photoCaption(p), tag:photoTag(p) }; });
    // 넓은 화면은 9칸(큰 사진 1 + 작은 사진 8), 좁은 화면은 7칸까지 보여 주고 마지막 칸에 '더 보기'를 겹칩니다
    var show=list.slice(0,9); g.classList.add('g9');
    g.innerHTML=show.map(function(p,i){
      var more = (i===6 && list.length>7 ? '<span class="more more-m">+'+(list.length-7)+'장 더 보기</span>' : '') + (i===8 && list.length>9 ? '<span class="more more-d">+'+(list.length-9)+'장 더 보기</span>' : '');
      return '<button type="button" class="'+(i===0?'big':'')+'" data-i="'+i+'" aria-label="'+esc(p.title)+' 크게 보기"><img src="'+M.imgSrc(p.id, i===0?'m':'t')+'" alt="메가스팟 건대 2호 — '+esc(p.title)+' ('+esc(photoTag(p))+')" '+(i===0?'':'loading="lazy"')+'>'+'<span class="ph-note">'+esc(photoTag(p))+'</span>'+more+'</button>';
    }).join('');
    g.addEventListener('click', function(e){ var b=e.target.closest('button'); if(b) M.openLightbox(items, +b.dataset.i); });
    var all=$('#open-all-photos'); if(all) all.addEventListener('click', function(){ M.openLightbox(items,0); });
  })();

  /* ---------- 공간 구성 ---------- */
  (function(){
    var box=$('#intro-zones'); if(!box) return;
    var img=$('#intro-zone-photo'), cap=$('#intro-zone-cap');
    box.innerHTML=S.zones.map(function(z){ return '<button type="button" data-zone="'+z.id+'"><span class="zn">'+z.n+'</span>'+esc(z.label)+'</button>'; }).join('');
    box.addEventListener('click', function(e){ var b=e.target.closest('button'); if(!b) return; $$('button',box).forEach(function(x){x.classList.toggle('on',x===b);}); var z=S.zones.find(function(x){return x.id===b.dataset.zone;}); var p=photoById[z.photo]; img.src=M.imgSrc(z.photo,'m'); img.alt='메가스팟 건대 2호 '+(p?p.title:z.label)+' ('+photoTag(p)+')'; cap.textContent=z.label+' · '+z.desc; });
    box.querySelector('button').classList.add('on');
    var note=$('#photo-note'); if(note) note.textContent=S.photoNote||'';
  })();

  /* ---------- 배치 상담 (공간 전경·기본 가구 배치 + 설명) ---------- */
  (function(){
    var host=$('#layouts'); if(!host) return;
    var lb=S.layouts.map(function(l){ var p=photoById[l.photo]||{}; return { src:M.imgSrc(l.photo,'m'), title:l.label+' · '+(l.photoLabel||p.title||''), cap:photoCaption(p), tag:l.photoLabel||photoTag(p) }; });
    host.innerHTML=S.layouts.map(function(l,i){
      var p=photoById[l.photo]||{};
      return '<div class="card pad-s layout-card"><button type="button" class="layout-ph" data-li="'+i+'" aria-label="'+esc(l.label)+' 배치 상담 이미지 크게 보기"><img src="'+M.imgSrc(l.photo,'m')+'" alt="'+esc(l.label)+' — '+esc(l.photoLabel||photoTag(p))+'" loading="lazy"><span class="ph-note">'+esc(l.photoLabel||photoTag(p))+'</span></button>'
        + '<h3 class="h-s mt-2">'+esc(l.label)+'</h3>'
        + '<p class="small muted mt-1">'+esc(l.desc)+'</p>'
        + '<p class="tiny mt-2"><b>적합</b> '+esc(l.fit)+'<br><b>확인</b> '+esc(l.check)+'</p></div>';
    }).join('');
    host.insertAdjacentHTML('afterend', '<p class="tiny muted mt-2 layout-foot">현장 사진과 예시 이미지를 함께 보여 드립니다. 테이블보·의자 커버 같은 장식은 별도 대여 품목이고, 실제 착석 인원은 무대·장비·통로 등 행사 조건을 확인한 뒤 확정합니다.</p>');
    host.addEventListener('click', function(e){ var b=e.target.closest('.layout-ph'); if(b) M.openLightbox(lb, +b.dataset.li); });
  })();

  /* ---------- 이용 안내 / 접근 ---------- */
  (function(){
    var rn=$('#response-note'); if(rn) rn.textContent=S.booking.response;
    var rules=$('#rules'); if(rules) rules.innerHTML=S.rules.map(function(r){ return '<div><dt>'+esc(r.k)+'</dt><dd>'+esc(r.d)+'</dd></div>'; }).join('');
    var ac=$('#access-list'); if(ac) ac.innerHTML=[['주소',S.address+(S.jibunAddress?' ('+S.jibunAddress.replace(/^서울 광진구 /,'')+')':'')],['대중교통',S.access.transit],['주차',S.access.parking],['엘리베이터',S.access.elevator],['현장 안내',S.access.note]].map(function(r){ return '<div><dt>'+r[0]+'</dt><dd>'+esc(r[1])+'</dd></div>'; }).join('');
    var cp=$('#copy-address'); if(cp) cp.addEventListener('click', function(){ (navigator.clipboard?navigator.clipboard.writeText(S.address):Promise.reject()).then(function(){ M.toast('주소를 복사했습니다.'); }).catch(function(){ M.toast(S.address); }); });
  })();
})();
