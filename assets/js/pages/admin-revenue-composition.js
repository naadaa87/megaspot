(function () {
  'use strict';
  const X=window.MEGASPOT_ADMIN,panel=document.getElementById('revenue-composition-panel'),view=document.getElementById('view-revenue');
  if(!X||!panel||!view)return;
  const esc=X.esc,won=value=>Number(value||0).toLocaleString('ko-KR')+'원';
  const amount=value=>value==null?'확인 필요':won(value);
  const branches={'megaspot-gundae':'건대 1호점','megaspot-gundae-2':'건대 2호점','food-only':'식음료 단독',unassigned:'공통·미지정'};
  const categories={rental:'대관비',food:'식음료',parking:'주차',cleaning:'청소지원',banner:'현수막',table_setup:'테이블 세팅',manager:'현장 스태프·매니저',addons:'기타 옵션',unclassified:'구성 확인 필요'};
  const components={rental:['공간대관','rental'],people:['추가 인원','rental'],catering:['출장뷔페','food'],reception:['케이터링','food'],cocktail:['칵테일','food'],food_other:['기타 식음료','food'],parking:['주차','parking'],cleaning:['청소지원','cleaning'],manager:['현장 스태프·매니저','manager'],table_setup:['테이블 세팅','table_setup'],banner:['현수막','banner'],xbanner:['X배너','addons'],disposable:['1회용 세트','addons'],other:['그 외 옵션','addons'],unclassified:['구성 확인 필요','unclassified']};
  let state=null,query=null,page=1,sequence=0,detailOpener=null,policyOpener=null;
  panel.hidden=true;
  const detail=document.createElement('dialog');
  detail.id='revenue-composition-dialog';detail.className='revenue-composition-dialog adm-pop adm-pop-drawer';detail.setAttribute('aria-labelledby','revenue-composition-dialog-title');
  detail.innerHTML='<div class="rcomp-dialog-head"><h2 id="revenue-composition-dialog-title">예약 매출 내역</h2><button class="btn btn-light btn-sm" type="button" id="revenue-composition-close">닫기</button></div><p class="tiny muted" id="revenue-composition-detail-scope"></p><p class="rcomp-detail-note">선택한 예약금액의 서비스 구성입니다. 실제 수납액·환불액과 구분하며, 원가가 미정이어도 확인된 매출은 포함합니다.</p><p class="rcomp-detail-total" id="revenue-composition-detail-total"></p><p class="small muted" id="revenue-composition-detail-status" role="status"></p><button class="btn btn-light btn-sm" type="button" id="revenue-composition-retry" hidden>다시 불러오기</button><div id="revenue-composition-detail-list" aria-live="polite"></div><div class="rcomp-pagination" id="revenue-composition-pagination" hidden><button class="btn btn-light btn-sm" type="button" id="revenue-composition-prev">이전</button><span id="revenue-composition-page" class="small"></span><button class="btn btn-light btn-sm" type="button" id="revenue-composition-next">다음</button></div>';
  const policy=document.createElement('dialog');
  policy.id='revenue-cost-policy-dialog';policy.className='revenue-composition-dialog revenue-cost-policy-dialog adm-pop adm-pop-drawer';policy.setAttribute('aria-labelledby','revenue-cost-policy-title');
  policy.innerHTML='<div class="rcomp-dialog-head"><h2 id="revenue-cost-policy-title">원가·마진 기준표</h2><button class="btn btn-light btn-sm" type="button" id="revenue-cost-policy-close">닫기</button></div><div id="revenue-cost-policy-body"></div>';
  view.appendChild(detail);view.appendChild(policy);
  const $=id=>document.getElementById(id);
  const scopeText=scope=>scope.from+' ~ '+scope.to+' · '+(branches[scope.space]||'전체 지점')+' · 이용일 기준';
  function normalizedComponents(composition) {
    const rows=new Map((composition.components||[]).map(row=>[row.id,row]));
    return Object.entries(components).map(([id,[label,category]])=>({id,label,category,amount:0,bookingCount:0,...rows.get(id)}));
  }
  function componentDetails(row) {
    return (row.details||[]).length?'<details class="rcomp-part-details"><summary>품목별 금액</summary><ul>'+row.details.map(part=>'<li><span>'+esc(part.label||'기타')+'</span><b>'+won(part.amount)+'</b></li>').join('')+'</ul></details>':'';
  }
  function parkingMarkup(parking) {
    if(!parking)return '';
    const unknown=Number(parking.unknownCostCount)||0;
    return '<section class="rcomp-parking" aria-labelledby="revenue-composition-parking-heading"><div><h3 id="revenue-composition-parking-heading">별도 판매 주차권</h3><p>위 예약금액 합계와 별도로 판매한 주차권입니다. 예약에 포함된 주차와 구분합니다.</p></div><dl class="rcomp-parking-metrics"><div><dt>주차권 매출</dt><dd>'+won(parking.sale)+'</dd></div><div><dt>예상 원가</dt><dd>'+amount(parking.cost)+'</dd></div><div><dt>예상 순이익</dt><dd>'+amount(parking.profit)+'</dd></div></dl><p class="rcomp-parking-note">주차권 '+Number(parking.orderCount||0)+'건'+(unknown?' · 원가 확인 필요 '+unknown+'건':'')+'</p>'+(unknown?'<p class="rcomp-parking-note">원가를 확인한 내역: 원가 '+won(parking.knownCost)+' · 순이익 '+won(parking.knownProfit)+'. 미확인 원가를 0원으로 합산하지 않습니다.</p>':'')+'</section>';
  }
  function selectedParts(item) {
    return (item.composition?.components||[]).filter(part=>(!query.get('detail_component')||part.id===query.get('detail_component'))&&(!query.get('detail_category')||part.category===query.get('detail_category')));
  }
  function selectedTotal(composition) {
    const component=query.get('detail_component'),category=query.get('detail_category');
    if(component)return (composition.components||[]).find(row=>row.id===component)?.amount||0;
    if(category)return (composition.categories||[]).find(row=>row.id===category)?.amount||0;
    return composition.total||0;
  }
  function renderDetails(r) {
    const count=Number(r.detailCount)||0,pages=Math.max(1,Math.ceil(count/(Number(r.pageSize)||50)));
    $('revenue-composition-detail-total').textContent=won(selectedTotal(r.composition||state.report.composition))+' · 예약 '+count.toLocaleString('ko-KR')+'건';
    $('revenue-composition-detail-list').innerHTML=(r.items||[]).length?'<ul class="rcomp-bookings">'+r.items.map(item=>{
      const selected=selectedParts(item),allocated=selected.reduce((sum,part)=>sum+Number(part.amount||0),0);
      const parts=(item.composition?.components||[]).map(part=>'<li><div><strong>'+esc(part.label||components[part.id]?.[0]||part.id)+'</strong><p>'+esc(part.basis||'저장된 계약 구성')+'</p></div><b>'+won(part.amount)+'</b></li>').join('');
      return '<li><details class="rcomp-booking"><summary><span class="rcomp-booking-identity"><strong>'+esc(item.customer_name||'예약자 미지정')+'</strong><small>'+esc((item.multiday_to&&item.multiday_to>item.date?item.date+' ~ '+item.multiday_to:item.date))+' · '+esc(branches[item.space_id]||branches.unassigned)+' · '+esc(item.booking_code)+'</small><span>항목별 금액·계산 근거 보기</span></span><span class="rcomp-booking-selected"><small>선택 항목 매출</small><b>'+won(allocated)+'</b></span></summary><dl class="rcomp-booking-money"><div><dt>전체 예약금액</dt><dd>'+amount(item.contractAmount)+'</dd></div><div><dt>예약 예상 원가</dt><dd>'+amount(item.serviceCost)+'</dd></div><div><dt>예약 예상 순이익</dt><dd>'+amount(item.profit)+'</dd></div></dl><ul class="rcomp-booking-parts">'+parts+'</ul>'+((item.composition?.issues||[]).length?'<ul class="rcomp-detail-issues">'+item.composition.issues.map(issue=>'<li>'+esc(typeof issue==='string'?issue:issue.message||'구성 확인 필요')+'</li>').join('')+'</ul>':'')+'</details></li>';
    }).join('')+'</ul>':'<p class="small muted rcomp-empty">선택한 항목에 해당하는 예약이 없습니다.</p>';
    $('revenue-composition-detail-status').textContent='예약금액 기준 · 페이지 '+r.page+' / '+pages;
    $('revenue-composition-pagination').hidden=pages<=1;$('revenue-composition-prev').disabled=r.page<=1;$('revenue-composition-next').disabled=r.page>=pages;$('revenue-composition-page').textContent=r.page+' / '+pages;
  }
  async function loadDetails() {
    const request=++sequence,q=new URLSearchParams(query);q.set('page',page);
    $('revenue-composition-detail-status').textContent='예약 매출 내역을 불러오는 중입니다.';
    $('revenue-composition-detail-list').innerHTML='';$('revenue-composition-detail-total').textContent='';
    $('revenue-composition-detail-list').setAttribute('aria-busy','true');$('revenue-composition-retry').hidden=true;$('revenue-composition-pagination').hidden=true;
    try {
      const r=await X.A('/revenue/profit?'+q);
      if(request!==sequence||!detail.open)return;
      const last=Math.max(1,Math.ceil(r.detailCount/(Number(r.pageSize)||50)));
      if(page>last){page=last;return loadDetails();}
      renderDetails(r);
    }catch(error){if(request===sequence&&detail.open&&!X.guard(error)){$('revenue-composition-detail-status').textContent=error.message||'예약 매출 내역을 불러오지 못했습니다.';$('revenue-composition-retry').hidden=false;}}
    finally{if(request===sequence)$('revenue-composition-detail-list').removeAttribute('aria-busy');}
  }
  X.openRevenueCompositionDetails=function (options={}) {
    if(!state)return false;
    const component=options.component||'',category=options.category||'';
    if(component&&!Object.hasOwn(components,component)||category&&!Object.hasOwn(categories,category))return false;
    query=new URLSearchParams(state.scope);
    if(component)query.set('detail_component',component);else if(category)query.set('detail_category',category);
    page=1;
    $('revenue-composition-dialog-title').textContent=(components[component]?.[0]||categories[category]||'전체')+' 예약 매출 내역';
    $('revenue-composition-detail-scope').textContent=scopeText(state.scope);
    if(!detail.open){detailOpener=options.opener||document.activeElement;detail.showModal();}
    detail.scrollTop=0;loadDetails();return true;
  };
  function referenceNumber(value) {
    return ['number','string'].includes(typeof value)&&String(value).trim()!==''&&Number.isFinite(Number(value))?Number(value):null;
  }
  function referenceSource(row) {
    const label=esc(row.sourceLabel||'가격 출처');
    try {
      const url=new URL(row.sourceUrl);
      if(url.protocol==='https:'&&!url.username&&!url.password)return '<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+label+' ↗</a>';
    }catch(error){}
    return '<span>'+label+'</span>';
  }
  function foodCostReferencesMarkup(references) {
    const rows=Array.isArray(references)?references.filter(row=>row&&typeof row==='object'&&!Array.isArray(row)):[];
    if(!rows.length)return '';
    return '<h3 class="rcomp-policy-subtitle">음료 예상 원가·마진</h3><p class="small muted rcomp-reference-intro">아래 금액은 공개된 상품 가격을 기준으로 적용한 예상치이며 부가세를 포함합니다. 판매단가는 현재 확인한 예약의 비교 기준이며, 실제 이익은 각 예약에 저장된 판매금액으로 계산합니다. 적용 제품·규격과 가격 확인일을 함께 확인해주세요.</p><div class="rcomp-policy-table-wrap rcomp-reference-wrap"><table class="rcomp-policy-table rcomp-food-cost-table"><caption>음료 1병·1캔 기준 · 현재 견적 판매단가와 예상 원가 비교</caption><thead><tr><th scope="col">품목</th><th scope="col">적용 제품</th><th scope="col">예상 원가</th><th scope="col">현재 견적 판매단가</th><th scope="col">예상 마진</th><th scope="col">근거</th></tr></thead><tbody>'+rows.map(row=>{
      const cost=referenceNumber(row.unitCost),sale=referenceNumber(row.referenceSale),packPrice=referenceNumber(row.packPrice),packQuantity=referenceNumber(row.packQuantity);
      const pack=packPrice!=null&&packPrice>=0&&packQuantity!=null&&packQuantity>1,margin=cost!=null&&sale!=null?sale-cost:null;
      const approximate=value=>value==null?'확인 필요':(pack?'약 ':'')+won(value);
      const packNote=pack?'<small class="rcomp-reference-note">묶음 '+won(packPrice)+' ÷ '+packQuantity+'개로 계산합니다. 표시 단가는 원 단위 반올림입니다.</small>':'';
      return '<tr><th scope="row">'+esc(row.label||row.key||'음료')+'</th><td data-label="적용 제품"><div><strong class="rcomp-reference-product">'+esc(row.product||'제품 확인 필요')+'</strong>'+(row.unitLabel?'<small class="rcomp-reference-unit">'+esc(row.unitLabel)+'</small>':'')+'</div></td><td data-label="예상 원가"><strong class="rcomp-reference-value">'+approximate(cost)+'</strong></td><td data-label="현재 견적 판매단가"><span class="rcomp-reference-value">'+amount(sale)+'</span></td><td data-label="예상 마진"><strong class="rcomp-reference-value'+(margin!=null&&margin<0?' is-negative':'')+'">'+approximate(margin)+'</strong></td><td data-label="근거"><div class="rcomp-reference-source">'+referenceSource(row)+(row.observedAt?'<small class="rcomp-reference-note">가격 확인 '+esc(row.observedAt)+'</small>':'')+(row.estimateNote?'<small class="rcomp-reference-note">'+esc(row.estimateNote)+'</small>':'')+packNote+'</div></td></tr>';
    }).join('')+'</tbody></table></div>';
  }
  function openPolicy(opener) {
    if(!state)return;
    const p=state.report.policy||{},rules=p.rules||[];
    $('revenue-cost-policy-body').innerHTML='<p class="rcomp-policy-lead">'+esc(p.vatLabel||'부가세 포함 금액 기준')+'</p><p class="small muted">'+esc(p.scopeNote||'예약 매출에서 서비스 예상 원가를 차감합니다. 임대료·관리비·결제수수료 등 별도 운영비는 포함하지 않습니다.')+'</p><div class="rcomp-policy-table-wrap"><table class="rcomp-policy-table"><caption>서비스별 원가와 남는 마진의 적용 기준</caption><thead><tr><th scope="col">서비스</th><th scope="col">계산 기준</th><th scope="col">상태</th></tr></thead><tbody>'+rules.map(rule=>{
      const pending=rule.confirmed===false||rule.status==='pending'||/확인 필요|미정/.test(rule.description||'');
      return '<tr><th scope="row">'+esc(rule.label||components[rule.kind]?.[0]||rule.kind||'서비스')+'</th><td>'+esc(rule.description||'기준 확인 필요')+'</td><td><span class="rcomp-policy-state'+(pending?' is-pending':'')+'">'+(pending?'확인 필요':'적용 중')+'</span></td></tr>';
    }).join('')+'</tbody></table></div>'+foodCostReferencesMarkup(p.foodCostReferences)+((p.costQuestions||[]).length?'<div class="rcomp-policy-questions"><h3>확인이 필요한 원가</h3><ul>'+p.costQuestions.map(question=>'<li>'+esc(typeof question==='string'?question:question.message||question.description||question.label||'원가 확인 필요')+'</li>').join('')+'</ul></div>':'')+'<p class="rcomp-detail-note">1인당·1시간당 등 적용 단위와 부가세 포함·별도 표시를 함께 확인해주세요. 원가가 미정인 항목도 매출에는 포함하며, 미확인 원가를 0원으로 계산하지 않습니다.</p>'
      +((p.cocktailTable||[]).length?'<h3 class="rcomp-policy-subtitle">칵테일 패키지 기준 · 아래 표는 부가세 별도</h3><div class="rcomp-policy-table-wrap"><table class="rcomp-policy-table rcomp-cocktail-table"><thead><tr><th scope="col">잔 수</th><th scope="col">패키지 판매가</th><th scope="col">업체 공급가</th><th scope="col">출장·제조 청구액</th></tr></thead><tbody>'+p.cocktailTable.map(row=>'<tr><th scope="row">'+esc(row.cups)+'잔</th><td>'+amount(row.sale_price)+'</td><td>'+amount(row.vendor_supply)+'</td><td>'+amount(row.bartender_fee)+'</td></tr>').join('')+'</tbody></table></div>':'');
    if(!policy.open){policyOpener=opener||document.activeElement;policy.showModal();}policy.scrollTop=0;
  }
  X.renderRevenueComposition=function (report,inputScope={}) {
    const composition=report.composition;
    if(!composition){X.resetRevenueComposition();return;}
    const scope={from:String(inputScope.from||report.scope?.from||''),to:String(inputScope.to||report.scope?.to||''),space:String(inputScope.space||report.scope?.space||'')};
    if(state&&JSON.stringify(state.scope)!==JSON.stringify(scope)){if(detail.open)detail.close();if(policy.open)policy.close();}
    state={report,scope};panel.hidden=false;
    const rows=normalizedComponents(composition),categoryRows=new Map((composition.categories||[]).map(row=>[row.id,row]));
    const sum=(composition.categories||[]).reduce((total,row)=>total+Number(row.amount||0),0),matches=sum===Number(composition.total||0);
    panel.innerHTML='<section class="adm-card rcomp-card" aria-labelledby="revenue-composition-heading"><div class="rcomp-head"><div><h2 id="revenue-composition-heading">월별 매출 구성 · 예약금액 기준</h2><p class="tiny muted">상단 전체 예약금액과 같은 예약의 서비스별 금액입니다. 견적 전체 할인은 공간료에서 차감합니다.</p></div><button class="btn btn-light btn-sm" type="button" data-rcomp-policy>원가·마진 기준표</button></div><p class="tiny muted rcomp-scope">'+esc(scopeText(scope))+'</p><div class="rcomp-total"><div><span>서비스 구성 합계</span><strong>'+won(composition.total)+'</strong><small>확정·이용 완료 예약 '+Number(composition.bookingCount||0)+'건'+(composition.unpricedBookingCount?' · 금액 미정 '+Number(composition.unpricedBookingCount)+'건 별도':'')+'</small></div><button class="btn btn-light btn-sm" type="button" data-rcomp-all>전체 예약 내역</button></div><p class="rcomp-match'+(!matches?' is-warning':'')+'">'+(matches?'상단 전체 예약금액과 합계 일치':'서비스 구성 합계를 확인해야 합니다.')+'</p><div class="rcomp-categories">'+Object.entries(categories).filter(([id])=>id!=='unclassified'||composition.unclassifiedAmount>0).map(([id,label])=>{
      const row=categoryRows.get(id)||{};return '<button class="rcomp-category'+(id==='unclassified'?' is-unclassified':'')+'" type="button" data-rcomp-category="'+id+'" aria-haspopup="dialog" aria-controls="revenue-composition-dialog"><span>'+label+'</span><strong>'+won(row.amount)+'</strong><small>예약 '+Number(row.bookingCount||0)+'건 · 내역 보기 ›</small></button>';
    }).join('')+'</div>'+(composition.unclassifiedAmount?'<p class="rcomp-warning">구성을 확인하지 못한 '+won(composition.unclassifiedAmount)+'도 합계에 포함했습니다. 해당 내역에서 부족한 근거를 확인할 수 있습니다.</p>':'')+'<div class="rcomp-table-wrap"><table class="rcomp-components"><caption>월별 서비스 세부 구성 · 부가세 포함 · 미수납 금액 포함</caption><thead><tr><th scope="col">구분</th><th scope="col">세부 항목</th><th scope="col">예약 매출</th><th scope="col">예약 수</th></tr></thead><tbody>'+rows.map(row=>'<tr><td data-label="구분">'+esc(categories[row.category]||row.category)+'</td><td data-label="세부 항목"><button class="rcomp-component-button" type="button" data-rcomp-component="'+esc(row.id)+'" aria-haspopup="dialog" aria-controls="revenue-composition-dialog">'+esc(row.label)+'</button>'+componentDetails(row)+'</td><td class="rcomp-money" data-label="예약 매출">'+won(row.amount)+'</td><td class="rcomp-count" data-label="예약 수">'+Number(row.bookingCount||0)+'건</td></tr>').join('')+'</tbody></table></div>'+parkingMarkup(report.parking)+'<p class="tiny muted rcomp-footer-note">원가 계산 여부와 관계없이 확인된 판매금액을 집계합니다. 예약에 포함된 주차는 위 구성에, 별도 판매 주차권 등 예약 외 수납은 아래 수납 분석에 표시합니다.</p></section>';
  };
  X.resetRevenueComposition=function (message='') {
    sequence++;state=null;query=null;
    if(detail.open)detail.close();if(policy.open)policy.close();
    panel.hidden=!message;panel.innerHTML=message?'<p class="small muted rcomp-reset" role="status">'+esc(message)+'</p>':'';
  };
  panel.addEventListener('click',event=>{
    const target=event.target.closest('[data-rcomp-category],[data-rcomp-component],[data-rcomp-all],[data-rcomp-policy]');
    if(!target)return;
    if(target.hasAttribute('data-rcomp-policy'))openPolicy(target);
    else X.openRevenueCompositionDetails({category:target.dataset.rcompCategory||'',component:target.dataset.rcompComponent||'',opener:target});
  });
  $('revenue-composition-close').addEventListener('click',()=>detail.close());
  $('revenue-cost-policy-close').addEventListener('click',()=>policy.close());
  detail.addEventListener('cancel',event=>{event.preventDefault();detail.close();});
  policy.addEventListener('cancel',event=>{event.preventDefault();policy.close();});
  detail.addEventListener('close',()=>{sequence++;query=null;$('revenue-composition-detail-list').removeAttribute('aria-busy');if(detailOpener?.isConnected)detailOpener.focus({preventScroll:true});detailOpener=null;});
  policy.addEventListener('close',()=>{if(policyOpener?.isConnected)policyOpener.focus({preventScroll:true});policyOpener=null;});
  $('revenue-composition-retry').addEventListener('click',()=>{if(detail.open)loadDetails();});
  for(const [id,delta] of [['prev',-1],['next',1]])$('revenue-composition-'+id).addEventListener('click',()=>{
    if(detail.open&&query&&$('revenue-composition-detail-list').getAttribute('aria-busy')!=='true'&&!$('revenue-composition-'+id).disabled){page+=delta;detail.scrollTop=0;loadDetails();}
  });
})();
