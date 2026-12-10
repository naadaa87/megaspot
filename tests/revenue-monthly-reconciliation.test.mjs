import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/admin-fixture.mjs';
import {ensureSchema} from '../functions/api/_lib.js';
import {onRequest as middleware} from '../functions/api/_middleware.js';
import {calculateBookingProfit,profitPolicy} from '../functions/api/_revenue_profit.js';

const first='megaspot-gundae',second='megaspot-gundae-2',day='2026-12-20',stamp='2026-12-01 03:00:00';
const query='from=2026-12-01&to=2026-12-31',path='revenue/profit?'+query;
const buffet={status:'confirmed',course:'classic',people:20,bill_people:20,fee:100000,supply:1100000,vat:110000,total:1210000,
  lines:[{key:'course',label:'출장뷔페 코스',qty:20,unitPrice:50000,amount:1000000},{key:'delivery',label:'출장·세팅비',qty:1,unitPrice:100000,amount:100000}]};
function setup(t) {
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-10T00:00:00Z')});
  const f=fixture({booking:false});t.after(()=>f.db.close());return f;
}
function booking(db,code,{rental=500000,core,extras=[],amount,space=first,date=day,status='confirmed',options={},quote=true}={}) {
  const lines=core||[{label:'공간 대관료',amount:rental}],subtotal=lines.reduce((sum,line)=>sum+(line.amount||0),0);
  const total=amount===undefined?subtotal+extras.reduce((sum,line)=>sum+(line.amount||0),0):amount,ref='MS-MONTH-'+code;
  const data={date,space_id:space,total,options,phone:'01099998888',email:'private-evidence@example.test',message:'PRIVATE-MONTHLY-INQUIRY'};
  db.prepare(`INSERT INTO inquiries(ref,space_id,status,name,phone,event_date,data,created_at) VALUES(?,?,'예약 확정',?,'01099998888',?,?,?)`)
    .run(ref,space,'합계 검증 '+code,date,JSON.stringify(data),stamp);
  db.prepare(`INSERT INTO bookings(booking_code,inquiry_ref,space_id,customer_name,phone,phone_last4,date,headcount,status,amount,start_h,end_h,created_at)
    VALUES(?,?,?,?,'01099998888','8888',?,50,?,?,10,17,?)`).run(code,ref,space,'합계 검증 '+code,date,status,total,stamp);
  if(quote)db.prepare('INSERT INTO quotes(quote_no,inquiry_ref,customer,event_date,total,data,created_at) VALUES(?,?,?,?,?,?,?)')
    .run('Q-MONTH-'+code,ref,'합계 검증 '+code,date,total??0,JSON.stringify({input:{space,date,opts:options},subtotal,discount:0,lines,extras,total}),stamp);
  return ref;
}
function payment(db,code,amount,kind='receipt') {
  db.prepare('INSERT INTO booking_payment_entries(booking_code,request_id,kind,amount,created_at) VALUES(?,?,?,?,?)')
    .run(code,crypto.randomUUID(),kind,amount,stamp);
}
function parking(db,oid,{price=12000,cost=6000,date=day,bookingCode=null,test=0,status='applied'}={}) {
  db.prepare(`INSERT INTO orders(oid,product_id,title,price,buyer_name,buyer_phone,data,status,test,booking_code,paid_at,created_at)
    VALUES(?,'parking-3h','합계 검증 주차권',?,'가상 주차 고객','01099998888','{}','paid',?,?,?,?)`).run(oid,price,test,bookingCode,stamp,stamp);
  db.prepare(`INSERT INTO parking_orders(oid,plate,visit_date,ticket,hours,token_hash,status,free_hours,paid_hours,cost,applied_at,created_at,updated_at)
    VALUES(?,'123가4567',?,'3h',3,?,?,1,2,?,?,?,?)`).run(oid,date,'hash-'+oid,status,cost,status==='applied'?stamp:null,stamp,stamp);
}
function populate(db) {
  booking(db,'UNPAID');
  booking(db,'PART-FOOD',{rental:100000,extras:[{kind:'catering',label:'출장뷔페',amount:1210000,catering:buffet}]});
  booking(db,'UNKNOWN-COST',{rental:300000,extras:[{label:'장비 대여',amount:150000}]});
  payment(db,'PART-FOOD',100000);payment(db,'PART-FOOD',20000,'refund');
}
function exact(report) {
  assert.equal(report.composition.total,report.summary.contractAmount);
  assert.equal(report.composition.categories.reduce((sum,row)=>sum+row.amount,0),report.composition.total);
  assert.equal(report.composition.components.reduce((sum,row)=>sum+row.amount,0),report.composition.total);
  for(const item of report.items)if(item.contractAmount!=null)
    assert.equal(item.composition.components.reduce((sum,row)=>sum+row.amount,0),item.contractAmount,item.booking_code);
}

