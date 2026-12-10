import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeContractSource} from '../functions/api/_revenue_contract_sources.js';
import {calculateBookingProfit,profitPolicy} from '../functions/api/_revenue_profit.js';
import {bookingContractComposition} from '../functions/api/_revenue_composition.js';
import {fixture} from './helpers/admin-fixture.mjs';

const second='megaspot-gundae-2',first='megaspot-gundae';
const packageEstimate=`[메가스팟 건대 2호 예상 금액] 요금표 v1.1 · 2026년 10월 23일 기준
이용일: 2026년 12월 18일(금) → 12월 금요일 · 성수기 요금
시간: 10:00 – 다음 날 00:00 (14시간) · 올데이 패키지
인원: 130명 (기준 50명 + 80명)
모임: 단체 파티·기념행사
--------------------
공간료 올데이 패키지 1,445,000원 (시간 요금 2,019,000원 → 28% 할인)
인원 추가 80명 × 10,000원 = 800,000원
뒷정리·청소 지원 1회 = 200,000원
현수막 제작 1장 = 120,000원
--------------------
합계 2,565,000원 (부가세 포함)
보증금 150,000원 별도 (이용 뒤 반환)
※ 성수기 요금(12월 금요일 기준)으로 계산했습니다.`;

function packageBooking(){return {booking_code:'SAVED-PACKAGE',event_date:'2026-12-18',space_id:second,start_h:10,end_h:24,settlement:{amount:2565000,booking_status:'confirmed'}};}
function packageSource(){return {inquiry_date:'2026-12-18',inquiry_space:second,event_sibling_count:1,sibling_count:1,booking_headcount:130,quote_data:null,
  inquiry_data:{total:2565000,options:{cleaning:true,banner:true},estimate:packageEstimate}};}
function manualBooking(){return {booking_code:'SAVED-MANUAL',event_date:'2026-12-07',space_id:first,start_h:12,end_h:21,settlement:{amount:6080000,booking_status:'confirmed'}};}
function manualSource(){return {inquiry_date:'2026-12-07',inquiry_space:first,event_sibling_count:1,sibling_count:1,booking_headcount:100,
  inquiry_data:{total:6080000,option_extras:[{label:'당일권 차량 9대',amount:270000}],option_extras_amount:270000},
  quote_data:{event_date:'2026-12-07',space:first,total:5810000,subtotal:1630000,discount:0,
    lines:[{label:'공간료 · 낮',amount:350000},{label:'공간료 · 저녁',amount:480000},{label:'성수기 포함 인원 가산',amount:300000},{label:'인원',amount:500000}],
    extras:[{kind:'reception',label:'케이터링',amount:4180000,reception:{status:'confirmed',course:'cf-classic',people:100,food:3500000,fee:300000,supply:3800000,vat:380000,total:4180000,vat_excluded:true}}]}};}

test('저장된 패키지·다음 날 시각·청소·현수막을 같은 예약의 구성과 원가에 사용한다',()=>{
  const booking=packageBooking(),source=packageSource(),before=JSON.stringify(source),normalized=normalizeContractSource(booking,source);
  assert.equal(normalized.quote_data.total,2565000);assert.equal(normalized.quote_data.source,'inquiry-estimate');
  assert.deepEqual(normalized.quote_data.lines.map(line=>line.amount),[1445000,800000,200000,120000]);
  assert.equal(JSON.stringify(source),before,'원문의 저장 내역은 변경하지 않는다');
  const profit=calculateBookingProfit(booking,normalized,profitPolicy());
  assert.equal(profit.complete,true);assert.equal(profit.serviceCost,130000);assert.equal(profit.profit,2435000);
  const composition=bookingContractComposition(booking,normalized,profit);
  assert.equal(composition.components.reduce((sum,line)=>sum+line.amount,0),2565000);assert.equal(composition.unclassifiedAmount,0);
  assert.equal(composition.components.find(line=>line.id==='banner').amount,120000);
});

