// 매출 점검 (2026-12-17)
// 매출 화면 숫자를 그대로 믿어도 되는지, 고쳐야 할 기록이 어디에 있는지 한눈에 보여 줍니다.
// 읽기만 합니다. 예약·수납·분류 기록은 바꾸지 않습니다.
//   예약 기준: 금액 미정 · 정산 확인 · 이용일이 지난 미수 잔금 · 초과 수납 · 환불 초과
//   수납 기준: 결제 채널 미분류 · 구성 미분류 · 지점 미지정 · 처리일 미기록 · 이용일 없는 거래
//   대조:     예약 기준 수납(카드) ↔ 수납 내역 분석 합계
const LIMIT=30;

const bookingRow=(row,extra={})=>({booking_code:row.booking_code,customer_name:row.customer_name||'',date:row.event_date,
  ...(row.multiday_to&&row.multiday_to>row.event_date?{to:row.multiday_to}:{}),space_id:row.space_id||'',...extra});
const movementRow=item=>({movement_id:item.movement_id,day:item.day||item.recorded_day||'',title:item.title||'',
  booking_code:item.booking_code||'',ref:item.source==='online'?item.ref||'':'',kind:item.kind,source:item.source,
  amount:item.amount,branch:item.branch||'unassigned',
  // [분류] 창을 바로 열 수 있도록 지금 분류 값도 함께 보냅니다
  ...(item.channel?{channel:item.channel,account:item.account||'',all_components:item.merged?undefined:item.all_components||item.components||[]}:{})});
const sum=(rows,pick)=>rows.reduce((n,row)=>n+(Number(pick(row))||0),0);
const signed=item=>item.kind==='refund'?-item.amount:item.amount;
const lastDay=row=>row.multiday_to&&row.multiday_to>row.event_date?row.multiday_to:row.event_date;