test('식음료 수량은 라벨의 1병 표기보다 저장된 전체 수량을 우선하고 새 옵션 마진을 적용한다',async t=>{
  const policy={...profitPolicy(),foodExtraRules:{soju:{unitMargin:500}}};
  const item=calculateBookingProfit({booking_code:'QUANTITY',event_date:day,space_id:first,settlement:{amount:150000}},
    {sibling_count:1,inquiry_data:{},quote_data:{total:150000,subtotal:0,discount:0,options:{},lines:[],
      extras:[{label:'소주 1병 2,500원 × 60병',qty:'60병',amount:150000}]}},policy);
  assert.equal(item.lines[0].quantity,60);assert.equal(item.serviceCost,120000);assert.equal(item.profit,30000);
  const {db,api}=setup(t);
  booking(db,'NEW-MARGINS',{core:[{label:'공간 대관료',amount:500000},{label:'테이블 세팅',amount:320000},{label:'현수막',amount:120000}],options:{table_setup:{count:16},banner:true}});
  const report=await api(path),bookingItem=report.items[0];
  assert.equal(bookingItem.lines.find(line=>line.kind==='table_setup').cost,0);
  assert.equal(bookingItem.lines.find(line=>line.kind==='banner').cost,40000);
  assert.equal(bookingItem.profit,900000);
});

test('KT&G의 136만원 구성에서 6만원을 할인해도 계약 130만원과 청소·현수막 전체 원가 13만원을 유지한다',async t=>{
  const {db,api}=setup(t),code='MS-2610-55AC',date='2026-12-09';
  const core=[{label:'공간 대관료',amount:790000},{label:'인원 추가',amount:250000},
    {label:'청소지원',amount:200000},{label:'현수막',amount:120000}];
  const ref=booking(db,code,{core,amount:1300000,date,options:{cleaning:true,banner:true}});
  const saved=db.prepare('SELECT data FROM quotes WHERE inquiry_ref=?').get(ref),snapshot=JSON.parse(saved.data);
  snapshot.discount=60000;snapshot.discountWhy='확정 계약 할인';
  db.prepare('UPDATE quotes SET data=? WHERE inquiry_ref=?').run(JSON.stringify(snapshot),ref);
  const before={booking:db.prepare('SELECT amount,date FROM bookings WHERE booking_code=?').get(code),
    quote:db.prepare('SELECT total,data FROM quotes WHERE inquiry_ref=?').get(ref)};
  const report=await api(path),item=report.items.find(row=>row.booking_code===code),headline=(await api('revenue?'+query)).bookingSummary;
  exact(report);assert.equal(headline.booked,1300000);assert.equal(item.date,date);assert.equal(item.contractAmount,1300000);
  assert.equal(item.complete,true);assert.equal(item.serviceCost,130000);assert.equal(item.profit,1170000);
  assert.equal(report.summary.totalCost,130000);assert.equal(report.summary.totalProfit,1170000);assert.equal(report.summary.unknownBookingCount,0);
  const expected={rental:730000,people:250000,cleaning:200000,banner:120000};
  assert.deepEqual(Object.fromEntries(item.composition.components.map(row=>[row.id,row.amount])),expected);
  for(const [kind,sale]of Object.entries(expected))assert.equal(item.lines.find(row=>row.kind===kind).sale,sale,kind);
  const cleaning=item.lines.find(row=>row.kind==='cleaning'),banner=item.lines.find(row=>row.kind==='banner');
  assert.equal(cleaning.cost,90000);assert.equal(cleaning.profit,110000);
  assert.equal(banner.cost,40000);assert.equal(banner.profit,80000);
  assert.equal(report.composition.unclassifiedAmount,0);
  assert.equal(report.composition.categories.find(row=>row.id==='rental').amount,980000);
  assert.equal(report.composition.categories.find(row=>row.id==='cleaning').amount,200000);
  assert.equal(report.composition.categories.find(row=>row.id==='banner').amount,120000);
  assert.equal(report.composition.categories.find(row=>row.id==='addons').amount,0);
  assert.deepEqual(db.prepare('SELECT amount,date FROM bookings WHERE booking_code=?').get(code),before.booking);
  assert.deepEqual(db.prepare('SELECT total,data FROM quotes WHERE inquiry_ref=?').get(ref),before.quote);
});

