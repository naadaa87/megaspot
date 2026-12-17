// 매출 점검 · 대조 · 공통 분류표 · 거래 내역 내려받기 (2026-12-17)
// Run with Node 22.13+ (node:sqlite): node --test tests/revenue-checks.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {fixture,saveQuote} from './helpers/admin-fixture.mjs';
import T from '../assets/js/revenue-taxonomy.js';
import {contractComponentId} from '../functions/api/_revenue_composition.js';

const event='2026-11-20',stamp='2026-11-03 15:00:00',range='revenue?from=2026-11-01&to=2026-11-30';
function order(db,id,{product='pass-day-wdfri',booking=null,inquiry=null,price=100000,date=event}={}) {
  db.prepare(`INSERT INTO orders(oid,product_id,title,event_date,price,buyer_name,buyer_phone,data,status,booking_code,
    inquiry_ref,test,created_at,paid_at,updated_at) VALUES(?,?,?,?,?,'고객','01012345678','{}','paid',?,?,0,?,?,?)`)
    .run(id,product,'온라인 주문',product.startsWith('addon-')?null:date,price,booking,inquiry,stamp,stamp,'2026-11-08 01:00:00');
}
function booking(db,code,{amount=null,date=event,space='megaspot-gundae',name='점검 고객'}={}) {
  db.prepare(`INSERT INTO bookings(booking_code,space_id,customer_name,phone,phone_last4,date,status,amount,created_at)
    VALUES(?,?,?,'01012345678','5678',?,'confirmed',?,?)`).run(code,space,name,date,amount,stamp);
}
function entry(db,code,amount,{kind='receipt',note='2026-11-03 · 계좌이체 · 수납계좌: 블랭크'}={}) {
  db.prepare(`INSERT INTO booking_payment_entries(booking_code,request_id,kind,amount,note,created_at) VALUES(?,?,?,?,?,?)`)
    .run(code,'r-'+code+'-'+kind+'-'+amount,kind,amount,note,stamp);
}
const find=(r,id)=>r.checks.checks.find(row=>row.id===id);

