/* 메가스팟 관리자 화면 — 로그인 · 대시보드 · 문의 · 견적 계산 · 예약 · 일정 · 후기 · 회원 · 입점 */
(function(){
  'use strict';
  var M=window.MEGASPOT, $=M.$, $$=M.$$, esc=M.esc, E0=window.MEGASPOT_PRICE, E=E0, D=E&&E.data();
  /* ---------- 공간(1호·2호) ----------
     요금 계산기(E)와 요금표(D)는 공간마다 다릅니다. 각 화면은 계산 직전에 useSpace(공간 id)로 그 공간의 계산기를 고릅니다. */
  var SPACE_IDS=['megaspot-gundae','megaspot-gundae-2'], DEFAULT_SPACE='megaspot-gundae';
  function spaceInfo(id){ return (window.MEGASPOT_SPACES||[]).filter(function(s){ return s.id===id; })[0]||null; }
  function spaceName(id){ var s=spaceInfo(id); return s?s.name:(id==='request'?'맞춤 공간 요청':(id||'')); }
  function spaceShort(id){ var s=spaceInfo(id); return s?(s.shortName||s.name):(id==='request'?'맞춤':(id||'')); }
  function spaceOk(id){ return SPACE_IDS.indexOf(id)>=0?id:DEFAULT_SPACE; }
  // 일정 겹침·대기 순번을 셀 때의 공간 키 — 맞춤 요청(request)처럼 공간이 정해지지 않은 문의는 1호로 묶어 봅니다
  function spKey(id){ return id==='megaspot-gundae-2'||id==='food-only'?id:DEFAULT_SPACE; }
  function useSpace(id){ if(!E0||!E0.forSpace) return E; var e=E0.forSpace(spaceOk(id)); if(e&&e.data()){ E=e; D=e.data(); } return E; }
  function spaceOptions(sel){ return SPACE_IDS.map(function(id){ return '<option value="'+id+'"'+(id===sel?' selected':'')+'>'+esc(spaceName(id))+'</option>'; }).join(''); }
  // 목록·행에 붙이는 공간 표시 — 1호는 표시하지 않고 2호·맞춤 요청만 표시합니다
  function spaceTag(id){ if(id==='food-only')return '<span class="tag-sp tag-sp-food">식음료 단독</span>'; if(!id||id===DEFAULT_SPACE) return ''; if(id==='request') return '<span class="tag-sp tag-sp-req">맞춤 요청</span>'; return '<span class="tag-sp">'+esc(spaceShort(id))+'</span>'; }
  // site.js reports a dropped connection and a missing server alike as NO_API with the text 'no-api'.
  function A(path, opts){ return M.api('/admin'+path, opts||{}).catch(function(e){
    if(e && e.code==='NO_API' && e.message==='no-api') e.message=navigator.onLine===false?'인터넷 연결을 확인하고 다시 시도해 주세요.':'서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
    throw e;
  }); }
  function AList(path){
    var items=[];
    function next(page){ return A(path+(path.indexOf('?')<0?'?':'&')+'page='+page).then(function(r){ items=items.concat(r.items||[]); if(r.has_more) return next(page+1); r.items=items; return r; }); }
    return next(0);
  }
  var ADMIN_HOURS={from:0,to:47}; // 이용일 00시부터 익일 23시까지, 기존 심야 예약도 유지
  var STATUSES=['문의 접수','조건 확인','견적 발송','결제 대기','예약 확정','이용 완료','취소·환불','대기 취소'];
  var ST_CLS={'문의 접수':'st-new','조건 확인':'st-check','견적 발송':'st-quote','결제 대기':'st-pay','예약 확정':'st-ok','이용 완료':'st-done','취소·환불':'st-cancel','대기 취소':'st-cancel','삭제됨':'st-del'};
  var DELETED='삭제됨';
  // 휴대폰·전화번호: 숫자만 입력해도 하이픈을 자동으로 넣습니다 (010-1234-5678 · 02-123-4567 · 1544-3523)
  function fmtPhone(v){
    var x=String(v||'').replace(/[^0-9]/g,'').slice(0,11);
    if(/^02/.test(x)){ x=x.slice(0,10); return x.length<3?x:x.length<6?x.slice(0,2)+'-'+x.slice(2):x.length<10?x.slice(0,2)+'-'+x.slice(2,5)+'-'+x.slice(5):x.slice(0,2)+'-'+x.slice(2,6)+'-'+x.slice(6); }
    if(/^1[5-9]/.test(x)){ x=x.slice(0,8); return x.length<5?x:x.slice(0,4)+'-'+x.slice(4); }
    return x.length<4?x:x.length<7?x.slice(0,3)+'-'+x.slice(3):x.length<11?x.slice(0,3)+'-'+x.slice(3,6)+'-'+x.slice(6):x.slice(0,3)+'-'+x.slice(3,7)+'-'+x.slice(7);
  }
  document.addEventListener('input', function(e){
    var el=e.target; if(!el || el.tagName!=='INPUT' || !(el.type==='tel' || el.name==='phone')) return;
    if(!el.closest || !el.closest('#admin-root')) return;
    var nv=fmtPhone(el.value); if(nv!==el.value) el.value=nv;
  });
  var TYPE={'food-only':'식음료 단독',event:'행사 대관',regular:'정기·반복',partner:'제휴·협력'};
  var OPTL={manager:'현장 매니저',cleaning:'뒷정리·청소',table_setup:'테이블 세팅',disposable:'1회용 세트',banner:'현수막',xbanner:'X배너'};
  function timeText(d,sep){ if(d.food_event)return foodEventTime(d.food_event); if(d.start_h!=null && d.start_h!=='' && d.end_h!=null && d.end_h!==''){ var hl=function(h){ return (h>=24?'다음 날 ':'')+('0'+(h%24)).slice(-2)+':00'; }; return hl(+d.start_h)+sep+hl(+d.end_h)+' ('+(d.end_h-d.start_h)+'시간)'; } return d.t_start&&d.t_end?d.t_start+sep+d.t_end:(SLOT[d.slot]||''); }
  function foodRequestText(o){ var L={catering:'출장뷔페',reception:'케이터링',cocktail:'출장 칵테일'}; o=o||{}; return Object.keys(L).filter(function(k){ return o[k]&&o[k].on; }).map(function(k){ var x=o[k]; return L[k]+(x.people?' '+x.people+'명':'')+(x.time?' '+x.time:'')+(x.note?' ('+x.note+')':''); }).join(', '); }
  function optionText(key,value){
    var name=OPTL[key]||key;
    if(key==='table_setup')return name+' '+E.fmt(value.count)+'테이블';
    return name+(value&&typeof value==='object'?' '+(value.count||1)+'명 × '+(value.hours||'')+'시간':'');
  }
  function optText(o){ if(!o||typeof o!=='object') return ''; return Object.keys(o).filter(function(k){ return o[k]; }).map(function(k){return optionText(k,o[k]);}).join(', '); }
  // 문의 경로 (서버 CHANNELS 와 같은 순서). 기타는 channel_note 에 직접 입력한 내용을 함께 보여 줍니다.
  var CH_LIST=[['web','홈페이지'],['naver','네이버'],['spacecloud','스페이스클라우드'],['sns','SNS'],['kakao','카카오톡'],['phone','전화'],['email','이메일'],['visit','방문'],['other','기타 (직접 입력)']];
  var CH={online:'온라인 결제'}; CH_LIST.forEach(function(c){ CH[c[0]]=c[0]==='other'?'기타':c[1]; });
  function chLabel(ch, note){ return (CH[ch||'web']||ch||'홈페이지')+(note?' · '+note:''); }
  function chOptions(sel, first){ return (first?'<option value="">'+esc(first)+'</option>':'')+CH_LIST.map(function(c){ return '<option value="'+c[0]+'"'+(c[0]===sel?' selected':'')+'>'+esc(c[1])+'</option>'; }).join(''); }
  function chTag(ch, note){ if(!ch) return ''; return '<span class="ch-tag ch-'+esc(ch)+'">'+esc(chLabel(ch, note))+'</span>'; }
  // '함께 알아보기' (예약 신청·문의 양식에서 고객이 체크한 패밀리 공간 — site.js FAMILY_ASK와 같은 id)
  var FAM_ASK={socialfactory:'소셜팩토리 룸(4층)', playtion:'플레이션 뒤풀이'};
  function famAsk(d){ return ((d&&d.family)||[]).map(function(x){ return FAM_ASK[x]||x; }).join(', '); }
  // 예약 채널 바로가기 (주소를 바꾸려면 여기만 고치면 됩니다)
  var CHANNEL_LINKS=[
    { id:'kakao', name:'카카오톡 채널', mark:'K', links:[ { k:'관리자 화면', s:'관리자', url:'https://business.kakao.com/space/10713979/dashboard' }, { k:'고객 화면 (1:1 채팅)', s:'고객', url:'https://pf.kakao.com/_LnxbmX/chat' } ] },
    { id:'spacecloud', name:'스페이스클라우드', mark:'S', links:[ { k:'관리자 화면', s:'관리자', url:'https://partner.spacecloud.kr/manage/space' }, { k:'고객 화면 (공간 페이지)', s:'고객', url:'https://www.spacecloud.kr/space/81999' } ] },
    { id:'gmail', name:'구글 이메일', mark:'M', sub:'spaceblank0100@gmail.com', links:[ { k:'받은편지함 열기', s:'메일함', url:'https://mail.google.com/mail/u/0/' } ] },
    { id:'instagram', name:'인스타그램', mark:'I', sub:'@megaspot.kr', links:[ { k:'계정 열기', s:'계정', url:'https://www.instagram.com/megaspot.kr' } ] }
  ];
  function drawLinks(){
    var dl=$('#dash-links'); if(dl) dl.innerHTML=CHANNEL_LINKS.map(function(g){ return '<div class="ch-link ch-'+g.id+'"><span class="ch-mark" aria-hidden="true">'+esc(g.mark)+'</span><div class="ch-link-body"><b>'+esc(g.name)+'</b>'+(g.sub?'<small>'+esc(g.sub)+'</small>':'')+'<div class="ch-link-btns">'+g.links.map(function(l){ return '<a class="btn btn-light btn-xs" href="'+esc(l.url)+'" target="_blank" rel="noopener">'+esc(l.k)+' ↗</a>'; }).join('')+'</div></div></div>'; }).join('');
    var sl=$('#adm-side-links'); if(sl) sl.innerHTML='<div class="adm-side-cap">채널 바로가기</div>'+CHANNEL_LINKS.map(function(g){ return g.links.map(function(l){ return '<a href="'+esc(l.url)+'" target="_blank" rel="noopener"><span>'+esc(g.name)+'</span><small>'+esc(l.s||l.k)+' ↗</small></a>'; }).join(''); }).join('');
  }
  drawLinks();
  var SLOT={'pkg-day':'낮 패키지 10–17시','pkg-allday':'올데이 10–24시','pkg-allnight':'올나잇 18–07시',morning:'아침 07–12시',day:'낮 12–17시',evening:'저녁 17–24시',custom:'직접 입력',am:'오전',pm:'오후',ev:'저녁',ampm:'주간',pmev:'오후~저녁'};
  var SLOT_H={'pkg-day':[10,17],'pkg-allday':[10,24],'pkg-allnight':[18,31],morning:[7,12],day:[12,17],evening:[17,24],am:[9,13],pm:[13,18],ev:[18,23],ampm:[9,18],pmev:[14,23]};
  var CHECKS=[['available','일정 가능 여부 확인'],['quote_sent','견적 안내'],['deposit_paid','예약금 입금 확인'],['guarantee_paid','보증금 입금 확인'],['guide_sent','현장 안내 발송 (입장·주차·반입)'],['checkin','이용 당일 체크인'],['guarantee_returned','보증금 반환'],['review_asked','후기 요청']];
  function guideControl(code,status){
    var labels={partial:'일부 번호 미발송',changed:'변경 후 재안내 필요',queued:'대기',sending:'확인 중',accepted:'접수',unknown:'확인 필요',delivered:'성공',failed:'실패',cancelled:'취소'};
    return '<button class="btn btn-light btn-xs gm-inline" type="button" data-guide-code="'+esc(code)+'">이용 안내'+(status?'<small>'+esc(labels[status]||status)+'</small>':'')+'</button>';
  }
  function depositControl(it){
    if(it.space_id==='food-only')return '';
    var code=it.kind==='pending'?'':(it.code||it.booking_code);
    var method=it.deposit_method==='card'?'카드':it.deposit_method==='bank'?'계좌이체':'결제수단 미기록';
    return depositStatus(it)+(code&&['confirmed','completed','cancelled'].includes(it.status)
      ?' <button class="btn btn-light btn-xs" type="button" data-refund-code="'+esc(code)+'" aria-label="보증금 결제수단 · '+method+'">'+method+'</button>':'');
  }
  function depositStatus(it){
    if(it.deposit_refunded===1||it.deposit_refunded===true)return '<span class="deposit-state is-paid">보증금 환급 완료</span>';
    if(it.status==='payment_review')return '<span class="tiny muted">예약 확정 후 확인</span>';
    var paid=it.deposit_paid===1||it.deposit_paid===true, known=it.deposit_paid!=null;
    var label=paid?'보증금 입금 완료':known?'보증금 미입금':'보증금 확인 전';
    var key=it.kind==='pending'?'data-deposit-ref="'+esc(it.ref)+'"':'data-deposit-code="'+esc(it.code||it.booking_code)+'"';
    if(it.status==='cancelled'||it.status==='대기 취소') return '<span class="deposit-state muted">'+label+'</span>';
    return '<button type="button" class="deposit-state'+(paid?' is-paid':'')+'" '+key+' data-paid="'+(paid?'1':'0')+'" title="클릭해서 보증금 입금 여부 변경" aria-label="'+label+' — 클릭해서 변경">'+label+'</button>';
  }
  function changeDeposit(e){
    var b=e.target.closest('[data-deposit-code],[data-deposit-ref]'); if(!b) return false;
    e.stopPropagation(); if(b.disabled) return true;
    var paid=b.dataset.paid!=='1', path=b.dataset.depositCode?'/bookings/'+encodeURIComponent(b.dataset.depositCode):'/inquiries/'+encodeURIComponent(b.dataset.depositRef);
    if(!paid&&!window.confirm('입금 완료 기록을 취소하고 보증금 미입금으로 바꿀까요?')) return true;
    b.disabled=true;
    A(path+'/deposit-paid',{method:'PUT',body:{paid:paid}}).then(function(){
      M.toast(paid?'보증금 입금 완료로 저장했습니다.':'보증금 미입금으로 저장했습니다.');
      if(cur && b.dataset.depositRef===cur.item.ref){ cur.checks=cur.checks||{}; cur.checks.guarantee_paid=paid; }
      if(!$('#view-resv').hidden) loadResv(); if(!$('#view-bookings').hidden) loadBookings();
    }).catch(function(x){ b.disabled=false; if(!guard(x)) M.toast(x.message); });
    return true;
  }
  var ADMIN_PURPOSES=(window.MEGASPOT_PURPOSES||[]).concat([{ id:'year-end', label:'송년회' }]);
  var PUR={}; ADMIN_PURPOSES.forEach(function(p){ PUR[p.id]=p.label; });
  var spaces=window.MEGASPOT_SPACES||[];
  var won=function(n){ return (E?E.won(n):(Number(n||0).toLocaleString('ko-KR')+'원')); };
  var man=function(n){ return E?E.man(n):won(n); };
  function todayIso(){ var d=new Date(Date.now()+9*3600e3); return d.toISOString().slice(0,10); }
  function ago(ts){ if(!ts) return ''; var t=Date.parse(String(ts).replace(' ','T')+'Z'); if(!t) return ''; var h=Math.floor((Date.now()-t)/36e5); if(h<1) return '방금'; if(h<24) return h+'시간 전'; var d=Math.floor(h/24); return d+'일 전'; }
  function hoursSince(ts){ var t=Date.parse(String(ts||'').replace(' ','T')+'Z'); return t?(Date.now()-t)/36e5:0; }
  function stBadge(s){ return '<span class="st '+(ST_CLS[s]||'')+'">'+esc(s===DELETED?'삭제된 문의':s)+'</span>'; }
  function kd(iso){ return iso?M.fmtKDate(iso):'날짜 미정'; }
  // 연속 대관 기간 표기: 2.11(목) ~ 2.14(일) (2026-12-15)
  function kdShort(iso){ var p=String(iso||'').split('-'); if(p.length<3) return String(iso||''); return +p[1]+'.'+ +p[2]+'('+['일','월','화','수','목','금','토'][new Date(+p[0],+p[1]-1,+p[2]).getDay()]+')'; }
  function periodText(from,to){ return kdShort(from)+' ~ '+kdShort(to); }
  function periodDays(from,to){ return Math.round((Date.parse(to)-Date.parse(from))/864e5)+1; }
  // 연속 대관 날마다 운영 시간이 다르면 '9.9(목) ~ 9.12(일) 10:00–다음 날 00:00 · 9.13(월) 08:00–12:00'처럼 묶어 돌려줍니다. 모두 같으면 ''.
  function periodTimes(d){ var days=(d&&d.multiday&&d.multiday.days)||[], groups=[]; if(days.length<2) return ''; var hh=function(h){ return (h>=24?'다음 날 ':'')+String(h%24).padStart(2,'0')+':00'; }; days.forEach(function(x){ var g=groups[groups.length-1]; if(g&&g.start===x.start&&g.end===x.end) g.to=x.date; else groups.push({from:x.date,to:x.date,start:x.start,end:x.end}); }); return groups.length<2?'':groups.map(function(g){ return (g.from===g.to?kdShort(g.from):periodText(g.from,g.to))+' '+hh(g.start)+'–'+hh(g.end); }).join(' · '); }
  function inquiryPeriod(d,fallback){ var m=d&&d.multiday, from=m&&(m.from||d.date||fallback); return m&&m.to&&from&&m.to>from?{from:from,to:m.to}:null; }
  function note(el, msg, ok){ el.textContent=msg; el.hidden=false; el.classList.toggle('ok',!!ok); }
  function purOptions(sel){ return '<option value="">선택 안 함</option>'+ADMIN_PURPOSES.map(function(p){ return '<option value="'+p.id+'"'+(p.id===sel?' selected':'')+'>'+esc(p.label)+'</option>'; }).join('')+'<option value="other"'+(sel==='other'?' selected':'')+'>기타</option>'; }

  /* =================== 로그인 =================== */
  var app=$('#adm-app'), login=$('#adm-login');
  function showApp(){ login.hidden=true; app.hidden=false; document.body.classList.add('adm-on'); go(location.hash.replace('#','')||'dash'); loadNotifications(); }
  function showLogin(msg){ app.hidden=true; login.hidden=false; document.body.classList.remove('adm-on'); if(msg){ var m=$('#adm-login-msg'); m.innerHTML=msg; m.hidden=false; } setTimeout(function(){ $('#adm-key').focus(); },50); }
  var D1_HELP='서버(데이터베이스)에 연결되지 않았습니다. Cloudflare Pages <b>Settings → Bindings</b>에 D1 데이터베이스가 <code>DB</code> 이름으로 연결되어 있는지, 연결 뒤 <b>다시 배포</b>했는지 확인해 주세요.';
  var OFFLINE='인터넷 연결을 확인하고 다시 시도해 주세요.';
  // A failed fetch and a non-JSON answer both arrive as NO_API. Tell a dropped connection apart from a missing
  // database: the D1 help only shows when /api/health itself answers that the database is not connected.
  function noApiMessage(){
    if(navigator.onLine===false) return Promise.resolve(OFFLINE);
    return fetch((M.CONFIG&&M.CONFIG.apiBase||'/api')+'/health',{cache:'no-store',headers:{'Accept':'application/json'}})
      .then(function(r){ return r.json(); })
      .then(function(h){ return h && h.db===false ? D1_HELP : '서버에 잠시 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'; },
        function(e){ return e instanceof TypeError ? OFFLINE : '서버에 잠시 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'; });
  }
  function loginErr(e){
    if(e.code==='NO_API') return noApiMessage();
    if(e.code==='NO_ADMIN_KEY') return Promise.resolve('Cloudflare에 관리자 비밀번호가 아직 없습니다. Pages 프로젝트 <b>Settings → Variables and secrets → Add</b>에서 이름 <code>ADMIN_KEY</code>, 종류 <b>Secret</b>으로 비밀번호를 저장하고 <b>Deployments → Retry deployment</b>로 다시 배포해 주세요.');
    return Promise.resolve(esc(e.message||'로그인하지 못했습니다.'));
  }
  A('/ping').then(showApp).catch(function(e){ if(e.code==='ADMIN_LOGIN'||e.status===401) return showLogin(''); loginErr(e).then(showLogin); });
  $('#adm-login-form').addEventListener('submit', function(ev){
    ev.preventDefault(); var k=$('#adm-key').value.trim(), m=$('#adm-login-msg'); m.hidden=true;
    if(!k){ m.textContent='관리자 비밀번호를 입력하세요.'; m.hidden=false; return; }
    var b=$('#adm-login-btn'); b.disabled=true; b.textContent='확인 중…';
    A('/login',{method:'POST', body:{key:k, remember:$('#adm-remember').checked}}).then(function(){ $('#adm-key').value=''; showApp(); })
    .catch(function(e){ return loginErr(e).then(function(msg){ m.innerHTML=msg; m.hidden=false; }); }).finally(function(){ b.disabled=false; b.textContent='로그인'; });
  });
  $('#adm-logout').addEventListener('click', function(){ A('/logout',{method:'POST', body:{}}).catch(function(){}).then(function(){ location.hash=''; showLogin(''); }); });
  function guard(e){ if(e && (e.code==='ADMIN_LOGIN'||e.status===401)){ showLogin('로그인이 만료되었습니다. 다시 로그인해 주세요.'); return true; } return false; }
  function fail(box){ return function(e){ if(guard(e)) return; box.innerHTML='<div class="empty">'+esc(e.message||'불러오지 못했습니다.')+'</div>'; }; }

  /* 새 문의 알림: 행사일과 무관하게 접수 시각순으로 표시합니다. 읽음은 관리자 전체에 공유됩니다. */
  var notifyItems=[],notifyThrough=0,notifyBusy=false,notifyRequest=0;
  function loadNotifications(keepStatus){
    if(app.hidden || document.hidden || notifyBusy) return Promise.resolve();
    if(keepStatus!==true)$('#adm-notify-status').textContent='';
    var request=++notifyRequest;
    return A('/inquiry-notifications').then(function(r){
      if(request!==notifyRequest||notifyBusy)return;
      notifyItems=r.items||[];
      notifyThrough=r.through_id||0;$('#adm-notify-read-all').disabled=!notifyThrough;
      var count=$('#adm-notify-count'); count.textContent=r.count>99?'99+':String(r.count||''); count.hidden=!r.count;
      $('#adm-notify-btn').setAttribute('aria-label',r.count?'새 문의 '+r.count+'건 알림':'새 문의 알림 없음');
      $('#adm-notify-list').innerHTML=notifyItems.length?notifyItems.map(function(it){
        return '<button type="button" class="adm-notify-item" data-notify-ref="'+esc(it.ref)+'"><span class="adm-notify-item-top"><b>'+esc(it.name||'(이름 없음)')+'</b><small>'+esc(ago(it.created_at))+'</small></span><span>'+esc(spaceShort(it.space_id))+' · '+esc(it.event_date?kd(it.event_date):'날짜 미정')+'</span><small>'+esc(it.ref)+' · '+esc(chLabel(it.channel))+' · '+esc(it.status)+'</small></button>';
      }).join(''):emptyMsg('확인하지 않은 문의가 없습니다.');
      if(r.count>notifyItems.length) $('#adm-notify-list').insertAdjacentHTML('beforeend','<p class="adm-notify-more">최근 50건을 표시합니다. 문의를 확인하면 이전 문의가 이어서 나타납니다.</p>');
    }).catch(function(e){ if(request!==notifyRequest)return;if(!guard(e) && !$('#adm-notify-panel').hidden) $('#adm-notify-status').textContent='알림을 불러오지 못했습니다. 새로고침해 주세요.'; });
  }
  function closeNotifications(){ $('#adm-notify-panel').hidden=true; $('#adm-notify-btn').setAttribute('aria-expanded','false'); }
  $('#adm-notify-btn').addEventListener('click',function(){ var panel=$('#adm-notify-panel'); panel.hidden=!panel.hidden; this.setAttribute('aria-expanded',String(!panel.hidden)); if(!panel.hidden) loadNotifications(); });
  $('#adm-notify-reload').addEventListener('click',loadNotifications);
  $('#adm-notify-close').addEventListener('click',function(){closeNotifications();$('#adm-notify-btn').focus();});
  $('#adm-notify-read-all').addEventListener('click',function(){
    if(notifyBusy||!notifyThrough)return;
    var button=this,through=notifyThrough;notifyBusy=true;notifyRequest++;button.disabled=true;button.textContent='처리 중…';$('#adm-notify-reload').disabled=true;$('#adm-notify-status').textContent='';
    A('/inquiry-notifications/read-all',{method:'POST',body:{through_id:through}}).then(function(){
      notifyBusy=false;$('#adm-notify-status').textContent='기존 새 문의 알림을 모두 읽음 처리했습니다.';return loadNotifications(true);
    }).catch(function(e){if(!guard(e))$('#adm-notify-status').textContent=e.message||'읽음 상태를 저장하지 못했습니다. 다시 시도해 주세요.';}).finally(function(){notifyBusy=false;button.textContent='모두 읽음';button.disabled=!notifyThrough;$('#adm-notify-reload').disabled=false;});
  });
  $('#adm-notify-all').addEventListener('click',function(){ closeNotifications(); go('inq'); });
  $('#adm-notify-list').addEventListener('click',function(e){ var b=e.target.closest('[data-notify-ref]'); if(!b) return; closeNotifications(); openInquiry(b.dataset.notifyRef); });
  document.addEventListener('click',function(e){ if(!e.target.closest('#adm-notify')) closeNotifications(); });
  document.addEventListener('keydown',function(e){ if(e.key==='Escape') closeNotifications(); });
  document.addEventListener('visibilitychange',function(){ if(!document.hidden) loadNotifications(); });
  setInterval(loadNotifications,60000);

  /* =================== 화면 전환 =================== */
  // 모임·입점·등록 공간·광고 화면은 admin-platform.js 가 MEGASPOT_ADMIN.register 로 붙입니다
  var LOAD={ 'sales-crm':function(){}, 'payment-links':function(){}, 'spacecloud-blocks':function(){}, feedback:function(){}, revenue:function(){ if(Date.now()-dashAt>120000) loadDash(); }, 'booking-readiness':function(){}, 'booking-new':function(){}, 'prices-catering':function(){}, 'prices-reception':function(){}, 'prices-cocktail':function(){}, 'guide-settings':function(){}, 'deposit-settings':function(){}, 'parking-settings':function(){}, 'deposit-notifications':function(){}, 'deposit-refunds':function(){}, 'guide-messages':function(){}, cocktail:function(){}, parking:function(){}, reception:function(){}, dash:loadDash, resv:loadResv, visits:loadVisits, inq:loadInq, quote:function(){ ensureCurrentQuote('view').catch(function(e){if(!guard(e))M.toast(e.message);});calc();loadRecentQuotes(); }, catering:loadCatering, orders:loadOrders, bookings:loadBookings, calendar:loadCalendar, reviews:loadReviews, members:loadMembers };
  function go(v){
    if(v==='booking-new')v='inq';
    if(!LOAD[v]) v='dash';
    var layout=window.MEGASPOT_ADMIN_LAYOUT, panel=layout?layout.panel(v):v;
    $$('.adm-view').forEach(function(s){ s.hidden = s.id!=='view-'+panel; });
    $$('#adm-nav button').forEach(function(b){ b.classList.toggle('on', b.dataset.view===v); });
    if(location.hash!=='#'+v) history.replaceState(null,'','#'+v);
    if(layout) layout.show(v);
    window.scrollTo(0,0); LOAD[v]();
  }
  window.addEventListener('hashchange',function(){ if(!app.hidden) go(location.hash.slice(1)||'dash'); });
  $('#adm-nav').addEventListener('click', function(e){ var b=e.target.closest('button[data-view]'); if(b) go(b.dataset.view); });
  document.addEventListener('click', function(e){
    var g=e.target.closest('[data-go]'); if(g){ e.preventDefault(); var t=g.dataset.go; if(t==='inq-new') openNew(); else if(t==='visit-new') openVisit(null); else if(t.indexOf('inq:')===0){ $('#inq-status').value=t.slice(4); go('inq'); } else go(t); return; }
    var plan=e.target.closest('[data-booking-breakdown]'); if(plan){openBookingBreakdown(plan.dataset.bookingBreakdown);return;}
    var r=e.target.closest('[data-ref]'); if(r && !e.target.closest('select,input,button,a,.tr-chk')){ openInquiry(r.dataset.ref); }
  });
  document.addEventListener('keydown',function(e){ var row=e.target.closest('[data-ref]'); if(e.key==='Enter' && row && e.target===row){ e.preventDefault(); openInquiry(row.dataset.ref); } });

  /* =================== 대시보드 =================== */
  function currentAmount(it, lastQ){
    if(Object.prototype.hasOwnProperty.call(it, 'effective_amount')) return it.effective_amount;
    var d=it.data||{};
    return d.amount_override?d.total:(lastQ?lastQ.total:(it.quote_total!=null?it.quote_total:(d.total!=null?d.total:it.est_total)));
  }
  function row(it, extra){
    var late = it.status==='문의 접수' && hoursSince(it.created_at)>=24;
    var when=[kd(it.event_date), it.headcount?it.headcount+'명':'', PUR[it.purpose]||''].filter(Boolean).join(' · ');
    return '<div class="adm-row" data-ref="'+esc(it.ref)+'" tabindex="0"><div class="r1"><b>'+esc(it.name||'(이름 없음)')+'</b>'+spaceTag(it.space_id)+(it.reserve?'<span class="tag-rv">예약 신청</span>':'')+(it.catering?'<span class="tag-cat'+(it.catering_status?' s-'+esc(it.catering_status):'')+'">출장뷔페'+(it.catering_status&&CST[it.catering_status]?' '+CST[it.catering_status][0]:'')+'</span>':'')+(it.channel&&it.channel!=='web'?chTag(it.channel, it.channel_note):'')+stBadge(it.status)+'</div><div class="r2">'+esc(when)+(currentAmount(it)!=null?' · 금액 <b>'+esc(man(currentAmount(it)))+'</b>':'')+'</div><div class="r3"><span>'+esc(it.ref)+'</span><span class="'+(late?'late':'')+'">'+esc(extra||('접수 '+ago(it.created_at)))+'</span></div></div>';
  }
  function emptyMsg(t){ return '<div class="empty small">'+esc(t)+'</div>'; }
  // Sales mail warnings (Gmail connection, scheduled runner, unknown results, bounces) sit above the day's numbers.
  function loadMailAlerts(){
    var box=$('#dash-alerts'); if(!box) return;
    A('/sales-crm/outreach/alerts').then(function(r){
      var list=(r&&r.alerts)||[]; box.hidden=!list.length;
      box.innerHTML=list.length?'<strong>영업 메일 자동 발송 확인 필요</strong><ul>'+list.map(function(a){ return '<li>'+esc(a.text)+'</li>'; }).join('')+'</ul><button type="button" class="btn btn-light btn-xs" data-go="sales-crm">고객·영업 열기 →</button>':'';
    }).catch(function(){ box.hidden=true; });
  }
  var dashAt=0;
  function loadDash(){
    loadMailAlerts();
    A('/dashboard').then(function(d){
      var c=d.counts||{}, pf=d.platform||{}, vc=d.visits||{}, cc=d.catering||{};
      $('#dash-date').textContent=E?E.kdateY(d.today)+' 기준':d.today;
      // 오늘 할 일 한 줄: 0이 아닌 할 일만 칩으로 보여 주고, 누르면 해당 화면(필터)으로 갑니다.
      var chip=function(go,label,n,hot,note){ return n?'<button type="button" class="dash-chip'+(hot?' hot':'')+'" data-go="'+go+'">'+esc(label)+' <b>'+n+'</b>'+(note?'<small>'+esc(note)+'</small>':'')+'</button>':''; };
      $('#dash-kpis').innerHTML=[
        chip('inq:문의 접수','새 문의',c['문의 접수'],true),chip('inq:조건 확인','조건 확인 중',c['조건 확인']),chip('inq:견적 발송','견적 발송',c['견적 발송']),chip('inq:결제 대기','결제 대기',c['결제 대기']),
        chip('visits','현장답사 조율',vc.visits_requested,true),chip('catering','출장뷔페 계약 확정 · 주문 확정 필요',cc.catering_contract_signed,true),chip('catering','출장뷔페 대기',(cc.catering_pending||0)+(cc.catering_requested||0),true,cc.catering_requested?'고객 요청 '+cc.catering_requested+'건 계산 전':''),
        chip('reviews','후기 승인 대기',d.reviews_pending,true),chip('meetups','모임 공개 검토',pf.meetups_pending,true),chip('hosts','새 입점·광고 신청',pf.partners_new,true)
      ].join('');
      dashAt=Date.now();
      setCount('inq', c['문의 접수']); setCount('reviews', d.reviews_pending); setCount('orders', d.orders_today_paid); setCount('meetups', pf.meetups_pending); setCount('hosts', pf.partners_new); setCount('visits', vc.visits_requested); setCount('catering', (cc.catering_pending||0)+(cc.catering_requested||0));
      VS.dash=vc.visits_upcoming||[]; $('#dash-visits').innerHTML=VS.dash.length?VS.dash.map(function(v){ return visitCard(v, d.today); }).join(''):emptyMsg('7일 안에 잡힌 현장답사가 없습니다.');
      $('#dash-todo').innerHTML=(d.todo||[]).length?d.todo.map(function(i){ return row(i); }).join(''):emptyMsg('새로 들어온 문의가 없습니다.');
      $('#dash-follow').innerHTML=(d.followup||[]).length?d.followup.map(function(i){ return row(i, '마지막 변경 '+ago(i.updated_at||i.created_at)); }).join(''):emptyMsg('연락이 밀린 견적이 없습니다.');
      $('#dash-soon').innerHTML=(d.soon||[]).length?d.soon.map(function(i){ var dd=E?E.diffDays(d.today,i.event_date):''; return row(i, (dd===0?'오늘':'D-'+dd)+' · 아직 '+i.status); }).join(''):emptyMsg('14일 안에 미확정인 행사가 없습니다.');
      // 일정 묶음은 이번 주(7일)만 보여 주고, 나머지는 예약 현황으로 넘깁니다.
      var weekBk=(d.upcoming||[]).filter(function(b){ return !E||E.diffDays(d.today,b.date)<7; }), laterBk=(d.upcoming_count||(d.upcoming||[]).length)-weekBk.length;
      $('#dash-upcoming').innerHTML=weekBk.length?weekBk.map(function(b){ var dd=E?E.diffDays(d.today,b.date):''; if(typeof b.food_event==='string')b.food_event=JSON.parse(b.food_event); return '<div class="adm-row"'+(b.inquiry_ref?' data-ref="'+esc(b.inquiry_ref)+'"':'')+'><div class="r1"><b>'+esc(b.customer_name)+'</b>'+spaceTag(b.space_id)+'<em class="rs-d'+(dd===0?' today':'')+'">'+(dd===0?'오늘':'D-'+dd)+'</em></div><div class="r2">'+esc(kd(b.date))+' · '+esc(b.food_event?[foodEventTime(b.food_event),b.food_event.location].filter(Boolean).join(' · '):b.start_h!=null&&b.end_h!=null?hl(b.start_h)+'–'+hl(b.end_h):(SLOT[b.slot]||b.slot||''))+(b.headcount?' · '+b.headcount+'명':'')+(b.amount!=null?' · <b>'+esc(man(b.amount))+'</b>':'')+'</div><div class="r3"><span>'+esc(b.booking_code)+'</span><a href="tel:'+esc(b.phone)+'">'+esc(b.phone)+'</a></div></div>'; }).join(''):emptyMsg('7일 안에 잡힌 예약이 없습니다.');
      if(laterBk>0) $('#dash-upcoming').insertAdjacentHTML('beforeend','<p class="dash-later small muted">다음 주 이후 14일 안에 '+laterBk+'건 더 있습니다. <button type="button" class="linkish" data-go="resv">예약 현황에서 보기</button></p>');
      var mo=d.month||{};
      $('#dash-orders').innerHTML=(d.orders_recent||[]).length?d.orders_recent.map(function(o){ return orderRow(o); }).join(''):emptyMsg('온라인 결제 주문이 아직 없습니다.');
      loadChannels();
      $('#dash-month').innerHTML='<div><small>이번 달 온라인 결제</small><b>'+(mo.orders_paid||0)+'<em>건 · '+esc(man(mo.orders_amount||0))+'</em></b></div><div><small>이번 달 들어온 문의</small><b>'+(mo.inquiries||0)+'<em>건</em></b></div><div><small>이번 달 이용 확정</small><b>'+(mo.confirmed||0)+'<em>건</em></b></div><div><small>이번 달 확정 금액</small><b>'+esc(man(mo.confirmed_amount||0))+'</b></div><div><small>견적 발송·결제 대기 금액</small><b>'+esc(man(mo.quoted_amount||0))+'</b></div>';
    }).catch(fail($('#dash-todo')));
  }
  function setCount(k,n){ var el=$('[data-count="'+k+'"]'); if(!el) return; el.textContent=n||''; el.hidden=!n; }
  $('#dash-reload').addEventListener('click', loadDash);

  /* ---------- 문의 경로 집계 ---------- */
  var CHR='month';
  function chRange(k){
    var t=todayIso(), y=+t.slice(0,4), m=+t.slice(5,7);
    var iso=function(Y,Mo,Dd){ var d=new Date(Y,Mo-1,Dd,12); return d.getFullYear()+'-'+M.pad2(d.getMonth()+1)+'-'+M.pad2(d.getDate()); };
    if(k==='month') return [iso(y,m,1), t];
    if(k==='last') return [iso(y,m-1,1), iso(y,m,0)];
    if(k==='90') return [E?E.addDays(t,-89):'', t];
    return ['',''];
  }
  function loadChannels(){
    var box=$('#dash-ch'); if(!box) return; var r=chRange(CHR);
    $$('#ch-range [data-chr]').forEach(function(b){ b.classList.toggle('on', b.dataset.chr===CHR); });
    A('/channels?from='+r[0]+'&to='+r[1]).then(function(d){
      var items=(d.items||[]).filter(function(x){ return x.total>0; }).sort(function(a,b){ return b.total-a.total; });
      if(!items.length){ box.innerHTML=emptyMsg('이 기간에 들어온 문의가 없습니다.'); return; }
      var max=items[0].total;
      box.innerHTML='<div class="ch-total">전체 <b>'+d.total+'</b>건 · 확정 <b>'+d.won+'</b>건'+(d.total?' <span class="muted">('+Math.round(d.won/d.total*100)+'%)</span>':'')+'</div>'
        +items.map(function(x){
          var sub='';
          if(x.channel==='web' && (d.web||[]).length) sub='<div class="ch-sub">유입: '+d.web.map(function(w){ return '<span>'+esc(w.label)+' '+w.n+'</span>'; }).join('')+'</div>';
          if(x.notes && x.notes.length) sub+='<div class="ch-sub">'+x.notes.map(function(n){ return '<span>'+esc(n.note)+' '+n.n+'</span>'; }).join('')+'</div>';
          return '<div class="ch-row"><button type="button" class="ch-name" data-chgo="'+esc(x.channel)+'" title="이 경로 문의만 보기">'+esc(x.label)+'</button><div class="ch-bar"><span style="width:'+Math.max(4,Math.round(x.total/max*100))+'%"></span></div><div class="ch-num"><b>'+x.total+'</b>건<small>확정 '+x.won+(x.total?' · '+Math.round(x.won/x.total*100)+'%':'')+'</small></div>'+sub+'</div>';
        }).join('');
    }).catch(fail(box));
  }
  $('#ch-range').addEventListener('click', function(e){ var b=e.target.closest('[data-chr]'); if(!b) return; CHR=b.dataset.chr; loadChannels(); });
  $('#dash-ch').addEventListener('click', function(e){ var b=e.target.closest('[data-chgo]'); if(!b) return; $('#inq-status').value=''; $('#inq-ch').value=b.dataset.chgo; go('inq'); });

  /* =================== 문의 목록 =================== */
  var inqCache=[], inqRequest=0;
  var inqSearch={query:'',phase:'ready',count:0};
  var inqFilterKey='megaspot.admin.inquiry.filters.v1';
  function inquiryFilterValues(){return {status:$('#inq-status').value,type:$('#inq-type').value,channel:$('#inq-ch').value,query:$('#inq-q').value.slice(0,120)};}
  function saveInquiryFilters(){
    var value=inquiryFilterValues();
    $('#inq-filter-reset').disabled=!Object.keys(value).some(function(key){return value[key].trim()!=='';});
    try{localStorage.setItem(inqFilterKey,JSON.stringify(value));}catch(e){}
  }
  function restoreInquiryFilters(){
    var saved;try{saved=JSON.parse(localStorage.getItem(inqFilterKey)||'null');}catch(e){}
    if(saved&&typeof saved==='object'&&!Array.isArray(saved)){
      [['status','#inq-status'],['type','#inq-type'],['channel','#inq-ch']].forEach(function(pair){var el=$(pair[1]),value=saved[pair[0]];if(typeof value==='string'&&Array.from(el.options).some(function(option){return option.value===value;}))el.value=value;});
      if(typeof saved.query==='string')$('#inq-q').value=saved.query.slice(0,120);
    }
    saveInquiryFilters();updateInqSearch();
  }

  function updateInqSearch(){
    var draft=$('#inq-q').value.trim(), query=inqSearch.query, active=!!(draft||query), summary='', hint='검색어에 맞는 문의만 표시 중입니다.';
    $('#inq-search').classList.toggle('is-active',active);
    $('#inq-search-clear').disabled=!active;
    $('#inq-search-status').hidden=!active;
    if(query){
      summary=(inqSearch.phase==='loading'?'검색 중':inqSearch.phase==='error'?'검색 실패':'검색 적용 중')+' · “'+query+'”'+(inqSearch.phase==='ready'?' · 결과 '+inqSearch.count+'건':'');
      if(inqSearch.phase==='error')hint='다시 검색하거나 검색 초기화를 눌러 주세요.';
    }else if(draft){summary='검색어 입력 중 · “'+draft+'”';}
    if(draft!==query)hint='검색칸을 변경했습니다. 검색 버튼이나 Enter를 누르면 새 조건을 적용합니다.';
    $('#inq-search-summary').textContent=summary;
    $('#inq-search-hint').textContent=hint;
  }
  function foodFilter(id){return $('#'+id)?.getAttribute?.('aria-pressed')==='true';}
  function setFoodFilter(id,on,room){
    var button=$('#'+id);
    button.setAttribute('aria-pressed',String(on));
    button.previousElementSibling.setAttribute('aria-pressed',String(!on));
    if(on&&room)$('#'+room).value='';
  }
  function bindFoodFilter(id,update,room){
    var button=$('#'+id), all=button.previousElementSibling;
    button.addEventListener('click',function(){
      if(foodFilter(id))return;
      setFoodFilter(id,true,room);
      update();
    });
    all.addEventListener('click',function(){
      if(!foodFilter(id))return;
      setFoodFilter(id,false);
      update();
    });
    if(room)$('#'+room).addEventListener('change',function(){
      if(this.value)setFoodFilter(id,false);
    },true);
  }
  function loadInq(){
    saveInquiryFilters();
    var box=$('#inq-list'); box.innerHTML='<div class="empty small">불러오는 중…</div>';
    var request=++inqRequest, query=$('#inq-q').value.trim();
    inqSearch={query:query,phase:'loading',count:0}; updateInqSearch();
    AList('/inquiries?status='+encodeURIComponent($('#inq-status').value)+'&type='+encodeURIComponent(foodFilter('inq-food-filter')?'food-only':$('#inq-type').value)+'&ch='+encodeURIComponent($('#inq-ch').value)+'&q='+encodeURIComponent(query)).then(function(r){
      if(request!==inqRequest) return;
      inqCache=r.items||[];
      inqSearch={query:query,phase:'ready',count:inqCache.length}; updateInqSearch();
      var keep={}; inqCache.forEach(function(it){ if(SEL[it.ref]) keep[it.ref]=1; }); SEL=keep;
      if(!inqCache.length){ box.innerHTML='<div class="empty"><b>'+(query?'검색어와 일치하는 문의가 없습니다':'표시할 문의가 없습니다')+'</b>'+(query?'<br><span class="small muted">위의 검색 초기화 버튼을 눌러 검색어를 지울 수 있습니다.</span>':'')+'</div>'; selSync(); return; }
      box.innerHTML='<div class="tr th"><span class="tr-chk"><input type="checkbox" id="inq-sel-all" aria-label="목록 전체 선택"></span><span>문의</span><span>고객</span><span>행사 조건</span><span>상태</span><span>견적</span><span class="inq-memo-head">운영 메모</span></div>'+inqCache.map(function(it){
        var d=it.data||{}, late=it.status==='문의 접수'&&hoursSince(it.created_at)>=24;
        var serviceTime=d.service_kind&&d[d.service_kind]?.meal_time;
        var time=[timeText(d,'–'),d.food_event?.location,serviceTime?window.MEGASPOT_FOOD_TIME.label(d.service_kind)+' '+serviceTime:''].filter(Boolean).join(' · ');
        return '<div class="tr'+(SEL[it.ref]?' sel':'')+'" data-ref="'+esc(it.ref)+'" tabindex="0"><span class="tr-chk"><input type="checkbox" data-sel="'+esc(it.ref)+'"'+(SEL[it.ref]?' checked':'')+' aria-label="'+esc(it.ref)+' 선택"></span><span><b class="ref">'+esc(it.ref)+'</b><small class="'+(late?'late':'')+'">'+esc(String(it.created_at||'').slice(5,16))+' · '+ago(it.created_at)+'</small></span>'
          +'<span><span class="inq-who"><b>'+esc(d.name||it.name||'')+'</b>'+spaceTag(it.space_id)+(d.reserve?'<span class="tag-rv">예약 신청</span>':'')+'</span><small class="inq-phone">'+esc(d.phone||it.phone||'')+'</small><small class="inq-via">'+chTag(d.channel||'web', d.channel_note)+(d.came_from&&d.came_from.label&&(d.channel||'web')==='web'?'<span class="came">'+esc(d.came_from.label)+' 유입'+(d.came_from.tag?' · '+esc(d.came_from.tag):'')+'</span>':'')+(/^\/univ\//.test(d.source||'')?'<span class="came">대학생 단체 혜택</span>':'')+(it.space_id==='food-only'?'':' · '+esc(TYPE[d.inquiry_type]||'행사 대관'))+(d.member_id?' · 회원':'')+'</small>'+(famAsk(d)||d.cocktail||d.catering?'<small class="inq-extra">':'')+(famAsk(d)?'<span class="came fam">+ '+esc(famAsk(d))+'</span>':'')+(d.cocktail?'<span class="came cat">'+(d.cocktail.status==='cancelled'?'칵테일 취소':'출장 칵테일 '+esc(d.cocktail.cups)+'잔'+(d.cocktail.status==='confirmed'?' · 확정':''))+'</span>':'')+(d.catering?'<span class="came cat'+(d.catering.status?' s-'+esc(d.catering.status):'')+'">'+(d.catering.status&&CST[d.catering.status]?'출장뷔페 '+CST[d.catering.status][0]:'+ 출장뷔페')+'</span>':'')+(famAsk(d)||d.cocktail||d.catering?'</small>':'')+'</span>'
          +'<span>'+(d.inquiry_type==='partner'?esc(d.org||'제휴 제안'):esc(inquiryPeriod(d,it.event_date)?periodText(inquiryPeriod(d,it.event_date).from,inquiryPeriod(d,it.event_date).to):kd(d.date||it.event_date)))+'<small>'+esc([inquiryPeriod(d,it.event_date)?'연속 대관 '+periodDays(inquiryPeriod(d,it.event_date).from,inquiryPeriod(d,it.event_date).to)+'일':'',(inquiryPeriod(d,it.event_date)&&periodTimes(d))||time, (d.headcount||it.headcount)?(d.headcount||it.headcount)+'명':'', PUR[d.purpose]||''].filter(Boolean).join(' · '))+'</small></span>'
          +'<span>'+stBadge(it.status)+(it.space_id==='food-only'&&['문의 접수','조건 확인','견적 발송','결제 대기'].includes(it.status)?foodPaymentBadge(it,false):'')+(it.status===DELETED&&d.deleted_at?'<small>삭제 '+esc(String(d.deleted_at).slice(5,16))+'</small>':'')+'</span>'
          +'<span>'+inquiryListAmount(it,d)+'</span>'
          +'<span class="inq-memo"><small class="inq-memo-label">운영 메모</small><span class="adm-operation-memo">'+esc(it.memo||'–')+'</span></span></div>';
      }).join('');
      selSync();
    }).catch(function(e){ if(request===inqRequest){ inqSearch.phase='error'; updateInqSearch(); fail(box)(e); } });
  }
  /* 목록에서 선택한 문의 복사 · 여러 건 삭제 */
  var SEL={}, inqCopyBusy=false;
  function selRefs(){ return Object.keys(SEL).filter(function(k){ return SEL[k]; }); }
  function selSync(){
    var n=selRefs().length, all=$('#inq-sel-all'), boxes=$$('#inq-list [data-sel]');
    $('#inq-bulk').hidden=!n; $('#inq-sel-n').textContent=n+'건 선택';
    var copy=$('#inq-sel-copy'); copy.disabled=n!==1 || inqCopyBusy; copy.textContent=inqCopyBusy?'불러오는 중…':'선택한 문의 복사'; copy.title=n>1?'복사할 문의를 한 건만 선택해 주세요.':'';
    if(all){ var on=boxes.filter(function(b){ return b.checked; }).length; all.checked=!!boxes.length && on===boxes.length; all.indeterminate=on>0 && on<boxes.length; }
  }
  $('#inq-list').addEventListener('change', function(e){
    var t=e.target;
    if(t.id==='inq-sel-all'){ $$('#inq-list [data-sel]').forEach(function(b){ b.checked=t.checked; SEL[b.dataset.sel]=t.checked; b.closest('.tr').classList.toggle('sel', t.checked); }); selSync(); return; }
    if(t.dataset.sel){ SEL[t.dataset.sel]=t.checked; t.closest('.tr').classList.toggle('sel', t.checked); selSync(); }
  });
  $('#inq-sel-clear').addEventListener('click', function(){ SEL={}; $$('#inq-list [data-sel]').forEach(function(b){ b.checked=false; b.closest('.tr').classList.remove('sel'); }); selSync(); $('#inq-bulk-msg').hidden=true; });
  $('#inq-sel-copy').addEventListener('click', function(){
    var refs=selRefs(); if(refs.length!==1 || inqCopyBusy) return;
    inqCopyBusy=true; selSync();
    A('/inquiries/'+encodeURIComponent(refs[0])).then(function(r){
      if(r.item.space_id==='food-only'){++detailRequest;openDrawer('#adm-drawer');renderFoodInquiry(null,null,r.item);return;}
      openEdit(copyInquiryDraft(r.item, (r.quotes||[])[0]), true);
    })
    .catch(function(e){ if(!guard(e)) M.toast(e.message); }).finally(function(){ inqCopyBusy=false; selSync(); });
  });
  $('#inq-sel-del').addEventListener('click', function(){
    var refs=selRefs(); if(!refs.length) return;
    confirmRecordDeletion('선택한 문의 '+refs.length+'건',function(){
      return A('/inquiries/delete',{method:'POST',body:{refs:refs}});
    },function(r){
      var deleted=r.deleted||[], skipped=r.skipped||[];
      SEL={}; skipped.forEach(function(x){SEL[x.ref]=true;});
      M.toast(deleted.length+'건을 삭제했습니다.'+(skipped.length?' '+skipped.length+'건은 남겨 두었습니다.':''));
      var msg=$('#inq-bulk-msg');
      if(skipped.length){msg.innerHTML='<b>삭제하지 않은 문의</b><br>'+skipped.map(function(x){return esc(x.ref)+' — '+esc(x.reason);}).join('<br>');msg.hidden=false;}
      else msg.hidden=true;
      loadInq(); if(!$('#view-dash').hidden)loadDash();
    });
  });
  $('#inq-ch').innerHTML=chOptions('', '모든 경로');
  restoreInquiryFilters();
  $('#inq-reload').addEventListener('click', loadInq); $('#inq-status').addEventListener('change', loadInq); $('#inq-type').addEventListener('change', loadInq); $('#inq-ch').addEventListener('change', loadInq);
  $('#inq-q').addEventListener('keydown', function(e){ if(e.key==='Enter') loadInq(); });
  $('#inq-q').addEventListener('input', function(){saveInquiryFilters();updateInqSearch();});
  $('#inq-search-clear').addEventListener('click', function(){ $('#inq-q').value=''; loadInq(); $('#inq-q').focus(); });
  $('#inq-filter-reset').addEventListener('click',function(){['#inq-status','#inq-type','#inq-ch','#inq-q'].forEach(function(selector){$(selector).value='';});loadInq();});
  $('#inq-csv').addEventListener('click', function(){
    if(!inqCache.length){ M.toast('내려받을 문의가 없습니다. 먼저 목록을 불러오세요.'); return; }
    var cols=['문의번호','접수일시','상태','구분','유형','경로','유입','함께 알아보기','출장뷔페','이름','연락처','이메일','행사일','시작','종료','인원','목적','금액(원)','저장 견적(원)','회원','운영 메모'];
    var rows=inqCache.map(function(it){ var d=it.data||{}; return [it.ref,it.created_at,it.status,d.reserve?'예약 신청':'문의',TYPE[d.inquiry_type]||'행사 대관',chLabel(d.channel||'web', d.channel_note),((d.came_from&&d.came_from.label)||'')+(d.came_from&&d.came_from.tag?' · '+d.came_from.tag:''),famAsk(d),d.catering?((d.catering.status&&CST[d.catering.status]?'['+CST[d.catering.status][0]+'] ':'')+(d.catering.summary||'상담 희망')):'',d.name||it.name,d.phone||it.phone,d.email||it.email,d.date||it.event_date||'',d.t_start||'',d.t_end||'',d.headcount||it.headcount||'',PUR[d.purpose]||d.purpose||'',currentAmount(it)!=null?currentAmount(it):'',it.quote_total!=null?it.quote_total:'',d.member_id?'Y':'',it.memo||'']; });
    var csv='﻿'+[cols].concat(rows).map(function(r){ return r.map(function(v){ v=String(v==null?'':v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }).join(','); }).join('\r\n');
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); a.download='메가스팟_문의_'+todayIso()+'.csv'; document.body.appendChild(a); a.click(); a.remove();
  });

  /* =================== 패널 공통 =================== */
  var drawerStack=[], drawerDirty={}, returnFocus={};
  function openDrawer(id){ var d=$(id); returnFocus[d.id]=document.activeElement; drawerDirty[d.id]=false; drawerStack=drawerStack.filter(function(x){ return x!==d; }); drawerStack.push(d); d.hidden=false; document.body.classList.add('adm-lock'); }
  function closeDrawer(d, force){
    if(!force && drawerDirty[d.id] && !confirm('저장하지 않은 내용이 있습니다. 변경 내용을 버리고 닫을까요?')) return false;
    d.hidden=true; drawerDirty[d.id]=false; drawerStack=drawerStack.filter(function(x){ return x!==d; });
    if(!$$('.adm-drawer').some(function(x){ return !x.hidden; })) document.body.classList.remove('adm-lock');
    var back=returnFocus[d.id]; if(back && back.isConnected) back.focus({preventScroll:true}); return true;
  }
  document.addEventListener('input',function(e){ var d=e.target.closest('.adm-drawer'); if(d && (e.target.closest('form') || ['dr-memo','dr-amt','dr-amt-note','dr-ch-note'].indexOf(e.target.id)>=0)) drawerDirty[d.id]=true; });
  document.addEventListener('change',function(e){ var d=e.target.closest('.adm-drawer'); if(d && e.target.closest('form')) drawerDirty[d.id]=true; });
  window.addEventListener('beforeunload',function(e){ if(Object.keys(drawerDirty).some(function(k){ return drawerDirty[k] && !document.getElementById(k).hidden; }) || quoteDirty){ e.preventDefault(); e.returnValue=''; } });
  $$('.adm-drawer').forEach(function(d){ d.addEventListener('click', function(e){ if(e.target.closest('[data-close]')) closeDrawer(d); }); });
  document.addEventListener('keydown', function(e){
    if(document.querySelector('dialog[open]'))return;
    var d=drawerStack[drawerStack.length-1];
    if(e.key==='Escape' && d){ e.preventDefault(); closeDrawer(d); }
    if(e.key==='Tab' && d){ var fields=Array.from(d.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')).filter(function(x){ return !x.disabled && x.getClientRects().length; }); if(!fields.length) return; var first=fields[0], last=fields[fields.length-1]; if(e.shiftKey && (document.activeElement===first || !d.contains(document.activeElement))){ e.preventDefault(); last.focus(); } else if(!e.shiftKey && (document.activeElement===last || !d.contains(document.activeElement))){ e.preventDefault(); first.focus(); } }
  });

  var deletionDialog=$('#record-delete-dialog'),deleteBack=$('#record-delete-back'),deleteSubmit=$('#record-delete-submit');
  deletionDialog.addEventListener('cancel',function(e){if(deleteSubmit.disabled)e.preventDefault();});
  deleteBack.onclick=function(){deletionDialog.close();};

  function confirmRecordDeletion(target,remove,onDeleted){
    if(deletionDialog.open)return;
    $('#record-delete-target').textContent=target;
    var message=$('#record-delete-error');
    message.hidden=true;
    deleteSubmit.onclick=function(){
      if(deleteSubmit.disabled)return;
      deleteSubmit.disabled=deleteBack.disabled=true;
      deleteSubmit.textContent='삭제 중…';
      message.hidden=true;
      remove().then(function(result){
        deletionDialog.close();
        onDeleted(result);
      }).catch(function(error){
        if(guard(error))deletionDialog.close();
        else note(message,error.message||'삭제하지 못했습니다. 다시 시도해 주세요.');
      }).finally(function(){
        deleteSubmit.disabled=deleteBack.disabled=false;
        deleteSubmit.textContent='삭제하기';
      });
    };
    deletionDialog.showModal();
    deleteBack.focus();
  }

  function confirmInquiryDeletion(ref,target){
    confirmRecordDeletion(target,function(){
      return A('/inquiries/'+encodeURIComponent(ref),{method:'DELETE'});
    },function(){
      if(cur?.item?.ref===ref&&!$('#adm-drawer').hidden){
        closeDrawer($('#adm-drawer'),true);
        cur=null;
      }
      delete SEL[ref];
      refreshLists();
      if(!$('#view-calendar').hidden)loadCalendar();
      M.toast(target+' 삭제가 완료되었습니다.');
    });
  }

  /* =================== 문의 상세 =================== */
  var cur=null, detailRequest=0;
  function openInquiry(ref,action){
    openDrawer('#adm-drawer'); var body=$('#dr-body'); body.innerHTML='<div class="empty small">불러오는 중…</div>'; $('#dr-title').textContent=ref;
    var request=++detailRequest;
    A('/inquiries/'+encodeURIComponent(ref)).then(function(r){
      if(request!==detailRequest || $('#adm-drawer').hidden)return;
      cur=r;renderDetail();
      var title=$('#dr-title');
      title.setAttribute('tabindex','-1');
      if(drawerStack[drawerStack.length-1]===$('#adm-drawer')){
        var target=r.item.space_id==='food-only'?{terms:'#fi-terms',quote:'#fi-new-quote',change:'#fi-edit-quote',reconfirm:'[data-food-reconfirm]'}[action]:null;
        var control=target&&$(target,body);
        if(control&&(action==='quote'||action==='change'))control.click();
        else (control||title).focus();
      }
      A('/inquiry-notifications/'+encodeURIComponent(ref)+'/read',{method:'POST',body:{}}).then(loadNotifications)
        .catch(function(e){if(!guard(e))M.toast('문의 확인 상태를 저장하지 못했습니다.');});
    }).catch(function(e){if(request===detailRequest)fail(body)(e);});
  }
  function openBookingBreakdown(code){
    var overview=window.MEGASPOT_INQUIRY_OVERVIEW;
    if(!overview)return;
    cur=null;
    openDrawer('#adm-drawer');
    var request=++detailRequest, body=$('#dr-body'), title=$('#dr-title');
    title.textContent='예약 견적 · '+code;
    body.innerHTML='<div class="empty small">불러오는 중…</div>';
    A('/bookings/'+encodeURIComponent(code)+'/confirm-doc').then(function(r){
      if(request!==detailRequest||$('#adm-drawer').hidden)return;
      var booking=r.booking, data=r.inquiry||{};
      var included=(r.food_services||[]).reduce(function(sum,row){return sum+(row.included?row.amount:0);},0)+(r.reception?.included?r.reception.total:0);
      var model=overview.build({data:data,space_id:booking.space_id},{
        includeRoom:!booking.food_event, manageCatering:false, savedAmount:booking.amount, roomAmount:booking.amount==null?null:Math.max(0,booking.amount-included),
        spaceName:spaceName(booking.space_id), conditions:[kd(booking.date),timeText(booking,' – '),booking.headcount?booking.headcount+'명':''].filter(Boolean).join(' · '),
        cocktailNames:window.MEGASPOT_COCKTAIL_CALC?.names
      });
      body.innerHTML=overview.render(model)+'<div class="mt-3">'+payoutBookingButton(code)+'</div>';
      bindPlanCopy(model);
      title.setAttribute('tabindex','-1');
      if(drawerStack[drawerStack.length-1]===$('#adm-drawer'))title.focus();
    }).catch(function(e){if(request===detailRequest&&!$('#adm-drawer').hidden)fail(body)(e);});
  }
  function kv(k,v){ return v?'<div class="kv"><span>'+esc(k)+'</span><b>'+v+'</b></div>':''; }
  function detailWaitMarkup(wait,period){
    if(!wait) return '';
    // 연속 대관은 기간을 보여 주고, 순번은 기간 중 가장 뒤인 날 기준입니다
    return '<span class="kind kind-pd wait-no">대기 <b>'+esc(wait.no)+'</b>번</span><span>'+esc(spaceShort(wait.space_id))+' · '+esc(period?'연속 대관 '+periodText(period.from,period.to):kd(wait.date))+' 예약 대기 '+esc(wait.total)+'건 가운데 '+esc(wait.no)+'번째입니다.</span>'
      +(wait.total>1?'<button type="button" class="linkish" id="dr-wait-go">일자별 예약에서 순번 바꾸기 →</button>':'');
  }
  function openFoodQuote(q){
    if(!q||!q.data?.input?.foodOnly)return;
    var ref=q.food_inquiry_ref, request=++detailRequest, body=$('#dr-body');
    openDrawer('#adm-drawer');
    if(!ref){renderFoodQuoteTarget(q);return;}
    $('#dr-title').textContent='기존 식음료 문의에 견적 적용';
    body.innerHTML='<p class="small muted">연결된 문의를 불러오는 중…</p>';
    A('/inquiries/'+encodeURIComponent(ref)).then(function(r){
      if(request===detailRequest&&!$('#adm-drawer').hidden)renderFoodInquiry(r,q);
    }).catch(function(error){if(request===detailRequest)fail(body)(error);});
  }
  function renderFoodQuoteTarget(quote,draft){
    var input=draft||quote.data.input;
    var search=input.phone||input.email||input.name||input.customer||'';
    var title=$('#dr-title'),body=$('#dr-body'),version=++detailRequest;
    title.textContent='식음료 견적을 연결할 문의 선택';
    body.innerHTML='<div class="food-inquiry-content"><div class="dr-sec">'+
      '<p><b>'+esc(quote.quote_no)+'</b> · '+esc(won(quote.total))+' (부가세 포함)</p>'+
      '<p class="small muted">이미 등록한 문의가 있으면 아래에서 선택해 주세요. 기존 문의번호와 입금 기록이 이어집니다.</p>'+
      (draft?'<p class="form-note" role="status">같은 연락처와 행사일의 문의가 있습니다. 기존 문의를 선택하거나 별도 행사로 등록하세요.</p>':'')+
      '<form id="food-target-search"><div class="f"><label for="food-target-q">기존 식음료 문의 검색</label>'+
      '<input class="input" id="food-target-q" type="search" maxlength="80" placeholder="이름·연락처·이메일·문의번호" value="'+esc(search)+'"></div>'+
      '<div class="q-btns"><button class="btn btn-light btn-sm" type="submit">검색</button></div></form>'+
      '<div id="food-target-results" aria-live="polite"></div></div>'+
      '<div class="dr-sec"><div class="q-btns"><button class="btn btn-light" type="button" id="food-target-new" disabled>'+
      (draft?'별도 행사로 새 문의 등록':'새 문의로 예약 등록')+'</button></div></div></div>';
    var results=$('#food-target-results'),newButton=$('#food-target-new'),attempt=0;
    function find(){
      var seq=++attempt, value=$('#food-target-q').value.trim();
      newButton.disabled=true;results.textContent='기존 문의를 찾는 중입니다.';
      A('/food-inquiries/targets?q='+encodeURIComponent(value)+'&date='+encodeURIComponent(input.date||'')).then(function(r){
        if(version!==detailRequest||seq!==attempt||$('#adm-drawer').hidden)return;
        results.innerHTML=r.items.length?r.items.map(function(item){
          var booking=[item.event_date?kd(item.event_date):'행사일 미정',item.location].filter(Boolean).join(' · ');
          return '<div class="adm-row"><div class="r1"><b>'+esc(item.name)+'</b>'+stBadge(item.status)+'</div>'+
            '<div class="small">'+esc(booking)+'</div><div class="r3"><span>'+esc(item.ref)+' · '+esc(item.phone||'')+'</span>'+
            '<button class="btn btn-light btn-sm" type="button" data-food-target-ref="'+esc(item.ref)+'">이 문의에 연결</button></div></div>';
        }).join(''):'<p class="small muted">검색 결과가 없습니다. 다른 이름이나 문의번호로 다시 찾을 수 있습니다.</p>';
        newButton.disabled=false;
      }).catch(function(error){
        if(version===detailRequest&&seq===attempt&&!guard(error))results.textContent=error.message||'기존 문의를 불러오지 못했습니다. 다시 검색해 주세요.';
      });
    }
    $('#food-target-search').onsubmit=function(e){e.preventDefault();find();};
    results.onclick=function(e){
      var button=e.target.closest('[data-food-target-ref]');
      if(button)openFoodQuote({...quote,food_inquiry_ref:button.dataset.foodTargetRef});
    };
    newButton.onclick=function(){renderFoodInquiry(null,quote,null,draft);};
    title.setAttribute('tabindex','-1');title.focus();
    find();
  }
  function foodEventTime(event){
    return event?foodQuoteTimeText({foodStartTime:event.start,foodEndTime:event.end}):'';
  }
  function foodSettlementRows(settlement, cancelled){
    if(!settlement)return [];
    var rows=[['받은 이용료',settlement.received],['환불 완료',settlement.refunded],['현재 수납액',settlement.net]];
    if(settlement.cancellation)rows.push(['취소 수수료',settlement.cancellation.fee]);
    return rows.concat([[cancelled?'다시 받아야 할 금액':'남은 잔금',settlement.balance],['추가 환불 필요액',settlement.refund_due]]);
  }
  function foodSettlementValue(amount){return amount==null?'확인 필요':won(amount);}
  function foodDeleteButton(ref,code){
    return '<button type="button" class="btn btn-light btn-xs" data-food-delete="'+esc(ref)+'"'+
      (code?' data-food-delete-booking="'+esc(code)+'"':'')+
      ' aria-label="식음료 '+(code?'예약':'문의')+' 삭제">삭제</button>';
  }
  function renderFoodInquiry(result,quote,copy,newDraft){
    var it=result?.item, data=it?.data||{}, event=data.food_event||{}, input=quote?.data?.input||{};
    if(copy){
      var source=copy.data?.food_event||{};
      input={customer:copy.name,phone:copy.phone,email:copy.email,location:source.location,people:copy.headcount,note:copy.data?.message};
    }
    var booking=result?.bookings?.[0], rows=result?.quotes||[], total=it?.effective_amount??quote?.total;
    if(it&&quote?.quote_no===event.quote_no)input={};
    if(newDraft)input={...input,customer:newDraft.name,phone:newDraft.phone,email:newDraft.email,date:newDraft.date,
      people:newDraft.headcount,location:newDraft.location,foodStartTime:newDraft.start,foodEndTime:newDraft.end,note:newDraft.message};
    var applied=rows.find(function(row){return row.quote_no===event.quote_no;});
    var archived=it?.status===DELETED, editable=!it||['문의 접수','조건 확인','견적 발송','결제 대기','예약 확정'].includes(it.status);
    var amount=total==null?'미정':won(total)+' (부가세 포함)';
    var chosen=quote?.quote_no||event.quote_no||(!booking?rows[0]?.quote_no:'')||'';
    var inquiryPayment=result?.inquiry_settlement, hasInquiryPayment=(inquiryPayment?.received||inquiryPayment?.refunded)>0;
    var overview=window.MEGASPOT_INQUIRY_OVERVIEW;
    var plan=it&&overview&&overview.build(it,{includeRoom:false,manageCatering:false,savedAmount:total,
      conditions:[it.event_date?kd(it.event_date):'',foodEventTime(event),it.headcount?it.headcount+'명':''].filter(Boolean).join(' · '),
      cocktailNames:window.MEGASPOT_COCKTAIL_CALC?.names});
    var formId='food-inquiry-form', reason=['문의 접수','조건 확인','견적 발송','결제 대기'];
    function field(key,label,value,type,extra){
      return '<div class="f"><label for="fi-'+key+'">'+label+'</label><input class="input" id="fi-'+key+'" name="'+key+'" type="'+(type||'text')+'" value="'+esc(value??'')+'" '+(extra||'')+'></div>';
    }
    function scheduleTime(key,label,value){
      return '<div class="f"><label for="fi-'+key+'">'+label+'</label><select class="select" id="fi-'+key+'" name="'+key+'">'+window.MEGASPOT_FOOD_TIME.options(value)+'</select></div>';
    }
    function selectStatus(){
      return '<div class="f"><label for="fi-status">문의 진행</label><select class="select" name="status" id="fi-status">'+reason.map(function(status){
        return '<option'+(it?.status===status?' selected':'')+'>'+status+'</option>';
      }).join('')+'</select></div>';
    }
    var changeQuote=editable&&applied&&!quote?'<button type="button" class="btn btn-light btn-sm" id="fi-edit-quote">구성·인원 변경</button>':'';
    var actions=booking?'<div class="q-btns">'+changeQuote+
      (booking.status==='cancelled'?'<button type="button" class="btn btn-light btn-sm" data-food-cancel>취소·환불 정산서</button>'+
       (archived?'':'<button type="button" class="btn btn-light btn-sm" data-food-reconfirm>예약 재확정</button>'):(booking.food_needs_reissue?'<button type="button" class="btn btn-light btn-sm" data-cdoc="'+esc(booking.booking_code)+'">확정서 다시 발급</button>':cdBtn(booking.booking_code,booking.confirm_issued,'btn-sm',true)))+
      '<button type="button" class="btn btn-light btn-sm" data-settlement-code="'+esc(booking.booking_code)+'">수납·환불</button>'+
      foodOperationsButton(booking.booking_code,'btn-sm')+payoutBookingButton(booking.booking_code)+
      (booking.status==='confirmed'?'<button type="button" class="btn btn-light btn-sm" data-food-complete>이용 완료</button><button type="button" class="btn btn-light btn-sm" data-food-cancel>예약 취소</button>':'')+'</div>':'';
    function usedQuote(q){
      return '<div class="dr-quote"><div><b>'+esc(q.quote_no)+'</b> <span class="small muted">'+esc(foodQuoteTimeText(q.data.input))+'</span></div><b>'+esc(won(q.total))+'</b><button type="button" class="btn btn-light btn-sm" data-fi-quote="'+esc(q.quote_no)+'">열기</button></div>';
    }
    $('#dr-title').textContent=it?'식음료 단독 · '+it.ref:quote?'식음료 새 예약 등록':'식음료 문의 등록';
    $('#dr-body').innerHTML='<div class="food-inquiry-content"><div class="dr-sec"><div class="row between"><b>'+esc(it?.name||input.customer||'식음료 단독')+'</b>'+stBadge(it?.status||'문의 접수')+'</div>'+
      (booking?kv('예약번호',esc(booking.booking_code)):'')+
      kv(booking?.status==='cancelled'?'취소 전 예약 금액':'확정·견적 금액',esc(amount))+
      foodSettlementRows(booking?.settlement||(hasInquiryPayment?inquiryPayment:null),booking?.status==='cancelled').map(function(row){return kv(row[0],esc(foodSettlementValue(row[1])));}).join('')+
      kv('행사 인원',it?.headcount?esc(it.headcount+'명'):'')+kv('행사 장소',esc(event.location||input.location||'미정'))+
      kv('행사 일정',esc([it?.event_date?kd(it.event_date):'',foodEventTime(event)].filter(Boolean).join(' · ')))+
      foodCancellationLines(event.cancellation_terms).map(function(row){return kv(row[0],esc(row[1]));}).join('')+
      (data.message?'<div class="dr-msg">'+esc(data.message)+'</div>':'')+actions+
      (it&&!booking?'<div class="q-btns">'+
        (editable&&!quote?'<button type="button" class="btn btn-primary btn-sm" id="fi-new-quote">이 문의로 견적 만들기</button>':'')+
        (editable||hasInquiryPayment?'<button type="button" class="btn btn-light btn-sm" data-payment-editor="inquiry/'+esc(it.ref)+'">'+(archived?'보관된 수납 내역':'예약금·입금 상태')+'</button>':'')+
        (editable||hasInquiryPayment?'<button type="button" class="btn btn-light btn-sm" data-inquiry-settlement="'+esc(it.ref)+'">수납·환불 기록 관리</button>':'')+'</div>':'')+'</div>'+
      (editable?'<form class="dr-sec" id="'+formId+'"><h3 id="fi-terms" tabindex="-1">행사 및 결제 조건</h3>'+
        '<div class="field-row three fi-contact">'+field('name','예약자',it?.name??input.customer,'text','required maxlength="80"')+field('phone','연락처',it?.phone||input.phone,'tel','maxlength="30"')+field('email','이메일',it?.email||input.email,'email','maxlength="120"')+'</div>'+
        field('location','행사 장소',input.location||event.location,'text','maxlength="200"')+
        '<div class="field-row three fi-schedule">'+field('date','행사일',input.date||it?.event_date,'date')+scheduleTime('start','행사 시작',input.foodStartTime??event.start)+scheduleTime('end','행사 종료',input.foodEndTime??event.end)+'</div>'+
        '<div class="field-row three fi-payment-terms">'+field('headcount','행사 인원',input.people??it?.headcount,'number','min="1" max="999"')+field('reservation_fee','예약금 약정액 (원)',newDraft?.reservation_fee??event.reservation_fee,'number','min="0" step="1"')+field('balance_due','잔금 납부일',newDraft?.balance_due??event.balance_due,'date')+'</div>'+
        (!booking&&it?selectStatus():'')+
        '<div class="f"><label for="fi-message">고객 요청</label><textarea class="textarea" id="fi-message" name="message" maxlength="2000">'+esc(data.message||input.note||'')+'</textarea></div>'+
        '<div class="f"><label for="fi-memo">운영 메모</label><textarea class="textarea" id="fi-memo" name="memo" maxlength="2000">'+esc(newDraft?.memo||it?.memo||'')+'</textarea></div>'+
        (quote?'<p class="small muted">적용할 견적 '+esc(quote.quote_no)+' · '+esc(won(quote.total))+' (부가세 포함)</p>'+
          (quote.data.input.extras||[]).map(function(row){return kv(foodLabels[row.kind],esc([foodQuoteDetails(row)[0][1],foodQuoteStartText(row)].filter(Boolean).join(' · ')));}).join('')+
          foodCancellationLines(quote.data.input.cancellationTerms).map(function(row){return kv(row[0],esc(row[1]));}).join(''):
          event.quote_no?'<p class="small muted">적용된 견적 '+esc(event.quote_no)+'</p>':
          !chosen?'<p class="small muted">식음료 견적을 저장하면 이 문의에서 예약을 확정할 수 있습니다.</p>':'')+
        '<div class="q-btns">'+(it||!quote?'<button type="submit" class="btn '+(quote?'btn-primary':'btn-light')+'" name="save">'+(quote?'이 문의에 견적 적용':it?'저장':'문의 등록')+'</button>':'')+
        (!booking&&chosen?'<button type="submit" class="btn btn-primary" name="confirm">'+(quote&&!it?'새 문의 등록 및 예약 확정':'예약 확정')+'</button>':'')+
        (quote&&!it?'<button type="button" class="btn btn-light" id="fi-target-back">기존 문의 선택으로 돌아가기</button>':'')+'</div><p class="form-note" id="fi-error" hidden></p></form>':'')+
      (plan?.rows.length?overview.render(plan):'')+
      '<div class="dr-sec"><h3>견적 이력</h3>'+
        (plan?.rows.length?'':Object.keys(foodLabels).map(function(kind){
          var value=data[kind];
          return value?kv(foodLabels[kind],esc([value.summary||value.courseName||value.course_name||'구성 저장됨',value.status!=='cancelled'?window.MEGASPOT_FOOD_TIME.label(kind)+' '+(value.meal_time||'미정'):''].filter(Boolean).join(' · '))):'';
        }).join(''))+
        (it&&editable?serviceChips({kind:booking?'booking':'pending',code:booking?.booking_code,ref:it.ref,status:it.status,services:Object.keys(foodLabels).filter(function(kind){
          return data[kind]&&!data[kind].removed;
        }).map(function(kind){
          var service=data[kind];
          return {kind:kind,status:service.status||'pending',meal_time:service.meal_time};
        })}):'')+
        (!booking?changeQuote:'')+
        (rows.length?rows.map(usedQuote).join(''):'<p class="small muted">저장한 견적이 없습니다.</p>')+
        (it&&editable&&booking&&!quote?'<button type="button" class="btn btn-light btn-sm" id="fi-new-quote">이 문의로 견적 만들기</button>':'')+'</div>'+
      (it?'<details class="dr-sec"><summary>변경 기록</summary>'+(result.log||[]).map(logLine).join('')+'</details>':'')+
      (archived?'<div class="dr-sec dr-deleted"><div><b>삭제된 기록입니다.</b><small>삭제 전 상태 '+esc(data.deleted_from||'')+'</small></div><button type="button" class="btn btn-primary btn-sm" id="fi-restore">'+(booking?'예약 복원':'문의 복원')+'</button></div>':
        it&&(!booking||['cancelled','completed'].includes(booking.status))?'<div class="dr-sec">'+foodDeleteButton(it.ref,booking?.booking_code)+'</div>':'')+'</div>';
    if(plan?.rows.length)bindPlanCopy(plan);
    var restore=$('#fi-restore');
    if(restore)restore.onclick=function(){
      restore.disabled=true;
      A('/inquiries/'+encodeURIComponent(it.ref)+'/restore',{method:'POST'}).then(function(){refreshLists();if(!$('#view-calendar').hidden)loadCalendar();openInquiry(it.ref);M.toast('삭제하기 전 상태로 복원했습니다.');})
        .catch(function(e){if(!guard(e))M.toast(e.message);}).finally(function(){restore.disabled=false;});
    };
    var targetBack=$('#fi-target-back');
    if(targetBack)targetBack.onclick=function(){renderFoodQuoteTarget(quote,newDraft);};
    var form=$('#'+formId), requestId=crypto.randomUUID();
    if(form)form.addEventListener('submit',function(e){
      e.preventDefault(); if(!form.reportValidity()||form.dataset.busy)return;
      var d=Object.fromEntries(new FormData(form)),confirming=e.submitter?.name==='confirm';
      Object.assign(d,{confirm:confirming,request_id:requestId,version:event.version});
      if(quote||confirming)d.quote_no=chosen;
      if(quote&&!it&&newDraft)d.allow_new=true;
      form.dataset.busy='1';form.querySelectorAll('button').forEach(function(button){button.disabled=true;});
      A('/food-inquiries'+(it?'/'+encodeURIComponent(it.ref):''),{method:it?'PUT':'POST',body:d}).then(function(r){
        M.toast(confirming?'식음료 예약을 확정했습니다.':'식음료 문의·예약을 저장했습니다.');
        if(quote&&Q.foodOnly&&Q.quoteNo===quote.quote_no){Q.foodInquiryRef=r.ref;renderLink();calc();}
        refreshLists();if(!$('#view-calendar').hidden)loadCalendar();if(!$('#view-quote').hidden)loadRecentQuotes();openInquiry(r.ref);
      }).catch(function(error){
        if(error.code==='FOOD_EXISTING_INQUIRY'&&quote&&!it){renderFoodQuoteTarget(quote,d);return;}
        if(!guard(error))note($('#fi-error'),error.message);
      }).finally(function(){
        delete form.dataset.busy;form.querySelectorAll('button').forEach(function(button){button.disabled=false;});
      });
    });
    $$('#dr-body [data-fi-quote]').forEach(function(b){ b.addEventListener('click',function(){
      var q=rows.find(function(x){return x.quote_no===b.dataset.fiQuote;});
      if(drawerDirty['adm-drawer']&&!confirm('저장하지 않은 문의 변경을 닫고 견적을 열까요?'))return;
      if(loadSavedQuote(q,null)===true){closeDrawer($('#adm-drawer'),true);go('quote');}
    });});
    var editQuoteButton=$('#fi-edit-quote');
    if(editQuoteButton)editQuoteButton.onclick=function(){
      if(drawerDirty['adm-drawer']&&!confirm('저장하지 않은 문의 변경을 닫고 구성을 변경할까요?'))return;
      if(!loadSavedQuote(applied,null))return;
      Object.assign(Q,{customer:it.name||'',phone:it.phone||'',email:it.email||'',date:it.event_date||'',people:it.headcount,
        location:event.location||'',foodStartTime:event.start||'',foodEndTime:event.end||''});
      fillForm();calc();closeDrawer($('#adm-drawer'),true);go('quote');
      $('#q-food-heading').setAttribute('tabindex','-1');$('#q-food-heading').focus();
    };
    var newQuoteButton=$('#fi-new-quote');
    if(newQuoteButton)newQuoteButton.onclick=function(){
      if(drawerDirty['adm-drawer']&&!confirm('저장하지 않은 문의 변경을 닫고 견적을 만들까요?'))return;
      if(!newQuote(true))return;
      Object.assign(Q,{foodInquiryRef:it.ref,customer:it.name||'',phone:it.phone||'',email:it.email||'',date:it.event_date||'',
        location:event.location||'',foodStartTime:event.start||'',foodEndTime:event.end||'',people:it.headcount,note:data.message||''});
      fillForm();calc();closeDrawer($('#adm-drawer'),true);go('quote');
    };
    if(booking){
      var cancel=$('#dr-body [data-food-cancel]'),complete=$('#dr-body [data-food-complete]'),reconfirm=$('#dr-body [data-food-reconfirm]');
      if(reconfirm)reconfirm.onclick=function(){
        if(!confirm('기존 행사 조건과 실제 수납·환불 내역으로 재확정할까요?'))return;
        reconfirm.disabled=true;
        var path='/bookings/'+encodeURIComponent(booking.booking_code)+'/reconfirm';
        A(path).then(function(r){return A(path,{method:'POST',body:{request_id:crypto.randomUUID(),expected_revision:r.settlement.revision}});})
          .then(function(){refreshLists();if(!$('#view-calendar').hidden)loadCalendar();openInquiry(it.ref);})
          .catch(function(e){if(!guard(e))M.toast(e.message);}).finally(function(){reconfirm.disabled=false;});
      };
      if(cancel)cancel.onclick=function(){window.dispatchEvent(new CustomEvent('admin-cancellation-open',{detail:{codes:[booking.booking_code]}}));};
      if(complete)complete.onclick=function(){
        if(!confirm('이 식음료 예약을 이용 완료로 처리할까요?'))return;
        A('/bookings/'+encodeURIComponent(booking.booking_code),{method:'PATCH',body:{status:'completed'}}).then(function(){refreshLists();if(!$('#view-calendar').hidden)loadCalendar();openInquiry(it.ref);}).catch(function(e){if(!guard(e))M.toast(e.message);});
      };
    }
  }

  function renderDetail(){
    var it=cur.item, d=it.data||{}, ch=cur.checks||{};
    if(it.space_id==='food-only'){renderFoodInquiry(cur);return;}
    var calculation=window.MEGASPOT_QUOTE_CALCULATION?window.MEGASPOT_QUOTE_CALCULATION.inquiry(it,cur.quotes||[]):{text:d.estimate||'',admin:d.source==='admin'||!!d.estimate_admin,customerOriginal:d.estimate_customer||''};
    var previousEstimate=d.estimate_before_requote;
    var snapshot=(cur.quotes||[]).find(function(q){return q.quote_no===d.quote_no;});
    var sentQuote=snapshot||(cur.quotes||[])[0];
    var overview=window.MEGASPOT_INQUIRY_OVERVIEW;
    var plan=overview&&inquiryOverviewModel(it,d,sentQuote,snapshot);
    var time=timeText(d,' – ');
    var needs=(d.needs||[]).join(', ');
    $('#dr-title').textContent=it.ref+' · '+(d.name||it.name||'');
    var tel=(d.phone||it.phone||'').replace(/[^0-9+]/g,'');
    var pending=cur.inquiry_settlement,venuePaymentRows=pending&&pending.received>0?foodSettlementRows(pending,['취소·환불','대기 취소'].includes(it.status)):[];
    if(pending?.reservation_fee>0)venuePaymentRows.unshift(['예약금 약정액',pending.reservation_fee]);
    var activeBookings=(cur.bookings||[]).filter(function(b){return b.status!=='cancelled';});
    var depositRecord=activeBookings.length===1?activeBookings[0].settlement:pending;
    var depositFee=depositRecord?.venue_reservation_fee??depositRecord?.reservation_fee;
    var waitCancelable=['문의 접수','조건 확인','견적 발송','결제 대기'].includes(it.status)&&it.space_id!=='food-only'&&!(cur.bookings||[]).some(function(b){ return b.status!=='cancelled'; });
    var depositStatus=depositFee>0?(depositRecord.net>=depositFee?'완료':depositRecord.net>0?'일부 입금':'입금 전'):'';

    $('#dr-body').innerHTML=
      (it.status===DELETED?'<div class="dr-deleted"><div><b>삭제된 문의입니다.</b> 목록과 집계에서 제외된 기록입니다.<small>삭제 '+esc(String(d.deleted_at||it.updated_at||'').slice(0,16))+(d.deleted_from?' · 삭제 전 상태 '+esc(d.deleted_from):'')+'</small></div><div class="row" style="gap:6px"><button class="btn btn-primary btn-sm" type="button" id="dr-restore">복원</button></div></div>':'')
      +'<div class="dr-top">'+(it.status===DELETED?stBadge(it.status):'<select class="select" id="dr-status"'+(it.status==='대기 취소'?' disabled title="일자별 예약에서 대기를 복원할 수 있습니다."':'')+'>'+STATUSES.map(function(s){ return '<option'+(s===it.status?' selected':'')+(s==='대기 취소'&&!waitCancelable?' disabled':'')+'>'+s+'</option>'; }).join('')+'</select>')
      +'<span class="small muted"><b class="dr-space">'+esc(spaceName(it.space_id||d.space_id||DEFAULT_SPACE))+'</b> · 접수 '+esc(String(it.created_at||'').slice(0,16))+(d.member_id?' · 회원 '+esc(d.member_email||''):'')+'</span></div>'
      +(plan?overview.render(plan):'')
      +(venuePaymentRows.length?'<div class="dr-sec"><h3>이용료 수납·환불</h3>'+venuePaymentRows.map(function(row){return kv(row[0],esc(foodSettlementValue(row[1])));}).join('')+'</div>':'')
      +'<div class="dr-ch"><label for="dr-ch">문의 경로</label><select class="select" id="dr-ch">'+chOptions(d.channel||'web')+'</select><input class="input" id="dr-ch-note" maxlength="40" value="'+esc(d.channel_note||'')+'" placeholder="'+((d.channel||'web')==='other'?'기타 경로 (선택)':'세부 경로 (선택)')+'"'+(['other','sns'].indexOf(d.channel||'web')>=0?'':' hidden')+'><button class="btn btn-light btn-xs" type="button" id="dr-ch-save" hidden>경로 저장</button>'
      +((d.channel||'web')==='web'&&d.came_from?'<span class="dr-came">유입: <b>'+esc(d.came_from.label||'')+'</b>'+(d.came_from.host?' <small>('+esc(d.came_from.host)+')</small>':'')+(d.came_from.utm_campaign?' <small>캠페인 '+esc(d.came_from.utm_campaign)+'</small>':'')+(d.came_from.tag?' <small>배너 '+esc(d.came_from.tag)+'</small>':'')+(d.came_from.landing?' <small>첫 페이지 '+esc(d.came_from.landing)+'</small>':'')+'</span>':'')+'</div>'
      +'<div class="dr-wait" id="dr-wait" role="status"'+(cur.wait?'':' hidden')+'>'+detailWaitMarkup(cur.wait,cur.waitPeriod=inquiryPeriod(d,it.event_date))+'</div>'
      +(famAsk(d)?'<div class="dr-fam"><span class="ch-tag">함께 알아보기</span> <b>'+esc(famAsk(d))+'</b> <small class="muted">고객이 같은 날 함께 쓰고 싶다고 체크했습니다. 해당 공간 일정을 확인해 함께 안내해 주세요.</small></div>':'')
      +'<div class="dr-actions"><button class="btn btn-primary btn-sm" type="button" id="dr-quote">현재 요금으로 견적 계산 →</button>'+((sentQuote&&sentQuote.data&&sentQuote.data.input)?'<button class="btn btn-light btn-sm" type="button" id="dr-saved-quote">저장한 견적 보기</button>':'')+'<button class="btn btn-light btn-sm" type="button" data-payment-editor="inquiry/'+esc(it.ref)+'">예약금·입금 상태</button><button class="btn btn-light btn-sm" type="button" data-inquiry-settlement="'+esc(it.ref)+'">수납·환불 기록 관리</button><button class="btn btn-light btn-sm" type="button" id="dr-cat">출장뷔페 계산</button><button class="btn btn-light btn-sm" type="button" id="dr-reception">테이블 케이터링 계산</button><button class="btn btn-light btn-sm" type="button" id="dr-cocktail">칵테일 계산·변경</button>'
      +(tel?'<a class="btn btn-light btn-sm" href="tel:'+esc(tel)+'">전화</a><a class="btn btn-light btn-sm" href="sms:'+esc(tel)+'">문자</a>':'')
      +((d.email||it.email)?'<a class="btn btn-light btn-sm" href="mailto:'+esc(d.email||it.email)+'?subject='+encodeURIComponent('['+spaceName(spaceOk(it.space_id))+'] 문의 '+it.ref+' 안내')+'">이메일</a>':'')
      +((it.status===DELETED||it.status==='대기 취소'||(cur.bookings||[]).some(function(b){ return b.status!=='cancelled'; }))?'':'<button class="btn btn-light btn-sm btn-ok" type="button" id="dr-book">예약 확정</button>')
      +'<button class="btn btn-light btn-sm" type="button" id="dr-edit">내용 수정</button><button class="btn btn-light btn-sm" type="button" id="dr-copy">복사해서 새 문의 만들기</button></div>'
      +'<div class="dr-sec"><h3>고객</h3>'+kv('이름·소속',esc(d.name||it.name||''))+kv('연락처 1',esc(d.phone||it.phone||''))+kv('연락처 2',esc(d.phone2||''))+kv('이메일',esc(d.email||it.email||''))+kv('선호 연락',esc({kakao:'카카오톡',phone:'전화',sms:'문자',email:'이메일'}[d.contact_pref]||d.contact_pref||''))+kv('회사·단체',esc(d.org||''))+'</div>'
      +(d.reserve?'<div class="notice" style="margin-bottom:12px"><div><b>홈페이지에서 구성을 선택하고 예약을 신청한 건입니다.</b> 상단의 공간·식음료 견적 요약을 확인해 최종 금액과 결제 방법을 안내해 주세요. 입금·결제가 끝나면 \'예약 확정\'을 눌러 주세요.</div></div>':'')
      +'<div class="dr-sec"><h3>행사 조건</h3>'+kv('구분',d.reserve?'<b>예약 신청</b>':'문의')+kv('유형',esc(TYPE[d.inquiry_type]||'행사 대관'))+kv('목적',esc(PUR[d.purpose]||d.purpose||''))+kv('이용일',esc(d.date?kd(d.date):'')+(d.multiday&&d.multiday.to?' – '+esc(kd(d.multiday.to))+' <span class="tag">연속 대관 '+esc((d.multiday.days||[]).length)+'일 · 달력 가예약</span>':'')+(d.date_alt?' <small>(대체 '+esc(kd(d.date_alt))+')</small>':''))+kv('시간',esc(periodTimes(d)||time))+kv('준비 입장·퇴장',esc([d.t_setup,d.t_out].filter(Boolean).join(' / ')))+kv('인원',esc(d.headcount?d.headcount+'명':''))+kv('배치',esc(d.layout||''))+kv('필요한 것',esc(needs))+kv('음식·연출',esc(d.food_fx||''))+kv('예산',esc(d.budget||''))+kv('반복 일정',esc([d.repeat_cycle,d.repeat_period,d.repeat_days].filter(Boolean).join(' · ')))+kv('서류',esc((d.docs||[]).join(', ')))+kv('제휴 형태',esc(d.partner_kind||''))+kv('선택 옵션',esc(optText(d.options)))+kv('기타 옵션',esc((d.option_extras||[]).map(function(x){ return x.label+' '+won(x.amount); }).join(', ')))+kv('식음료 요청',esc(foodRequestText(d.food_request)))
      +(d.message?'<div class="dr-msg">'+esc(d.message)+'</div>':'')+'</div>'
      +visitSection(it, d)
      +amountSection(it, d)
      +(calculation.text?'<details class="dr-sec" id="dr-calculation"><summary><h3 style="display:inline">'+(calculation.admin?'요금표 계산 내역':'고객이 보낸 예상 금액')+'</h3></summary><button class="btn btn-light btn-sm mt-1" type="button" id="dr-calculation-copy">계산 내역 복사하기</button><pre class="dr-pre">'+esc(calculation.text)+'</pre></details>':'')
      +(calculation.customerOriginal?'<details class="dr-sec"><summary><h3 style="display:inline">고객이 처음 보낸 예상 금액</h3></summary><pre class="dr-pre">'+esc(calculation.customerOriginal)+'</pre></details>':'')
      +(previousEstimate?'<details class="dr-sec"><summary><h3 style="display:inline">이전 요금 안내</h3>'+(previousEstimate.total!=null?' <b>'+esc(won(previousEstimate.total))+'</b>':'')+'</summary>'+(previousEstimate.text?'<pre class="dr-pre">'+esc(previousEstimate.text)+'</pre>':'')+'</details>':'')
      +'<div class="dr-sec"><h3>진행 체크리스트</h3><div class="dr-checks">'+CHECKS.map(function(c){ if(c[0]==='deposit_paid'&&depositStatus)return '<span class="chk">예약금 입금 확인 · '+depositStatus+' (자동)</span>'; var v=ch[c[0]]; return '<label class="chk"><input type="checkbox" data-chk="'+c[0]+'"'+(v?' checked':'')+'> '+esc(c[0]==='guide_sent'&&(cur.bookings||[]).filter(function(b){return b.status!=='cancelled';}).length>1?'연결된 예약 전체 현장 안내 확인':c[1])+(v&&typeof v==='string'?' <small>'+esc(v.slice(5,16))+'</small>':'')+'</label>'; }).join('')+'</div></div>'
      +'<div class="dr-sec"><h3>저장한 견적</h3>'+((cur.quotes||[]).length?cur.quotes.map(function(q){ return '<div class="dr-quote"><div><b>'+esc(q.quote_no)+'</b> <span class="small muted">'+esc(String(q.created_at).slice(0,16))+'</span></div><b>'+esc(won(q.total))+'</b><button class="btn btn-light btn-sm" type="button" data-openq="'+esc(q.quote_no)+'">열기</button></div>'; }).join(''):'<p class="small muted">아직 저장한 견적이 없습니다.</p>')+'</div>'
      +((cur.bookings||[]).length?'<div class="dr-sec"><h3>연결된 예약</h3>'+cur.bookings.map(function(b){ return '<div class="dr-bk"><span class="small">'+esc(b.booking_code)+' · '+esc(kd(b.date))+' · '+esc({confirmed:'예약 확정',completed:'이용 완료',payment_review:'결제 완료 · 일정 확인 필요',cancelled:'취소'}[b.status]||b.status)+'</span>'+(b.status==='payment_review'?'<span class="small">예약 목록의 일정 확인 필요 항목에서 검토해 주세요.</span>':'')+(b.space_id==='food-only'?(b.status==='confirmed'?guideControl(b.booking_code,b.guide_status):'')+settlementSummary(b)+payoutBookingButton(b.booking_code)+(['confirmed','completed'].includes(b.status)?cdBtn(b.booking_code, b.confirm_issued, 'btn-sm',true):''):settlementSummary(b,true)+bookingActions(b,{act:'drawer',money:true}))+'</div>'; }).join('')+'</div>':'')
      +'<div class="dr-sec"><h3>운영 메모</h3><textarea class="textarea" id="dr-memo" style="min-height:90px" placeholder="통화 내용, 확정 금액, 특이사항">'+esc(it.memo||'')+'</textarea><button class="btn btn-light btn-sm mt-1" type="button" id="dr-memo-save">메모 저장</button></div>'
      +'<details class="dr-sec"><summary><h3 style="display:inline">문의 원문 · 변경 기록</h3></summary><pre class="dr-pre">'+esc(d.summary||'')+'</pre>'+((cur.log||[]).map(logLine).join(''))+'</details>'
      +(it.status===DELETED?'<div class="form-note" id="dr-del-msg" hidden></div>':'<div class="dr-sec dr-danger"><h3>문의 삭제</h3><p class="tiny muted">테스트·중복·스팸 문의를 목록에서 제외합니다. 확정 예약이 걸린 문의는 예약을 먼저 취소해야 합니다.</p><button class="btn btn-danger btn-sm" type="button" id="dr-del">이 문의 삭제</button><div class="form-note" id="dr-del-msg" hidden></div></div>');
    function chSave(){ var ch=$('#dr-ch').value, nt=$('#dr-ch-note').value.trim();
      A('/inquiries/'+it.ref,{method:'PATCH', body:{channel:ch, channel_note:(ch==='other'||ch==='sns')?nt:''}}).then(function(){ d.channel=ch; d.channel_note=(ch==='other'||ch==='sns')?nt:''; $('#dr-ch-save').hidden=true; M.toast('문의 경로를 "'+chLabel(ch, d.channel_note)+'"(으)로 저장했습니다.'); refreshLists(); }).catch(function(e){ if(!guard(e)) M.toast(e.message); }); }
    $('#dr-ch').addEventListener('change', function(){ var ch=this.value, note=$('#dr-ch-note'); note.hidden=!(ch==='other'||ch==='sns'); note.placeholder=ch==='other'?'기타 경로 (선택, 예: 지인 소개)':'세부 경로 (예: 인스타그램)'; chSave(); });
    $('#dr-ch-note').addEventListener('input', function(){ $('#dr-ch-save').hidden=false; });
    $('#dr-ch-note').addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); chSave(); } });
    $('#dr-ch-save').addEventListener('click', chSave);
    var drSt=$('#dr-status'); if(drSt) drSt.addEventListener('change', function(){ var v=this.value;
      if(v==='예약 확정' && !(cur.bookings||[]).some(function(b){ return b.status!=='cancelled'; })){ this.value=it.status; openConfirm(confirmFromInquiry()); return; }
      var select=this; select.disabled=true;
      if(v==='대기 취소'){
        if(!confirm('이 문의의 예약 대기를 취소할까요? 문의·견적·메모는 회색 기록으로 남습니다.')){select.value=it.status;select.disabled=false;return;}
        A('/inquiries/'+encodeURIComponent(it.ref)+'/wait-cancel',{method:'POST'}).then(function(){
          it.status=v; M.toast('대기를 취소했습니다. 기록은 그대로 남아 있습니다.'); refreshLists();
          if(cur&&cur.item===it&&!$('#adm-drawer').hidden)openInquiry(it.ref);
        }).catch(function(e){ select.value=it.status; select.disabled=false; if(!guard(e)) M.toast(e.message); });
        return;
      }
      if(v==='취소·환불'&&(cur.bookings||[]).some(function(b){return b.status!=='cancelled';})){select.value=it.status;select.disabled=false;window.dispatchEvent(new CustomEvent('admin-cancellation-open',{detail:{codes:cur.bookings.filter(function(b){return b.status!=='cancelled';}).map(function(b){return b.booking_code;})}}));return;}
      A('/inquiries/'+it.ref,{method:'PATCH', body:{status:v}}).then(function(r){
        it.status=v;
        if(cur&&cur.item===it&&!$('#adm-drawer').hidden){
          (cur.bookings||[]).forEach(function(b){ b.status={'예약 확정':'confirmed','이용 완료':'completed','취소·환불':'cancelled'}[v]||b.status; });
          cur.wait=r.wait||null;
          var waitBox=$('#dr-wait');
          waitBox.innerHTML=detailWaitMarkup(cur.wait,cur.waitPeriod); waitBox.hidden=!cur.wait;
        }
        M.toast('상태를 "'+v+'"(으)로 바꿨습니다. 연결 예약에도 반영했습니다.'); refreshLists();
      }).catch(function(e){ select.value=it.status; if(!guard(e)) M.toast(e.message); }).finally(function(){ select.disabled=false; }); });
    $('#dr-amt-save').addEventListener('click', function(){
      var button=this, value=$('#dr-amt').value.trim(), amountNote=$('#dr-amt-note').value.trim();
      button.disabled=true;
      A('/inquiries/'+encodeURIComponent(it.ref),{method:'PATCH',body:{total:value===''?null:Number(value),amount_note:amountNote}}).then(function(result){
        if(button.isConnected&&!$('#adm-drawer').hidden){drawerDirty['adm-drawer']=false;openInquiry(it.ref);}
        refreshLists();
        if(!$('#view-calendar').hidden)loadCalendar();
        M.toast(result.total==null?'공간 금액을 미정으로 저장했습니다.':'공간 금액을 저장했습니다. 현재 예약·견적 합계 '+won(result.total));
      }).catch(function(e){if(!guard(e))M.toast(e.message);}).finally(function(){button.disabled=false;});
    });
    var dva=$('#dr-visit-add'); if(dva) dva.addEventListener('click', function(){ var w=d.visit_wish||{}; openVisit({ inquiry_ref:it.ref, name:d.name||it.name||'', phone:d.phone||it.phone||'', space_id:spaceOk(it.space_id||d.space_id), date:w.date||'', time:w.time||'', people:w.people||'' }); });
    $$('#dr-body [data-dvid]').forEach(function(b){ b.addEventListener('click', function(){ var v=(cur.visits||[]).filter(function(x){ return String(x.id)===b.dataset.dvid; })[0]; if(v) openVisit(v); }); });
    var calculationCopy=$('#dr-calculation-copy');
    if(calculationCopy) calculationCopy.addEventListener('click',function(){cdCopy(calculation.text,'계산 내역을 복사했습니다.');});
    $('#dr-memo-save').addEventListener('click', function(){ var v=$('#dr-memo').value; A('/inquiries/'+it.ref,{method:'PATCH', body:{memo:v}}).then(function(){ it.memo=v; drawerDirty['adm-drawer']=false; refreshLists(); M.toast('메모를 저장했습니다.'); }).catch(function(e){ if(!guard(e)) M.toast(e.message); }); });
    $$('#dr-body [data-chk]').forEach(function(cb){ cb.addEventListener('change', function(){ var o={}, controls=$$('#dr-body [data-chk]'), previous=!!(cur.checks||{})[cb.dataset.chk]; controls.forEach(function(x){ o[x.dataset.chk]=x.checked; x.disabled=true; }); A('/inquiries/'+it.ref+'/checks',{method:'PUT', body:{checks:o,changed_check:cb.dataset.chk}}).then(function(r){ cur.checks=r.checks; M.toast('체크리스트를 저장했습니다.'); if(!$('#view-resv').hidden) loadResv(); if(!$('#view-bookings').hidden) loadBookings(); }).catch(function(e){ cb.checked=previous; if(!guard(e)) M.toast(e.message); }).finally(function(){ controls.forEach(function(x){ x.disabled=false; }); }); }); });
    $('#dr-quote').addEventListener('click', function(){ if(cur.item&&cur.item.data&&cur.item.data.multiday&&window.MEGASPOT_MULTIDAY_UI){ if(!closeDrawer($('#adm-drawer'))) return; window.MEGASPOT_MULTIDAY_UI.openInquiry(cur.item.ref); return; } if(!quoteFromInquiry(cur.item)) return; if(!closeDrawer($('#adm-drawer'))) return; go('quote'); });
    var previousQuoteButton=$('#dr-saved-quote');
    if(previousQuoteButton)previousQuoteButton.addEventListener('click',function(){
      if(!openInquiryQuoteOriginal(sentQuote,it.ref))return;
      if(!closeDrawer($('#adm-drawer')))return;
      go('quote');
    });
    $$('#dr-body [data-food-remove]').forEach(function(button){button.addEventListener('click',function(){
      var kind=button.dataset.foodRemove,names={catering:'출장뷔페',reception:'케이터링',cocktail:'칵테일'};
      if(!names[kind]||!confirm(names[kind]+' 구성을 삭제할까요?\n견적 요약·계산기에서 제외하고, 견적에 포함됐던 금액만 예약 금액에서 차감합니다. 수납·환불 기록은 유지되며 변경된 확정서는 다시 발급해야 합니다.'))return;
      var body={reception_revision:Number(d.reception_revision)||0};body[kind]=null;
      $$('#dr-body [data-food-remove]').forEach(function(b){b.disabled=true;});
      A('/inquiries/'+encodeURIComponent(it.ref),{method:'PATCH',body:body}).then(function(){
        M.toast(names[kind]+' 구성을 삭제했습니다.');window.dispatchEvent(new CustomEvent('admin-food-saved',{detail:{ref:it.ref}}));openInquiry(it.ref);refreshLists();
      }).catch(function(e){if(!guard(e))M.toast(e.message);$$('#dr-body [data-food-remove]').forEach(function(b){b.disabled=false;});});
    });});
    var receptionQuote=$('#dr-body [data-food-quote="reception"]');
    if(receptionQuote)receptionQuote.addEventListener('click',function(){
      if(quoteSaving||!closeDrawer($('#adm-drawer')))return;
      if(!quoteFromInquiry(it,sentQuote,false)){openDrawer('#adm-drawer');receptionQuote.focus();return;}
      Q=window.MEGASPOT_RECEPTION_CALC.syncQuote(Q,d,true);
      invalidateQuote();fillForm();$('#q-mark').checked=false;go('quote');
      note($('#q-msg'),'케이터링을 이 문의의 견적에 넣었습니다. 합계를 확인한 뒤 견적 저장을 누르면 문의관리와 예약현황에 반영됩니다.',true);
    });
    if(plan)bindPlanCopy(plan);
    var ctGo=function(){ if(!closeDrawer($('#adm-drawer'))) return; ctFromInquiry(cur.item, cur.catering_order, cur.bookings); go('catering'); };
    $('#dr-cat').addEventListener('click', ctGo); var dcg=$('#dr-cat-go'); if(dcg) dcg.addEventListener('click', ctGo);
    $('#dr-cocktail').addEventListener('click',function(){var ref=cur.item.ref;if(!closeDrawer($('#adm-drawer')))return;window.MEGASPOT_ADMIN.openCocktail(ref);});
    $('#dr-reception').addEventListener('click',function(){ var ref=cur.item.ref; if(!closeDrawer($('#adm-drawer'))) return; if(window.MEGASPOT_ADMIN.openReception) window.MEGASPOT_ADMIN.openReception(ref); });
    var db=$('#dr-book'); if(db) db.addEventListener('click', function(){ openConfirm(confirmFromInquiry()); });
    $('#dr-wait').addEventListener('click',function(e){
      if(!e.target.closest('#dr-wait-go')||!cur.wait||!closeDrawer($('#adm-drawer'))) return;
      if(window.MEGASPOT_RESERVATION_PERIOD)window.MEGASPOT_RESERVATION_PERIOD.set('',true);RS.range='custom'; $('#rs-from').value=cur.wait.date; $('#rs-to').value=cur.wait.date;
      $$('#view-resv [data-range]').forEach(function(b){ b.classList.remove('on'); });
      go('resv');
    });
    $('#dr-edit').addEventListener('click', function(){ openEdit(cur.item); });
    $('#dr-copy').addEventListener('click', function(){ openEdit(copyInquiryDraft(cur.item, (cur.quotes||[])[0]), true); });
    var dDel=$('#dr-del'); if(dDel) dDel.addEventListener('click', function(){
      var name=d.name||it.name||'';
      confirmInquiryDeletion(it.ref,'문의 '+it.ref+(name?' · '+name:''));
    });
    var dRe=$('#dr-restore'); if(dRe) dRe.addEventListener('click', function(){
      var btn=this; btn.disabled=true;
      A('/inquiries/'+encodeURIComponent(it.ref)+'/restore',{method:'POST'}).then(function(r){ M.toast('문의 '+it.ref+'을(를) 복원했습니다 · 상태 "'+(r.status||'문의 접수')+'"'); openInquiry(it.ref); refreshLists(); })
      .catch(function(e){ if(!guard(e)){ note($('#dr-del-msg'), e.message); } }).finally(function(){ btn.disabled=false; });
    });
    $$('#dr-body [data-openq]').forEach(function(b){ b.addEventListener('click', function(){ var q=(cur.quotes||[]).filter(function(x){ return x.quote_no===b.dataset.openq; })[0]; if(q){ if(q.data&&q.data.multiday&&window.MEGASPOT_MULTIDAY_UI){ closeDrawer($('#adm-drawer')); window.MEGASPOT_MULTIDAY_UI.openQuote(q); return; } loadSavedQuote(q, cur.item.ref); closeDrawer($('#adm-drawer')); go('quote'); } }); });
  }
  function bindPlanCopy(model){
    var overview=window.MEGASPOT_INQUIRY_OVERVIEW, body=$('#dr-body');
    var fallback=$('#dr-plan-copy-fallback',body),field=$('#dr-plan-copy-text',body);
    $$('#dr-body #dr-plan-copy, #dr-body [data-breakdown-copy]').forEach(function(button){
      button.addEventListener('click',function(){
        var kind=button.dataset.breakdownCopy;
        var text=kind?overview.breakdownText(model,kind):overview.customerText(model);
        if(!text)return;
        M.copy(text).then(function(ok){
          if(!fallback.isConnected)return;
          fallback.hidden=ok;
          if(!ok){field.value=text;field.focus();field.select();}
          M.toast(ok?(kind?'계산 내역을 복사했습니다.':'고객 안내 내용을 복사했습니다. 카카오톡에 붙여 넣어 보내세요.'):'자동 복사가 안 됩니다. 표시된 내용을 직접 복사해 주세요.');
        });
      });
    });
  }
  function inquiryRoomAmount(it,d,lastQuote){
    var total=currentAmount(it,lastQuote);
    return total==null?null:Math.max(0,total-inquiryIncludedFoodAmount(it,d,lastQuote));
  }
  function inquiryIncludedFoodAmount(it,d,lastQuote){
    var total=currentAmount(it,lastQuote), included=0;
    var quoteTotal=lastQuote?lastQuote.total:it.quote_total;
    ['catering','reception','cocktail'].forEach(function(kind){
      var service=d[kind], amount=d['included_'+kind+'_amount'];
      if(service?.status==='cancelled'||service?.removed)return;
      // Older saved quotes could omit the buffet inclusion field.
      if(kind==='catering'&&amount==null&&total!=null&&total===quoteTotal&&Number(service?.total)>0){
        var legacy=lastQuote?((lastQuote.data||{}).extras||[]).filter(function(row){
          return row&&(row.kind==='catering'||/^출장뷔페 ·/.test(row.label||''));
        }).reduce(function(sum,row){return sum+Math.max(0,Number(row.amount)||0);},0):Number(it.legacy_quote_catering_amount)||0;
        if(legacy===Number(service.total))amount=legacy;
      }
      if(Number.isSafeInteger(Number(amount))&&Number(amount)>0)included+=Number(amount);
    });
    return included;
  }
  function inquiryListAmount(it,d){
    var amount=currentAmount(it),overview=window.MEGASPOT_INQUIRY_OVERVIEW;
    if(d.catering&&!d.catering.removed&&overview){
      var model=overview.build(it,{roomAmount:inquiryRoomAmount(it,d)});
      var buffet=model.rows[1];
      if(model.hasAmount){
        var total='<b>'+esc(won(model.total))+'</b><small>'+(model.incomplete?'계산 가능한 소계':'공간·식음료 예상 합계')+'</small>';
        if(!buffet.cancelled&&buffet.amount!=null)total+='<small>출장뷔페 '+esc(won(buffet.amount))+'</small>';
        if(amount!=null&&amount!==model.total)total+='<small>현재 견적 금액 '+esc(won(amount))+'</small>';
        return total;
      }
    }
    return amount!=null?'<b>'+esc(man(amount))+'</b><small>'+(d.amount_override?'운영자 수정 금액':'금액')+'</small>':'<small>미정</small>';
  }
  function inquiryOverviewModel(it,d,lastQuote,snapshot){
    var overview=window.MEGASPOT_INQUIRY_OVERVIEW,names=window.MEGASPOT_COCKTAIL_CALC;
    var manual=d.amount_mode==='manual'||(d.amount_override&&!d.amount_mode);
    return overview.build(it,{
      editable:['삭제됨','대기 취소','취소·환불'].indexOf(it.status)<0, inquiryRef:it.ref,
      savedAmount:currentAmount(it,lastQuote), roomAmount:inquiryRoomAmount(it,d,lastQuote),
      roomQuote:d.amount_mode==='quote'?snapshot?.data:null, roomCalculation:manual?'':d.estimate,
      spaceName:d.listing&&d.listing.name?d.listing.name:spaceName(it.space_id||d.space_id||DEFAULT_SPACE),
      conditions:(inquiryPeriod(d,it.event_date)?(function(p){return [periodText(p.from,p.to)+' · 연속 대관 '+periodDays(p.from,p.to)+'일',periodTimes(d)||'매일 '+timeText(d,' – ')];})(inquiryPeriod(d,it.event_date)):[d.date?kd(d.date):'행사일 미정',timeText(d,' – ')]).concat([d.headcount?d.headcount+'명':'',optText(d.options)]).filter(Boolean).join(' · '),
      roomNote:manual?'운영자 수정 금액 · 식음료 별도':'현재 공간 금액 기준 · 식음료 별도', cocktailNames:names?names.names:{}
    });
  }
  function amountSection(it, d){
    var lastQ=(cur.quotes||[])[0], amount=currentAmount(it,lastQ), src='';
    var roomAmount=inquiryRoomAmount(it,d,lastQ), foodAmount=inquiryIncludedFoodAmount(it,d,lastQ);
    if(amount!=null) src=d.amount_override?'운영자 설정 금액':(amount!==d.total?'예약·견적 금액':(d.source==='admin'?(d.amount_mode==='auto'?'요금표 계산':'직접 입력'):(d.amount_mode==='manual'?'운영자 수정':(d.amount_mode==='auto'?'요금표 계산 (운영자)':'고객이 확인한 예상 금액'))));
    return '<div class="dr-sec dr-amount"><h3>현재 견적 금액 관리</h3>'
      +'<div class="dr-amt-now">'+(amount!=null?'<b>'+esc(won(amount))+'</b><span class="small muted">'+esc(src)+(d.amount_note?' · '+esc(d.amount_note):'')+'</span>':'<span class="muted">아직 정하지 않았습니다.</span>')+'</div>'
      +(lastQ?'<div class="small mt-1">저장한 최신 견적 <b>'+esc(won(lastQ.total))+'</b> ('+esc(lastQ.quote_no)+')</div>':'')
      +'<div class="dr-amt-edit"><input class="input" type="number" min="0" step="1000" id="dr-amt" value="'+(roomAmount!=null?roomAmount:'')+'" placeholder="공간 금액(원)" aria-label="공간 금액(원)"><input class="input" id="dr-amt-note" maxlength="200" value="'+esc(d.amount_note||'')+'" placeholder="메모 (예: 10% 할인 확정)" aria-label="금액 메모"><button class="btn btn-light btn-sm" type="button" id="dr-amt-save">공간 금액 저장</button></div>'
      +'<p class="tiny muted">'+(foodAmount?'이미 포함된 식음료 '+esc(won(foodAmount))+'은 공간 금액을 바꿔도 예약·견적 합계에 유지됩니다. ':'입력한 금액은 공간 이용료로 저장됩니다. ')+(amount!=null?'확정 예약의 금액이 달라지면 확정서를 다시 발급해 주세요.':'')+'</p></div>';
  }
  window.addEventListener('admin-settlement-saved',function(e){
    refreshLists();
    if(!$('#view-calendar').hidden)loadCalendar();
    if(cur&&cur.item&&!$('#adm-drawer').hidden&&!drawerDirty['adm-drawer']&&
      ((cur.bookings||[]).some(function(b){return b.booking_code===e.detail.code;})||cur.item.ref===e.detail.ref))openInquiry(cur.item.ref);
  });
  window.addEventListener('admin-payment-status-saved',function(e){if(!e.detail.receipt_added){refreshLists();if(!$('#view-calendar').hidden)loadCalendar();}});
  window.addEventListener('admin-service-status-saved',function(e){
    refreshLists();if(!$('#view-calendar').hidden)loadCalendar();
    var ref=e.detail?.inquiry_ref;
    if(ref&&cur?.item?.ref===ref&&!$('#adm-drawer').hidden&&!drawerDirty['adm-drawer'])openInquiry(ref);
    var code=CDS?.booking?.code;
    if(code&&(e.detail?.target?.split('/')[1]===code||e.detail?.booking_codes?.includes(code)))cdRefreshPayment(code);
  });
  window.addEventListener('admin-deposit-method-saved',refreshLists);
  function refreshLists(){ if(!$('#view-visits').hidden) loadVisits(); if(!$('#view-inq').hidden) loadInq(); if(!$('#view-dash').hidden) loadDash(); if(!$('#view-resv').hidden) loadResv(); if(!$('#view-bookings').hidden) loadBookings(); }
  var LOGK={'inquiry.created':'접수','reserve.created':'예약 신청 접수','inquiry.updated':'상태·메모·금액 변경','inquiry.edited':'내용 수정','quote.saved':'견적 저장','booking.created':'예약 등록','inquiry.confirmed':'예약 확정 처리','inquiry.deleted':'삭제','inquiry.restored':'삭제 문의 복원','waitlist.updated':'대기 순번 변경','waitlist.cancelled':'대기 취소','waitlist.restored':'대기 복원','booking.updated':'예약 상태 변경','order.created':'주문 생성','order.paid':'결제 완료','order.updated':'주문 변경','visit.created':'현장답사 등록','catering.created':'출장뷔페 저장','catering.updated':'출장뷔페 변경','catering.status':'출장뷔페 상태 변경','catering.deleted':'출장뷔페 삭제','visit.updated':'현장답사 변경','visit.deleted':'현장답사 삭제'};
  var LOGA={admin:'관리자',customer:'고객',system:'시스템'};
  function logLine(l){
    var det={}; try{ det=JSON.parse(l.detail||'{}')||{}; }catch(e){}
    var extra='';
    if(l.kind==='inquiry.edited' && det.changed) extra=det.changed.length?' — '+det.changed.join(', '):' — 바뀐 항목 없음';
    else if(l.kind==='inquiry.updated'){ extra=[det.status?'상태 → '+det.status:'', det.memo!==undefined?'메모':'', det.total!==undefined?'금액':''].filter(Boolean).join(', '); extra=extra?' — '+extra:''; }
    return '<div class="tiny muted">'+esc(String(l.created_at).slice(0,16))+' · '+esc(LOGK[l.kind]||l.kind)+esc(extra)+' · '+esc(LOGA[l.actor]||(/^member:/.test(l.actor||'')?'회원':l.actor))+'</div>';
  }

  /* =================== 문의 직접 등록 (금액 자동 계산 · 직접 입력) =================== */
  $('#nw-purpose').innerHTML=purOptions('');
  var NW={ last:null, packageId:'' };
  function fullDayForDate(date){
    var offer=D.fullDayOffer, day=date&&E.dayInfo(date);
    return offer&&day&&E.pkgPrice(day,offer)!=null ? offer : null;
  }
  function checkedFullDay(id,date,start,end){
    var offer=id==='full-day'&&fullDayForDate(date);
    return offer&&String(start)===String(offer.start)&&String(end)===String(offer.end)?offer.id:'';
  }
  function nwHourOpts(from,to,sel,blank){ var s=blank?'<option value="">'+blank+'</option>':''; for(var h=from;h<=to;h++) s+='<option value="'+h+'"'+(String(h)===String(sel)?' selected':'')+'>'+esc(E?E.hourLabel(h):h+':00')+'</option>'; return s; }
  function nwInit(){
    if(!E||!D) return;
    var sp=$('#nw-space'); if(sp && !sp.options.length) sp.innerHTML=spaceOptions(DEFAULT_SPACE);
    useSpace(sp?sp.value:DEFAULT_SPACE);
    $('#nw-start').innerHTML=nwHourOpts(ADMIN_HOURS.from, ADMIN_HOURS.to-1, '', '미정');
    $('#nw-end').innerHTML=nwHourOpts(ADMIN_HOURS.from+1, ADMIN_HOURS.to, '', '미정');
    $('#nw-pkgs').innerHTML=D.packages.map(function(p){ return '<button type="button" class="chip" data-nwpkg="'+p.id+'">'+esc(p.label)+' '+esc(p.time)+'</button>'; }).join('');
    $('#nw-opts').innerHTML='<label class="chk"><input type="checkbox" name="regular"> 4회 이상 정기 이용 <small>별도 할인 안내</small></label>'+D.options.map(function(o){
      if(o.per==='manager') return '<div class="q-opt"><label class="chk"><input type="checkbox" data-nwopt="manager"> '+esc(o.label)+' <small>'+esc(won(o.price))+'/'+esc(o.unit)+'</small></label><span class="q-mini">인원 <input class="input" type="number" min="1" max="10" data-nwmgr="count" value="1"> 시간 <input class="input" type="number" min="1" max="24" data-nwmgr="hours" value="4"></span></div>';
      if(o.per==='table')return tableSetupFields(o,'data-nwopt',false);
      return '<label class="chk"><input type="checkbox" data-nwopt="'+o.id+'"> '+esc(o.label)+' <small>'+esc(won(o.price))+'/'+esc(o.unit)+'</small></label>';
    }).join('')
      +'<div class="nw-extra" id="nw-extra"><div class="nw-extra-head"><b>기타 옵션</b> <small class="muted">목록에 없는 항목은 내역과 금액(부가세 포함)을 직접 적어 주세요. 금액에 더해집니다.</small></div><div id="nw-extra-rows"></div><button type="button" class="btn btn-light btn-sm" id="nw-extra-add">+ 기타 항목 추가</button></div>';
    nwFoodInit();
  }
  /* ---- 식음료 요청 (등록 때 적어 두고, 메뉴·금액은 출장뷔페·케이터링·칵테일 계산에서 정합니다 · 2026-11-25) ---- */
  var NW_FOOD=[['catering','출장뷔페','뷔페·바베큐·주류'],['reception','케이터링','테이블·박스 케이터링'],['cocktail','출장 칵테일','칵테일 바·바텐더']];
  function nwFoodInit(){
    var box=$('#nw-food-box');
    if(!box){ var anchor=$('#nw-opts-box'); if(!anchor) return; anchor.insertAdjacentHTML('afterend','<details class="nw-opts nw-food" id="nw-food-box"><summary>식음료 <span class="muted">(선택)</span></summary><div class="nw-opts-body" id="nw-food"></div></details>'); box=$('#nw-food-box'); }
    $('#nw-food').innerHTML=NW_FOOD.map(function(k){ return '<div class="nw-food-row" data-nwfood="'+k[0]+'"><label class="chk"><input type="checkbox" data-nwf="on"> '+esc(k[1])+' <small>'+esc(k[2])+'</small></label>'
      +'<div class="nw-food-fields" hidden><input class="input" type="number" min="1" max="2000" inputmode="numeric" data-nwf="people" placeholder="인원"><select class="select" data-nwf="time" aria-label="'+esc(window.MEGASPOT_FOOD_TIME.label(k[0]))+'">'+window.MEGASPOT_FOOD_TIME.options('',window.MEGASPOT_FOOD_TIME.label(k[0])+' 미정')+'</select><input class="input" data-nwf="note" maxlength="200" placeholder="희망 메뉴·예산 등 메모"></div></div>'; }).join('')
      +'<label class="chk nw-food-open" hidden><input type="checkbox" id="nw-food-go" checked> 등록한 뒤 바로 식음료 계산 열기 <small>메뉴와 금액을 정해 이 문의 견적에 합칠 수 있습니다</small></label>'
      +'<p class="tiny muted">여기 적은 내용은 문의 상세의 \'식음료 요청\'에 남습니다. 금액은 출장뷔페·케이터링·칵테일 계산에서 저장할 때 견적에 더해집니다.</p>';
    box.open=false;
  }
  function nwFoodSync(){ var any=false; $$('#nw-food [data-nwfood]').forEach(function(r){ var on=r.querySelector('[data-nwf=on]').checked; r.querySelector('.nw-food-fields').hidden=!on; if(on){ any=true; var p=r.querySelector('[data-nwf=people]'); if(!p.value&&$('#nw-people').value) p.value=$('#nw-people').value; } }); var o=$('#nw-food .nw-food-open'); if(o) o.hidden=!any||!!NW.edit; }
  function nwFood(){ var o={}; $$('#nw-food [data-nwfood]').forEach(function(r){ if(!r.querySelector('[data-nwf=on]').checked) return; o[r.dataset.nwfood]={ on:true, people:r.querySelector('[data-nwf=people]').value, time:r.querySelector('[data-nwf=time]').value, note:r.querySelector('[data-nwf=note]').value.trim() }; }); return o; }
  function nwFoodSet(fr){ fr=fr||{}; var any=false; $$('#nw-food [data-nwfood]').forEach(function(r){ var x=fr[r.dataset.nwfood]; r.querySelector('[data-nwf=on]').checked=!!(x&&x.on); if(x&&x.on){ any=true; r.querySelector('[data-nwf=people]').value=x.people||''; r.querySelector('[data-nwf=time]').innerHTML=window.MEGASPOT_FOOD_TIME.options(x.time,window.MEGASPOT_FOOD_TIME.label(r.dataset.nwfood)+' 미정'); r.querySelector('[data-nwf=note]').value=x.note||''; } }); if($('#nw-food-box')) $('#nw-food-box').open=any; nwFoodSync(); }
  function nwFoodOpen(ref, fr){
    var kind=['catering','reception','cocktail'].filter(function(k){ return fr&&fr[k]; })[0]; if(!kind) return false;
    var X=window.MEGASPOT_ADMIN||{};
    if(kind==='catering'){ A('/inquiries/'+encodeURIComponent(ref)).then(function(r){ ctFromInquiry(r.item, r.catering_order, r.bookings); go('catering'); }).catch(function(e){ if(!guard(e)) M.toast(e.message); }); return true; }
    if(kind==='cocktail'&&X.openCocktail){ X.openCocktail(ref); return true; }
    if(kind==='reception'&&X.openReception){ X.openReception(ref); return true; }
    return false;
  }
  nwInit();
  function nwOptions(){ var o={}; $$('#nw-opts [data-nwopt]').forEach(function(cb){ if(!cb.checked) return; if(cb.dataset.nwopt==='manager') o.manager={ count:Math.max(1,parseInt($('#nw-opts [data-nwmgr=count]').value,10)||1), hours:Math.max(1,parseInt($('#nw-opts [data-nwmgr=hours]').value,10)||1) }; else if(cb.dataset.nwopt==='table_setup')o.table_setup={count:E.headcount($('#nw-opts [data-table-count]').value)};
    else o[cb.dataset.nwopt]=true; }); return o; }
  function nwMode(){ var r=$('#nw-form input[name=amount_mode]:checked'); return r?r.value:'auto'; }
  function nwCalc(){
    if(!E||!D) return;
    var f=$('#nw-form'), date=f.date.value, sh=f.start_h.value, eh=f.end_h.value, box=$('#nw-auto');
    useSpace(f.space_id?f.space_id.value:DEFAULT_SPACE);
    // 시작을 고르면 종료 목록을 시작 뒤로 맞춥니다
    if(sh!==''){ var cur=eh; $('#nw-end').innerHTML=nwHourOpts(+sh+1, ADMIN_HOURS.to, cur!=='' && +cur>+sh ? cur : '', '미정'); eh=$('#nw-end').value; }
    if(date) NW.packageId=checkedFullDay(NW.packageId,date,sh,eh);
    $$('#nw-pkgs [data-nwpkg]').forEach(function(b){
      var p=E.findPkg(b.dataset.nwpkg), on=!NW.packageId&&sh!==''&&eh!==''&&+sh===p.start&&+eh===p.end;
      b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on));
    });
    NW.last=null;
    if(!date || sh==='' || eh===''){ box.innerHTML='<div class="nw-auto-empty small muted">이용일과 시작·종료 시간을 고르면 요금표(성수기 포함)로 바로 계산합니다.</div>'; nwHint(); return; }
    var people=E.headcount(f.headcount.value,f.headcount.value===''&&!f.headcount.validity?.badInput?D.people.base:null);
    var q=people&&E.quote({ adminHours:true, date:date, start:+sh, end:+eh, packageId:NW.packageId, people:people, purpose:f.purpose.value, regular:f.regular?f.regular.checked:false, options:nwOptions() });
    if(!q){ box.innerHTML='<p class="small muted">자동 계산에 사용할 인원과 이용 시간을 확인해 주세요.</p>'; nwHint(); return; }
    NW.last=q;
    var rows=[];
    if(q.pkg) rows.push([q.pkg.label+' 공간료', q.pkg.time+(q.pkg.pct?' · '+q.pkg.pct+'% 할인':''), q.pkg.price]);
    else { q.time.lines.forEach(function(l){ rows.push(['공간료 · '+l.label, E.hourLabel(l.from)+'–'+E.hourLabel(l.to)+' · '+l.hours+'시간 × '+won(l.rate), l.sum]); }); if(q.surcharge) rows.push([q.peak?'성수기 포함 인원 '+q.peopleBase+'명 가산':((D.surcharge&&D.surcharge.label)||'기본 인원 가산액'), (q.peak?q.peak.label:'기준 '+q.peopleBase+'명 포함')+' · 1건당', q.surcharge]); }
    rows.push(['인원 '+q.people+'명', q.peopleExtra?'기준 '+q.peopleBase+'명 + '+q.peopleExtra+'명':'기준 '+q.peopleBase+'명 안', q.peopleFee]);
    q.options.forEach(function(o){ rows.push([o.label,o.id==='table_setup'?quoteOptionLine(o).desc:o.qty,o.amount]); });
    nwExtras().forEach(function(x){ rows.push(['기타 · '+x.label, '직접 입력', x.amount]); });
    box.innerHTML='<div class="nw-sum"><span>'+esc(spaceShort(E.space))+' · '+esc(E.kdate(q.date))+' · '+esc(q.colLabel)+' 요금 · '+esc(q.range)+'</span><b>'+esc(won(q.total+nwExtrasSum()))+'</b></div>'
      +'<table class="nw-lines">'+rows.map(function(r){ return '<tr><td>'+esc(r[0])+'<small>'+esc(r[1])+'</small></td><td>'+esc(won(r[2]))+'</td></tr>'; }).join('')+'</table>'
      +(q.warnings.length?'<p class="tiny" style="color:var(--warn)">'+esc(q.warnings.join(' · '))+'</p>':'')
      +'<p class="tiny muted">보증금 '+esc(won(q.deposit))+' 별도 · '+esc(D.vatNote)+'</p>';
    nwHint();
  }
  /* ---- 기타 옵션 (관리자가 내역·금액 직접 입력 · 2026-11-25) ---- */
  function nwExtraRow(x){ x=x||{}; return '<div class="nw-extra-row"><input class="input" data-nwx="label" maxlength="40" placeholder="내역 (예: 포토존 설치)" value="'+esc(x.label||'')+'"><input class="input" type="number" min="0" step="1000" inputmode="numeric" data-nwx="amount" placeholder="금액 (원)" value="'+(x.amount!=null&&x.amount!==''?esc(x.amount):'')+'"><button type="button" class="btn btn-light btn-sm" data-nwx-del aria-label="이 항목 지우기">✕</button></div>'; }
  function nwExtrasSet(list){ var box=$('#nw-extra-rows'); if(box) box.innerHTML=(list||[]).map(nwExtraRow).join(''); }
  function nwExtras(){ return $$('#nw-extra-rows .nw-extra-row').map(function(r){ var l=r.querySelector('[data-nwx=label]').value.trim(), a=Math.max(0,Math.round(Number(r.querySelector('[data-nwx=amount]').value)||0)); return {label:l, amount:a}; }).filter(function(x){ return x.label||x.amount; }).map(function(x){ return {label:x.label||'기타 옵션', amount:x.amount}; }); }
  function nwExtrasSum(){ return nwExtras().reduce(function(a,x){ return a+x.amount; },0); }
  function nwAdjusted(base){
    var type=$('#nw-disc-type').value, value=Math.max(0,Number($('#nw-disc-val').value)||0);
    var discount=type==='pct'?Math.round(base*Math.min(100,value)/100):type==='won'?Math.min(base,value):0;
    return {base_total:base,type:type,value:value,reason:$('#nw-disc-why').value.trim(),discount:discount,total:Math.max(0,Math.round(base-discount))};
  }
  function nwHint(){
    var h=$('#nw-total-hint'); if(!h) return; h.textContent=NW.last?'요금표 계산 금액: '+won(NW.last.total):'';
    var mode=nwMode(); $('#nw-keep-reprice').hidden=mode!=='keep'; $('#nw-reprice').disabled=!NW.last;
    var base=mode==='auto'?(NW.last?NW.last.total:null):mode==='manual'&&$('#nw-total').value!==''?Number($('#nw-total').value):null;
    var adjusted=base==null?null:nwAdjusted(base), extras=nwExtrasSum(), food=NW.includedFood||0;
    $('#nw-discount-result').textContent=adjusted?[
      '할인 '+won(adjusted.discount),'공간 금액 '+won(adjusted.total+extras),
      food?'포함 식음료 '+won(food)+' · 예약·견적 합계 '+won(adjusted.total+extras+food):''
    ].filter(Boolean).join(' · '):'';
  }
  function nwSyncMode(){ var m=nwMode(); $('#nw-auto').hidden=(m!=='auto'&&m!=='keep')||!!NW.multiday; $('#nw-manual').hidden=m!=='manual'; $('#nw-discount').hidden=m==='keep'||m==='none'; if(m==='manual' && !$('#nw-total').value && NW.last){ $('#nw-total').value=NW.last.total; } nwHint(); }
  function nwModeUi(edit, copy){
    NW.edit=edit||null; NW.repriceAdjustment=null; NW.packageId=''; NW.includedFood=0; NW.multiday=null; if($('#nw-multiday')) nwMultidayLock(null);
    NW.copy=copy||null;
    $('#nw-keep-wrap').hidden=!edit; $('#nw-current-amount').hidden=!edit; $('#nw-booking-note').hidden=true;
    $('#nw-date').required=!!copy;
    $('label[for="nw-date"]').innerHTML=copy?'이용일 <span class="req">*</span>':'이용일';
    $('#nw-title').textContent=edit?'문의 수정 · '+edit:'문의 직접 등록';
    $('#nw-intro').textContent=edit?'고객 정보·행사 조건·금액을 고칩니다. 고객이 처음 보낸 원문은 그대로 남고, 무엇을 고쳤는지는 변경 기록에 남습니다.':'카카오톡·전화·이메일·방문으로 받은 문의도 여기에 등록해 두면 홈페이지 문의와 같은 목록에서 견적·예약까지 관리할 수 있습니다.';
    $('#nw-submit').textContent=edit?'수정 저장':'등록';
    $('#nw-visit').hidden=!!edit; $('#nw-visit-on').checked=false; $('#nw-visit-body').hidden=true; $('#nw-v-warn').hidden=true;
    if(copy){
      $('#nw-title').textContent='문의 복사 · '+copy;
      $('#nw-intro').textContent='고객 정보·시간·인원·목적·옵션·운영 메모·현재 금액을 복사했습니다. 새 이용일을 선택하면 별도 문의 접수로 등록되어 해당 날짜의 예약 대기 목록에 들어갑니다. 날짜별 요금이 달라지면 요금표로 자동 계산을 선택해 주세요.';
      $('#nw-submit').textContent='복사본 대기 등록';
    }
  }
  $('#nw-ch').innerHTML=chOptions('', '경로 선택'); $('#nw-ch').required=true;
  function nwChSync(){ var ch=$('#nw-ch').value, n=$('#nw-ch-note'); n.hidden=!(ch==='other'||ch==='sns'); n.required=false; n.placeholder=ch==='other'?'기타 경로 (선택, 예: 지인 소개, 현수막)':'세부 경로 (예: 인스타그램, 블로그)'; if(n.hidden) n.value=''; }
  $('#nw-ch').addEventListener('change', nwChSync);
  function openNew(){ $('#nw-form').reset(); if($('#nw-space')) $('#nw-space').value=DEFAULT_SPACE; nwInit(); nwModeUi(null); nwChSync(); nwFoodSync(); $('#nw-msg').hidden=true; nwSyncMode(); nwCalc(); openDrawer('#adm-new'); }
  function copyInquiryDraft(it, lastQ){
    var d=it.data||{}, amount=currentAmount(it, lastQ), hours=SLOT_H[d.slot]||[];
    return { ref:it.ref, space_id:it.space_id||d.space_id, name:it.name, phone:it.phone, email:it.email, headcount:it.headcount, memo:it.memo||'', data:{
      space_id:it.space_id||d.space_id, channel:d.channel, channel_note:d.channel_note, inquiry_type:d.inquiry_type,
      name:d.name, phone:d.phone, phone2:d.phone2||'', email:d.email, date:'',
      start_h:d.start_h!=null?d.start_h:hours[0], end_h:d.end_h!=null?d.end_h:hours[1], t_start:d.t_start, t_end:d.t_end, pkg:d.pkg,
      headcount:d.headcount, purpose:d.purpose, regular:d.regular, options:JSON.parse(JSON.stringify(d.options||{})),
      total:amount==null?null:amount, amount_mode:amount==null?'none':'manual', amount_note:d.amount_note||'', message:d.message||'',
      option_extras:JSON.parse(JSON.stringify(d.option_extras||[])), option_extras_amount:d.option_extras_amount||0, food_request:JSON.parse(JSON.stringify(d.food_request||{}))
    } };
  }
  function openEdit(it, copy){
    var d=it.data||{}, f=$('#nw-form');
    f.reset(); if(f.space_id){ if(!f.space_id.options.length) f.space_id.innerHTML=spaceOptions(DEFAULT_SPACE); f.space_id.value=spaceOk(it.space_id||d.space_id); } nwInit(); nwModeUi(copy?null:it.ref, copy?it.ref:null); $('#nw-msg').hidden=true;
    f.channel.value=CH[d.channel]&&d.channel!=='online'?d.channel:'web'; f.channel_note.value=d.channel_note||''; nwChSync(); f.channel_note.value=d.channel_note||''; f.inquiry_type.value=TYPE[d.inquiry_type]?d.inquiry_type:'event';
    f.name.value=d.name||it.name||''; f.phone.value=d.phone||it.phone||''; if(f.phone2)f.phone2.value=d.phone2||''; f.email.value=d.email||it.email||'';
    f.date.value=d.date||it.event_date||''; NW.packageId=d.pkg==='full-day'?d.pkg:'';
    var sh=d.start_h, eh=d.end_h;
    if(sh==null && d.t_start && d.t_end && /^\d{1,2}:\d{2}$/.test(d.t_start) && /^\d{1,2}:\d{2}$/.test(d.t_end)){ var a=parseInt(d.t_start,10), b=parseInt(d.t_end,10); if(b<=a) b+=24; if(a>=ADMIN_HOURS.from&&b<=ADMIN_HOURS.to){ sh=a; eh=b; } }
    if(sh!=null && D){ $('#nw-start').value=String(sh); $('#nw-end').innerHTML=nwHourOpts(+sh+1, ADMIN_HOURS.to, eh!=null?eh:'', '미정'); }
    f.headcount.value=d.headcount||it.headcount||'';
    if(d.purpose && !Array.prototype.some.call(f.purpose.options, function(o){ return o.value===d.purpose; })){ var op=document.createElement('option'); op.value=d.purpose; op.textContent=PUR[d.purpose]||d.purpose; f.purpose.appendChild(op); }
    f.purpose.value=d.purpose||'';
    var o=d.options||{}, anyOpt=false;
    $$('#nw-opts [data-nwopt]').forEach(function(cb){ cb.checked=!!o[cb.dataset.nwopt]; if(cb.checked) anyOpt=true; });
    if(o.manager && typeof o.manager==='object'){ $('#nw-opts [data-nwmgr=count]').value=o.manager.count||1; $('#nw-opts [data-nwmgr=hours]').value=o.manager.hours||4; }
    if(f.regular){ f.regular.checked=!!d.regular; if(d.regular) anyOpt=true; }
    nwExtrasSet(d.option_extras||[]); if((d.option_extras||[]).length) anyOpt=true;
    $('#nw-opts [data-table-count]').value=o.table_setup?.count??1;
    $('#nw-opts-box').open=anyOpt; nwFoodSet(d.food_request);
    var lastQuote=cur?.item?.ref===it.ref?(cur.quotes||[])[0]:null, current=currentAmount(it,lastQuote);
    NW.includedFood=copy?0:inquiryIncludedFoodAmount(it,d,lastQuote);
    var mode=copy?(current==null?'none':'manual'):'keep';
    f.querySelector('input[name=amount_mode][value='+mode+']').checked=true;
    var extras=Number(d.option_extras_amount)||0;
    f.total.value=current==null?'':Math.max(0,current-NW.includedFood-extras);
    f.amount_note.value=d.amount_note||'';
    var adj=d.price_adjustment||{}; NW.repriceAdjustment=adj;
    $('#nw-current-amount').textContent='현재 예약·견적 합계 '+(current==null?'미정':won(current))+(NW.includedFood?' · 포함 식음료 '+won(NW.includedFood):'')+(adj.discount?' · 적용된 할인 '+won(adj.discount)+(adj.reason?' ('+adj.reason+')':''):'');
    $('#nw-booking-note').hidden=!(cur && cur.item && cur.item.ref===it.ref && (cur.bookings||[]).some(function(b){ return b.status!=='cancelled'; }));
    f.message.value=d.message||''; f.memo.value=it.memo||'';
    // 연속 대관 문의: 이용일·시간·하루 요금표 계산은 연속 대관 견적에서만 바꿉니다. 여기서 바꾸면 달력 가예약이 따라오지 않습니다 (2026-12-18)
    var md=!copy&&d.multiday&&(d.multiday.days||[]).length>1?d.multiday:null, mine=cur&&cur.item&&cur.item.ref===it.ref;
    var mdBooked=md&&mine&&(cur.bookings||[]).some(function(b){ return b.status!=='cancelled'; });
    var mdQuote=md&&mine?(cur.quotes||[]).filter(function(q){ return q.data&&q.data.multiday; })[0]:null;
    if(md&&!mdBooked){ var fd=md.days[0]; $('#nw-start').value=String(fd.start); $('#nw-end').innerHTML=nwHourOpts(fd.start+1, ADMIN_HOURS.to, fd.end, '미정'); sh=fd.start; eh=fd.end; }
    NW.multiday=md?{md:md, space:it.space_id||d.space_id, booked:!!mdBooked, input:mdQuote&&mdQuote.data.input, result:mdQuote&&mdQuote.data.result, start_h:sh==null?'':String(sh), end_h:eh==null?'':String(eh), date:d.date||it.event_date||''}:null;
    nwMultidayLock(md, it, mdBooked); nwMultidayPreview();
    nwCalc(); nwSyncMode(); openDrawer('#adm-new'); setTimeout(function(){ (copy?f.date:f.name).focus(); }, 50);
  }
  // 연속 대관 문의 수정: 시작일·종료일·시간·인원을 바꾸면 지난 연속 대관 견적 조건(보관료·청소·추가 항목·할인)으로 다시 계산해
  // 견적을 새로 저장합니다. 저장하면 서버가 달력 가예약·문의 이용일·금액을 새 기간으로 함께 옮깁니다 (2026-12-18)
  function nwMultidayLock(md, item, booked){
    var f=$('#nw-form'), note=$('#nw-multiday');
    if(!note){ note=document.createElement('div'); note.id='nw-multiday'; note.className='cf-warn info'; f.querySelector('#nw-date').closest('.field-row').after(note); }
    var lock=!!(md&&booked);
    f.date.readOnly=lock; $('#nw-start').disabled=lock; $('#nw-end').disabled=lock; $$('#nw-pkgs button').forEach(function(b){ b.disabled=!!md; });
    var auto=f.querySelector('input[name=amount_mode][value=auto]'); auto.disabled=!!md; auto.closest('label').hidden=!!md;
    $('label[for="nw-date"]').textContent=md?'시작일':'이용일';
    note.hidden=!md;
    if(!md){ note.innerHTML=''; return; }
    if(lock){ note.innerHTML='<b>연속 대관 '+esc(periodText(md.from,md.to))+' ('+md.days.length+'일)</b> · 확정된 연속 대관은 기간을 바꿀 수 없습니다. 예약을 취소한 뒤 다시 견적을 저장해 주세요.'; return; }
    note.innerHTML='<b>연속 대관</b> · 시작일·종료일을 바꾸면 기간 전체와 달력 가예약이 함께 옮겨집니다.'
      +'<div class="field-row" style="margin-top:8px"><div class="f"><label for="nw-md-to">종료일</label><input class="input" type="date" id="nw-md-to" value="'+esc(md.to)+'"></div></div>'
      +'<p class="small" id="nw-md-preview" style="margin:6px 0 0"></p>';
    f.date.value=md.from;
    $('#nw-md-to').addEventListener('input',nwMultidayPreview); $('#nw-md-to').addEventListener('change',nwMultidayPreview);
  }
  function nwMultidayBuild(){
    var W=NW.multiday, f=$('#nw-form'); if(!W) return null;
    var P=window.MEGASPOT_PRICE, MD=window.MEGASPOT_MULTIDAY; if(!P||!MD) return { error:'연속 대관 계산기를 불러오지 못했습니다. 새로고침해 주세요.' };
    var from=f.date.value, to=($('#nw-md-to')||{}).value||W.md.to, sv=$('#nw-start').value, ev=$('#nw-end').value, people=E.headcount(f.headcount.value)||W.md.people;
    var timeChanged=sv!==W.start_h||ev!==W.end_h;
    var changed=from!==W.md.from||to!==W.md.to||timeChanged||people!==W.md.people;
    if(!changed) return { changed:false };
    if(!from||!to) return { error:'시작일과 종료일을 골라 주세요.' };
    if(timeChanged&&(sv===''||ev==='')) return { error:'연속 대관은 시작·종료 시간을 정해 주세요.' };
    var space=spaceOk(W.space), PE=P.forSpace(space), list=MD.dateRange(PE,from,to,MD.defaults.maxDays), old=W.md.days||[];
    if(list.length<2) return { error:'연속 대관은 2일 이상이어야 합니다. 하루로 줄이려면 문의를 새로 등록해 주세요.' };
    // 시간: 시간을 바꿨으면 모든 날에 적용하고, 아니면 날짜 순서대로 기존 시간을 이어 씁니다(마지막 날은 기존 마지막 날 시간).
    // 날짜별 인원(설치일 등)도 같은 순서로 이어 씁니다. 인원을 바꿨으면 모든 날에 새 인원을 씁니다.
    var keepPeople=people===W.md.people;
    var days=list.map(function(date,i){ var o=i===list.length-1?old[old.length-1]:(old[i]||old[old.length-1]), x=timeChanged?{ date:date, start:+sv, end:+ev }:{ date:date, start:o.start, end:o.end }; if(keepPeople&&o.people>=1) x.people=o.people; return x; });
    var src=W.input||{}, res=W.result||{}, n=function(k,fb){ var v=src[k]; return v===''||v==null||isNaN(+v)?fb:+v; };
    var input={ days:days, people:people,
      nightRate:n('md-night',res.nightRate), nightRateHigh:n('md-night-high',res.nightRateHigh), deposit:n('md-deposit',res.deposit),
      cleaning:src.cleaning!=null?!!src.cleaning:!!res.cleaning,
      extras:src['md-extra-label']!=null?[{label:src['md-extra-label'],amount:n('md-extra-amount',0)}]:(res.extras||[]),
      discount:src['md-discount']!=null?{amount:n('md-discount',0),reason:src['md-discount-why']||''}:{amount:res.discount||0,reason:res.discountReason||''} };
    var R=MD.quote(PE,input); if(!R.ok) return { error:R.error };
    var name=f.name.value.trim(), edits={}; days.forEach(function(x){ var o={}; if(x.start!==days[0].start||x.end!==days[0].end){ o.start=x.start; o.end=x.end; } if(x.people!=null&&x.people!==people) o.people=x.people; if(o.start!=null||o.people!=null) edits[x.date]=o; });
    var snap=Object.assign({},src,{ 'md-space':space,'md-from':from,'md-to':to,'md-start':String(days[0].start),'md-end':String(days[0].end),'md-people':String(people),
      'md-night':String(input.nightRate),'md-night-high':String(input.nightRateHigh),'md-deposit':String(input.deposit),'md-customer':name,'md-phone':f.phone.value.trim(),'md-email':f.email.value.trim(),
      cleaning:input.cleaning, edits:edits });
    return { changed:true, R:R, body:{ inquiry_ref:NW.edit, space_id:space, customer:{ name:name, phone:f.phone.value.trim(), email:f.email.value.trim() }, result:R, input:snap, text:MD.text(PE,R,name), purpose:f.purpose.value||'popup' } };
  }
  function nwMultidayPreview(){
    var p=$('#nw-md-preview'); if(!p||!NW.multiday) return; var x=nwMultidayBuild();
    if(!x||!x.changed){ p.textContent='지금 기간: '+periodText(NW.multiday.md.from,NW.multiday.md.to)+' ('+NW.multiday.md.days.length+'일) · '+won(NW.multiday.md.total); return; }
    if(x.error){ p.textContent='⚠ '+x.error; return; }
    p.innerHTML='새 기간: <b>'+esc(periodText(x.R.from,x.R.to))+' ('+x.R.dayCount+'일)</b> · 다시 계산한 합계 <b>'+esc(won(x.R.total))+'</b> (지금 '+esc(won(NW.multiday.md.total))+')'
      +(x.R.discount?' · 할인 '+esc(won(x.R.discount))+' 그대로':'')+'<br><span class="tiny muted">지난 연속 대관 견적의 보관료·청소·추가 항목·할인을 그대로 써서 다시 계산합니다. 금액을 따로 정하려면 아래에서 \'직접 입력\'을 고르세요.</span>';
  }
  function nwPriceInput(target){ var d=target.dataset||{}; return ['headcount','space_id','date','start_h','end_h','regular'].indexOf(target.name)>=0 || !!(d.nwopt||d.nwmgr||d.nwpkg||d.nwx||Object.hasOwn(d,'tableCount')); }
  function nwAutoReprice(target){
    if(!NW.edit || NW.multiday || !nwPriceInput(target)) return;
    if(nwMode()==='keep' && NW.repriceAdjustment){
      var adj=NW.repriceAdjustment;
      $('#nw-disc-type').value=['pct','won'].indexOf(adj.type)>=0?adj.type:'none';
      $('#nw-disc-val').value=adj.value||0; $('#nw-disc-why').value=adj.reason||'';
    }
    NW.repriceAdjustment=null;
    $('#nw-form input[name=amount_mode][value=auto]').checked=true;
    nwSyncMode();
  }
  $('#nw-form').addEventListener('click', function(e){
    if(e.target.closest('#nw-extra-add')){ $('#nw-extra-rows').insertAdjacentHTML('beforeend', nwExtraRow()); var rows=$$('#nw-extra-rows .nw-extra-row'); rows[rows.length-1].querySelector('input').focus(); return; }
    var del=e.target.closest('[data-nwx-del]'); if(del){ del.closest('.nw-extra-row').remove(); nwAutoReprice(del.closest('form')?{dataset:{nwx:'1'}}:del); nwCalc(); }
  });
  $('#nw-form').addEventListener('change', function(e){ if(e.target.dataset&&e.target.dataset.nwf){ nwFoodSync(); return; } if(e.target.name==='amount_mode'){ nwSyncMode(); return; } if(e.target.name==='total'||e.target.name==='amount_note') return; nwAutoReprice(e.target); nwCalc(); });
  $('#nw-form').addEventListener('input', function(e){ if(e.target.dataset&&e.target.dataset.nwf) return; if(nwPriceInput(e.target)){ nwAutoReprice(e.target); nwCalc(); } else nwHint(); });
  $('#nw-pkgs').addEventListener('click', function(e){ var b=e.target.closest('[data-nwpkg]'); if(!b||b.disabled) return; useSpace($('#nw-space')?$('#nw-space').value:DEFAULT_SPACE); var p=E.findPkg(b.dataset.nwpkg); NW.packageId=''; $('#nw-start').value=String(p.start); $('#nw-end').innerHTML=nwHourOpts(p.start+1, ADMIN_HOURS.to, p.end, '미정'); nwAutoReprice(b); nwCalc(); });
  ['input','change'].forEach(function(t){ $('#nw-form').addEventListener(t, function(e){ if(NW.multiday&&e.target.id!=='nw-md-to'&&['date','start_h','end_h','headcount'].indexOf(e.target.name)>=0) setTimeout(nwMultidayPreview,0); }); });
  $('#nw-reprice').addEventListener('click', function(){ if(!NW.last) return; $('#nw-form input[name=amount_mode][value=auto]').checked=true; nwCalc(); nwSyncMode(); });
  $('#nw-use-auto').addEventListener('click', function(){ if(!NW.last){ M.toast('이용일과 시간을 먼저 골라 주세요.'); return; } $('#nw-total').value=NW.last.total; });
  $('#nw-form').addEventListener('submit', function(e){
    e.preventDefault(); var f=e.target; if(!M.validate(f)) return; var d=M.formData(f), m=nwMode();
    d.space_id=spaceOk(d.space_id); useSpace(d.space_id);
    if((d.headcount!==''&&d.headcount!=null)||f.headcount.validity?.badInput){
      var headcount=E.headcount(d.headcount);
      if(!headcount){ note($('#nw-msg'),'행사 인원은 1명 이상의 정수로 입력해 주세요.'); f.headcount.focus(); return; }
      d.headcount=headcount;
    }
    d.regular=!!(f.regular && f.regular.checked); d.options=nwOptions(); delete d.manager;
    if(d.options.table_setup&&!d.options.table_setup.count){note($('#nw-msg'),'테이블 수는 1개 이상의 정수로 입력해 주세요.');$('#nw-opts [data-table-count]').focus();return;}
    if(m==='auto'&&d.date&&d.start_h!==''&&d.end_h!==''&&!NW.last){ note($('#nw-msg'),'자동 계산에 사용할 인원과 이용 시간을 확인해 주세요.'); return; }
    var oxList=nwExtras(), oxSum=oxList.reduce(function(a,x){ return a+x.amount; },0), oxText=oxList.length?'\n기타 옵션: '+oxList.map(function(x){ return x.label+' '+won(x.amount); }).join(', '):'';
    d.option_extras=oxList; d.food_request=typeof nwFood==='function'?nwFood():{}; var foodGo=!NW.edit && $('#nw-food-go') && $('#nw-food-go').checked && Object.keys(d.food_request).length;
    var edit=NW.edit;
    var mdSave=null;
    if(edit&&NW.multiday){
      if(m==='auto'){ note($('#nw-msg'),'연속 대관 문의는 하루 요금표로 계산할 수 없습니다.'); return; }
      if(NW.multiday.booked){ d.date=NW.multiday.date; d.start_h=NW.multiday.start_h; d.end_h=NW.multiday.end_h; }
      else {
        mdSave=nwMultidayBuild();
        if(mdSave&&mdSave.error){ note($('#nw-msg'),mdSave.error); return; }
        var fd0=mdSave&&mdSave.changed?mdSave.R.days[0]:NW.multiday.md.days[0];
        d.date=mdSave&&mdSave.changed?mdSave.R.from:NW.multiday.md.from; d.start_h=String(fd0.start); d.end_h=String(fd0.end);
        if(!(mdSave&&mdSave.changed)) mdSave=null;
      }
    }
    if(NW.packageId==='full-day'&&NW.last?.pkg?.id==='full-day') d.pkg=NW.packageId;
    if(NW.copy) d.status='문의 접수';
    if(!edit && $('#nw-visit-on').checked){ d.visit={ date:$('#nw-v-date').value, time:$('#nw-v-time').value, duration:$('#nw-v-dur').value, people:$('#nw-v-people').value.trim(), staff:$('#nw-v-staff').value.trim(), space_id:$('#nw-v-space').value, memo:$('#nw-v-memo').value.trim() }; }
    if(m==='auto'){ if(NW.last){ d.total=NW.last.total; d.pkg=NW.last.pkg?NW.last.pkg.id:''; d.estimate=E.summaryText(NW.last, PUR[d.purpose]||''); d.amount_mode='auto'; } else { delete d.total; d.amount_mode=edit?'keep':''; } }
    else if(m==='manual'){ if(d.total===''||d.total==null){ note($('#nw-msg'),'금액을 입력하거나 \'나중에 정하기\'를 골라 주세요.'); $('#nw-total').focus(); return; } d.amount_mode='manual'; if(NW.last && !edit){ d.pkg=NW.last.pkg?NW.last.pkg.id:''; d.estimate=E.summaryText(NW.last, PUR[d.purpose]||''); } }
    else if(m==='keep'){ delete d.total; d.amount_mode='keep'; }
    else { delete d.total; d.amount_mode=edit?'none':''; }
    if((m==='auto'||m==='manual') && d.total!=null){ var adjustment=nwAdjusted(Number(d.total)); d.total=adjustment.total+oxSum; d.price_adjustment=adjustment; if(adjustment.reason) d.amount_note=adjustment.reason; if(m==='auto' && NW.last) d.estimate=E.summaryText(NW.last, PUR[d.purpose]||'', adjustment); if(d.estimate&&oxText) d.estimate+=oxText+'\n합계(기타 옵션 포함): '+won(d.total); }
    var btn=f.querySelector('button[type=submit]'); btn.disabled=true;
    if(edit){
      d.edit=true;
      // 연속 대관 기간을 바꿨으면 먼저 연속 대관 견적을 새 기간으로 저장합니다(달력 가예약·이용일·금액이 함께 옮겨짐).
      var mdDone=null, saveMd=function(force){ return A('/multiday-quotes',{method:'POST', body:Object.assign({},mdSave.body,{force:force===true})}).catch(function(x){
        if(x.code==='DATE_BLOCKED'&&confirm(x.message+'\n\n이 날짜들은 그대로 두고, 나머지 날짜만 가예약해 저장할까요?')) return saveMd(true); throw x; }); };
      var patch=function(){ return A('/inquiries/'+encodeURIComponent(edit),{method:'PATCH', body:d}); };
      (mdSave?saveMd(false).then(function(r){ mdDone=r; return patch(); }):patch()).then(function(r){ closeDrawer($('#adm-new'),true); var ch=r.changed||[];
        var mdMsg=mdDone?'연속 대관 기간을 '+periodText(mdSave.R.from,mdSave.R.to)+'('+mdSave.R.dayCount+'일)로 옮겼습니다 · 견적 '+mdDone.quote_no+' · 합계 '+won(mdSave.R.total)+(mdDone.skipped&&mdDone.skipped.length?' (이미 막힌 '+mdDone.skipped.join(', ')+' 제외)':''):'';
        M.toast(mdMsg||((ch.length?'수정했습니다: '+ch.join(', '):'저장했습니다. (바뀐 항목 없음)')+(r.confirm_doc_invalidated?' · 예약확정서를 다시 발급해 주세요.':''))); refreshLists(); if(!$('#view-calendar').hidden)loadCalendar(); openInquiry(edit); })
      .catch(function(x){ if(guard(x)) return; note($('#nw-msg'), mdDone?'연속 대관 기간은 옮겼지만 나머지 수정은 저장하지 못했습니다: '+x.message:x.message); if(mdDone){ refreshLists(); } }).finally(function(){ btn.disabled=false; });
      return;
    }
    A('/inquiries',{method:'POST', body:d}).then(function(r){ closeDrawer($('#adm-new'),true);
      var vmsg=r.visit?' 현장답사 '+(r.visit.status==='scheduled'?vWhen(r.visit,true)+' 일정':'요청(조율 중)')+'도 함께 등록했습니다.':(r.visit_error?' 현장답사는 저장하지 못했습니다: '+r.visit_error:'');
      var cl=vClash(r.clashes); M.toast('문의 '+r.ref+'을(를) 등록했습니다.'+vmsg+(cl.length?' ⚠ '+cl[0]:''));
      refreshLists(); if(r.visit && !$('#view-visits').hidden) loadVisits(); if(!(foodGo && nwFoodOpen(r.ref, d.food_request))) openInquiry(r.ref); })
    .catch(function(x){ if(!guard(x)) note($('#nw-msg'), x.message); }).finally(function(){ btn.disabled=false; });
  });

  /* =================== 견적 계산 =================== */
  var quoteSettlement=null,Q, savedQuoteSnapshot=null, savedQuoteCreatedAt='', quoteDirty=false, quoteHistorical=false, quoteSaving=false;
  var quoteSource=null, quoteRevision=null, quoteEditLoading=false;
  function invalidateQuote(reprice,roomChanged){ Q.quoteNo=''; if(activeQuoteRevision()){quoteRevision.itemizedOnly=false;quoteRevision.hasEdits=true;} if(reprice!==false&&!quoteAmountSnapshot()){savedQuoteSnapshot=null;if(roomChanged)delete Q.roomAgreement;} savedQuoteCreatedAt=''; quoteDirty=true; }
  function quoteAmountSnapshot(){var revision=activeQuoteRevision();return revision?.preserveAmounts?revision.amountSnapshot:null;}
  function canPreserveQuoteAmounts(snapshot){
    if(!snapshot?.input||snapshot.input.foodOnly||!snapshot.lines?.length||!Number.isSafeInteger(snapshot.subtotal)||snapshot.subtotal<0)return false;
    var lines=snapshot.lines,extras=snapshot.extras||[],discount=snapshot.discount||0;
    return Array.isArray(lines)&&Array.isArray(extras)&&lines.every(function(row){return row&&(row.amount===null||Number.isSafeInteger(row.amount)&&row.amount>=0);})
      &&lines.reduce(function(sum,row){return sum+(row.amount||0);},0)===snapshot.subtotal
      &&extras.every(function(row){return row&&Number.isSafeInteger(row.amount);})
      &&Number.isSafeInteger(discount)&&discount>=0&&discount<=snapshot.subtotal
      &&snapshot.subtotal-discount+extras.reduce(function(sum,row){return sum+row.amount;},0)===snapshot.total;
  }
  function setQuotePreserveAmounts(on){
    var revision=activeQuoteRevision(),snapshot=quoteSource?.draft===Q?quoteSource.quote.data:null;
    if(!revision||Q.foodOnly||revision.itemizedOnly||!canPreserveQuoteAmounts(snapshot))return false;
    if(!!revision.preserveAmounts===!!on)return true;
    revision.preserveAmounts=!!on;
    if(on){
      revision.amountSnapshot=JSON.parse(JSON.stringify(snapshot));
      var input=revision.amountSnapshot.input;
      ['space','people','regular','packageId','opts','roomAgreement'].forEach(function(key){
        if(input[key]!==undefined)Q[key]=JSON.parse(JSON.stringify(input[key]));else if(key==='roomAgreement')delete Q[key];
      });
      Q.extras=JSON.parse(JSON.stringify(revision.amountSnapshot.extras||[]));
      savedQuoteSnapshot=revision.amountSnapshot;
    }else{savedQuoteSnapshot=null;delete revision.amountSnapshot;delete Q.roomAgreement;}
    invalidateQuote(false);fillForm();calc();return true;
  }
  function blankQ(foodOnly){ useSpace(DEFAULT_SPACE); return { foodOnly:!!foodOnly, location:'', space:DEFAULT_SPACE, ref:'', customer:'', phone:'', email:'', date:foodOnly?'':todayIso(), start:13, end:17, packageId:'', people:foodOnly?null:D.people.base, purpose:'', regular:false,
    opts:{ manager:{on:false,count:1,hours:4}, cleaning:false, disposable:false, banner:false, xbanner:false },
    discType:'none', discVal:0, discWhy:'', extras:[], reception_revision:0, receptionExcluded:false, deposit:foodOnly?0:(D?D.deposit.amount:150000), valid:1, note:'', quoteNo:'' }; }
  Q=blankQ();
  function hourOpts(from,to,sel){ var s=''; for(var h=from;h<=to;h++) s+='<option value="'+h+'"'+(h===sel?' selected':'')+'>'+esc(E.hourLabel(h))+'</option>'; return s; }
  function qSpaceHint(){ var h=$('#q-space-hint'); if(!h||!D||Q.foodOnly) return; h.textContent=(D.version||'')+' · 기준 '+D.people.base+'명 포함 · 초과 1인당 '+won(D.people.extra)+(D.surcharge&&D.surcharge.amount?' · 시간제 1건당 '+won(D.surcharge.amount)+' 가산':''); }
  function fillForm(){
    Q.space=spaceOk(Q.space); useSpace(Q.space);
    var qs=$('#q-space'); if(qs){ qs.innerHTML=spaceOptions(Q.space); } qSpaceHint();
    $$('#q-form [data-q-rental]').forEach(function(el){el.hidden=Q.foodOnly;});
    $$('#q-form [data-q-food]').forEach(function(el){el.hidden=!Q.foodOnly;});
    ['#q-location-field','#q-food-heading','#q-food-services'].forEach(function(id){$(id).hidden=!Q.foodOnly;});
    $('#q-location').value=Q.location;$('#q-reception').hidden=Q.foodOnly;
    var schedule=window.MEGASPOT_FOOD_TIME;
    if(schedule){
      $('#q-food-start').innerHTML=schedule.options(Q.foodStartTime);
      $('#q-food-end').innerHTML=schedule.options(Q.foodEndTime);
    }
    $('#q-food-start').value=Q.foodStartTime||'';
    $('#q-food-end').value=Q.foodEndTime||'';
    $('#q-food-cancel-note').value=Q.cancellationTerms?.cancellation||'';
    $('#q-food-cancel-fee').value=Q.cancellationTerms?.fee??'';
    $('#q-food-change-note').value=Q.cancellationTerms?.change||'';
    $('#q-rental-intro').hidden=Q.foodOnly;$('#q-food-intro').hidden=!Q.foodOnly;
    $('#q-people').placeholder=Q.foodOnly?'선택 사항':'';
    $('#q-people-label').textContent=Q.foodOnly?'행사 인원':'대관 인원';
    ['#q-people','#q-valid'].forEach(function(id){$(id).closest('.field-row').classList.toggle('three',!Q.foodOnly);});
    $('#q-note').placeholder=Q.foodOnly?'예: 음식 세팅은 17시부터 가능합니다.':'예: 예약금은 견적 금액의 30%이며, 잔금은 이용 7일 전까지 입금해 주세요.';
    $('#q-customer').value=Q.customer; $('#q-phone').value=Q.phone; $('#q-email').value=Q.email; $('#q-date').value=Q.date;
    $('#q-start').innerHTML=hourOpts(ADMIN_HOURS.from, ADMIN_HOURS.to-1, Q.start); $('#q-end').innerHTML=hourOpts(Q.start+1, ADMIN_HOURS.to, Q.end);
    $('#q-people').value=Q.people; $('#q-purpose').innerHTML=purOptions(Q.purpose); $('#q-regular').checked=Q.regular;
    $('#q-disc-type').value=Q.discType; $('#q-disc-val').value=Q.discVal; $('#q-disc-why').value=Q.discWhy; $('#q-deposit').value=Q.deposit; $('#q-valid').value=String(Q.valid); $('#q-note').value=Q.note;
    renderQuoteRates();
    renderExtras(); renderLink();
  }
  function renderQuoteRates(){
    qSpaceHint();
    var headcount=$('#q-people');
    if(Q.foodOnly)headcount.max='999';else headcount.removeAttribute('max');
    $('#q-pkgs').innerHTML=D.packages.map(function(p){ return '<button type="button" class="chip" data-pkg="'+p.id+'">'+esc(p.label)+' '+esc(p.time)+'</button>'; }).join('');
    $('#q-opts').innerHTML=D.options.map(function(o){
      if(o.per==='manager') return '<div class="q-opt"><label class="chk"><input type="checkbox" data-opt="manager"'+(Q.opts.manager.on?' checked':'')+'> '+esc(o.label)+' <small>'+esc(won(o.price))+'/'+esc(o.unit)+'</small></label><span class="q-mini">인원 <input class="input" type="number" min="1" max="10" data-mgr="count" value="'+Q.opts.manager.count+'"> 시간 <input class="input" type="number" min="1" max="24" data-mgr="hours" value="'+Q.opts.manager.hours+'"></span></div>';
      if(o.per==='table')return tableSetupFields(o,'data-opt',Q.opts.table_setup);
      return '<div class="q-opt"><label class="chk"><input type="checkbox" data-opt="'+o.id+'"'+(Q.opts[o.id]?' checked':'')+'> '+esc(o.label)+' <small>'+esc(won(o.price))+'/'+esc(o.unit)+'</small></label></div>';
    }).join('');
  }
  function tableSetupFields(option,attribute,selection){
    return '<div class="q-opt"><label class="chk"><input type="checkbox" '+attribute+'="table_setup"'+(selection?' checked':'')+'> '+esc(option.label)+' <small>테이블당 '+esc(won(option.price))+'</small></label>'
      +'<label class="q-mini">테이블 수 <input class="input" type="number" inputmode="numeric" min="1" step="1" data-table-count value="'+esc(selection?.count??1)+'"></label><small>'+esc(option.desc)+'</small></div>';
  }
  function renderExtras(){
    if(Q.foodOnly){
      $('#q-extras').innerHTML=Q.extras.map(function(x,i){return '<div class="adm-row"><div class="r1"><b>'+esc(foodLabels[x.kind])+'</b><span>'+esc(won(x.amount))+'</span></div><div class="r3"><span>'+esc(foodQuoteDetails(x)[0][1])+'</span><button type="button" class="btn btn-light btn-sm" data-ex-del="'+i+'" aria-label="'+esc(foodLabels[x.kind])+' 삭제">삭제</button></div></div>';}).join('');
      return;
    }
    $('#q-extras').innerHTML=Q.extras.map(function(x,i){
      var reception=x.kind==='reception'&&x.reception, buffet=window.MEGASPOT_FOOD_SERVICES.isRow('catering',x)&&x.catering;
      var meal=reception||buffet;
      if(meal){
        var kind=reception?'reception':'catering', name=foodLabels[kind];
        var course=reception?meal.courseName:meal.course_name;
        var details=[course,meal.people?'식사 '+meal.people+'명':'',reception?meal.formatName:''].filter(Boolean).join(' · ');
        return '<div class="adm-row" data-quote-meal="'+kind+'"><div class="r1"><b>'+name+'</b><span>'+esc(won(x.amount))+'</span></div>'
          +'<div class="r3"><span>'+esc(details||x.label)+'</span></div>'
          +'<div class="r1"><button type="button" class="btn btn-light btn-sm" data-ex-meal="'+kind+'" aria-label="'+name+' 식사 인원 수정">식사 인원 수정</button>'
          +'<button type="button" class="btn btn-light btn-sm" data-ex-del="'+i+'" aria-label="'+name+' 삭제">삭제</button></div></div>';
      }
      return '<div class="q-extra"><input class="input" data-ex="label" data-i="'+i+'" value="'+esc(x.label)+'" placeholder="항목명 (예: 장비 대여)"><input class="input" type="number" step="1000" data-ex="amount" data-i="'+i+'" value="'+(x.amount||0)+'"><button type="button" class="btn btn-light btn-sm" data-ex-del="'+i+'" aria-label="삭제">✕</button></div>';
    }).join('');
  }
  function renderLink(){
    $('#q-link').innerHTML=Q.ref?'<span>연결된 문의 <b>'+esc(Q.ref)+'</b></span><button type="button" class="btn btn-light btn-sm" id="q-open-ref">문의 열기</button><button type="button" class="btn btn-light btn-sm" id="q-unlink">연결 해제</button>':'<span class="small muted">연결된 문의 없음 — 전화·카카오톡 상담용 단독 견적으로 저장됩니다.</span>';
    if(Q.foodOnly)$('#q-link').innerHTML=Q.foodInquiryRef?
      '<span>기존 식음료 문의 <b>'+esc(Q.foodInquiryRef)+'</b></span><button type="button" class="btn btn-light btn-sm" data-food-open="'+esc(Q.foodInquiryRef)+'">문의 열기</button>':
      '<span>식음료 단독 견적 · 저장 후 기존 문의에 연결하거나 새 예약으로 등록할 수 있습니다.</span>';
    $('#q-mark-wrap').hidden=!Q.ref;
    var o=$('#q-open-ref'); if(o) o.addEventListener('click', function(){ openInquiry(Q.ref); });
    var u=$('#q-unlink');
    if(u&&activeQuoteRevision())u.hidden=true;
    else if(u)u.addEventListener('click', function(){ Q.ref=''; renderLink(); });
  }
  function readForm(){
    var preserve=typeof quoteRevision!=='undefined'&&quoteRevision?.draft===Q&&quoteRevision.preserveAmounts;
    var qs=$('#q-space'), spaceChanged=!!(!preserve&&qs&&qs.value&&qs.value!==Q.space);
    if(spaceChanged){Q.space=spaceOk(qs.value);Q.quoteNo='';}useSpace(Q.space);
    Q.customer=$('#q-customer').value.trim(); Q.phone=$('#q-phone').value.trim(); Q.email=$('#q-email').value.trim();
    if(Q.foodOnly){
      Q.location=$('#q-location').value.trim();
      Q.date=$('#q-date').value;
      Q.foodStartTime=$('#q-food-start').value;
      Q.foodEndTime=$('#q-food-end').value;
      var cancelFee=$('#q-food-cancel-fee').value, cancellation=($('#q-food-cancel-note').value||'').trim(), change=($('#q-food-change-note').value||'').trim();
      Q.cancellationTerms=cancellation||change||cancelFee?{fee:cancelFee?Number(cancelFee):null,cancellation:cancellation,change:change}:null;
      Q.people=Math.min(999,Math.max(1,parseInt($('#q-people').value,10)))||null;
      Q.valid=+$('#q-valid').value||1;
      Q.note=$('#q-note').value.trim();
      return;
    }
    Q.date=$('#q-date').value||todayIso(); Q.start=+$('#q-start').value; Q.end=+$('#q-end').value;
    if(Q.end<=Q.start){ Q.end=Math.min(Q.start+1, ADMIN_HOURS.to); }
    if(Q.packageId) Q.packageId=checkedFullDay(Q.packageId,Q.date,Q.start,Q.end);
    if(!preserve){
    var headcount=$('#q-people');
    Q.people=E.headcount(headcount.value,headcount.value===''&&!headcount.validity?.badInput?D.people.base:null); Q.regular=$('#q-regular').checked;
    $$('#q-opts [data-opt]').forEach(function(cb){ if(cb.dataset.opt==='manager') Q.opts.manager.on=cb.checked;
      else if(cb.dataset.opt==='table_setup')Q.opts.table_setup=cb.checked?{count:E.headcount($('#q-opts [data-table-count]').value)}:false;
      else Q.opts[cb.dataset.opt]=cb.checked; });
    var mc=$('#q-opts [data-mgr=count]'), mh=$('#q-opts [data-mgr=hours]'); if(mc) Q.opts.manager.count=Math.max(1,parseInt(mc.value,10)||1); if(mh) Q.opts.manager.hours=Math.max(1,parseInt(mh.value,10)||1);
    }
    Q.purpose=$('#q-purpose').value;
    Q.discType=$('#q-disc-type').value; Q.discVal=Math.max(0, Number($('#q-disc-val').value)||0); Q.discWhy=$('#q-disc-why').value.trim();
    if(!preserve)$$('#q-extras [data-ex]').forEach(function(el){ var x=Q.extras[+el.dataset.i]; if(!x) return; if(el.dataset.ex==='label') x.label=el.value; else x.amount=Math.round(Number(el.value)||0); });
    Q.deposit=Math.max(0, Number($('#q-deposit').value)||0); Q.valid=+$('#q-valid').value||1; Q.note=$('#q-note').value.trim();
    if(spaceChanged)renderQuoteRates();
  }
  function compute(){
    if(Q.foodOnly){
      var foodTotal=Q.extras.reduce(function(total,row){return total+row.amount;},0);
      return {q:{date:Q.date},lines:[],sub:foodTotal,disc:0,extras:Q.extras,total:foodTotal,deposit:0,
        validUntil:savedQuoteSnapshot?savedQuoteSnapshot.validUntil:E.addDays(todayIso(),Q.valid),refund:[]};
    }
    if(Q.people==null)return null;
    var opts={}; if(Q.opts.manager.on) opts.manager={count:Q.opts.manager.count, hours:Q.opts.manager.hours}; ['cleaning','disposable','banner','xbanner'].forEach(function(k){ if(Q.opts[k]) opts[k]=true; });
    if(Q.opts.table_setup)opts.table_setup=Q.opts.table_setup;
    var q=E.quote({ adminHours:true, date:Q.date, start:Q.start, end:Q.end, packageId:Q.packageId, people:Q.people, purpose:Q.purpose, regular:Q.regular, options:opts }); if(!q) return null;
    if(savedQuoteSnapshot){
      var preserved=quoteAmountSnapshot(),snapshot=preserved||savedQuoteSnapshot;
      var savedLines=snapshot.lines||[];
      if(!preserved){q.range=snapshot.range||q.range;q.colLabel=snapshot.colLabel||q.colLabel;}
      q.version=snapshot.version||''; q.notes=[]; q.warnings=[];
      if(preserved){
        var savedSub=snapshot.subtotal,savedDisc=Q.discType==='pct'?Math.round(savedSub*Math.min(Q.discVal,100)/100):Q.discType==='won'?Math.min(Math.round(Q.discVal),savedSub):0;
        var savedExtras=snapshot.extras||[];
        return {q:q,lines:savedLines,sub:savedSub,disc:savedDisc,discLabel:Q.discType==='pct'?Q.discVal+'% 할인':'할인',extras:savedExtras,total:Math.max(0,savedSub-savedDisc+savedExtras.reduce(function(sum,row){return sum+row.amount;},0)),deposit:Q.deposit,validUntil:E.addDays(todayIso(),Q.valid),refund:refundSchedule(Q.date)};
      }
      return {q:q,lines:savedLines,sub:snapshot.subtotal??snapshot.total,disc:snapshot.discount||0,discLabel:snapshot.discountLabel||'할인',extras:snapshot.extras||[],total:snapshot.total,deposit:snapshot.deposit??Q.deposit,validUntil:snapshot.validUntil,refund:snapshot.refund||refundSchedule(Q.date)};
    }
    var lines=[];
    if(q.pkg) lines.push({ label:'공간료 · '+q.pkg.label+(q.peak?' ('+q.peak.seasonLabel+')':''), desc:q.pkg.time+' · '+q.pkg.hours+'시간'+(q.pkg.pct?' (시간 요금 '+won(q.pkg.regular)+' → '+q.pkg.pct+'% 할인)':''), amount:q.pkg.price });
    else { q.time.lines.forEach(function(l){ lines.push({ label:'공간료 · '+l.label, desc:E.hourLabel(l.from)+'–'+E.hourLabel(l.to)+' · '+l.hours+'시간 × '+won(l.rate), amount:l.sum }); }); if(q.surcharge) lines.push({ label:q.peak?'성수기 포함 인원 가산':((D.surcharge&&D.surcharge.label)||'기본 인원 가산액'), desc:(q.peak?q.peak.label:'시간제 예약')+' · 기준 '+q.peopleBase+'명 포함 · 1건당', amount:q.surcharge }); }
    lines.push({ label:'인원', desc:q.people+'명 (기준 '+q.peopleBase+'명 포함'+(q.peopleExtra?' · 추가 '+q.peopleExtra+'명 × '+won(D.people.extra):'')+')', amount:q.peopleFee });
    lines=lines.concat(q.options.map(quoteOptionLine));
    var sub=q.total, disc=0;
    if(Q.roomAgreement){
      sub=Q.roomAgreement.base;
      lines=agreementLines(q,sub);
    }
    if(Q.discType==='pct') disc=Math.round(sub*Math.min(Q.discVal,100)/100); else if(Q.discType==='won') disc=Math.min(Math.round(Q.discVal), sub);
    var extras=Q.extras.filter(function(x){ return (x.label||'').trim() || x.amount; }).map(function(x){ return { label:(x.label||'추가 항목').trim(), amount:Math.round(x.amount||0), kind:x.kind||'', reception:x.reception,catering:x.catering,cocktail:x.cocktail }; });
    var exSum=extras.reduce(function(a,x){ return a+x.amount; },0);
    var total=Math.max(0, sub-disc+exSum);
    var validUntil=E.addDays(todayIso(), Q.valid);
    var refund=refundSchedule(Q.date);
    return { q:q, lines:lines, sub:sub, disc:disc, discLabel:Q.discType==='pct'?Q.discVal+'% 할인':'할인', extras:extras, total:total, deposit:Q.deposit, validUntil:validUntil, refund:refund };
  }
  function quoteOptionLine(option){
    var detail=option.id==='table_setup'?option.qty+' × '+won(option.unitPrice)+' · '+option.desc:option.qty+' · '+won(option.unitPrice)+' / '+option.unit;
    return {label:option.label,desc:detail,amount:option.amount};
  }
  function agreementLines(q,base){
    var options=q.options.map(quoteOptionLine);
    var optionTotal=options.reduce(function(sum,line){return sum+line.amount;},0);
    var canSplit=optionTotal<=base;
    var label=canSplit&&options.length?'공간 이용료':canSplit?'공간 이용료 (협의 금액)':'공간·옵션 협의 금액';
    var room={label:label,desc:q.range+' · '+q.people+'명',amount:canSplit?base-optionTotal:base};
    return [room].concat(canSplit?options:q.options.map(function(option){
      return {label:option.label,desc:option.qty+' · 협의 금액에 포함',amount:null};
    }));
  }
  function legacyAgreementLines(lines,q,base){
    return q.options.length>0&&lines[0]?.label==='공간 이용료 (협의 금액)'&&lines[0].amount===base&&
      (lines.length===1||lines.length===q.options.length+1&&q.options.every(function(option,index){
        var line=lines[index+1];
        return line?.amount===0&&line.label===option.label&&line.desc===option.qty+' · 협의 금액에 포함';
      }));
  }
  function quoteLineAmount(line){
    return line.amount===null?'개별 금액 확인 필요':won(line.amount);
  }
  function canItemizeSavedAgreement(){
    var revision=activeQuoteRevision();
    return !!(R&&revision&&!revision.preserveAmounts&&!revision.hasEdits&&Q.roomAgreement&&savedQuoteSnapshot&&legacyAgreementLines(R.lines,R.q,Q.roomAgreement.base));
  }
  function itemizeSavedAgreement(){
    if(!canItemizeSavedAgreement())return;
    savedQuoteSnapshot=Object.assign({},savedQuoteSnapshot,{lines:agreementLines(R.q,Q.roomAgreement.base)});
    invalidateQuote(false);quoteRevision.itemizedOnly=true;calc();
  }
  function refundSchedule(date){
    var r=D.refund, t=todayIso(), rows=[{ k:r[0].k, rate:r[0].rate }], fmt=function(iso){ return E.kdate(iso); };
    var spans=[[r[1],null,15],[r[2],14,8],[r[3],7,6],[r[4],5,4],[r[5],3,0]];
    spans.forEach(function(s){ var x=s[0], until=s[2], from=s[1];
      var lastDay=E.addDays(date,-until), firstDay=from==null?null:E.addDays(date,-from);
      if(from==null){ if(lastDay<t) return; rows.push({ k:fmt(lastDay)+'까지', rate:x.rate }); }
      else { if(lastDay<t) return; var s0=firstDay<t?t:firstDay; rows.push({ k:s0===lastDay?fmt(s0):fmt(s0)+' ~ '+fmt(lastDay), rate:x.rate }); }
    });
    return rows;
  }
  var R=null;
  var foodLabels={catering:'출장뷔페',reception:'케이터링',cocktail:'출장 칵테일'};
  function foodQuoteEndsNextDay(input){
    return !!(input.foodStartTime && input.foodEndTime && input.foodEndTime<input.foodStartTime);
  }
  function foodQuoteTimeText(input){
    var start=input.foodStartTime, end=input.foodEndTime;
    if(start && end)return start+'–'+(foodQuoteEndsNextDay(input)?'다음 날 ':'')+end;
    return start?start+' 시작':end?end+' 종료':'';
  }
  function foodQuoteTax(){
    return R.extras.reduce(function(sum,row){
      var value=row[row.kind];
      sum.supply+=row.kind==='cocktail'?value.subtotal:value.supply;
      sum.vat+=value.vat;
      return sum;
    },{supply:0,vat:0});
  }
  function foodQuoteStartText(row){
    var time=row[row.kind]?.meal_time,kinds={catering:'식사 시작 시간',reception:'식사 시작 시간',cocktail:'칵테일 제공 시작 시간'};
    return time&&kinds[row.kind]?kinds[row.kind]+' '+time:'';
  }
  function foodQuoteDetails(row){
    var value=row[row.kind], rows;
    if(row.kind==='reception'){
      var rec=window.MEGASPOT_RECEPTION_CALC.forDocument(value,row.amount);
      rows=[['구성',rec.courseName+' · '+rec.people+'명 · '+rec.formatName],
        ['메뉴 금액','1인 '+won(rec.unitPrice)+' × '+rec.people+'명 = '+won(rec.food)],
        [rec.feeName,won(rec.fee)],
        ['산출 내역','공급가 '+won(rec.supply)+' + 부가세 '+won(rec.vat)]];
      if(rec.meal_time)rows.push(['식사 시작 시간',rec.meal_time]);
      if(rec.price_basis==='budget')rows.push(['안내','예산 기준 예상 금액 · 메뉴·제공량 상담 후 확정']);
      if(rec.menuNames&&rec.menuNames.length)rows.push(['희망 메뉴',rec.menuNames.join(', ')]);
      if(rec.request_note||rec.note)rows.push(['요청·안내',[rec.request_note,rec.note].filter(Boolean).join(' · ')]);
      return rows;
    }
    return quoteFoodRows(Object.assign({},value,{kind:row.kind,amount:row.amount,included:true}),true)
      .filter(function(r){return r[0]!=='진행 상태'&&r[0]!==foodLabels[row.kind]+' 금액';});
  }
  function quoteVatNote(){ return Q.foodOnly?'부가세 10% 포함': R && R.extras.some(function(x){ return (x.kind==='reception'&&!(x.reception&&x.reception.vat_excluded))||(x.kind==='cocktail'&&!(x.cocktail&&x.cocktail.vat_excluded)); })?'공간·뷔페 부가세 포함 · 미확정 식음료 부가세 확인 필요':R&&R.extras.some(function(x){return x.kind==='cocktail';})?'부가세 포함 (칵테일 판매가 + 부가세 10% 반영)':D.vatNote; }
  function removeQuoteExtra(index){
    if(quoteAmountSnapshot())return;
    var item=Q.extras[index];if(!item)return;
    var kind=item.kind||window.MEGASPOT_FOOD_SERVICES.types.find(function(k){return window.MEGASPOT_FOOD_SERVICES.isRow(k,item);});
    var preserveSnapshot=!!(!Q.foodOnly&&!Q.ref&&savedQuoteSnapshot&&kind==='reception');
    if(kind==='reception'&&!Q.foodOnly){
      if(!Q.ref&&item.reception)Q.reception_removed=window.MEGASPOT_RECEPTION_CALC.forDocument(item.reception,item.amount);
      Q.receptionRequested=false;Q.reception_request=null;
      Q.note=Q.note.split('\n').filter(function(line){return line.indexOf('케이터링 상담 필요: ')!==0;}).join('\n');
    }
    if(['reception','catering','cocktail'].indexOf(kind)>=0)Q[kind+'Excluded']=true;
    Q.extras=Q.extras.filter(function(_,i){return i!==index;});
    if(preserveSnapshot)savedQuoteSnapshot=Object.assign({},savedQuoteSnapshot,{extras:Q.extras,total:Math.max(0,Number(savedQuoteSnapshot.total)-(Number(item.amount)||0))});
    invalidateQuote(!preserveSnapshot);
  }
  function quoteReceptionConfig(){
    var row=Q.extras.find(function(x){return x.kind==='reception';});
    return row?row.reception:!Q.ref&&Q.receptionExcluded?Q.reception_removed:undefined;
  }
  function savedStandaloneCatering(){
    if(quoteHistorical)return null;
    var rows=Q.extras||[];
    var row=rows.find(function(row){
      var c=row.catering;
      return window.MEGASPOT_FOOD_SERVICES.isRow('catering',row)
        && c && !c.removed && c.status!=='cancelled' && (c.course||c.bbq||c.beer||c.soju||c.canned_beer||c.ice||(c.custom_items&&c.custom_items.length));
    });
    return row?row.catering:null;
  }
  function calc(){
    if(!E||!D){ $('#q-result').innerHTML='<div class="empty">요금표를 불러오지 못했습니다.</div>'; return; }
    readForm(); R=compute();
    renderSavedQuoteActions();
    $('#q-save').disabled=quoteSaving||quoteHistorical||!R||Q.foodOnly&&!R.extras.length;
    $('#q-copy').disabled=$('#q-print').disabled=!R||Q.foodOnly&&!R.extras.length;
    $('#q-food-to-booking').hidden=!Q.foodOnly||!Q.quoteNo;
    var contractButton=$('#q-service-contract');
    if(contractButton){
      contractButton.hidden=!Q.quoteNo||!R?.extras?.some(function(item){return ['catering','reception','cocktail'].includes(item.kind)&&item[item.kind];});
      contractButton.dataset.sourceRef=Q.quoteNo||'';
    }
    $('#q-food-to-booking').textContent=Q.foodInquiryRef?'기존 문의에 견적 적용':'기존 문의 선택·새 예약 등록';
    $('#q-reception').disabled=quoteHistorical||!!quoteAmountSnapshot();
    $('#q-reception').textContent=Q.receptionExcluded&&Q.reception_removed?'케이터링 다시 추가 →':'테이블 케이터링 추가 →';
    if(!R){$('#q-result').innerHTML='<p class="small muted">견적을 계산할 수 있도록 대관 인원과 이용 시간을 확인해 주세요.</p>';return;}
    if(Q.foodOnly){renderFoodQuoteResult();return;}
    var q=R.q;
    $$('#q-pkgs [data-pkg]').forEach(function(b){
      var on=!!(q.pkg&&q.pkg.id===b.dataset.pkg);
      b.classList.toggle('on',on); b.setAttribute('aria-pressed',String(on));
    });
    var rows=R.lines.map(function(l){ return '<tr><td>'+esc(l.label)+'<small>'+esc(l.desc)+'</small></td><td>'+esc(quoteLineAmount(l))+'</td></tr>'; }).join('');
    if(R.disc) rows+='<tr class="minus"><td>'+esc(R.discLabel)+(Q.discWhy?'<small>'+esc(Q.discWhy)+'</small>':'')+'</td><td>−'+esc(won(R.disc))+'</td></tr>';
    R.extras.forEach(function(x){ var start=foodQuoteStartText(x);rows+='<tr class="'+(x.amount<0?'minus':'')+'"><td>'+esc(x.label)+(start?'<small>'+esc(start)+'</small>':'')+'</td><td>'+(x.amount<0?'−'+esc(won(-x.amount)):esc(won(x.amount)))+'</td></tr>'; });
    var warn=q.warnings.concat(q.notes).map(function(n){ return '<li>'+esc(n)+'</li>'; }).join('');
    $('#q-result').innerHTML='<div class="row between"><h2>견적 결과</h2><span class="small muted">'+esc(spaceName(Q.space))+' · '+esc(savedQuoteSnapshot?(q.version||'저장 당시 요금표'):(q.version||D.version))+'</span></div>'
      +'<div class="q-cond"><b>'+esc(E.kdateY(q.date))+'</b>'+(q.day.holiday?' · '+esc(q.day.holiday):'')+' <span class="tag-ch">'+esc(q.colLabel)+' 요금</span><br>'+esc(q.range)+' · '+q.people+'명'+(Q.purpose&&PUR[Q.purpose]?' · '+esc(PUR[Q.purpose]):'')+'</div>'
      +'<table class="q-table"><tbody>'+rows+'</tbody><tfoot>'+((R.disc||R.extras.length)?'<tr><td>'+(Q.roomAgreement?'공간 협의 금액':'요금표 기준 금액')+' <small>할인·추가 항목 반영 전</small></td><td>'+esc(won(R.sub))+'</td></tr>':'')+'<tr class="sum"><td>합계 <small>'+esc(quoteVatNote().replace('표시 금액은 ','').replace(' 기준입니다.',''))+'</small></td><td>'+esc(won(R.total))+'</td></tr><tr><td>보증금 (별도 · 이용 뒤 반환)</td><td>'+esc(won(R.deposit))+'</td></tr></tfoot></table>'
      +(canItemizeSavedAgreement()?'<button type="button" class="btn btn-light btn-sm mt-2" id="q-itemize-agreement">협의 금액을 항목별로 나누기</button><p class="tiny muted mt-2">현재 옵션 요금표 기준으로 나눕니다. 전체 견적 금액은 그대로입니다.</p>':'')
      +(warn?'<ul class="q-notes">'+warn+'</ul>':'')
      +'<div class="q-refund"><b>취소 시 환불</b>'+(R.refund.length?R.refund.map(function(x){ return '<span>'+esc(x.k)+' <b>'+Math.round(x.rate*100)+'%</b></span>'; }).join(''):'<span>이용일이 지났습니다</span>')+'</div>'
      +'<p class="tiny muted mt-2">견적 유효기간 '+esc(R.validUntil?E.kdateY(R.validUntil):'저장 당시 기록 없음')+(R.validUntil?'까지':'')+(Q.quoteNo?' · 저장된 견적번호 <b>'+esc(Q.quoteNo)+'</b>':' · 아직 저장하지 않음')+(quoteAmountSnapshot()?' · 항목 금액·산출 내역은 저장 당시 기준이며, 현재 입력한 일정과 할인을 반영했습니다.':savedQuoteSnapshot?(quoteDirty?' · 저장된 대관료·할인을 기준으로 변경 항목을 반영했습니다.':' · 저장 당시 금액·유효기간입니다. 대관 조건을 수정하면 현재 요금표로 다시 계산합니다.'):'')+'</p>';
  }
  function renderFoodQuoteResult(){
    $('#q-food-end-next').hidden=!foodQuoteEndsNextDay(Q);
    Object.keys(foodLabels).forEach(function(kind){
      var id=kind==='catering'?'#q-food-buffet':'#q-food-'+kind;
      var label=foodLabels[kind]+(Q.extras.some(function(x){return x.kind===kind;})?' 수정':' 추가');
      if($(id).textContent!==label)$(id).textContent=label;
    });
    var taxes=foodQuoteTax(), buffet=foodQuoteBuffet();
    var rows=R.extras.map(function(x){
      return '<tr><td>'+esc(foodLabels[x.kind])+'<small>'+esc([foodQuoteDetails(x)[0][1],foodQuoteStartText(x)].filter(Boolean).join(' · '))+'</small></td><td>'+esc(won(x.amount))+'</td></tr>';
    }).join('');
    $('#q-result').innerHTML='<h2>식음료 견적 결과</h2><div class="q-cond"><b>'+esc(Q.location||'행사 장소 미정')+'</b><br>'+esc([Q.date?E.kdateY(Q.date):'행사일 미정',foodQuoteTimeText(Q),Q.people?Q.people+'명':''].filter(Boolean).join(' · '))+'</div>'
      +(rows?'<table class="q-table"><tbody>'+rows+'</tbody><tfoot><tr><td>공급가액</td><td>'+esc(won(taxes.supply))+'</td></tr><tr><td>부가세</td><td>'+esc(won(taxes.vat))+'</td></tr><tr class="sum"><td>합계 <small>부가세 포함</small></td><td>'+esc(won(R.total))+'</td></tr></tfoot></table>':'<p class="small muted">견적에 담을 식음료를 하나 이상 추가해 주세요.</p>')
      +(buffet?'<button type="button" class="btn btn-light btn-sm mt-2" id="q-food-buffet-copy">출장뷔페 세부 견적 안내 복사</button>':'')
      +'<p class="tiny muted mt-2">견적 유효기간 '+esc(E.kdateY(R.validUntil))+'까지'+(Q.quoteNo?' · 저장된 견적번호 <b>'+esc(Q.quoteNo)+'</b>':' · 아직 저장하지 않음')+'</p>';
  }
  function foodQuoteBuffet(){
    if(!Q.foodOnly||!R)return null;
    var buffet=R.extras.map(quoteBuffet).find(function(value){return value&&!value.removed&&value.status!=='cancelled'&&Number(value.amount)>0;});
    return buffet||null;
  }
  $('#q-result').addEventListener('click',function(e){
    if(e.target.closest('#q-itemize-agreement')){itemizeSavedAgreement();return;}
    if(!e.target.closest('#q-food-buffet-copy'))return;
    var draft=Q;
    ensureCurrentQuote('copy').then(function(ok){
      if(!ok||Q!==draft)return;
      calc();
      var text=window.MEGASPOT_INQUIRY_OVERVIEW.buffetQuoteText(foodQuoteBuffet());
      if(!text){M.toast('출장뷔페 구성과 금액을 먼저 확인해 주세요.');return;}
      return M.copy(text).then(function(copied){M.toast(copied?'출장뷔페 세부 견적 안내를 복사했습니다.':'복사하지 못했습니다. 다시 시도해 주세요.');});
    }).catch(function(error){if(!guard(error))M.toast(error.message);});
  });
  $('#q-form').addEventListener('submit',function(e){e.preventDefault();});
  function onQuoteInput(e){
    var id=e.target.id;
    if(id==='q-preserve-amounts'){setQuotePreserveAmounts(e.target.checked);return;}
    if(Q.foodOnly){invalidateQuote(id==='q-valid');calc();return;}
    if(id==='q-start'){
      readForm();
      $('#q-end').innerHTML=hourOpts(Q.start+1, ADMIN_HOURS.to, Math.max(Q.end, Q.start+1));
    }
    var roomChanged=['q-space','q-date','q-start','q-end','q-people','q-purpose','q-regular'].includes(id)||!!(e.target.dataset.opt||e.target.dataset.mgr||Object.hasOwn(e.target.dataset,'tableCount'));
    if(activeQuoteRevision()&&id==='q-people')roomChanged=false;
    invalidateQuote(!['q-customer','q-phone','q-email','q-note'].includes(id),roomChanged);
    calc();
  }
  $('#q-form').addEventListener('input',onQuoteInput);
  $('#q-form').addEventListener('change',onQuoteInput);
  $('#q-edit-saved').addEventListener('click',function(){if(quoteSource?.draft===Q)return editSavedQuote(quoteSource.quote,quoteSource.ref);});
  $('#q-pkgs').addEventListener('click', function(e){ var b=e.target.closest('[data-pkg]'); if(!b||b.disabled||Q.foodOnly||quoteAmountSnapshot()) return; readForm(); var p=E.findPkg(b.dataset.pkg); Q.packageId=''; Q.start=p.start; Q.end=p.end; $('#q-start').innerHTML=hourOpts(ADMIN_HOURS.from, ADMIN_HOURS.to-1, Q.start); $('#q-end').innerHTML=hourOpts(Q.start+1, ADMIN_HOURS.to, Q.end); invalidateQuote(true,true); calc(); });
  $('#q-extra-add').addEventListener('click', function(){ if(quoteAmountSnapshot())return;readForm(); Q.extras.push({label:'',amount:0}); invalidateQuote(); renderExtras(); var l=$$('#q-extras [data-ex=label]'); if(l.length) l[l.length-1].focus(); });
  $('#q-extras').addEventListener('click',function(e){
    if(quoteAmountSnapshot())return;
    var remove=e.target.closest('[data-ex-del]');
    if(remove){readForm();removeQuoteExtra(+remove.dataset.exDel);renderExtras();calc();return;}
    var button=e.target.closest('[data-ex-meal]');
    if(!button||quoteHistorical||quoteSaving)return;
    readForm();
    if(button.dataset.exMeal==='catering'){ctOpenStandaloneQuote();return;}
    window.MEGASPOT_ADMIN.openReception('',{
      quoteDraft:Q,customer:Q.customer,phone:Q.phone,date:Q.date,space:Q.space,people:Q.people,reception:quoteReceptionConfig()
    });
  });
  function newQuote(foodOnly){
    if(quoteSaving||quoteDirty&&!confirm('작성 중인 견적을 닫고 새 견적을 만들까요?'))return;
    savedQuoteSnapshot=null;savedQuoteCreatedAt='';quoteSettlement=null;quoteDirty=false;
    setQuoteHistorical(false);Q=blankQ(foodOnly);fillForm();calc();$('#q-msg').hidden=true;
    if(foodOnly)$('#q-location').focus();
    return true;
  }
  $('#q-reset').addEventListener('click',function(){newQuote(false);});
  $('#q-food-new').addEventListener('click',function(){newQuote(true);});
  $('#inq-food-new').addEventListener('click',function(){++detailRequest;openDrawer('#adm-drawer');renderFoodInquiry(null,null);});
  $('#q-food-to-booking').addEventListener('click',function(){
    if(!Q.foodOnly||!Q.quoteNo)return;
    openFoodQuote({quote_no:Q.quoteNo,total:R.total,food_inquiry_ref:Q.foodInquiryRef,data:{input:Q}});
  });
  function foodQuoteSelection(kind){
    var row=Q.extras.find(function(x){return x.kind===kind;});
    return row&&row[kind];
  }
  function setFoodQuoteItem(draft,row){
    if(Q!==draft||!Q.foodOnly){
      M.toast('반영할 식음료 견적에서 구성을 다시 열어 주세요.');
      return false;
    }
    readForm();
    var previous=foodQuoteSelection(row.kind), people=Number(row[row.kind]?.people);
    // Keep a separately entered event attendance, especially when services serve different counts.
    if(people>0&&(Q.people==null|| (Q.extras.length===1&&Q.people===Number(previous?.people))))Q.people=people;
    Q.extras=Q.extras.filter(function(x){return x.kind!==row.kind;}).concat(row);
    invalidateQuote();fillForm();go('quote');
    M.toast(foodLabels[row.kind]+' 구성을 식음료 견적에 반영했습니다.');
    return true;
  }
  $('#q-food-buffet').addEventListener('click',ctOpenStandaloneQuote);
  $('#q-food-reception').addEventListener('click',function(){
    window.MEGASPOT_ADMIN.openReception('',{foodQuote:Q,people:Q.people,reception:foodQuoteSelection('reception')});
  });
  $('#q-food-cocktail').addEventListener('click',function(){
    window.MEGASPOT_ADMIN.openCocktailQuote(Q,foodQuoteSelection('cocktail'));
  });
  $('#q-reception').addEventListener('click',function(){
    if(quoteAmountSnapshot())return;
    readForm();
    var quoteDraft=activeQuoteRevision()?Q:null;
    window.MEGASPOT_ADMIN.openReception(quoteDraft?'':Q.ref,{
      quoteDraft:quoteDraft,customer:Q.customer,phone:Q.phone,date:Q.date,space:Q.space,people:Q.people,reception:quoteReceptionConfig()
    });
  });

  function quoteFromInquiry(it, lastQuote, includeConsultation){
    if(quoteDirty && !confirm('작성 중인 견적을 바꾸고 이 문의를 불러올까요?')) return false;
    var d=it.data||{}, previous=d.quote_input||(lastQuote||((cur && cur.item && cur.item.ref===it.ref && (cur.quotes||[])[0])||{})).data?.input;
    setQuoteHistorical(false);Q=Object.assign(blankQ(),previous?JSON.parse(JSON.stringify(previous)):{}); savedQuoteSnapshot=null; savedQuoteCreatedAt=''; Q.quoteNo=''; Q.ref=it.ref; Q.space=spaceOk(it.space_id||d.space_id); useSpace(Q.space);
    Q.customer=d.name||it.name||''; Q.phone=d.phone||it.phone||''; Q.email=d.email||it.email||'';
    Q.date=d.date||it.event_date||todayIso(); Q.people=E.headcount(d.headcount||it.headcount,D.people.base); Q.purpose=d.purpose||''; Q.regular=!!d.regular||d.inquiry_type==='regular';
    if(d.amount_mode==='auto'||d.amount_mode==='manual'){Q.discType='none';Q.discVal=0;Q.discWhy='';delete Q.roomAgreement;Q.extras=Q.extras.filter(function(x){return x.kind&&d[x.kind+'_in_quote'];});['reception','catering','cocktail'].forEach(function(k){Q[k+'Requested']=!!d[k+'_in_quote'];Q[k+'Excluded']=!d[k+'_in_quote'];});}
    if(d.price_adjustment){ Q.discType=d.price_adjustment.type||'none'; Q.discVal=d.price_adjustment.value||0; Q.discWhy=d.price_adjustment.reason||''; }
    var hs=parseInt(String(d.t_start||'').slice(0,2),10), he=parseInt(String(d.t_end||'').slice(0,2),10);
    if(d.start_h!=null && d.start_h!=='' && d.end_h!=null && d.end_h!==''){ hs=+d.start_h; he=+d.end_h; }
    if(!isNaN(hs)&&!isNaN(he)){ if(hs<ADMIN_HOURS.from) hs+=24; if(he<=hs) he+=24; Q.start=Math.max(ADMIN_HOURS.from,Math.min(hs,ADMIN_HOURS.to-1)); Q.end=Math.max(Q.start+1,Math.min(he,ADMIN_HOURS.to)); }
    else if(SLOT_H[d.slot]){ Q.start=SLOT_H[d.slot][0]; Q.end=SLOT_H[d.slot][1]; }
    Q.packageId=checkedFullDay(d.pkg,Q.date,Q.start,Q.end);
    Q.opts={manager:{on:d.options==null&&(d.needs||[]).indexOf('manager')>=0,count:1,hours:4},cleaning:false,disposable:false,banner:false,xbanner:false}; var op=d.options||{}; if(op.manager){ Q.opts.manager.on=true; if(op.manager.count) Q.opts.manager.count=op.manager.count; if(op.manager.hours) Q.opts.manager.hours=op.manager.hours; } ['cleaning','disposable','banner','xbanner'].forEach(function(k){ if(op[k]) Q.opts[k]=true; });
    if(op.table_setup)Q.opts.table_setup={count:op.table_setup.count};
    (d.option_extras||[]).forEach(function(x){ var amt=Number(x.amount)||0; if(!Q.extras.some(function(e){ return !e.kind&&(e.label||'')===x.label&&Number(e.amount)===amt; })) Q.extras.push({label:x.label, amount:amt}); });
    if(d.amount_mode==='manual'&&d.total!=null){
      var room=Math.max(0,Number(d.total)-(Number(d.option_extras_amount)||0)-['reception','catering','cocktail'].reduce(function(n,k){return n+(Number(d['included_'+k+'_amount'])||0);},0)),adj=d.price_adjustment;
      Q.roomAgreement={base:adj&&Number(adj.total)===room&&Number(adj.base_total)>=room?Number(adj.base_total):room};
      if(!adj||Number(adj.total)!==room){Q.discType='none';Q.discVal=0;Q.discWhy='';}
    }
    var RC=window.MEGASPOT_RECEPTION_CALC,rec=RC.fromInquiry(d);
    var separateRoomAmount=d.amount_mode==='auto'||d.amount_mode==='manual';
    var includeNewFood=includeConsultation!==false&&!previous&&!separateRoomAmount;
    var include=!Q.receptionExcluded&&(d.reception_in_quote||!separateRoomAmount&&(includeNewFood||Q.note.indexOf('케이터링 상담 필요: ')>=0||Q.extras.some(function(x){return x.kind==='reception';})));
    Q=window.MEGASPOT_FOOD_SERVICES.syncQuote(RC.syncQuote(Q,d,include),d,includeNewFood);
    if(rec&&rec.requested_total!=null&&rec.total!=null&&rec.requested_total!==rec.total)Q.note+=(Q.note?'\n':'')+'케이터링 접수 당시 안내금액 '+won(rec.requested_total)+' · 현재 요금 기준 '+won(rec.total);
    fillForm(); $('#q-msg').hidden=true; quoteDirty=false; return true;
  }
  function setQuoteHistorical(on){quoteHistorical=on;$('#q-form').querySelectorAll('input,select,textarea,button').forEach(function(el){el.disabled=on;});$('#q-save').disabled=on;}
  // Compare stored document inputs with the current inquiry without repricing issued originals.
  function quoteInquiryConditions(input){
    var op=input.opts||{},mgr=op.manager||{};
    return JSON.stringify([spaceOk(input.space),input.customer||'',input.phone||'',input.email||'',input.date||'',+input.start,+input.end,input.packageId==='full-day'?'full-day':'',+input.people,input.purpose||'',!!input.regular,!!mgr.on,mgr.on?+mgr.count:0,mgr.on?+mgr.hours:0,op.table_setup?Number(op.table_setup.count):0].concat(['cleaning','disposable','banner','xbanner'].map(function(k){return !!op[k];})));
  }
  function quoteMatchesInquiry(quote,it){
    var input=quote.data&&quote.data.input;if(!input)return false;
    var d=it.data||{},h=inqHours(d),op=d.options||{},mgr=op.manager,amount=currentAmount(it,quote);
    var latest={space:it.space_id||d.space_id,customer:d.name||it.name,phone:d.phone||it.phone,email:d.email||it.email,date:d.date||it.event_date,start:h[0]==null?input.start:h[0],end:h[1]==null?input.end:h[1],packageId:d.pkg,people:d.headcount||it.headcount,purpose:d.purpose,regular:!!d.regular||d.inquiry_type==='regular',opts:Object.assign({},op,{manager:{on:!!mgr||(d.options==null&&(d.needs||[]).indexOf('manager')>=0),count:mgr&&mgr.count||1,hours:mgr&&mgr.hours||4}})};
    var adj=d.price_adjustment,discountCurrent=adj?(String(input.discType||'none')===String(adj.type||'none')&&Number(input.discVal||0)===Number(adj.value||0)&&String(input.discWhy||'')===String(adj.reason||'')):(!(d.amount_mode==='auto'||d.amount_mode==='manual')||!input.discVal||input.discType==='none');
    return quoteInquiryConditions(input)===quoteInquiryConditions(latest)&&discountCurrent&&(amount==null||Number(quote.total)===Number(amount));
  }
  function ensureCurrentQuote(action){
    if(quoteHistorical){if(action==='save')M.toast('변경 전 견적 원본입니다. 최신 구성으로 열어 새 견적을 저장해 주세요.');return Promise.resolve(action!=='save');}
    var revision=activeQuoteRevision();
    var ref=Q.ref||revision?.ref;
    if(!ref)return Promise.resolve(true);
    readForm();
    return A('/inquiries/'+encodeURIComponent(ref)).then(function(r){
      if(revision ? activeQuoteRevision()!==revision : Q.ref!==ref)return false;
      var linked=(r.bookings||[]).filter(function(b){return b.status!=='cancelled';});
      if(!linked.length&&r.bookings?.length===1&&r.bookings[0].settlement?.cancellation)linked=r.bookings;
      quoteSettlement=linked.length===1?linked[0].settlement:(r.inquiry_settlement?.received>0?r.inquiry_settlement:null);
      var d=r.item.data||{},RC=window.MEGASPOT_RECEPTION_CALC;
      if(revision){
        if(r.quote_edit_version!==revision.version||
          (r.bookings||[]).some(function(b,i){return revision.bookings[i]!==quoteBookingState(b);})||
          (r.bookings||[]).length!==revision.bookings.length){
          note($('#q-msg'),'다른 화면에서 문의 또는 예약이 변경됐습니다. 작성 중인 내용은 남겨 두었습니다. 최신 문의를 확인한 뒤 견적을 다시 열어 주세요.');
          return false;
        }
        if(action==='save'&&!Q.foodOnly&&!revision.itemizedOnly&&quoteFoodConflict(d,revision)){
          note($('#q-msg'),'연결된 문의에 새로 추가됐거나 취소된 식음료 항목이 있습니다. 수정본에서 항목을 확인해 주세요. 작성 중인 견적은 그대로 남아 있습니다.');
          return false;
        }
        Q.reception_revision=RC.revision(d);
        return true;
      }
      if(!RC.quoteCurrent(Q,d)||!window.MEGASPOT_FOOD_SERVICES.current(Q,d)){
        var include=!Q.receptionExcluded&&(d.reception_in_quote||Q.extras.some(function(x){return x.kind==='reception';})||!d.quote_input);
        Q=window.MEGASPOT_FOOD_SERVICES.syncQuote(RC.syncQuote(Q,d,include),d,false);invalidateQuote();fillForm();calc();note($('#q-msg'),'변경된 식음료 구성과 취소 상태를 최신 정보로 반영했습니다. 금액을 확인하고 견적 저장을 눌러 주세요.',true);
        return action!=='save';
      }
      Q.reception_revision=RC.revision(d);return true;
    });
  }
  function activeQuoteRevision(){return quoteRevision?.draft===Q?quoteRevision:null;}
  function canSaveQuoteMealRevision(draft){
    var revision=activeQuoteRevision();
    return draft===Q&&!Q.foodOnly&&!!revision?.ref&&!revision.outdated;
  }
  function quoteBookingState(b){return JSON.stringify([b.booking_code,b.date,b.slot,b.status,b.settlement?.revision]);}
  function quoteFoodKinds(){return ['reception','catering','cocktail'];}
  function quoteFoodRow(extras,kind){
    return extras.find(function(row){return kind==='reception'?row.kind===kind:window.MEGASPOT_FOOD_SERVICES.isRow(kind,row);});
  }
  function quoteFoodConflict(data,revision){
    return quoteFoodKinds().some(function(kind){
      var live=data[kind], row=quoteFoodRow(Q.extras,kind);
      if(!live)return false;
      if(!row)return !revision.foodKinds.includes(kind)&&!!data[kind+'_in_quote']&&Number(data['included_'+kind+'_amount'])>0;
      return live.status==='cancelled'||!!live.removed;
    });
  }
  function rememberQuoteSource(quote,ref){
    quoteSource={draft:Q,quote:quote,ref:ref};
  }
  function renderSavedQuoteActions(){
    var revision=activeQuoteRevision(), source=quoteSource?.draft===Q?quoteSource:null;
    $('#q-saved-actions').hidden=!revision&&!source;
    $('#q-edit-saved').hidden=!!revision||!source;
    $('#q-edit-saved').disabled=quoteEditLoading||quoteSaving;
    var preserve=!!quoteAmountSnapshot(),preserveControl=$('#q-preserve-amounts');
    $('#q-preserve-amounts-wrap').hidden=!revision||Q.foodOnly||!!revision.itemizedOnly||!canPreserveQuoteAmounts(source?.quote.data);
    preserveControl.checked=preserve;preserveControl.disabled=quoteSaving||quoteHistorical;
    var form=$('#q-form');
    if(form.querySelectorAll)form.querySelectorAll('#q-space,#q-people,#q-regular,#q-pkgs button,#q-opts input,#q-extras input,#q-extras button,#q-extra-add').forEach(function(el){el.disabled=quoteHistorical||preserve;});
    if(preserve){
      $('#q-space-hint').textContent=(quoteAmountSnapshot().version||'저장 당시 요금표')+' · 저장한 항목 금액을 유지합니다.';
      $('#q-pkgs').innerHTML='';
      $('#q-opts').innerHTML='<p class="small muted">옵션 구성과 금액은 저장 견적과 같습니다. 견적 결과의 항목별 금액을 확인해 주세요.</p>';
    }
    $('#q-edit-info').textContent=revision
      ? revision.source+'을(를) 바탕으로 수정 중입니다. 견적 저장을 누르면 새 번호로 저장됩니다.'
        +(revision.itemizedOnly?' 항목별 금액 표시만 바뀝니다.':(revision.ref?' 이 화면의 일정·인원·금액이 연결 문의에 반영됩니다.':'')
          +(revision.outdated?' 현재 문의와 다른 조건이 있을 수 있습니다.':'')
          +(!Q.foodOnly?(preserve?' 저장한 항목 금액을 유지하며 일정·할인만 조정합니다.':' 인원·시간·옵션 등을 바꾸면 현재 요금표를 기준으로 다시 계산합니다.'):''))
      : source?'저장한 견적 '+source.quote.quote_no:'';
  }
  function editSavedQuote(quote,ref){
    if(!quote?.data?.input||quoteSaving||quoteEditLoading)return Promise.resolve(false);
    var foodOnly=!!quote.data.input.foodOnly;
    var inquiryRef=foodOnly?quote.food_inquiry_ref||'':ref||quote.inquiry_ref||'';
    var draft=Q;
    quoteEditLoading=true;
    renderSavedQuoteActions();
    return (inquiryRef?A('/inquiries/'+encodeURIComponent(inquiryRef)):Promise.resolve(null)).then(function(current){
      if(Q!==draft||quoteSaving)return false;
      if(current&&!current.quote_edit_version){
        note($('#q-msg'),'최신 문의 정보를 확인하지 못했습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
        return false;
      }
      if(loadSavedQuote(quote,foodOnly?'':inquiryRef,{outdated:false})!==true)return false;
      var data=current?.item?.data||{};
      quoteRevision={
        draft:Q,source:quote.quote_no,ref:inquiryRef,version:current?.quote_edit_version,
        outdated:!!(current&&!foodOnly&&(!quoteMatchesInquiry(quote,current.item)||
          !window.MEGASPOT_RECEPTION_CALC.quoteCurrent(quote.data.input,data)||
          !window.MEGASPOT_FOOD_SERVICES.current(quote.data.input,data))),
        foodKinds:quoteFoodKinds().filter(function(kind){return !!quoteFoodRow(Q.extras,kind);}),
        bookings:(current?.bookings||[]).map(quoteBookingState)
      };
      invalidateQuote(false);
      quoteRevision.hasEdits=false;
      $('#q-mark').checked=false;
      $('#q-msg').hidden=true;
      renderLink();
      calc();
      $('#q-people').focus();
      return true;
    }).catch(function(error){if(!guard(error))note($('#q-msg'),error.message);return false;})
      .finally(function(){quoteEditLoading=false;renderSavedQuoteActions();});
  }
  function openInquiryQuoteOriginal(q,ref){
    var owner=cur&&cur.item&&cur.item.ref===ref?cur.item:null;
    if(!owner)return false;
    var input=q.data&&q.data.input,data=owner.data||{};
    var outdated=!quoteMatchesInquiry(q,owner)||!window.MEGASPOT_RECEPTION_CALC.quoteCurrent(input,data)||!window.MEGASPOT_FOOD_SERVICES.current(input,data);
    return loadSavedQuote(q,ref,{outdated:outdated,item:owner});
  }
  function loadSavedQuote(q, ref, checked){
    // 연속 대관 견적은 연속 대관 탭에서 엽니다 (admin-multiday.js)
    if(q&&q.data&&q.data.multiday&&window.MEGASPOT_MULTIDAY_UI){ window.MEGASPOT_MULTIDAY_UI.openQuote(q); return false; }
    if(ref&&!checked)return A('/inquiries/'+encodeURIComponent(ref)).then(function(r){
      if(!quoteMatchesInquiry(q,r.item)||!window.MEGASPOT_RECEPTION_CALC.quoteCurrent((q.data||{}).input,r.item.data||{})||!window.MEGASPOT_FOOD_SERVICES.current((q.data||{}).input,r.item.data||{})){
        if(!quoteFromInquiry(r.item,(r.quotes||[])[0]))return;
        rememberQuoteSource(q,ref);renderSavedQuoteActions();
        note($('#q-msg'),'이 견적 이후 문의 조건·금액 또는 식음료 구성이 변경되어 최신 내용으로 열었습니다. 위의 ‘이 견적 수정’을 누르면 기존에 저장한 견적 구성을 불러옵니다.',true);
        var original=document.createElement('button');original.type='button';original.className='btn btn-light btn-sm';original.textContent='변경 전 견적 원본 보기';original.id='q-show-original';original.onclick=function(){loadSavedQuote(q,ref,{outdated:true,item:r.item});};$('#q-msg').appendChild(original);return;
      }
      loadSavedQuote(q,ref,{outdated:false,item:r.item});
    }).catch(function(e){if(!guard(e))M.toast(e.message);});
    var inp=(q.data&&q.data.input)||null; if(!inp){ M.toast('이 견적은 다시 열 수 있는 정보가 없습니다.'); return; }
    if(quoteSaving||quoteDirty && !confirm('작성 중인 견적을 바꾸고 저장 견적을 열까요?')) return false;
    Q=Object.assign(blankQ(), JSON.parse(JSON.stringify(inp))); Q.space=spaceOk(Q.space||(q.data&&q.data.space)); Q.ref=ref||q.inquiry_ref||''; Q.quoteNo=q.quote_no; if(Q.foodOnly)Q.foodInquiryRef=q.food_inquiry_ref||'';
    savedQuoteSnapshot=q.data&&Array.isArray(q.data.lines)?JSON.parse(JSON.stringify(q.data)):null; savedQuoteCreatedAt=q.created_at||''; quoteDirty=false;
    rememberQuoteSource(q,ref||q.inquiry_ref||'');
    if(Q.foodOnly){quoteSettlement=null;$('#q-msg').hidden=true;} fillForm();setQuoteHistorical(!!(checked&&checked.outdated));calc();
    if(quoteHistorical){note($('#q-msg'),'변경 전 견적 원본입니다. 이 구성을 바탕으로 고치려면 위의 ‘이 견적 수정’을 눌러 주세요.');var latest=document.createElement('button');latest.type='button';latest.id='q-show-current';latest.className='btn btn-light btn-sm';latest.textContent='최신 구성으로 열기';latest.onclick=function(){A('/inquiries/'+encodeURIComponent(ref)).then(function(r){if(quoteFromInquiry(r.item))calc();}).catch(function(e){if(!guard(e))M.toast(e.message);});};$('#q-msg').appendChild(latest);}return true;
  }
  function payload(){
    var q=R.q, revision=activeQuoteRevision();
    var source=quoteSource?.draft===Q?quoteSource.quote:null;
    var standaloneSource=!Q.ref&&!Q.foodInquiryRef&&source&&!source.inquiry_ref&&!source.food_inquiry_ref
      &&quoteFoodRow(source.data.extras||[],'catering')?source.quote_no:null;
    var revisionFields=revision?{source_quote_no:revision.source,expected_inquiry_version:revision.version}
      :standaloneSource?{source_quote_no:standaloneSource}:{};
    if(Q.foodOnly)return {...revisionFields,customer:Q.customer,event_date:Q.date,total:R.total,food_inquiry_ref:Q.foodInquiryRef||'',
      data:{input:JSON.parse(JSON.stringify(Q)),location:Q.location,date:Q.date,people:Q.people,lines:[],
        extras:R.extras,total:R.total,validUntil:R.validUntil,taxNote:quoteVatNote(),note:Q.note,phone:Q.phone,email:Q.email}};
    return { ...revisionFields,...(revision?.itemizedOnly?{itemize_room_agreement:true}:{}),settlement_revision:quoteSettlement?.revision,inquiry_ref:Q.ref, customer:Q.customer, event_date:Q.date, total:R.total, mark_sent:Q.ref && $('#q-mark').checked,
      data:{ settlement:quoteSettlement?window.MEGASPOT_SETTLEMENT.calculate(Object.assign({},quoteSettlement,{amount:R.total})):null,input:JSON.parse(JSON.stringify(Q)), space:Q.space, spaceName:spaceName(Q.space), version:q.version||(!savedQuoteSnapshot?D.version:''), date:q.date, colLabel:q.colLabel, holiday:q.day.holiday||'', range:q.range, people:q.people, purpose:PUR[Q.purpose]||'',
        lines:R.lines, subtotal:R.sub, discount:R.disc, discountLabel:R.discLabel, discountWhy:Q.discWhy, extras:R.extras, total:R.total, deposit:R.deposit, validUntil:R.validUntil, refund:R.refund, taxNote:quoteVatNote(), note:Q.note, phone:Q.phone, email:Q.email } };
  }
  $('#q-save').addEventListener('click', saveCurrentQuote);
  function saveCurrentQuote(){
    if(quoteSaving)return Promise.resolve();
    quoteSaving=true;$('#q-save').disabled=true;
    return ensureCurrentQuote('save').then(function(ok){
      if(!ok)return;
      if(Q.foodOnly&&!$('#q-food-cancel-fee').reportValidity())return;
      calc();
      if(!R||Q.foodOnly&&!R.extras.length)return;
      var sent=payload(),draft=Q;
      function signature(input){var copy=Object.assign({},input);delete copy.quoteNo;return JSON.stringify(copy);}
      var sentSignature=signature(sent.data.input);
      return A('/quotes',{method:'POST',body:sent}).then(function(r){
        var unchanged=Q===draft&&signature(Q)===sentSignature;
        if(unchanged){
          Q.quoteNo=r.quote_no;quoteDirty=false;
          if(Q.foodOnly)savedQuoteSnapshot={validUntil:sent.data.validUntil};
          else if(quoteAmountSnapshot())savedQuoteSnapshot=JSON.parse(JSON.stringify(sent.data));
          var keptAmounts=!!quoteAmountSnapshot();
          if(activeQuoteRevision()){quoteRevision=null;quoteSource=null;renderLink();}
          if(keptAmounts)fillForm();
        }else if(Q===draft)quoteDirty=true;
        if(Q.ref&&Q.ref===sent.inquiry_ref&&r.reception_revision!=null){
          Q.reception_revision=r.reception_revision;
          if(r.food_state!=null)Q.food_state=r.food_state;
          if(CT&&CT.target&&CT.ref===Q.ref)CT.target.reception_revision=r.reception_revision;
          window.dispatchEvent(new CustomEvent('admin-food-saved',{detail:{ref:Q.ref,revision:r.reception_revision}}));
        }
        note($('#q-msg'),'견적 '+r.quote_no+'을(를) 저장했습니다.'+(r.quote_only?' 항목별 금액 표시를 반영했습니다.':r.booking_synced?' 공간·식음료 요약과 예약현황에 반영했습니다.':sent.inquiry_ref?' 문의의 금액·조건도 반영했습니다.':sent.food_inquiry_ref?' 기존 문의 '+sent.food_inquiry_ref+'에 저장했습니다.':'')+(r.confirm_doc_invalidated?' 예약확정서를 다시 발급해 주세요.':'')+(!unchanged?' 저장 중 바꾼 내용은 아직 저장되지 않았습니다.':''),true);
        loadRecentQuotes();refreshLists();
      });
    }).catch(function(e){if(!guard(e))note($('#q-msg'),e.message);}).finally(function(){quoteSaving=false;calc();});
  }
  function saveQuoteMealRevision(){
    note($('#q-msg'),'견적을 저장하는 중입니다.');
    return saveCurrentQuote().finally(function(){
      if(!$('#view-quote').hidden&&!$('#q-msg').hidden)$('#q-msg').focus();
    });
  }
  // '김민지 · 성수 러닝크루' → ['김민지', '성수 러닝크루'] (가운뎃점·슬래시·쉼표로 나눔, '김민지(러닝크루)'처럼 괄호로 적어도 됨)
  function custParts(s){
    s=String(s||'').trim(); if(!s) return ['',''];
    var m=s.match(/^([^()]+?)\s*\(([^)]*)\)\s*$/); if(m) return [m[1].trim(), m[2].trim()];
    var i=s.search(/\s*[·•\/,|]\s*/); if(i<0) return [s,''];
    return [s.slice(0,i).trim(), s.slice(i).replace(/^\s*[·•\/,|]\s*/,'').trim()];
  }
  function quoteBuffet(row){
    if(!row.catering||!window.MEGASPOT_FOOD_SERVICES.isRow('catering',row)) return null;
    return Object.assign({},row.catering,{kind:'catering',amount:row.amount,included:true});
  }
  var buffetPolicyLabels=['세팅','식사·철수','식기류'];
  function quoteFoodRows(service,showAmount){
    var rows=window.MEGASPOT_FOOD_SERVICES.rows(service,showAmount);
    if(service.kind!=='catering'||Number(service.amount)>0)return rows;
    return rows.filter(function(row){return !buffetPolicyLabels.includes(row[0]);});
  }
  function quoteFoodBreakdown(row,includeNotes=true){
    var buffet=quoteBuffet(row), kind=buffet?'catering':row.kind;
    var value=buffet||(kind==='reception'?window.MEGASPOT_RECEPTION_CALC.forDocument(row.reception,row.amount):row[kind]);
    if(value&&!includeNotes)value={...value,note:'',request_note:''};
    var summary=window.MEGASPOT_INQUIRY_OVERVIEW?.quoteFoodBreakdown?.(kind,value,row.amount);
    if(!summary)return null;
    if(buffet)summary.after=summary.after.concat(quoteFoodRows(buffet,false).filter(function(row){
      return buffetPolicyLabels.includes(row[0])||includeNotes&&row[0]==='요청·안내';
    }).map(function(row){return row[0]+' · '+row[1];}));
    return {kind:kind,...summary};
  }
  function foodCancellationLines(terms){
    if(!terms)return [];
    return [terms.cancellation?['전체 취소 조건',terms.cancellation]:null,
      terms.fee!=null?['합의한 전체 취소 수수료',won(terms.fee)]:null,
      terms.change?['인원·메뉴 일부 변경 조건',terms.change]:null].filter(Boolean);
  }
  function kakaoText(){
    var q=R.q, L=[], cp=custParts(Q.customer);
    if(Q.foodOnly){
      L.push('[메가스팟 식음료 견적]'+(Q.quoteNo?' '+Q.quoteNo:''),
        (cp[0]?cp[0]+' 님, ':'')+'요청하신 식음료 견적을 안내드립니다.','',
        '· 행사 장소: '+(Q.location||'미정'),'· 행사일: '+(Q.date?E.kdateY(Q.date):'미정'));
      var time=foodQuoteTimeText(Q);
      if(time)L.push('· 행사 시간: '+time);
      if(Q.people)L.push('· 행사 인원: '+Q.people+'명');
      R.extras.forEach(function(row){
        var breakdown=quoteFoodBreakdown(row);
        if(breakdown){L.push('',...window.MEGASPOT_INQUIRY_OVERVIEW.quoteFoodText(breakdown.kind,breakdown));return;}
        L.push('',foodLabels[row.kind]+' '+won(row.amount)+' (부가세 포함)');
        foodQuoteDetails(row).forEach(function(detail){L.push('  · '+detail[0]+': '+detail[1]);});
      });
      var tax=foodQuoteTax();
      L.push('','공급가액 '+won(tax.supply)+' + 부가세 '+won(tax.vat),
        '합계 '+won(R.total)+' (부가세 포함)','견적 유효기간: '+E.kdateY(R.validUntil)+'까지');
      foodCancellationLines(Q.cancellationTerms).forEach(function(row){L.push('· '+row[0]+' '+row[1]);});
      if(Q.note)L.push('',Q.note);
      return L.join('\n');
    }
    L.push('['+spaceName(Q.space)+' 견적 안내]'+(Q.quoteNo?' 견적번호 '+Q.quoteNo:''));
    L.push((cp[0]?cp[0]+' 님, ':'')+'문의하신 조건으로 견적 드립니다.');
    if(quoteHistorical)L.push('변경 전 견적 원본 · 현재 문의 조건·금액과 다를 수 있습니다.');
    L.push('');
    if(cp[0]) L.push('· 고객: '+cp[0]+(cp[1]?' ('+cp[1]+')':''));
    L.push('· 이용일: '+E.kdateY(q.date)+(q.day.holiday?' ('+q.day.holiday+')':''));
    L.push('· 시간: '+q.range);
    L.push('· 대관 인원: '+q.people+'명'+(PUR[Q.purpose]?' · '+PUR[Q.purpose]:''));
    if(quoteSettlement?.cancellation)L.push('예약 취소·환불 정산입니다. 아래 이용 조건은 원래 견적의 참고 내역입니다.');
    L.push('--------------------');
    R.lines.forEach(function(l){ if(l.amount||Q.roomAgreement) L.push(l.label+(l.desc?' ('+l.desc+')':'')+' '+quoteLineAmount(l)); });
    if(R.disc) L.push(R.discLabel+(Q.discWhy?'('+Q.discWhy+')':'')+' -'+won(R.disc));
    R.extras.forEach(function(x){
      var amount=x.amount<0?'-'+won(-x.amount):won(x.amount);
      if(x.kind==='reception'&&x.reception){
        var reception=window.MEGASPOT_RECEPTION_CALC.forDocument(x.reception,x.amount);
        var label=String(x.label||'케이터링').replace(/\(세팅비·부가세 포함\)$/,'('+(reception.feeName||'제공 방식별 비용')+'·부가세 포함)');
        L.push(label+' '+amount+(reception.vat_excluded?(label.indexOf('부가세 포함')<0?' (부가세 포함)':''):' (이전 저장 금액 · 부가세 조건 확인 필요)'));
        L.push('  · 구성: '+reception.courseName+' · '+reception.people+'명 · '+reception.formatName);
        if(reception.meal_time)L.push('  · 식사 시작 시간: '+reception.meal_time);
        if(reception.unitPrice!=null&&reception.food!=null)L.push('  · 1인 '+won(reception.unitPrice)+' × '+reception.people+'명 = '+won(reception.food));
        if(reception.fee!=null)L.push('  · '+reception.feeName+': '+won(reception.fee));
        if(reception.supply!=null&&reception.vat!=null)L.push('  · 공급가액 '+won(reception.supply)+' + 부가세 10% '+won(reception.vat));
        if(reception.price_basis==='manual')L.push('  · 직접 입력한 1인 금액 기준');
        if(reception.price_basis==='budget')L.push('  · 예산 기준 예상 금액 · 메뉴·제공량 상담 후 확정');
        return;
      }
      var breakdown=quoteFoodBreakdown(x,false);
      if(breakdown){L.push(...window.MEGASPOT_INQUIRY_OVERVIEW.quoteFoodText(breakdown.kind,breakdown));return;}
      L.push(x.label+' '+amount);
    });
    L.push('--------------------');
    L.push('합계 '+won(R.total)+' ('+quoteVatNote().replace('표시 금액은 ','').replace(' 기준입니다.','')+')');
    if(quoteSettlement)window.MEGASPOT_SETTLEMENT.rows(quoteSettlement.cancellation?quoteSettlement:Object.assign({},quoteSettlement,{amount:R.total})).forEach(function(r){L.push(r[0]+' '+r[1]);});
    L.push('보증금 '+won(R.deposit)+' 별도 (이용 뒤 확인 후 반환)');
    L.push('견적 유효기간: '+E.kdateY(R.validUntil)+'까지'+(Q.valid===1?' (다음 날까지)':''));
    var bannerSpec=window.MEGASPOT_QUOTE_POLICY.bannerText(Q.space,Q.opts&&Q.opts.banner);
    if(bannerSpec){L.push('');L.push(bannerSpec);}
    if(Q.note){ L.push(''); L.push(Q.note); }
    L.push(''); L.push((D.includedShort||'200인치 빔프로젝터·마이크·스피커·강단은 공간료에 포함되어 있습니다.')+' 예약을 원하시면 편하게 말씀해 주세요.');
    return L.join('\n');
  }
  $('#q-copy').addEventListener('click', function(){
    ensureCurrentQuote('copy').then(function(ok){if(!ok)return;readForm(); calc(); if(!R||Q.foodOnly&&!R.extras.length)return; var t=kakaoText();
    (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){ M.toast('고객 안내문을 복사했습니다. 카카오톡·문자에 붙여 넣으세요.'); })
    .catch(function(){ var ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); try{ document.execCommand('copy'); M.toast('고객 안내문을 복사했습니다.'); }catch(e){ M.toast('복사하지 못했습니다.'); } ta.remove(); });
    }).catch(function(e){if(!guard(e))M.toast(e.message);});
  });
  $('#q-print').addEventListener('click', function(){
    ensureCurrentQuote('print').then(function(ok){if(!ok)return;readForm(); calc(); if(!R||Q.foodOnly&&!R.extras.length)return; renderSheet();
    var old=document.title; document.title=(Q.foodOnly?'메가스팟_식음료':D.fileTag||'메가스팟건대')+'_견적서_'+(Q.quoteNo||'미저장')+'_'+(Q.customer||'').split('·')[0].trim();
    setTimeout(function(){ window.print(); setTimeout(function(){ document.title=old; }, 500); }, 60);
    }).catch(function(e){if(!guard(e))M.toast(e.message);});
  });
  // 견적서 이미지 저장 (2026-11-26): 인쇄용 견적서와 같은 내용을 PNG로 (admin-quote-image.js)
  var qImageBtn=document.getElementById('q-image');
  if(qImageBtn) qImageBtn.addEventListener('click', function(){
    var b=qImageBtn, label=b.textContent;
    if(!window.MEGASPOT_QUOTE_IMAGE){ M.toast('이미지 도구를 불러오지 못했습니다. 새로고침 후 다시 눌러 주세요.'); return; }
    ensureCurrentQuote('print').then(function(ok){ if(!ok)return; readForm(); calc(); if(!R||Q.foodOnly&&!R.extras.length){ M.toast('견적 항목을 먼저 넣어 주세요.'); return; } renderSheet();
      var name=(Q.foodOnly?'메가스팟_식음료':D.fileTag||'메가스팟건대')+'_견적서_'+(Q.quoteNo||'미저장')+'_'+(Q.customer||'').split('·')[0].trim();
      b.disabled=true; b.textContent='이미지 만드는 중…';
      return window.MEGASPOT_QUOTE_IMAGE.save(document.getElementById('quote-print'), name).then(function(){ b.disabled=false; b.textContent=label; M.toast('견적서 이미지를 저장했습니다.'); }, function(e){ b.disabled=false; b.textContent=label; throw e; });
    }).catch(function(e){if(!guard(e))M.toast(e.message||'이미지를 만들지 못했습니다.');});
  });
  function quoteSettlementHtml(){var value=quoteHistorical?(savedQuoteSnapshot&&savedQuoteSnapshot.settlement):Q.ref?quoteSettlement:null;if(!value)return '';var rows=window.MEGASPOT_SETTLEMENT.rows(Object.assign({},value,{amount:R.total}));return '<table class="qp-cond"><caption>이용료 수납·정산 (반환 보증금 별도)</caption><tbody>'+rows.map(function(r){return '<tr><th>'+esc(r[0])+'</th><td>'+esc(r[1])+'</td></tr>';}).join('')+'</tbody></table>';}
  function foodQuotePrintRows(breakdown){
    var title=foodLabels[breakdown.kind], conditions=breakdown.conditions.slice(), hasTax=breakdown.supply!==null;
    if(hasTax)conditions.push('품목별 부가세 별도');
    var rows='<tr class="qp-food-head"><th colspan="3">'+title+' 세부 견적'+(conditions.length?' <small>'+esc(conditions.join(' · '))+'</small>':'')+'</th></tr>';
    rows+=breakdown.items.map(function(item){
      return '<tr class="qp-food-item"><td>'+esc(item.label)+'</td><td>'+esc(item.detail)
        +(item.vat==null?'':'<br><small>'+esc('부가세 '+won(item.vat)+' · 포함 '+won(item.amount+item.vat))+'</small>')
        +'</td><td>'+esc(item.amount===null?'확인 필요':won(item.amount))+'</td></tr>';
    }).join('');
    if(hasTax)rows+='<tr class="qp-food-tax"><td colspan="2">'+title+' 공급가액</td><td>'+esc(won(breakdown.supply))+'</td></tr>'
      +'<tr class="qp-food-tax"><td colspan="2">'+title+' 부가세'+(breakdown.taxRate?' '+breakdown.taxRate+'%':'')+'</td><td>'+esc(won(breakdown.vat))+'</td></tr>';
    rows+='<tr class="qp-food-total"><th colspan="2">'+title+' 총합'+(hasTax?' <small>부가세 포함</small>':'')+'</th><th>'+esc(won(breakdown.total))+'</th></tr>';
    return rows+(breakdown.after.length?'<tr class="qp-food-note"><td colspan="3">'+breakdown.after.map(function(note){return '<p>'+esc(note).replace(/\n/g,'<br>')+'</p>';}).join('')+'</td></tr>':'');
  }
  function quotePhotographyNotice(){
    return '<p class="qp-photo-notice"><b>행사 촬영·홍보 활용 안내</b><br>'
      +'메가스팟은 공간 이용 사례 소개 및 광고·홍보를 목적으로 행사장 전경, 공간 연출, 음식 및 행사 진행 모습을 촬영할 수 있습니다. '
      +'참석자가 포함된 사진은 얼굴 및 개인 식별 정보를 비식별 처리한 후 메가스팟 공식 홈페이지, SNS 및 광고·홍보 콘텐츠에 활용될 수 있습니다. '
      +'촬영 및 홍보 활용을 원하지 않으시는 경우 사전에 말씀해 주시기 바랍니다.</p>';
  }
  function renderSheet(){
    var q=R.q, C=M.CONFIG||{}, now=new Date(), stamp=savedQuoteCreatedAt?savedQuoteCreatedAt.slice(0,10).replace(/-/g,'.'):now.getFullYear()+'.'+(now.getMonth()+1)+'.'+now.getDate();
    if(Q.foodOnly){renderFoodSheet(C,stamp);return;}
    var hasFoodBreakdown=false;
    var rows=R.lines.map(function(l){ return '<tr><td>'+esc(l.label)+'</td><td>'+esc(l.desc)+'</td><td>'+esc(quoteLineAmount(l))+'</td></tr>'; }).join('');
    if(R.disc) rows+='<tr><td>'+esc(R.discLabel)+'</td><td>'+esc(Q.discWhy||'')+'</td><td>−'+esc(won(R.disc))+'</td></tr>';
    R.extras.forEach(function(x){
      var buffet=quoteBuffet(x), breakdown=quoteFoodBreakdown(x);
      if(breakdown){hasFoodBreakdown=true;rows+=foodQuotePrintRows(breakdown);return;}
      var service=buffet||(x.kind==='cocktail'&&x.cocktail?{...x.cocktail,kind:'cocktail',amount:x.amount,included:true}:null);
      var rec=x.kind==='reception'&&window.MEGASPOT_RECEPTION_CALC.forDocument(x.reception,x.amount),detail='';
      if(rec){detail=(rec.provider==='cafefriends'?'케이터링 ':'식사 ')+(rec.people?rec.people+'명':'인원 상담')+' · '+rec.formatName;if(rec.meal_time)detail+='\n식사 시작 시간: '+rec.meal_time;if(rec.unitPrice!=null)detail+='\n1인 '+won(rec.unitPrice)+' × '+rec.people+'명 = '+won(rec.food);if(rec.fee!=null)detail+='\n'+rec.feeName+' '+won(rec.fee);if(rec.price_basis==='manual')detail+='\n직접 입력한 1인 금액 기준';if(rec.price_basis==='budget')detail+='\n예산 기준 예상 금액 · 메뉴·제공량 상담 후 확정';if(rec.menuNames&&rec.menuNames.length)detail+='\n희망 메뉴: '+rec.menuNames.join(', ');detail+=rec.vat_excluded===true?(rec.supply!=null&&rec.vat!=null?'\n공급가액 '+won(rec.supply)+' + 부가세 10% '+won(rec.vat)+' · 부가세 포함':'\n부가세 포함'):'\n이전 저장 금액 · 부가세 조건 확인 필요';}
      if(service)detail=quoteFoodRows(service,true).map(function(r){return r[0]+': '+r[1];}).join('\n');
      rows+='<tr><td>'+esc(rec?'케이터링 · '+rec.courseName:service?(service.kind==='catering'?'출장뷔페':'출장 칵테일'):x.label)+'</td><td>'+esc(detail).replace(/\n/g,'<br>')+'</td><td>'+(x.amount<0?'−'+esc(won(-x.amount)):esc(won(x.amount)))+'</td></tr>';
    });
    if(Q.receptionRequested&&Q.reception_request&&Q.reception_request.total==null){var pending=Q.reception_request;rows+='<tr><td>케이터링 상담 구성</td><td>'+esc((pending.courseName||'맞춤 구성')+' · '+(pending.people?pending.people+'명':'인원 상담')+' · '+pending.formatName+(pending.meal_time?'\n식사 시작 시간: '+pending.meal_time:'')+(pending.menuNames&&pending.menuNames.length?'\n희망 메뉴: '+pending.menuNames.join(', '):'')+(pending.request_note?'\n요청: '+pending.request_note:'')).replace(/\n/g,'<br>')+'</td><td>상담 후 견적<br><small>합계 미포함</small></td></tr>';}
    var refund=R.refund.map(function(x){ return '<span>'+esc(x.k)+' <b>'+Math.round(x.rate*100)+'%</b></span>'; }).join('');
    $('#quote-print').innerHTML='<div class="qp'+(hasFoodBreakdown?' qp-with-food':'')+'">'
      +(quoteSettlement?.cancellation?'<p class="qp-small"><b>예약 취소·환불 정산 안내</b> · 아래 이용 조건은 원래 견적의 참고 내역이며, 공간 이용을 확정하지 않습니다.</p>':'')+'<header class="qp-head"><div><div class="qp-logo">MEGA<b>SPOT</b></div><div class="qp-sub">'+esc(spaceName(Q.space))+' · '+esc(D.address||'서울 광진구 화양동 10-1 한아름건물 2층')+'</div></div><div class="qp-meta"><b>견 적 서</b><span>견적번호 '+esc(Q.quoteNo||'(저장 전)')+'</span><span>작성일 '+esc(stamp)+'</span><span>유효기간 '+esc(E.kdateY(R.validUntil))+'까지</span></div></header>'
      +(quoteHistorical?'<p class="qp-small">변경 전 견적 원본 · 현재 문의 조건·금액과 다를 수 있습니다.</p>':'')
      +'<h1 class="qp-title">'+esc(Q.customer?Q.customer+' 귀하':spaceName(Q.space)+' 이용 견적')+'</h1>'
      +'<table class="qp-cond"><tbody>'
      +'<tr><th>이용일</th><td>'+esc(E.kdateY(q.date))+(q.day.holiday?' · '+esc(q.day.holiday):'')+' <span class="qp-tag">'+esc(q.colLabel)+' 요금</span></td><th>이용 시간</th><td>'+esc(q.range)+'</td></tr>'
      +'<tr><th>대관 인원</th><td>'+q.people+'명</td><th>모임 유형</th><td>'+esc(PUR[Q.purpose]||'—')+'</td></tr>'
      +((Q.phone||Q.email)?'<tr><th>연락처</th><td colspan="3">'+esc([Q.phone,Q.email].filter(Boolean).join(' · '))+'</td></tr>':'')
      +'</tbody></table>'
      +'<table class="qp-lines"><thead><tr><th>항목</th><th>내용</th><th>금액</th></tr></thead><tbody>'+rows+'</tbody>'
      +'<tfoot><tr><th colspan="2">합계 <small>'+esc(quoteVatNote())+'</small></th><th>'+esc(won(R.total))+'</th></tr><tr><td colspan="2">'+esc(D.deposit.label)+' (별도 · 이용 뒤 확인 후 반환)</td><td>'+esc(won(R.deposit))+'</td></tr></tfoot></table>'
      +quoteSettlementHtml()
      +window.MEGASPOT_QUOTE_POLICY.bannerHtml(Q.space,Q.opts&&Q.opts.banner)
      +(Q.note?'<ul class="qp-notes"><li>'+esc(Q.note).replace(/\n/g,'<br>')+'</li></ul>':'')
      +'<div class="qp-grid"><div><h3>기본 제공 (무료)</h3><p>'+D.included.map(function(i){ return esc(i.label); }).join(' · ')+'</p><h3>취소 시 환불 기준 (이용일 '+esc(E.kdate(q.date))+' 기준)</h3><p class="qp-refund">'+(refund||'—')+'</p><p class="qp-small">'+esc(D.refundNote)+' '+esc(D.corporate)+'</p></div>'
      +'<div class="qp-contact"><h3>문의</h3><p>전화 '+esc(C.phone||'')+'<br>이메일 '+esc(C.inquiryEmail||C.email||'')+'<br>카카오톡 '+esc(String(C.kakaoChannel||'').replace(/^https?:\/\//,''))+'<br>홈페이지 megaspot.kr</p><img src="/assets/img/brand/kakao-qr.svg" alt="카카오톡 문의 채널 QR코드" width="88" height="88"></div></div>'
      +'<footer class="qp-foot">이 견적은 유효기간까지 같은 조건으로 적용합니다. 예약금 결제가 끝나면 예약이 확정되며, 날짜·시간·인원이 바뀌면 금액을 다시 안내드립니다. '+esc(D.version)+quotePhotographyNotice()+'</footer></div>'
      +window.MEGASPOT_QUOTE_POLICY.html(spaceName(Q.space));
  }
  // 출장뷔페(식음료 단독) 견적서의 문의 전화는 대관 대표 번호와 다릅니다.
  var FOOD_QUOTE_PHONE='010-8540-1886';
  function renderFoodSheet(contact,stamp){
    var tax=foodQuoteTax();
    var time=foodQuoteTimeText(Q);
    var onlyBuffet=false;
    var rows=R.extras.map(function(row){
      var breakdown=quoteFoodBreakdown(row);
      if(breakdown){onlyBuffet=breakdown.kind==='catering'&&R.extras.length===1;return foodQuotePrintRows(breakdown);}
      var details=foodQuoteDetails(row).map(function(detail){return detail[0]+': '+detail[1];}).join('\n');
      return '<tr><td>'+esc(foodLabels[row.kind])+'</td><td>'+esc(details).replace(/\n/g,'<br>')+'</td><td>'+esc(won(row.amount))+'</td></tr>';
    }).join('');
    var hasTax=Number.isSafeInteger(tax.supply)&&Number.isSafeInteger(tax.vat)&&tax.supply+tax.vat===R.total;
    var summary=onlyBuffet?'':'<tfoot>'+(hasTax?'<tr><td colspan="2">공급가액</td><td>'+esc(won(tax.supply))+'</td></tr><tr><td colspan="2">부가세</td><td>'+esc(won(tax.vat))+'</td></tr>':'')
      +'<tr><th colspan="2">합계'+(hasTax?' <small>부가세 포함</small>':'')+'</th><th>'+esc(won(R.total))+'</th></tr></tfoot>';
    $('#quote-print').innerHTML='<div class="qp"><header class="qp-head"><div><div class="qp-logo">MEGA<b>SPOT</b></div><div class="qp-sub">출장 식음료 서비스</div></div>'
      +'<div class="qp-meta"><b>식음료 견적서</b><span>견적번호 '+esc(Q.quoteNo||'(저장 전)')+'</span><span>작성일 '+esc(stamp)+'</span><span>유효기간 '+esc(E.kdateY(R.validUntil))+'까지</span></div></header>'
      +'<h1 class="qp-title">'+esc(Q.customer?Q.customer+' 귀하':'식음료 서비스 견적')+'</h1>'
      +'<table class="qp-cond"><tbody><tr><th>행사 장소</th><td colspan="3">'+esc(Q.location||'미정')+'</td></tr>'
      +'<tr><th>행사일</th><td'+(Q.people?'':' colspan="3"')+'>'+esc(Q.date?E.kdateY(Q.date):'미정')+'</td>'+(Q.people?'<th>행사 인원</th><td>'+Q.people+'명</td>':'')+'</tr>'
      +(time?'<tr><th>행사 시간</th><td colspan="3">'+esc(time)+'</td></tr>':'')
      +((Q.phone||Q.email)?'<tr><th>연락처</th><td colspan="3">'+esc([Q.phone,Q.email].filter(Boolean).join(' · '))+'</td></tr>':'')
      +'</tbody></table><table class="qp-lines"><thead><tr><th>항목</th><th>내용</th><th>금액</th></tr></thead><tbody>'+rows+'</tbody>'+summary+'</table>'
      +(Q.cancellationTerms?'<ul class="qp-notes">'+foodCancellationLines(Q.cancellationTerms).map(function(row){
        return '<li>'+esc(row[0]+' '+row[1]).replace(/\n/g,'<br>')+'</li>';
      }).join('')+'</ul>':'')
      +(Q.note?'<ul class="qp-notes"><li>'+esc(Q.note).replace(/\n/g,'<br>')+'</li></ul>':'')
      +'<footer class="qp-foot">'+esc([FOOD_QUOTE_PHONE,contact.inquiryEmail||contact.email,'megaspot.kr'].filter(Boolean).join(' · '))+quotePhotographyNotice()+'</footer></div>';
  }
  function loadRecentQuotes(){
    A('/quotes').then(function(r){ var l=(r.items||[]).slice(0,12);
      $('#q-recent').innerHTML=l.length?l.map(function(q){ var input=q.data?.input, schedule=[q.event_date?kd(q.event_date):'',input?.foodOnly?foodQuoteTimeText(input):''].filter(Boolean).join(' · '); return '<div class="adm-row"><div class="r1"><b>'+esc(q.customer||'(고객명 없음)')+'</b><span class="small">'+esc(won(q.total))+'</span></div><div class="r3"><span>'+esc(q.quote_no)+(q.data?.multiday?' · 연속 대관':'')+(q.data?.input?.foodOnly?' · 식음료 단독'+(q.data.input.location?' · '+esc(q.data.input.location):''):'')+(q.inquiry_ref?' · '+esc(q.inquiry_ref):'')+(schedule?' · '+esc(schedule):'')+'</span><button class="btn btn-light btn-sm" type="button" data-recent="'+esc(q.quote_no)+'">열기</button>'+(input?.foodOnly?'<button class="btn btn-light btn-sm" type="button" data-food-quote-register="'+esc(q.quote_no)+'">'+(q.food_inquiry_ref?'기존 문의에 견적 적용':'문의 선택·예약 등록')+'</button>':'')+(!q.inquiry_ref&&!q.food_inquiry_ref?'<button class="btn btn-light btn-sm q-del" type="button" data-del-quote="'+esc(q.quote_no)+'" title="이 견적을 목록에서 삭제">삭제</button>':'')+'</div></div>'; }).join(''):emptyMsg('저장한 견적이 없습니다.');
      $$('#q-recent [data-food-quote-register]').forEach(function(b){b.onclick=function(){
        openFoodQuote(l.find(function(q){return q.quote_no===b.dataset.foodQuoteRegister;}));
      };});
      $$('#q-recent [data-del-quote]').forEach(function(b){ b.onclick=function(){ var no=b.dataset.delQuote, q=l.find(function(x){return x.quote_no===no;})||{};
        if(!confirm('견적 '+no+(q.customer?' ('+q.customer+')':'')+'을(를) 삭제할까요?\n삭제하면 최근 저장한 견적 목록에서 사라집니다.'))return;
        b.disabled=true; A('/quotes/'+encodeURIComponent(no),{method:'DELETE'}).then(function(){ M.toast('견적 '+no+'을(를) 삭제했습니다.'); loadRecentQuotes(); }).catch(function(e){ b.disabled=false; if(!guard(e))M.toast(e.message); });
      };});
      $$('#q-recent [data-recent]').forEach(function(b){ b.addEventListener('click', function(){ var q=l.filter(function(x){ return x.quote_no===b.dataset.recent; })[0]; if(q){ loadSavedQuote(q, q.inquiry_ref); window.scrollTo(0,0); } }); });
    }).catch(fail($('#q-recent')));
  }
  if(E&&D){ fillForm(); }

  /* =================== 출장뷔페 =================== */
  // 가격·메뉴는 홈페이지와 같은 assets/js/data/catering.js(고객 안내 판매가, 부가세 별도)를 씁니다.
  // 발주처 연락처와 1인 수수료는 서버 settings 표(settings/catering)에만 저장해 홈페이지 파일에는 남기지 않습니다.
  var CC=window.MEGASPOT_CATERING_CALC||null, CD=CC?CC.data:null, CSET=null;
  var CT_POLICY=window.MEGASPOT_FOOD_SERVICES.cateringPolicy;
  var CT_GUIDE=[CT_POLICY.setup,CT_POLICY.meal+' '+CT_POLICY.clearing,CT_POLICY.tableware];
  function blankCT(){ return { ref:'', space:DEFAULT_SPACE, customer:'', phone:'', date:'', time:'', rent:'', people:60, course:'classic', bbq:'', bbq_extras:{}, beer:0, soju:0, canned_beer:0, ice:'', custom_items:[], fee:CD?CD.delivery.fee:100000, note:'', target:null, oref:'', order:null, status:'pending' }; }
  var CT=blankCT();
  var CT_CHECK=[
    ['세팅·식사·철수 시간',CT_GUIDE[0]+' '+CT_GUIDE[1]+' 메가스팟 대관 시 세팅부터 철수까지 대관 시간 안에 들어가는지 확인'],
    ['기본 식기류',CT_POLICY.tableware],
    ['식사 인원','소규모 베이직·스페셜은 20~29명은 20인 코스 단가, 30~39명은 30인 코스 단가로 계산. 베이직~시그니처는 40인부터, VIP 스페셜은 50인부터'],
    ['예산·행사 성격 → 코스 추천','식사 위주면 베이직·클래식, 손님 대접이면 프리미엄 이상'],
    ['밥·국 선택 (택1 메뉴)','볶음밥/영양찰밥, 국 종류 등 코스 메뉴의 택1 항목'],
    ['바베큐·생맥주','뒤풀이·파티면 함께 권하기. 생맥주는 1통 약 40잔'],
    ['알레르기·못 먹는 재료','견과류·갑각류·채식 인원 등 — 메모에 적어 발주 메모로 전달'],
    ['세금계산서·증빙','필요하면 사업자 정보 받기'],
    ['견적·결제 안내','대관료와 출장뷔페를 항목별로 나눈 견적 보내기 (대관 견적에 넣기)'],
    ['발주','결제 확인 뒤 발주 메모로 주문하고, 주문 확인 받기'],
    ['최종 인원 재확인','행사 전에 최종 인원·식사 시간·세팅 위치를 한 번 더 확인']
  ];
  function ctFaq(){
    var c=CC.courses(), small=c.filter(function(x){ return x.kind==='tiered'; }), per=c.filter(function(x){ return x.kind==='per' && x.group!=='light'; }), lt=c.filter(function(x){ return x.group==='light'; });
    var lo=Math.min.apply(null, per.map(function(x){ return x.price; })), hi=Math.max.apply(null, per.map(function(x){ return x.price; }));
    var fee=won(CD.delivery.fee);
    return [
      ['가격이 얼마인가요?', '출장뷔페는 1인 '+won(lo)+'(베이직)부터 '+won(hi)+'(VIP 스페셜)까지 있습니다. 소규모 코스는 '+small.map(function(x){return x.name+' ('+CC.priceText(x)+')';}).join(', ')+'입니다. 20~29명은 20인 코스 단가, 30~39명은 30인 코스 단가에 실제 인원을 곱합니다. 금액은 부가세 별도이고, 주문 1건마다 출장·세팅비 '+fee+'이 더해집니다. 코스별 메뉴와 예상 금액은 megaspot.kr/catering/ 에서 바로 확인하실 수 있습니다.'],
      ['몇 명부터 되나요?', '출장뷔페는 20인부터 주문할 수 있습니다. 소규모 베이직·스페셜은 20~39명까지 실제 인원에 해당 구간 단가를 곱해 계산합니다. 40인부터는 베이직~시그니처 코스, 50인부터는 VIP 스페셜까지 고르실 수 있습니다. 20인보다 적은 모임은 외부 음식이나 배달 음식을 가져오셔도 괜찮습니다.'],
      ['세팅과 식사는 몇 시간인가요?', CT_GUIDE[0]+' '+CT_GUIDE[1]+' 메가스팟을 대관할 때는 세팅부터 철수까지 대관 시간에 포함해 주세요.'],
      ['식기류도 제공되나요?', CT_POLICY.tableware],
      ['메뉴를 바꿀 수 있나요?', '코스 안의 택1 메뉴(밥·국 등)는 고르실 수 있고, 계절과 식재료 수급에 따라 일부 메뉴는 같은 급의 다른 요리로 바뀔 수 있습니다. 알레르기나 피해야 할 재료가 있으면 미리 알려 주세요. 최대한 맞춰 준비하겠습니다.'],
      ['남은 음식 포장되나요?', '위생 문제로 남은 음식은 포장해 드리지 않는 것이 원칙입니다. 음식물 쓰레기와 그릇·집기는 수거할 때 함께 정리합니다.'],
      ['인원이 바뀌면요?', '최종 인원은 행사 전에 한 번 더 확인드리고, 바뀐 인원으로 금액을 다시 안내드립니다. 식재료 준비가 시작된 뒤에는 인원을 줄이거나 취소할 때 비용이 생길 수 있어요.'],
      ['다과만 준비할 수도 있나요?', '네. 한입 파티 요리에 커피·음료가 나오는 '+lt.filter(function(x){ return /^party/.test(x.id); }).map(function(x){ return x.name+'(1인 '+won(x.price)+')'; }).join(', ')+'가 있고, 한식 한 상이 필요하면 '+lt.filter(function(x){ return x.id==='galbi'; }).map(function(x){ return x.name+'(1인 '+won(x.price)+')'; }).join('')+'도 있습니다. 모두 부가세 별도이고 인원과 일정에 따라 가능 여부를 확인해 드려요.'],
      ['행사 소품도 되나요?', '테이프 커팅 세트, 케이크 커팅 세트(3단 케이크·샴페인), 얼음조각, 칵테일바, 접수대·방명록, 현수막도 행사에 맞춰 함께 준비할 수 있습니다. 비용은 행사 내용을 듣고 따로 안내드릴게요.'],
      ['바베큐·생맥주도 되나요?', '네. 바베큐는 현장에서 통돌이로 조리하며, 반두(20~25명)부터 110kg까지, 생맥주는 1통(20,000cc, 약 40잔) '+won(CD.beer.price)+' 단위로 주문할 수 있습니다(부가세 별도). 생맥주는 설치·서빙과 잔, 냉각기가 함께 나옵니다.'],
      ['결제는 어떻게 하나요?', '대관료와 출장뷔페 금액을 항목별로 나눈 견적을 보내드리고, 안내드린 방법으로 결제해 주시면 주문이 확정됩니다. 세금계산서가 필요하면 사업자 정보를 알려 주세요.']
    ];
  }
  window.addEventListener('food-pricing-updated',function(e){if(e.detail.service!=='catering')return;var oldFee=CT.fee;if(!CT.order&&!CT.savedCatering&&(!oldFee||oldFee===100000))CT.fee=CD.delivery.fee;ctFill();ctCalc();$('#ct-check').dataset.done='';ctStatic();});
  function ctMarkup(){ return CSET?(+CSET.markup||0):null; }
  function loadCatering(){
    if(!CC){ $('#ct-result').innerHTML='<div class="empty">출장뷔페 자료(catering.js)를 불러오지 못했습니다.</div>'; return; }
    ctFill(); ctCalc(); ctStatic(); ctPickCollapse(!!CT.target);
    if(!ctEditingQuoteDraft()){loadCtTargets();loadCtOrders();}
    if(!CSET) A('/settings/catering').then(function(r){ CSET=r.value; ctVendorFill(r); ctCalc(); }).catch(function(e){ if(!guard(e)) $('#cv-state').textContent=e.message||'발주처 정보를 불러오지 못했습니다.'; });
  }
  function ctEditingQuoteDraft(){return !!CT.standaloneQuote;}
  function ctFill(){
    $('#ct-customer').value=CT.customer; $('#ct-phone').value=CT.phone; $('#ct-date').value=CT.date;
    if(window.MEGASPOT_FOOD_TIME)$('#ct-time').innerHTML=window.MEGASPOT_FOOD_TIME.options(CT.time);
    $('#ct-time').value=CT.time;
    $('#ct-people').value=CT.people||''; $('#ct-fee').value=CT.fee; $('#ct-note').value=CT.note;
    var timeHint=$('#ct-time-hint');if(timeHint)timeHint.textContent=CT.rent?'대관 시간 '+CT.rent:'';
    $('#ct-courses').innerHTML=CC.courses(CT.course).map(function(c){
      var p=CC.priceText(c);
      return '<label class="ct-c'+(CT.course===c.id?' on':'')+'"><input type="radio" name="ct-course" value="'+c.id+'"'+(CT.course===c.id?' checked':'')+'><b>'+esc(c.name)+'</b><small>'+esc(p)+'</small></label>';
    }).join('')+'<label class="ct-c none'+(!CT.course?' on':'')+'"><input type="radio" name="ct-course" value=""'+(!CT.course?' checked':'')+'><b>뷔페 없음</b><small>추가 옵션만 선택</small></label>';
    $('#ct-bbq').innerHTML=CC.bbqOptions(CT.bbq); $('#ct-beer').innerHTML=CC.beerOptions(CT.beer);
    $('#ct-soju').value=CT.soju||0; $('#ct-soju-price').textContent=won(CD.soju.price);
    $('#ct-canned-beer').value=CT.canned_beer||0; $('#ct-canned-beer-price').textContent=won(CD.cannedBeer.price);
    $('#ct-ice').innerHTML=CC.iceOptions(CT.ice);
    ctCustomMount(); CIT.set($('#ct-custom'),CT.custom_items);
    $('#ct-bbq-extra-fields').innerHTML=CC.bbqExtraFields('ct-bbq-extra','ct_bbq_extra',CT.bbq_extras);
    $('#ct-bbq-extras').hidden=!CT.bbq;
    var foodOnly=!!CT.standaloneQuote?.foodOnly;
    var editingQuote=ctEditingQuoteDraft();
    ['#ct-pick','#ct-save-box','#ct-board','#ct-reset'].forEach(function(id){$(id).hidden=editingQuote;});
    ['#ct-customer','#ct-phone','#ct-date'].forEach(function(id){$(id).readOnly=editingQuote;});
    $('#ct-link').innerHTML=ctLinkHtml();
    var o=$('#ct-open-ref'); if(o) o.addEventListener('click', function(){ openInquiry(CT.ref); });
    var u=$('#ct-unlink'); if(u) u.addEventListener('click', function(){ CT.target=null; CT.ref=''; CT.oref=''; CT.order=null; CT.status='pending'; CT.loading=false; ctRememberSaved(null); ctFill(); ctCalc(); ctPickCollapse(false); drawCtTargets(); });
    $('#ct-copy-menu').disabled=!!CT.loading; $('#ct-copy-order').disabled=!!CT.loading;
    $('#ct-to-quote').textContent=canSaveQuoteMealRevision(CT.standaloneQuote)?'변경 적용 및 견적 저장':foodOnly?'식음료 견적에 반영 →':CT.standaloneQuote?'이 견적에 변경 반영 →':'대관 견적에 넣기 →';
    $('#ct-include-booking').checked=!!(CT.order&&CT.order.include_in_booking);ctSaveUi();
  }
  // 직접 추가 품목 (이름·수량·단가) — admin-custom-items.js
  var CIT=window.MEGASPOT_CUSTOM_ITEMS_UI;
  function ctCustomMount(){ var box=$('#ct-custom'); if(!box||box.dataset.mounted) return; box.dataset.mounted='1'; box.innerHTML=CIT.html('직접 추가 품목'); CIT.bind(box,function(){ ctCalc(); }); }
  function ctRead(){
    CT.customer=$('#ct-customer').value.trim(); CT.phone=$('#ct-phone').value.trim(); CT.date=$('#ct-date').value; CT.time=$('#ct-time').value.trim();
    CT.people=Math.max(0, Math.min(999, parseInt($('#ct-people').value,10)||0));
    var fv=$('#ct-fee').value; CT.fee=fv===''?CD.delivery.fee:Math.max(0, Math.round(+fv||0));
    var r=$('#ct-courses input:checked'); CT.course=r?r.value:'';
    CT.bbq=$('#ct-bbq').value;
    var bbqExtras=$('#ct-bbq-extras');
    if(!CT.bbq&&!bbqExtras.hidden)$$('#ct-bbq-extra-fields input').forEach(function(input){ input.value='0'; });
    bbqExtras.hidden=!CT.bbq;
    CT.bbq_extras=CT.bbq?CC.readBbqExtras($('#ct-form'),'ct_bbq_extra'):{};
    CT.beer=+$('#ct-beer').value||0; CT.soju=CC.sojuCount($('#ct-soju').value);
    CT.canned_beer=CC.cannedBeerCount($('#ct-canned-beer').value);
    CT.ice=$('#ct-ice').value; CT.note=$('#ct-note').value.trim();
    CT.custom_items=$('#ct-custom').dataset.mounted?CIT.read($('#ct-custom')):(CT.custom_items||[]);
    $$('#ct-courses .ct-c').forEach(function(l){ l.classList.toggle('on', l.querySelector('input').checked); });
  }
  var CR=null;
  function ctCalc(){
    if(!CC||CT.loading) return; ctRead(); CR=CC.quote(CT); var r=CR, c=r.course;
    var saved=ctMatchesSaved(CT.savedCatering)?CT.savedCatering:null;
    [['soju','#ct-soju-price',CD.soju],['canned_beer','#ct-canned-beer-price',CD.cannedBeer]].forEach(function([key,selector,item]){
      var quantity=saved?.[key], price=won(item.price);
      if(quantity>0){
        var line=saved.lines?.find(function(row){return row.key===key;}), unit=line?.unitPrice;
        if(unit==null&&Number.isSafeInteger(line?.amount)&&line.amount%quantity===0)unit=line.amount/quantity;
        price=Number.isSafeInteger(unit)?won(unit)+' (저장 단가)':'저장 단가 확인 필요';
      }
      $(selector).textContent=price;
    });
    var savedIcePrice=saved?.lines?.find(function(row){return row.key==='ice';})?.amount;
    Array.from($('#ct-ice').options).forEach(function(option){
      var ice=CD.ice.rows.find(function(row){return row.id===option.value;});
      if(!ice)return;
      var price=saved&&ice.id===saved.ice?(savedIcePrice==null?'저장 단가 확인 필요':won(savedIcePrice)+' (저장 단가)'):won(ice.price);
      option.textContent=ice.name+' · '+price;
    });
    if(saved){
      $('#ct-result').innerHTML='<h2>저장된 출장뷔페 금액</h2><div class="q-cond">'+esc([CT.date?kd(CT.date):'',CT.time?CT.time+' 식사 시작':'식사 시간 미정'].filter(Boolean).join(' · '))+'</div><strong>'+esc(won(saved.total))+'</strong><p class="tiny muted">부가세 포함 · 같은 품목과 수량이면 저장 단가를 유지합니다.</p>';
      $('#ct-internal').innerHTML='<p class="small muted">저장된 출장뷔페 구성입니다.</p>';
      return;
    }
    if(r.requiresConsultation){ $('#ct-result').innerHTML='<h2>상담 후 견적 · 합계 미포함</h2><p class="q-notes" role="status">'+esc(r.warn[0])+'</p>'; $('#ct-internal').innerHTML='<p class="small muted">인원에 맞는 코스를 정한 뒤 판매가·공급가·발주 금액을 계산합니다.</p>'; return; }
    if(r.empty){ $('#ct-result').innerHTML='<h2>고객 안내 금액</h2><div class="empty small">코스나 추가 옵션을 고르면 금액이 나옵니다.</div>'; $('#ct-internal').innerHTML='<div class="empty small">—</div>'; return; }
    var rows=r.lines.map(function(l){ return '<tr><td>'+esc(l.label)+'</td><td>'+esc(won(l.amount))+'</td></tr>'; }).join('');
    var cond=[CT.date?kd(CT.date):'', CT.time?CT.time+' 식사':'', (CT.people||r.billPeople)?(CT.people||r.billPeople)+'명':''].filter(Boolean).join(' · ');
    $('#ct-result').innerHTML='<div class="row between"><h2>고객 안내 금액</h2><span class="small muted">'+esc(CD.version)+' · 부가세 별도 가격 기준</span></div>'
      +(cond||CT.customer?'<div class="q-cond">'+(CT.customer?'<b>'+esc(CT.customer)+'</b><br>':'')+esc(cond)+'</div>':'')
      +'<table class="q-table"><tbody>'+rows+'</tbody><tfoot><tr><td>공급가</td><td>'+esc(won(r.supply))+'</td></tr><tr><td>부가세 10%</td><td>'+esc(won(r.vat))+'</td></tr>'
      +'<tr class="sum"><td>합계 <small>부가세 포함</small></td><td>'+esc(won(r.total))+'</td></tr>'
      +(c?'<tr><td>1인당 <small>계산 기준 '+r.billPeople+'명</small></td><td>약 '+esc(won(Math.round(r.perPerson/100)*100))+'</td></tr>':'')+'</tfoot></table>'
      +(c&&CT.status!=='cancelled'?'<section class="mt-2"><h3 class="h-s">출장뷔페 이용 안내</h3><ul class="q-notes">'+CT_GUIDE.map(function(line){return '<li>'+esc(line)+'</li>';}).join('')+'</ul></section>':'')
      +(r.warn.length?'<ul class="q-notes">'+r.warn.map(function(w){ return '<li>'+esc(w)+'</li>'; }).join('')+'</ul>':'')
      +(CT.fee!==CD.delivery.fee?'<p class="tiny muted mt-1">출장·세팅비를 기본값('+esc(won(CD.delivery.fee))+')에서 '+esc(won(CT.fee))+'(으)로 바꿨습니다.</p>':'');
    ctInternal();
  }
  function ctVendorLines(){
    var pricing=(window.MEGASPOT_FOOD_ADMIN_PRICES||{}).catering;if(!pricing||!CR||CR.empty||CR.requiresConsultation)return null;
    var lookup={};pricing.forEach(function(row){lookup[row.id]=row;});
    var customSale=0;
    var lines=CR.lines.filter(function(l){ if(l.custom){ customSale+=l.amount; return false; } return true; }).map(function(l){
      var id=l.key,quantity=l.key==='beer'?CR.beer:l.key==='soju'?CR.soju:1;
      if(l.key==='course'){
        id+='.'+CR.course.id;
        if(CR.course.kind==='tiered'){id+='.'+CR.course.tierPeople;quantity=CR.billPeople/CR.course.tierPeople;}
        else if(CR.course.kind==='flat')id+='.'+CR.billPeople;
        else quantity=CR.billPeople;
      }else if(l.key==='bbq')id+='.'+CR.bbq.id;
      else if(l.key==='ice')id+='.'+CR.ice.id;
      else if(l.key==='canned_beer'){id='cannedBeer';quantity=CR.canned_beer;}
      else if(l.key.indexOf('bbqExtra.')===0)quantity=CR.bbqExtras.find(function(extra){ return 'bbqExtra.'+extra.id===l.key; }).quantity;
      var row=lookup[id],vendor=row&&row.vendor_supply!==null?Math.round(row.vendor_supply*quantity):null;
      if(l.key==='delivery'&&row&&l.amount!==row.sale_price)vendor=row.vendor_supply;
      return {label:l.label,key:l.key,amount:l.amount,vendor:vendor,cut:vendor===null?null:l.amount-vendor,people:l.people||0};
    });
    if(lines.some(function(l){return l.vendor===null;}))return {lines:lines,unknown:true,customSale:customSale};
    var vSup=lines.reduce(function(a,x){return a+x.vendor;},0),cut=CR.supply-customSale-vSup;return {lines:lines,customSale:customSale,vSup:vSup,vVat:Math.round(vSup*CD.vat),cut:cut,cutVat:Math.round(cut*(1+CD.vat))};
  }
  function ctInternal(){var box=$('#ct-internal'),v=ctVendorLines();if(!v){box.innerHTML='<p class="small muted">공급가 가격표를 불러오는 중…</p>';return;}
    box.innerHTML='<table class="q-table ct-int"><thead><tr><td>항목</td><td>판매가</td><td>공급가</td><td>마진</td></tr></thead><tbody>'+v.lines.map(function(x){return '<tr><td>'+esc(x.label)+'</td><td>'+won(x.amount)+'</td><td>'+(x.vendor===null?'미입력':won(x.vendor))+'</td><td>'+(x.cut===null?'—':won(x.cut))+'</td></tr>';}).join('')+'</tbody>'+(!v.unknown?'<tfoot><tr><td>부가세 별도 합계'+(v.customSale?' <small>직접 추가 품목 제외</small>':'')+'</td><td>'+won(CR.supply-v.customSale)+'</td><td>'+won(v.vSup)+'</td><td>'+won(v.cut)+'</td></tr></tfoot>':'')+'</table><p class="tiny muted mt-1">위 공급가·판매가 관리에서 저장한 항목별 가격으로 계산합니다. 공급가 미입력 항목이 있으면 발주 합계를 확정하지 않습니다.</p>'+(v.customSale?'<p class="tiny muted">직접 추가 품목('+won(v.customSale)+')은 공급가 기준이 없어 위 표와 마진에서 뺐습니다. 원가는 따로 확인해 주세요.</p>':'');}
  function ctCustText(){
    if(CR&&CR.requiresConsultation)return CC.summary(CR);
    var r=CR, c=r.course, cp=custParts(CT.customer), L=[], row=ctQuoteRow();
    var breakdown=quoteFoodBreakdown({...row,catering:{...row.catering,status:'pending'}},false);
    L.push('[메가스팟 출장뷔페 견적 안내]');
    L.push((cp[0]?cp[0]+' 님, ':'')+'문의하신 출장뷔페 구성으로 안내드립니다.');
    L.push('');
    if(cp[0]) L.push('· 고객: '+cp[0]+(cp[1]?' ('+cp[1]+')':''));
    if(CT.date) L.push('· 행사일: '+E.kdateY(CT.date));
    if(c) L.push('· 코스: '+c.name+' (요리 '+c.dishes+'종)');
    if(r.bbq) L.push('· 바베큐 제공 인원: '+r.bbq.people,'· '+CD.bbq.note);
    if(r.beer) L.push('· 생맥주: '+r.beer+'통 ('+CD.beer.unit+', 약 '+(r.beer*CD.beer.cups)+'잔)');
    L.push('',...window.MEGASPOT_INQUIRY_OVERVIEW.quoteFoodText('catering',breakdown));
    if(c && c.live && r.billPeople>=CC.liveMin(c)) L.push('· '+CC.liveMin(c)+'인 이상이라 즉석 코너('+c.live.replace(/ — .*/,'')+')가 함께 운영됩니다.');
    if(CT.note){ L.push(''); L.push('· 요청: '+CT.note); }
    L.push('');
    if(c&&CT.status!=='cancelled'){
      L.push('코스 메뉴는 아래에서 확인하실 수 있습니다.','https://megaspot.kr/catering/#course-'+c.id);
    }
    if(!CT.standaloneQuote?.foodOnly&&CT.target?.space_id!=='food-only') L.push('메가스팟을 대관할 때는 세팅부터 철수까지 대관 시간에 포함해 주세요. 공간 대관료는 별도입니다.');
    L.push('최종 인원은 행사 전에 한 번 더 확인드리겠습니다.');
    return L.join('\n');
  }
  function ctMenuText(){ return cateringMenuText(CR); }
  // 출장뷔페 코스 메뉴 문구 — 출장뷔페 화면, 문의·예약 상세의 식음료 요약, 진행 건 목록에서 함께 씁니다.
  function cateringMenuText(r){
    var c=r&&r.course; if(!c) return '';
    var menuCourse=CC.course(c.menuCourse);
    var L=['[메가스팟 출장뷔페 · '+c.name+(menuCourse?' · '+menuCourse.name:'')+' 코스 메뉴 · '+c.dishes+'종]'];
    if(c.tierPeople) L.push('· 적용 구간: '+(c.tierPeople===20?'20~29명':'30~39명')+' · 식사 '+r.billPeople+'명');
    Object.keys(c.menu).forEach(function(k){ var v=c.menu[k]; if(v&&v.length) L.push('· '+CD.menuLabels[k]+' ('+v.length+'): '+v.join(', ')); });
    if(c.live) L.push('· 즉석 코너 ('+CC.liveMin(c)+'인 이상): '+c.live);
    if(c.note) L.push('※ '+c.note);
    L.push('※ 메뉴는 계절과 식재료 수급에 따라 일부 달라질 수 있습니다. 원하시는 특정 메뉴가 있다면 상담을 통해 변경 가능합니다.');
    return L.join('\n');
  }
  function ctOrderText(){
    if(CR&&CR.requiresConsultation)return '';
    var r=CR, c=r.course, v=ctVendorLines(), S=CSET||{}, codes=S.codes||{}, L=[];
    L.push('[출장뷔페 주문 요청 — 메가스팟]');
    if(CT.date)L.push('· 행사일: '+E.kdateY(CT.date));
    if(CT.time)L.push('· 식사 시작 시간: '+CT.time);
    L.push('· 장소: 서울 광진구 화양동 10-1 한아름건물 2층 '+spaceName(spaceOk(CT.space))+' (건물 주차 가능)');
    if(CT.rent) L.push('· 대관 시간: '+CT.rent+' (세팅·수거도 이 안에서)');
    if(c){
      var courseLine=v&&v.lines.find(function(x){return x.key==='course';}),tierPrice=courseLine?courseLine.vendor:null,unit=tierPrice===null?null:tierPrice/r.billPeople;
      L.push('· 코스: '+(codes[c.id]||c.name)+' '+r.billPeople+'명'+(c.kind==='flat'?' ('+(r.billPeople>c.tiers[1].people?'공급가 확인 필요':'정액 '+(tierPrice===null?'공급가 미입력':won(tierPrice)))+')':' (1인 '+(unit===null?'공급가 미입력':won(unit))+')'));
      if(CT.people && CT.people!==r.billPeople) L.push('  (실제 인원 '+CT.people+'명)');
      if(CT.status!=='cancelled') CT_GUIDE.forEach(function(line){L.push('· '+line);});
    }
    if(c&&c.tierPeople) L.push('· 코스 기준: '+c.tierPeople+'인 메뉴 · 실제 제공 '+r.billPeople+'명');
    if(r.bbq){
      L.push('· '+CD.bbq.name+': '+r.bbq.size,'· '+CD.bbq.note);
      r.bbqExtras.forEach(function(extra){ L.push('· '+extra.name+' × '+extra.quantity+extra.unit); });
    }
    if(r.beer) L.push('· 생맥주: '+r.beer+'통');
    if(r.soju) L.push('· 소주: '+r.soju+'병');
    if(r.canned_beer) L.push('· '+CD.cannedBeer.name+': '+r.canned_beer+'캔');
    if(r.ice) L.push('· '+r.ice.name+' 1세트');
    (r.custom_items||[]).forEach(function(item){ L.push('· '+item.name+' × '+item.qty+'개 (직접 추가 품목)'); });
    var deliveryLine=v&&v.lines.find(function(x){return x.key==='delivery';});L.push('· 출장비: '+(deliveryLine&&deliveryLine.vendor!==null?won(deliveryLine.vendor):'공급가 미입력'));
    if(v&&!v.unknown) L.push('· 금액: '+won(v.vSup)+' + 부가세 '+won(v.vVat)+' = '+won(v.vSup+v.vVat));
    if(CT.note) L.push('· 요청: '+CT.note);
    L.push('· 현장 연락: 메가스팟 '+((M.CONFIG&&M.CONFIG.phone)||'010-2384-9580'));
    if(S.order_note) { L.push(''); L.push(S.order_note); }
    return L.join('\n');
  }
  function ctCopy(t, msg){
    (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){ M.toast(msg); })
    .catch(function(){ var ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select(); try{ document.execCommand('copy'); M.toast(msg); }catch(e){ M.toast('복사하지 못했습니다.'); } ta.remove(); });
  }
  function ctStatic(){
    if($('#ct-check').dataset.done) return; $('#ct-check').dataset.done='1';
    $('#ct-check').innerHTML=CT_CHECK.map(function(x,i){ return '<label class="ct-ck"><input type="checkbox" data-ck="'+i+'"><span><b>'+esc(x[0])+'</b><small>'+esc(x[1])+'</small></span></label>'; }).join('');
    $('#ct-faq').innerHTML=ctFaq().map(function(x,i){ return '<button type="button" class="ct-fq" data-fq="'+i+'"><b>'+esc(x[0])+'</b><span>'+esc(x[1])+'</span><em>복사</em></button>'; }).join('');
    $('#ct-prices').innerHTML='<div class="ct-pwrap"><table class="ct-ptable"><thead><tr><th>코스</th><th>가격 (부가세 별도)</th><th>부가세 포함</th><th>최소 인원</th><th>요리</th><th>즉석 코너</th></tr></thead><tbody>'
      +CC.courses(CT.course).map(function(c){ var p=c.tiers?c.tiers.map(function(t){ return t.people+'인 '+won(t.price); }).join(' / '):'1인 '+won(c.price), pv=c.tiers?c.tiers.map(function(t){ return won(Math.round(t.price*(1+CD.vat))); }).join(' / '):won(Math.round(c.price*(1+CD.vat)));
        return '<tr><td><b>'+esc(c.name)+'</b></td><td>'+esc(p)+'</td><td>'+esc(pv)+'</td><td>'+(c.kind==='tiered'?'20~39명':c.kind==='flat'?'이전 저장 구성':c.min+'인~')+'</td><td>'+c.dishes+'종</td><td class="small">'+(c.live?esc(CC.liveMin(c)+'인↑ '+c.live.replace(/ — .*/,'')):'—')+'</td></tr>'; }).join('')
      +'<tr><td><b>바베큐</b></td><td colspan="5">'+CD.bbq.rows.map(function(b){ return esc(b.size+' '+won(b.price)); }).join(' · ')+'</td></tr>'
      +'<tr><td><b>생맥주</b></td><td colspan="5">'+esc(CD.beer.unit+' '+won(CD.beer.price)+' (약 '+CD.beer.cups+'잔)')+'</td></tr>'
      +[CD.soju,CD.cannedBeer].map(function(item){
        return '<tr><td><b>'+esc(item.name)+'</b></td><td>'+won(item.price)+'</td><td>'+won(item.price+Math.round(item.price*CD.vat))+'</td><td colspan="3">'+esc(item.unit)+'</td></tr>';
      }).join('')
      +CD.bbq.extras.concat(CD.ice.rows).map(function(item){
        return '<tr><td><b>'+esc(item.name)+'</b></td><td>'+won(item.price)+'</td><td>'+won(item.price+Math.round(item.price*CD.vat))+'</td><td colspan="3">1'+esc(item.unit||'세트')+'</td></tr>';
      }).join('')
      +'<tr><td><b>출장·세팅비</b></td><td colspan="5">'+esc(won(CD.delivery.fee)+' · 주문 1건당 · '+CD.delivery.note)+'</td></tr>'
      +'</tbody></table></div>';
  }
  function ctVendorFill(r){
    var v=r.value||{};
    $('#cv-name').value=v.vendor_name||''; $('#cv-manager').value=v.vendor_manager||''; $('#cv-phone').value=v.vendor_phone||''; $('#cv-kakao').value=v.vendor_kakao||''; $('#cv-email').value=v.vendor_email||'';
    $('#cv-markup').value=v.markup!=null?v.markup:''; $('#cv-note').value=v.order_note||'';
    $('#cv-codes').innerHTML=CC.courses(CT.course).map(function(c){ var menuCourse=CC.course(c.menuCourse);
      return '<label class="ct-code"><span>'+esc(c.name+(menuCourse?' · '+menuCourse.name+' 연동':''))+'</span><input class="input" '+(menuCourse?'readonly ':'')+'data-code="'+c.id+'" maxlength="40" value="'+esc((v.codes||{})[c.id]||'')+'"></label>'; }).join('');
    $('#cv-state').textContent=r.saved?'마지막 저장 '+String(r.updated_at||'').slice(0,16):'아직 저장한 적이 없습니다. 발주처 이름과 연락처를 한 번 적어 두면 발주할 때 편합니다.';
  }
  function ctOpenStandaloneQuote(){
    var catering=Q.foodOnly?foodQuoteSelection('catering'):savedStandaloneCatering();
    if(!CC||!Q.foodOnly&&!catering)return;
    CT=blankCT();
    CT.standaloneQuote=Q;
    CT.space=spaceOk(Q.space);
    CT.customer=Q.customer;
    CT.phone=Q.phone;
    CT.date=Q.date;
    CT.rent=Q.foodOnly?'':timeText({start_h:Q.start,end_h:Q.end},'–');
    CT.people=catering?.people||catering?.bill_people||Q.people||CT.people;
    if(catering){
      CT.course='';
      ctApplyConfig(catering);
      if(catering.fee!=null)CT.fee=catering.fee;
      CT.time=catering.meal_time||'';
      CT.status=catering.status||'pending';CT.oref=catering.order_ref||'';
    }
    if(catering)ctRememberSaved(catering);
    go('catering');
  }
  function ctFromInquiry(it, order, bookings){
    var d=it.data||{}, c=d.catering||{}, bk=(bookings||[]).filter(function(b){ return b.status!=='cancelled'; })[0];
    CT=blankCT(); CT.ref=it.ref; CT.space=spaceOk(it.space_id||d.space_id); CT.status=c.status||'pending'; CT.customer=d.name||it.name||''; CT.phone=d.phone||it.phone||''; CT.date=d.date||it.event_date||'';
    var fr=(d.food_request||{}).catering||{};
    CT.time=c.meal_time??fr.time??''; CT.rent=timeText(d,'–'); CT.people=c.people||parseInt(fr.people,10)||parseInt(d.headcount||it.headcount,10)||60;
    CT.target={ kind:bk?'booking':'inquiry', key:bk?'B:'+bk.booking_code:'I:'+it.ref, code:bk?bk.booking_code:'', ref:it.ref, name:CT.customer, phone:CT.phone, date:bk&&bk.date?bk.date:CT.date, space_id:CT.space,
      start_h:d.start_h, end_h:d.end_h, t_start:d.t_start, t_end:d.t_end, slot:d.slot, headcount:it.headcount||d.headcount, status:bk?bk.status:it.status, reserve:!!d.reserve,reception_revision:window.MEGASPOT_RECEPTION_CALC.revision(d), order:order?{ ref:order.ref, status:order.status, total:order.total, summary:order.summary }:null };
    if(order){ ctApplyOrder(order); return; }
    ctApplyConfig(c);
    ctRememberSaved(c);
  }
  function ctMatchesSaved(saved){
    if(!saved||!(Number(saved.total)>0))return false;
    var savedExtras=saved.bbq_extras||{}, currentExtras=CT.bbq_extras||{};
    if(Object.keys({...savedExtras,...currentExtras}).some(function(key){
      return (Number(savedExtras[key])||0)!==(Number(currentExtras[key])||0);
    }))return false;
    var FS=window.MEGASPOT_FOOD_SERVICES;
    if(JSON.stringify(FS.customItems(saved.custom_items))!==JSON.stringify(FS.customItems(CT.custom_items)))return false;
    return ['course','people','bbq','beer','soju','canned_beer','ice','fee'].every(function(key){
      var fallback=['beer','soju','canned_beer'].includes(key)?0:'';
      return String(saved[key]??fallback)===String(CT[key]??fallback);
    });
  }
  function ctOnlyTimeChanged(saved,status){
    return ctMatchesSaved(saved)&&(saved.status||'pending')===status&&(saved.note||'')===CT.note&&(saved.meal_time||'')!==CT.time;
  }
  function ctRememberSaved(value){
    CT.savedCatering=value&&Number(value.total)>0?{...value}:null;
    CT.savedContact=[CT.date,CT.customer,CT.phone,CT.space].join('|');
  }
  function ctQuoteRow(preserveSaved=true){
    var label='출장뷔페 · '+CC.parts(CR)+' (부가세 포함)';
    var catering={course:CT.course,people:CT.people,bbq:CT.bbq,bbq_extras:CT.bbq_extras,beer:CT.beer,soju:CT.soju,canned_beer:CT.canned_beer,ice:CT.ice,fee:CT.fee,custom_items:CR.custom_items||[],
      course_name:CR.course&&CR.course.name,bill_people:CR.billPeople,tier_people:CR.course&&CR.course.tierPeople||null,bbq_name:CR.bbq&&CR.bbq.size,
      ice_name:CR.ice?CR.ice.name:'',summary:CC.parts(CR),total:CR.total,supply:CR.supply,vat:CR.vat,lines:CR.lines};
    var savedRow=CT.standaloneQuote&&Q.extras.find(function(x){return window.MEGASPOT_FOOD_SERVICES.isRow('catering',x);});
    var original=savedRow?.catering||CT.savedCatering;
    var preserve=preserveSaved&&ctMatchesSaved(original);
    if(preserve)catering=original;
    return {...(preserve?savedRow:null),kind:'catering',label:preserve&&savedRow?.label||label,amount:catering.total,
      catering:{...catering,meal_time:CT.time||'',note:CT.note||'',status:CT.status||'pending',order_ref:CT.oref||''}};
  }
  function ctToQuote(){
    if(quoteSaving)return;
    if(activeQuoteRevision()?.preserveAmounts&&(CT.standaloneQuote===Q||CT.ref&&CT.ref===Q.ref)){M.toast('저장 항목 금액 유지를 해제한 뒤 식음료 구성을 변경해 주세요.');return;}
    if(CT.status==='cancelled'){M.toast('취소된 출장뷔페는 견적에 추가할 수 없습니다. 상태를 복원해 주세요.');return;}
    if(!CR||CR.empty){ M.toast('코스나 추가 옵션을 먼저 골라 주세요.'); return; }
    if(CR.requiresConsultation){ M.toast(CR.warn[0]); return; }
    if(!E||!D){ M.toast('요금표를 불러오지 못했습니다.'); return; }
    if(CT.standaloneQuote&&CT.standaloneQuote!==Q){
      M.toast('다른 견적이 열려 있습니다. 반영할 견적에서 출장뷔페 구성을 다시 열어 주세요.');
      return;
    }
    if(CT.ref && Q.ref!==CT.ref){
      var ref=CT.ref, button=$('#ct-to-quote'); button.disabled=true;
      return A('/inquiries/'+encodeURIComponent(ref)).then(function(r){ if(CT.ref!==ref) return; if(quoteFromInquiry(r.item,(r.quotes||[])[0])) ctToQuote(); }).catch(function(e){ if(!guard(e)) M.toast(e.message); }).finally(function(){ button.disabled=false; });
    }
    var row=ctQuoteRow(!!(CT.ref||CT.standaloneQuote));
    if(CT.standaloneQuote?.foodOnly){
      if(setFoodQuoteItem(CT.standaloneQuote,row)){CT.standaloneQuote=null;ctFill();}
      return;
    }
    if(Q.foodOnly&&!CT.ref){M.toast('식음료 견적 화면에서 출장뷔페를 열어 주세요.');return;}
    var fresh=CT.ref?Q.ref!==CT.ref:(!Q.ref && (Q.customer!==CT.customer || Q.space!==spaceOk(CT.space) || Q.date!==CT.date));
    if(!CT.ref && Q.ref && CT.standaloneQuote!==Q){ M.toast('문의가 연결된 견적에는 다른 단독 구성의 출장뷔페를 추가할 수 없습니다. 견적을 초기화하거나 같은 문의를 골라 주세요.'); return; }
    if(fresh){
      if(quoteDirty && !confirm('작성 중인 견적을 바꾸고 선택한 고객의 견적을 만들까요?')) return;
      CT.standaloneQuote=null;
      var target=CT.target||{}, h=inqHours(target); Q=blankQ(); Q.space=spaceOk(CT.space||target.space_id); useSpace(Q.space); Q.customer=CT.customer; Q.phone=CT.phone;
      if(CT.date) Q.date=CT.date; if(CT.people) Q.people=E.headcount(CT.people,D.people.base);
      if(h[0]!=null && h[1]!=null){ Q.start=h[0]; Q.end=h[1]; }
    }
    if(CT.ref && !Q.ref) Q.ref=CT.ref;if(CT.ref&&CT.target&&CT.target.reception_revision!=null)Q.reception_revision=CT.target.reception_revision;
    var preserveSnapshot=!!(CT.standaloneQuote&&savedQuoteSnapshot);
    var extras=preserveSnapshot?savedQuoteSnapshot.extras||[]:Q.extras;
    var previousCatering=0;
    Q.extras=extras.filter(function(row){
      if(!window.MEGASPOT_FOOD_SERVICES.isRow('catering',row)) return true;
      previousCatering+=Number(row.amount)||0;
      return false;
    });
    setQuoteHistorical(false);Q.cateringExcluded=false;
    Q.extras.push(row);
    if(preserveSnapshot){
      savedQuoteSnapshot=Object.assign({},savedQuoteSnapshot,{
        extras:Q.extras,
        total:Math.max(0,Number(savedQuoteSnapshot.total)-previousCatering+row.amount)
      });
    }
    invalidateQuote(!preserveSnapshot);
    fillForm(); go('quote');
    if(canSaveQuoteMealRevision(CT.standaloneQuote))return saveQuoteMealRevision();
    M.toast('대관 견적의 추가 항목에 출장뷔페 '+won(row.amount)+'을(를) 넣었습니다.');
  }
  /* ---- 예약·문의 불러오기 · 이 건에 저장(대기·확정·취소) · 진행 현황 ----
     저장하면 서버의 catering_orders 표에 예약·문의 하나당 한 건으로 남고, 문의와 연결된 건은 문의의 출장뷔페 정보에도 같은 상태가 들어갑니다. */
  var CST={pending:['대기','cat-pending'],confirmed:['확정','cat-confirmed'],cancelled:['취소','cat-cancelled']};
  function catBadge(o, pre){ if(!o||!o.status) return ''; var x=CST[o.status]||[o.status,'']; return '<span class="cat-st '+x[1]+'">'+esc((pre||'')+x[0])+'</span>'; }
  function catPlain(sum){ return String(sum||'').replace(/\s*—\s*예상.*$/,''); }
  var CTP={ kind:'all', q:'', items:[], timer:null };
  function ctPickCollapse(on){ $('#ct-pick-body').hidden=!!on; $('#ct-pick-toggle').hidden=!on; $('#ct-pick').classList.toggle('picked', !!on); }
  function loadCtTargets(){
    var box=$('#ct-pick-list'); if(!CTP.items.length) box.innerHTML='<div class="empty small">불러오는 중…</div>';
    A('/catering/targets?scope='+(CTP.kind==='past'?'past':'upcoming')+(CTP.q?'&q='+encodeURIComponent(CTP.q):'')).then(function(r){ CTP.items=r.items||[]; drawCtTargets(); }).catch(fail(box));
  }
  function ctKindOk(x){ var k=CTP.kind; if(k==='booking') return x.kind==='booking'; if(k==='inquiry') return x.kind==='inquiry'; if(k==='request') return !!x.request && !x.order; if(k==='ordered') return !!(x.order||x.saved_catering); return true; }
  function ctDay(iso){ return iso?(+iso.slice(5,7))+'.'+(+iso.slice(8,10))+' ('+DOWK[new Date(iso+'T12:00:00').getDay()]+')':'날짜 미정'; }
  function drawCtTargets(){
    var list=CTP.items.filter(ctKindOk), box=$('#ct-pick-list'), sel=CT.target?CT.target.key:'';
    if(!list.length){ box.innerHTML=emptyMsg(CTP.q?'찾는 예약·문의가 없습니다. 이름이나 번호를 다시 확인해 주세요.':CTP.kind==='request'?'출장뷔페 상담을 요청했는데 아직 계산하지 않은 건이 없습니다.':CTP.kind==='ordered'?'출장뷔페를 저장한 건이 없습니다.':'불러올 예약·문의가 없습니다.'); return; }
    box.innerHTML=list.map(function(x){
      var st=x.kind==='booking'?'<span class="st '+((BST[x.status]||[])[1]||'st-ok')+'">'+esc((BST[x.status]||[x.status])[0])+'</span>':stBadge(x.status)+(x.reserve?'<span class="tag-rv">예약 신청</span>':'');
      var cat=x.order?catBadge(x.order,'출장뷔페 ')+'<small>'+esc(won(x.order.total||0))+' · '+esc(catPlain(x.order.summary))+'</small>'
        :x.saved_catering?'<span class="cat-st cat-pending">출장뷔페 견적 저장</span><small>'+esc(catPlain(x.saved_catering))+'</small>'
        :x.request?'<span class="cat-st cat-req">출장뷔페 요청</span><small>'+esc(catPlain(x.request))+'</small>':'<span class="tiny muted">출장뷔페 없음</span>';
      return '<button type="button" class="ct-tg'+(x.key===sel?' on':'')+'" data-ctkey="'+esc(x.key)+'">'
        +'<span class="ct-tg-d"><b>'+esc(ctDay(x.date))+'</b><small>'+esc(timeText(x,'–')||'시간 미정')+'</small></span>'
        +'<span class="ct-tg-n"><b>'+esc(x.name||'(이름 없음)')+'</b>'+spaceTag(x.space_id)+'<small>'+esc([x.org, x.phone].filter(Boolean).join(' · '))+'</small></span>'
        +'<span class="ct-tg-s">'+st+'<small>'+esc(x.code||x.ref)+(x.headcount?' · '+x.headcount+'명':'')+'</small></span>'
        +'<span class="ct-tg-c">'+cat+'</span></button>';
    }).join('');
  }
  function ctApplyConfig(c){ if(c.course!==undefined) CT.course=c.course||''; if(c.people) CT.people=+c.people; if(c.bbq) CT.bbq=c.bbq; CT.bbq_extras=c.bbq?{...c.bbq_extras}:{}; if(c.beer) CT.beer=+c.beer; if(c.soju!==undefined) CT.soju=+c.soju||0; CT.canned_beer=CC.cannedBeerCount(c.canned_beer); CT.ice=c.ice||''; CT.custom_items=window.MEGASPOT_FOOD_SERVICES.customItems(c.custom_items); if(c.fee!=null&&(c.by==='admin'||CT.target))CT.fee=c.fee; if(c.note) CT.note=c.note; }
  function ctApplyOrder(o){
    if(CT.target)CT.target.reception_revision=o.reception_revision;CT.oref=o.ref; CT.order=o; CT.status=o.status||'pending'; CT.course=o.course||''; if(o.people) CT.people=+o.people; CT.bbq=o.bbq||''; CT.bbq_extras=CT.bbq?{...o.bbq_extras}:{}; CT.beer=+o.beer||0; CT.soju=+o.soju||0; CT.canned_beer=CC.cannedBeerCount(o.canned_beer); CT.ice=o.ice||''; CT.custom_items=window.MEGASPOT_FOOD_SERVICES.customItems(o.custom_items); if(o.fee!=null) CT.fee=o.fee; CT.note=o.note||''; CT.time=o.meal_time||'';
    if(o.date) CT.date=o.date; if(o.customer) CT.customer=o.customer; if(o.phone) CT.phone=o.phone; if(o.space_id) CT.space=o.space_id;
    if(CT.target) CT.target.order={ ref:o.ref, status:o.status, total:o.total, summary:o.summary };
    ctRememberSaved(o);
  }
  function ctAfterPick(){ ctFill(); ctCalc(); ctPickCollapse(true); drawCtTargets(); $('#ct-form').scrollIntoView({behavior:'smooth', block:'start'}); }
  function ctSelect(x){
    CT=blankCT(); CT.target=x; CT.ref=x.ref||''; CT.space=spaceOk(x.space_id); CT.customer=(x.name||'')+(x.org&&String(x.name||'').indexOf(x.org)<0?' · '+x.org:''); CT.phone=x.phone||''; CT.date=x.date||''; CT.rent=timeText(x,'–'); if(x.headcount) CT.people=+x.headcount;
    var endpoint='';
    if(x.order) endpoint='/catering/orders/'+encodeURIComponent(x.order.ref);
    else if(x.ref&&(x.request||x.saved_catering)) endpoint='/inquiries/'+encodeURIComponent(x.ref);
    if(!endpoint){ ctAfterPick(); return; }

    var selected=CT;
    CT.loading=true;
    CR=null;
    ctFill();
    $('#ct-result').innerHTML='<div class="empty small">저장한 출장뷔페 구성을 불러오는 중…</div>';
    A(endpoint).then(function(r){
      if(CT!==selected||!CT.loading) return;
      if(x.order) ctApplyOrder(r.item);
      else {
        var data=r.item.data||{}, buffet=data.catering||{};
        CT.time=buffet.meal_time??data.food_request?.catering?.time??'';
        CT.status=buffet.status||'pending';
        CT.target.reception_revision=Number(data.reception_revision)||0;
        ctApplyConfig(buffet);ctRememberSaved(buffet);
      }
      CT.loading=false;
      ctAfterPick();
    }).catch(function(e){
      if(CT!==selected||!CT.loading) return;
      CT.loading=false;
      CT.course='';
      ctAfterPick();
      if(!guard(e)) M.toast(e.message||'저장한 출장뷔페 구성을 불러오지 못했습니다.');
    });
  }
  function ctOpenOrder(o){
    var hit=CTP.items.filter(function(t){ return (o.booking_code && t.code===o.booking_code) || (o.inquiry_ref && t.ref===o.inquiry_ref); })[0];
    var x=hit||{ kind:o.booking_code?'booking':'inquiry', key:o.booking_code?'B:'+o.booking_code:'I:'+o.inquiry_ref, code:o.booking_code, ref:o.inquiry_ref, name:o.customer, phone:o.phone, date:o.date, space_id:o.space_id, headcount:o.people, status:o.target_status||'', order:null };
    CT=blankCT(); CT.target=x; CT.ref=x.ref||''; CT.space=spaceOk(x.space_id); CT.rent=timeText(x,'–'); CT.customer=x.name||''; CT.phone=x.phone||''; CT.date=x.date||'';
    ctApplyOrder(o); ctAfterPick();
  }
  function ctLinkHtml(){
    if(CT.standaloneQuote?.foodOnly)return '<span class="small muted">식음료 단독 견적의 출장뷔페 구성입니다.</span>';
    if(canSaveQuoteMealRevision(CT.standaloneQuote))return '<span class="small muted">저장하면 수정한 견적이 연결된 문의와 예약에 반영됩니다.</span>';
    if(ctEditingQuoteDraft())return '<span class="small muted">‘이 견적에 변경 반영’을 누른 뒤 견적 화면에서 저장해 주세요.</span>';
    var t=CT.target;
    if(!t) return '<span class="small muted">연결된 예약·문의가 없습니다. 위 ① 목록에서 고르면 그 건 기준으로 계산하고 저장할 수 있습니다. 고르지 않고 계산만 해서 안내문을 복사해도 됩니다.</span>';
    return '<div class="ct-target"><span class="ct-target-k '+(t.kind==='booking'?'bk':'iq')+'">'+(t.kind==='booking'?'예약 확정':'예약 문의')+'</span><b>'+esc(t.name||CT.customer||'')+'</b>'+spaceTag(t.space_id)
      +'<span class="small">'+esc([t.code||t.ref, t.date?kd(t.date):'날짜 미정', CT.rent, t.headcount?t.headcount+'명':''].filter(Boolean).join(' · '))+'</span>'+(CT.order?catBadge(CT.order,'출장뷔페 '):'')+'</div>'
      +'<div class="row" style="gap:6px">'+(t.ref?'<button type="button" class="btn btn-light btn-sm" id="ct-open-ref">문의 열기</button>':'')+'<button type="button" class="btn btn-light btn-sm" id="ct-unlink">연결 해제</button></div>';
  }
  function ctSaveUi(){
    var has=!!CT.target;$('#ct-include-wrap').hidden=!(has&&CT.target.code&&!CT.target.ref);
    $$('#ct-save-box input[name=ct-status]').forEach(function(i){ i.checked=i.value===CT.status; i.disabled=!has; i.closest('.ct-st-o').classList.toggle('on', i.checked); });
    $('#ct-include-booking').disabled=CT.status==='confirmed';
    if(CT.status==='confirmed')$('#ct-include-booking').checked=true;
    $('#ct-save').disabled=!has||!!CT.loading; $('#ct-del').hidden=!CT.oref; $('#ct-save-box').classList.toggle('off', !has);
    var ctr=$('#ct-contract'); if(ctr){ ctr.hidden=!CT.oref||CT.status==='cancelled'; ctr.dataset.sourceRef=CT.oref||''; ctr.textContent=CT.order&&CT.order.contract?'계약서 열기':'계약서 만들기'; }
    $('#ct-save-state').innerHTML=CT.order?esc(CT.order.ref)+' '+catBadge(CT.order)+' 저장됨':'';
    $('#ct-save-hint').textContent=!has?'위 ① 목록에서 예약이나 문의를 고르면 이 계산을 그 건에 저장하고 대기·확정을 관리할 수 있습니다.'
      :CT.status==='confirmed'?'확정으로 저장하면 출장뷔페 금액이 견적과 연동된 예약 금액에 반영됩니다.'
      :CT.order?'구성이나 상태를 바꾼 뒤 다시 저장하면 같은 건이 고쳐집니다. 문의와 연결된 건은 문의 목록·상세에도 바로 반영됩니다.'
      :'처음에는 \'대기\'로 저장해 두고 상담을 이어 가다가, 고객이 확정하면 \'확정\'으로 바꿔 저장하세요.';
  }
  function ctSave(){
    ctCalc(); var t=CT.target, msg=$('#ct-msg'); msg.hidden=true;
    if(!t) return M.toast('먼저 위 ① 목록에서 예약이나 문의를 골라 주세요.');
    var ck=$('#ct-save-box input[name=ct-status]:checked'), status=ck?ck.value:'pending', b=$('#ct-save');
    var included=!!CT.savedCatering?.include_in_booking||status==='confirmed';
    if(CT.savedCatering&&ctOnlyTimeChanged(CT.savedCatering,status)&&CT.savedContact===[CT.date,CT.customer,CT.phone,CT.space].join('|')&&
      (t.ref||$('#ct-include-booking').checked===included)){
      var selected=CT, mealTime=CT.time, target=(t.code?'booking/'+t.code:'inquiry/'+t.ref)+'/catering';
      b.disabled=true;
      return A('/reservation-services/'+target,{method:'PUT',body:{meal_time:mealTime,expected_revision:t.reception_revision||0}}).then(function(result){
        if(CT===selected){
          CT.target.reception_revision=result.revision;
          CT.savedCatering={...CT.savedCatering,meal_time:result.meal_time};
          if(CT.order)CT.order={...CT.order,meal_time:result.meal_time,reception_revision:result.revision};
          ctFill();ctCalc();
        }
        window.dispatchEvent(new CustomEvent('admin-service-status-saved',{detail:{...result,target,time_only:true}}));
        loadCtOrders();loadCtTargets();
        M.toast('출장뷔페 식사 시작 시간을 저장했습니다.'+(result.confirm_doc_invalidated?' 예약확정서를 다시 발급해 주세요.':''));
      }).catch(function(error){if(!guard(error))note(msg,error.message);}).finally(function(){b.disabled=!CT.target;});
    }
    if(!CR||CR.empty) return M.toast('코스나 추가 옵션을 먼저 골라 주세요.');
    if(CR.requiresConsultation) return M.toast(CR.warn[0]);
    b.disabled=true;
    var body={ inquiry_ref:t.ref||'', booking_code:t.code||'', status:ck?ck.value:'pending', meal_time:CT.time, date:CT.date, customer:CT.customer, phone:CT.phone, space_id:CT.space,
      reception_revision:t.reception_revision, include_in_booking:t.code&&!t.ref?$('#ct-include-booking').checked:undefined, config:{ course:CT.course, people:CT.people, bbq:CT.bbq, bbq_extras:CT.bbq_extras, beer:CT.beer, soju:CT.soju, canned_beer:CT.canned_beer, ice:CT.ice, custom_items:CT.custom_items||[], fee:CT.fee, note:CT.note } };
    A('/catering/orders',{method:'POST', body:body}).then(function(r){
      ctApplyOrder(r.item);if(CT.target)CT.target.reception_revision=r.item.reception_revision;ctFill(); ctCalc();
      M.toast((t.name?t.name+' 님 ':'')+'출장뷔페를 \''+r.item.status_label+'\'(으)로 저장했습니다 · '+won(r.item.total)+' (부가세 포함)'+(r.quote_no?' · 견적 '+r.quote_no+'과 연결 예약에 반영했습니다.':''));
      loadCtOrders(); loadCtTargets(); refreshLists();
    }).catch(function(e){ if(!guard(e)) note(msg, e.message); }).finally(function(){ b.disabled=!CT.target; });
  }
  var COS={ f:'active', items:[], counts:{} };
  function cosQuery(){ var f=COS.f; return f==='active'?'status=active&scope=upcoming':f==='pending'||f==='confirmed'?'status='+f+'&scope=upcoming':f==='cancelled'?'status=cancelled&scope=all':f==='past'?'scope=past':'scope=all'; }
  function loadCtOrders(){
    var box=$('#ct-orders'); if(!COS.items.length) box.innerHTML='<div class="empty small">불러오는 중…</div>';
    A('/catering/orders?'+cosQuery()).then(function(r){ COS.items=r.items||[]; COS.counts=r; setCount('catering', (r.catering_pending||0)+(r.catering_requested||0)); drawCtOrders(); }).catch(fail(box));
  }
  // 출장뷔페 계약서: 저장한 진행 건에서 바로 만들고, 고객이 확인했는지 목록에 표시 (계약서 화면은 admin-contracts.js)
  function ctContractTag(o){ var c=o.contract; if(!c) return ''; return '<small class="ct-ctr ct-ctr-'+esc(c.status)+'">계약서 '+esc(c.status_label)+(c.outdated?' · 금액 다름':'')+'</small>'; }
  function ctContractBtn(o){ if(o.status==='cancelled'&&!o.contract) return ''; return '<button class="btn btn-light btn-xs" type="button" data-service-contract="food" data-source-ref="'+esc(o.ref)+'">'+(o.contract?'계약서 열기':'계약서 만들기')+'</button>'; }
  function drawCtOrders(){
    var r=COS.counts||{}, list=COS.items, box=$('#ct-orders');
    var sumConf=list.filter(function(o){ return o.status==='confirmed'; }).reduce(function(a,o){ return a+(+o.total||0); },0);
    $('#ct-kpis').innerHTML='<button type="button" class="kpi'+(r.catering_pending?' hot':'')+'" data-cos-go="pending"><small>대기 (다가오는 행사)</small><b>'+(r.catering_pending||0)+'<span class="small">건</span></b><span class="tiny muted">고객 확정을 기다리는 출장뷔페</span></button>'
      +'<button type="button" class="kpi" data-cos-go="confirmed"><small>확정 (다가오는 행사)</small><b>'+(r.catering_confirmed||0)+'<span class="small">건</span></b><span class="tiny muted">발주·최종 인원 확인 대상</span></button>'
      +'<button type="button" class="kpi'+(r.catering_requested?' warn':'')+'" data-ctk-go="request"><small>고객 요청만 있음</small><b>'+(r.catering_requested||0)+'<span class="small">건</span></b><span class="tiny muted">신청서에서 상담 요청 · 아직 계산 전</span></button>'
      +'<div class="kpi"><small>이 목록의 확정 금액</small><b class="ct-sum">'+esc(won(sumConf))+'</b><span class="tiny muted">부가세 포함 고객 금액 합계</span></div>';
    if(!list.length){ box.innerHTML=emptyMsg(COS.f==='active'?'아직 저장한 출장뷔페가 없습니다. 위 ① 목록에서 예약·문의를 골라 계산한 뒤 \'이 건에 저장\'을 누르세요.':'해당하는 출장뷔페가 없습니다.'); return; }
    var today=todayIso();
    box.innerHTML='<table class="rs-table ct-otable"><thead><tr><th>행사일</th><th>고객</th><th>연결된 건</th><th>구성</th><th class="r">금액</th><th>상태</th><th></th></tr></thead><tbody>'+list.map(function(o){
      var link=o.booking_code?'<span class="st '+((BST[o.target_status]||[])[1]||'st-ok')+'">'+esc((BST[o.target_status]||['예약'])[0])+'</span><small>'+esc(o.booking_code)+'</small>'
        :o.inquiry_ref?stBadge(o.target_status||'문의')+'<small>'+esc(o.inquiry_ref)+'</small>':'';
      var acts=ctContractBtn(o)+(o.course&&o.status!=='cancelled'?'<button class="btn btn-light btn-xs" type="button" data-menu-copy="catering" data-menu-course="'+esc(o.course)+'" data-menu-people="'+esc(o.bill_people||o.people||'')+'">메뉴 복사</button>':'')+(o.status!=='confirmed'?'<button class="btn btn-light btn-xs btn-ok" type="button" data-cosact="confirmed" data-coref="'+esc(o.ref)+'">확정</button>':'')
        +(o.status!=='pending'?'<button class="btn btn-light btn-xs" type="button" data-cosact="pending" data-coref="'+esc(o.ref)+'">대기</button>':'')
        +(o.status!=='cancelled'?'<button class="btn btn-light btn-xs" type="button" data-cosact="cancelled" data-coref="'+esc(o.ref)+'">취소</button>':'');
      return '<tr class="rs-row ct-orow co-'+esc(o.status)+(o.status==='cancelled'?' cancelled':'')+(o.date&&o.date<today?' past':'')+(CT.oref===o.ref?' is-cur':'')+'" data-coopen="'+esc(o.ref)+'" tabindex="0">'
        +'<td data-th="행사일"><b>'+esc(o.date?kd(o.date):'날짜 미정')+'</b><small>'+esc(o.meal_time?o.meal_time+' 식사':'')+'</small></td>'
        +'<td data-th="고객"><b>'+esc(o.customer)+'</b>'+spaceTag(o.space_id)+'<small>'+esc(o.phone||'')+'</small></td>'
        +'<td data-th="연결">'+link+'</td>'
        +'<td data-th="구성">'+esc(catPlain(o.summary))+(o.note?'<small>'+esc(o.note)+'</small>':'')+'</td>'
        +'<td data-th="금액" class="r"><b>'+esc(won(o.total||0))+'</b><small>부가세 포함</small></td>'
        +'<td data-th="상태">'+catBadge(o)+ctContractTag(o)+'</td>'
        +'<td class="rs-acts">'+acts+'</td></tr>';
    }).join('')+'</tbody></table>';
  }
  function ctQuick(ref, status){
    var o=COS.items.filter(function(x){ return x.ref===ref; })[0]; if(!o) return;
    if(status==='cancelled' && !confirm(o.customer+' 님 출장뷔페를 취소로 바꿀까요?')) return;
    A('/catering/orders/'+encodeURIComponent(ref),{method:'PATCH', body:{status:status,reception_revision:o.reception_revision}}).then(function(r){
      M.toast(o.customer+' 님 출장뷔페를 \''+r.item.status_label+'\'(으)로 바꿨습니다.');
      if(CT.oref===ref){ ctApplyOrder(r.item); ctFill(); }
      loadCtOrders(); loadCtTargets(); refreshLists();
    }).catch(function(e){ if(!guard(e)) M.toast(e.message); });
  }
  // 계약서 화면에서 출장뷔페가 없는 예약을 고르면 그 예약을 불러온 채로 계산기를 엽니다
  window.addEventListener('admin-catering-pick', function(e){
    var code=e.detail&&e.detail.code; if(!code) return;
    A('/catering/targets?q='+encodeURIComponent(code)).then(function(r){ var x=(r.items||[]).filter(function(i){ return i.code===code; })[0]; if(x) ctSelect(x); else M.toast('예약을 찾지 못했습니다.'); }).catch(function(er){ if(!guard(er)) M.toast(er.message); });
  });
  if($('#ct-form')){
    $('#ct-form').addEventListener('input', ctCalc); $('#ct-form').addEventListener('change', ctCalc);
    $('#ct-reset').addEventListener('click', function(){ CT=blankCT(); ctFill(); ctCalc(); ctPickCollapse(false); drawCtTargets(); $$('#ct-check input').forEach(function(x){ x.checked=false; }); $('#ct-msg').hidden=true; });
    $('#ct-copy-cust').addEventListener('click', function(){ ctCalc(); if(!CR||CR.empty) return M.toast('구성을 먼저 골라 주세요.'); if(CR.requiresConsultation) return M.toast(CR.warn[0]); ctCopy(ctCustText(), '고객 안내문을 복사했습니다. 카카오톡·문자에 붙여 넣으세요.'); });
    document.addEventListener('click', function(e){
      var b=e.target.closest&&e.target.closest('[data-menu-copy="catering"]'); if(!b||!CC) return;
      e.preventDefault(); e.stopPropagation();
      var r=CC.course(b.dataset.menuCourse)?CC.quote({course:b.dataset.menuCourse, people:+b.dataset.menuPeople||0}):null, t=cateringMenuText(r);
      if(!t) return M.toast('저장된 코스를 찾지 못했습니다. 출장뷔페 화면에서 확인해 주세요.');
      ctCopy(t, '코스 메뉴를 복사했습니다.');
    }, true);
    $('#ct-copy-menu').addEventListener('click', function(){ ctCalc(); var t=ctMenuText(); if(!t) return M.toast('코스를 먼저 골라 주세요.'); ctCopy(t, '코스 메뉴를 복사했습니다.'); });
    $('#ct-copy-order').addEventListener('click', function(){ ctCalc(); if(!CR||CR.empty) return M.toast('구성을 먼저 골라 주세요.'); if(CR.requiresConsultation) return M.toast(CR.warn[0]); if(!CSET) return M.toast('발주처 정보를 불러온 뒤 다시 눌러 주세요.'); ctCopy(ctOrderText(), '발주 메모를 복사했습니다.'+(CSET.vendor_name?' '+CSET.vendor_name+'에 보내 주세요.':'')); });
    $('#ct-to-quote').addEventListener('click', function(){ ctCalc(); ctToQuote(); });
    $('#ct-pick').addEventListener('click', function(e){
      var k=e.target.closest('[data-ctk]'); if(k){ var was=CTP.kind; CTP.kind=k.dataset.ctk; $$('#ct-pick [data-ctk]').forEach(function(b){ b.classList.toggle('on', b===k); }); if((was==='past')!==(CTP.kind==='past')) loadCtTargets(); else drawCtTargets(); return; }
      var t=e.target.closest('[data-ctkey]'); if(t){ var x=CTP.items.filter(function(i){ return i.key===t.dataset.ctkey; })[0]; if(x) ctSelect(x); }
    });
    $('#ct-pick-toggle').addEventListener('click', function(){ ctPickCollapse(false); setTimeout(function(){ $('#ct-pick-q').focus(); }, 30); });
    $('#ct-pick-q').addEventListener('input', function(){ clearTimeout(CTP.timer); var v=this.value.trim(); CTP.timer=setTimeout(function(){ CTP.q=v; loadCtTargets(); }, 250); });
    $('#ct-save').addEventListener('click', ctSave);
    $('#ct-save-box').addEventListener('change', function(e){ if(e.target.name==='ct-status'){ CT.status=e.target.value; ctSaveUi(); } });
    $('#ct-del').addEventListener('click', function(){
      if(!CT.oref || !confirm('저장한 출장뷔페('+CT.oref+')를 지울까요? 고객이 취소한 경우라면 상태를 \'취소\'로 저장하는 편이 기록이 남습니다.')) return;
      A('/catering/orders/'+encodeURIComponent(CT.oref),{method:'DELETE',body:{reception_revision:CT.target&&CT.target.reception_revision}}).then(function(r){if(CT.target)CT.target.reception_revision=r.reception_revision; M.toast('저장한 출장뷔페를 지웠습니다.'); CT.oref=''; CT.order=null; CT.status='pending'; ctRememberSaved(null); if(CT.target) CT.target.order=null; ctFill(); ctCalc(); loadCtOrders(); loadCtTargets(); refreshLists(); })
      .catch(function(e){ if(!guard(e)) M.toast(e.message); });
    });
    $('#ct-board').addEventListener('click', function(e){
      var c=e.target.closest('[data-cos]'); if(c){ COS.f=c.dataset.cos; $$('#ct-board [data-cos]').forEach(function(b){ b.classList.toggle('on', b===c); }); loadCtOrders(); return; }
      var g=e.target.closest('[data-cos-go]'); if(g){ var gb=$('#ct-board [data-cos="'+g.dataset.cosGo+'"]'); if(gb) gb.click(); return; }
      var rq=e.target.closest('[data-ctk-go]'); if(rq){ ctPickCollapse(false); var kb=$('#ct-pick [data-ctk="'+rq.dataset.ctkGo+'"]'); if(kb) kb.click(); $('#ct-pick').scrollIntoView({behavior:'smooth', block:'start'}); return; }
      var q=e.target.closest('[data-cosact]'); if(q){ ctQuick(q.dataset.coref, q.dataset.cosact); return; }
      if(e.target.closest('a,button')) return;
      var row=e.target.closest('[data-coopen]'); if(row){ var o=COS.items.filter(function(x){ return x.ref===row.dataset.coopen; })[0]; if(o) ctOpenOrder(o); }
    });
    $('#ct-board').addEventListener('keydown', function(e){ if(e.key!=='Enter') return; var row=e.target.closest('[data-coopen]'); if(row && e.target===row){ var o=COS.items.filter(function(x){ return x.ref===row.dataset.coopen; })[0]; if(o) ctOpenOrder(o); } });
    $('#ct-faq').addEventListener('click', function(e){ var b=e.target.closest('[data-fq]'); if(!b) return; ctCopy(ctFaq()[+b.dataset.fq][1], '답변을 복사했습니다.'); });
    $('#ct-check').addEventListener('change', function(){ var n=$$('#ct-check input:checked').length; $('#ct-check').classList.toggle('all', n===CT_CHECK.length); });
    $('#ct-vendor').addEventListener('submit', function(e){
      e.preventDefault(); var b=$('#cv-save'); b.disabled=true;
      var codes={}; $$('#cv-codes [data-code]').forEach(function(i){ codes[i.dataset.code]=i.value.trim(); });
      var v={ vendor_name:$('#cv-name').value.trim(), vendor_manager:$('#cv-manager').value.trim(), vendor_phone:$('#cv-phone').value.trim(), vendor_kakao:$('#cv-kakao').value.trim(), vendor_email:$('#cv-email').value.trim(),
        markup:$('#cv-markup').value===''?5000:+$('#cv-markup').value, order_note:$('#cv-note').value.trim(), codes:codes };
      A('/settings/catering',{method:'PUT', body:{value:v}}).then(function(r){ CSET=r.value; ctVendorFill({ value:r.value, saved:true, updated_at:new Date(Date.now()+9*3600e3).toISOString().replace('T',' ') }); ctCalc(); M.toast('발주처 정보를 저장했습니다.'); })
      .catch(function(x){ if(!guard(x)) $('#cv-state').textContent=x.message; }).finally(function(){ b.disabled=false; });
    });
  }

  /* =================== 주문·결제 =================== */
  var OST={paid:['결제 완료','st-ok'],created:['미완료','st-done'],pending:['입금 대기','st-quote'],failed:['실패·취소됨','st-cancel'],refunded:['환불','st-quote'],cancelled:['취소','st-cancel']};
  var PM={'PayApp:1':'카드','PayApp:2':'휴대폰','PayApp:6':'계좌이체','PayApp:7':'가상계좌','PayApp:16':'네이버페이','PayApp:21':'스마일페이','PayApp:23':'애플페이','PayApp:24':'내통장결제','PayApp:25':'토스페이',Card:'카드',DirectBank:'계좌이체',VBank:'가상계좌',HPP:'휴대폰'};
  function orderRow(o, full){
    var st=OST[o.status]||[o.status,'']; if(o.status==='paid'&&o.booking_status==='payment_review')st=['결제 완료 · 일정 확인 필요','st-quote'];
    return '<div class="adm-row ord-row" data-oid="'+esc(o.oid)+'"><div class="r1"><b>'+esc(o.buyer_name||'')+'</b><span class="st '+st[1]+'">'+st[0]+'</span>'+(o.test?'<span class="tag-ch">테스트</span>':'')+(o.pay_method?'<span class="tag-ch">'+esc(PM[o.pay_method]||o.pay_method)+'</span>':'')+'</div>'
      +'<div class="r2">'+esc(o.title)+(o.event_date?' · '+esc(kd(o.event_date)):'')+(o.people?' · '+o.people+'명':'')+' · <b>'+esc(won(o.price))+'</b></div>'
      +'<div class="r3"><span>'+esc(o.oid)+(o.booking_code?' · 예약 '+esc(o.booking_code):'')+(o.phone||o.buyer_phone?' · <a href="tel:'+esc(o.buyer_phone||'')+'">'+esc(o.buyer_phone||'')+'</a>':'')+'</span><span>'+esc(String(o.paid_at||o.created_at||'').slice(0,16))+'</span></div>'
      +(o.refunded_amount?'<div class="tiny muted">환불 '+esc(won(o.refunded_amount))+' · 남은 금액 '+esc(won(o.price-o.refunded_amount))+'</div>':'')
      +(o.booking_status==='payment_review'?'<p class="notice small">결제는 완료됐으며 예약 확정과 안내 발송은 보류됐습니다. 예약 목록의 ‘일정 확인 필요’에서 검토해 주세요.</p>':'')
      +(full&&o.memo?'<div class="tiny muted">'+esc(o.memo)+'</div>':'')
      +(full&&o.status==='paid'&&!o.payapp?'<div class="row mt-2" style="gap:6px"><button class="btn btn-light btn-sm" type="button" data-oact="refunded" data-oid="'+esc(o.oid)+'">환불 기록</button><button class="btn btn-light btn-sm" type="button" data-oact="cancelled" data-oid="'+esc(o.oid)+'">취소 기록</button>'+(o.inquiry_ref?'<button class="btn btn-light btn-sm" type="button" data-open-ref="'+esc(o.inquiry_ref)+'">문의 '+esc(o.inquiry_ref)+'</button>':'')+'</div>':'')
      +'</div>';
  }
  function loadOrders(){
    var box=$('#ord-list'); box.innerHTML='<div class="empty small">불러오는 중…</div>';
    M.api('/pay/config').then(function(c){ var m=$('#ord-mode'); m.firstElementChild.innerHTML=c.enabled?'<b>페이앱 실결제 상태입니다.</b> 결제와 취소는 페이앱 판매자 관리자에서 확인할 수 있으며 결과는 자동 반영됩니다.':'<b>온라인 결제 준비 중입니다.</b> Cloudflare Production에 PAYAPP_USERID · PAYAPP_LINKKEY · PAYAPP_LINKVAL · PAYAPP_REQUESTKEY를 설정한 뒤 다시 배포하세요.'; m.classList.toggle('warn-note', !c.enabled); }).catch(function(){});
    A('/orders?status='+encodeURIComponent($('#ord-status').value)+'&q='+encodeURIComponent($('#ord-q').value.trim())).then(function(r){ var list=r.items||[];
      box.innerHTML=list.length?list.map(function(o){ return orderRow(o,true); }).join(''):emptyMsg('해당하는 주문이 없습니다.');
    }).catch(fail(box));
  }
  $('#ord-reload').addEventListener('click', loadOrders); $('#ord-search').addEventListener('click', loadOrders); $('#ord-status').addEventListener('change', loadOrders); $('#ord-q').addEventListener('keydown', function(e){ if(e.key==='Enter') loadOrders(); });
  $('#ord-list').addEventListener('click', function(e){ var op=e.target.closest('button[data-open-ref]'); if(op){ openInquiry(op.dataset.openRef); return; } var b=e.target.closest('button[data-oact]'); if(!b) return;
    var memo=prompt(b.dataset.oact==='refunded'?'환불 금액과 처리 내용을 적어 주세요 (예: 전액 환불 · 이니시스 취소 완료)':'취소 사유를 적어 주세요'); if(memo===null) return;
    A('/orders/'+b.dataset.oid,{method:'PATCH', body:{status:b.dataset.oact, memo:memo}}).then(function(){ M.toast('기록했습니다. 연결된 예약은 취소되고 달력 마감이 풀렸습니다.'); loadOrders(); }).catch(function(x){ if(!guard(x)) M.toast(x.message); }); });

  /* =================== 예약 =================== */
  function fillSpaces(){ var o=spaces.map(function(s){ return '<option value="'+s.id+'">'+esc(s.name)+'</option>'; }).join(''); $('#bk-space').innerHTML=o; $('#cal-space').innerHTML=o; }
  fillSpaces();
  // 0시는 00:00, 다음 날 시각은 '익일 00:00'부터 표시
  function hl(h){ h=+h; return (h>=24?'익일 ':'')+('0'+(h%24)).slice(-2)+':00'; }
  function bkTimes(sh, eh){
    if(!E||!D) return;
    $('#bk-start').innerHTML=nwHourOpts(ADMIN_HOURS.from, ADMIN_HOURS.to-1, sh==null?'':sh, '미정');
    $('#bk-end').innerHTML=nwHourOpts(sh?+sh+1:ADMIN_HOURS.from+1, ADMIN_HOURS.to, eh==null?'':eh, '미정');
    $('#bk-pkgs').innerHTML=D.packages.map(function(p){ return '<button type="button" class="chip" data-bkpkg="'+p.id+'">'+esc(p.label)+' '+esc(p.time)+'</button>'; }).join('');
    bkSync();
  }
  function bkSync(){
    useSpace($('#bk-space').value);
    if(!E||!D) return;
    var sh=$('#bk-start').value, eh=$('#bk-end').value, slot='custom';
    D.packages.forEach(function(p){ var on=sh && +sh===p.start && +eh===p.end; if(on) slot='pkg-'+p.id; var b=$('#bk-pkgs [data-bkpkg="'+p.id+'"]'); if(b) b.classList.toggle('on', !!on); });
    $('#bk-slot').value=slot;
    var date=$('#bk-date').value, h=$('#bk-amount-hint');
    if(date && sh && eh){ var q=E.quote({ adminHours:true, date:date, start:+sh, end:+eh, people:Math.max(1,parseInt($('#bk-people').value,10)||D.people.base) }); h.innerHTML=q?'요금표 기준 '+esc(won(q.total))+' · '+q.people+'명 기준 (옵션·할인 제외) <button type="button" class="linkish" id="bk-use-calc">넣기</button>':''; var u=$('#bk-use-calc'); if(u&&q) u.addEventListener('click', function(){ $('#bk-amount').value=q.total; }); }
    else h.textContent='';
  }
  bkTimes();
  $('#bk-start').addEventListener('change', function(){ var sh=this.value, eh=$('#bk-end').value; $('#bk-end').innerHTML=nwHourOpts(sh?+sh+1:ADMIN_HOURS.from+1, ADMIN_HOURS.to, eh&&+eh>+sh?eh:'', '미정'); bkSync(); });
  $('#bk-space').addEventListener('change',function(){ useSpace(this.value); bkTimes($('#bk-start').value===''?null:+$('#bk-start').value,$('#bk-end').value===''?null:+$('#bk-end').value); });
  ['#bk-end','#bk-date'].forEach(function(sel){ $(sel).addEventListener('change', bkSync); });
  // 인원은 input에서 갱신합니다. blur의 change에서 '넣기' 버튼을 다시 만들면 첫 클릭이 사라집니다.
  $('#bk-people').addEventListener('input', bkSync);
  $('#bk-pkgs').addEventListener('click', function(e){ var b=e.target.closest('[data-bkpkg]'); if(!b) return; var p=E.findPkg(b.dataset.bkpkg); bkTimes(p.start, p.end); });
  function settlementSummary(b,textOnly){var s=b.settlement;if(!s)return '';var text=s.cancellation?'취소 수수료 '+won(s.cancellation.fee)+(s.cancellation.cycle?' · 이번 환불 완료 ':' · 이미 환불 ')+won(s.cycle_refunded??s.refunded)+' · 추가 환불 필요 '+(s.refund_due==null?'확인 필요':won(s.refund_due))+' · 다시 받을 금액 '+(s.balance==null?'확인 필요':won(s.balance)):'현재 수납 '+won(s.net)+(s.reconfirmation?' · 다시 받을 금액 ':' · 잔금 ')+(s.balance==null?'미정':won(s.balance))+' · 초과 수납 환불 필요 '+(s.refund_due==null?'미정':won(s.refund_due));if(textOnly)return '<div class="small booking-settlement"><b>'+esc(text)+'</b></div>';return '<div class="small booking-settlement"><b>'+esc(text)+'</b> <button class="btn btn-light btn-xs" type="button" data-settlement-code="'+esc(b.booking_code)+'">수납·환불 기록</button> <button class="btn btn-light btn-xs" type="button" data-cancellation-code="'+esc(b.booking_code)+'">'+(b.status==='cancelled'?'취소 정산·정산서':'취소·환불 정산')+'</button>'+(b.status==='cancelled'&&b.space_id!=='food-only'?' <button class="btn btn-light btn-xs" type="button" data-reconfirm-code="'+esc(b.booking_code)+'">이 예약 재확정</button>':'')+'</div>';}

  function bookingFromInquiry(it){
    var d=it.data||{}; $('#bk-ref').value=it.ref; $('#bk-name').value=d.name||it.name||''; $('#bk-phone').value=d.phone||it.phone||''; var second=$('#bk-form [name=phone2]');if(second)second.value=d.phone2||''; $('#bk-date').value=d.date||it.event_date||''; $('#bk-people').value=d.headcount||it.headcount||'';
    var sh=d.start_h, eh=d.end_h; if(sh==null && SLOT_H[d.slot]){ sh=SLOT_H[d.slot][0]; eh=SLOT_H[d.slot][1]; }
    if(sh==null && d.t_start && d.t_end){ var a=parseInt(d.t_start,10), b=parseInt(d.t_end,10); if(!isNaN(a)&&!isNaN(b)){ if(b<=a) b+=24; sh=a; eh=b; } }
    bkTimes(sh, eh);
    var lastQ=(cur&&cur.quotes&&cur.quotes[0]); $('#bk-amount').value=currentAmount(it,lastQ)==null?'':currentAmount(it,lastQ); bkSync();
    $('#bk-memo').value=[lastQ?'견적 '+lastQ.quote_no+' · '+won(lastQ.total):'', d.amount_note||''].filter(Boolean).join(' · ');
  }
  window.addEventListener('admin-contacts-updated',function(){loadBookings();if(!$('#view-resv').hidden)loadResv();if(cur&&cur.item&&!$('#adm-drawer').hidden)A('/inquiries/'+encodeURIComponent(cur.item.ref)).then(function(r){cur=r;renderDetail();}).catch(function(e){if(!guard(e))M.toast(e.message);});});
  function serviceChips(item){
    var names={catering:'출장뷔페',reception:'케이터링',cocktail:'칵테일'},states={confirmed:'이용 확정',pending:'상담 중',cancelled:'취소'};
    var type=item.kind==='pending'?'inquiry':'booking',ref=type==='inquiry'?item.ref:(item.code||item.booking_code),editable=!!ref&&!['cancelled','대기 취소','취소·환불','삭제됨'].includes(item.status);
    var chips=(item.services||[]).filter(function(s){return names[s.kind]&&states[s.status];}).map(function(s){var text=esc(names[s.kind]+(s.people?' '+s.people+'명':'')+(s.meal_time&&s.status!=='cancelled'?' · '+s.meal_time+' 시작':'')+' · '+states[s.status]);return editable?'<button type="button" class="cat-st cat-'+s.status+' adm-service-edit" data-service-target="'+esc(type+'/'+ref+'/'+s.kind)+'" aria-haspopup="dialog" aria-expanded="false" aria-label="'+text+' — 식음료 관리">'+text+'</button>':'<span class="cat-st cat-'+s.status+'">'+text+'</span>';});
    return chips.length?'<div class="adm-service-chips" aria-label="식음료 진행 상태">'+chips.join('')+'</div>':'';
  }
  function calendarServiceDot(item){
    var services=item.services||(Object.keys(item.data||{}).filter(function(k){var v=item.data[k];return ['catering','reception','cocktail'].includes(k)&&v&&typeof v==='object'&&!v.removed;}).map(function(k){return {kind:k,status:item.data[k].status||'pending',meal_time:item.data[k].meal_time||''};}));
    if(!services.length)return '';
    return '<button type="button" class="cal-food-dot" data-food-target="'+esc(item.booking_code?'booking/'+item.booking_code:'inquiry/'+item.ref)+'" data-food-info="'+esc(JSON.stringify(services))+'" data-food-customer="'+esc(item.customer_name||item.name||'')+'" aria-label="'+esc((item.customer_name||item.name||'')+' 식음료 진행 상태 보기')+'" aria-expanded="false"><span aria-hidden="true"></span></button>';
  }
  function matchesConfirmedService(item,value){
    if(!value) return true;
    return (item.services||[]).some(function(s){return s.status==='confirmed'&&['catering','reception','cocktail'].includes(s.kind)&&(value==='confirmed'||s.kind===value);});
  }
  function reservationFilterMatch(item,status,query){
    var cancelled=['cancelled','대기 취소','취소·환불','삭제됨'].includes(item.status);
    if(status==='active'&&cancelled)return false;
    if(status==='cancelled'&&!cancelled)return false;
    if(status&&status!=='active'&&status!=='cancelled'&&item.status!==status)return false;
    var normalize=function(v){return String(v||'').toLowerCase().replace(/[-\s]/g,'');},q=normalize(query);
    if(!q)return true;
    var d=item.data||{};return normalize([item.name,item.customer_name,item.phone,item.phone2,item.code,item.booking_code,item.ref,item.inquiry_ref,item.memo,item.food_event?.location,d.food_event?.location,d.name,d.phone,d.phone2].join(' ')).indexOf(q)>=0;
  }
  function reservationPaymentMatch(item,value){
    if(!value)return true;var status=item.payment_status||'unpaid';
    if(value==='outstanding')return reservationFilterMatch(item,'active','')&&
      ['unpaid','reservation_paid','venue_paid','food_paid','partial_paid','needs_review'].includes(status)&&
      !(item.space_id==='food-only'&&status==='food_paid');
    return status===value;
  }
  function reservationChannelMatch(item,value){
    if(!value)return true;
    var channel=item.channel||(item.data||{}).channel||((item.inquiry_ref||item.ref)?'web':'');
    return channel===value;
  }
  function reservationMonth(){return typeof window!=='undefined'&&window.MEGASPOT_RESERVATION_PERIOD?window.MEGASPOT_RESERVATION_PERIOD.get():'';}
  var bkCache=[], bkRequest=0;
  function loadBookings(){
    var box=$('#bk-list');
    var filter=$('#bk-filter').value, month=reservationMonth(), request=++bkRequest, params=filter==='upcoming'?'?status=confirmed'+(month?'':'&from='+todayIso()):filter&&filter!=='active'?'?status='+encodeURIComponent(filter):'';
    if(month){var range=window.MEGASPOT_RESERVATION_PERIOD.bounds(month);params+=(params?'&':'?')+'from='+range.from+'&to='+range.to;}
    AList('/bookings'+params).then(function(r){ if(request!==bkRequest) return; bkCache=r.items||[]; drawBookings(); }).catch(function(e){ if(request===bkRequest) fail(box)(e); });
  }
  // Keep the current viewport when refreshed rows change height or disappear.
  function keepReservationScroll(render){
    var x=window.scrollX,y=window.scrollY,root=document.documentElement,anchor=root.style.overflowAnchor;
    root.style.overflowAnchor='none';
    try{render();if(window.MEGASPOT_RESERVATION_ACTIONS)window.MEGASPOT_RESERVATION_ACTIONS();window.scrollTo({left:x,top:y,behavior:'instant'});}
    finally{root.style.overflowAnchor=anchor;}
  }
  function drawBookings(){keepReservationScroll(drawBookingsContent);}
  function drawBookingsContent(){
    var f=$('#bk-filter').value, service=$('#bk-service-filter').value, space=$('#bk-space-filter').value, month=reservationMonth(), query=$('#bk-q')?$('#bk-q').value:'', payment=$('#bk-payment-filter')?$('#bk-payment-filter').value:'', channel=$('#bk-channel-filter')?$('#bk-channel-filter').value:'', t=todayIso();
    var onlyFood=$('#bk-food-filter')?.getAttribute?.('aria-pressed')==='true';
    var list=bkCache.filter(function(b){ return (!onlyFood||b.space_id==='food-only')&&(!month||String(b.date).slice(0,7)===month)&&(!space||spKey(b.space_id)===space)&&matchesConfirmedService(b,service)&&reservationChannelMatch(b,channel)&&reservationPaymentMatch(b,payment)&&reservationFilterMatch(b,f==='upcoming'?'confirmed':f,query)&&(f!=='upcoming'||month||b.date>=t); });
    var summary=$('#bk-service-summary');summary.hidden=!service;summary.textContent=service?$('#bk-service-filter').selectedOptions[0].textContent+' · '+list.length+'건':'';
    if(f==='upcoming') list.sort(function(a,b){ return a.date<b.date?-1:1; });
    $('#bk-list').innerHTML=list.length?list.map(function(b){
      var st={confirmed:['예약 확정','st-ok'],completed:['이용 완료','st-done'],payment_review:['결제 완료 · 일정 확인 필요','st-quote'],cancelled:['취소','st-cancel']}[b.status]||[b.status,''];
      var food=b.space_id==='food-only', shortcuts=food?foodBookingShortcuts(b.inquiry_ref,b.status,b.booking_code,b.food_event):'';
      // 대관 예약: 결제·보증금·수납 요약은 한 줄로, 작업 버튼은 지금 할 일 1개 + 더보기 (2026-12-20)
      if(!food) return '<div class="adm-row bk-row-v2"'+(b.inquiry_ref?' data-ref="'+esc(b.inquiry_ref)+'"':'')+'><div class="r1"><b>'+esc(b.customer_name)+'</b>'+spaceTag(b.space_id)+'<span class="st '+st[1]+'">'+st[0]+'</span></div>'+serviceChips(b)+'<div class="r2">'+esc(b.multiday_to&&b.multiday_to>b.date?periodText(b.date,b.multiday_to)+' · 연속 대관 '+periodDays(b.date,b.multiday_to)+'일':kd(b.date))+' · '+esc(b.food_event?[foodEventTime(b.food_event),b.food_event.location].filter(Boolean).join(' · '):b.start_h!=null&&b.end_h!=null?hl(b.start_h)+'–'+hl(b.end_h):(SLOT[b.slot]||b.slot||''))+(b.headcount?' · '+b.headcount+'명':'')+(b.amount!=null?' · <b>'+esc(won(b.amount))+'</b>':'')+'</div>'+(b.memo?'<div class="tiny muted">'+esc(b.memo)+'</div>':'')+'<div class="r3"><span>'+esc(b.booking_code)+(b.inquiry_ref?' · '+esc(b.inquiry_ref):'')+' · <a href="tel:'+esc(b.phone)+'">'+esc(b.phone)+'</a>'+(b.phone2?' · <a href="tel:'+esc(b.phone2)+'">'+esc(b.phone2)+'</a>':'')+'</span></div>'+'<div class="bk-money">'+paymentBadge(b,false)+depositStatus(b)+settlementSummary(b,true)+'</div>'+bookingActions(b,{act:'bk',money:true,review:true})+'</div>';
      return '<div class="adm-row"'+(b.inquiry_ref?' data-ref="'+esc(b.inquiry_ref)+'"':'')+'><div class="r1"><b>'+esc(b.customer_name)+'</b>'+spaceTag(b.space_id)+'<span class="st '+st[1]+'">'+st[0]+'</span>'+depositControl(b)+payoutBookingButton(b.booking_code)+'</div>'+(food&&b.status==='cancelled'?'':serviceChips(b))+paymentBadge(b,false)+settlementSummary(b)+'<div class="r2">'+esc(b.multiday_to&&b.multiday_to>b.date?periodText(b.date,b.multiday_to)+' · 연속 대관 '+periodDays(b.date,b.multiday_to)+'일':kd(b.date))+' · '+esc(b.food_event?[foodEventTime(b.food_event),b.food_event.location].filter(Boolean).join(' · '):b.start_h!=null&&b.end_h!=null?hl(b.start_h)+'–'+hl(b.end_h):(SLOT[b.slot]||b.slot||''))+(b.headcount?' · '+b.headcount+'명':'')+(b.amount!=null?' · <b>'+esc(won(b.amount))+'</b>':'')+'</div>'+(b.memo?'<div class="tiny muted">'+esc(b.memo)+'</div>':'')+'<div class="r3"><span>'+esc(b.booking_code)+(b.inquiry_ref?' · '+esc(b.inquiry_ref):'')+' · <a href="tel:'+esc(b.phone)+'">'+esc(b.phone)+'</a>'+(b.phone2?' · <a href="tel:'+esc(b.phone2)+'">'+esc(b.phone2)+'</a>':'')+'</span><span'+(food?' class="food-rs-actions"':'')+'>'+shortcuts+(['confirmed','completed'].includes(b.status)?(b.space_id==='food-only'?'':'<button type="button" class="btn btn-light btn-sm" data-refund-code="'+esc(b.booking_code)+'">보증금 환급</button> ')+cdBtn(b.booking_code, b.confirm_issued, 'btn-sm',b.space_id==='food-only')+' ':'')+(b.status==='payment_review'?'<button class="btn btn-primary btn-sm" type="button" data-bk="confirmed" data-code="'+esc(b.booking_code)+'">일정 검토 후 확정</button>':'')+(b.status==='confirmed'?(b.space_id==='food-only'?'':guideControl(b.booking_code,b.guide_status))+(b.multiday_to&&b.multiday_to>=todayIso()?' <span class="small" title="마지막 날 이후에 이용 완료로 바꿀 수 있습니다">연속 대관 ~'+esc(kd(b.multiday_to))+'</span>':' <button class="btn btn-light btn-sm" type="button" data-bk="completed" '+(b.space_id==='food-only'?'data-food-event ':'')+'data-code="'+esc(b.booking_code)+'">이용 완료</button>')+' <button class="btn btn-light btn-sm" type="button" data-bk="cancelled" data-code="'+esc(b.booking_code)+'">취소</button>':'')+'</span></div></div>';
    }).join(''):emptyMsg(service?'현재 예약 상태에 해당하는 식음료 이용 확정 건이 없습니다. 예약 상태나 식음료 필터를 변경해 주세요.':'해당하는 예약이 없습니다.');
  }
  $('#bk-channel-filter').addEventListener('change',drawBookings);
  $('#bk-payment-filter').addEventListener('change',drawBookings);
  $('#bk-q').addEventListener('input',drawBookings);
  $('#bk-month-filter').addEventListener('change', loadBookings);
  $('#bk-filter').addEventListener('change', loadBookings); $('#bk-service-filter').addEventListener('change', drawBookings); $('#bk-space-filter').addEventListener('change', drawBookings); $('#bk-reload').addEventListener('click', loadBookings);
  $('#bk-list').addEventListener('click', changeDeposit);
  function completeDateOk(b){ var d=b&&b.dataset&&b.dataset.date; return !d||d<=todayIso()||confirm('아직 이용일('+kd(d)+') 전입니다. 그래도 이용 완료로 바꿀까요?'); }
  $('#bk-list').addEventListener('click', function(e){ var b=e.target.closest('button[data-bk]'); if(!b) return; var s=b.dataset.bk;
    if(s==='completed'&&!completeDateOk(b)) return;
    if(s==='cancelled'){window.dispatchEvent(new CustomEvent('admin-cancellation-open',{detail:{codes:[b.dataset.code]}}));return;}
    if(!confirm(s==='confirmed'?'일정 검토 후 예약을 확정할까요? 최신 일정이 겹치면 확정하지 않습니다. 확정하면 기존 설정에 따른 안내가 이어집니다.':s==='completed'?(b.hasAttribute('data-food-event')?'식음료 예약을 이용 완료로 처리할까요?':'이용 완료로 처리할까요? 예약자 대표 연락처로 설문 알림톡을 1회 발송합니다. 야간에는 다음 오전 9시부터 발송합니다.'):'이 예약을 취소할까요? 달력의 마감 표시도 풀립니다.')) return;
    A('/bookings/'+b.dataset.code,{method:'PATCH', body:{status:s,confirm_review:s==='confirmed'}}).then(function(){ M.toast(s==='completed'&&!b.hasAttribute('data-food-event')?'이용 완료로 변경했습니다. 설문 알림톡 발송 상태는 이용 의견에서 확인해 주세요.':'변경했습니다.'); loadBookings(); }).catch(function(x){ if(!guard(x)) M.toast(x.message); }); });
  $('#bk-form').addEventListener('submit', function(e){ e.preventDefault(); var f=e.target; if(!M.validate(f)) return; var d=M.formData(f); d.block_calendar=!!f.block_calendar.checked; var button=f.querySelector('[type=submit]'); if(button.disabled) return; button.disabled=true;
    function save(){ return A('/bookings',{method:'POST', body:d}).catch(function(x){ if(x.code==='DATE_HAS_BOOKING' && !d.force && confirm(x.message+'\n\n두 팀을 함께 받기로 확인한 경우에만 계속하세요. 그래도 확정할까요?')){ d.force=true; return save(); } throw x; }); }
    save().then(function(r){ var m=$('#bk-msg'); note(m,'예약을 등록했습니다. 예약번호 '+r.booking_code+' — 고객에게 안내해 주세요. ',true); m.insertAdjacentHTML('beforeend', cdBtn(r.booking_code, false, 'btn-sm')); f.reset(); fillSpaces(); bkTimes(); loadBookings(); })
    .catch(function(x){ if(!guard(x)) note($('#bk-msg'), x.message); }).finally(function(){ button.disabled=false; }); });

  /* =================== 일자별 예약 · 문의 (예약 확정 / 예약 문의 후보) =================== */
  var RS={ range:'upcoming', kind:'all', items:[], today:todayIso(), undated:0, request:0, loading:false, ready:null, ext:{}, readyFailed:false, readySeq:0, readyFilter:'', open:{} };
  var DOWK=['일','월','화','수','목','금','토'];
  function isoAdd(iso,n){ return E?E.addDays(iso,n):iso; }
  function rangeOf(k){
    var t=todayIso(), d=new Date(t+'T12:00:00'), y=d.getFullYear(), m=d.getMonth();
    var iso=function(x){ return x.getFullYear()+'-'+M.pad2(x.getMonth()+1)+'-'+M.pad2(x.getDate()); };
    if(k==='week'){ var dow=(d.getDay()+6)%7, mon=new Date(d); mon.setDate(d.getDate()-dow); var sun=new Date(mon); sun.setDate(mon.getDate()+6); return [iso(mon), iso(sun)]; }
    if(k==='month') return [iso(new Date(y,m,1)), iso(new Date(y,m+1,0))];
    if(k==='next') return [iso(new Date(y,m+1,1)), iso(new Date(y,m+2,0))];
    if(k==='past') return ['', isoAdd(t,-1)];
    return [t, ''];
  }
  function setRange(k){ if(window.MEGASPOT_RESERVATION_PERIOD)window.MEGASPOT_RESERVATION_PERIOD.set('');RS.range=k; var r=rangeOf(k); $('#rs-from').value=r[0]; $('#rs-to').value=r[1]; $$('#view-resv [data-range]').forEach(function(b){ b.classList.toggle('on', b.dataset.range===k); }); }
  function loadResv(focusRef){
    if(reservationMonth())RS.range='custom';
    if(!$('#rs-from').value && !$('#rs-to').value) setRange(RS.range);
    var box=$('#rs-list'), request=++RS.request;
    RS.loading=true;
    if(RS.onLoad) RS.onLoad();   // 준비 상태(안내·확정서·외부 차단)는 따로 읽어 줄 칩에 합칩니다
    // Retain rendered rows during refresh so the page cannot collapse to the top.
    if(!box.children.length) box.innerHTML='<div class="empty small">불러오는 중…</div>';
    box.setAttribute('aria-busy','true');
    AList('/reservations?from='+encodeURIComponent($('#rs-from').value)+'&to='+encodeURIComponent($('#rs-to').value)).then(function(r){
      if(request!==RS.request) return;
      RS.loading=false;
      RS.items=r.items||[]; RS.visits=r.visits||[]; RS.today=r.today||todayIso(); RS.undated=r.undated||0; box.setAttribute('aria-busy','false'); drawResv();
      if(typeof focusRef==='string'&&!$('#view-resv').hidden){
        var grip=$$('#rs-list tr[data-ref]').find(function(row){ return row.dataset.ref===focusRef; });
        if(grip){ var control=$('.rs-grip',grip); if(control) control.focus({preventScroll:true}); }
      }
    }).catch(function(error){
      if(request!==RS.request) return;
      RS.loading=false; box.setAttribute('aria-busy','false'); if(RS.items.length){if(!guard(error)) M.toast(error.message||'예약 현황을 새로 불러오지 못했습니다.');}else fail(box)(error);
    });
  }
  var BST={confirmed:['예약 확정','st-ok'],completed:['이용 완료','st-done'],payment_review:['결제 완료 · 일정 확인 필요','st-quote'],cancelled:['취소','st-cancel']};
  // 상태·경로·검색으로 거른 목록 (구분 탭은 아직 적용 전) — 날짜별 확정/후보 개수는 이 목록으로 셉니다
  var PAYMENT_CHECKS={unpaid:"입금 전",reservation_paid:"예약금 입금 완료",venue_paid:"대관비용 입금 완료",food_paid:"식음료 입금 완료",venue_fully_paid:"전체 입금 완료(대관)",fully_paid:"전체 입금 완료(대관+식음료)",partial_paid:"일부 입금·잔금 확인 필요",needs_review:"입금 범위 확인 필요"},paymentSaving=new Set();
  function foodPaymentBadge(item,calendar){
    var code=item.booking_code||item.code, status=item.payment_status||'unpaid', ref=item.ref,
      text=status==='food_paid'?'전체 입금 완료':status==='partial_paid'?'일부 입금':(PAYMENT_CHECKS[status]||'입금 전'),
      short={reservation_paid:'예약금 완료',food_paid:'전체 입금 완료',partial_paid:'일부 입금'},
      label=calendar?(short[status]||text):text, name=item.name||item.customer_name||code||ref||'',
      buttonClass='adm-payment-badge'+(calendar?' cal-payment-badge':'');
    if(!code)return ref&&paymentEditable(item)?'<button type="button" class="'+buttonClass+'" data-payment-editor="inquiry/'+esc(ref)+'" aria-haspopup="dialog" aria-label="'+esc(name+' 결제 상태: '+text)+'" title="'+esc(text)+'">'+(calendar?'':'결제 · ')+esc(label)+' ⌄</button>':'';
    if(item.status==='cancelled')return '<button type="button" class="'+buttonClass+'" data-settlement-code="'+esc(code)+'" title="취소 정산·수납">'+(calendar?'취소 정산':'취소 정산·수납')+'</button>';
    return '<select class="select rs-payment-status" data-food-payment="'+esc(code)+'" data-payment-status="'+esc(PAYMENT_CHECKS[status]?status:'unpaid')+'" aria-label="'+esc(name+' 결제 상태·입금 기록: '+text)+'" title="'+esc(text)+'">'+
      '<option value="">'+esc(label)+'</option>'+
      (!['reservation_paid','food_paid'].includes(status)?'<option value="reservation">예약금 입금 완료</option>':'')+
      (status!=='food_paid'?'<option value="balance">전체 입금 완료</option>':'')+
      '<option value="receipt">'+(status==='food_paid'?'추가 입금 기록':'일부 입금 기록')+'</option>'+
      '<option value="refund">환불 기록</option><option value="history">수납·환불 내역</option></select>';
  }
  function paymentBadge(item,calendar){
    if(item.space_id==='food-only')return foodPaymentBadge(item,calendar);
    var type=item.booking_code||item.kind==='booking'?'booking':'inquiry',ref=type==='booking'?(item.booking_code||item.code):item.ref,status=PAYMENT_CHECKS[item.payment_status]?item.payment_status:'unpaid',text=PAYMENT_CHECKS[status],short={unpaid:'입금 전',reservation_paid:'예약금 완료',venue_paid:'대관 완료',food_paid:'식음료 완료',venue_fully_paid:'대관 전체 완료',fully_paid:'대관+식음료 완료',partial_paid:'일부 입금',needs_review:'범위 확인'},name=item.customer_name||item.name||ref||'',disabled=!ref||!paymentEditable(item);
    return '<button type="button" class="adm-payment-badge'+(calendar?' cal-payment-badge':'')+'" data-payment-editor="'+esc(type+'/'+(ref||''))+'" data-payment-status="'+status+'" aria-haspopup="dialog" aria-label="'+esc(name+' 결제 상태: '+text+' — 변경')+'" title="'+esc(text)+'"'+(disabled?' disabled':'')+'>'+(calendar?'':'결제 · ')+esc(calendar?short[status]:text)+' ⌄</button>';
  }
  function paymentKey(it){return (it.kind==='booking'?'booking:'+it.code:'inquiry:'+it.ref);}
  function paymentEditable(it){return !['cancelled','대기 취소','취소·환불','삭제됨'].includes(it.status);}
  function paymentControl(it){var value=PAYMENT_CHECKS[it.payment_status]?it.payment_status:'unpaid';return '<div class="rs-payment-control"><select class="select rs-payment-status" data-rs-payment="'+esc(paymentKey(it))+'" data-payment-status="'+value+'" aria-label="'+esc(it.name||it.code||it.ref)+' 결제 상태"'+(paymentSaving.has(paymentKey(it))||!paymentEditable(it)?' disabled':'')+'>'+Object.keys(PAYMENT_CHECKS).map(function(k){return '<option value="'+k+'"'+(k===value?' selected':'')+'>'+PAYMENT_CHECKS[k]+'</option>';}).join('')+'</select><small class="rs-payment-current">'+esc(PAYMENT_CHECKS[value])+'</small></div>'; }
  function resvBase(skipReady){
    var st=$('#rs-status').value, rf=skipReady?'':RS.readyFilter, ch=$('#rs-ch').value, sp=$('#rs-space')?$('#rs-space').value:'', q=$('#rs-q').value.trim().toLowerCase().replace(/-/g,'');
    return RS.items.filter(function(it){
      if((sp && spKey(it.space_id)!==sp)||(foodFilter('rs-food-filter')&&it.space_id!=='food-only')) return false;
      if(!matchesConfirmedService(it,$('#rs-service-filter').value)) return false;
      if(!reservationFilterMatch(it,st,q))return false;
      if(!reservationPaymentMatch(it,$('#rs-payment-filter').value))return false;
      if(!reservationChannelMatch(it,ch))return false;
      if(rf){ var rd=readyOf(it); if(!rd||!(rf==='ext'?rd.ext:rd.todo)) return false; }
      return true;
    });
  }
  function resvFiltered(){
    var base=resvBase(), list=RS.kind==='all'?base:base.filter(function(it){ return it.kind===RS.kind; });
    if(RS.range==='past') list=list.slice().reverse();
    return list;
  }
  function resvTime(it){ if(it.food_event)return foodEventTime(it.food_event)||'시간 미정'; if(it.start_h!=null&&it.end_h!=null) return hl(it.start_h)+'–'+hl(it.end_h); if(it.t_start&&it.t_end) return it.t_start+'–'+it.t_end; return SLOT[it.slot]||'시간 미정'; }
  function resvHours(it){ return it.start_h!=null&&it.end_h!=null?(it.end_h-it.start_h)+'시간':''; }
  function dLabel(iso){ var n=E?E.diffDays(RS.today, iso):null; if(n===0) return '<em class="rs-d today">오늘</em>'; if(n===1) return '<em class="rs-d soon">내일</em>'; if(n>1&&n<=7) return '<em class="rs-d soon">D-'+n+'</em>'; return ''; }
  var SRC={adjusted:'운영자 수정 금액',booking:'예약 금액',order:'온라인 결제',quote:'견적',estimate:'예상'};
  // 검색·경로·상태 필터를 쓰는 중에는 일부만 보여서 순번을 끌어 바꾸지 않습니다
  function waitDraggable(){ var st=$('#rs-status').value; return !$('#rs-service-filter').value && !$('#rs-payment-filter').value && !$('#rs-ch').value && !($('#rs-space')&&$('#rs-space').value) && !$('#rs-q').value.trim() && (st===''||st==='active'); }
  // 날짜별 집계 — 전체(bk·pend)와 공간별(sp[공간].bk·pend)을 함께 셉니다. 겹침 표시는 같은 공간 안에서만 봅니다.
  // 연속 대관은 기간의 날마다 확정·대기로 셉니다 (같은 날 다른 문의의 겹침 표시)
  function dayStats(base){ function itemDays(it){ if(!(it.multiday_to&&it.multiday_to>it.date)) return [it.date]; var out=[],c=new Date(it.date+'T12:00:00Z'); while(out.length<62){ var s=c.toISOString().slice(0,10); if(s>it.multiday_to)break; out.push(s); c.setUTCDate(c.getUTCDate()+1); } return out; }
    var day={}; base.forEach(function(item){ itemDays(item).forEach(function(dk){ var it=item; var x=day[dk]||(day[dk]={bk:0,pend:0,bkList:[],sp:{}}); var k=spKey(it.space_id), s=x.sp[k]||(x.sp[k]={bk:0,pend:0}); if(it.kind==='booking'){ if(['confirmed','completed'].includes(it.status)){ x.bk++; s.bk++; x.bkList.push(it); } } else if(it.status!=='대기 취소'){ x.pend++; s.pend++; } else x.cancelled=(x.cancelled||0)+1; }); }); return day; }
  function spClash(x){ var sp=x&&x.sp||{}; return Object.keys(sp).some(function(k){ var s=sp[k]; return k!=='food-only'&&s.pend>0 && (s.bk>0 || s.pend>1); }); }
  function updateResvSearch(count){
    var query=$('#rs-q').value.trim(), active=!!query, status=$('#rs-search-status');
    $('#rs-search').classList.toggle('is-active',active);
    $('#rs-search-clear').disabled=!active;
    status.hidden=!active;
    $('#rs-search-summary').textContent=active?'검색 적용 중 · “'+query+'” · 결과 '+count+'건':'';
  }
  /* 준비 상태 칩 (2026-12-16) — 미안내·미발급·보증금·외부 차단을 한 줄에 모읍니다.
     안내·확정서·통합 링크는 /booking-readiness, 외부 차단은 /spacecloud-blocks 조회 결과(둘 다 읽기 전용)를 예약번호로 맞춥니다. */
  var EXT_LABEL={block:'외부 차단 필요',release:'외부 해제 필요',review:'외부 이용 시간 확인'};
  function readyOf(it){
    if(!it||it.kind!=='booking'||!it.code||it.space_id==='food-only') return null;
    var ext=RS.ext&&RS.ext[it.code]||null, extText=ext?EXT_LABEL[ext]:'';
    if(it.status==='completed') return null;
    if(it.status==='cancelled') return ext?{parts:[],todo:false,ext:true,extText:extText,reasons:[]}:null;
    if(it.status==='payment_review') return {parts:['일정 확인 후 준비'],hold:true,todo:false,ext:!!ext,extText:extText,reasons:['일정을 확인해 예약을 확정하면 안내·확정서를 준비할 수 있습니다.']};
    if(it.status!=='confirmed') return null;
    var r=RS.ready&&RS.ready[it.code], parts=[], todo=false, reasons=[];
    if(!RS.ready&&!RS.readyFailed) return {parts:['확인 중…'],wait:true,todo:false,ext:!!ext,extText:extText,reasons:[]};
    if(r){
      parts.push(r.guide.complete?'안내 완료':r.guide.label); if(!r.guide.complete){ todo=true; if(r.guide.reason) reasons.push('이용 안내: '+r.guide.reason); }
      parts.push(r.confirmation.complete?'확정서 발급':'확정서 '+r.confirmation.label); if(!r.confirmation.complete){ todo=true; if(r.confirmation.reason) reasons.push('확정서: '+r.confirmation.reason); }
      if(!r.portal.complete){ todo=true; parts.push('링크 미준비'); if(r.portal.reason) reasons.push('통합 링크: '+r.portal.reason); }
    } else {
      // 조회 범위 밖이거나 준비 상태를 못 읽었을 때는 목록에 있는 값만으로 표시합니다
      var sent=it.guide_status==='delivered';
      parts.push(sent?'안내 완료':'안내 확인 필요'); parts.push(it.confirm_issued?'확정서 발급':'확정서 미발급');
      todo=!sent||!it.confirm_issued;
    }
    if(it.deposit_refunded!==1&&it.deposit_refunded!==true&&(it.deposit_paid===0||it.deposit_paid===false)){ todo=true; parts.push('보증금 미입금'); }
    return {parts:parts,todo:todo,ext:!!ext,extText:extText,reasons:reasons};
  }
  function readyChip(it){
    var rd=readyOf(it); if(!rd) return '<span class="muted">—</span>';
    var main=rd.parts.length?'<span class="rs-ready '+(rd.wait?'is-wait':rd.hold?'is-hold':rd.todo?'is-todo':'is-ok')+'"'+(rd.reasons.length?' title="'+esc(rd.reasons.join('\n'))+'"':'')+'>'+esc(rd.todo||rd.wait||rd.hold?rd.parts.join(' · '):'준비 완료')+'</span>':'';
    return main+(rd.ext?'<span class="rs-ready is-ext">'+esc(rd.extText)+'</span>':'');
  }
  function drawReadyBar(){
    var bar=$('#rs-ready'); if(!bar) return;
    var all=resvBase(true), todo=0, ext=0;
    all.forEach(function(it){ var rd=readyOf(it); if(rd&&rd.todo) todo++; if(rd&&rd.ext) ext++; });
    var f=RS.readyFilter||'', btn=function(k,label,n){ return '<button type="button" class="chip'+(f===k?' on':'')+(k&&n?' is-hot':'')+'" data-rs-ready="'+k+'" aria-pressed="'+(f===k)+'">'+label+(k?' <b>'+n+'</b>':'')+'</button>'; };
    bar.innerHTML='<span class="rs-ready-cap">준비 상태</span>'+btn('','전체')+btn('todo','준비 안 됨',todo)+btn('ext','외부 차단 필요',ext)
      +(RS.readyFailed?'<span class="tiny muted">준비 상태를 다 불러오지 못해 목록에 있는 값으로만 표시합니다.</span>':'')
      +'<span class="rs-ready-links"><button type="button" class="linkish" data-go="booking-readiness">안내·확정서 한꺼번에 →</button><button type="button" class="linkish" data-go="spacecloud-blocks">외부 차단 작업 →</button></span>';
  }
  function drawResv(){keepReservationScroll(drawResvContent);}
  function drawResvContent(){
    if(RS.loading) return;
    var base=resvBase(), list=resvFiltered(), box=$('#rs-list'), day=dayStats(base);
    updateResvSearch(list.length); drawReadyBar();
    var cnt={ all:base.length, booking:base.filter(function(x){ return x.kind==='booking'; }).length, pending:base.filter(function(x){ return x.kind==='pending' && x.status!=='대기 취소'; }).length };
    $$('#rs-tabs [data-kind]').forEach(function(b){ b.setAttribute('aria-selected', String(b.dataset.kind===RS.kind)); var em=b.querySelector('em'); if(em) em.textContent=cnt[b.dataset.kind]; });
    var bk=list.filter(function(x){ return x.kind==='booking' && ['confirmed','completed'].includes(x.status); }), pend=list.filter(function(x){ return x.kind==='pending' && x.status!=='대기 취소'; });
    var sum=bk.reduce(function(a,x){ return a+(+x.amount||0); },0), noAmt=bk.filter(function(x){ return x.amount==null; }).length;
    var clashDays=Object.keys(day).filter(function(k){ return spClash(day[k]); }).length;
    var rv=pend.filter(function(x){ return x.reserve; }).length;
    $('#rs-kpis').innerHTML='<div class="kpi"><small>예약 확정</small><b>'+bk.length+'<span class="small">건</span></b></div>'
      +'<div class="kpi"><small>확정 금액 합계</small><b>'+esc(man(sum))+'</b>'+(noAmt?'<span class="tiny muted">금액 미입력 '+noAmt+'건</span>':'')+'</div>'
      +'<div class="kpi'+(pend.length?' hot':'')+'"><small>예약 문의 (미정)</small><b>'+pend.length+'<span class="small">건</span></b>'+(rv?'<span class="tiny">홈페이지 예약 신청 '+rv+'건</span>':'')+'</div>'
      +'<div class="kpi'+(clashDays?' warn':'')+'"><small>후보가 겹치는 날</small><b>'+clashDays+'<span class="small">일</span></b><span class="tiny muted">확정 예약이 있거나 후보가 2건 이상</span></div>';
    var und=RS.undated?'<div class="rs-note">날짜가 정해지지 않은 예약 문의 <b>'+RS.undated+'건</b>은 일자별 목록에 나오지 않습니다. <button type="button" class="linkish" data-go="inq:open">문의 관리에서 보기 →</button></div>':'';
    if(!list.length){ box.innerHTML=und+emptyMsg($('#rs-q').value.trim()?'검색어와 일치하는 예약·문의가 없습니다. 위의 검색 초기화 버튼을 눌러 검색어를 지울 수 있습니다.':($('#rs-service-filter').value?'현재 기간과 조건에 해당하는 식음료 이용 확정 건이 없습니다. 식음료 필터나 다른 조건을 변경해 주세요.':$('#rs-payment-filter').value?'선택한 결제 상태에 해당하는 예약·문의가 없습니다.':RS.readyFilter?'선택한 준비 상태에 해당하는 예약이 없습니다.':'이 기간에 해당하는 예약이 없습니다.')); return; }
    var months={}, mOrder=[];
    list.forEach(function(it){ var mk=String(it.date).slice(0,7); if(!months[mk]){ months[mk]={ days:{}, order:[] }; mOrder.push(mk); } var mo=months[mk]; if(!mo.days[it.date]){ mo.days[it.date]=[]; mo.order.push(it.date); } mo.days[it.date].push(it); });
    var head='<thead><tr><th>시간</th><th>고객</th><th>인원</th><th class="r">금액</th><th>상태</th><th>준비</th><th><span class="sr-only">자세히</span></th></tr></thead>';
    box.innerHTML=und+mOrder.map(function(mk){
      var mo=months[mk], all=[]; mo.order.forEach(function(dk){ all=all.concat(mo.days[dk]); });
      var gb=all.filter(function(x){ return x.kind==='booking'&&['confirmed','completed'].includes(x.status); }), gp=all.filter(function(x){ return x.kind==='pending' && x.status!=='대기 취소'; }), gs=gb.reduce(function(a,x){ return a+(+x.amount||0); },0);
      return '<div class="rs-group"><div class="rs-ghead"><b>'+(+mk.slice(0,4))+'년 '+(+mk.slice(5,7))+'월</b><span>확정 '+gb.length+'건 · '+esc(won(gs))+(gp.length?' · 예약 문의 '+gp.length+'건':'')+'</span></div>'
        +mo.order.map(function(dk){
          var rows=mo.days[dk].slice().sort(function(a,b){ if(a.kind!==b.kind) return a.kind==='booking'?-1:1; if(a.kind==='pending') return (a.wait?.no??Number.MAX_SAFE_INTEGER)-(b.wait?.no??Number.MAX_SAFE_INTEGER); return (a.start_h==null?99:a.start_h)-(b.start_h==null?99:b.start_h); });
          var mdEnd=rows.reduce(function(e,it){ return it.multiday_to&&it.multiday_to>e?it.multiday_to:e; },'');   // 연속 대관이 있는 날은 머리에 기간을 함께 적습니다
          var x=day[dk]||{bk:0,pend:0}, dt=new Date(dk+'T12:00:00'), dow=dt.getDay(), off=E&&E.isOff(dk), past=dk<RS.today, clash=spClash(x);
          var pk=(E0&&E0.peakOf)?E0.peakOf(dk):null;   // 성수기 표시는 1호 요금표 기준 (12월·1월은 두 공간이 같고 10/30·31만 1호)
          var vn=(RS.visits||[]).filter(function(v){ return v.date===dk && v.status!=='done' && (!$('#rs-space')||!$('#rs-space').value||spKey(v.space_id)===$('#rs-space').value); }).length;
          return '<div class="rs-day'+(clash?' clash':'')+(past?' past':'')+(dk===RS.today?' is-today':'')+'">'
            +'<div class="rs-dhead"><b class="rs-date'+(off||dow===0?' off':'')+(dow===6?' sat':'')+'">'+(+dk.slice(5,7))+'.'+(+dk.slice(8,10))+' ('+DOWK[dow]+')'+(mdEnd>dk?' ~ '+esc(kdShort(mdEnd).replace('(',' (')):'')+'</b>'+(mdEnd>dk?'<span class="rs-peak">연속 대관 '+periodDays(dk,mdEnd)+'일</span>':'')+dLabel(dk)+(pk?'<span class="rs-peak">성수기</span>':'')
            +'<span class="rs-dsum">'+(x.bk?'<span class="st st-ok">확정 '+x.bk+'</span>':'')+(x.pend?'<span class="st st-new">대기 '+x.pend+'</span>':'')+(x.cancelled?'<span class="st st-done">대기 취소 '+x.cancelled+'</span>':'')+'</span>'
            +(clash?'<span class="rs-clash">'+(x.bk?'확정 예약이 있는 날 · 대기 '+x.pend+'명':'같은 날 대기 '+x.pend+'명')+'</span>':'')
            +(vn&&!foodFilter('rs-food-filter')?'<button type="button" class="rs-vchip" data-vday="'+esc(dk)+'" title="이날 현장답사 일정 보기">현장답사 '+vn+'건 →</button>':'')
            +(x.pend>1&&RS.kind!=='booking'?'<span class="rs-hint">'+(waitDraggable()?'⠿ 끌어서 대기 순번 변경':'검색·필터를 풀면 대기 순번을 바꿀 수 있습니다')+'</span>':'')+'</div>'
            +'<table class="rs-table rs-compact">'+head+'<tbody>'+rows.map(function(it){ return resvRow(it, x, past); }).join('')+'</tbody></table></div>';
        }).join('')+'</div>';
    }).join('');
  }
  function foodReservationButton(ref,label,action,primary){
    return '<button type="button" class="btn '+(primary?'btn-primary':'btn-light')+' btn-xs" data-food-open="'+esc(ref)+'"'+
      (action?' data-food-action="'+action+'"':'')+'>'+label+'</button>';
  }
  function payoutBookingButton(code){
    return '<button type="button" class="btn btn-light btn-xs" data-payout-booking="'+esc(code)+'">지급·환급 보기</button>';
  }
  function foodOperationsButton(code,size){
    return code?'<button type="button" class="btn btn-light '+size+'" data-food-operations-code="'+esc(code)+'">현장 운영·잔금 안내</button>':'';
  }
  function foodBookingShortcuts(ref,status,code,event){
    if(!ref)return '';
    if(status==='confirmed')return foodReservationButton(ref,'예약 수정','terms',true)+
      (event?.quote_no?foodReservationButton(ref,'구성·인원 변경','change'):'')+foodOperationsButton(code,'btn-xs');
    if(status==='cancelled')return '<button type="button" class="btn btn-light btn-xs" data-food-settlement-doc="'+esc(code)+'">취소·환불 정산서</button>'+
      foodReservationButton(ref,'예약 재확정','reconfirm')+foodOperationsButton(code,'btn-xs')+foodDeleteButton(ref,code);
    return foodReservationButton(ref,'상세')+foodOperationsButton(code,'btn-xs')+(status==='completed'?foodDeleteButton(ref,code):'');
  }
  function resvRow(it, x, past){
    var isB=it.kind==='booking', waitCancelled=it.status==='대기 취소', st=isB?(BST[it.status]||[it.status,'']):[it.status,ST_CLS[it.status]||'st-new'];
    var wait=!isB&&!waitCancelled&&it.wait;
    var grip=wait&&wait.total>1?'<button type="button" class="rs-grip" data-wdate="'+esc(it.date)+'"'+(waitDraggable()?'':' disabled')+' title="끌어서 대기 순번 바꾸기 (키보드: 위·아래 화살표)" aria-label="'+esc(it.name||'')+' 대기 순번 바꾸기, 현재 '+esc(wait.no)+'번"><svg viewBox="0 0 10 16" aria-hidden="true"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="7.5" cy="8" r="1.4"/><circle cx="2.5" cy="13" r="1.4"/><circle cx="7.5" cy="13" r="1.4"/></svg></button>':'';
    var kind=isB?(it.space_id==='food-only'&&it.status==='cancelled'?'<span class="kind kind-cancel">취소</span>':it.status==='payment_review'?'<span class="kind kind-pd">일정 확인</span>':'<span class="kind kind-bk">확정</span>'):waitCancelled?'<span class="kind kind-cancel">대기 취소</span>':grip+(wait?'<span class="kind kind-pd wait-no" title="같은 호점·이용일 예약 대기 순번">대기 <b>'+esc(wait.no)+'</b>번</span>':'<span class="kind kind-pd">예약 문의</span>')+(it.reserve?'<span class="tag-rv">예약 신청</span>':'');
    var tel=String(it.phone||'').replace(/[^0-9+]/g,'');
    var acts=(tel?'<a class="btn btn-light btn-xs" href="tel:'+esc(tel)+'" aria-label="전화">전화</a>':'');
    if(isB && !it.ref && it.code && ['confirmed','completed','payment_review'].includes(it.status))
      acts+='<button class="btn btn-light btn-xs" type="button" data-booking-breakdown="'+esc(it.code)+'">견적 내역</button> ';
    if(isB && ['confirmed','completed'].includes(it.status) && it.code) acts+=cdBtn(it.code, it.confirm_issued,undefined,it.space_id==='food-only');
    if(isB && it.code && ['confirmed','completed'].includes(it.status)) acts+=payoutBookingButton(it.code);
    if(isB && it.status==='confirmed' && it.space_id!=='food-only') acts+=guideControl(it.code,it.guide_status);
    if(it.space_id==='food-only'&&it.ref){
      if(!isB)acts=(waitCancelled?foodReservationButton(it.ref,'상세'):
        foodReservationButton(it.ref,it.food_quote_ready?'예약 확정':'견적 만들기',it.food_quote_ready?'terms':'quote',true))+acts+foodDeleteButton(it.ref);
      else acts=foodBookingShortcuts(it.ref,it.status,it.code,it.food_event)+acts;
    }
    if(isB && it.status==='confirmed') acts+=(past&&!(it.multiday_to&&it.multiday_to>=RS.today)?'<button class="btn btn-light btn-xs" type="button" data-rsact="completed" '+(it.space_id==='food-only'?'data-food-event ':'')+'data-code="'+esc(it.code)+'">이용 완료</button>':'')+'<button class="btn btn-light btn-xs" type="button" data-rsact="cancelled" data-code="'+esc(it.code)+'">취소</button>';
    if(!isB && waitCancelled && it.space_id!=='food-only') acts+='<button class="btn btn-light btn-xs" type="button" data-waitact="restore" data-ref="'+esc(it.ref)+'">대기 복원</button>';
    if(!isB && !waitCancelled && it.space_id!=='food-only') acts+='<button class="btn btn-light btn-xs" type="button" data-waitact="cancel" data-ref="'+esc(it.ref)+'">대기 취소</button>';
    if(!isB && !waitCancelled && it.space_id!=='food-only') acts+='<button class="btn btn-primary btn-xs" type="button" data-rsconfirm="'+esc(it.ref)+'">확정</button>';
    var chs=it.channel==='online'?'<span class="ch-tag ch-online">온라인 결제</span>':(it.channel?chTag(it.channel, it.channel_note):'<span class="muted">—</span>');
    // 한 줄 = 고객·시간·인원·금액·상태·준비 (2026-12-16). 결제·보증금·메모·상태 변경은 '자세히' 줄에 모읍니다.
    var key=it.code||it.ref||'', open=!!(key&&RS.open&&RS.open[key]), moreId='rs-more-'+(RS.moreSeq=(RS.moreSeq||0)+1);
    var taken=!isB && !waitCancelled && it.space_id!=='food-only' && x.sp && x.sp[spKey(it.space_id)] && x.sp[spKey(it.space_id)].bk;
    var stateCell=isB?'<span class="st '+st[1]+'">'+esc(st[0])+'</span>':kind;
    var more=function(k,v,cls){ return '<div class="rs-more-item'+(cls?' '+cls:'')+'"><span class="rs-more-k">'+k+'</span><div class="rs-more-v">'+v+'</div></div>'; };
    var rd=readyOf(it), readyNote=rd&&(rd.reasons.length||rd.ext)?more('준비',esc(rd.reasons.join(' / ')||'')+(rd.ext?(rd.reasons.length?'<br>':'')+esc(rd.extText)+' — 외부 차단 작업에서 처리합니다. <button type="button" class="linkish" data-go="spacecloud-blocks">바로 가기 →</button>':''),'rs-more-wide'):'';
    var detail='<tr class="rs-more-row'+(isB?' booking':' pending')+'" id="'+moreId+'"'+(open?'':' hidden')+'><td colspan="7"><div class="rs-more">'
      +more('연락처',(tel&&isB&&it.space_id!=='food-only'?'<a href="tel:'+esc(tel)+'" class="rs-tel">'+esc(it.phone)+'</a>':esc(it.phone||'—'))+(it.purpose&&PUR[it.purpose]?' · '+esc(PUR[it.purpose]):'')+(famAsk(it)?'<small class="rs-fam">+ '+esc(famAsk(it))+'</small>':'')+(it.code?'<small>예약번호 '+esc(it.code)+'</small>':'')+(it.ref?'<small>문의 '+esc(it.ref)+'</small>':''))
      +more('경로',chs)
      +more('결제',it.space_id==='food-only'?foodPaymentBadge(it):paymentControl(it),'rs-payment-cell')
      +(it.space_id==='food-only'?'':more('보증금',depositControl(it)))
      +more('운영 메모','<span class="adm-operation-memo">'+esc(it.memo||'–')+'</span>','rs-operation-memo rs-more-wide')
      +((it.space_id==='food-only'&&it.status==='cancelled')||!serviceChips(it)?'':more('식음료',serviceChips(it)+(it.catering?'<small class="rs-cat">출장뷔페 '+esc(won(it.catering.total||0))+'</small>':''),'rs-more-wide'))
      +readyNote
      +(isB&&it.space_id!=='food-only'?rsBookingActions(it,past):'<div class="rs-more-acts'+(it.space_id==='food-only'?' food-rs-actions':'')+'">'+acts+'</div>')
      +'</div></td></tr>';
    return '<tr class="rs-row '+(isB?'booking':'pending')+(waitCancelled?' cancelled wait-cancelled':it.status==='cancelled'?' cancelled':'')+(past?' past':'')+(open?' is-open':'')+'" data-date="'+esc(it.date)+'" data-space="'+esc(spKey(it.space_id))+'" data-more="'+moreId+'" data-key="'+esc(key)+'"'+(it.ref?' data-ref="'+esc(it.ref)+'" tabindex="0"':'')+'>'
      +'<td data-th="시간" class="rs-c-time">'+(it.multiday_to&&it.multiday_to>it.date?'<b class="rs-period">'+esc(periodText(it.date,it.multiday_to))+'</b><small>연속 대관 '+periodDays(it.date,it.multiday_to)+'일 · '+esc(resvTime(it))+'</small>':'<b>'+esc(resvTime(it))+'</b>')+(it.food_event?.location?'<small>'+esc(it.food_event.location)+'</small>':'')+(resvHours(it)?'<small>'+esc(resvHours(it))+'</small>':'')+'</td>'
      +'<td data-th="고객" class="rs-c-who"><b>'+esc(it.name||'')+'</b>'+spaceTag(it.space_id)+(taken?'<small class="rs-taken">이 날 확정 예약 있음</small>':'')+'</td>'
      +'<td data-th="인원" class="rs-c-n">'+(it.headcount?it.headcount+'명':'—')+'</td>'
      +'<td data-th="금액" class="r rs-c-amt">'+(it.amount!=null?'<b>'+esc(won(it.amount))+'</b>':'<span class="muted">미정</span>')+'</td>'
      +'<td data-th="상태" class="rs-c-st">'+stateCell+'</td>'
      +'<td data-th="준비" class="rs-c-ready">'+readyChip(it)+'</td>'
      +'<td class="rs-c-more"><button type="button" class="rs-more-btn" data-rs-more="'+moreId+'" aria-expanded="'+open+'" aria-controls="'+moreId+'" aria-label="'+esc((it.name||'')+' 자세히 · 결제·보증금·상태 변경')+'">자세히<span aria-hidden="true"> ⌄</span></button></td></tr>'
      +detail;
  }
  /* 대관 예약 작업 버튼 (2026-12-20): 지금 할 일 1개만 앞에 두고 나머지는 '더보기' 안에
     문서 · 연락 · 돈 · 예약 상태로 나눕니다. 일자별 예약('자세히') · 예약 관리 목록 · 달력에서 연 문의 상세가 같이 씁니다.
     opts.act: 상태 변경 버튼 속성(rsact=일자별, bk=예약 관리, drawer=문의 상세) · opts.money: 수납·정산 버튼까지 넣기 · opts.review: 일정 검토 후 확정 */
  function rsBookingActions(it,past){ return bookingActions(it,{act:'rsact'}); }
  function bookingCanComplete(it,today){ return it.status==='confirmed'&&!(it.multiday_to&&it.multiday_to>=today); }
  function bookingActions(it,opts){
    opts=opts||{};
    var code=it.code||it.booking_code, name=it.name||it.customer_name||'', act=opts.act||'rsact', today=(typeof RS!=='undefined'&&RS.today)||todayIso();
    var live=['confirmed','completed'].includes(it.status), last=it.multiday_to&&it.multiday_to>it.date?it.multiday_to:it.date;
    var b=function(attr,label,cls){ return '<button class="btn btn-light btn-xs'+(cls?' '+cls:'')+'" type="button" '+attr+'>'+label+'</button>'; };
    var statusAttr=function(s){ return 'data-'+(act==='drawer'?'drawer-bk':act)+'="'+s+'" data-code="'+esc(code)+'" data-date="'+esc(last||'')+'"'; };
    var s=it.settlement, cancelled=it.status==='cancelled';
    var items={
      review:opts.review&&it.status==='payment_review'?b(statusAttr('confirmed'),'일정 검토 후 확정'):'',
      quote:code&&!(it.ref||it.inquiry_ref)&&['confirmed','completed','payment_review'].includes(it.status)?b('data-booking-breakdown="'+esc(code)+'"','견적 내역'):'',
      cdoc:live&&code?'<button class="btn btn-light btn-xs cdoc-btn'+(it.confirm_issued?' on':'')+'" type="button" data-cdoc="'+esc(code)+'" title="'+(it.confirm_issued?'예약확정서 발급됨 · 다시 열기':'예약확정서 만들기')+'">'+(it.confirm_issued?'확정서 ✓':'확정서')+'</button>':'',
      portal:live&&code?b('data-portal-code="'+esc(code)+'"','통합 안내'):'',
      guide:it.status==='confirmed'&&code?guideControl(code,it.guide_status):'',
      notice:live&&code?b('data-notification-code="'+esc(code)+'"','알림 현황'):'',
      contacts:live&&code?b('data-booking-contacts="'+esc(code)+'"','연락처 관리'):'',
      feedback:opts.money&&it.status==='completed'&&code?b('data-open-feedback="'+esc(code)+'"','이용 의견'):'',
      settle:opts.money&&s&&code?b('data-settlement-code="'+esc(code)+'"','수납·환불 기록'):'',
      refund:opts.money&&live&&code?b('data-refund-code="'+esc(code)+'"','보증금 환급'):'',
      payout:live&&code?payoutBookingButton(code):'',
      cancelSettle:opts.money&&s&&code?b('data-cancellation-code="'+esc(code)+'"',cancelled?'취소 정산·정산서':'취소·환불 정산'):'',
      reconfirm:opts.money&&s&&cancelled&&code?b('data-reconfirm-code="'+esc(code)+'"','이 예약 재확정'):'',
      done:bookingCanComplete(it,today)&&code?b(statusAttr('completed'),'이용 완료'):'',
      cancel:it.status==='confirmed'&&code?b(statusAttr('cancelled'),'예약 취소','rs-act-danger'):''
    };
    // 지금 할 일: 이용일이 지났으면 이용 완료, 아니면 준비가 덜 된 것부터(확정서 → 이용 안내 → 통합 안내), 다 됐으면 알림 현황
    var r=typeof RS!=='undefined'&&RS.ready&&RS.ready[code], next='';
    if(it.status==='confirmed'){
      if(items.done&&last&&last<=today) next='done';
      else if(r) next=!r.confirmation.complete?'cdoc':!r.guide.complete?'guide':!r.portal.complete?'portal':'notice';
      else next=!it.confirm_issued?'cdoc':it.guide_status!=='delivered'?'guide':'notice';
    } else if(it.status==='completed') next=opts.money?'settle':'payout';
    else if(it.status==='payment_review') next=items.review?'review':'quote';
    else if(cancelled) next='cancelSettle';
    var lead={cdoc:it.confirm_issued?'확정서 다시 보기':'확정서 발급',guide:'이용 안내 보내기',portal:'통합 안내 보내기',notice:'알림 현황',done:'이용 완료 처리',payout:'지급·환급 보기',quote:'견적 내역',settle:'수납·환불 기록',review:'일정 검토 후 확정',cancelSettle:'취소 정산·정산서'};
    var primary=next&&items[next]?items[next].replace('btn btn-light btn-xs','btn btn-primary btn-xs rs-act-next').replace(/>([^<]*)(<small>|<\/button>)/,'>'+lead[next]+'$2'):'';
    var groups=[['문서',['quote','cdoc','guide','portal']],['연락',['notice','contacts','feedback']],['돈',['settle','refund','payout','cancelSettle']],['예약 상태',['review','done','reconfirm','cancel']]];
    var body=groups.map(function(g){ var list=g[1].filter(function(k){ return k!==next&&items[k]; }).map(function(k){ return items[k]; }); return list.length?'<div class="rs-act-group"><span class="rs-act-group-k">'+g[0]+'</span><div class="rs-act-group-v">'+list.join('')+'</div></div>':''; }).join('');
    var wait=it.status==='confirmed'&&!items.done&&it.multiday_to?'<span class="tiny muted rs-act-note">연속 대관 마지막 날('+esc(kd(it.multiday_to))+') 뒤에 이용 완료로 바꿀 수 있습니다</span>':'';
    if(!primary&&!body) return wait;
    return '<div class="rs-more-acts rs-acts-v2">'+primary+(body?'<details class="rs-acts-more"><summary aria-label="'+esc(name+' 예약 작업 더보기')+'">더보기</summary><div class="rs-acts-more-body">'+body+'</div></details>':'')+wait+'</div>';
  }
  $('#view-resv').addEventListener('click', function(e){ var vd=e.target.closest('[data-vday]'); if(vd){ e.stopPropagation(); $('#vs-from').value=vd.dataset.vday; $('#vs-to').value=vd.dataset.vday; VS.range='custom'; $$('#view-visits [data-vrange]').forEach(function(b){ b.classList.remove('on'); }); go('visits'); return; } var r=e.target.closest('[data-range]'); if(r){ setRange(r.dataset.range); loadResv(); return; } var t=e.target.closest('#rs-tabs [data-kind]'); if(t){ RS.kind=t.dataset.kind; drawResv(); } });
  /* '자세히' 줄 열고 닫기 — 다시 그려도 열어 둔 줄은 그대로 둡니다 */
  function toggleMore(row, force){
    var more=row&&document.getElementById(row.dataset.more); if(!more) return;
    var open=force==null?more.hidden:force; more.hidden=!open; row.classList.toggle('is-open',open);
    var b=row.querySelector('[data-rs-more]'); if(b) b.setAttribute('aria-expanded',String(open));
    if(row.dataset.key){ if(open) RS.open[row.dataset.key]=1; else delete RS.open[row.dataset.key]; }
  }
  // 대기 순번을 옮긴 뒤에는 '자세히' 줄을 제 줄 바로 아래로 되돌립니다
  function reattachMore(tb){ [].slice.call(tb.querySelectorAll('tr.rs-row[data-more]')).forEach(function(r){ var m=document.getElementById(r.dataset.more); if(m&&r.nextSibling!==m) r.after(m); }); }
  $('#rs-list').addEventListener('click', function(e){
    var b=e.target.closest('[data-rs-more]'); if(b){ e.stopPropagation(); toggleMore(b.closest('tr.rs-row')); return; }
    // 문의 상세가 없는 확정 예약은 줄을 눌러도 '자세히'가 열립니다
    var row=e.target.closest('tr.rs-row'); if(row && !row.dataset.ref && !e.target.closest('a,button,select,input,label,summary')) toggleMore(row);
  }, true);
  $('#rs-ready').addEventListener('click', function(e){ var b=e.target.closest('[data-rs-ready]'); if(!b) return; RS.readyFilter=b.dataset.rsReady; drawResv(); });
  function loadResvReady(){
    var seq=++RS.readySeq, from=$('#rs-from').value, to=$('#rs-to').value;
    if(!from&&to) from=isoAdd(to,-365);
    var qs='scope=all&filter=all&page_size=200'+(from?'&from='+encodeURIComponent(from):'')+(to?'&to='+encodeURIComponent(to):'');
    var ready=AList('/booking-readiness?'+qs).then(function(r){ var map={}; (r.items||[]).forEach(function(x){ map[x.booking_code]=x; }); return map; });
    var ext=A('/spacecloud-blocks').then(function(r){
      var map={}, rank={review:1,release:2,block:3};
      (r.items||[]).forEach(function(x){ if(x.code&&(x.action==='block'||x.action==='release')&&!x.automatic_processing&&(rank[x.action]>(rank[map[x.code]]||0))) map[x.code]=x.action; });
      (r.review||[]).forEach(function(x){ if(x.code&&!map[x.code]) map[x.code]='review'; });
      return map;
    });
    Promise.allSettled([ready,ext]).then(function(res){
      if(seq!==RS.readySeq) return;
      RS.readyFailed=res[0].status!=='fulfilled'; RS.ready=res[0].status==='fulfilled'?res[0].value:{};
      RS.ext=res[1].status==='fulfilled'?res[1].value:{};
      if(res[1].status!=='fulfilled') RS.readyFailed=true;
      if(!RS.loading) drawResv();
    });
  }
  RS.onLoad=loadResvReady;

  $('#rs-month-filter').addEventListener('change',function(){if(!reservationMonth())setRange('upcoming');loadResv();});
  ['#rs-from','#rs-to'].forEach(function(sel){ $(sel).addEventListener('change', function(){ if(window.MEGASPOT_RESERVATION_PERIOD)window.MEGASPOT_RESERVATION_PERIOD.set('',true);RS.range='custom'; $$('#view-resv [data-range]').forEach(function(b){ b.classList.remove('on'); }); loadResv(); }); });
  ['#rs-status','#rs-ch','#rs-space','#rs-payment-filter','#rs-service-filter'].forEach(function(sel){ if($(sel)) $(sel).addEventListener('change', drawResv); });
  $('#rs-q').addEventListener('input', drawResv);
  $('#rs-search-clear').addEventListener('click', function(){ $('#rs-q').value=''; drawResv(); $('#rs-q').focus(); });
  $('#rs-list').addEventListener('change',function(e){
    var select=e.target.closest('[data-rs-payment]');if(!select)return;
    var key=select.dataset.rsPayment,it=RS.items.find(function(x){return paymentKey(x)===key;});if(!it)return;
    var value=select.value;select.value=it.payment_status||'unpaid';
    window.dispatchEvent(new CustomEvent('admin-payment-editor-open',{detail:{target:(it.kind==='booking'?'booking/'+it.code:'inquiry/'+it.ref),status:value,trigger:select}}));
  });
  $('#rs-list').addEventListener('click', changeDeposit);
  $('#rs-reload').addEventListener('click', loadResv);
  $('#rs-print').addEventListener('click', function(){ document.body.classList.add('print-resv'); window.print(); setTimeout(function(){ document.body.classList.remove('print-resv'); }, 800); });
  $('#rs-csv').addEventListener('click', function(){
    var list=resvFiltered(); if(!list.length){ M.toast('내려받을 예약이 없습니다.'); return; }
    var cols=['이용일','요일','시간','구분','대기 순번','진행 상태','예약자','연락처','문의 경로','인원','금액(원)','금액 기준','결제','보증금 상태','예약번호','문의번호','목적','메모'];
    var rows=list.map(function(it){ var dow=DOWK[new Date(it.date+'T12:00:00').getDay()]; return [it.date,dow,resvTime(it),it.kind==='booking'?(it.status==='payment_review'?'일정 확인 필요':'예약 확정'):(it.reserve?'예약 문의(홈페이지 예약 신청)':'예약 문의'),it.wait?.no??'',it.kind==='booking'?(BST[it.status]||[it.status])[0]:it.status,it.name,it.phone,it.channel==='online'?'온라인 결제':(it.channel?chLabel(it.channel,it.channel_note):''),it.headcount||'',it.amount!=null?it.amount:'',SRC[it.amount_src]||'',PAYMENT_CHECKS[it.payment_status]||PAYMENT_CHECKS.unpaid,it.deposit_refunded?'환급 완료':it.deposit_paid==null?'확인 전':it.deposit_paid?'입금 완료':'미입금',it.code||'',it.ref||'',PUR[it.purpose]||it.purpose||'',it.memo||'']; });
    var csv='﻿'+[cols].concat(rows).map(function(r){ return r.map(function(v){ v=String(v==null?'':v); return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v; }).join(','); }).join('\r\n');
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})); a.download='메가스팟_일자별예약_'+($('#rs-from').value||'처음')+'_'+($('#rs-to').value||'이후')+'.csv'; document.body.appendChild(a); a.click(); a.remove();
  });
  /* 예약 대기 순번 — 손잡이(⠿)를 끌거나, 손잡이에서 위·아래 화살표로 바꿉니다 (마우스·터치 모두) */
  var DRAG=null, waitSaving=false;
  function waitRows(tb, sp){ return [].slice.call(tb.querySelectorAll('tr.rs-row.pending')).filter(function(r){ return r.querySelector('.wait-no')&&(!sp||spKey(r.dataset.space)===sp); }); }
  function waitRenumber(tb){ SPACE_IDS.forEach(function(sp){ waitRows(tb, sp).forEach(function(r,i){ var b=r.querySelector('.wait-no b'); if(b) b.textContent=i+1; }); }); }
  function waitSave(date, refs, focusRef, sp){
    waitSaving=true;
    A('/reservations/waitlist',{method:'POST', body:{date:date, space_id:sp||DEFAULT_SPACE, refs:refs}}).then(function(){
      M.toast((+date.slice(5,7))+'월 '+(+date.slice(8,10))+'일 대기 순번을 저장했습니다.'); loadResv(focusRef);
    }).catch(function(x){ if(guard(x)) return; M.toast(x.message||'순번을 저장하지 못했습니다.'); loadResv(); }).finally(function(){ waitSaving=false; });
  }
  $('#rs-list').addEventListener('pointerdown', function(e){
    var g=e.target.closest('.rs-grip'); if(waitSaving || DRAG || !g || g.disabled || (e.pointerType==='mouse' && e.button!==0)) return;
    e.preventDefault(); e.stopPropagation();
    var tr=g.closest('tr.rs-row'), tb=tr.parentNode;
    DRAG={ tr:tr, tb:tb, date:g.dataset.wdate, sp:spKey(tr.dataset.space), orig:waitRows(tb, spKey(tr.dataset.space)).map(function(r){ return r.dataset.ref; }), y:e.clientY };
    try{ g.setPointerCapture(e.pointerId); }catch(_){}
    tr.classList.add('dragging'); document.body.classList.add('rs-dragging');
  });
  document.addEventListener('pointermove', function(e){
    if(!DRAG) return; e.preventDefault();
    var others=waitRows(DRAG.tb, DRAG.sp).filter(function(r){ return r!==DRAG.tr; }), before=null;
    for(var i=0;i<others.length;i++){ var rc=others[i].getBoundingClientRect(); if(e.clientY < rc.top+rc.height/2){ before=others[i]; break; } }
    if(before){ if(DRAG.tr.nextSibling!==before) DRAG.tb.insertBefore(DRAG.tr, before); }
    else if(others.length){ var last=others[others.length-1]; if(last.nextSibling!==DRAG.tr) last.parentNode.insertBefore(DRAG.tr, last.nextSibling); }
    waitRenumber(DRAG.tb);
    if(e.clientY<70) window.scrollBy(0,-14); else if(e.clientY>window.innerHeight-70) window.scrollBy(0,14);
  }, { passive:false });
  function dragEnd(){
    if(!DRAG) return; var d=DRAG; DRAG=null;
    d.tr.classList.remove('dragging'); document.body.classList.remove('rs-dragging');
    reattachMore(d.tb);
    var now=waitRows(d.tb, d.sp).map(function(r){ return r.dataset.ref; });
    if(now.join()!==d.orig.join()) waitSave(d.date, now, null, d.sp);
  }
  document.addEventListener('pointerup', dragEnd); document.addEventListener('pointercancel', dragEnd);
  $('#rs-list').addEventListener('keydown', function(e){
    var g=e.target.closest('.rs-grip'); if(waitSaving || DRAG || !g || g.disabled || (e.key!=='ArrowUp' && e.key!=='ArrowDown')) return;
    e.preventDefault();
    var tr=g.closest('tr.rs-row'), tb=tr.parentNode, sp=spKey(tr.dataset.space), rows=waitRows(tb, sp), i=rows.indexOf(tr), j=e.key==='ArrowUp'?i-1:i+1;
    if(j<0 || j>=rows.length) return;
    if(e.key==='ArrowUp') tb.insertBefore(tr, rows[j]); else tb.insertBefore(tr, rows[j].nextSibling);
    reattachMore(tb); waitRenumber(tb); waitSave(g.dataset.wdate, waitRows(tb, sp).map(function(r){ return r.dataset.ref; }), tr.dataset.ref, sp);
  });
  $('#rs-list').addEventListener('click', function(e){
    if(e.target.closest('.rs-grip')){ e.stopPropagation(); return; }
    var w=e.target.closest('button[data-waitact]');
    if(w){ e.stopPropagation(); var action=w.dataset.waitact;
      if(!confirm(action==='cancel'?'이 문의의 예약 대기를 취소할까요? 문의·견적·메모는 회색 기록으로 남습니다.':'예약 대기를 복원할까요? 해당 날짜의 대기 순번 맨 뒤에 추가됩니다.')) return;
      w.disabled=true;
      A('/inquiries/'+encodeURIComponent(w.dataset.ref)+'/wait-'+action,{method:'POST'}).then(function(){ M.toast(action==='cancel'?'대기를 취소했습니다. 기록은 그대로 남아 있습니다.':'대기를 복원했습니다.'); loadResv(); }).catch(function(x){ if(!guard(x)) M.toast(x.message); }).finally(function(){ w.disabled=false; }); return;
    }
    var c=e.target.closest('button[data-rsconfirm]');
    if(c){ e.stopPropagation(); var it=RS.items.filter(function(x){ return x.kind==='pending' && x.ref===c.dataset.rsconfirm; })[0]; if(it) openConfirm(confirmFromRs(it)); return; }
    var b=e.target.closest('button[data-rsact]');
    if(b){ e.stopPropagation(); var s=b.dataset.rsact;
      if(s==='completed'&&!completeDateOk(b)) return;
      if(s==='cancelled'){window.dispatchEvent(new CustomEvent('admin-cancellation-open',{detail:{codes:[b.dataset.code]}}));return;}
      if(!confirm(s==='confirmed'?'일정 검토 후 예약을 확정할까요? 최신 일정이 겹치면 확정하지 않습니다. 확정하면 기존 설정에 따른 안내가 이어집니다.':s==='completed'?(b.hasAttribute('data-food-event')?'식음료 예약을 이용 완료로 처리할까요?':'이용 완료로 처리할까요? 예약자 대표 연락처로 설문 알림톡을 1회 발송합니다. 야간에는 다음 오전 9시부터 발송합니다.'):'이 예약을 취소할까요? 달력의 마감 표시도 풀립니다.')) return;
      A('/bookings/'+b.dataset.code,{method:'PATCH', body:{status:s}}).then(function(){ M.toast(s==='completed'&&!b.hasAttribute('data-food-event')?'이용 완료로 변경했습니다. 설문 알림톡 발송 상태는 이용 의견에서 확인해 주세요.':'변경했습니다.'); loadResv(); }).catch(function(x){ if(!guard(x)) M.toast(x.message); }); return; }
  });

  // 문의 상세(달력·문의 목록에서 열림)의 연결된 예약: 이용 완료 · 예약 취소 (2026-12-20)
  $('#adm-drawer').addEventListener('click', function(e){
    var b=e.target.closest('button[data-drawer-bk]'); if(!b) return; e.stopPropagation(); var s=b.dataset.drawerBk, code=b.dataset.code;
    if(s==='cancelled'){window.dispatchEvent(new CustomEvent('admin-cancellation-open',{detail:{codes:[code]}}));return;}
    if(s!=='completed'||!completeDateOk(b)) return;
    if(!confirm('이용 완료로 처리할까요? 예약자 대표 연락처로 설문 알림톡을 1회 발송합니다. 야간에는 다음 오전 9시부터 발송합니다.')) return;
    b.disabled=true;
    A('/bookings/'+code,{method:'PATCH', body:{status:'completed'}}).then(function(){
      M.toast('이용 완료로 변경했습니다. 설문 알림톡 발송 상태는 이용 의견에서 확인해 주세요.');
      if(cur&&cur.item) openInquiry(cur.item.ref);
      if(!$('#view-calendar').hidden) loadCalendar();
    }).catch(function(x){ b.disabled=false; if(!guard(x)) M.toast(x.message); });
  });

  /* =================== 예약 확정 창 (예약 문의 → 예약 확정 한 번에) =================== */
  var CF={ ref:null, force:false, space:DEFAULT_SPACE,packageId:'',reconfirm_code:'',reconfirmation:null,request_id:'',loading:false,load:0,day:null,saving:false };
  $('#cf-who').insertAdjacentHTML('afterend','<div class="f" id="cf-reconfirm-wrap" hidden><label for="cf-reconfirm">다시 확정할 기존 예약</label><select class="select" id="cf-reconfirm"></select><p class="tiny muted">기존 예약번호와 실제 입금·환불 기록을 유지합니다. 이전 취소 수수료는 별도로 더하지 않으며, 남아 있는 수납액을 새 확정 금액에 충당합니다.</p></div><div id="cf-reconfirmation-summary" class="notice small" hidden></div>');
  function inqHours(d){
    var sh=d.start_h, eh=d.end_h; if(sh==null && SLOT_H[d.slot]){ sh=SLOT_H[d.slot][0]; eh=SLOT_H[d.slot][1]; }
    if(sh==null && d.t_start && d.t_end){ var a=parseInt(d.t_start,10), b=parseInt(d.t_end,10); if(!isNaN(a)&&!isNaN(b)){ if(b<=a) b+=24; sh=a; eh=b; } }
    return [sh==null?null:+sh, eh==null?null:+eh];
  }
  function confirmFromInquiry(){
    var it=cur.item, d=it.data||{}, h=inqHours(d), lastQ=(cur.quotes||[])[0];
    return { multiday:d.multiday&&(d.multiday.days||[]).length>1?d.multiday:null, ref:it.ref, space_id:it.space_id||d.space_id||'', name:d.name||it.name, phone:d.phone||it.phone, date:d.date||it.event_date||'', start_h:h[0], end_h:h[1], packageId:d.pkg, headcount:d.headcount||it.headcount||'', amount:currentAmount(it,lastQ)==null?'':currentAmount(it,lastQ), channel:d.channel||'web', channel_note:d.channel_note||'', status:it.status,reconfirm_candidates:(cur.bookings||[]).filter(function(b){return b.status==='cancelled';}), memo:[lastQ?'견적 '+lastQ.quote_no:'', d.amount_note||''].filter(Boolean).join(' · ') };
  }
  function confirmFromRs(it){
    var h=inqHours(it);
    return { ref:it.ref, space_id:it.space_id||'', name:it.name, phone:it.phone, date:it.date, start_h:h[0], end_h:h[1], packageId:it.pkg, headcount:it.headcount||'', amount:it.amount!=null?it.amount:'', channel:it.channel||'web', channel_note:it.channel_note||'', status:it.status, memo:'' };
  }
  function cfHint(){
    var h=$('#cf-amount-hint'), date=$('#cf-date').value, sh=$('#cf-start').value, eh=$('#cf-end').value; h.innerHTML='';
    useSpace(CF.space);
    $$('#cf-pkgs [data-cfpkg]').forEach(function(b){ var p=E&&E.findPkg(b.dataset.cfpkg); b.classList.toggle('on', !!p && !!sh && +sh===p.start && +eh===p.end); });
    if(!E||!date||sh===''||eh==='') return;
    if(CF.multiday){ h.textContent='연속 대관은 하루 요금표 대신 저장한 연속 대관 견적 합계로 확정합니다.'; return; }
    var packageId=checkedFullDay(CF.packageId,date,sh,eh);
    var q=E.quote({ adminHours:true, date:date, start:+sh, end:+eh, packageId:packageId, people:Math.max(1,parseInt($('#cf-people').value,10)||D.people.base) }); if(!q) return;
    h.innerHTML=(packageId?'종일 대관 요금 ':'요금표 기준 ')+esc(won(q.total))+(q.peak?' (성수기)':'')+' · 옵션·할인 제외 <button type="button" class="linkish" id="cf-use-calc">넣기</button>';
    $('#cf-use-calc').addEventListener('click', function(){ $('#cf-amount').value=q.total;$('#cf-amount').dispatchEvent(new Event('input',{bubbles:true})); });
  }
  function cfUpdateSubmit(){
    $('#cf-submit').disabled=CF.saving||CF.loading||!!CF.day?.loading||!!CF.noPhone||(!$('#cf-reconfirm-wrap').hidden&&!CF.reconfirmation);
  }
  function cfLoadDay(date){
    var day={date:date,space:CF.space,loading:!!date,items:[],error:false};
    CF.day=day; cfSameDay(date); cfUpdateSubmit();
    if(!date) return;
    var encoded=encodeURIComponent(date);
    AList('/reservations?from='+encoded+'&to='+encoded).then(function(r){
      if(!Array.isArray(r.items)) throw Error('예약 현황을 확인하지 못했습니다.');
      day.items=r.items;
    }).catch(function(error){
      day.error=true;
      if(CF.day===day&&!$('#adm-confirm').hidden) guard(error);
    }).finally(function(){
      if(CF.day!==day||$('#adm-confirm').hidden) return;
      day.loading=false; cfSameDay(date); cfUpdateSubmit();
    });
  }
  function cfSameDay(date){
    var w=$('#cf-warn'), day=CF.day;
    if(!date){ w.hidden=true; w.textContent=''; return; }
    if(!day||day.date!==date||day.loading||day.error){
      w.innerHTML=day&&day.error?'최신 예약 대기를 확인하지 못했습니다. <button type="button" class="linkish" data-cf-day-retry>다시 확인</button>':'최신 예약과 대기 순번을 확인하는 중입니다.';
      w.hidden=false; w.classList.add('info'); return;
    }
    var rows=day.items.filter(function(x){ return x.date===date&&spKey(x.space_id)===day.space; });
    var same=rows.filter(function(x){ return x.kind==='booking'&&x.status==='confirmed'; });
    var pending=rows.filter(function(x){ return x.kind==='pending'&&x.wait; });
    var others=pending.filter(function(x){ return x.ref!==CF.ref; });
    var sv=$('#cf-start').value, ev=$('#cf-end').value, s=sv===''?null:+sv, e=ev===''?null:+ev;
    var clash=same.filter(function(b){ return s==null||e==null||b.start_h==null||b.end_h==null||(s<b.end_h&&b.start_h<e); });
    var msg=[];
    if(clash.length) msg.push('<b>이용 시간이 겹칠 수 있는 확정 예약이 있습니다.</b> '+clash.map(function(b){ return esc(b.name)+' '+esc(resvTime(b)); }).join(', ')+' — 시간을 확인해 주세요.');
    else if(same.length) msg.push('같은 날 다른 시간대 확정 예약 '+same.length+'건: '+same.map(function(b){ return esc(b.name)+' '+esc(resvTime(b)); }).join(', ')+' — 시간이 겹치지 않아 함께 받을 수 있습니다.');
    var me=pending.find(function(x){ return x.ref===CF.ref; });
    if(me){
      var ahead=others.filter(function(x){ return x.wait.no<me.wait.no; }).sort(function(a,b){ return a.wait.no-b.wait.no; });
      msg.push('이 문의는 같은 호점·이용일 기준 <b>대기 '+esc(me.wait.no)+'번</b>입니다.'+(ahead.length?' 앞 순번 '+ahead.map(function(x){ return esc(x.name||'')+'('+esc(x.wait.no)+'번)'; }).join(', '):''));
    }
    if(others.length) msg.push('같은 호점·이용일의 다른 예약 대기 '+others.length+'건이 있습니다. 확정한 뒤 그분들께는 다른 시간이나 날짜를 안내해 주세요.');
    w.innerHTML=msg.join('<br>'); w.hidden=!msg.length; w.classList.toggle('info', !clash.length);
  }
  function cfReconfirmationPreview(){
    var box=$('#cf-reconfirmation-summary'),r=CF.reconfirmation;if(!r){box.hidden=true;return;}var v=$('#cf-amount').value,amount=v===''?null:Number(v),p=window.MEGASPOT_SETTLEMENT.calculate({amount:amount,received:r.settlement.received,refunded:r.settlement.refunded,reconfirmation:{at:''}});box.hidden=false;box.innerHTML=window.MEGASPOT_SETTLEMENT.rows(p).map(function(row){return '<div>'+esc(row[0])+' <b>'+esc(row[1])+'</b></div>';}).join('');
  }
  function cfLoadReconfirmation(code){
    CF.reconfirm_code=code;CF.reconfirmation=null;CF.request_id=crypto.randomUUID();CF.loading=!!code;cfUpdateSubmit();cfReconfirmationPreview();if(!code)return;
    var n=++CF.load;A('/bookings/'+encodeURIComponent(code)+'/reconfirm').then(function(r){
      if(n!==CF.load||CF.reconfirm_code!==code) return;
      CF.reconfirmation=r; CF.space=spaceOk(r.booking.space_id); useSpace(CF.space);
      if(CF.day&&CF.day.space!==CF.space) cfLoadDay($('#cf-date').value);
      $('#cf-title').textContent='예약 재확정 · '+code; $('#cf-submit').textContent='예약 재확정'; cfReconfirmationPreview();
    }).catch(function(e){ if(n===CF.load&&!guard(e)) note($('#cf-msg'),e.message); }).finally(function(){ if(n===CF.load){ CF.loading=false; cfUpdateSubmit(); } });
  }
  $('#cf-reconfirm').addEventListener('change',function(){cfLoadReconfirmation(this.value);});
  $('#cf-form').addEventListener('input',function(){CF.request_id=crypto.randomUUID();cfReconfirmationPreview();});
  document.addEventListener('click',function(e){var b=e.target.closest('[data-reconfirm-code]');if(!b)return;e.preventDefault();e.stopPropagation();A('/bookings/'+encodeURIComponent(b.dataset.reconfirmCode)+'/reconfirm').then(function(r){var b=r.booking;openConfirm({ref:b.inquiry_ref,space_id:b.space_id,name:b.name,phone:b.phone,date:b.date,start_h:b.start_h,end_h:b.end_h,headcount:b.headcount,amount:b.amount,memo:b.memo,status:'취소·환불',reconfirm_code:b.code,reconfirm_candidates:[{booking_code:b.code,date:b.date}]});}).catch(function(e){if(!guard(e))M.toast(e.message);});},true);
  function openConfirm(src){
    if(!src || (!src.ref&&!src.reconfirm_code)) return;
    CF.reconfirm_code='';CF.reconfirmation=null;CF.loading=false;CF.load++;CF.request_id=crypto.randomUUID();
    CF.ref=src.ref||''; CF.force=false; CF.space=spaceOk(src.space_id); CF.packageId=src.packageId||''; useSpace(CF.space);
    $('#cf-title').textContent='예약 확정 · '+src.ref;
    $('#cf-who').innerHTML='<b>'+esc(src.name||'(이름 없음)')+'</b><span>'+esc(src.phone||'연락처 없음')+'</span><span class="tag-sp">'+esc(spaceShort(CF.space))+'</span>'+chTag(src.channel, src.channel_note)+(src.status?stBadge(src.status):'');
    $('#cf-date').value=src.date||''; $('#cf-date').min='';
    if(D){ $('#cf-start').innerHTML=nwHourOpts(ADMIN_HOURS.from, ADMIN_HOURS.to-1, src.start_h==null?'':src.start_h, '미정'); $('#cf-end').innerHTML=nwHourOpts(src.start_h!=null?+src.start_h+1:ADMIN_HOURS.from+1, ADMIN_HOURS.to, src.end_h==null?'':src.end_h, '미정');
      $('#cf-pkgs').innerHTML=D.packages.map(function(p){ return '<button type="button" class="chip" data-cfpkg="'+p.id+'">'+esc(p.label)+' '+esc(p.time)+'</button>'; }).join(''); }
    $('#cf-people').value=src.headcount||''; $('#cf-amount').value=src.amount===''||src.amount==null?'':src.amount; $('#cf-memo').value=src.memo||''; $('#cf-block').checked=false;
    $('#cf-msg').hidden=true; $('#cf-msg').classList.remove('cf-warn'); $('#cf-submit').textContent='예약 확정'; $('#cf-submit').disabled=false;
    var choices=src.reconfirm_candidates||[];$('#cf-reconfirm-wrap').hidden=!choices.length;$('#cf-reconfirm').innerHTML=(choices.length>1?'<option value="">기존 예약을 선택해 주세요</option>':'')+choices.map(function(b){return '<option value="'+esc(b.booking_code)+'">'+esc(b.booking_code)+' · '+esc(b.date||'')+'</option>';}).join('');
    // 연속 대관: 첫날로 예약 1건을 만들고 기간 전체를 마감합니다. 날짜는 견적에서만 바꿉니다 (2026-12-15)
    CF.multiday=src.multiday||null; $('#cf-date').readOnly=!!CF.multiday; $('#cf-block').closest('label')&&($('#cf-block').closest('label').hidden=!!CF.multiday);
    var mdNote=$('#cf-multiday'); if(!mdNote){ mdNote=document.createElement('p'); mdNote.id='cf-multiday'; mdNote.className='small'; $('#cf-who').after(mdNote); }
    mdNote.hidden=!CF.multiday; mdNote.innerHTML=CF.multiday?'<span class="tag">연속 대관</span> '+esc(kd(CF.multiday.from))+' – '+esc(kd(CF.multiday.to))+' ('+CF.multiday.days.length+'일) · 첫날로 예약 1건을 만들고 기간 전체를 달력에서 마감합니다. 금액은 연속 대관 견적 합계를 넣어 주세요.':'';
    // 연락처가 없으면 서버가 확정을 거절합니다(NO_PHONE). 창을 열 때 바로 알리고 확정 버튼을 막습니다 (2026-12-17)
    CF.noPhone=!choices.length&&String(src.phone||'').replace(/\D/g,'').length<9;
    var phoneNote=$('#cf-nophone'); if(!phoneNote){ phoneNote=document.createElement('div'); phoneNote.id='cf-nophone'; phoneNote.className='cf-warn'; phoneNote.setAttribute('role','alert'); $('#cf-who').after(phoneNote); }
    var canEdit=cur&&cur.item&&cur.item.ref===CF.ref;
    phoneNote.hidden=!CF.noPhone; phoneNote.innerHTML=CF.noPhone?'<b>연락처가 없어 예약을 확정할 수 없습니다.</b> 문의 상세 › 더보기 › 내용 수정에서 고객 연락처를 넣은 뒤 다시 확정해 주세요.'+(canEdit?' <button type="button" class="btn btn-light btn-xs" id="cf-nophone-edit">연락처 넣기</button>':''):'';
    if(CF.noPhone&&canEdit) $('#cf-nophone-edit').addEventListener('click',function(){ closeDrawer($('#adm-confirm'),true); openEdit(cur.item); });
    cfReconfirmationPreview(); cfHint(); openDrawer('#adm-confirm'); cfLoadDay($('#cf-date').value); cfUpdateSubmit();
    if(choices.length&&(choices.length===1||src.reconfirm_code)){ $('#cf-reconfirm').value=src.reconfirm_code||choices[0].booking_code; cfLoadReconfirmation($('#cf-reconfirm').value); }
    setTimeout(function(){ $('#cf-date').focus(); }, 50);
  }
  $('#cf-start').addEventListener('change', function(){ var sh=this.value, eh=$('#cf-end').value; if(D) $('#cf-end').innerHTML=nwHourOpts(sh?+sh+1:ADMIN_HOURS.from+1, ADMIN_HOURS.to, eh && +eh>+sh ? eh : '', '미정'); CF.force=false; $('#cf-submit').textContent='예약 확정'; cfHint(); cfSameDay($('#cf-date').value); });
  $('#cf-end').addEventListener('change', function(){ CF.force=false; $('#cf-submit').textContent='예약 확정'; cfHint(); cfSameDay($('#cf-date').value); });
  $('#cf-people').addEventListener('input', cfHint);
  $('#cf-date').addEventListener('change', function(){ CF.force=false; $('#cf-submit').textContent='예약 확정'; cfLoadDay(this.value); cfHint(); });
  $('#cf-warn').addEventListener('click',function(e){ if(e.target.closest('[data-cf-day-retry]')) cfLoadDay($('#cf-date').value); });
  $('#cf-pkgs').addEventListener('click', function(e){ var b=e.target.closest('[data-cfpkg]'); if(!b||!E) return; useSpace(CF.space); var p=E.findPkg(b.dataset.cfpkg); $('#cf-start').value=p.start; $('#cf-end').innerHTML=nwHourOpts(p.start+1, ADMIN_HOURS.to, p.end, '미정'); CF.force=false; $('#cf-submit').textContent='예약 확정'; cfHint(); cfSameDay($('#cf-date').value); });
  $('#cf-form').addEventListener('submit', function(e){
    e.preventDefault(); var msg=$('#cf-msg'); msg.hidden=true;
    if(CF.saving||CF.day?.loading) return;
    if(CF.loading||(!$('#cf-reconfirm-wrap').hidden&&!CF.reconfirmation)){note(msg,'복원할 기존 예약과 최신 수납 내역을 확인해 주세요.');return;}
    var date=$('#cf-date').value; if(!date){ note(msg,'이용일을 골라 주세요.'); $('#cf-date').focus(); return; }
    var body={ date:date, start_h:$('#cf-start').value, end_h:$('#cf-end').value, headcount:$('#cf-people').value, amount:$('#cf-amount').value, memo:$('#cf-memo').value.trim(), block_calendar:$('#cf-block').checked, force:CF.force };
    if(CF.reconfirm_code){body.request_id=CF.request_id;body.expected_revision=CF.reconfirmation.settlement.revision;body.reconfirm_booking_code=CF.reconfirm_code;}
    var btn=$('#cf-submit'), ref=CF.ref; CF.saving=true; cfUpdateSubmit();
    A(CF.reconfirm_code?'/bookings/'+encodeURIComponent(CF.reconfirm_code)+'/reconfirm':'/inquiries/'+encodeURIComponent(ref)+'/confirm',{method:'POST', body:body}).then(function(r){
      closeDrawer($('#adm-confirm'),true);
      M.toast('예약을 확정했습니다 · 예약번호 '+r.booking_code+(r.same_day?' · 같은 날 다른 예약 '+r.same_day+'건과 함께 진행':'')+(r.others?' · 같은 날 다른 문의 '+r.others+'건이 남아 있습니다':''));
      if(!$('#adm-drawer').hidden && cur && cur.item && cur.item.ref===ref) openInquiry(ref);
      refreshLists(); if(!$('#view-bookings').hidden) loadBookings();
      if($('#cf-cdoc') && $('#cf-cdoc').checked && r.booking_code) openConfirmDoc(r.booking_code);
    }).catch(function(x){
      if(guard(x)) return;
      if(x.code==='PAYMENT_CHANGED'&&CF.reconfirm_code){note(msg,'수납·환불 또는 취소 정산이 변경됐습니다. 최신 금액을 확인한 뒤 다시 확정해 주세요.');cfLoadReconfirmation(CF.reconfirm_code);return;}
      if(x.code==='DATE_HAS_BOOKING'){ var w=$('#cf-warn'); var list=(x.detail&&x.detail.bookings)||[]; w.classList.remove('info'); w.innerHTML='<b>이용 시간이 겹치는 확정 예약이 있습니다.</b> '+list.map(function(b){ return esc(b.customer_name)+(b.date?' '+esc(kd(b.date)):'')+(b.start_h!=null?' '+esc(hl(b.start_h)+'–'+hl(b.end_h)):''); }).join(', ')+'<br>시간을 바꾸거나, 두 팀을 함께 받기로 했다면 <b>그래도 확정</b>을 눌러 주세요.'; w.hidden=false; CF.force=true; btn.textContent='그래도 확정'; return; }
      note(msg, x.message); msg.classList.add('cf-warn'); msg.setAttribute('role','alert'); msg.scrollIntoView({block:'nearest',behavior:'smooth'});
    }).finally(function(){ CF.saving=false; cfUpdateSubmit(); });
  });

  /* =================== 예약확정서 (발급 · PDF·이미지 저장 · 공유) =================== */
  // 그림은 assets/js/confirm-doc.js 가 그립니다. 발급 내용은 bookings.confirm_doc 에 저장되고, 고객은 링크(/confirm/)로 같은 확정서를 봅니다.
  var CDX=window.MEGASPOT_CONFIRM||null, CDS=null, cdDirty=false, cdTimer=null;
  function cdDefaults(r){
    var bk=r.booking, iq=r.inquiry||{}, L=[];
    if(bk.food_event)return {customer:iq.name||bk.name||'',event:'식음료 서비스',show_amount:r.doc?.show_amount!==false,amount:bk.amount,
      amount_note:'부가세 포함',paid:r.settlement.net,pay_status:r.settlement.status,deposit:null,items:[],note:''};
    var h=(bk.start_h!=null&&bk.end_h!=null)?(bk.end_h-bk.start_h):null;
    useSpace(bk.space_id);
    L.push(spaceName(spaceOk(bk.space_id))+' 공간 전체 대관'+(h?' '+h+'시간':''));
    var o=iq.options||{}; Object.keys(o).forEach(function(k){ var v=o[k]; if(!v) return; L.push(optionText(k,v)); });
    if(D && D.included) L.push(D.included.slice(0,4).map(function(x){ return x.label; }).join('·')+' 기본 제공');
    var nm=iq.name||bk.name||'';
    return { customer: nm+(iq.org&&nm.indexOf(iq.org)<0?' ('+iq.org+')':''), event: PUR[iq.purpose]||'', time_note:'', show_amount:r.document_preferences?r.document_preferences.show_amount!==false:r.doc?.show_amount!==false, amount: bk.amount==null?null:bk.amount, amount_note:iq.included_reception_amount&&!(iq.reception&&iq.reception.vat_excluded)?'이전 저장 금액 · 케이터링 부가세 조건 확인 필요':iq.included_cocktail_amount&&!(iq.cocktail&&iq.cocktail.vat_excluded)?'이전 저장 금액 · 칵테일 부가세 조건 확인 필요':'부가세 포함',
      pay_status:r.settlement?(r.settlement.status==='unpriced'?'pending':r.settlement.status):'pending',paid:bk.paid_amount||0, deposit: D?D.deposit.amount:150000, items:L, note:'' };
  }
  function cdFill(v){
    $('#cd-customer').value=v.customer||''; $('#cd-event').value=v.event||''; $('#cd-time-note').value=v.time_note||'';
    $('#cd-show-amount').checked=v.show_amount!==false; $('#cd-amount').value=v.amount==null?'':v.amount; $('#cd-amount-note').value=v.amount_note||'부가세 포함';
    $('#cd-pay').value=v.pay_status||'paid'; $('#cd-paid').value=v.paid==null?'':v.paid; $('#cd-deposit').value=v.deposit==null?'':v.deposit;
    $('#cd-items').value=(v.items||[]).join('\n'); $('#cd-note').value=v.note||'';
    cdAmountToggle();
  }
  function cdReceiptFields(){
    var show=!!CDS&&!CDS.booking.food_event&&CDS.booking.status!=='cancelled'&&$('#cd-show-amount').checked&&cdPaidNum()>CDS.settlement.net;
    $('#cd-receipt-fields').hidden=!show;
    ['#cd-processing-date','#cd-processing-method'].forEach(function(selector){$(selector).disabled=!show;});
    var bank=show&&$('#cd-processing-method').value==='계좌이체';
    $('#cd-account-field').hidden=!bank;$('#cd-processing-account').disabled=!bank;
  }
  function cdAmountToggle(){if($('#cd-pay'))$('#cd-pay').disabled=true; var on=$('#cd-show-amount').checked; ['#cd-amount','#cd-amount-note','#cd-paid','#cd-deposit'].forEach(function(s){ $(s).disabled=!on; });cdReceiptFields(); }
  function cdReceiptSummary(paid){return '확정서 수납액 입력 · 현재 수납액 '+paid+'원 (반환 보증금 제외)';}
  function cdNum(sel){ var v=$(sel).value.trim(); if(v==='') return null; var n=Math.round(Number(v)); return isFinite(n)&&n>=0?n:null; }
  function cdPaidNum(){var v=$('#cd-paid').value.trim(),n=Number(v);return v!==''&&Number.isSafeInteger(n)&&n>=0&&n<=1e9?n:null;}
  function cdRefund(){ var bk=CDS&&CDS.booking; if(!bk||bk.food_event||!D||!bk.date||bk.date<todayIso()) return []; return refundSchedule(bk.date).map(function(x){ return { k:x.k, rate:x.rate }; }); }
  function cdSettings(){
    return { customer:$('#cd-customer').value.trim(), event:$('#cd-event').value.trim(), time_note:$('#cd-time-note').value.trim(), show_amount:$('#cd-show-amount').checked,
      amount:cdNum('#cd-amount'), amount_note:$('#cd-amount-note').value.trim()||'부가세 포함', pay_status:$('#cd-pay').value, paid:cdPaidNum(), deposit:cdNum('#cd-deposit'),
      items:$('#cd-items').value.split('\n').map(function(x){ return x.trim(); }).filter(Boolean).slice(0,12), refund:cdRefund(), note:$('#cd-note').value.trim() };
  }
  function cdProjectedSettlement(s){
    var current=CDS.settlement;
    if(!current||!s.show_amount||s.paid==null||s.paid<current.net||s.paid===current.net)return current;
    return window.MEGASPOT_SETTLEMENT.calculate(Object.assign({},current,{received:current.received+s.paid-current.net}));
  }
  function cdDoc(){ var p=CDS.preview||{}, s=cdSettings(), d={}; Object.keys(p).forEach(function(k){ d[k]=p[k]; }); Object.keys(s).forEach(function(k){ d[k]=s[k]; }); d.settlement=cdProjectedSettlement(s);if(d.food_event&&d.show_amount)d.food_event={...d.food_event,reservation_paid:!!d.settlement?.food_reservation_paid};if(d.settlement){if(d.show_amount&&CDS.settlement.venue_reservation_fee>0){d.reservation_fee=CDS.settlement.venue_reservation_fee;d.reservation_paid=d.settlement.net>=d.reservation_fee;}d.paid=d.settlement.net;d.pay_status=d.settlement.status==='unpriced'?'pending':d.settlement.status;}var saved=CDS.doc?.food_needs_reissue?null:CDS.doc;d.food_services=saved&&Object.hasOwn(saved,'food_services')?saved.food_services:CDS.food_services;d.reception=saved&&Object.hasOwn(saved,'reception')?saved.reception:CDS.reception;d.issued_at=saved?.issued_at||''; return d; }
  function cdState(){
    var d=CDS&&CDS.doc, st=$('#cd-state');
    st.className='cd-state'+(d?.issued_at&&!d.food_needs_reissue?' on':'');
    if(d?.food_needs_reissue){st.innerHTML='<b>변경된 조건으로 다시 발급해 주세요.</b> <span class="muted">재발급하면 고객이 기존 링크에서 최신 확정서를 볼 수 있습니다.</span>';return;}
    st.innerHTML=d&&d.issued_at
      ? '<b>발급됨</b> '+esc(String(d.issued_at).slice(0,16))+(d.updated_at&&d.updated_at!==d.issued_at?' · 마지막 저장 '+esc(String(d.updated_at).slice(0,16)):'')+(cdDirty?' · <span class="warn">고친 내용이 아직 저장되지 않았습니다</span>':'')+'<br><span class="muted">고객은 링크나 megaspot.kr/confirm (예약번호 + 휴대폰 뒷 4자리)에서 같은 확정서를 볼 수 있습니다.</span>'
      : '<b>아직 발급하지 않았습니다.</b> <span class="muted">다운로드·공유·링크 복사를 누르면 지금 내용으로 발급(저장)한 뒤 진행합니다.</span>';
  }
  function cdPreview(){ if(!CDS||!CDX) return Promise.resolve(); var doc=cdDoc();$('#cd-pay').value=doc.pay_status;$('#cd-pay option[value=deposit]').textContent=(doc.food_event||doc.reservation_fee>0)?(CDX.paymentText({...doc,pay_status:'deposit'})||'일부 입금'):'예약금 입금 완료 (잔금 안내 예정)';return CDX.render(doc, $('#cd-canvas')); }
  function cdQueue(){ cdReceiptFields(); cdDirty=true; cdState(); clearTimeout(cdTimer); cdTimer=setTimeout(cdPreview, 250); }
  function openConfirmDoc(code){
    if(!code) return;
    if(!CDX){ M.toast('확정서 도구(confirm-doc.js)를 불러오지 못했습니다. 새로고침해 주세요.'); return; }
    openDrawer('#adm-cdoc'); $('#cd-title').textContent='예약확정서 · '+code; $('#cd-msg').hidden=true; $('#cd-sum').innerHTML='<div class="empty small">불러오는 중…</div>';
    CDS=null; cdDirty=false;
    A('/bookings/'+encodeURIComponent(code)+'/confirm-doc').then(function(r){
      CDS=r;$('#cd-settlement-open').dataset.settlementCode=r.booking.code; var bk=r.booking;
      $('#cd-deposit-field').hidden=!!bk.food_event;
      $('#cd-paid').readOnly=!!bk.food_event;
      $('#cd-processing-date').value=todayIso();$('#cd-processing-method').value='';$('#cd-processing-account').value='';
      $('#cd-form label[for=cd-paid]').textContent=bk.food_event?'현재 수납액 (원)':'현재 수납액 (원 · 반환 보증금 제외)';
      $('#cd-payment-hint').textContent=bk.food_event?'수납·환불 기록으로 잔금과 초과 수납액을 계산합니다.':'실제 받은 이용료와 완료한 환불을 기록하면 잔금·초과 수납액을 계산합니다. 반환 보증금은 별도입니다.';
      $('#cd-paid-help').textContent=bk.food_event?'수납액은 위 수납·환불 내역에서 기록하거나 정정할 수 있습니다.':'실제 받은 이용료 총액을 입력하세요. 저장·다운로드 시 기존 수납액보다 늘어난 차액을 입금 기록으로 반영합니다. 금액을 줄이려면 위 수납·환불 내역에서 잘못된 기록을 정정하거나 완료한 환불을 기록해 주세요.';
      $('#cd-policy-hint').textContent=bk.food_event?'행사 장소·시간·인원은 예약 상세에서 수정할 수 있습니다.':'이용일·시간·인원은 예약 내용을 그대로 씁니다(바꾸려면 예약을 먼저 고치세요). 취소·환불 기준은 이용일과 발급일로 자동 계산하고, 연락처는 가운데 4자리를 가려 표시합니다.';
      var stl={confirmed:'예약 확정',completed:'이용 완료',payment_review:'결제 완료 · 일정 확인 필요',cancelled:'취소'}[bk.status]||bk.status;
      $('#cd-sum').innerHTML='<div><b>'+esc(bk.name||'')+'</b> <span class="st '+(bk.status==='cancelled'?'st-cancel':bk.status==='completed'?'st-done':'st-ok')+'">'+esc(stl)+'</span></div>'
        +'<div class="small">'+esc(bk.period&&bk.period.to>bk.date?CDX.dateText(bk.date)+' ~ '+CDX.dateText(bk.period.to)+' ('+(Array.isArray(bk.period.days)?bk.period.days.length:bk.period.days)+'일 연속) ·':CDX.dateText(bk.date)+' ·')+' '+esc(CDX.timeText(bk))+(bk.headcount?' · '+bk.headcount+'명':'')+'</div>'
        +'<div class="tiny muted">예약번호 '+esc(bk.code)+(r.inquiry&&r.inquiry.ref?' · 문의 '+esc(r.inquiry.ref):'')+' · '+esc(bk.phone||'')+'</div>';
      cdFill(r.doc&&r.doc.issued_at?Object.assign({},r.doc,r.doc.food_needs_reissue&&bk.food_event?{customer:bk.name}:{},{items:r.needs_reissue?r.preview.items:r.doc.items,amount:bk.amount,paid:r.settlement.net,pay_status:r.settlement.status==='unpriced'?'pending':r.settlement.status}):cdDefaults(r)); cdDirty=!!r.needs_reissue; cdState();
      if(r.needs_reissue&&!r.doc?.food_needs_reissue)note($('#cd-msg'),'이전 확정서에 최신 식음료·수납 상세 기록이 없습니다. 저장·다운로드하면 선택한 구성과 금액을 넣어 다시 발급합니다.');
      var off=bk.status==='cancelled'; ['#cd-save','#cd-pdf','#cd-png','#cd-share','#cd-link','#cd-text'].forEach(function(s){ $(s).disabled=off; });
      if(off) note($('#cd-msg'), '취소된 예약은 확정서를 발급할 수 없습니다.');
      cdPreview();
    }).catch(function(e){ if(guard(e)) return; $('#cd-sum').innerHTML='<div class="empty">'+esc(e.message||'불러오지 못했습니다.')+'</div>'; });
  }
  // 저장(발급) — 고친 내용이 없고 이미 발급된 확정서면 다시 저장하지 않습니다
  function cdSave(force){
    if(cdSave.running)return cdSave.running;
    if(!CDS)return Promise.reject(new Error('예약 정보를 불러오는 중입니다.'));
    var expected=window.MEGASPOT_RECEPTION_CALC.revision(CDS.inquiry),expectedPayment=CDS.settlement&&CDS.settlement.revision,code=CDS.booking.code;
    var journal=window.MEGASPOT_ADMIN_SAVE,pending=journal&&journal.current(),settings=cdSettings(),recover=pending&&pending.kind==='payment'&&pending.code===code&&pending.path==='/bookings/'+encodeURIComponent(code)+'/settlement'&&pending.body.kind==='receipt'&&window.MEGASPOT_SETTLEMENT.manualPaymentParts(pending.body.note).memo===cdReceiptSummary(settings.paid);
    var operation=(recover?cdSubmitReceipt(journal,code,pending.path,pending.body).then(function(result){if(!CDS||CDS.booking.code!==code)throw new Error('수납 기록은 확인되었습니다. 해당 예약을 다시 열어 주세요.');CDS.settlement=result.settlement;expectedPayment=result.settlement.revision;}):Promise.resolve()).then(function(){return A('/bookings/'+encodeURIComponent(code)+'/confirm-doc');}).then(function(fresh){
      if(!CDS||CDS.booking.code!==code)throw new Error('다른 예약을 열었습니다. 현재 예약을 확인하고 다시 발급해 주세요.');
      if(fresh.booking.status==='cancelled'){
        var cancelled=cdSettings();cancelled.amount=fresh.settlement.amount;cancelled.paid=fresh.settlement.net;cancelled.pay_status=fresh.settlement.status==='cancelled_review'?'pending':fresh.settlement.status;
        CDS=fresh;cdFill(cancelled);cdState();cdPreview();['#cd-save','#cd-pdf','#cd-png','#cd-share','#cd-link','#cd-text'].forEach(function(s){$(s).disabled=true;});
        throw new Error('예약이 취소되어 확정서 발급·다운로드를 중단했습니다. 수납·환불 기록에서 최신 정산을 확인해 주세요.');
      }
      if(fresh.booking.status==='payment_review')throw new Error('일정 검토 후 예약을 확정한 뒤 확정서를 발급해 주세요. 수납액은 아직 저장하지 않았습니다.');
      var conditionsChanged=fresh.conditions_revision!==CDS.conditions_revision;
      if(conditionsChanged||window.MEGASPOT_RECEPTION_CALC.revision(fresh.inquiry)!==expected||(fresh.settlement&&fresh.settlement.revision)!==expectedPayment){
        var values=cdSettings();values.paid=fresh.settlement.net;values.pay_status=fresh.settlement.status==='unpriced'?'pending':fresh.settlement.status;
        var defaults=cdDefaults(fresh);values.amount=fresh.booking.amount;values.amount_note=defaults.amount_note;
        if(conditionsChanged){values.customer=defaults.customer;values.event=defaults.event;values.items=defaults.items;}
        if(values.pay_status==='paid'&&values.paid!=null&&values.amount!=null&&values.paid<values.amount)values.pay_status='deposit';
        CDS=fresh;cdFill(values);cdDirty=true;cdState();cdPreview();throw new Error('문의 조건·옵션·예약 금액 또는 수납 내역이 변경되어 최신 내용을 반영했습니다. 미리보기를 확인한 뒤 다시 발급·다운로드해 주세요.');
      }
      if(!force&&!cdDirty&&CDS.doc&&CDS.doc.issued_at&&CDS.link)return CDS;
      var sent=cdSettings();
      if(sent.show_amount&&sent.paid==null)throw new Error('현재 수납액을 0원부터 10억원까지 원 단위로 입력해 주세요.');
      if(sent.show_amount&&sent.paid<fresh.settlement.net)throw new Error('현재 수납액을 줄이려면 수납·환불 내역에서 잘못된 입금 기록을 정정하거나 완료한 환불을 기록해 주세요.');
      return cdRecordReceipt(fresh,sent).then(function(current){
        if(!CDS||CDS.booking.code!==code)throw new Error('다른 예약을 열었습니다. 수납 내역을 확인한 뒤 해당 예약의 확정서를 다시 발급해 주세요.');
        CDS=current;sent.paid=current.settlement.net;sent.pay_status=current.settlement.status==='unpriced'?'pending':current.settlement.status;
        return A('/bookings/'+encodeURIComponent(code)+'/confirm-doc',{method:'PUT',body:{doc:sent,conditions_revision:current.conditions_revision,reception_revision:expected,settlement_revision:current.settlement.revision}});
      }).then(function(r){
        if(!CDS||CDS.booking.code!==code)throw new Error('확정서는 저장되었습니다. 해당 예약을 다시 열어 확인해 주세요.');
        CDS.doc=r.doc;CDS.preview=r.preview;CDS.link=r.link;CDS.settlement=r.doc.settlement;$('#cd-paid').value=r.doc.paid;$('#cd-amount').value=r.doc.amount==null?'':r.doc.amount;$('#cd-pay').value=r.doc.pay_status;if(cdSettings().items.join('\n')===sent.items.join('\n'))$('#cd-items').value=(r.doc.items||[]).join('\n');cdDirty=false;drawerDirty['adm-cdoc']=false;cdState();refreshLists();return CDS;
      });
    });
    cdSave.running=operation.finally(function(){cdSave.running=null;});return cdSave.running;
  }
  function cdSubmitReceipt(journal,code,path,body){
    return window.MEGASPOT_RECEIPT_REVIEW.submit(body,function(payload){
      if(!CDS||CDS.booking.code!==code||$('#adm-cdoc').hidden)throw new Error('해당 예약의 확정서를 열어 입금 기록을 다시 확인해 주세요.');
      return journal.submit('payment',code,path,payload);
    });
  }
  function cdRecordReceipt(fresh,sent){
    if(!sent.show_amount||sent.paid===fresh.settlement.net)return Promise.resolve(fresh);
    var journal=window.MEGASPOT_ADMIN_SAVE;if(!journal)return Promise.reject(new Error('수납 저장 도구를 불러오지 못했습니다. 새로고침한 뒤 다시 저장해 주세요.'));
    var code=fresh.booking.code,path='/bookings/'+encodeURIComponent(code)+'/settlement',summary=cdReceiptSummary(sent.paid),pending=journal.current();
    var noteText=window.MEGASPOT_SETTLEMENT.manualPaymentNote($('#cd-processing-date').value,$('#cd-processing-method').value,summary,$('#cd-processing-account').value);
    var body=pending&&pending.kind==='payment'&&pending.code===code&&pending.path===path&&pending.body.kind==='receipt'&&window.MEGASPOT_SETTLEMENT.manualPaymentParts(pending.body.note).memo===summary?pending.body:{kind:'receipt',amount:sent.paid-fresh.settlement.net,note:noteText,expected_revision:fresh.settlement.revision,request_id:crypto.randomUUID()};
    return cdSubmitReceipt(journal,code,path,body).then(function(result){
      refreshLists();return A('/bookings/'+encodeURIComponent(code)+'/confirm-doc').then(function(current){
        if(current.booking.status==='cancelled'||current.conditions_revision!==fresh.conditions_revision||window.MEGASPOT_RECEPTION_CALC.revision(current.inquiry)!==window.MEGASPOT_RECEPTION_CALC.revision(fresh.inquiry)||current.settlement.revision!==result.settlement.revision)throw new Error('수납 기록은 저장되었습니다. 예약 조건 또는 수납 내역이 추가로 변경되어 확정서 발급을 중단했습니다. 최신 예약을 다시 열어 확인해 주세요.');
        return current;
      });
    });
  }
  function cdBusy(btn, on, label){var cancelled=!!(CDS&&CDS.booking.status==='cancelled');$('#cd-form').querySelectorAll('input,select,textarea').forEach(function(el){el.disabled=on||cancelled;});['#cd-save','#cd-pdf','#cd-png','#cd-share','#cd-link','#cd-text'].forEach(function(s){$(s).disabled=on||cancelled;});if(!on&&!cancelled)cdAmountToggle();btn.disabled=on||cancelled;if(on){ btn.dataset.label=btn.textContent; btn.textContent=label||'만드는 중…'; } else if(btn.dataset.label){ btn.textContent=btn.dataset.label; } }
  function cdRun(btn, job){
    var m=$('#cd-msg'); m.hidden=true; cdBusy(btn, true);
    return cdSave().then(function(){ return cdPreview(); }).then(function(){ return job($('#cd-canvas'), cdDoc()); })
      .catch(function(e){ if(!guard(e)) note(m, e.message||'처리하지 못했습니다.'); }).finally(function(){ cdBusy(btn, false); btn.focus({preventScroll:true}); });
  }
  function cdCopy(t, msg){ return (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){ M.toast(msg); }).catch(function(){ window.prompt('아래 내용을 복사해 주세요.', t); }); }
  function cdRefreshPayment(code){
    if(!CDS||CDS.booking.code!==code||cdSave.running)return;
    var previous=CDS;
    A('/bookings/'+encodeURIComponent(code)+'/confirm-doc').then(function(fresh){
      if(CDS!==previous||cdSave.running)return;
      var values=cdSettings();values.amount=fresh.booking.amount;values.paid=fresh.settlement.net;values.pay_status=fresh.settlement.status==='unpriced'?'pending':fresh.settlement.status;
      if(fresh.conditions_revision!==previous.conditions_revision){var defaults=cdDefaults(fresh);values.customer=defaults.customer;values.event=defaults.event;values.items=defaults.items;}
      CDS=fresh;cdFill(values);cdDirty=true;cdState();cdPreview();
    }).catch(function(e){if(!guard(e))note($('#cd-msg'),e.message);});
  }
  window.addEventListener('admin-settlement-saved',function(e){cdRefreshPayment(e.detail.code);});
  window.addEventListener('admin-payment-status-saved',function(e){if((e.detail.food_only||e.detail.terms_saved)&&!e.detail.receipt_added)cdRefreshPayment(e.detail.code);});
  window.addEventListener('admin-save-recovered',function(e){if(e.detail.kind==='payment')cdRefreshPayment(e.detail.code);});
  if($('#cd-form')){
    $('#cd-processing-account').innerHTML=window.MEGASPOT_SETTLEMENT.manualPaymentAccountOptions();
    $('#cd-processing-method').onchange=cdReceiptFields;
    $('#cd-processing-method').innerHTML='<option value="">미확인</option>'+window.MEGASPOT_SETTLEMENT.manualPaymentMethods.map(function(method){return '<option>'+esc(method)+'</option>';}).join('');
    $('#cd-form').addEventListener('input', cdQueue); $('#cd-form').addEventListener('change', function(e){ if(e.target.id==='cd-show-amount') cdAmountToggle(); cdQueue(); });
    $('#cd-save').addEventListener('click', function(){ var b=this, m=$('#cd-msg'); m.hidden=true; cdBusy(b, true, '저장하는 중…');
      cdSave(true).then(function(){ cdPreview(); note(m, '확정서를 발급했습니다. PDF·이미지로 내려받거나 고객용 링크를 보내 주세요.', true); }).catch(function(e){ if(!guard(e)) note(m, e.message); }).finally(function(){ cdBusy(b, false); b.focus({preventScroll:true}); }); });
    $('#cd-pdf').addEventListener('click', function(){ cdRun(this, function(cv, d){ return CDX.pdfBlob(cv, '메가스팟 예약확정서 '+d.code).then(function(b){ CDX.download(b, CDX.fileName(d,'pdf')); M.toast('PDF를 내려받았습니다.'); }); }); });
    $('#cd-png').addEventListener('click', function(){ cdRun(this, function(cv, d){ return CDX.pngBlob(cv).then(function(b){ CDX.download(b, CDX.fileName(d,'png')); M.toast('이미지를 내려받았습니다.'); }); }); });
    $('#cd-share').addEventListener('click', function(){ cdRun(this, function(cv, d){ return CDX.share(cv, d, CDS.link).then(function(res){
      if(res==='shared'||res==='shared-link') M.toast('공유했습니다.');
      else if(res==='unsupported'||res==='error'){ return cdCopy(CDX.kakaoText(d, CDS.link), '이 브라우저는 바로 공유가 되지 않아 안내문과 링크를 복사했습니다. 카카오톡에 붙여 넣어 주세요.'); }
    }); }); });
    $('#cd-link').addEventListener('click', function(){ cdRun(this, function(){ return cdCopy(CDS.link, '고객용 확정서 링크를 복사했습니다.'); }); });
    $('#cd-text').addEventListener('click', function(){ cdRun(this, function(cv, d){ return cdCopy(CDX.kakaoText(d, CDS.link), '카카오톡 안내문(확정서 링크 포함)을 복사했습니다.'); }); });
  }
  // 어디서든 data-cdoc="예약번호" 버튼을 누르면 확정서 창을 엽니다 (목록 행 클릭보다 먼저 처리)
  document.addEventListener('click', function(e){ var b=e.target.closest && e.target.closest('[data-cdoc]'); if(!b) return; e.preventDefault(); e.stopPropagation(); openConfirmDoc(b.dataset.cdoc); }, true);
  window.addEventListener('admin-confirmation-open',function(e){var code=e.detail&&e.detail.code;if(typeof code==='string'&&/^[A-Z0-9-]{1,40}$/.test(code))openConfirmDoc(code);});
  function cdBtn(code, issued, cls, foodOnly){ return '<button class="btn btn-light '+(cls||'btn-xs')+' cdoc-btn'+(issued?' on':'')+'" type="button" data-cdoc="'+esc(code)+'" title="'+(issued?'예약확정서 발급됨 · 다시 열기':'예약확정서 만들기')+'">'+(issued?'확정서 ✓':'확정서')+'</button> '+(foodOnly?'':'<button class="btn btn-light '+(cls||'btn-xs')+'" type="button" data-portal-code="'+esc(code)+'">통합 안내</button> <button class="btn btn-light '+(cls||'btn-xs')+'" type="button" data-notification-code="'+esc(code)+'">알림 현황</button> <button class="btn btn-light '+(cls||'btn-xs')+'" type="button" data-booking-contacts="'+esc(code)+'">연락처 관리</button>'); }

  /* =================== 일정 달력 =================== */
  function calendarFoodMatches(item,filter){
    if(!filter)return true;
    var services=item.services||['catering','reception','cocktail'].filter(function(k){var v=(item.data||{})[k];return v&&typeof v==='object'&&!v.removed;}).map(function(k){return {kind:k,status:item.data[k].status};});
    return services.some(function(s){return s.status==='confirmed'&&['catering','reception','cocktail'].includes(s.kind)&&(filter==='confirmed'||s.kind===filter);});
  }
  var calMonth=reservationMonth()||todayIso().slice(0,7), calRequest=0, calRenderedMonth='';
  function loadCalendar(){
    calMonth=reservationMonth()||calMonth;if(typeof window!=='undefined'&&window.MEGASPOT_RESERVATION_PERIOD)window.MEGASPOT_RESERVATION_PERIOD.set(calMonth);
    var grid=$('#cal-grid'), request=++calRequest;
    if(calRenderedMonth!==calMonth){drawCalendar([], [], [], true);calRenderedMonth=calMonth;}
    grid.setAttribute('aria-busy', 'true');
    $('#cal-status').textContent=$('#cal-title').textContent+' 일정을 불러오는 중입니다.';
    var end=calMonth+'-'+M.pad2(new Date(+calMonth.slice(0,4),+calMonth.slice(5,7),0).getDate());
    var filter=$('#cal-filter'), space=filter&&filter.value?'&space='+encodeURIComponent(filter.value):'', range='from='+calMonth+'-01&to='+end+space;
    return Promise.all([A('/calendar?'+range), AList('/bookings?'+range), AList('/inquiries?'+range)]).then(function(res){
      if(request!==calRequest) return;
      var bookings=res[1].items||[],linked=bookings.filter(function(b){return b.status!=='cancelled';}).map(function(b){return b.inquiry_ref;});
      var inquiries=(res[2].items||[]).filter(function(i){return ['문의 접수','조건 확인','견적 발송','결제 대기','대기 취소'].includes(i.status)&&!linked.includes(i.ref);});
      drawCalendar(res[0].items||[],bookings,inquiries);
      $('#cal-status').textContent=$('#cal-title').textContent+' 일정을 불러왔습니다.';
    }).catch(function(e){
      if(request!==calRequest || guard(e)) return;
      grid.innerHTML='<div class="cal-error" role="alert"><span>'+esc(e.message||'일정을 불러오지 못했습니다.')+'</span><button class="btn btn-light btn-sm" type="button" data-cal-retry>다시 불러오기</button></div>';
      $('#cal-status').textContent='일정을 불러오지 못했습니다.';
    }).finally(function(){ if(request===calRequest) grid.setAttribute('aria-busy', 'false'); });
  }
  function drawCalendar(blocks, bookings, inqs, loading){keepReservationScroll(function(){drawCalendarContent(blocks,bookings,inqs,loading);});}
  function drawCalendarContent(blocks, bookings, inqs, loading){
    var onlyFood=$('#cal-food-filter')?.getAttribute?.('aria-pressed')==='true';
    if(onlyFood){blocks=[];bookings=bookings.filter(function(b){return b.space_id==='food-only';});inqs=inqs.filter(function(i){return i.space_id==='food-only';});}
    var foodFilter=$('#cal-service-filter').value,summary=$('#cal-service-summary'),agenda=$('#cal-food-agenda');
    var status=$('#cal-status-filter').value||'',query=$('#cal-q').value||'',payment=$('#cal-payment-filter').value||'',channel=$('#cal-channel-filter').value||'';
    if(status||query||payment||channel){blocks=[];bookings=bookings.filter(function(b){return reservationFilterMatch(b,status,query)&&reservationPaymentMatch(b,payment)&&reservationChannelMatch(b,channel);});inqs=inqs.filter(function(i){return reservationFilterMatch(i,status,query)&&reservationPaymentMatch(i,payment)&&reservationChannelMatch(i,channel);});}
    if(foodFilter){blocks=[];bookings=bookings.filter(function(b){return b.status!=='cancelled'&&calendarFoodMatches(b,foodFilter);});inqs=inqs.filter(function(i){return calendarFoodMatches(i,foodFilter);});}
    summary.hidden=!(onlyFood||foodFilter||status||query||payment||channel);summary.textContent=(onlyFood||foodFilter||status||query||payment||channel)?(loading?'조건에 맞는 일정을 불러오는 중…':(foodFilter?'선택한 식음료 이용 확정 ':'선택 조건에 맞는 예약·문의 ')+(bookings.length+inqs.length)+'건'+(bookings.length+inqs.length?'':' · 이 달에는 해당하는 건이 없습니다.')):'';

    function foodCalendarSummary(item){
      var services=(item.services||[]).filter(function(x){return x.status!=='cancelled';}).map(function(x){
        return [foodLabels[x.kind],x.course,x.people?x.people+'명':'',x.meal_time?x.meal_time+' 시작':''].filter(Boolean).join(' ');
      });
      return [item.headcount?'행사 '+item.headcount+'명':''].concat(services).filter(Boolean).join(' · ');
    }
    function calendarFoodStarts(item){
      var services=item.services||Object.keys(foodLabels).map(function(kind){return {kind:kind,...item.data?.[kind]};});
      var starts=services.filter(function(service){return foodLabels[service.kind]&&service.meal_time&&service.status!=='cancelled'&&!service.removed;}).map(function(service){
        return foodLabels[service.kind]+' '+service.meal_time;
      });
      return starts.length?'<span class="cal-food-summary">'+esc(starts.join(' · '))+'</span>':'';
    }
    function calendarSettlementRows(item,detailed){
      var settlement=item.settlement,cancelled=item.status==='cancelled';
      if(!settlement)return '';
      var rows;
      if(detailed){
        rows=foodSettlementRows(settlement,cancelled);
        if(!(settlement.refunded>0))rows=rows.slice(2);
      }else{
        rows=[['현재 수납액',settlement.net],[cancelled?'다시 받아야 할 금액':'남은 잔금',settlement.balance]];
        if(settlement.refund_due>0)rows.push(['추가 환불 필요액',settlement.refund_due]);
      }
      return rows.map(function(row){
        return '<span class="cal-settlement-row"><span>'+esc(row[0])+'</span> <b>'+esc(foodSettlementValue(row[1]))+'</b></span>';
      }).join('');
    }
    function calendarSettlement(item,detailed){
      var rows=calendarSettlementRows(item,detailed);
      return rows?'<span class="cal-settlement">'+rows+'</span>':'';
    }
    var calendarStatusClasses={completed:' completed',cancelled:' cancelled','대기 취소':' wait-cancelled'};
    if(agenda){
      agenda.hidden=!onlyFood;
      agenda.parentElement?.classList.toggle('calendar-food-only',onlyFood);
      agenda.innerHTML=!onlyFood?'':loading?'<p class="small muted">일정을 불러오는 중…</p>':bookings.concat(inqs)
        .sort(function(a,b){return String(a.date||a.event_date).localeCompare(String(b.date||b.event_date))||String((a.food_event||a.data?.food_event)?.start||'').localeCompare(String((b.food_event||b.data?.food_event)?.start||''));})
        .map(function(item){
          var when=item.food_event||item.data?.food_event||{},ref=item.inquiry_ref||item.ref;
          var status=BST[item.status]?.[0]||item.status, details=foodCalendarSummary(item), settlement=calendarSettlementRows(item,true);
          return '<article class="food-agenda-row"><div><b>'+esc(kd(item.date||item.event_date))+'</b> · '+esc(foodEventTime(when)||'시간 미정')+'</div>'+
            '<div><strong>'+esc(item.customer_name||item.name||'')+'</strong> <span class="tag-sp tag-sp-food'+(calendarStatusClasses[item.status]||'')+'">'+esc(status)+'</span></div>'+
            '<p>'+esc(when.location||'행사 장소 미정')+'</p>'+
            (details?'<p class="food-agenda-details">'+(item.status==='cancelled'?'취소 전 · ':'')+esc(details)+'</p>':'')+
            (settlement?'<div class="food-agenda-settlement">'+settlement+'</div>':'')+'<div class="q-btns">'+paymentBadge(item,false)+
            (ref?'<button type="button" class="btn btn-light btn-sm" data-food-open="'+esc(ref)+'">상세</button>':'')+foodOperationsButton(item.booking_code,'btn-sm')+'</div></article>';
        }).join('')||'<p class="small muted">이 달의 식음료 일정이 없습니다.</p>';
    }
    var y=+calMonth.slice(0,4), m=+calMonth.slice(5,7), first=new Date(y,m-1,1), days=new Date(y,m,0).getDate(), pad=first.getDay(), t=todayIso();
    $('#cal-title').textContent=y+'년 '+m+'월';
    var by={}; function add(d,html,item){ var group=room(item),day=by[d]=by[d]||{};(day[group]=day[group]||[]).push(html); }
    var room=function(x){ var space=x.space_id||x.data?.space_id;return space==='food-only'?'식음료':space==='megaspot-gundae-2'?'2호':'1호'; };
    function calendarEventHeading(item,status,time){
      return '<span class="cal-event-heading"><span class="cal-event-time"><span class="cal-booked-label">'+esc(status)+'</span>'+
        (time?' '+esc(time):'')+'</span>'+(item.status!=='cancelled'?calendarServiceDot(item):'')+'</span>';
    }
    function foodCalendarItem(item,person,ref){
      var event=item.food_event||item.data?.food_event||{};
      var status=item.booking_code?({confirmed:'확정',completed:'완료',cancelled:'예약 취소'}[item.status]||item.status):item.status;
      var location=event.location||'장소 미정', time=foodEventTime(event)||'시간 미정';
      var details=foodCalendarSummary(item);
      // 입금 전(결제 상태 없음·unpaid)인 식음료 일정은 일반 미확정 문의와 같은 파란색(inq)으로 그립니다. 취소·완료는 원래 색 (2026-12-18)
      var unpaid=(!item.payment_status||item.payment_status==='unpaid')&&!calendarStatusClasses[item.status]&&['cancelled','취소·환불','삭제됨'].indexOf(item.status)<0;
      return '<i class="ev cal-food-event'+(calendarStatusClasses[item.status]||'')+(unpaid?' inq cal-food-unpaid':'')+'"'+ref+' title="'+esc([status,time,location,details].filter(Boolean).join(' · '))+'">'+
        calendarEventHeading(item,status,time)+'<span class="cal-event-details">'+esc(person)+'<br>'+esc(location)+
        (onlyFood&&details?'<span class="cal-food-summary">'+esc(details)+'</span>':calendarFoodStarts(item))+'</span>'+
        calendarSettlement(item,onlyFood)+paymentBadge(item,true)+'</i>';
    }
    var label=function(x){ return room(x)+' · '; };
    // 연속 대관: 확정 예약·견적 문의·가예약을 기간 전체에 이어진 띠로 그립니다. 날짜 칸 맨 위에 두어 줄이 맞습니다 (2026-12-15)
    var bands={}, mdCodes={}, mdRefs={}, HOLD='연속 대관 가예약 · ', monthEnd=calMonth+'-'+M.pad2(days);
    function mdDates(from,to){ var out=[],c=new Date(from+'T12:00:00Z'); while(out.length<62){ var iso=c.toISOString().slice(0,10); if(iso>to)break; out.push(iso); c.setUTCDate(c.getUTCDate()+1); } return out; }
    function nextIso(iso,step){ var c=new Date(iso+'T12:00:00Z'); c.setUTCDate(c.getUTCDate()+step); return c.toISOString().slice(0,10); }
    function addBand(dates,key,cls,ref,title,render){
      var set={}; dates.forEach(function(iso){ set[iso]=1; });
      dates.forEach(function(iso,k){
        if(iso.slice(0,7)!==calMonth)return;
        var dow=new Date(iso+'T12:00:00Z').getUTCDay(), prev=nextIso(iso,-1), next=nextIso(iso,1);
        var jl=set[prev]&&dow!==0&&iso.slice(8)!=='01', jr=set[next]&&dow!==6&&iso!==monthEnd;
        (bands[iso]=bands[iso]||[]).push({key:key,html:'<i class="ev md-band '+cls+(set[prev]?'':' md-first')+(set[next]?'':' md-last')+(jl?' md-jl':'')+(jr?' md-jr':'')+'"'+(ref?' data-ref="'+esc(ref)+'"':'')+' title="'+esc(title)+'">'+render(iso,k,dates.length)+'</i>'});
      });
    }
    function bandDay(k,n){ return (k+1)+'/'+n+'일'; }
    bookings.forEach(function(b){
      if(!(b.multiday_to&&b.multiday_to>b.date&&b.space_id!=='food-only'&&['confirmed','completed'].includes(b.status)))return;
      mdCodes[b.booking_code]=1;
      var dates=mdDates(b.date,b.multiday_to), person=(b.customer_name||'')+(b.headcount?' '+b.headcount+'명':''), done=b.status==='completed';
      var known=Number.isInteger(b.start_h)&&Number.isInteger(b.end_h)&&b.start_h<b.end_h, time=known?M.pad2(b.start_h%24)+':00–'+M.pad2(b.end_h%24)+':00':'';
      addBand(dates,b.date+' '+b.booking_code,done?'completed':'bk cal-booked',b.inquiry_ref,label(b)+(done?'이용 완료':'예약 확정')+' · 연속 대관 '+periodText(b.date,b.multiday_to)+' · '+person,function(iso,k,n){
        return calendarEventHeading(b,room(b)+(done?' 완료':' 확정'),bandDay(k,n))+'<span class="cal-event-details">'+esc(person)+(k===0&&time?'<br>'+esc('첫날 '+time):'')+'</span>'+(k===0?calendarSettlement(b)+paymentBadge(b,true):'');
      });
    });
    inqs.forEach(function(i){
      var m=i.data&&i.data.multiday, from=m&&(m.from||i.data.date||i.event_date);
      if(!(m&&m.to&&from&&m.to>from&&i.space_id!=='food-only'))return;
      mdRefs[i.ref]=1;
      addBand(mdDates(from,m.to),from+' '+i.ref,i.status==='대기 취소'?'wait-cancelled':'inq',i.ref,label(i)+i.status+' · 연속 대관 '+periodText(from,m.to)+' · '+(i.name||''),function(iso,k,n){
        return calendarEventHeading(i,label(i)+i.status,bandDay(k,n))+'<span class="cal-event-details">'+esc(i.name||'')+(k===0?'<br>연속 대관 가예약':'')+'</span>'+(k===0?paymentBadge(i,true):'');
      });
    });
    var holdGroups={};
    blocks=blocks.filter(function(b){
      var memo=String(b.memo||'');
      if(b.state==='full'&&memo.indexOf('예약 ')===0&&mdCodes[memo.slice(3)])return false;
      if(memo.indexOf(HOLD)===0){ var ref=memo.slice(HOLD.length); if(mdRefs[ref])return false; var g=holdGroups[b.space_id+' '+ref]=holdGroups[b.space_id+' '+ref]||{ref:ref,b:b,dates:[]}; g.dates.push(b.date); return false; }
      return true;
    });
    Object.keys(holdGroups).forEach(function(key){
      var g=holdGroups[key], dates=g.dates.sort();
      addBand(dates,dates[0]+' '+g.ref,'hold',g.ref,label(g.b)+'연속 대관 가예약 · '+g.ref,function(iso,k,n){
        return '<span class="cal-booked-label">'+esc(label(g.b)+'가예약')+'</span> '+esc(bandDay(k,n))+'<span class="cal-event-details">'+esc(g.ref)+'</span>';
      });
    });
    blocks.forEach(function(b){
      var full=b.state==='full',memo=b.memo&&b.memo.indexOf('예약 ')!==0?' · '+b.memo:'';
      if(full){
        add(b.date,'<i class="ev full cal-booked" title="'+esc(label(b)+'종일 마감'+memo)+'"><span class="cal-booked-label">'+room(b)+' 마감</span><span>'+esc('종일'+memo)+'</span></i>',b);
      }else add(b.date,'<i class="ev hold">'+label(b)+'확보'+esc(memo)+'</i>',b);
    });
    var hour=function(h){ return (h>=24?'다음 날 ':'')+M.pad2(h%24)+':00'; };
    bookings.forEach(function(b){

      var person=(b.customer_name||'')+(b.headcount?' '+b.headcount+'명':'');
      var ref=b.inquiry_ref?' data-ref="'+esc(b.inquiry_ref)+'"':'';
      if(b.space_id==='food-only'){add(b.date,foodCalendarItem(b,person,ref),b);return;}
      if(mdCodes[b.booking_code])return;
      if(b.status==='confirmed'){
        var known=Number.isInteger(b.start_h)&&Number.isInteger(b.end_h)&&b.start_h>=0&&b.end_h<=48&&b.start_h<b.end_h;
        var time=known?hour(b.start_h)+'–'+hour(b.end_h):'시간 확인 필요';
        add(b.date,'<i class="ev bk cal-booked"'+ref+' title="'+esc(label(b)+'예약 확정 · '+time+' · '+person)+'">'+calendarEventHeading(b,room(b)+' 확정',time)+
          '<span class="cal-event-details">'+esc(person)+calendarFoodStarts(b)+'</span>'+calendarSettlement(b)+paymentBadge(b,true)+'</i>',b);
        return;
      }
      var status=b.status==='cancelled'?'예약 취소':b.status==='payment_review'?'결제 확인':'이용 완료';
      var style=calendarStatusClasses[b.status]||(b.status==='payment_review'?' hold':' inq');
      add(b.date,'<i class="ev'+style+'"'+ref+'>'+calendarEventHeading(b,label(b)+status)+
        '<span class="cal-event-details">'+esc(person)+'</span>'+calendarSettlement(b)+paymentBadge(b,true)+'</i>',b);
    });
    inqs.forEach(function(i){
      var d=i.data?.date||i.event_date, ref=' data-ref="'+esc(i.ref)+'"';
      if(!d||mdRefs[i.ref])return;
      if(i.space_id==='food-only'){add(d,foodCalendarItem(i,i.name||'',ref),i);return;}
      add(d,'<i class="ev '+(i.status==='대기 취소'?'wait-cancelled':'inq')+'"'+ref+'>'+calendarEventHeading(i,label(i)+i.status)+
        '<span class="cal-event-details">'+esc(i.name||'')+calendarFoodStarts(i)+'</span>'+paymentBadge(i,true)+'</i>',i);
    });
    var h='<div class="dw">일</div><div class="dw">월</div><div class="dw">화</div><div class="dw">수</div><div class="dw">목</div><div class="dw">금</div><div class="dw">토</div>';
    for(var cell=0; cell<42; cell++){
      var d=cell-pad+1;
      if(d<1 || d>days){ h+='<div class="dc empty" aria-hidden="true"></div>'; continue; }
      if(loading){ h+='<div class="dc cal-skeleton" aria-hidden="true"><span class="cal-sk-date"></span><span class="cal-sk-event"></span><span class="cal-sk-event short"></span></div>'; continue; }
      var iso=calMonth+'-'+M.pad2(d), off=E&&E.isOff(iso), dow=cell%7;
      h+='<div class="dc'+(iso===t?' today':'')+(iso<t?' past':'')+(off||dow===0?' off':'')+(dow===6?' sat':'')+'" data-day="'+iso+'"><b>'+d+'</b>'+(bands[iso]?'<div class="cal-md">'+bands[iso].sort(function(a,b){return a.key<b.key?-1:1;}).map(function(x){return x.html;}).join('')+'</div>':'')+['1호','2호','식음료'].map(function(group){var entries=by[iso]&&by[iso][group],title=group==='식음료'?'식음료 단독':group+'점';return entries&&entries.length?'<section class="cal-space-group" aria-label="'+title+' 일정"><span class="cal-space-title">'+title+'</span>'+entries.join('')+'</section>':'';}).join('')+'</div>';
    }
    $('#cal-grid').innerHTML=h;
  }
  $('#cal-prev').addEventListener('click', function(){ var y=+calMonth.slice(0,4), m=+calMonth.slice(5,7)-1; if(m<1){ m=12; y--; } calMonth=y+'-'+M.pad2(m);if(window.MEGASPOT_RESERVATION_PERIOD)window.MEGASPOT_RESERVATION_PERIOD.set(calMonth);loadCalendar(); });
  $('#cal-next').addEventListener('click', function(){ var y=+calMonth.slice(0,4), m=+calMonth.slice(5,7)+1; if(m>12){ m=1; y++; } calMonth=y+'-'+M.pad2(m);if(window.MEGASPOT_RESERVATION_PERIOD)window.MEGASPOT_RESERVATION_PERIOD.set(calMonth);loadCalendar(); });
  var calSearchTimer;$('#cal-q').addEventListener('input',function(){clearTimeout(calSearchTimer);calSearchTimer=setTimeout(loadCalendar,250);});
  $('#cal-channel-filter').addEventListener('change',loadCalendar);
  $('#cal-payment-filter').addEventListener('change',loadCalendar);
  $('#cal-status-filter').addEventListener('change',loadCalendar);
  $('#cal-service-filter').addEventListener('change',loadCalendar);
  $('#cal-filter').addEventListener('change',function(){ if(this.value) $('#cal-space').value=this.value; loadCalendar(); });
  $('#cal-grid').addEventListener('click', function(e){ if(e.target.closest('[data-food-info],[data-payment-editor],[data-food-payment],[data-food-operations-code]')) return; if(e.target.closest('[data-cal-retry]')){ loadCalendar(); return; } if(e.target.closest('[data-ref]')) return; var c=e.target.closest('[data-day]'); if(!c) return; $('#cal-date').value=c.dataset.day; $('#cal-form').scrollIntoView({behavior:'smooth',block:'center'}); });
  $('#cal-form').addEventListener('submit', function(e){ e.preventDefault(); var f=e.target; if(!M.validate(f)) return;
    A('/calendar',{method:'POST', body:M.formData(f)}).then(function(){ note($('#cal-msg'),'저장했습니다.',true); loadCalendar(); }).catch(function(x){ if(!guard(x)) note($('#cal-msg'), x.message); }); });

  bindFoodFilter('inq-food-filter',loadInq,'inq-type');
  bindFoodFilter('bk-food-filter',drawBookings,'bk-space-filter');
  bindFoodFilter('rs-food-filter',drawResv,'rs-space');
  document.addEventListener('click',function(e){
    var deletion=e.target.closest('[data-food-delete]');
    if(deletion){
      var ref=deletion.dataset.foodDelete,code=deletion.dataset.foodDeleteBooking;
      confirmInquiryDeletion(ref,code?'식음료 예약 '+code:'식음료 문의 '+ref);
      return;
    }
    var button=e.target.closest('[data-food-open]');
    if(button){openInquiry(button.dataset.foodOpen,button.dataset.foodAction);return;}
    var settlement=e.target.closest('[data-food-settlement-doc]');
    if(settlement){
      window.dispatchEvent(new CustomEvent('admin-cancellation-open',{detail:{codes:[settlement.dataset.foodSettlementDoc]}}));
      return;
    }
    var scope=e.target.closest('[data-food-scope]');
    if(scope){
      var view=scope.dataset.foodScope, target={inq:'inq',resv:'rs',calendar:'cal'}[view];
      setFoodFilter(target+'-food-filter',true,{inq:'inq-type',resv:'rs-space',calendar:'cal-filter'}[view]);
      go(view);
    }
  });
  bindFoodFilter('cal-food-filter',loadCalendar,'cal-filter');
  $('#cal-food-more-filters').addEventListener('click',function(){
    this.setAttribute('aria-expanded',String(this.getAttribute('aria-expanded')!=='true'));
  });
  /* =================== 후기 =================== */
  function loadReviews(){
    var box=$('#rv-list');
    A('/reviews?status='+encodeURIComponent($('#rv-filter').value)).then(function(r){ var list=r.items||[];
      box.innerHTML=list.length?list.map(function(v){ return '<div class="adm-card review"><div class="row between"><div><b>'+esc(v.author)+'</b> <span class="small muted">· '+esc(v.booking_code)+' · '+esc(String(v.created_at||'').slice(0,10))+'</span></div><span class="st '+(v.status==='approved'?'st-ok':v.status==='hidden'?'st-cancel':'st-new')+'">'+({approved:'게시 중',hidden:'숨김',pending:'승인 대기'}[v.status]||v.status)+'</span></div><div class="stars">'+'★'.repeat(+v.rating)+'☆'.repeat(5-v.rating)+'</div><h3 style="font-size:16px;margin:6px 0">'+esc(v.title)+'</h3><div class="small" style="white-space:pre-wrap">'+esc(v.body)+'</div><div class="row mt-2" style="gap:6px"><input class="input" data-id="'+v.id+'" data-act="reply" value="'+esc(v.reply||'')+'" placeholder="운영자 답변" style="flex:1;min-width:200px"><button class="btn btn-light btn-sm" type="button" data-id="'+v.id+'" data-act="approve">게시</button><button class="btn btn-light btn-sm" type="button" data-id="'+v.id+'" data-act="hide">숨김</button></div></div>'; }).join(''):emptyMsg('표시할 후기가 없습니다.');
    }).catch(fail(box));
  }
  $('#rv-reload').addEventListener('click', loadReviews); $('#rv-filter').addEventListener('change', loadReviews);
  $('#rv-list').addEventListener('click', function(e){ var b=e.target.closest('button[data-act]'); if(!b) return; var reply=$('#rv-list input[data-act=reply][data-id="'+b.dataset.id+'"]').value;
    A('/reviews/'+b.dataset.id,{method:'PATCH', body:{status:b.dataset.act==='approve'?'approved':'hidden', reply:reply}}).then(function(){ M.toast('저장했습니다.'); loadReviews(); }).catch(function(x){ if(!guard(x)) M.toast(x.message); }); });

  /* =================== 회원 =================== */
  function loadMembers(){
    var box=$('#mem-list');
    A('/members?q='+encodeURIComponent($('#mem-q').value.trim())).then(function(r){ var list=r.items||[]; $('#mem-total').textContent='전체 '+(r.total||0)+'명';
      box.innerHTML=list.length?list.map(function(m){ var on=m.status==='active';
        return '<div class="adm-row"><div class="r1"><b>'+esc(m.name)+'</b><span class="small">'+esc(m.email)+'</span>'+(on?'':'<span class="st st-cancel">이용 제한</span>')+(m.agree_marketing?'<span class="tag-ch">마케팅 수신</span>':'')+'</div><div class="r2"><a href="tel:'+esc(m.phone||'')+'">'+esc(m.phone||'-')+'</a>'+(m.org?' · '+esc(m.org):'')+' · 문의 '+(m.inquiry_count||0)+'건</div><div class="r3"><span>가입 '+esc(String(m.created_at||'').slice(0,10))+(m.last_login_at?' · 최근 로그인 '+esc(String(m.last_login_at).slice(0,10)):'')+'</span><span><button class="btn btn-light btn-sm" type="button" data-mact="reset" data-id="'+m.id+'" data-name="'+esc(m.name)+'">임시 비밀번호</button> <button class="btn btn-light btn-sm" type="button" data-mact="'+(on?'suspend':'activate')+'" data-id="'+m.id+'">'+(on?'이용 제한':'제한 해제')+'</button></span></div><div class="small" data-temp="'+m.id+'"></div></div>'; }).join(''):emptyMsg('회원이 없습니다.');
    }).catch(fail(box));
  }
  $('#mem-reload').addEventListener('click', loadMembers); $('#mem-q').addEventListener('keydown', function(e){ if(e.key==='Enter') loadMembers(); });
  $('#mem-list').addEventListener('click', function(e){ var b=e.target.closest('button[data-mact]'); if(!b) return; var id=b.dataset.id;
    if(b.dataset.mact==='reset'){ if(!confirm(b.dataset.name+' 님에게 임시 비밀번호를 발급할까요? 본인 확인을 먼저 해 주세요.')) return;
      A('/members/'+id+'/reset-password',{method:'POST', body:{}}).then(function(r){ $('#mem-list [data-temp="'+id+'"]').innerHTML='임시 비밀번호 <b class="temp-pw">'+esc(r.temp_password)+'</b> — 회원에게 알려 주고 로그인 뒤 바꾸도록 안내하세요.'; }).catch(function(x){ if(!guard(x)) M.toast(x.message); });
    } else { var st=b.dataset.mact==='suspend'?'suspended':'active'; if(st==='suspended'&&!confirm('이 회원의 로그인을 막을까요?')) return;
      A('/members/'+id,{method:'PATCH', body:{status:st}}).then(function(){ M.toast('변경했습니다.'); loadMembers(); }).catch(function(x){ if(!guard(x)) M.toast(x.message); }); }
  });

  /* =================== 현장답사 (문의 직접 등록 · 문의 상세 · 일자별 현장답사 · 대시보드) =================== */
  var VST={requested:['조율 중','st-new'],scheduled:['예정','st-ok'],done:['완료','st-done'],noshow:['노쇼','st-cancel'],cancelled:['취소','st-cancel']};
  var VRES={booked:'예약 진행',thinking:'고민 중',other:'다른 곳 선택',etc:'기타'};
  var VS={ range:'upcoming', items:[], undated:[], today:todayIso(), counts:{}, dash:[], strip:[] };
  function vTimeOpts(sel){ var o='<option value="">시간 미정 (조율 중)</option>', has=false; for(var m=7*60;m<=22*60;m+=30){ var t=M.pad2(Math.floor(m/60))+':'+M.pad2(m%60); if(t===sel) has=true; o+='<option value="'+t+'"'+(t===sel?' selected':'')+'>'+t+'</option>'; } if(sel && !has) o+='<option value="'+esc(sel)+'" selected>'+esc(sel)+'</option>'; return o; }
  function vDurOpts(sel){ sel=+sel||30; var L=[[30,'30분'],[60,'1시간'],[90,'1시간 30분'],[120,'2시간']]; if(!L.some(function(x){ return x[0]===sel; })) L.push([sel, sel+'분']); return L.map(function(x){ return '<option value="'+x[0]+'"'+(x[0]===sel?' selected':'')+'>'+x[1]+'</option>'; }).join(''); }
  function durText(m){ m=+m||30; return m<60?m+'분':Math.floor(m/60)+'시간'+(m%60?' '+(m%60)+'분':''); }
  function vEnd(t,dur){ if(!t) return ''; var m=(+t.slice(0,2))*60+(+t.slice(3,5))+(+dur||30); return M.pad2(Math.floor(m/60)%24)+':'+M.pad2(m%60); }
  function vBadge(v){ var s=VST[v.status]||[v.status,'']; return '<span class="st '+s[1]+'">'+esc(s[0])+'</span>'; }
  function vWhen(v, withDate){ var t=v.time?v.time+'–'+vEnd(v.time,v.duration):'시간 조율 중'; return (withDate?(v.date?kd(v.date)+' ':'날짜 미정 · '):'')+t; }
  function vWish(v){ var w=v.wish; if(!w) return ''; var p=[w.date?kd(w.date):'', w.time?w.time+' 무렵':'', w.note||''].filter(Boolean).join(' · '); return '고객 희망'+(p?': '+p:' (일시는 협의)'); }
  function vClash(cl){ return (cl||[]).map(function(c){ return c.type==='booking'?'같은 시간 행사 예약 — '+c.name+' ('+c.time+')':'같은 시간 다른 답사 — '+c.name+' ('+c.time+')'; }); }
  function vActive(v){ return v.status==='requested'||v.status==='scheduled'; }
  // 고객에게 보낼 답사 안내문 (카카오톡·문자에 붙여 넣기)
  function vGuide(v){
    var sp=spaceInfo(v.space_id)||{}, nm=sp.name||spaceName(v.space_id);
    var when=v.date?(E?E.kdateY(v.date):v.date)+(v.time?' '+v.time+' (약 '+durText(v.duration)+')':' · 시간은 따로 안내드립니다'):'따로 안내드립니다';
    var L=['[메가스팟 현장답사 안내]', (v.name||'고객')+' 님, 현장답사 일정을 안내드립니다.', '', '· 일시: '+when, '· 장소: '+nm+' — 서울 광진구 화양동 10-1 한아름건물 2층 (지하철 2·7호선 건대입구역 인근)', '· 주차: 건물 주차장 이용 가능 — 주차권은 1시간 4,000원, 일일권 30,000원입니다. 구매할 차량번호를 미리 알려 주세요.'];
    if(sp.opening && v.date && v.date<sp.opening) L.push('· '+nm+'는 '+(E?E.kdate(sp.opening):sp.opening)+' 오픈 전 공사 중이라, 공사 진행 상황에 맞춰 안내해 드립니다.');
    L.push('· 안내 연락처: '+(v.staff?v.staff+' ':'')+M.CONFIG.phone, '', '도착하시면 2층 입구에서 연락 주세요. 일정이 바뀌면 카카오톡이나 전화로 알려 주세요.', '주차 안내: '+location.origin+'/parking/');
    return L.join('\n');
  }
  function visitCard(v, today){
    var dd=(v.date&&E)?E.diffDays(today||todayIso(), v.date):null;
    return '<div class="adm-row vs-card" data-dvisit="'+v.id+'" tabindex="0"><div class="r1"><b>'+esc(v.name)+'</b>'+spaceTag(v.space_id)+(dd===0?'<em class="rs-d today">오늘</em>':dd!=null&&dd>0?'<em class="rs-d">D-'+dd+'</em>':'')+vBadge(v)+'</div>'
      +'<div class="r2">'+esc(vWhen(v,true))+(v.people?' · '+v.people+'명':'')+(v.staff?' · 담당 '+esc(v.staff):'')+'</div>'
      +'<div class="r3"><span>'+esc(v.ref)+(v.inquiry_ref?' · 문의 '+esc(v.inquiry_ref):'')+'</span>'+(v.phone?'<a href="tel:'+esc(v.phone)+'">'+esc(v.phone)+'</a>':'')+'</div></div>';
  }
  // 문의 상세의 '현장답사' 칸
  function visitSection(it, d){
    var vs=cur.visits||[];
    return '<div class="dr-sec dr-visits"><h3 class="row between" style="gap:8px">현장답사 <button class="btn btn-light btn-xs" type="button" id="dr-visit-add">+ 답사 일정 추가</button></h3>'
      +(d.visit_wish&&!vs.length?'<div class="dr-vwish">고객이 홈페이지에서 <b>현장답사를 먼저 하고 싶다</b>고 체크했습니다. '+esc([d.visit_wish.date?kd(d.visit_wish.date):'', d.visit_wish.time?d.visit_wish.time+' 무렵':'', d.visit_wish.note||''].filter(Boolean).join(' · '))+'</div>':'')
      +(vs.length?vs.map(function(v){ var cl=vClash(v.clashes); return '<button type="button" class="dr-visit" data-dvid="'+v.id+'"><span class="dv1">'+vBadge(v)+'<b>'+esc(vWhen(v,true))+'</b>'+(v.people?' · '+v.people+'명':'')+(v.staff?' · 담당 '+esc(v.staff):'')+spaceTag(v.space_id)+'</span>'
        +'<span class="dv2">'+esc([v.ref, vWish(v), v.memo, v.result_label?'결과: '+v.result_label+(v.result_note?' ('+v.result_note+')':''):''].filter(Boolean).join(' · '))+'</span>'+(cl.length?'<span class="dv-warn">'+esc(cl.join(' / '))+'</span>':'')+'</button>'; }).join('')
        :'<p class="small muted">아직 잡힌 현장답사가 없습니다. 고객이 공간을 먼저 보고 싶어 하면 일정을 추가해 두세요. 일자별 현장답사에서 한눈에 볼 수 있습니다.</p>')
      +'</div>';
  }
  // ---- 등록·수정 패널 ----
  var VT={ cur:null };
  function vtWarn(cl){ var w=$('#vt-warn'), L=vClash(cl); w.innerHTML=L.length?'<b>같은 시간 일정이 있습니다.</b> '+L.map(esc).join('<br>')+'<br><small>그래도 괜찮다면 그대로 두셔도 됩니다. 행사 중 답사는 손님께 미리 양해를 구해 주세요.</small>':''; w.hidden=!L.length; }
  function vtLink(x){
    var b=$('#vt-link');
    if(!x.inquiry_ref){ b.innerHTML='<span class="small muted">문의와 연결되지 않은 단독 답사입니다. 연결하려면 아래 \'연결 문의번호\'에 문의번호를 적어 주세요.</span>'; return; }
    b.innerHTML='<span class="small">연결 문의 <b>'+esc(x.inquiry_ref)+'</b>'+(x.inq_status?' · '+esc(x.inq_status):'')+(x.inq_date?' · 이용일 '+esc(kd(x.inq_date)):'')+(x.inq_headcount?' · '+x.inq_headcount+'명':'')+(x.booking_code?' · 예약 '+esc(x.booking_code):'')+'</span>';
  }
  function vtQuick(){
    var t=todayIso(), L=[[t,'오늘'],[isoAdd(t,1),'내일'],[isoAdd(t,2),'모레']], d=new Date(t+'T12:00:00'), add=(6-d.getDay()+7)%7||7; L.push([isoAdd(t,add),'이번 토요일']);
    $('#vt-quick').innerHTML=L.map(function(x){ return '<button type="button" class="chip" data-vtd="'+x[0]+'">'+x[1]+' <span class="n">'+(+x[0].slice(5,7))+'.'+(+x[0].slice(8,10))+'</span></button>'; }).join('');
  }
  function openVisit(v){
    var f=$('#vt-form'); f.reset(); var x=v||{}; VT.cur=x.id?x:null; VT.base=x;
    $('#vt-title').textContent=VT.cur?'현장답사 · '+x.ref:'현장답사 등록';
    $('#vt-space').innerHTML=spaceOptions(spaceOk(x.space_id));
    $('#vt-status').value=x.status||'scheduled'; $('#vt-status').closest('.f').hidden=!VT.cur;
    $('#vt-date').value=x.date||''; $('#vt-time').innerHTML=vTimeOpts(x.time||''); $('#vt-dur').innerHTML=vDurOpts(x.duration||30);
    $('#vt-name').value=x.name||''; $('#vt-phone').value=x.phone||''; $('#vt-people').value=x.people||''; $('#vt-staff').value=x.staff||'';
    $('#vt-iref').value=x.inquiry_ref||''; $('#vt-memo').value=x.memo||''; $('#vt-res').value=x.result||''; $('#vt-resnote').value=x.result_note||'';
    $('#vt-result').hidden=!VT.cur; $('#vt-del').hidden=!VT.cur; $('#vt-open-inq').hidden=!x.inquiry_ref; $('#vt-msg').hidden=true;
    var w=$('#vt-wish'); w.textContent=x.wish?vWish(x)+(x.source==='web'?' — 홈페이지 예약 신청에서 받은 요청입니다. 고객과 통화해 일시를 정하면 날짜·시간을 넣어 주세요.':''):''; w.hidden=!x.wish;
    $('#vt-submit').textContent=VT.cur?'저장':'답사 일정 등록';
    vtLink(x); vtQuick(); vtWarn(x.clashes||[]);
    openDrawer('#adm-visit'); setTimeout(function(){ (x.name?$('#vt-date'):$('#vt-name')).focus(); }, 50);
    if(VT.cur) A('/visits/'+VT.cur.id).then(function(r){ if(VT.cur && r.item.id===VT.cur.id) vtWarn(r.clashes); }).catch(function(){});
  }
  function vtData(){ var d=M.formData($('#vt-form')); if(!VT.cur) delete d.status; return d; }
  function afterVisitSaved(item, clashes, msg){
    var cl=vClash(clashes); M.toast(msg+(cl.length?' ⚠ '+cl[0]:''));
    if(cl.length){ VT.cur=item; VT.base=item; $('#vt-title').textContent='현장답사 · '+item.ref; $('#vt-status').closest('.f').hidden=false; $('#vt-status').value=item.status; $('#vt-result').hidden=false; $('#vt-del').hidden=false; $('#vt-submit').textContent='저장'; vtWarn(clashes); }
    else closeDrawer($('#adm-visit'),true); drawerDirty['adm-visit']=false;
    if(!$('#view-visits').hidden) loadVisits(); if(!$('#view-dash').hidden) loadDash(); if(!$('#view-resv').hidden) loadResv();
    if(!$('#adm-drawer').hidden && cur && cur.item && item.inquiry_ref===cur.item.ref) openInquiry(cur.item.ref);
  }
  $('#vt-form').addEventListener('submit', function(e){
    e.preventDefault(); var f=e.target, msg=$('#vt-msg'); msg.hidden=true; if(!M.validate(f)) return;
    var d=vtData(), b=$('#vt-submit'); b.disabled=true;
    (VT.cur?A('/visits/'+VT.cur.id,{method:'PATCH', body:d}):A('/visits',{method:'POST', body:d})).then(function(r){
      afterVisitSaved(r.item, r.clashes, (VT.cur?'현장답사 일정을 저장했습니다.':'현장답사 '+r.item.ref+'을(를) 등록했습니다.')+(r.item.status==='requested'?' (날짜·시간이 정해지지 않아 조율 중)':''));
    }).catch(function(x){ if(!guard(x)) note(msg, x.message); }).finally(function(){ b.disabled=false; });
  });
  $('#vt-quick').addEventListener('click', function(e){ var c=e.target.closest('[data-vtd]'); if(c){ $('#vt-date').value=c.dataset.vtd; if(!$('#vt-time').value) $('#vt-time').focus(); } });
  $('#vt-guide').addEventListener('click', function(){ var v=Object.assign({}, VT.base||{}, vtData()); M.copy(vGuide(v)).then(function(ok){ M.toast(ok?'답사 안내문을 복사했습니다. 카카오톡·문자에 붙여 넣어 보내세요.':'복사하지 못했습니다.'); }); });
  $('#vt-open-inq').addEventListener('click', function(){ var r=(VT.base||{}).inquiry_ref; if(r){ closeDrawer($('#adm-visit')); openInquiry(r); } });
  $('#vt-del').addEventListener('click', function(){ if(!VT.cur) return; if(!confirm('이 현장답사 일정을 지울까요? 고객이 취소한 경우라면 상태를 \'취소\'로 바꾸는 편이 기록이 남습니다.')) return;
    var it=VT.cur; A('/visits/'+it.id,{method:'DELETE'}).then(function(){ M.toast('현장답사 일정을 지웠습니다.'); closeDrawer($('#adm-visit'),true); if(!$('#view-visits').hidden) loadVisits(); if(!$('#view-dash').hidden) loadDash(); if(!$('#adm-drawer').hidden && cur && cur.item && it.inquiry_ref===cur.item.ref) openInquiry(cur.item.ref); }).catch(function(x){ if(!guard(x)) M.toast(x.message); }); });
  // ---- 문의 직접 등록의 '현장답사' 칸 ----
  $('#nw-v-time').innerHTML=vTimeOpts(''); $('#nw-v-space').innerHTML=spaceOptions(DEFAULT_SPACE);
  $('#nw-visit-on').addEventListener('change', function(){ $('#nw-visit-body').hidden=!this.checked; if(this.checked){ $('#nw-v-space').value=spaceOk($('#nw-space')?$('#nw-space').value:DEFAULT_SPACE); setTimeout(function(){ $('#nw-v-date').focus(); }, 30); } });
  if($('#nw-space')) $('#nw-space').addEventListener('change', function(){ $('#nw-v-space').value=spaceOk(this.value); });
  // ---- 일자별 현장답사 화면 ----
  function vSetRange(k){ VS.range=k; var r=k==='today'?[todayIso(),todayIso()]:rangeOf(k); $('#vs-from').value=r[0]; $('#vs-to').value=r[1]; $$('#view-visits [data-vrange]').forEach(function(b){ b.classList.toggle('on', b.dataset.vrange===k); }); }
  function loadVisits(){
    if(!$('#vs-from').value && !$('#vs-to').value && VS.range!=='custom') vSetRange(VS.range);
    var box=$('#vs-list'); if(!VS.items.length) box.innerHTML='<div class="empty small">불러오는 중…</div>';
    A('/visits?from='+encodeURIComponent($('#vs-from').value)+'&to='+encodeURIComponent($('#vs-to').value)).then(function(r){
      VS.items=r.items||[]; VS.undated=r.undated||[]; VS.today=r.today||todayIso(); VS.counts={ requested:r.visits_requested||0, today:r.visits_today||0 }; setCount('visits', r.visits_requested); drawVisits();
    }).catch(fail(box));
    var t=todayIso(); A('/visits?from='+t+'&to='+isoAdd(t,13)).then(function(r){ VS.strip=r.items||[]; drawStrip(); }).catch(function(){});
  }
  function vFilter(list){
    var st=$('#vs-status').value, sp=$('#vs-space').value, q=$('#vs-q').value.trim().toLowerCase().replace(/-/g,'');
    return list.filter(function(v){
      if(st==='active'){ if(!vActive(v)) return false; } else if(st && v.status!==st) return false;
      if(sp && spKey(v.space_id)!==sp) return false;
      if(q){ var hay=[v.name,v.phone,v.ref,v.inquiry_ref,v.staff,v.memo].join(' ').toLowerCase().replace(/-/g,''); if(hay.indexOf(q)<0) return false; }
      return true;
    });
  }
  function drawStrip(){
    var t=todayIso(), cells=[], sp=$('#vs-space').value;
    for(var i=0;i<14;i++){ var dk=isoAdd(t,i), dt=new Date(dk+'T12:00:00'), dow=dt.getDay();
      var day=VS.strip.filter(function(v){ return v.date===dk && vActive(v) && (!sp||spKey(v.space_id)===sp); }), n=day.length, rq=day.filter(function(v){ return v.status==='requested'; }).length;
      cells.push('<button type="button" class="vs-cell'+(n?' has':'')+(i===0?' today':'')+(dow===0||(E&&E.isOff(dk))?' off':'')+(dow===6?' sat':'')+(($('#vs-from').value===dk&&$('#vs-to').value===dk)?' on':'')+'" data-vsday="'+dk+'" aria-label="'+esc(kd(dk))+' 현장답사 '+n+'건"><small>'+(i===0?'오늘':DOWK[dow])+'</small><b>'+(+dk.slice(5,7))+'.'+(+dk.slice(8,10))+'</b><span>'+(n?n+'건':'–')+'</span>'+(rq?'<em>조율 '+rq+'</em>':'')+'</button>'); }
    $('#vs-strip').innerHTML='<div class="vs-strip-head"><b>앞으로 2주</b><span class="tiny muted">날짜를 누르면 그날 답사만 봅니다</span></div><div class="vs-cells">'+cells.join('')+'</div>';
  }
  function visitRow(v, past){
    var tel=String(v.phone||'').replace(/[^0-9+]/g,''), cl=vClash(v.clashes), act='';
    if(tel) act+='<a class="btn btn-light btn-xs" href="tel:'+esc(tel)+'">전화</a>';
    if(v.status==='scheduled') act+='<button class="btn btn-light btn-xs" type="button" data-vsact="done" data-vid="'+v.id+'">완료</button><button class="btn btn-light btn-xs" type="button" data-vsact="noshow" data-vid="'+v.id+'">노쇼</button>';
    if(v.status==='requested') act+='<button class="btn btn-primary btn-xs" type="button" data-vsedit="'+v.id+'">일정 잡기</button>';
    if(vActive(v)) act+='<button class="btn btn-light btn-xs" type="button" data-vsguide="'+v.id+'">안내문</button><button class="btn btn-light btn-xs" type="button" data-vsact="cancelled" data-vid="'+v.id+'">취소</button>';
    return '<tr class="rs-row vs-row v-'+esc(v.status)+(v.status==='cancelled'?' cancelled':'')+(past?' past':'')+(cl.length?' clash':'')+'" data-vrow="'+v.id+'" tabindex="0">'
      +'<td class="vs-time" data-th="시간"><b>'+(v.time?esc(v.time):'미정')+'</b>'+(v.time?'<small>~'+esc(vEnd(v.time,v.duration))+' · '+esc(durText(v.duration))+'</small>':'<small>시간 조율 중</small>')+'</td>'
      +'<td data-th="상태">'+vBadge(v)+'</td>'
      +'<td data-th="오시는 분" class="vs-who"><span class="inq-who"><b>'+esc(v.name)+'</b>'+spaceTag(v.space_id)+'</span>'+(v.phone?'<small class="inq-phone">'+esc(v.phone)+'</small>':'')+(v.source==='web'?'<small class="inq-via">홈페이지 신청</small>':'')+'</td>'
      +'<td data-th="인원">'+(v.people?v.people+'명':'-')+'</td>'
      +'<td data-th="문의">'+(v.inquiry_ref?'<button type="button" class="linkish" data-vinq="'+esc(v.inquiry_ref)+'">'+esc(v.inquiry_ref)+'</button><small>'+esc([v.inq_status, v.inq_date?'이용일 '+kd(v.inq_date):'', v.inq_headcount?v.inq_headcount+'명':'', v.booking_code?'예약 '+v.booking_code:''].filter(Boolean).join(' · '))+'</small>':'<span class="tiny muted">단독 답사</span>')+'</td>'
      +'<td data-th="담당">'+esc(v.staff||'-')+'</td>'
      +'<td class="vs-memo"'+(v.memo||v.wish||v.result_label||cl.length?' data-th="메모"':'')+'>'+esc(v.memo||'')+(v.wish?'<small>'+esc(vWish(v))+'</small>':'')+(v.result_label?'<small>결과: '+esc(v.result_label)+(v.result_note?' · '+esc(v.result_note):'')+'</small>':'')+(cl.length?'<span class="vs-clash">'+esc(cl.join(' / '))+'</span>':'')+'</td>'
      +'<td class="rs-acts">'+act+'</td></tr>';
  }
  function drawVisits(){
    var list=vFilter(VS.items), und=vFilter(VS.undated), box=$('#vs-list');
    var sched=list.filter(function(v){ return v.status==='scheduled'; }).length, done=list.filter(function(v){ return v.status==='done'; }).length, ns=list.filter(function(v){ return v.status==='noshow'; }).length;
    var clashN=list.filter(function(v){ return (v.clashes||[]).length; }).length, booked=list.filter(function(v){ return v.result==='booked'; }).length;
    $('#vs-kpis').innerHTML='<div class="kpi'+(VS.counts.requested?' hot':'')+'"><small>조율이 필요한 답사</small><b>'+(VS.counts.requested||0)+'<span class="small">건</span></b><span class="tiny muted">날짜·시간을 아직 정하지 않은 요청 (전체)</span></div>'
      +'<div class="kpi"><small>오늘 답사</small><b>'+(VS.counts.today||0)+'<span class="small">건</span></b></div>'
      +'<div class="kpi"><small>이 기간 예정 · 완료</small><b>'+sched+'<span class="small">건</span> · '+done+'<span class="small">건</span></b>'+(ns?'<span class="tiny muted">노쇼 '+ns+'건</span>':'')+(booked?'<span class="tiny">답사 후 예약 진행 '+booked+'건</span>':'')+'</div>'
      +'<div class="kpi'+(clashN?' warn':'')+'"><small>시간이 겹치는 답사</small><b>'+clashN+'<span class="small">건</span></b><span class="tiny muted">같은 시간 다른 답사 또는 행사 예약</span></div>';
    var head='<thead><tr><th>시간</th><th>상태</th><th>오시는 분</th><th>인원</th><th>연결 문의</th><th>담당</th><th>메모</th><th></th></tr></thead>';
    var html='';
    if(und.length) html+='<div class="rs-group vs-und"><div class="rs-ghead"><b>조율이 필요한 답사 요청</b><span>날짜를 아직 정하지 않았습니다 · '+und.length+'건 · 고객과 통화해 일정을 잡아 주세요</span></div><table class="rs-table vs-table">'+head+'<tbody>'+und.map(function(v){ return visitRow(v); }).join('')+'</tbody></table></div>';
    if(!list.length){ box.innerHTML=html+emptyMsg('이 기간에 해당하는 현장답사가 없습니다. 위 [+ 현장답사 등록] 또는 문의 상세의 \'답사 일정 추가\'로 넣을 수 있습니다.'); return; }
    var months={}, mOrder=[];
    list.forEach(function(v){ var mk=v.date.slice(0,7); if(!months[mk]){ months[mk]={ days:{}, order:[] }; mOrder.push(mk); } var mo=months[mk]; if(!mo.days[v.date]){ mo.days[v.date]=[]; mo.order.push(v.date); } mo.days[v.date].push(v); });
    html+=mOrder.map(function(mk){
      var mo=months[mk], all=[]; mo.order.forEach(function(dk){ all=all.concat(mo.days[dk]); });
      return '<div class="rs-group"><div class="rs-ghead"><b>'+(+mk.slice(0,4))+'년 '+(+mk.slice(5,7))+'월</b><span>현장답사 '+all.length+'건'+(all.filter(vActive).length!==all.length?' · 진행 중 '+all.filter(vActive).length+'건':'')+'</span></div>'
        +mo.order.map(function(dk){
          var rows=mo.days[dk].slice().sort(function(a,b){ return (a.time||'99').localeCompare(b.time||'99'); }), dt=new Date(dk+'T12:00:00'), dow=dt.getDay(), off=E&&E.isOff(dk), past=dk<VS.today;
          var act=rows.filter(vActive).length, cl=rows.some(function(v){ return (v.clashes||[]).length; });
          return '<div class="rs-day'+(past?' past':'')+(dk===VS.today?' is-today':'')+(cl?' clash':'')+'"><div class="rs-dhead"><b class="rs-date'+(off||dow===0?' off':'')+(dow===6?' sat':'')+'">'+(+dk.slice(5,7))+'.'+(+dk.slice(8,10))+' ('+DOWK[dow]+')</b>'+dLabel(dk)
            +'<span class="rs-dsum"><span class="st st-ok">답사 '+rows.length+'</span>'+(act&&act!==rows.length?'<span class="st st-new">진행 중 '+act+'</span>':'')+'</span>'+(cl?'<span class="rs-clash">같은 시간 일정 있음</span>':'')+'</div>'
            +'<table class="rs-table vs-table">'+head+'<tbody>'+rows.map(function(v){ return visitRow(v, past); }).join('')+'</tbody></table></div>';
        }).join('')+'</div>';
    }).join('');
    box.innerHTML=html;
  }
  function vFind(id){ id=String(id); return VS.items.concat(VS.undated, VS.dash, VS.strip).filter(function(v){ return String(v.id)===id; })[0]; }
  function vQuick(id, status){
    var v=vFind(id); if(!v) return;
    if(status==='cancelled' && !confirm(v.name+' 님 현장답사를 취소로 바꿀까요?')) return;
    A('/visits/'+id,{method:'PATCH', body:{status:status}}).then(function(){ M.toast(v.name+' 님 답사를 \''+VST[status][0]+'\'(으)로 바꿨습니다.'+(status==='done'?' 답사 후 결과는 줄을 눌러 남길 수 있습니다.':'')); loadVisits(); }).catch(function(x){ if(!guard(x)) M.toast(x.message); });
  }
  $('#vs-space').insertAdjacentHTML('beforeend', SPACE_IDS.map(function(id){ return '<option value="'+id+'">'+esc(spaceName(id))+'</option>'; }).join(''));
  $('#view-visits').addEventListener('click', function(e){
    var r=e.target.closest('[data-vrange]'); if(r){ vSetRange(r.dataset.vrange); loadVisits(); return; }
    var sd=e.target.closest('[data-vsday]'); if(sd){ var on=$('#vs-from').value===sd.dataset.vsday && $('#vs-to').value===sd.dataset.vsday; if(on){ vSetRange('upcoming'); } else { $('#vs-from').value=sd.dataset.vsday; $('#vs-to').value=sd.dataset.vsday; VS.range='custom'; $$('#view-visits [data-vrange]').forEach(function(b){ b.classList.toggle('on', sd.dataset.vsday===todayIso() && b.dataset.vrange==='today'); }); } loadVisits(); return; }
    var q=e.target.closest('[data-vsact]'); if(q){ vQuick(q.dataset.vid, q.dataset.vsact); return; }
    var g=e.target.closest('[data-vsguide]'); if(g){ var gv=vFind(g.dataset.vsguide); if(gv) M.copy(vGuide(gv)).then(function(ok){ M.toast(ok?gv.name+' 님 답사 안내문을 복사했습니다.':'복사하지 못했습니다.'); }); return; }
    var iq=e.target.closest('[data-vinq]'); if(iq){ openInquiry(iq.dataset.vinq); return; }
    var ed=e.target.closest('[data-vsedit]'); if(ed){ var ev=vFind(ed.dataset.vsedit); if(ev) openVisit(ev); return; }
    if(e.target.closest('a,button,select,input')) return;
    var row=e.target.closest('[data-vrow]'); if(row){ var rv=vFind(row.dataset.vrow); if(rv) openVisit(rv); }
  });
  $('#view-visits').addEventListener('keydown', function(e){ if(e.key!=='Enter') return; var row=e.target.closest('[data-vrow]'); if(row && e.target===row){ var rv=vFind(row.dataset.vrow); if(rv) openVisit(rv); } });
  ['#vs-from','#vs-to'].forEach(function(s){ $(s).addEventListener('change', function(){ VS.range='custom'; $$('#view-visits [data-vrange]').forEach(function(b){ b.classList.remove('on'); }); loadVisits(); }); });
  $('#vs-status').addEventListener('change', drawVisits); $('#vs-space').addEventListener('change', function(){ drawVisits(); drawStrip(); }); $('#vs-q').addEventListener('input', drawVisits);
  $('#vs-new').addEventListener('click', function(){ openVisit(null); });
  $('#vs-reload').addEventListener('click', loadVisits);
  $('#vs-print').addEventListener('click', function(){ document.body.classList.add('print-visits'); window.print(); setTimeout(function(){ document.body.classList.remove('print-visits'); }, 800); });
  $('#vs-csv').addEventListener('click', function(){
    var rows=vFilter(VS.undated).concat(vFilter(VS.items)); if(!rows.length){ M.toast('내려받을 답사가 없습니다.'); return; }
    var L=[['답사번호','날짜','시작','끝','상태','공간','오시는 분','연락처','인원','담당자','연결 문의','문의 상태','문의 이용일','메모','고객 희망','답사 후 결과','결과 메모','겹치는 일정']].concat(rows.map(function(v){ return [v.ref, v.date, v.time, v.time?vEnd(v.time,v.duration):'', VST[v.status]?VST[v.status][0]:v.status, spaceName(v.space_id), v.name, v.phone, v.people||'', v.staff, v.inquiry_ref, v.inq_status||'', v.inq_date||'', v.memo, v.wish?vWish(v):'', v.result_label, v.result_note, vClash(v.clashes).join(' / ')]; }));
    var text='﻿'+L.map(function(r){ return r.map(function(x){ x=String(x==null?'':x); return /[",\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x; }).join(','); }).join('\r\n');
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})); a.download='현장답사_'+($('#vs-from').value||'전체')+'_'+($('#vs-to').value||'')+'.csv'; document.body.appendChild(a); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });
  $('#dash-visits').addEventListener('click', function(e){ if(e.target.closest('a')) return; var c=e.target.closest('[data-dvisit]'); if(c){ e.stopPropagation(); var v=vFind(c.dataset.dvisit); if(v) openVisit(v); } });

  /* =================== 플랫폼 화면 연결 (admin-platform.js) =================== */
  function receptionToQuote(target, config, quote){
    if(quoteAmountSnapshot()&&(target.quoteDraft===Q||target.ref&&target.ref===Q.ref)){M.toast('저장 항목 금액 유지를 해제한 뒤 식음료 구성을 변경해 주세요.');return Promise.resolve(false);}
    if(Q.foodOnly&&!target.ref&&!target.foodQuote){M.toast('식음료 견적 화면에서 케이터링을 열어 주세요.');return Promise.resolve(false);}
    if(target.ref && Q.ref!==target.ref){ return A('/inquiries/'+encodeURIComponent(target.ref)).then(function(r){ if(!quoteFromInquiry(r.item,(r.quotes||[])[0])) return false; return receptionToQuote(target,config,quote); }); }
    if(target.quoteDraft&&target.quoteDraft!==Q){
      M.toast('다른 견적이 열려 있습니다. 반영할 견적에서 케이터링을 다시 열어 주세요.');
      return Promise.resolve(false);
    }
    if(!target.ref && Q.ref&&!target.quoteDraft){ M.toast('문의에 연결된 견적입니다. 케이터링 화면에서 같은 문의를 불러오거나 견적을 초기화해 주세요.'); return Promise.resolve(false); }
    var fresh=!target.foodQuote&&!target.quoteDraft&&!target.ref && (Q.customer!==target.customer || Q.space!==spaceOk(target.space) || target.date && Q.date!==target.date);
    if(fresh){
      if(quoteDirty && !confirm('작성 중인 견적을 바꾸고 이 고객의 견적을 만들까요?')) return Promise.resolve(false);
      Q=blankQ(); Q.customer=target.customer; Q.phone=target.phone; Q.space=spaceOk(target.space); useSpace(Q.space); Q.people=E.headcount(quote.people,D.people.base); Q.deposit=D.deposit.amount; if(target.date) Q.date=target.date;
    }
    var row={kind:'reception',label:'도시락·핑거푸드 케이터링 · '+quote.formatName+' '+quote.courseName+' '+quote.people+'명 ('+(quote.feeName||'제공 방식별 비용')+'·부가세 포함)',amount:quote.total,reception:Object.assign({},quote,config)};
    if(target.foodQuote)return Promise.resolve(setFoodQuoteItem(target.foodQuote,row));
    var preserveSnapshot=!!(!fresh&&(target.quoteDraft||!target.ref)&&savedQuoteSnapshot),previousReception=0;
    var extras=preserveSnapshot?savedQuoteSnapshot.extras||[]:Q.extras;
    setQuoteHistorical(false);Q.receptionExcluded=false;delete Q.reception_removed;Q.extras=extras.filter(function(x){if(x.kind!=='reception')return true;previousReception+=Number(x.amount)||0;return false;});
    Q.note=Q.note.split('\n').filter(function(line){return line.indexOf('케이터링 상담 필요: ')!==0;}).join('\n');
    if(target.reception_revision!=null)Q.reception_revision=target.reception_revision;
    Q.reception_request=window.MEGASPOT_RECEPTION_CALC.forDocument(Object.assign({},quote,config));
    Q.receptionRequested=true;
    if(quote.total==null){Q.note+=(Q.note?'\n':'')+'케이터링 상담 필요: '+quote.summary+' (금액 미정 · 합계 제외)';}
    else Q.extras.push(row);
    if(preserveSnapshot)savedQuoteSnapshot=Object.assign({},savedQuoteSnapshot,{extras:Q.extras,total:Math.max(0,Number(savedQuoteSnapshot.total)-previousReception+(Number(quote.total)||0))});
    invalidateQuote(!preserveSnapshot);fillForm();go('quote');
    if(target.quoteDraft&&canSaveQuoteMealRevision(target.quoteDraft))return saveQuoteMealRevision().then(function(){return true;});
    M.toast(quote.total==null?'케이터링 상담 구성을 견적에 연결했습니다. 미확정 금액은 합계에 포함하지 않습니다.':'케이터링 '+won(quote.total)+'을(를) 대관 견적에 넣었습니다. 견적 저장을 눌러 문의에도 반영해 주세요.');
    return Promise.resolve(true);
  }
  function foodToQuote(ref,kind,value,revision){
    if(Q.ref!==ref)return A('/inquiries/'+encodeURIComponent(ref)).then(function(r){if(!quoteFromInquiry(r.item,(r.quotes||[])[0]))return false;return foodToQuote(ref,kind,value,revision);});
    if(quoteAmountSnapshot()){M.toast('저장 항목 금액 유지를 해제한 뒤 식음료 구성을 변경해 주세요.');return Promise.resolve(false);}
    setQuoteHistorical(false);Q.reception_revision=revision;Q[kind+'Excluded']=false;Q[kind+'Requested']=true;Q.extras=Q.extras.filter(function(x){return !window.MEGASPOT_FOOD_SERVICES.isRow(kind,x);});Q.extras.push(window.MEGASPOT_FOOD_SERVICES.extra(kind,value));invalidateQuote();fillForm();go('quote');return Promise.resolve(true);
  }
  window.MEGASPOT_ADMIN={ A:A, esc:esc, guard:guard, fail:fail, note:note, ago:ago, kd:kd, emptyMsg:emptyMsg, setCount:setCount, spaceName:spaceName, photographyNotice:function(){ return quotePhotographyNotice(); },
    openInquiry:openInquiry,setFoodQuoteItem:setFoodQuoteItem,foodToQuote:foodToQuote, receptionToQuote:receptionToQuote, canSaveQuoteMealRevision:canSaveQuoteMealRevision, quoteInquiryRef:function(){ return Q.ref||''; },
    openDrawer:openDrawer, closeDrawer:closeDrawer, loadView:function(v){ if(LOAD[v]) return LOAD[v](); }, go:function(v){ go(v); }, register:function(view, fn){ var previous=LOAD[view];LOAD[view]=previous?function(){previous();fn();}:fn; },
    current:function(){ var v=location.hash.replace('#',''); return LOAD[v]?v:''; }, visible:function(){ return !app.hidden; } };
})();