test('별도 지정이 없는 견적 할인도 예약 구성·원가·수납 분석에서 여러 공간료 행에만 반영한다',async t=>{
  const {db,api}=setup(t),code='RENTAL-DISCOUNT';
  const core=[{label:'공간료 · 낮',amount:70000},{label:'공간료 · 저녁',amount:720000},{label:'인원',amount:250000},
    {label:'청소지원',amount:200000},{label:'현수막',amount:120000}];
  const ref=booking(db,code,{core,amount:1300000,options:{cleaning:true,banner:true}});
  db.prepare("UPDATE quotes SET data=json_set(data,'$.discount',60000) WHERE inquiry_ref=?").run(ref);
  payment(db,code,1300000);
  const report=await api(path),receipts=await api('revenue?'+query),item=report.items[0];
  exact(report);
  for(const [id,expected] of Object.entries({rental:730000,people:250000,cleaning:200000,banner:120000})){
    assert.equal(item.composition.components.filter(row=>row.id===id).reduce((sum,row)=>sum+row.amount,0),expected);
    assert.equal(item.lines.filter(row=>row.kind===id).reduce((sum,row)=>sum+row.sale,0),expected);
    assert.equal(receipts.items[0].components.find(row=>row.id===id).amount,expected);
  }
  assert.equal(item.serviceCost,130000);assert.equal(item.profit,1170000);
});

test('월별 구성은 미수납·부분 수납·원가 미확인 매출까지 전체 예약금액과 정확히 맞는다',async t=>{
  const {db,api}=setup(t);populate(db);
  const r=await api(path),headline=(await api('revenue?'+query)).bookingSummary;
  assert.equal(headline.booked,2260000);assert.equal(headline.netReceived,80000);
  assert.equal(r.summary.contractAmount,headline.booked);assert.equal(r.composition.bookingCount,3);exact(r);
  assert.equal(r.composition.unclassifiedAmount,0);
  assert.equal(r.composition.categories.find(row=>row.id==='rental').amount,900000);
  assert.equal(r.composition.categories.find(row=>row.id==='food').amount,1210000);
  assert.equal(r.composition.categories.find(row=>row.id==='addons').amount,150000);
  const other=r.services.find(row=>row.kind==='other');
  assert.equal(other.saleAmount,150000);assert.equal(other.knownSale,0);assert.equal(other.unknownCount,1);
  assert.equal(r.items.find(row=>row.booking_code==='UNKNOWN-COST').serviceCost,null);
  assert.equal(r.items.find(row=>row.booking_code==='UNPAID').serviceCost,0);
  assert.equal(r.summary.totalCost,null,'원가 미확인을 0원으로 확정하지 않는다');
  assert.equal(r.summary.totalProfit,null);
});

test('구성 상세 조건은 예약 목록만 좁히고 월별 합계·수납 필터와 독립적이다',async t=>{
  const {db,api}=setup(t);populate(db);
  booking(db,'NAMED-OPTIONS',{extras:[
    {label:'청소지원',amount:200000},{label:'현수막',amount:120000},
    {label:'테이블 세팅',amount:40000},{label:'현장 매니저',amount:100000}
  ]});
  const baseline=await api(path);
  const filters=[['detail_category=food',['PART-FOOD']],['detail_component=catering',['PART-FOOD']],['detail_component=other',['UNKNOWN-COST']],
    ['detail_category=addons',['UNKNOWN-COST']],['detail_category=parking',[]],
    ...['cleaning','banner','table_setup','manager'].map(id=>['detail_category='+id,['NAMED-OPTIONS']])];
  for(const [filter,codes]of filters) {
    const r=await api(path+'&'+filter);exact(r);
    assert.deepEqual(r.items.map(row=>row.booking_code),codes,filter);
    assert.equal(r.detailCount,codes.length);assert.deepEqual(r.summary,baseline.summary);assert.deepEqual(r.composition,baseline.composition);
    assert.deepEqual(r.monthly,baseline.monthly);assert.deepEqual(r.parking,baseline.parking);
  }
  const filtered=await api(path+'&category=parking&component=cleaning&channel=payapp&basis=processed&method=현금&day=2026-12-31');
  assert.deepEqual(filtered,baseline,'수납 분석의 조건이 예약금액 구성과 이익을 바꾸지 않는다');
  for(const suffix of ['detail_category=unknown','detail_component=unknown'])await api(path+'&'+suffix,'GET',undefined,400);
});