test('매출 점검은 고칠 기록을 찾아 보여 주고 아무 기록도 바꾸지 않는다',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-17T03:00:00Z')});
  const {db,api}=fixture({booking:true,date:event});
  t.after(()=>db.close());
  db.prepare("UPDATE bookings SET amount=700000 WHERE booking_code='BK-TEST'").run();
  entry(db,'BK-TEST',300000,{note:'2026-11-03 · 계좌이체'});               // 계좌를 고르지 않은 수납 → 채널 미분류
  order(db,'PG-LINKED',{booking:'BK-TEST',price:200000});                 // 예약에 연결된 온라인 결제
  order(db,'PARK',{product:'parking-batch',price:20000});                  // 공용 주차권: 예약 밖 거래
  order(db,'ADDON',{product:'addon-banner',price:40000});                  // 이용일 없는 거래
  order(db,'INQ',{inquiry:'MS-TEST',price:50000});                          // 확정 예약과 이어지지 않은 문의 단계 결제
  booking(db,'BK-UNPRICED');                                                // 금액 미정
  booking(db,'BK-OVERPAID',{amount:100000,date:'2026-11-21'});entry(db,'BK-OVERPAID',130000);
  booking(db,'BK-TEST-ONLY',{amount:500000,name:'최시준'});entry(db,'BK-TEST-ONLY',500000);  // 테스트 예약
  booking(db,'BK-CARD',{amount:300000});entry(db,'BK-CARD',200000,{note:'2026-11-20 · 현장 카드'});entry(db,'BK-CARD',100000,{note:'2026-11-20 · 현금'});

  const changes=db.prepare('SELECT total_changes() AS n').get().n;
  const r=await api(range);
  assert.equal(db.prepare('SELECT total_changes() AS n').get().n,changes,'점검은 읽기만 한다');

  assert.deepEqual(r.checks.checks.map(row=>row.id),['amount_unknown','review_required','overdue_balance','excess_paid','over_refunded',
    'possible_duplicate','inquiry_unlinked','channel_unknown','component_unclassified','branch_unassigned','processing_estimated','undated','reconcile','test_excluded']);
  assert.deepEqual(find(r,'amount_unknown').rows.map(row=>row.booking_code),['BK-UNPRICED']);
  assert.deepEqual([find(r,'overdue_balance').count,find(r,'overdue_balance').amount],[1,200000],'이용일이 지난 BK-TEST 잔금 20만 원');
  assert.deepEqual([find(r,'excess_paid').count,find(r,'excess_paid').amount],[1,30000]);
  const unlinked=find(r,'inquiry_unlinked');
  assert.deepEqual([unlinked.count,unlinked.amount,unlinked.rows[0].booking_code,unlinked.rows[0].inquiry_ref],[1,50000,'BK-TEST','MS-TEST']);
  assert.ok(find(r,'channel_unknown').rows.some(row=>row.movement_id.startsWith('entry:')&&row.channel==='unknown'),'분류 창에 쓸 값도 함께 온다');
  assert.ok(!find(r,'channel_unknown').rows.some(row=>row.booking_code==='BK-OVERPAID'),'수납 계좌를 고른 수납은 채널이 정해져 있다');
  assert.ok(!find(r,'channel_unknown').rows.some(row=>row.booking_code==='BK-CARD'),'현장 카드는 토스 단말기, 현금은 채널을 묻지 않는다');
  assert.match(find(r,'channel_unknown').note,/현금 수납 1건/);
  assert.equal(r.channels.find(row=>row.id==='toss_terminal').received,200000);
  assert.deepEqual([find(r,'undated').count,find(r,'undated').amount,find(r,'undated').rows[0].ref],[1,40000,'ADDON']);
  assert.equal(find(r,'branch_unassigned').level,'ok','공용 주차권만 있으면 지점 미지정이 아니다');
  assert.match(find(r,'branch_unassigned').note,/공용 주차권 1건/);
  assert.deepEqual(find(r,'test_excluded').rows.map(row=>row.booking_code),['BK-TEST-ONLY']);
  assert.equal(find(r,'test_excluded').level,'info');
  assert.equal(r.checks.warningCount,r.checks.checks.filter(row=>row.level==='warn').length);

  // 예약 기준 수납(카드)과 수납 내역 합계가 어디서 갈리는지
  const rec=r.checks.reconciliation;
  assert.equal(rec.bookingNet,r.bookingSummary.netReceived);
  assert.equal(rec.receiptNet,r.total.net);
  assert.equal(rec.difference,0);
  assert.deepEqual(Object.fromEntries(rec.outside.map(row=>[row.id,row.net])),{inquiry:50000,online:20000,other_bookings:0});
  assert.equal(rec.bookingNet+rec.outside.reduce((n,row)=>n+row.net,0)-rec.difference,rec.receiptNet);

  // 채널·구분 등으로 거르거나 월별 추이처럼 점검이 필요 없는 조회에서는 만들지 않는다
  assert.equal((await api(range+'&channel=payapp')).checks,null);
  assert.equal((await api(range+'&checks=0')).checks,null);
  // 처리일 기준에서는 대조와 이용일 없는 거래 점검을 하지 않는다
  const processed=await api(range+'&basis=processed');
  assert.equal(processed.checks.reconciliation,null);
  assert.equal(find(processed,'undated'),undefined);
  assert.equal(find(processed,'reconcile'),undefined);
});

