/* 업무 순서, 화면 묶음과 설정 위치는 이 파일에서 함께 관리합니다. */
(function(){
  'use strict';
  var X=window.MEGASPOT_ADMIN,M=window.MEGASPOT;if(!X||!M)return;
  var $=function(s){return document.querySelector(s);},nav=$('#adm-nav'),main=$('.adm-main');
  var aliases={'guide-settings':'guide-delivery','deposit-settings':'deposit-notifications','parking-settings':'parking','prices-catering':'prices','prices-reception':'prices','prices-cocktail':'prices'};
  var has=function(id){return !!document.getElementById('view-'+id);},only=function(list){return list.filter(function(t){return has(t[0]);});};
  // 한 메뉴 안에서 탭으로 오가는 화면 묶음. 화면 주소(#ledger 등)는 그대로라 옛 즐겨찾기·알림 링크도 열립니다.
  var tabSets={
    visits:{label:'현장답사',items:only([['visits','현장답사 일정'],['visit-requests','사전답사 신청']])},
    resv:{label:'예약 현황 보기 방식',items:[['resv','일자별'],['bookings','예약 목록'],['calendar','달력']].concat(only([['spacecloud-blocks','스페이스클라우드 외부예약'],['booking-readiness','미안내·미발급']]))},
    orders:{label:'결제',items:only([['orders','주문·결제 확인'],['payment-links','결제링크 생성']])},
    collections:{label:'수납',items:only([['collections','수납 관리'],['ledger','수납 장부']])},
    payout:{label:'지급·환급',items:only([['payout-tasks','업체 지급'],['deposit-refunds','보증금 환급'],['deposit-notifications','보증금 안내 내역']])},
    reviews:{label:'후기·의견',items:only([['reviews','후기 관리'],['feedback','이용 의견']])},
    kpi:{label:'지표',items:only([['kpi','KPI 지표'],['search-perf','검색 성과']])},
    meetups:{label:'모임·커뮤니티',items:only([['meetups','모임 관리'],['community','커뮤니티 관리']])},
    hosts:{label:'입점 플랫폼',items:only([['hosts','입점·광고 신청'],['listings','등록 공간'],['ads','배너 광고'],['hp-spaces','입점 심사·공간'],['hp-assist','공간 등록 대행'],['hp-bookings','호스트 예약·문의'],['hp-addons','본사 부가서비스'],['hp-billing','입점 이용료'],['hp-notices','호스트 알림']])},
    sendlog:{label:'발송 기록',items:only([['notify-center','알림 센터'],['transaction-notifications','거래 알림'],['guide-messages','예약별 알림']])}
  };
  // 메뉴 하나 = 탭 묶음의 첫 화면. 묶음이 비면 메뉴도 만들지 않습니다.
  var menuOf=function(key,label){var set=tabSets[key];return set.items.length?[set.items[0][0],label,key]:null;};
  var groups=[
    {id:'consult',label:'문의·영업',open:true,items:[['inq','문의 관리'],menuOf('visits','현장답사'),['quote','견적 계산'],['sales-crm','고객·영업']]},
    {id:'booking',label:'예약',open:true,items:[menuOf('resv','예약 현황'),['contracts','계약서']]},
    {id:'money',label:'돈',open:true,items:[menuOf('orders','결제'),menuOf('collections','수납'),menuOf('payout','지급·환급')].concat(has('proof-requests')?[['proof-requests','증빙 요청']]:[])},
    {id:'event',label:'행사 지원',items:[['catering','식음료 서비스']].concat(has('talent')?[['talent','MC·강사 섭외']]:[]).concat([['parking','주차권 관리'],['hp-planning','행사 준비 요청'],['invites','모임 초대장']])},
    {id:'after',label:'이용 후',items:[menuOf('reviews','후기·의견')].concat(has('event-cases')?[['event-cases','행사 사례']]:[])},
    {id:'analysis',label:'분석',items:[['revenue','매출'],menuOf('kpi','지표')]},
    {id:'platform',label:'회원·플랫폼',items:[['members','회원'],menuOf('meetups','모임·커뮤니티'),menuOf('hosts','입점 플랫폼')]},
    {id:'settings',label:'설정',items:[menuOf('sendlog','발송 기록'),['prices-catering','공급가·판매가'],['guide-settings','알림톡·자동 발송'],['parking-settings','주차 판매·연결 설정']]}
  ];
  groups.forEach(function(g){g.items=g.items.filter(Boolean);});
  var owners={multiday:'quote',bookings:'resv',calendar:'resv','booking-new':'resv',reception:'catering',cocktail:'catering','prices-reception':'prices-catering','prices-cocktail':'prices-catering','deposit-settings':'guide-settings'};
  var labels={'guide-delivery':'입실 안내 상세·설정',dash:'오늘 할 일',bookings:'예약 목록',calendar:'일정 달력','booking-new':'예약 등록',reception:'케이터링',cocktail:'출장 칵테일','prices-reception':'공급가·판매가','prices-cocktail':'공급가·판매가','deposit-settings':'알림톡·자동 발송'};
  var tabOf={};Object.keys(tabSets).forEach(function(key){var items=tabSets[key].items;items.forEach(function(t){tabOf[t[0]]=key;labels[t[0]]=t[1];if(t[0]!==items[0][0])owners[t[0]]=items[0][0];});});
  var sections={},storageKey='megaspot.admin.nav.groups.v2',saved={};
  try{var stored=JSON.parse(localStorage.getItem(storageKey)||'{}');if(stored&&typeof stored==='object'&&!Array.isArray(stored))saved=stored;}catch(e){}
  var original={};nav.querySelectorAll('button[data-view]').forEach(function(b){original[b.dataset.view]=b;});
  nav.replaceChildren();
  function button(id,label){var b=original[id]||document.createElement('button');b.type='button';b.dataset.view=id;b.classList.remove('on');var counts=Array.from(b.querySelectorAll('em'));b.textContent=label;counts.forEach(function(c){b.appendChild(c);});return b;}
  nav.appendChild(button('dash','오늘 할 일'));
  groups.forEach(function(g,i){
    var d=document.createElement('details');d.className='adm-nav-group';d.dataset.navGroup=g.id;d.open=Object.prototype.hasOwnProperty.call(saved,g.id)?saved[g.id]===true:!!g.open;
    var summary=document.createElement('summary');summary.innerHTML='<span class="adm-nav-step" aria-hidden="true">'+('0'+(i+1)).slice(-2)+'</span><span>'+g.label+'</span><em class="adm-group-count" hidden></em><span class="adm-nav-chevron" aria-hidden="true"></span>';
    d.appendChild(summary);var list=document.createElement('div');list.className='adm-nav-items';
    // 탭 화면의 메뉴 버튼은 숨겨 두고(각 화면 스크립트가 숫자 배지를 붙이는 자리), 메뉴 항목에는 묶음 합계를 보여 줍니다.
    g.items.forEach(function(item){if(!item[2])labels[item[0]]=item[1];var b=button(item[0],item[1]);list.appendChild(b);if(item[2]){b.dataset.tabset=item[2];tabSets[item[2]].items.slice(1).forEach(function(t){var h=button(t[0],t[1]);h.hidden=true;h.classList.add('adm-nav-tab-proxy');h.tabIndex=-1;list.appendChild(h);});}});d.appendChild(list);nav.appendChild(d);sections[g.id]=d;
    d.addEventListener('toggle',function(){saved[g.id]=d.open;try{localStorage.setItem(storageKey,JSON.stringify(saved));}catch(e){}});
  });
  var menu=document.createElement('button');menu.type='button';menu.className='adm-menu-toggle';menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-controls','adm-nav');menu.textContent='전체 메뉴';$('.adm-brand').appendChild(menu);
  function closeMenu(){ $('.adm-side').classList.remove('adm-menu-open');menu.setAttribute('aria-expanded','false'); }
  menu.addEventListener('click',function(){var open=$('.adm-side').classList.toggle('adm-menu-open');menu.setAttribute('aria-expanded',String(open));if(open){nav.scrollTop=0;requestAnimationFrame(function(){if($('.adm-side').classList.contains('adm-menu-open'))nav.scrollTop=0;});}});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&$('.adm-side').classList.contains('adm-menu-open')){closeMenu();menu.focus();}});
  document.addEventListener('click',function(e){if(!e.target.closest('.adm-side')||e.target.closest('.adm-side-foot'))closeMenu();});
  // 외부 채널은 필요할 때 펼칠 수 있도록 업무 메뉴 아래에 둡니다.
  var channels=$('#adm-side-links');if(channels){var box=document.createElement('details');box.className='adm-channel-links';box.innerHTML='<summary>채널 바로가기 ↗</summary>';channels.before(box);box.appendChild(channels);}
  var context=document.createElement('div');context.className='adm-context';context.setAttribute('aria-label','현재 위치');$('.adm-notify-bar').after(context);
  function section(id,title,description){var s=document.createElement('section');s.id='view-'+id;s.className='adm-view';s.hidden=true;var h=document.createElement('header');h.className='adm-head';h.innerHTML='<div><h1>'+title+'</h1><p class="small muted">'+description+'</p></div>';s.appendChild(h);main.appendChild(s);return s;}
  // Reservations are confirmed from inquiries. Keep legacy form bindings out of the UI.
  $('#bk-form').hidden=true;$('#view-bookings .adm-grid2').classList.add('adm-booking-list-only');
  var prices=section('prices','공급가·판매가','서비스별 공급가와 판매가를 관리합니다. 저장하면 홈페이지·소개서·새 견적에 반영되며 기존 발행 견적은 유지됩니다.');
  [['catering','#catering-pricing','출장뷔페'],['reception','#reception-pricing','테이블·박스 케이터링'],['cocktail','#view-cocktail .ak-economics','출장 칵테일']].forEach(function(item){
    var host=document.createElement('div');host.dataset.priceService=item[0];host.hidden=true;prices.appendChild(host);host.appendChild($(item[1]));
    var work=$('#view-'+item[0]+' .adm-head');var link=document.createElement('button');link.type='button';link.className='btn btn-light btn-sm';link.dataset.go='prices-'+item[0];link.textContent='공급가·판매가 설정';work.appendChild(link);
  });
  // 발주처 설정은 가격표와 함께 두고 실제 발주·견적 화면을 간결하게 유지합니다.
  $('[data-price-service="catering"]').appendChild($('#ct-vendor'));
  X.register('prices-catering',function(){X.loadView('catering');});
  ['guide-settings','deposit-settings','parking-settings'].forEach(function(id){X.register(id,function(){return X.loadView(aliases[id]);});});
  function mark(selector,cls){var el=$(selector);if(el)el.classList.add(cls);return el;}
  mark('#gm-setup','adm-settings-block');mark('#gm-portal-card','adm-settings-block');
  var portalResult=$('#gm-portal-result');portalResult.className='adm-card mt-3';$('#gm-preview').before(portalResult);
  ['#gm-error','#gm-notice','#dn-error','#dn-status','#pa-error'].forEach(function(s){mark(s,'adm-shared-block');});
  var dn=$('#view-deposit-notifications');
  var dnTemplates=$('#dn-templates'),dnPolicy=$('#dn-status').nextElementSibling;
  [dnPolicy,dnTemplates,$('#dn-test').closest('.adm-card'),$('#dn-save').closest('.adm-card')].forEach(function(el){el.classList.add('adm-settings-block');});
  var parking=$('#view-parking');
  parking.querySelectorAll(':scope > details').forEach(function(el){el.classList.add('adm-settings-block');});
  // 탭 줄은 화면 머리 바로 아래에 한 번만 둡니다. 화면을 나중에 다시 그리는 스크립트가 있어도 열 때 다시 붙입니다.
  function tabs(view,items,label,key){
    var s=$('#view-'+view);if(!s)return;key=key||label;if(s.querySelector(':scope > .adm-workspace-tabs[data-tabset="'+key+'"]'))return;
    var bar=document.createElement('nav');bar.className='adm-workspace-tabs';bar.dataset.tabset=key;bar.setAttribute('aria-label',label);
    items.forEach(function(item){var a=document.createElement('a');a.href='#'+item[0];a.dataset.go=item[0];a.textContent=item[1];bar.appendChild(a);});
    var head=s.querySelector(':scope > .adm-head');if(head)head.after(bar);else s.prepend(bar);
  }
  function setTabs(key){var set=tabSets[key];if(set.items.length>1)set.items.forEach(function(t){tabs(t[0],set.items,set.label,key);});}
  Object.keys(tabSets).forEach(function(key){if(key!=='payout')setTabs(key);});
  ['resv','bookings','calendar'].forEach(function(id){$('#view-'+id+' h1').textContent='예약 현황';});
  // Keep month navigation immediately above the calendar, next to the space filter.
  var calendarView=$('#view-calendar'),calendarTabs=calendarView.querySelector('.adm-workspace-tabs'),monthControls=$('#cal-prev').parentElement;
  var calendarNavigation=document.createElement('div');calendarNavigation.className='adm-calendar-toolbar';var calendarFilter=$('#cal-filter').parentElement;calendarFilter.before(calendarNavigation);calendarNavigation.appendChild(calendarFilter);calendarNavigation.appendChild($('#cal-service-filter').parentElement);calendarNavigation.appendChild($('#cal-filter-reset'));monthControls.classList.add('adm-calendar-month-controls');calendarNavigation.appendChild(monthControls);
  var calendarGrid=$('#cal-grid'),calendarScroll=document.createElement('div');calendarScroll.className='adm-calendar-scroll';calendarGrid.before(calendarScroll);calendarScroll.appendChild(calendarGrid);
  var calendarHint=document.createElement('p');calendarHint.className='adm-calendar-swipe-hint small muted';calendarHint.textContent='달력을 좌우로 스크롤하면 다른 요일을 볼 수 있습니다.';calendarScroll.before(calendarHint);
  var foodTabs=[['catering','출장뷔페'],['reception','테이블·박스 케이터링'],['cocktail','출장 칵테일']];
  ['catering','reception','cocktail'].forEach(function(id){tabs(id,foodTabs,'식음료 서비스');$('#view-'+id+' h1').textContent='식음료 서비스';});
  // 연속 대관 견적 (admin-multiday.js · 2026-12-15): 견적 계산 메뉴 안에서 탭으로 오갑니다.
  if(document.getElementById('view-multiday')){labels.multiday='연속 대관 견적';['quote','multiday'].forEach(function(id){tabs(id,[['quote','하루 대관'],['multiday','연속 대관 (박람회·전시)']],'견적 종류');});}
  tabs('prices',[['prices-catering','출장뷔페'],['prices-reception','테이블·박스 케이터링'],['prices-cocktail','출장 칵테일']],'서비스별 가격표');
  // 보증금 안내 내역은 알림톡 설정 탭도 함께 쓰므로, 그 탭보다 먼저 붙여 아래쪽 줄이 됩니다.
  setTabs('payout');
  tabs('guide-delivery',[['guide-settings','이용 안내 설정'],['deposit-settings','보증금 알림 설정']],'알림톡 설정');
  tabs('deposit-notifications',[['guide-settings','이용 안내 설정'],['deposit-settings','보증금 알림 설정']],'알림톡 설정');
  $('#view-guide-delivery .adm-workspace-tabs').classList.add('adm-settings-tabs');
  dn.querySelectorAll('.adm-workspace-tabs')[0].classList.add('adm-settings-tabs');dn.querySelectorAll('.adm-workspace-tabs')[1].classList.add('adm-work-tabs');
  function action(view,id,label){var b=document.createElement('button');b.type='button';b.className='btn btn-light btn-sm adm-context-action';b.dataset.go=id;b.textContent=label;$('#view-'+view+' .adm-head').appendChild(b);return b;}
  action('orders','resv','예약 현황 보기');
  action('orders','revenue','매출 현황 보기');
  action('guide-delivery','guide-settings','알림톡·자동 발송 설정').classList.add('adm-work-block');
  action('deposit-notifications','deposit-settings','보증금 알림 설정').classList.add('adm-work-block');
  action('parking','parking-settings','주차 판매·연결 설정').classList.add('adm-work-block');
  action('parking','parking','주차 주문으로').classList.add('adm-settings-block');
  action('guide-delivery','guide-delivery','이용 안내 업무로').classList.add('adm-settings-block');
  action('deposit-notifications','deposit-notifications','보증금 안내 내역으로').classList.add('adm-settings-block');
  var payoutCard=document.createElement('div');payoutCard.className='adm-card adm-refund-shortcut';
  payoutCard.innerHTML='<div><h2>업체 지급·보증금 환급</h2><div class="payout-counts" id="dash-payout-counts" aria-live="polite"></div></div><button type="button" class="btn btn-light btn-sm" data-go="payout-tasks">지급·환급 할 일 →</button>';
  $('#dash-kpis').after(payoutCard);
  function badges(){nav.querySelectorAll('button[data-tabset]').forEach(function(b){var key=b.dataset.tabset,n=0;tabSets[key].items.forEach(function(t){var tb=nav.querySelector('button[data-view="'+t[0]+'"]');if(tb)tb.querySelectorAll('em:not(.adm-set-count)').forEach(function(em){if(!em.hidden)n+=parseInt(em.textContent,10)||0;});});var sum=b.querySelector('em.adm-set-count');if(!sum){sum=document.createElement('em');sum.className='adm-set-count';b.appendChild(sum);}var v=n>99?'99+':String(n);if(sum.textContent!==v)sum.textContent=v;if(sum.hidden!==!n)sum.hidden=!n;});groups.forEach(function(g){var d=sections[g.id],n=0;d.querySelectorAll('.adm-nav-items em:not(.adm-set-count)').forEach(function(em){if(!em.hidden)n+=parseInt(em.textContent,10)||0;});var badge=d.querySelector('.adm-group-count'),value=n>99?'99+':String(n);if(badge.textContent!==value)badge.textContent=value;if(badge.hidden!==!n)badge.hidden=!n;badge.setAttribute('aria-label','관련 항목 '+n+'건');});}
  new MutationObserver(function(records){if(records.some(function(r){var el=r.target.nodeType===1?r.target:r.target.parentElement;return el&&el.closest('.adm-nav-items');}))badges();}).observe(nav,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden']});badges();
  var baseTitles={};['guide-delivery','deposit-notifications','parking'].forEach(function(id){baseTitles[id]=$('#view-'+id+' h1').textContent;});
  var settingsTitles={'guide-settings':'알림톡·자동 발송 설정','deposit-settings':'보증금 알림 설정','parking-settings':'주차 판매·연결 설정'};
  // 화면 머리: 긴 설명은 '도움말'로 접고, 새로고침 버튼은 같은 모양으로 맨 끝에 둡니다. 요소는 옮기기만 해서 각 화면 스크립트가 그대로 씁니다.
  function tidyHead(view){
    var head=view&&view.querySelector(':scope > .adm-head');if(!head)return;
    var p=head.querySelector(':scope > div > p.small.muted:not(.adm-help-body)');
    if(p&&!p.id&&p.textContent.trim().length>40){var d=document.createElement('details');d.className='adm-help';d.innerHTML='<summary>도움말</summary>';p.before(d);p.classList.add('adm-help-body');d.appendChild(p);}
    head.querySelectorAll('button').forEach(function(b){if(b.textContent.trim()==='새로고침'){b.classList.add('btn','btn-light','btn-sm','adm-refresh');b.classList.remove('btn-primary');var box=b.parentElement===head?head:b.parentElement;box.appendChild(b);}});
  }
  document.querySelectorAll('.adm-view').forEach(tidyHead);
  window.MEGASPOT_ADMIN_LAYOUT={
    panel:function(id){return aliases[id]||id;},
    show:function(id){
      var owner=owners[id]||id,current=nav.querySelector('[data-view="'+owner+'"]'),parent=current&&current.closest('.adm-nav-group');
      nav.querySelectorAll('[data-view]').forEach(function(b){var on=b===current;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
      nav.querySelectorAll('.adm-nav-group').forEach(function(d){d.classList.toggle('has-current',d===parent);if(d!==parent&&['consult','booking','money'].indexOf(d.dataset.navGroup)<0)d.open=false;});if(parent)parent.open=true;
      context.replaceChildren();var small=document.createElement('span');small.textContent=parent?parent.querySelector('summary > span:nth-child(2)').textContent:'업무 홈';var strong=document.createElement('strong');strong.textContent=labels[id]||id;context.append(small,document.createTextNode(' / '),strong);menu.textContent=labels[id]||'전체 메뉴';menu.setAttribute('aria-label','전체 메뉴 열기 · 현재 '+(labels[id]||id));
      var panel=aliases[id]||id,s=$('#view-'+panel),settings=!!settingsTitles[id];
      if(tabOf[id])setTabs(tabOf[id]);tidyHead(s);
      ['guide-delivery','deposit-notifications','parking'].forEach(function(key){var el=$('#view-'+key);el.classList.toggle('adm-mode-settings',settings&&panel===key);el.classList.toggle('adm-mode-work',!settings||panel!==key);el.querySelector('h1').textContent=settings&&panel===key?settingsTitles[id]:baseTitles[key];});
      document.querySelectorAll('.adm-workspace-tabs a').forEach(function(a){var on=a.dataset.go===id;a.classList.toggle('on',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
      prices.querySelectorAll('[data-price-service]').forEach(function(el){el.hidden=id!=='prices-'+el.dataset.priceService;});
      if(settings&&panel==='guide-delivery')$('#gm-setup').open=true;
      if(settings&&panel==='parking')parking.querySelectorAll(':scope > details').forEach(function(d){d.open=true;});
      // 키보드 사용자는 메뉴가 접힌 뒤에도 현재 화면에서 계속 탐색할 수 있습니다.
      var fromMenu=nav.contains(document.activeElement);closeMenu();if(fromMenu&&matchMedia('(max-width:999px)').matches){var h=s.querySelector('h1');h.tabIndex=-1;h.focus({preventScroll:true});}
    }
  };
  if(X.visible())X.go(X.current()||'dash');
})();