test('별도 판매 주차권은 실제 저장 원가로 계산하고 예약 구성 합계에 끼워 넣지 않는다',async t=>{
  const {db,api}=setup(t);booking(db,'VENUE');
  parking(db,'PARK-SEPARATE');parking(db,'PARK-LINKED',{bookingCode:'VENUE'});
  parking(db,'PARK-OUTSIDE',{date:'2027-01-01'});parking(db,'PARK-TEST',{test:1});
  const r=await api(path);exact(r);
  assert.equal(r.summary.contractAmount,500000);assert.equal(r.composition.total,500000);
  assert.equal(r.composition.categories.find(row=>row.id==='parking').amount,0);
  assert.equal(r.parking.sale,12000);assert.equal(r.parking.cost,6000);assert.equal(r.parking.profit,6000);
  assert.equal(r.parking.orderCount,1);assert.equal(r.parking.items[0].oid,'PARK-SEPARATE');
  assert.equal((await api(path+'&space='+first)).parking.sale,0);
  const shared=await api(path+'&space=unassigned');assert.equal(shared.composition.total,0);assert.equal(shared.parking.sale,12000);
});

test('구성 미정 잔액·금액 미정·무료·음수 추가 할인은 명시적으로 구분하면서 합계를 보존한다',async t=>{
  const {db,api}=setup(t);
  booking(db,'INCLUDED-OPTION',{core:[{label:'공간·옵션 협의 금액',amount:500000},{label:'청소지원',amount:null}],extras:[{label:'장비 대여',amount:100000}],options:{cleaning:true}});
  booking(db,'NEGATIVE-EXTRA',{rental:1000000,extras:[{label:'수기 할인',amount:-100000}],amount:900000});
  booking(db,'UNPRICED',{amount:null,quote:false});booking(db,'FREE',{rental:0});
  const r=await api(path);exact(r);
  assert.equal(r.summary.contractAmount,1500000);assert.equal(r.composition.total,1500000);
  assert.equal(r.composition.unpricedBookingCount,1);assert.equal(r.composition.bookingCount,4);
  assert.equal(r.composition.categories.find(row=>row.id==='unclassified').amount,1400000);
  assert.equal(r.composition.categories.find(row=>row.id==='addons').amount,100000);
  const negative=r.items.find(row=>row.booking_code==='NEGATIVE-EXTRA');
  assert.equal(negative.composition.unclassifiedAmount,900000);assert.equal(negative.profit,null);
  assert.equal(r.items.find(row=>row.booking_code==='UNPRICED').composition.total,null);
  assert.equal(r.items.find(row=>row.booking_code==='FREE').profit,0);
});

test('월별 구성·서비스 상세·별도 주차 분석은 원본 쓰기·고객 정보 노출·알림 발송 없이 조회한다',async t=>{
  const f=setup(t);populate(f.db);parking(f.db,'PARK-READ');await ensureSchema(f.env);
  const tables=['bookings','inquiries','quotes','booking_payment_entries','orders','parking_orders','settings','event_log'];
  const snapshot=()=>JSON.stringify(tables.map(table=>[table,f.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
  const before=snapshot(),prepare=f.env.DB.prepare.bind(f.env.DB);
  f.env.DB.prepare=sql=>{assert.match(sql.trim(),/^(SELECT|WITH)\b/i);return prepare(sql);};
  for(const suffix of ['','&detail_category=food','&detail_component=other']) {
    const jobs=[],request=new Request('https://local.test/api/admin/'+path+suffix,{headers:{'x-admin-key':f.env.ADMIN_KEY}});
    const response=await middleware({env:f.env,request,next:()=>f.handle(request),waitUntil:job=>jobs.push(job)});
    assert.equal(response.status,200);assert.equal(jobs.length,0);const r=await response.json();exact(r);
    assert.doesNotMatch(JSON.stringify(r),/PRIVATE-MONTHLY-INQUIRY|private-evidence@example\.test|01099998888|123가4567|token_hash|inquiry_data|quote_data/);
    assert.equal(snapshot(),before);
  }
  assert.equal((await f.handle(new Request('https://local.test/api/admin/'+path))).status,401);
});