test('연속 대관을 달마다 나눠 봐도 예약 기준 수납과 수납 내역이 맞는다',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-17T03:00:00Z')});
  const {db,api}=fixture();
  t.after(()=>db.close());
  db.prepare(`INSERT INTO inquiries(ref,space_id,status,name,phone,event_date,headcount,data,created_at) VALUES('MS-MD','megaspot-gundae-2','예약 확정','연속 고객','010-1111-2222','2027-01-30',200,?,?)`)
    .run(JSON.stringify({multiday:{from:'2027-01-30',to:'2027-02-02',days:[{date:'2027-01-30'},{date:'2027-01-31'},{date:'2027-02-01'},{date:'2027-02-02'}],people:200}}),stamp);
  db.prepare(`INSERT INTO bookings(booking_code,space_id,inquiry_ref,customer_name,phone,phone_last4,date,status,amount,created_at)
    VALUES('BK-MD','megaspot-gundae-2','MS-MD','연속 고객','01011112222','2222','2027-01-30','confirmed',4000003,?)`).run(stamp);
  entry(db,'BK-MD',3000001);
  for(const [from,to] of [['2027-01-01','2027-01-31'],['2027-02-01','2027-02-28'],['2027-01-31','2027-02-01']]) {
    const r=await api(`revenue?from=${from}&to=${to}`),rec=r.checks.reconciliation;
    assert.equal(rec.difference,0,from+' ~ '+to);
    assert.equal(rec.bookingNet,r.total.net,from+' ~ '+to);
    assert.equal(find(r,'channel_unknown').count,0,'수납 계좌를 고른 연속 대관 수납');
  }
  const jan=await api('revenue?from=2027-01-01&to=2027-01-31'),feb=await api('revenue?from=2027-02-01&to=2027-02-28');
  assert.equal(jan.total.net+feb.total.net,3000001,'달마다 나눈 몫을 더하면 받은 돈 전체');
});

test('모든 매출 표가 같은 분류표로 항목을 나누고 같은 이름을 쓴다',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-17T03:00:00Z')});
  const labels=[['바베큐 세트','food_other'],['현장 스태프 2명','manager'],['실속 A 세트','reception'],['출장뷔페 현장 매니저','catering'],
    ['생수·음료','food_other'],['X배너 제작','xbanner'],['현수막','banner'],['테이블 세팅','table_setup'],['뒷정리 청소','cleaning'],
    ['인원 추가 30명','people'],['공간 대관료','rental'],['포토존 설치','unclassified']];
  for(const [label,id] of labels) {
    assert.equal(T.identify({label}),id,label);
    assert.equal(contractComponentId({label}),id==='unclassified'?'other':id,'예약 구성: '+label);
  }
  // 수납 내역 분석도 같은 규칙: 예전에는 바베큐·스태프가 '구성 미분류'로 빠졌습니다.
  const {db,api}=fixture({booking:true,date:event});
  t.after(()=>db.close());
  await saveQuote(api,{total:780000,date:event,extras:[{label:'바베큐 세트',amount:100000},{label:'현장 스태프 2명',amount:50000}]});
  entry(db,'BK-TEST',780000);
  const r=await api(range);
  assert.deepEqual(Object.fromEntries(r.components.filter(row=>row.received).map(row=>[row.id,row.received])),{rental:630000,food_other:100000,manager:50000});
  assert.deepEqual(r.components.map(row=>[row.id,row.label]),T.itemList().map(([id,label])=>[id,label]));
  // 결제 링크의 '기타 이용료'는 무엇을 받은 돈인지 모르므로 부가서비스가 아니라 구성 미분류로 둔다
  db.prepare(`INSERT INTO orders(oid,product_id,title,event_date,price,buyer_name,buyer_phone,data,status,booking_code,test,created_at,paid_at)
    VALUES('LINK-OTHER','admin-payment-other','기타 이용료',?,70000,'고객','01012345678',?,'paid','BK-TEST',0,?,?)`)
    .run(event,JSON.stringify({kind:'admin_payment_link',service:'other',lines:[{id:'other',label:'기타 이용료',amount:70000,qty:1}]}),stamp,stamp);
  const linked=await api(range);
  assert.deepEqual(linked.items.find(row=>row.ref==='LINK-OTHER').components.map(part=>[part.id,part.category]),[['unclassified','unclassified']]);
  assert.equal(linked.categories.find(row=>row.id==='addons').received,50000,'부가서비스는 현장 스태프 5만 원 그대로');
  assert.deepEqual(r.categories.map(row=>[row.id,row.label]),Object.entries(T.groups));
  // 관리자 화면은 이름표를 따로 두지 않고 공통 분류표를 읽습니다.
  for(const file of ['admin-revenue.js','admin-revenue-services.js','admin-revenue-composition.js']) {
    const source=readFileSync(new URL('../assets/js/pages/'+file,import.meta.url),'utf8');
    assert.match(source,/window\.MEGASPOT_REVENUE_TAXONOMY/,file);
    assert.doesNotMatch(source,/테이블·박스 케이터링|현장 스태프·매니저'|'기타 옵션'|'대관비'/,file);
  }
  const html=readFileSync(new URL('../admin/index.html',import.meta.url),'utf8');
  assert.ok(html.indexOf('/assets/js/revenue-taxonomy.js')<html.indexOf('/assets/js/pages/admin-revenue.js'),'분류표를 먼저 읽는다');
  const ctx=vm.createContext({});vm.runInContext(readFileSync(new URL('../assets/js/revenue-taxonomy.js',import.meta.url),'utf8'),ctx);
  assert.equal(ctx.MEGASPOT_REVENUE_TAXONOMY.itemLabel('reception'),'케이터링','브라우저에서도 같은 분류표');
});