const dayGap=(a,b)=>a&&b?Math.abs(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/864e5:Infinity;
// 같은 돈을 두 번 적은 것으로 보이는 짝: 온라인 결제 1건 + 같은 금액의 수기 수납 1건.
//  - 온라인 결제가 (직접 또는 문의를 거쳐) 이어진 예약에 같은 금액 수기 수납이 3일 안에 있거나
//  - 예약에 이어지지 않은 온라인 결제(10만 원 이상)와 같은 금액 수기 수납이 처리일 하루 안에 있을 때
// 실제 예: 출장뷔페 결제 링크로 받은 돈을 예약에 '기타' 수납으로 한 번 더 적은 경우 (2026-12 확인)
export function duplicatePairs(list,links=new Map()) {
  const manual=list.filter(item=>item.source==='manual'&&item.kind==='receipt');
  const used=new Set(),pairs=[];
  for(const online of list.filter(item=>item.source==='online'&&item.kind==='receipt')) {
    const target=online.booking_code||links.get(online.movement_id)?.booking_code||'';
    const match=manual.find(row=>!used.has(row.movement_id)&&row.amount===online.amount&&(
      (target&&row.booking_code===target&&dayGap(row.processing_day,online.processing_day)<=3)||
      (!online.booking_code&&online.amount>=100000&&dayGap(row.processing_day,online.processing_day)<=1)));
    if(match){used.add(match.movement_id);pairs.push({online,manual:match});}
  }
  return pairs;
}

function check(id,{level='warn',title,note='',rows=[],amount=null,count=rows.length,extra={}}) {
  // count가 0이면 '이상 없음'. info는 문제는 아니지만 알아 둘 내용입니다.
  return {id,level:count?level:'ok',title,note,count,amount,rows:rows.slice(0,LIMIT),more:Math.max(0,rows.length-LIMIT),...extra};
}

export function bookingChecks(cohort,today) {
  const of=pick=>cohort.filter(row=>pick(row.settlement||{},row));
  const unknown=of(s=>s.amount==null);
  const review=of(s=>s.amount!=null&&(s.review_required||s.balance==null));
  const overdue=of((s,row)=>s.balance>0&&lastDay(row)<today);
  const excess=of(s=>s.refund_due>0);
  const overRefund=of(s=>s.over_refunded>0);
  return [
    check('amount_unknown',{title:'예약금액이 정해지지 않은 예약',rows:unknown.map(row=>bookingRow(row)),
      note:'예약금액·잔금 합계에 들어가지 않습니다. 예약확정서나 수납 관리에서 금액을 정해 주세요.'}),
    check('review_required',{title:'정산 확인이 필요한 예약',rows:review.map(row=>bookingRow(row)),
      note:'수납 기록과 예약금액이 맞지 않아 잔금 계산을 미뤄 둔 예약입니다. 수납·환불 기록을 확인해 주세요.'}),
    check('overdue_balance',{title:'이용일이 지났는데 잔금이 남은 예약',rows:overdue.map(row=>bookingRow(row,{amount:row.settlement.balance})),
      amount:sum(overdue,row=>row.settlement.balance),
      note:'아직 못 받은 돈인지, 받았는데 수납 기록을 안 남긴 돈인지 확인해 주세요. 이용 후에 잔금을 받기로 한 예약도 여기에 보입니다.'}),
    check('excess_paid',{title:'받을 돈보다 더 받은 예약',rows:excess.map(row=>bookingRow(row,{amount:row.settlement.refund_due})),
      amount:sum(excess,row=>row.settlement.refund_due),
      note:'예약금액을 올려야 하는지, 돌려줘야 하는지 확인해 주세요. 보증금을 이용료 수납으로 적었거나, 같은 돈을 두 번 적은 경우에도 이렇게 보입니다. 다른 예약의 잔금에서 빼지 않습니다.'}),
    check('over_refunded',{title:'받은 돈보다 환불이 많은 예약',rows:overRefund.map(row=>bookingRow(row,{amount:row.settlement.over_refunded})),
      amount:sum(overRefund,row=>row.settlement.over_refunded),note:'환불을 두 번 적었거나 수납 기록이 빠졌을 수 있습니다.'})
  ];
}

export function receiptChecks(items,{basis='event',undated=[],links=new Map()}={}) {
  // 연속 대관은 하루 몫으로 나뉘어 있으므로 거래 하나로 다시 묶어 셉니다.
  const movements=new Map();
  for(const item of items) {
    const known=movements.get(item.movement_id);
    if(known){known.merged=true;known.amount+=item.amount;known.unclassified+=sum(item.components||[],part=>part.id==='unclassified'?part.amount:0);continue;}
    movements.set(item.movement_id,{...item,unclassified:sum(item.components||[],part=>part.id==='unclassified'?part.amount:0)});
  }
  const list=[...movements.values()];
  // 현금은 들어온 통장·단말기가 없으므로 채널을 묻지 않습니다.
  const cash=list.filter(item=>item.channel==='unknown'&&item.method==='현금');
  const channel=list.filter(item=>item.channel==='unknown'&&item.method!=='현금');
  const unclassified=list.filter(item=>item.unclassified>0||item.classification_stale);
  const unassigned=list.filter(item=>item.branch==='unassigned');
  const parkingOnly=item=>(item.components||[]).length>0&&item.components.every(part=>part.id==='parking');
  const unassignedOther=unassigned.filter(item=>!parkingOnly(item));
  const estimated=list.filter(item=>item.processing_estimated);
  const pairs=duplicatePairs(list,links),paired=new Set(pairs.map(pair=>pair.online.movement_id));
  const unlinked=list.filter(item=>links.get(item.movement_id)?.booking_code&&!paired.has(item.movement_id));
  const result=[
    check('possible_duplicate',{title:'같은 돈을 두 번 적은 것으로 보이는 거래',
      rows:pairs.map(({online,manual})=>({...movementRow(online),booking_code:manual.booking_code||'',
        title:online.title+' ↔ 수기 수납'+(manual.method?' ('+manual.method+')':''),pair_movement_id:manual.movement_id,
        day:online.processing_day||online.day})),
      amount:sum(pairs,pair=>pair.online.amount),
      note:'온라인 결제와 같은 금액의 수기 수납이 같은 무렵에 함께 잡혀 있습니다. 같은 돈이라면 수납 내역 분석 합계에 두 번 들어가 그만큼 커집니다. 예약 화면의 수납 내역에서 둘이 같은 돈인지 확인하고, 같다면 한쪽 기록을 정리해 주세요. 서로 다른 돈이면 그대로 두면 됩니다. 날짜는 결제가 처리된 날입니다.'}),
    check('inquiry_unlinked',{title:'확정 예약에 연결되지 않은 문의 단계 수납',
      rows:unlinked.map(item=>({...movementRow(item),booking_code:links.get(item.movement_id).booking_code,inquiry_ref:links.get(item.movement_id).inquiry_ref})),
      amount:sum(unlinked,signed),
      note:'문의 단계에서 받은 돈인데, 그 문의가 확정 예약이 된 뒤에도 예약과 이어지지 않았습니다. 예약의 수납 완료 금액·잔금에 들어가지 않아 잔금이 실제보다 크게 보일 수 있습니다. 예약의 수납 내역에 이 금액이 반영돼 있는지 확인해 주세요.'}),
    check('channel_unknown',{title:'결제 채널을 모르는 수납·환불',rows:channel.map(movementRow),amount:sum(channel,item=>item.amount),
      note:'어느 통장·결제수단으로 들어온 돈인지 정해지지 않았습니다. 거래마다 [분류]에서 채널과 계좌를 골라 주세요. 수납 기록을 남길 때 수납 계좌를 고르면 자동으로 채워집니다.'+
        (cash.length?' 현금 수납 '+cash.length+'건은 채널이 따로 없어 셈에서 뺐습니다.':'')}),
    check('component_unclassified',{title:'매출 구성을 알 수 없는 금액',rows:unclassified.map(item=>({...movementRow(item),amount:item.unclassified||item.amount})),
      amount:sum(unclassified,item=>item.unclassified||item.amount),
      note:'공간대관·식음료·주차·부가서비스 중 어디에 넣을지 정해지지 않은 금액입니다. 견적을 저장하거나 [분류]에서 항목을 나눠 주세요.'}),
    check('branch_unassigned',{title:'지점이 정해지지 않은 거래',rows:unassignedOther.map(movementRow),amount:sum(unassignedOther,signed),
      note:'1호점·2호점 어느 쪽 매출인지 알 수 없습니다. 예약이나 문의에 지점을 정해 주세요.'+
        (unassigned.length>unassignedOther.length?' 공용 주차권 '+(unassigned.length-unassignedOther.length)+'건은 원래 지점 없이 잡히므로 셈에서 뺐습니다.':'')}),
    check('processing_estimated',{level:'info',title:'실제 처리일이 기록되지 않은 거래',rows:estimated.map(movementRow),
      note:'기록한 날을 처리일로 대신 씁니다. 실제 처리일 기준 조회에만 영향이 있습니다.'})
  ];
  if(basis==='event')result.push(check('undated',{title:'이용일이 없어 이용일 기준 합계에서 빠진 거래',rows:undated,amount:sum(undated,signed),
    note:'예약에 연결되지 않은 온라인 결제처럼 이용일을 알 수 없는 거래입니다. 기록일 기준으로 이 기간에 찍힌 것만 보여 줍니다. 집계 기준을 실제 처리일로 바꾸면 합계에 들어갑니다.'}));
  return result;
}

// 예약 기준 수납(카드의 '수납 완료 금액')과 수납 내역 분석 합계가 왜 다른지 나눠 보여 줍니다. 이용일 기준에서만 맞춰 봅니다.
export function reconcile(cohort,items,summary,total,links=new Map()) {
  const codes=new Set(cohort.map(row=>row.booking_code));
  const linked=sum(items.filter(item=>item.booking_code&&codes.has(item.booking_code)),signed);
  const group=pick=>{const rows=items.filter(pick);return {count:new Set(rows.map(item=>item.movement_id)).size,net:sum(rows,signed)};};
  const outside=[
    ['inquiry','문의 단계에서 받은 돈 (예약번호 없음)',group(item=>!item.booking_code&&(item.source==='manual'||links.has(item.movement_id)))],
    ['online','예약·문의와 연결되지 않은 온라인 결제 (주차권 등)',group(item=>!item.booking_code&&item.source!=='manual'&&!links.has(item.movement_id))],
    ['other_bookings','취소됐거나 매출 집계 대상이 아닌 예약의 수납·환불',group(item=>item.booking_code&&!codes.has(item.booking_code))]
  ].map(([id,label,value])=>({id,label,...value}));
  const bookingNet=summary.netReceived;
  return {bookingNet,receiptNet:total.net,linkedNet:linked,outside,difference:bookingNet-linked};
}

export function revenueChecks({cohort,items,basis,undated=[],excluded=[],links=new Map(),summary,total,today}) {
  const checks=[...bookingChecks(cohort,today),...receiptChecks(items,{basis,undated,links})];
  let reconciliation=null;
  if(basis==='event') {
    reconciliation=reconcile(cohort,items,summary,total,links);
    // 같은 예약의 수납이 두 곳에서 다르게 잡히면 기록이나 계산에 빈틈이 있다는 뜻입니다.
    checks.push(check('reconcile',{title:'예약 기준 수납과 수납 내역 합계의 차이',count:reconciliation.difference?1:0,
      amount:reconciliation.difference,
      note:'위 카드의 수납 완료 금액과, 같은 예약의 수납 내역을 더한 값이 다릅니다. 예약에 연결된 결제 확인용 소액 결제나, 예약 연결이 바뀐 온라인 결제가 원인일 수 있습니다. 예약별 수납 내역을 열어 비교해 주세요.'}));
  }
  checks.push(check('test_excluded',{level:'info',title:'테스트 예약이라 매출에서 뺀 예약',
    rows:excluded.map(row=>({booking_code:row.booking_code,customer_name:row.customer_name||'',date:row.event_date,space_id:row.space_id||'',status:row.status})),
    note:'예약과 수납 기록은 그대로 두고 매출 집계에서만 뺍니다. 지금은 2026년 11월 최준원·최시준 이름의 예약이 대상입니다.'}));
  const warnings=checks.filter(row=>row.level==='warn');
  return {basis,warningCount:warnings.length,checks,reconciliation};
}
