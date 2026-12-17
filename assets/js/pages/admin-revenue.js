(function () {
  'use strict';
  const X = window.MEGASPOT_ADMIN;
  const $ = id => document.getElementById(id);
  const form = $('revenue-form'), report = $('revenue-report'), status = $('revenue-status');
  const dayList = $('revenue-daily'), detail = $('revenue-detail');
  const labels = {'megaspot-gundae':'건대 1호점','megaspot-gundae-2':'건대 2호점','food-only':'식음료 단독',unassigned:'공통·지점 미지정'};
  const columns = Object.keys(labels);
  const T = window.MEGASPOT_REVENUE_TAXONOMY;   // 매출 항목 이름은 공통 분류표 하나만 씁니다 (2026-12-17)
  const categoryLabels = T.groups;
  const componentLabels = Object.fromEntries(T.itemList().map(([id,label])=>[id,label]));
  const channelLabels = {spacecloud:'온라인 (스페이스클라우드)',payapp:'온라인 (페이앱)',toss_terminal:'현장 (토스 터미널)',bank_corporate:'법인계좌',bank_personal:'개인계좌',unknown:'미분류'};
  const colors = {spacecloud:'#447d6c',payapp:'#2454d8',toss_terminal:'#8a62cb',bank_corporate:'#d48a2d',bank_personal:'#c65b85',unknown:'#8c929b'};
  const won = n => Number(n||0).toLocaleString('ko-KR')+'원', esc = X.esc;
  let filters, selectedDay = '', page = 1, version = 0, trendVersion = 0, records = new Map();
  let editor = null, editorBusy = false, editorVersion = 0;
  const trendPreference='megaspot.admin.revenue.chart-view.v1';
  let trendMode='single',trendData=null,trendWidth=0;
  try {if(window.localStorage.getItem(trendPreference)==='grid')trendMode='grid';} catch(e) {}
  const dialog = $('revenue-classify-dialog');
  const bookingDialog=$('revenue-booking-dialog');
  const bookingViews={
    booked:{title:'전체 예약 목록',label:'전체 예약금액',note:'확정·이용 완료 예약입니다. 금액 미정 예약도 표시하며 합계에서는 제외합니다.'},
    received:{title:'수납 내역이 있는 예약',label:'수납 완료 금액',note:'일부 수납과 환불 내역이 있는 예약도 포함합니다. 수납 완료 금액은 완료된 환불을 뺀 금액입니다.'},
    balance:{title:'잔금이 남은 예약',label:'앞으로 받을 잔금',note:'잔금이 확정되어 남아 있는 예약입니다. 금액 미정·정산 확인이 필요한 예약은 잔금 합계에서 제외합니다.'}
  };
  let bookingSummary=null,bookingMetric='booked',bookingPage=1,bookingVersion=0,bookingQuery=null,bookingOpener=null;
  let bookingRows=new Map(),bookingDetailCode='',bookingDetailVersion=0,bookingDetailOpener=null,bookingListScroll=0,bookingListTitle='';
  let profitRefresh=true;

  function syncMonthDisplay() {
    const value=$('revenue-month-select').value;
    $('revenue-month-display').textContent=value?value.slice(0,4)+'년 '+Number(value.slice(5))+'월':'기간 직접 선택';
  }
  function month(value) {
    const current = value || new Date(Date.now()+9*3600e3).toISOString().slice(0,7);
    const [year,number] = current.split('-').map(Number);
    form.elements.from.value = current+'-01';
    form.elements.to.value = new Date(Date.UTC(year,number,0)).toISOString().slice(0,10);
    $('revenue-month-select').value = current;
    syncMonthDisplay();
    $('revenue-trend-year').value = year;
  }
  function money(n) { return '<td class="revenue-num'+(n<0?' revenue-refund':'')+'">'+won(n)+'</td>'; }
  function table(headers, rows, firstMoneyColumn=Infinity) {
    const body=rows.map(row=>{let column=0;return row.replace(/<td([^>]*)>([\s\S]*?)<\/td>/g,(_,attrs,value)=>'<td'+attrs+' data-label="'+esc(headers[column]||'')+'"><span class="revenue-cell-label" aria-hidden="true">'+esc(headers[column++]||'')+'</span><div class="revenue-cell-value">'+value+'</div></td>');});
    return '<table><thead><tr>'+headers.map((name,index)=>'<th scope="col"'+(index>=firstMoneyColumn?' class="revenue-num"':'')+'>'+name+'</th>').join('')+'</tr></thead><tbody>'+body.join('')+'</tbody></table>';
  }
  function renderUpcoming(items, space) {
    const branches = space ? [space] : columns.filter(key=>key!=='unassigned');
    $('revenue-upcoming-items').innerHTML = branches.map(key=>{
      const rows = items.filter(item=>item.branch===key);
      if(key==='unassigned') return '<p class="small muted mt-2">공통·지점 미지정에는 지점별 예정 예약이 없습니다.</p>';
      const content = rows.length ? table(['이용일','예약자·단체','수납 기록','예약 금액'],rows.map(row=>
        '<tr><td class="revenue-date">'+esc(row.day)+'</td><td>'+esc(row.customer_name)+'</td><td><button type="button" class="btn btn-light btn-sm" data-settlement-code="'+esc(row.booking_code)+'">'+esc(row.booking_code)+'</button></td>'+(row.amount==null?'<td class="revenue-num muted">금액 미정</td>':money(row.amount))+'</tr>'),3)
        : '<p class="small muted">해당 기간에 입금 확인 전인 예정 예약이 없습니다.</p>';
      return '<div class="mt-3"><h3>'+labels[key]+' · '+rows.length+'건</h3><div class="revenue-table-wrap">'+content+'</div></div>';
    }).join('');
  }
  function renderBreakdown(r) {
    const categories = r.categories || [], components = r.components || [], channels = r.channels || [];
    $('revenue-categories').innerHTML = categories.map(item=>'<button type="button" class="revenue-category'+(filters.get('category')===item.id?' on':'')+'" data-revenue-category="'+esc(item.id)+'" aria-haspopup="dialog" aria-controls="revenue-services-dialog"><span>'+esc(categoryLabels[item.id]||item.label)+'</span><strong>'+won(item.net)+'</strong><small>수납 '+won(item.received)+'<br>환불 '+won(item.refunded)+'<br>내역 보기 ›</small></button>').join('');
    const active = components.filter(item=>item.received||item.refunded);
    $('revenue-components').innerHTML = active.length ? table(['구분','세부 항목','수납액','환불액','순매출'],active.map(item=>'<tr><td>'+esc(categoryLabels[item.category]||item.category)+'</td><td><button type="button" class="revenue-text-button" data-revenue-component="'+esc(item.id)+'" data-category="'+esc(item.category)+'">'+esc(componentLabels[item.id]||item.label)+'</button></td>'+money(item.received)+money(item.refunded)+money(item.net)+'</tr>'),2) : '<p class="small muted">선택한 조건에 해당하는 매출 구성이 없습니다.</p>';
    const ranked = channels.slice().sort((a,b)=>b.received-a.received);
    const gross = ranked.reduce((sum,item)=>sum+item.received,0);
    const share = item => gross ? item.received/gross*100 : 0;
    $('revenue-channel-shares').innerHTML = (gross ? '<div class="revenue-share-bar" aria-hidden="true">'+ranked.filter(item=>item.received>0).map(item=>'<span style="width:'+share(item)+'%;background:'+(colors[item.id]||colors.unknown)+'"></span>').join('')+'</div>' : '<p class="small muted mt-2">해당 기간에 수납 내역이 없습니다.</p>')
      +'<div class="revenue-channel-list">'+ranked.map(item=>'<div class="revenue-channel-row"><div class="revenue-channel-name"><i style="background:'+(colors[item.id]||colors.unknown)+'" aria-hidden="true"></i><span>'+esc(channelLabels[item.id]||item.label)+'</span><b>'+share(item).toFixed(1)+'%</b></div><div class="revenue-channel-amount"><span>수납 '+won(item.received)+'</span><span>환불 '+won(item.refunded)+'</span></div>'+(item.accounts||[]).filter(account=>account.received||account.refunded).map(account=>'<div class="revenue-account-row"><span>'+esc(account.account||'계좌·사업자 미지정')+'</span><span>순매출 '+won(account.net)+'</span></div>').join('')+'</div>').join('')+'</div>';
  }
  // 매출 점검 (2026-12-17): 서버가 찾은 빈틈을 보여 주고, 고칠 곳(수납 창·분류 창·거래 내역)으로 바로 보냅니다.
  const checkRecords = new Map();
  const checkFilters = {channel_unknown:['channel','unknown','결제 채널 미분류 거래만 보기'],component_unclassified:['category','unclassified','구성 미분류 거래만 보기']};
  let scrollToDetail = false;
  function checkTable(check) {
    const rows=check.rows||[];
    if(!rows.length)return '';
    const more=check.more?'<p class="tiny muted">외 '+check.more+'건은 목록에서 생략했습니다.</p>':'';
    if(rows[0].movement_id===undefined) {
      return '<div class="revenue-table-wrap">'+table(['예약','고객·단체','이용일','지점','금액'],rows.map(row=>
        '<tr><td><button type="button" class="btn btn-light btn-sm" data-settlement-code="'+esc(row.booking_code)+'" aria-label="예약 '+esc(row.booking_code)+' 수납·환불 내역">'+esc(row.booking_code)+'</button></td><td>'+esc(row.customer_name||'이름 없음')+'</td><td class="revenue-date">'+esc(row.date||'')+(row.to?' ~ '+esc(row.to):'')+'</td><td>'+esc(labels[row.space_id]||labels.unassigned)+'</td>'+(row.amount==null?'<td class="revenue-num muted">—</td>':money(row.amount))+'</tr>'),4)+'</div>'+more;
    }
    return '<div class="revenue-table-wrap">'+table(['날짜','내용','예약·문의','금액','분류'],rows.map(row=>{
      if(row.channel)checkRecords.set(row.movement_id,row);
      const link=row.booking_code?'<button type="button" class="btn btn-light btn-sm" data-settlement-code="'+esc(row.booking_code)+'" aria-label="예약 '+esc(row.booking_code)+' 수납·환불 내역">'+esc(row.booking_code)+'</button>':row.inquiry_ref?'<span class="tiny">문의 '+esc(row.inquiry_ref)+'</span>':'<span class="tiny muted">연결 없음</span>';
      const amount=row.kind==='refund'?-row.amount:row.amount;
      return '<tr><td class="revenue-date">'+esc(row.day||'날짜 미상')+'</td><td>'+esc(row.title||'')+(row.ref?'<span class="tiny muted revenue-ref">'+esc(row.ref)+'</span>':'')+(row.inquiry_ref&&row.booking_code?'<span class="tiny muted revenue-ref">문의 '+esc(row.inquiry_ref)+'</span>':'')+'</td><td>'+link+'</td>'+money(amount)+'<td>'+(row.channel?'<button type="button" class="btn btn-light btn-sm" data-revenue-classify="'+esc(row.movement_id)+'">분류</button>':'<span class="tiny muted">—</span>')+'</td></tr>';
    }),3)+'</div>'+more;
  }
  function checkFigure(check) {
    const parts=[];
    if(check.id==='reconcile')return check.count?'<b class="revenue-refund">'+won(check.amount)+' 차이</b>':'';
    if(check.count)parts.push(check.count.toLocaleString('ko-KR')+'건');
    if(check.count&&check.amount)parts.push(won(check.amount));
    return parts.length?'<b>'+parts.join(' · ')+'</b>':'';
  }
  function renderReconcile(rec,basis) {
    const box=$('revenue-reconcile');
    if(!rec){box.innerHTML=basis==='processed'?'<p class="tiny muted revenue-reconcile-note">집계 기준이 실제 처리일이라 예약 기준 수납과 맞춰 보지 않습니다. 수납 내역 분석의 집계 기준을 이용일로 바꾸면 보입니다.</p>':'';return;}
    const line=(label,value,cls='')=>'<tr class="'+cls+'"><th scope="row">'+label+'</th>'+money(value)+'</tr>';
    const outside=(rec.outside||[]).filter(row=>row.count||row.net);
    box.innerHTML='<details class="revenue-reconcile"'+(rec.difference?' open':'')+'><summary>위 카드의 수납 완료 금액과 아래 수납 내역 합계 맞춰 보기</summary><table class="revenue-reconcile-table"><tbody>'
      +line('예약 기준 수납 완료 금액 (위 카드)',rec.bookingNet)
      +outside.map(row=>line('+ '+esc(row.label)+' · '+row.count+'건',row.net)).join('')
      +(rec.difference?line('− 맞지 않는 금액 (확인 필요)',rec.difference,'is-warn'):'')
      +line('= 수납 내역 분석 합계 (아래)',rec.receiptNet,'is-total')
      +'</tbody></table><p class="tiny muted">카드는 이 기간에 이용하는 확정·이용 완료 예약이 받은 돈만 셉니다. 수납 내역 분석은 예약이 아닌 거래(주차권, 확정 전 문의 단계 수납, 취소된 예약의 수납·환불)까지 모두 셉니다.</p></details>';
  }
  function renderChecks(data) {
    const section=$('revenue-checks');checkRecords.clear();
    if(!data) {
      // 채널·구분·항목·수단으로 거른 숫자로는 빠진 기록을 판단할 수 없어 서버가 점검을 만들지 않습니다.
      const filtered=['channel','category','component','method'].some(key=>filters.get(key));
      section.hidden=!filtered;
      $('revenue-checks-badge').textContent='';$('revenue-checks-badge').className='revenue-checks-badge';
      $('revenue-checks-list').innerHTML=filtered?'<p class="tiny muted">수납 내역 분석을 거르는 중이라 점검을 쉬고 있습니다. [전체 보기]로 거르기를 풀면 다시 보입니다.</p>':'';
      $('revenue-reconcile').innerHTML='';
      return;
    }
    section.hidden=false;
    const checks=data.checks||[],warn=checks.filter(row=>row.level==='warn'),info=checks.filter(row=>row.level==='info'),ok=checks.filter(row=>row.level==='ok');
    const badge=$('revenue-checks-badge');
    badge.textContent=warn.length?'확인할 것 '+warn.length+'가지':'이상 없음';
    badge.className='revenue-checks-badge '+(warn.length?'is-warn':'is-ok');
    const item=check=>{
      const filter=checkFilters[check.id];
      const action=check.level==='warn'&&filter?'<button type="button" class="btn btn-light btn-sm" data-revenue-check-filter="'+check.id+'">'+filter[2]+'</button>':'';
      return '<details class="revenue-check is-'+check.level+'"'+(check.level==='warn'&&warn.length<=2?' open':'')+'><summary><span class="revenue-check-dot" aria-hidden="true"></span><span class="revenue-check-title">'+esc(check.title)+'</span>'+checkFigure(check)+'</summary><div class="revenue-check-body"><p class="small">'+esc(check.note||'')+'</p>'+action+checkTable(check)+'</div></details>';
    };
    $('revenue-checks-list').innerHTML=(warn.length?warn.map(item).join(''):'<p class="revenue-checks-clear">이 기간 매출 기록에서 고칠 곳을 찾지 못했습니다.</p>')
      +info.map(item).join('')
      +(ok.length?'<details class="revenue-checks-ok"><summary>이상 없는 항목 '+ok.length+'가지</summary><ul>'+ok.map(row=>'<li>'+esc(row.title)+'</li>').join('')+'</ul></details>':'');
    renderReconcile(data.reconciliation,data.basis);
  }
  // 거래 내역 CSV: 지금 조건(기간·지점·기준·구분·채널·수단·날짜)의 거래 전체를 받습니다. 엑셀에서 열 수 있게 UTF-8 BOM을 붙입니다.
  async function downloadCsv() {
    const button=$('revenue-csv');if(button.disabled)return;
    const q=new URLSearchParams(filters);q.set('export','1');if(selectedDay)q.set('day',selectedDay);
    button.disabled=true;const label=button.textContent;button.textContent='준비 중…';
    try {
      const r=await X.A('/revenue?'+q);
      if(!r.items.length){status.textContent='내려받을 거래가 없습니다.';return;}
      const processed=r.basis==='processed',groups=Object.keys(T.groups);
      const head=['집계일('+(processed?'처리일':'이용일')+' 기준)','이용일','처리일','처리일 확인','지점','구분','기록 방식','거래·주문번호','예약번호','내용','결제 수단','결제 채널','계좌','금액(환불은 -)',...groups.map(id=>T.groups[id]),'세부 구성','배분 기준','연속 대관 몫'];
      const cell=v=>{v=v==null?'':typeof v==='string'&&/^(?:\s*[=+\-@]|[\t\r\n])/.test(v)?"'"+v:String(v);return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
      const lines=[head.join(',')].concat(r.items.map(row=>{
        const sign=row.kind==='refund'?-1:1,byGroup=Object.fromEntries(groups.map(id=>[id,0]));
        for(const part of row.components||[])byGroup[part.category in byGroup?part.category:'unclassified']+=sign*part.amount;
        return [processed?row.processing_day:row.event_date,row.event_date,row.processing_day,row.processing_estimated?'기록일로 대신':'처리일',labels[row.branch]||labels.unassigned,
          row.kind==='refund'?'환불':'수납',row.source==='manual'?'수기 기록':'온라인',row.source==='manual'?'':row.ref,row.booking_code||'',row.title,row.method,
          channelLabels[row.channel]||row.channel,row.account,sign*row.amount,...groups.map(id=>byGroup[id]),
          (row.components||[]).map(part=>(componentLabels[part.id]||part.label)+' '+part.amount).join(' / '),row.allocation_basis,
          row.split?row.split.index+'/'+row.split.days+'일 (전체 '+row.split.movement_amount+')':''].map(cell).join(',');
      }));
      const blob=new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');
      a.href=URL.createObjectURL(blob);a.download='메가스팟_매출거래_'+(processed?'처리일':'이용일')+'_'+r.from+'_'+r.to+(selectedDay?'_'+selectedDay:'')+'.csv';
      document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
      if(r.truncated)status.textContent='거래가 너무 많아 앞의 '+r.items.length.toLocaleString('ko-KR')+'건만 내려받았습니다. 기간을 나눠 받아 주세요.';
    }catch(e){if(!X.guard(e))status.textContent=e.message||'CSV를 만들지 못했습니다.';}
    finally{button.disabled=false;button.textContent=label;}
  }
  function renderBookingSummary(summary) {
    bookingSummary=summary||null;
    const section=$('revenue-booking-summary');
    section.hidden=!summary;
    if(!summary)return;
    const allUnpriced=summary.bookingCount>0&&summary.amountUnknownCount===summary.bookingCount;
    const allBalancesUnknown=summary.bookingCount>0&&summary.balanceUnknownCount===summary.bookingCount;
    const booked=allUnpriced?'금액 미정':won(summary.booked);
    const balance=allBalancesUnknown?'확인 필요':won(summary.balance);
    const scope=summary.scope||{};
    $('revenue-booking-scope').textContent=(scope.from||filters.get('from'))+' ~ '+(scope.to||filters.get('to'))+' · '+(labels[scope.space]||'전체 지점')+' · 이용일 기준 · 확정·이용 완료 예약 · 보증금 제외';
    $('revenue-booking-cards').innerHTML=[
      ['booked','전체 예약금액',booked,'예약 '+summary.bookingCount+'건'+(summary.amountUnknownCount?' · 금액 미정 '+summary.amountUnknownCount+'건 별도':'')],
      ['received','수납 완료 금액',won(summary.netReceived),'누적 수납 '+won(summary.received)+' · 환불 '+won(summary.refunded)],
      ['balance','앞으로 받을 잔금',balance,'잔금이 남은 예약 '+summary.balanceCount+'건'+(summary.balanceUnknownCount?' · 확인 필요 '+summary.balanceUnknownCount+'건 별도':'')]
    ].map(([id,label,value,note])=>'<button type="button" class="revenue-booking-card revenue-booking-'+id+'" data-revenue-booking-metric="'+id+'" aria-haspopup="dialog" aria-controls="revenue-booking-dialog" aria-label="'+label+' '+value+' · 예약 목록 보기"><span class="revenue-booking-card-title">'+label+'<small aria-hidden="true">예약 목록 ›</small></span><strong'+(id==='received'&&summary.netReceived<0?' class="revenue-refund"':'')+'>'+value+'</strong><span>'+note+'</span></button>').join('');
    const notes=[];
    if(summary.amountUnknownCount)notes.push('금액 미정 '+summary.amountUnknownCount+'건은 예약금액·잔금 합계에서 제외합니다.');
    const review=Math.max(0,summary.balanceUnknownCount-summary.amountUnknownCount);
    if(review)notes.push('정산 확인이 필요한 '+review+'건은 잔금 계산을 보류합니다.');
    if(summary.excessPaid)notes.push('초과 수납 '+won(summary.excessPaid)+' ('+summary.excessPaidCount+'건)은 다른 예약의 잔금에서 빼지 않습니다.');
    if(summary.overRefunded)notes.push('수납보다 환불이 '+won(summary.overRefunded)+' 많아 기록 확인이 필요합니다.');
    $('revenue-booking-status').textContent=notes.join(' ');
    $('revenue-booking-status').hidden=!notes.length;
  }
  function bookingHours(row) {
    if(row.food_event)return [row.food_event.start,row.food_event.end].filter(Boolean).join(' ~ ');
    const hour=value=>{const minutes=Math.round(Number(value)*60);return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');};
    return row.start_h!=null&&row.end_h!=null?hour(row.start_h)+' ~ '+hour(row.end_h):row.slot||'';
  }
  function renderBookingList(r) {
    bookingRows=new Map(r.items.map(row=>[row.booking_code,row]));
    const s=r.summary,total=r.total,view=bookingViews[bookingMetric],allUnknown=s.bookingCount>0&&s.amountUnknownCount===s.bookingCount;
    const amount=bookingMetric==='booked'&&allUnknown?'금액 미정':bookingMetric==='balance'&&s.bookingCount>0&&s.balanceUnknownCount===s.bookingCount?'확인 필요':won(total.amount);
    $('revenue-booking-list-total').textContent=total.count.toLocaleString('ko-KR')+'건 · '+view.label+' '+amount;
    const notes=[view.note];
    if(total.unknownCount)notes.push((bookingMetric==='booked'?'금액 미정 ':'잔금 확인 필요 ')+total.unknownCount+'건은 합계에서 제외합니다.');
    if(s.excessPaid)notes.push('초과 수납 '+won(s.excessPaid)+'은 다른 예약의 잔금과 상계하지 않습니다.');
    $('revenue-booking-list-note').textContent=notes.join(' ');
    $('revenue-booking-list').innerHTML=r.items.length?'<ul class="revenue-booking-list">'+r.items.map(row=>{
      const warning=[row.review_required?'정산 확인 필요':'',row.excessPaid?'초과 수납 '+won(row.excessPaid):'',row.overRefunded?'초과 환불 '+won(row.overRefunded):''].filter(Boolean).join(' · ');
      return '<li data-booking-code="'+esc(row.booking_code)+'"><button type="button" class="revenue-booking-row" data-revenue-booking-detail="'+esc(row.booking_code)+'" aria-label="'+esc(row.customer_name||'예약자 미지정')+' · '+esc((row.multiday_to&&row.multiday_to>row.date?row.date+' ~ '+row.multiday_to:row.date))+' · '+esc(row.booking_code)+' 예약 상세 보기"><span class="revenue-booking-identity"><strong>'+esc(row.customer_name||'예약자 미지정')+'<small class="revenue-booking-open-label" aria-hidden="true">상세 보기 ›</small></strong><span>'+esc((row.multiday_to&&row.multiday_to>row.date?row.date+' ~ '+row.multiday_to:row.date))+' '+esc(bookingHours(row))+' · '+esc(labels[row.space_id]||labels.unassigned)+'</span>'+(row.period_share?'<small>연속 대관 '+row.period_share.days+'일 중 이 기간 '+row.period_share.in_range+'일 몫</small>':'')+'<small>'+esc(row.booking_code)+' · '+(row.status==='completed'?'이용 완료':'예약 확정')+'</small>'+(warning?'<small class="revenue-refund">'+esc(warning)+'</small>':'')+'</span><span class="revenue-booking-row-amounts">'+[['booked','예약금액',row.amount],['received','수납 완료',row.netReceived],['balance','남은 잔금',row.balance]].map(([id,label,value])=>'<span'+(id===bookingMetric?' class="revenue-booking-active-amount"':'')+'><span class="revenue-booking-amount-label">'+label+'</span><strong class="revenue-booking-amount'+(value<0?' revenue-refund':'')+'">'+(value==null?(id==='booked'?'금액 미정':'확인 필요'):won(value))+'</strong></span>').join('')+'</span></button></li>';
    }).join('')+'</ul>':'<p class="small muted revenue-booking-empty">'+(bookingMetric==='balance'?'잔금이 확정되어 남아 있는 예약이 없습니다.':bookingMetric==='received'?'수납·환불 내역이 있는 예약이 없습니다.':'해당 기간·지점에 포함된 예약이 없습니다.')+'</p>';
    const pages=Math.max(1,Math.ceil(r.detailCount/r.pageSize));
    $('revenue-booking-list-pagination').hidden=pages<=1;
    $('revenue-booking-list-prev').disabled=r.page<=1;
    $('revenue-booking-list-next').disabled=r.page>=pages;
    $('revenue-booking-list-page').textContent=r.page+' / '+pages;
  }
  function detailFields(items) {
    return '<dl class="revenue-booking-detail-fields">'+items.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value==null||value===''?'—':value)+'</dd></div>').join('')+'</dl>';
  }
  function renderBookingDetail(r) {
    const b=r.booking,s=r.settlement,inq=r.inquiry,q=r.quote;
    $('revenue-booking-list-title').textContent='예약 상세 · '+(b.customer_name||b.booking_code);
    const amounts=[['전체 예약금액',s.amount],['수납 완료 금액',s.netReceived],['앞으로 받을 잔금',s.balance]];
    let html='<section class="revenue-booking-detail-section"><h3>예약 정보</h3>'+detailFields([
      ['예약번호',b.booking_code],['상태',({confirmed:'예약 확정',completed:'이용 완료',cancelled:'취소',payment_review:'일정 확인 필요'})[b.status]||b.status],
      ['예약자',b.customer_name],b.space_id==='food-only'?['행사 장소',b.food_event?.location]:['지점',labels[b.space_id]||labels.unassigned],['이용일',b.date],['이용시간',bookingHours(b)],['이용 인원',b.headcount==null?'미정':b.headcount+'명'],
      ['연락처',b.phone],['추가 연락처',b.phone2],['단체명',inq?.org],['이메일',inq?.email],['연결 문의',b.inquiry_ref||'연결된 문의 없음']
    ])+'</section><section class="revenue-booking-detail-section"><h3>예약금액·수납·잔금</h3><div class="revenue-booking-detail-money">'+amounts.map(([label,value])=>'<div><span>'+label+'</span><strong'+(value<0?' class="revenue-refund"':'')+'>'+(value==null?(label==='전체 예약금액'?'금액 미정':'확인 필요'):won(value))+'</strong></div>').join('')+'</div><p class="tiny muted">누적 수납 '+won(s.received)+' · 완료 환불 '+won(s.refunded)+' · 반환 보증금 별도</p>';
    const warnings=[s.review_required?'정산 기록 확인이 필요합니다.':'',s.excessPaid?'초과 수납 '+won(s.excessPaid):'',s.overRefunded?'초과 환불 '+won(s.overRefunded):''].filter(Boolean);
    if(warnings.length)html+='<p class="small revenue-refund">'+esc(warnings.join(' · '))+'</p>';
    html+='</section>';
    const selections=[...(inq?.needs||[]),...(inq?.options||[])];
    if(inq?.purpose||selections.length)html+='<section class="revenue-booking-detail-section"><h3>연결 문의의 행사·선택 옵션</h3>'+detailFields([['행사 목적',inq?.purpose],['선택 항목',selections.join(' · ')]])+'</section>';
    if(r.services?.length)html+='<section class="revenue-booking-detail-section"><h3>식음료 서비스</h3>'+r.services.map(service=>'<div class="revenue-booking-service"><strong>'+esc(service.label)+'</strong><span>'+esc([service.status,service.summary].filter(Boolean).join(' · '))+'</span>'+(service.amount==null?'': '<b>'+won(service.amount)+'</b>')+'</div>').join('')+'</section>';
    html+='<section class="revenue-booking-detail-section"><h3>저장된 견적 구성</h3>';
    if(q){
      html+='<p class="small muted">'+esc(q.quote_no)+' · '+esc(q.created_at||'')+'</p><div class="revenue-table-wrap">'+table(['항목','저장 금액'],[...(q.lines||[]),...(q.extras||[])].map(line=>'<tr><td>'+esc(line.label)+'</td>'+(line.amount==null?'<td class="revenue-num muted">금액 미정</td>':money(line.amount))+'</tr>'),1)+'</div><p class="small">저장 견적 합계 '+(q.total==null?'금액 미정':won(q.total))+(q.discount?' · 할인 '+won(q.discount):'')+'</p><p class="tiny muted">저장 당시의 견적입니다. 위 예약금액·수납액과 다를 수 있습니다.</p>';
    }else html+='<p class="small muted">이 예약에 대응하는 저장 견적이 없습니다.</p>';
    if(inq?.estimate)html+='<details><summary>문의에 저장된 요금 계산 내역</summary><pre class="revenue-booking-detail-text">'+esc(inq.estimate)+'</pre></details>';
    html+='</section>';
    for(const [title,text] of [['예약 메모',b.memo],['문의 내용',inq?.message],['문의 운영 메모',inq?.memo]])if(text)html+='<section class="revenue-booking-detail-section"><h3>'+title+'</h3><p class="revenue-booking-detail-text">'+esc(text)+'</p></section>';
    $('revenue-booking-detail-body').innerHTML=html;
  }
  async function loadBookingDetail() {
    const request=++bookingDetailVersion,code=bookingDetailCode;
    $('revenue-booking-detail-status').textContent='예약 상세를 불러오는 중입니다.';$('revenue-booking-detail-body').innerHTML='';$('revenue-booking-detail-retry').hidden=true;
    $('revenue-booking-detail-body').setAttribute('aria-busy','true');
    try {
      const r=await X.A('/revenue/bookings/'+encodeURIComponent(code)+'?'+bookingQuery);
      if(request!==bookingDetailVersion||!bookingDialog.open||bookingDetailCode!==code)return;
      renderBookingDetail(r);$('revenue-booking-detail-status').textContent='';
    }catch(e){if(request===bookingDetailVersion&&bookingDialog.open&&bookingDetailCode===code&&!X.guard(e)){$('revenue-booking-detail-status').textContent=e.message||'예약 상세를 불러오지 못했습니다.';$('revenue-booking-detail-retry').hidden=false;}}
    finally{if(request===bookingDetailVersion)$('revenue-booking-detail-body').removeAttribute('aria-busy');}
  }
  function openBookingDetail(code,opener) {
    if(!bookingDialog.open||!bookingRows.has(code))return;
    bookingListScroll=bookingDialog.scrollTop;bookingListTitle=$('revenue-booking-list-title').textContent;bookingDetailOpener=opener;bookingDetailCode=code;
    $('revenue-booking-list-pane').hidden=true;$('revenue-booking-detail-pane').hidden=false;$('revenue-booking-detail-back').hidden=false;
    $('revenue-booking-list-title').textContent='예약 상세 · '+code;bookingDialog.scrollTop=0;$('revenue-booking-detail-back').focus();loadBookingDetail();
  }
  function backBookingList() {
    if(!bookingDetailCode)return;
    bookingDetailVersion++;bookingDetailCode='';$('revenue-booking-detail-body').removeAttribute('aria-busy');
    $('revenue-booking-detail-pane').hidden=true;$('revenue-booking-list-pane').hidden=false;$('revenue-booking-detail-back').hidden=true;$('revenue-booking-list-title').textContent=bookingListTitle;
    if(bookingDetailOpener?.isConnected)bookingDetailOpener.focus({preventScroll:true});bookingDialog.scrollTop=bookingListScroll;bookingDetailOpener=null;
  }
  async function loadBookingList() {
    const request=++bookingVersion,q=new URLSearchParams(bookingQuery),view=bookingViews[bookingMetric];
    q.set('metric',bookingMetric);q.set('page',bookingPage);
    $('revenue-booking-list-title').textContent=view.title;
    $('revenue-booking-list-scope').textContent=q.get('from')+' ~ '+q.get('to')+' · '+(labels[q.get('space')]||'전체 지점')+' · 이용일 기준 · 보증금 제외';
    for(const metric of Object.keys(bookingViews))$('revenue-booking-tab-'+metric).setAttribute('aria-pressed',String(metric===bookingMetric));
    $('revenue-booking-list-status').textContent='예약 목록을 불러오는 중입니다.';
    $('revenue-booking-list-total').textContent='';$('revenue-booking-list-note').textContent='';$('revenue-booking-list').innerHTML='';
    $('revenue-booking-list').setAttribute('aria-busy','true');$('revenue-booking-list-retry').hidden=true;$('revenue-booking-list-pagination').hidden=true;
    try {
      const r=await X.A('/revenue/bookings?'+q);
      if(request!==bookingVersion||!bookingDialog.open)return;
      const last=Math.max(1,Math.ceil(r.detailCount/r.pageSize));
      if(bookingPage>last){bookingPage=last;return loadBookingList();}
      renderBookingList(r);$('revenue-booking-list-status').textContent='';
    } catch(e) {
      if(request===bookingVersion&&bookingDialog.open&&!X.guard(e)){$('revenue-booking-list-status').textContent=e.message||'예약 목록을 불러오지 못했습니다.';$('revenue-booking-list-retry').hidden=false;}
    } finally {if(request===bookingVersion)$('revenue-booking-list').removeAttribute('aria-busy');}
  }
  function openBookingList(metric,opener) {
    if(!bookingViews[metric]||!bookingSummary)return;
    if(bookingDetailCode)backBookingList();
    if(!bookingDialog.open){
      const scope=bookingSummary.scope||{};
      bookingQuery=new URLSearchParams({from:scope.from||filters.get('from'),to:scope.to||filters.get('to'),space:scope.space??filters.get('space')??''});
      bookingOpener=opener;bookingDialog.showModal();
    }
    bookingMetric=metric;bookingPage=1;loadBookingList();
  }
  function bookingMetricClick(e) {const button=e.target.closest('[data-revenue-booking-metric]');if(button)openBookingList(button.dataset.revenueBookingMetric,button);}
  $('revenue-booking-cards').addEventListener('click',bookingMetricClick);
  bookingDialog.addEventListener('click',bookingMetricClick);
  $('revenue-booking-list-close').addEventListener('click',()=>bookingDialog.close());
  bookingDialog.addEventListener('close',()=>{if(bookingDetailCode)backBookingList();bookingDetailVersion++;bookingVersion++;bookingQuery=null;if(bookingOpener?.isConnected)bookingOpener.focus();bookingOpener=null;});
  $('revenue-booking-list').addEventListener('click',e=>{const button=e.target.closest('[data-revenue-booking-detail]');if(button)openBookingDetail(button.dataset.revenueBookingDetail,button);});
  $('revenue-booking-detail-back').addEventListener('click',backBookingList);
  $('revenue-booking-detail-retry').addEventListener('click',()=>{if(bookingDialog.open&&bookingDetailCode)loadBookingDetail();});
  bookingDialog.addEventListener('cancel',e=>{if(bookingDetailCode){e.preventDefault();backBookingList();}});
  $('revenue-booking-list-retry').addEventListener('click',()=>{if(bookingDialog.open)loadBookingList();});
  for(const [id,delta] of [['prev',-1],['next',1]])$('revenue-booking-list-'+id).addEventListener('click',()=>{if(bookingDialog.open&&$('revenue-booking-list').getAttribute('aria-busy')!=='true'&&!$('revenue-booking-list-'+id).disabled){bookingPage+=delta;loadBookingList();}});
  function render(r) {
    renderBookingSummary(r.bookingSummary);
    renderChecks(r.checks||null);
    if(r.bookingSummary){
      const scope=r.bookingSummary.scope||{};
      X.revenueProfitScope={from:scope.from||filters.get('from'),to:scope.to||filters.get('to'),space:scope.space??filters.get('space')??''};
      if(X.loadRevenueProfit){X.loadRevenueProfit(X.revenueProfitScope,{force:profitRefresh});profitRefresh=false;}
    }
    const filtered = filters.get('space'), shownBranches = filtered ? [] : columns.filter(key=>r.branches[key]);
    const processed=filters.get('basis')==='processed',dateLabel=processed?'처리일':'이용일';
    const cards = [[filtered ? labels[filtered] : '전체 합계',r.total],...shownBranches.map(key=>[labels[key],r.branches[key]])];
    $('revenue-totals').innerHTML = cards.map(([name,t])=>'<div class="adm-card revenue-total"><h2>'+name+'</h2><dl><dt>수납액</dt><dd>'+won(t.received)+'</dd><dt>환불액</dt><dd>'+won(t.refunded)+'</dd><dt>순매출</dt><dd class="'+(t.net<0?'revenue-refund':'')+'">'+won(t.net)+'</dd></dl></div>').join('');
    renderBreakdown(r);
    renderUpcoming(r.upcoming || [],filtered);
    $('revenue-upcoming').hidden = !!(filters.get('channel')||filters.get('category')||filters.get('component')||filters.get('method'));
    dayList.innerHTML = r.daily.length ? table([dateLabel,'수납액','환불액','순매출',...shownBranches.map(key=>labels[key])],r.daily.map(d=>'<tr><td class="revenue-date"><button type="button" class="btn btn-light btn-sm" data-revenue-day="'+esc(d.day)+'" aria-pressed="'+(selectedDay===d.day)+'">'+esc(d.day)+'</button></td>'+money(d.received)+money(d.refunded)+money(d.net)+shownBranches.map(key=>money(d.branches[key]?.net||0)).join('')+'</tr>'),1) : '<p class="small muted">선택한 조건에 해당하는 매출 기록이 없습니다.</p>';
    $('revenue-clear-day').hidden = !selectedDay;
    $('revenue-clear-component').hidden = !filters.get('component');
    $('revenue-detail-label').textContent = (selectedDay ? selectedDay+' · ' : '조회 기간 전체 · ')+r.detailCount.toLocaleString('ko-KR')+'건';
    records = new Map(r.items.map(row=>[row.movement_id||row.id,row]));
    $('revenue-items').innerHTML = r.items.length ? table([dateLabel,'지점','거래·참조번호','매출 구성','결제 채널·계좌','구분','금액','분류'],r.items.map(row=>{
      const refund = row.kind==='refund', manual = row.source==='manual';
      const kind = (manual?'수기 ':'온라인 ')+(refund?'환불':manual?'수납':'결제');
      const booking = row.booking_code ? '<button type="button" class="btn btn-light btn-sm" data-settlement-code="'+esc(row.booking_code)+'" aria-label="예약 '+esc(row.booking_code)+' 수납·환불 내역">'+esc(row.booking_code)+'</button>' : '';
      const components = (row.components||[]).map(item=>esc(componentLabels[item.id]||item.label)+' '+won(item.amount)).join('<br>');
      const date=processed?row.processing_day:row.event_date;
      const secondaryDate=processed?(row.event_date?'이용일 '+row.event_date:'이용일 미정'):
        (row.processing_day?(row.processing_estimated?'기록일 ':'처리일 ')+row.processing_day:'기록 '+(row.recorded_day||'날짜 미상'))+
        (row.split?' · 연속 대관 '+row.split.index+'/'+row.split.days+'일 몫 (전체 '+won(row.split.movement_amount)+')':'');
      const paymentDetails=[row.method,row.account].filter(Boolean).join(' · ');
      return '<tr><td class="revenue-date">'+esc(date||'날짜 미상')+(processed&&row.processing_estimated?'<span class="tiny muted revenue-ref">기록일 기준</span>':'')+'<span class="tiny muted revenue-ref">'+esc(secondaryDate)+'</span></td><td>'+labels[row.branch]+'</td><td>'+esc(row.title)+'<span class="tiny muted revenue-ref">'+(manual?'':esc(row.ref)+' ')+booking+'</span></td><td>'+components+'<span class="tiny muted revenue-ref">'+esc(row.allocation_basis||'')+'</span></td><td>'+esc(channelLabels[row.channel]||'미분류')+'<span class="tiny muted revenue-ref">'+esc(paymentDetails)+'</span></td><td>'+kind+'</td>'+money(refund ? -row.amount : row.amount)+'<td><button type="button" class="btn btn-light btn-sm" data-revenue-classify="'+esc(row.movement_id||row.id)+'">분류</button></td></tr>';
    })) : '<p class="small muted">표시할 거래가 없습니다.</p>';
    const pages = Math.max(1,Math.ceil(r.detailCount/r.pageSize));
    $('revenue-pagination').hidden = pages<=1;
    $('revenue-prev').disabled = r.page<=1;
    $('revenue-next').disabled = r.page>=pages;
    $('revenue-page').textContent = r.page+' / '+pages;
  }
  const trendSeries=[
    {id:'booked',label:'전체 예약금액',color:'#2454d8'},
    {id:'netReceived',label:'수납 완료 금액',color:'#16705a'},
    {id:'balance',label:'앞으로 받을 잔금',color:'#bd8431'}
  ];
  function shortMoney(n) {
    const unit=Math.abs(n)>=100000000?100000000:Math.abs(n)>=10000?10000:1;
    return (n/unit).toLocaleString('ko-KR',{maximumFractionDigits:Math.abs(n/unit)>=1000?0:1})+(unit===100000000?'억':unit===10000?'만':'원');
  }
  function trendUnknown(row,id) {
    return id==='booked'?row.amountUnknownCount:id==='balance'?row.balanceUnknownCount:0;
  }
  function trendAmount(row,id,compact=false) {
    const unknown=trendUnknown(row,id);
    if(row.bookingCount>0&&unknown===row.bookingCount)return id==='booked'?'미정':'확인 필요';
    return (compact?shortMoney(row[id]):won(row[id]))+(unknown?' *':'');
  }
  function singleTrend(rows,year,max,min,summary,notes) {
    const width=Math.max(240,$('revenue-trend').clientWidth||1000),compact=width<800;
    trendWidth=width;
    const top=compact?18:82,height=compact?160:190,bottom=top+height,chartHeight=bottom+42,left=8,right=width-8,step=(right-left)/12;
    const y=n=>top+(max-n)/(max-min)*height,base=y(0);
    const grid=Array.from({length:5},(_,i)=>min+(max-min)*i/4).map(value=>'<line x1="'+left+'" x2="'+right+'" y1="'+y(value)+'" y2="'+y(value)+'" stroke="#e9ebef"/>').join('');
    return '<svg class="revenue-trend-single" viewBox="0 0 '+width+' '+chartHeight+'" role="group" aria-label="'+year+'년 월별 예약금액·수납·잔금 비교">'+grid+'<line x1="'+left+'" x2="'+right+'" y1="'+base+'" y2="'+base+'" stroke="#c8ced8"/>'+rows.map((row,i)=>{
      const start=left+i*step,center=start+step/2,selected=filters?.get('from')?.slice(0,7)===row.month;
      return '<g class="revenue-single-month" tabindex="0" role="button" data-revenue-month="'+row.month+'" aria-pressed="'+selected+'" aria-label="'+(i+1)+'월 매출 보기 · '+summary(row)+'"><title>'+(i+1)+'월 · '+summary(row)+' · 누적 수납 '+won(row.received)+' · 환불 '+won(row.refunded)+(notes(row)?' · '+notes(row):'')+'</title><rect class="revenue-month-hit" x="'+(start+1)+'" y="0" width="'+(step-2)+'" height="'+(chartHeight-4)+'" rx="4" fill="'+(selected?'#2454d80b':'transparent')+'"/>'+trendSeries.map((series,j)=>{
        const value=row[series.id],barCenter=start+step*(j+1)/4,barWidth=Math.min(22,step*.2),barTop=Math.min(base,y(value)),labelY=compact?72+j*73:18+j*18;
        return '<rect class="revenue-trend-bar" data-series="'+series.id+'" data-value="'+value+'" x="'+(barCenter-barWidth/2)+'" y="'+barTop+'" width="'+barWidth+'" height="'+Math.max(1,Math.abs(base-y(value)))+'" rx="2" fill="'+series.color+'"/>'+(compact?'':'<text class="revenue-bar-amount" data-series="'+series.id+'" x="'+center+'" y="'+labelY+'" text-anchor="middle" fill="'+series.color+'">'+trendAmount(row,series.id,true)+'</text>');
      }).join('')+'<text class="revenue-single-month-label" x="'+center+'" y="'+(bottom+24)+'" text-anchor="middle" font-size="'+(width<360?9:11)+'" fill="'+(selected?'#2454d8':'#667085')+'">'+(i+1)+'월</text></g>';
    }).join('')+'</svg>'+(compact?'<table class="revenue-chart-month-values"><caption>월별 금액 · 원/만/억 단위</caption><thead><tr><th scope="col">월</th><th scope="col">예약금액</th><th scope="col">수납 완료</th><th scope="col">남은 잔금</th></tr></thead><tbody>'+rows.map((row,i)=>'<tr'+(filters?.get('from')?.slice(0,7)===row.month?' class="is-selected"':'')+'><th scope="row">'+(i+1)+'월</th>'+trendSeries.map(series=>'<td class="revenue-bar-amount" data-series="'+series.id+'" data-value="'+row[series.id]+'" style="color:'+series.color+'" title="'+series.label+' '+trendAmount(row,series.id)+'">'+trendAmount(row,series.id,true)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'');
  }
  function refreshTrendWidth() {
    const width=$('revenue-trend').clientWidth;
    if(trendMode==='single'&&trendData&&width>0&&Math.abs(width-trendWidth)>=1)renderTrend(trendData.months,trendData.year);
  }
  function selectTrendMode(mode,persist=true) {
    trendMode=mode;
    for(const id of ['single','grid'])$('revenue-mode-'+id).setAttribute('aria-pressed',String(id===mode));
    if(persist)try {window.localStorage.setItem(trendPreference,mode);} catch(e) {}
    if(trendData)renderTrend(trendData.months,trendData.year);
  }
  function renderTrend(months,year) {
    trendData={months,year};
    $('revenue-trend').setAttribute('data-mode',trendMode);
    const empty={bookingCount:0,booked:0,netReceived:0,balance:0,amountUnknownCount:0,balanceUnknownCount:0};
    const rows=Array.from({length:12},(_,i)=>months.find(row=>row.month===year+'-'+String(i+1).padStart(2,'0'))||{month:year+'-'+String(i+1).padStart(2,'0'),...empty});
    const values=rows.flatMap(row=>trendSeries.map(series=>row[series.id]));
    const max=Math.max(10000,...values),min=Math.min(0,...values);
    // All twelve months wrap within the card and share the same annual amount scale.
    const top=26,height=108,chartWidth=158;
    const y=n=>top+(max-n)/(max-min)*height,base=y(0);
    const grid=Array.from({length:3},(_,i)=>min+(max-min)*i/2).map(value=>'<line x1="3" x2="155" y1="'+y(value)+'" y2="'+y(value)+'" stroke="#e9ebef"/>').join('');
    const summary=row=>trendSeries.map(series=>series.label+' '+trendAmount(row,series.id)).join(' · ');
    const notes=row=>[row.amountUnknownCount?'금액 미정 '+row.amountUnknownCount+'건':'',row.balanceUnknownCount?'잔금 확인 '+row.balanceUnknownCount+'건':'',row.excessPaid?'초과 수납 '+won(row.excessPaid):'',row.overRefunded?'초과 환불 '+won(row.overRefunded):''].filter(Boolean).join(' · ');
    const hasUnknown=rows.some(row=>row.amountUnknownCount||row.balanceUnknownCount);
    const chart=trendMode==='single'?singleTrend(rows,year,max,min,summary,notes):'<div class="revenue-trend-grid" role="group" aria-label="'+year+'년 월별 예약금액·수납·잔금 비교">'+rows.map((row,i)=>{
      const selected=filters?.get('from')?.slice(0,7)===row.month;
      return '<button type="button" class="revenue-trend-month" data-revenue-month="'+row.month+'" aria-pressed="'+selected+'" aria-label="'+(i+1)+'월 매출 보기 · '+summary(row)+'" title="'+(i+1)+'월 · '+summary(row)+' · 누적 수납 '+won(row.received)+' · 환불 '+won(row.refunded)+(notes(row)?' · '+notes(row):'')+'"><span class="revenue-month-label">'+(i+1)+'월</span><svg viewBox="0 0 '+chartWidth+' 150" aria-hidden="true" focusable="false">'+grid+'<line x1="3" x2="155" y1="'+base+'" y2="'+base+'" stroke="#c8ced8"/>'+trendSeries.map((series,j)=>{
        const value=row[series.id],center=26+j*53,barTop=Math.min(base,y(value));
        return '<rect class="revenue-trend-bar" data-series="'+series.id+'" data-value="'+value+'" x="'+(center-15)+'" y="'+barTop+'" width="30" height="'+Math.max(1,Math.abs(base-y(value)))+'" rx="3" fill="'+series.color+'"/><text class="revenue-bar-amount" data-series="'+series.id+'" x="'+center+'" y="'+(barTop-8)+'" text-anchor="middle" fill="'+series.color+'">'+trendAmount(row,series.id,true)+'</text>';
      }).join('')+'</svg></button>';
    }).join('')+'</div>';
    $('revenue-trend').innerHTML=chart+'<p class="tiny muted revenue-trend-note">'+'모든 달에 같은 금액 눈금을 적용합니다. 만·억으로 줄인 금액은 ‘월별 금액 보기’에서 원 단위로 확인할 수 있습니다.'+(hasUnknown?' * 미정·확인 필요 금액은 합계에서 제외합니다.':'')+'</p><details class="revenue-trend-values"><summary>월별 금액 보기</summary><div class="revenue-table-wrap">'+table(['이용월',...trendSeries.map(series=>series.label),'확인 사항'],rows.map(row=>'<tr><td>'+row.month+'</td>'+trendSeries.map(series=>'<td class="revenue-num'+(row[series.id]<0?' revenue-refund':'')+'">'+trendAmount(row,series.id)+'</td>').join('')+'<td>'+esc(notes(row)||'—')+'</td></tr>'),1)+'</div></details>';
  }
  async function loadTrend() {
    const year=Number($('revenue-trend-year').value), request=++trendVersion;
    if(!Number.isInteger(year)||year<2000||year>2100) {trendData=null;$('revenue-trend').innerHTML='';$('revenue-trend').removeAttribute('aria-busy');$('revenue-trend-status').textContent='2000~2100년 사이의 연도를 입력해 주세요.';return;}
    const q=new URLSearchParams(filters);
    q.set('from',year+'-01-01');q.set('to',year+'-12-31');
    ['day','page','category','component','channel','basis','method'].forEach(key=>q.delete(key));
    q.set('checks','0');   // 월별 추이에는 매출 점검이 필요 없습니다
    $('revenue-trend-status').textContent=year+'년 추이를 불러오는 중입니다.';
    $('revenue-trend').setAttribute('aria-busy','true');
    try {
      const r=await X.A('/revenue?'+q);
      if(request!==trendVersion)return;
      if(!Array.isArray(r.bookingSummary?.monthly))throw Error('월별 예약 요약을 불러오지 못했습니다. 다시 조회해 주세요.');
      renderTrend(r.bookingSummary.monthly,year);
      $('revenue-trend-status').textContent=year+'년 1~12월 · 막대를 선택하면 해당 월을 조회합니다.';
    } catch(e) {if(request===trendVersion){trendData=null;$('revenue-trend').innerHTML='';if(!X.guard(e))$('revenue-trend-status').textContent=e.message||'월별 추이를 불러오지 못했습니다.';}}
    finally {if(request===trendVersion)$('revenue-trend').removeAttribute('aria-busy');}
  }
  async function load({detailOnly=false,focus,trend=!detailOnly}={}) {
    if(!detailOnly)profitRefresh=true;
    const request=++version, q=new URLSearchParams(filters);q.set('page',page);if(selectedDay)q.set('day',selectedDay);
    if(!detailOnly)report.hidden=true;
    report.setAttribute('aria-busy','true');status.textContent='매출 내역을 불러오는 중입니다.';
    if(trend)loadTrend();
    try {
      const r=await X.A('/revenue?'+q);if(request!==version)return;
      const lastPage=Math.max(1,Math.ceil(r.detailCount/r.pageSize));
      if(page>lastPage){page=lastPage;return load({detailOnly,focus,trend:false});}
      render(r);report.hidden=false;refreshTrendWidth();
      if(scrollToDetail){scrollToDetail=false;detail.scrollIntoView({block:'start'});}
      status.textContent=filters.get('from')+' ~ '+filters.get('to')+(filters.get('basis')==='processed'?' · 수납·환불 처리일 기준 (미상은 기록일)':' · 이용일 기준')+' · 보증금 제외'+(filters.get('component')?' · '+(componentLabels[filters.get('component')]||'세부 항목'):'');
      if(focus&&!$('view-revenue').hidden){const target=detail.querySelector(focus);if(target&&!target.hidden&&!target.disabled)target.focus();else detail.querySelector('h2').focus();}
    }catch(e){if(request!==version)return;report.hidden=true;if(!X.guard(e))status.textContent=e.message||'매출 내역을 불러오지 못했습니다.';}
    finally{if(request===version)report.removeAttribute('aria-busy');}
  }
  function search(){syncMonthDisplay();filters=new URLSearchParams(new FormData(form));$('revenue-custom-dates').open=false;selectedDay='';page=1;load();}
  function shiftMonth(delta){const current=$('revenue-month-select').value||form.elements.from.value.slice(0,7);const [year,number]=current.split('-').map(Number);month(new Date(Date.UTC(year,number-1+delta,1)).toISOString().slice(0,7));search();}
  detail.querySelector('h2').tabIndex=-1;
  form.addEventListener('submit',e=>{e.preventDefault();search();});
  $('revenue-month').addEventListener('click',()=>{month();search();});
  $('revenue-month-select').addEventListener('change',()=>{syncMonthDisplay();if($('revenue-month-select').value){month($('revenue-month-select').value);search();}});
  $('revenue-month-prev').addEventListener('click',()=>shiftMonth(-1));
  $('revenue-month-next').addEventListener('click',()=>shiftMonth(1));
  $('revenue-trend').addEventListener('click',e=>{const b=e.target.closest('[data-revenue-month]');if(b){month(b.dataset.revenueMonth);search();}});
  $('revenue-trend').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-revenue-month]')){e.preventDefault();month(e.target.dataset.revenueMonth);search();}});
  $('revenue-trend-year').addEventListener('change',()=>{if(filters)loadTrend();});
  for(const mode of ['single','grid'])$('revenue-mode-'+mode).addEventListener('click',()=>selectTrendMode(mode));
  selectTrendMode(trendMode,false);
  if(window.ResizeObserver)new window.ResizeObserver(refreshTrendWidth).observe($('revenue-trend'));
  else window.addEventListener('resize',refreshTrendWidth);
  ['revenue-from','revenue-to'].forEach(id=>$(id).addEventListener('change',()=>{$('revenue-month-select').value='';syncMonthDisplay();$('revenue-trend-year').value=form.elements.from.value.slice(0,4);}));
  $('revenue-category').addEventListener('change',()=>{$('revenue-component').value='';});
  $('revenue-show-all').addEventListener('click',()=>{form.elements.category.value='';form.elements.component.value='';form.elements.channel.value='';if(form.elements.method)form.elements.method.value='';search();});
  $('revenue-clear-component').addEventListener('click',()=>{$('revenue-component').value='';search();});
  function openRevenueServices(category,component='') {
    if(!X.openRevenueServices){status.textContent='내역 화면을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.';return;}
    X.openRevenueServices({from:filters.get('from'),to:filters.get('to'),space:filters.get('space')||'',channel:filters.get('channel')||'',category,component,
      ...(filters.get('basis')==='processed'?{basis:'processed'}:{}),...(filters.get('method')?{method:filters.get('method')}:{})});
  }
  $('revenue-categories').addEventListener('click',e=>{const b=e.target.closest('[data-revenue-category]');if(b)openRevenueServices(b.dataset.revenueCategory);});
  $('revenue-components').addEventListener('click',e=>{const b=e.target.closest('[data-revenue-component]');if(b)openRevenueServices(b.dataset.category,b.dataset.revenueComponent);});
  dayList.addEventListener('click',e=>{const b=e.target.closest('[data-revenue-day]');if(!b||report.getAttribute('aria-busy')==='true')return;selectedDay=b.dataset.revenueDay;page=1;load({detailOnly:true,focus:'#revenue-clear-day'});});
  $('revenue-clear-day').addEventListener('click',()=>{selectedDay='';page=1;load({detailOnly:true,focus:'h2'});});
  $('revenue-prev').addEventListener('click',()=>{if(report.getAttribute('aria-busy')!=='true'){page--;load({detailOnly:true,focus:'#revenue-prev'});}});
  $('revenue-next').addEventListener('click',()=>{if(report.getAttribute('aria-busy')!=='true'){page++;load({detailOnly:true,focus:'#revenue-next'});}});

  function allocationRows(){return Array.from($('revenue-classify-rows').querySelectorAll('.revenue-allocation-row')).map(row=>({id:row.querySelector('select').value,amount:Number(row.querySelector('input').value)}));}
  function updateSum(){if(!editor)return;const sum=allocationRows().reduce((n,row)=>n+row.amount,0);$('revenue-classify-sum').textContent='항목 합계 '+won(sum)+' / 거래 금액 '+won(editor.amount);$('revenue-classify-sum').classList.toggle('revenue-refund',sum!==editor.amount);}
  function addAllocation(item={id:'unclassified',amount:0}){
    const row=document.createElement('div');row.className='revenue-allocation-row';
    row.innerHTML='<select class="select" aria-label="매출 세부 항목">'+Object.entries(componentLabels).map(([id,label])=>'<option value="'+id+'"'+(id===item.id?' selected':'')+'>'+label+'</option>').join('')+'</select><input class="input" type="number" min="0" max="1000000000" step="1" aria-label="항목 금액" value="'+Number(item.amount||0)+'"><button type="button" class="btn btn-light btn-sm" aria-label="항목 삭제">삭제</button>';
    row.querySelector('button').addEventListener('click',()=>{row.remove();updateSum();});$('revenue-classify-rows').appendChild(row);updateSum();
  }
  function setEditorBusy(on){editorBusy=on;$('revenue-classify-form').querySelectorAll('input,select,button').forEach(el=>{el.disabled=on;});}
  async function classify(id){
    if(editorBusy)return;const row=records.get(id)||checkRecords.get(id);if(!row)return;
    const request=++editorVersion;editor=null;$('revenue-classify-info').textContent='거래를 불러오는 중입니다.';$('revenue-classify-status').textContent='';
    if(!dialog.open)dialog.showModal();setEditorBusy(true);
    try{
      const r=await X.A('/revenue/classifications?'+new URLSearchParams({movement_id:id}));if(request!==editorVersion)return;
      const meta=r.metadata, movement=r.movement;editor={id,version:meta.version,amount:movement.amount,row};
      $('revenue-classify-info').textContent=(movement.kind==='refund'?'환불':'수납')+' '+won(movement.amount)+' · '+(movement.ref||movement.booking_code||id);
      $('revenue-classify-channel').value=meta.version?meta.channel:(row.channel||'unknown');$('revenue-classify-account').value=meta.version?meta.account:(row.account||'');
      $('revenue-classify-auto').checked=meta.components==null;$('revenue-classify-custom').hidden=meta.components==null;$('revenue-classify-rows').replaceChildren();
      (meta.components||row.all_components||row.components||[{id:'unclassified',amount:movement.amount}]).forEach(addAllocation);updateSum();
    }catch(e){if(!X.guard(e))$('revenue-classify-status').textContent=e.message||'거래를 불러오지 못했습니다.';}
    finally{if(request===editorVersion){setEditorBusy(false);$('revenue-classify-save').disabled=!editor;}}
  }
  $('revenue-items').addEventListener('click',e=>{const b=e.target.closest('[data-revenue-classify]');if(b)classify(b.dataset.revenueClassify);});
  $('revenue-checks-list').addEventListener('click',e=>{
    const b=e.target.closest('[data-revenue-classify]');if(b){classify(b.dataset.revenueClassify);return;}
    const f=e.target.closest('[data-revenue-check-filter]');if(!f)return;
    const [name,value]=checkFilters[f.dataset.revenueCheckFilter]||[];if(!name)return;
    form.elements.category.value='';form.elements.component.value='';form.elements.channel.value='';if(form.elements.method)form.elements.method.value='';
    form.elements[name].value=value;scrollToDetail=true;search();
  });
  $('revenue-csv').addEventListener('click',downloadCsv);
  $('revenue-classify-close').addEventListener('click',()=>{if(!editorBusy)dialog.close();});
  dialog.addEventListener('cancel',e=>{if(editorBusy)e.preventDefault();});
  $('revenue-classify-auto').addEventListener('change',()=>{$('revenue-classify-custom').hidden=$('revenue-classify-auto').checked;updateSum();});
  $('revenue-classify-add').addEventListener('click',()=>addAllocation());
  $('revenue-classify-rows').addEventListener('input',updateSum);
  $('revenue-classify-form').addEventListener('submit',async e=>{
    e.preventDefault();if(editorBusy||!editor)return;
    const components=$('revenue-classify-auto').checked?null:allocationRows().filter(row=>row.amount!==0);
    if(components&&(!components.length||components.some(row=>!Number.isSafeInteger(row.amount)||row.amount<0)||components.reduce((sum,row)=>sum+row.amount,0)!==editor.amount)){$('revenue-classify-status').textContent='세부 항목 금액의 합계를 거래 금액과 맞춰 주세요.';return;}
    setEditorBusy(true);$('revenue-classify-status').textContent='분류를 저장하는 중입니다.';
    try{await X.A('/revenue/classifications',{method:'PUT',body:{movement_id:editor.id,expected_version:editor.version,channel:$('revenue-classify-channel').value,account:$('revenue-classify-account').value.trim(),components}});dialog.close();load({detailOnly:true,trend:true});}
    catch(error){if(!X.guard(error))$('revenue-classify-status').textContent=error.message||'분류를 저장하지 못했습니다.';}
    finally{setEditorBusy(false);}
  });
  window.addEventListener('admin-settlement-saved',()=>{if(!$('view-revenue').hidden){profitRefresh=true;load({detailOnly:true,trend:true});}});
  X.register('revenue',()=>{if(!form.elements.from.value)month();if(!filters)search();else load();});
})();