test('패키지의 날짜·시간·인원·금액·옵션이 달라지면 과거 내역을 가져오지 않는다',()=>{
  const changes=[
    source=>source.inquiry_data.estimate=packageEstimate.replace('2026년 12월 18일','2026년 12월 17일'),
    source=>source.inquiry_data.estimate=packageEstimate.replace('다음 날 00:00','00:00'),
    source=>source.inquiry_data.estimate=packageEstimate.replace('(14시간)','(13시간)'),
    source=>source.inquiry_data.estimate=packageEstimate.replace(' · 올데이 패키지',' · 낮 패키지'),
    source=>source.inquiry_data.estimate=packageEstimate.replace('인원: 130명','인원: 129명'),
    source=>source.inquiry_data.estimate=packageEstimate.replace('합계 2,565,000원','합계 2,564,000원'),
    source=>source.inquiry_data.options.banner=false,
    source=>source.inquiry_data.options.xbanner=true,
    source=>source.inquiry_data.estimate=packageEstimate.replace('현수막 제작 1장 = 120,000원','현수막 제작 2장 = 120,000원'),
    source=>source.inquiry_data.estimate=packageEstimate.replace('현수막 제작 1장 = 120,000원','현수막 제작 1장 = 60,000원\n현수막 제작 1장 = 60,000원'),
    source=>source.event_sibling_count=2,
    source=>source.inquiry_date='2026-12-17',
    source=>source.inquiry_space=first
  ];
  for(const change of changes){const source=packageSource();change(source);assert.equal(normalizeContractSource(packageBooking(),source).quote_data,null);}
  const wrongDay=packageBooking();wrongDay.event_date='2026-12-19';
  assert.equal(normalizeContractSource(wrongDay,packageSource()).quote_data,null,'예약일이 옮겨진 경우 원래 저장일 계산을 재사용하지 않는다');
});

test('저장 패키지로 미확정 식음료 포함 범위를 덮지 않는다',()=>{
  for(const kind of ['catering','reception','cocktail']) {
    const source=packageSource();source.inquiry_data[kind]={status:'confirmed',total:100000};
    assert.equal(normalizeContractSource(packageBooking(),source).quote_data,null,kind);
  }
  const source=packageSource();source.inquiry_data.catering={status:'confirmed',total:100000};source.inquiry_data.catering_in_quote=false;
  assert.ok(normalizeContractSource(packageBooking(),source).quote_data,'명시적으로 별도인 식음료는 포함하지 않는다');
});

test('날짜가 일치하는 견적에 누락된 저장 기타 옵션을 정확히 더해 계약금액을 맞춘다',()=>{
  const booking=manualBooking(),source=manualSource(),before=JSON.stringify(source),normalized=normalizeContractSource(booking,source);
  assert.equal(normalized.quote_data.total,6080000);assert.equal(normalized.quote_data.source,'quote-with-saved-options');
  assert.deepEqual(normalized.quote_data.extras.at(-1),{label:'당일권 차량 9대',amount:270000,kind:'parking'});
  assert.equal(JSON.stringify(source),before);assert.equal(source.quote_data.total,5810000);
  const composition=bookingContractComposition(booking,normalized,{});
  assert.equal(composition.components.reduce((sum,row)=>sum+row.amount,0),6080000);assert.equal(composition.unclassifiedAmount,0);
  assert.equal(composition.components.find(row=>row.id==='parking').amount,270000);
});