test('거래 내역 내려받기는 지금 조건의 거래 전체를 페이지 나눔 없이 돌려준다',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-17T03:00:00Z')});
  const {db,api}=fixture({booking:true,date:event});
  t.after(()=>db.close());
  for(let i=0;i<55;i++)order(db,'BULK-'+i,{booking:'BK-TEST',price:1000+i});
  const page=await api(range);
  assert.equal(page.items.length,50);
  const all=await api(range+'&export=1');
  assert.deepEqual([all.items.length,all.detailCount,all.truncated,all.from,all.to],[55,55,false,'2026-11-01','2026-11-30']);
  assert.equal(all.checks,undefined,'내려받기에는 점검을 붙이지 않는다');
  assert.ok(all.items.every(row=>row.event_date===event&&row.components.length));
  assert.equal((await api(range+'&export=1&day=2026-11-21')).items.length,0,'날짜를 고르면 그 날짜만');
});

test('온라인 결제와 같은 금액의 수기 수납이 같은 무렵에 있으면 두 번 적은 것으로 의심한다',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-17T03:00:00Z')});
  const {db,api}=fixture({booking:true,date:event});
  t.after(()=>db.close());
  // 실제로 본 모양: 출장뷔페 결제 링크(예약 연결 없음)로 받은 돈을 예약에 '기타' 수납으로 한 번 더 적음
  db.prepare("UPDATE bookings SET amount=1914000 WHERE booking_code='BK-TEST'").run();
  order(db,'CATERING-LINK',{price:1914000});
  db.prepare("UPDATE orders SET paid_at='2026-11-08 02:00:00' WHERE oid='CATERING-LINK'").run();
  entry(db,'BK-TEST',1914000,{note:'2026-11-08 · 기타'});
  // 같은 금액이어도 처리일이 멀면 다른 돈으로 본다
  booking(db,'BK-OTHER',{amount:300000});entry(db,'BK-OTHER',300000,{note:'2026-11-20 · 현금'});
  order(db,'FAR',{price:300000});
  // 문의를 거쳐 같은 예약으로 이어진 결제는 3일 안이면 짝으로 본다
  order(db,'INQ-SAME',{inquiry:'MS-TEST',price:120000});
  db.prepare("UPDATE orders SET paid_at='2026-11-05 02:00:00' WHERE oid='INQ-SAME'").run();
  entry(db,'BK-TEST',120000,{note:'2026-11-07 · 계좌이체 · 수납계좌: 블랭크'});
  const r=await api(range),dup=find(r,'possible_duplicate');
  assert.equal(dup.level,'warn');
  assert.deepEqual(dup.rows.map(row=>[row.ref,row.booking_code,row.amount]).sort(),[['CATERING-LINK','BK-TEST',1914000],['INQ-SAME','BK-TEST',120000]]);
  assert.equal(dup.amount,2034000);
  assert.ok(dup.rows.every(row=>row.pair_movement_id.startsWith('entry:')));
  assert.equal(find(r,'inquiry_unlinked').count,0,'짝으로 잡힌 문의 단계 결제는 따로 다시 세지 않는다');
  assert.match(find(r,'excess_paid').note,/보증금을 이용료 수납으로/);
});