test('이미 반영한 항목은 중복하지 않고 변경·범위·합계 불일치는 원래 견적을 유지한다',()=>{
  const changes=[
    source=>source.quote_data.event_date='2026-12-08',
    source=>delete source.quote_data.event_date,
    source=>source.quote_data.space=second,
    source=>source.inquiry_date='2026-12-08',
    source=>source.event_sibling_count=2,
    source=>source.inquiry_data.option_extras[0].amount=260000,
    source=>source.inquiry_data.option_extras_amount=260000,
    source=>source.quote_data.lines[0].amount=340000,
    source=>source.quote_data.extras.push({label:'당일권 차량 9대',amount:260000}),
    source=>source.quote_data.extras[0].amount=null,
    source=>source.quote_data.discount=2000000
  ];
  for(const change of changes){const source=manualSource();change(source);const original=source.quote_data;assert.equal(normalizeContractSource(manualBooking(),source).quote_data,original);}
  const complete=manualSource();complete.quote_data.total=6080000;complete.quote_data.extras.push({label:'당일권 차량 9대',amount:270000});
  assert.equal(normalizeContractSource(manualBooking(),complete).quote_data.extras.length,2,'이미 맞는 계약을 다시 늘리지 않는다');
  const partiallyIncluded=manualSource();partiallyIncluded.quote_data.total=5910000;partiallyIncluded.quote_data.extras.push({label:'등록비',amount:100000});
  partiallyIncluded.inquiry_data.option_extras.unshift({label:'등록비',amount:100000});partiallyIncluded.inquiry_data.option_extras_amount=370000;
  const normalized=normalizeContractSource(manualBooking(),partiallyIncluded);
  assert.equal(normalized.quote_data.total,5910000,'누락분만으로 현재 계약금액과 일치하지 않으면 보정하지 않는다');
  const matching=manualBooking();matching.settlement.amount=6180000;
  const completed=normalizeContractSource(matching,partiallyIncluded);
  assert.equal(completed.quote_data.total,6180000);
  assert.equal(completed.quote_data.extras.filter(row=>row.label==='등록비').length,1,'이전에 반영된 동일 기타 옵션은 한 번만 사용한다');
});

test('운영 API가 저장 패키지와 추가 주차 옵션을 같은 읽기 전용 구성 근거로 조회한다',async t=>{
  const f=fixture({booking:false});t.after(()=>f.db.close());
  const stamp='2026-12-01 03:00:00';
  for(const [booking,source]of [[packageBooking(),packageSource()],[manualBooking(),manualSource()]]) {
    const ref='MS-SOURCE-'+booking.booking_code;
    f.db.prepare(`INSERT INTO inquiries(ref,space_id,status,name,event_date,data,created_at) VALUES(?,?,'예약 확정',?,?,?,?)`)
      .run(ref,booking.space_id,booking.booking_code,booking.event_date,JSON.stringify(source.inquiry_data),stamp);
    f.db.prepare(`INSERT INTO bookings(booking_code,inquiry_ref,space_id,customer_name,phone,phone_last4,date,headcount,status,amount,start_h,end_h,created_at)
      VALUES(?,?,?,?,'01012345678','5678',?,?,'confirmed',?,?,?,?)`)
      .run(booking.booking_code,ref,booking.space_id,booking.booking_code,booking.event_date,source.booking_headcount,booking.settlement.amount,booking.start_h,booking.end_h,stamp);
    if(source.quote_data) {
      const quote=source.quote_data;
      f.db.prepare('INSERT INTO quotes(quote_no,inquiry_ref,customer,event_date,total,data,created_at) VALUES(?,?,?,?,?,?,?)')
        .run('Q-SOURCE',ref,'저장 견적',booking.event_date,quote.total,JSON.stringify({...quote,input:{space:booking.space_id}}),stamp);
    }
  }
  const snapshot=()=>JSON.stringify(['bookings','inquiries','quotes'].map(table=>f.db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()));
  const before=snapshot(),report=await f.api('revenue/profit?from=2026-12-01&to=2026-12-31');
  const packageItem=report.items.find(item=>item.booking_code==='SAVED-PACKAGE'),manualItem=report.items.find(item=>item.booking_code==='SAVED-MANUAL');
  assert.equal(packageItem.composition.total,2565000);assert.equal(packageItem.composition.unclassifiedAmount,0);assert.equal(packageItem.profit,2435000);
  assert.equal(manualItem.composition.total,6080000);assert.equal(manualItem.composition.unclassifiedAmount,0);
  assert.equal(manualItem.composition.components.find(row=>row.id==='parking').amount,270000);
  assert.equal(report.summary.contractAmount,8645000);assert.equal(snapshot(),before);
});
