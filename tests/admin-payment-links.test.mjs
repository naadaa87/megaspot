import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../assets/js/pages/admin-payment-links.js',import.meta.url),'utf8');
const context=vm.createContext({module:{exports:{}},URL});
vm.runInContext(source,context);
const {clean,inquiryFields,createFlow,safeUrl,preview,kstLabel,settlementSummary,createSettlementLookup}=context.module.exports;
const plain=value=>JSON.parse(JSON.stringify(value));
const input=extra=>({service:'rental',purpose:'deposit',title:'  대관비 예약금  ',description:'  행사 준비·공간 사용  ',amount:'300000',event_date:'2026-12-20',space_id:'megaspot-gundae',headcount:'50',start_h:'10',end_h:'17',booking_code:' bk-test ',expires_on:'2026-12-04',...extra});
const normalize=value=>clean(value,'2026-11-27','2027-02-25');

test('작성 값은 금액·선택 이용 정보·예약 연결을 정리하고 예약금 구분을 유지한다',()=>{
  const result=normalize(input());assert.equal(result.ok,true);
  assert.deepEqual(plain(result.body),{service:'rental',purpose:'deposit',title:'대관비 예약금',description:'행사 준비·공간 사용',amount:300000,event_date:'2026-12-20',space_id:'megaspot-gundae',headcount:50,start_h:10,end_h:17,booking_code:'BK-TEST',expires_on:'2026-12-04'});
  const optional=normalize(input({service:'catering',purpose:'balance',event_date:'',space_id:'',headcount:'',start_h:'',end_h:'',booking_code:''}));
  assert.equal(optional.ok,true);for(const key of ['event_date','space_id','headcount','start_h','end_h','booking_code'])assert.equal(Object.hasOwn(optional.body,key),false);
  assert.equal(normalize(input({amount:100000000,start_h:'0',end_h:'0.5'})).ok,true);
});

test('선택한 문의번호는 직접 입력한 예약번호와 동시에 전송할 수 없다',()=>{
  const result=normalize(input({inquiry_ref:' ms-inquiry ',booking_code:''}));
  assert.equal(result.ok,true);
  assert.equal(result.body.inquiry_ref,'MS-INQUIRY');
  assert.equal(Object.hasOwn(result.body,'booking_code'),false);
  assert.equal(normalize(input({inquiry_ref:'MS-INQUIRY'})).field,'inquiry_ref');
  assert.equal(normalize(input({inquiry_ref:'<script>',booking_code:''})).field,'inquiry_ref');
});

test('문의에서 결제 안내에 사용할 수 있는 날짜·공간·인원·시간만 가져온다',()=>{
  const item={ref:'MS-INQUIRY',name:'고객',phone_last4:'5678',amount:380000,booking_code:'BK-1',event_date:'2026-12-09',space_id:'megaspot-gundae-2',headcount:150,start_h:18.5,end_h:29};
  assert.deepEqual(plain(inquiryFields(item)),{event_date:'2026-12-09',space_id:'megaspot-gundae-2',headcount:'150',start_h:'18.5',end_h:'29'});
  const empty={event_date:'',space_id:'',headcount:'',start_h:'',end_h:''};
  assert.deepEqual(plain(inquiryFields({event_date:'2026-02-31',space_id:'request',headcount:0,start_h:16,end_h:15})),empty);
  assert.deepEqual(plain(inquiryFields({...item,start_h:null})),{...plain(inquiryFields(item)),start_h:'',end_h:''});
  assert.deepEqual(plain(inquiryFields(null)),empty);
});

test('다른 문의를 선택하거나 연결을 해제하면 이전 금액·연결·고객용 조건을 재사용하지 않는다',()=>{
  const fields=['title','description','amount','booking_code','event_date','space_id','headcount','start_h','end_h'];
  const control=value=>({value,focused:false,focus(){this.focused=true;}});
  const elements=Object.fromEntries(fields.map(field=>[field,control('이전 값')]));
  const ui={'#apl-legacy-booking':{open:true},'#apl-error':{hidden:false},'#apl-save-state':{textContent:'링크를 저장했습니다.'},'#apl-created':{hidden:false}};
  let resets=0, searches=0;
  const lookups=[],settlementPanel=control('');
  const c={selectedInquiry:{ref:'MS-FIRST'},form:{elements},q:key=>ui[key],inquiryFields,inquiryQuery:control('첫째 고객'),
    autoTitle(){elements.title.value='기본 제목';},applyPreset(){elements.description.value='기본 안내';},
    showInquiryPicker(){},renderInquirySelection(){},repaint(){},creator:{reset(){resets++;}},searchInquiries(){searches++;},
    settlementPanels:{inquiry_ref:settlementPanel},lookupSettlement(...args){lookups.push(args);}};
  vm.createContext(c);
  vm.runInContext(source.slice(source.indexOf('  function selectInquiry('),source.indexOf('  function reset(){\n    form.reset()')),c);
  const second={ref:'MS-SECOND',event_date:'2026-12-10',space_id:'megaspot-gundae',start_h:0,end_h:4,headcount:50};
  c.selectInquiry(second);
  assert.equal(c.selectedInquiry.ref,'MS-SECOND');
  assert.equal(elements.title.value,'기본 제목');
  assert.equal(elements.description.value,'기본 안내');
  assert.equal(elements.amount.value,'');
  assert.equal(elements.booking_code.value,'');
  assert.equal(elements.event_date.value,'2026-12-10');
  assert.equal(elements.space_id.value,'megaspot-gundae');
  assert.equal(elements.headcount.value,'50');
  assert.equal(elements.start_h.value,'0');
  assert.equal(elements.end_h.value,'4');
  assert.equal(elements.amount.focused,false);
  assert.equal(settlementPanel.focused,true);
  assert.deepEqual(lookups,[['inquiry_ref','MS-SECOND']]);
  assert.equal(ui['#apl-created'].hidden,true);
  elements.amount.value='400000';
  c.selectInquiry(second);
  assert.equal(elements.amount.value,'400000');
  c.selectInquiry({...second,event_date:'2026-12-11'});
  assert.equal(elements.event_date.value,'2026-12-11');
  assert.equal(elements.amount.value,'');
  c.selectInquiry(null);
  assert.equal(c.selectedInquiry,null);
  assert.equal(elements.amount.value,'');
  assert.equal(elements.event_date.value,'');
  assert.equal(elements.headcount.value,'');
  assert.equal(c.inquiryQuery.focused,true);
  assert.equal(searches,1);
  assert.equal(resets,3);
  assert.deepEqual(lookups,[['inquiry_ref','MS-SECOND'],['inquiry_ref','MS-SECOND'],['inquiry_ref','MS-SECOND'],[]]);
});

test('문의의 대관 이용 정보는 확정된 값만 고정하고 식음료 이용 정보는 따로 입력할 수 있다',()=>{
  const controls=Object.fromEntries(Object.keys(inquiryFields(null)).map(key=>[key,{value:'',disabled:false}]));
  controls.service={value:'rental'};
  const context={selectedInquiry:{event_date:'2026-12-10',headcount:50},form:{elements:controls},saving:false,inquiryFields};
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('  function syncInquiryFields('),source.indexOf('  function renderInquirySelection(')),context);
  context.syncInquiryFields();
  assert.deepEqual(controls.event_date,{value:'2026-12-10',disabled:true});
  assert.deepEqual(controls.space_id,{value:'',disabled:false});
  context.selectedInquiry.booking_code='BK-1';
  context.syncInquiryFields();
  assert.equal(controls.space_id.disabled,true);
  controls.service.value='catering';
  context.syncInquiryFields();
  assert.equal(controls.event_date.disabled,false);
  assert.equal(controls.space_id.disabled,false);
});

test('잘못된 금액·필드·만료일은 저장 전 해당 항목 오류로 차단한다',()=>{
  const invalid=[
    [{amount:999},'amount'],[{amount:100000001},'amount'],[{amount:1000.5},'amount'],[{amount:'invalid'},'amount'],
    [{service:'constructor'},'service'],[{purpose:'guarantee'},'purpose'],[{title:' '},'title'],[{title:'가'.repeat(101)},'title'],
    [{description:'가'.repeat(3001)},'description'],[{description:'  '},'description'],[{title:'https://example.test'},'title'],[{event_date:'2026-02-31'},'event_date'],[{space_id:'unknown'},'space_id'],
    [{headcount:'0'},'headcount'],[{headcount:1.5},'headcount'],[{start_h:'17',end_h:'10'},'start_h'],[{start_h:'',end_h:'17'},'start_h'],[{start_h:'10.25',end_h:'17'},'start_h'],
    [{booking_code:'<script>'},'booking_code'],[{booking_code:'B'.repeat(41)},'booking_code'],[{expires_on:'2026-11-26'},'expires_on'],[{expires_on:'2027-02-26'},'expires_on']
  ];
  for(const [extra,field] of invalid){const result=normalize(input(extra));assert.equal(result.ok,false,JSON.stringify(extra));assert.equal(result.field,field);}
});

test('통신 실패 재시도는 같은 요청번호를 쓰고 수정·새 양식은 새 요청번호를 쓴다',async()=>{
  let n=0,fail=true;const calls=[],busy=[];
  const flow=createFlow(async body=>{calls.push(body);if(fail){fail=false;throw Error('network');}return {ok:true,link:{id:'one'}};},()=>String(++n),value=>busy.push(value));
  const body=normalize(input()).body;
  await assert.rejects(flow.submit(body),/network/);
  await flow.submit(body);
  assert.equal(calls[0].request_id,calls[1].request_id);assert.deepEqual(busy,[true,false,true,false]);
  await flow.submit({...body,amount:400000});assert.notEqual(calls[2].request_id,calls[1].request_id);
  flow.reset();await flow.submit(body);assert.notEqual(calls[3].request_id,calls[0].request_id);
});

test('저장 중 연속 클릭과 재설정은 추가 생성 요청을 만들지 않는다',async()=>{
  let resolve,n=0;const calls=[],busy=[];
  const flow=createFlow(body=>{calls.push(body);return new Promise(done=>{resolve=done;});},()=>String(++n),value=>busy.push(value));
  const body=normalize(input()).body,first=flow.submit(body);
  flow.reset();assert.equal(await flow.submit(body),null);assert.equal(calls.length,1);assert.deepEqual(busy,[true]);
  resolve({ok:true});await first;assert.deepEqual(busy,[true,false]);assert.equal(n,1);
});

test('요청번호를 만들지 못한 오류도 처리 가능한 Promise로 반환하며 저장하지 않는다',async()=>{
  let calls=0;const busy=[];
  const flow=createFlow(()=>{calls++;},()=>{throw Error('uuid unavailable');},value=>busy.push(value));
  await assert.rejects(flow.submit(normalize(input()).body),/uuid unavailable/);assert.equal(calls,0);assert.deepEqual(busy,[]);
});

test('미리보기는 제목·상세 설명을 텍스트로 표시하고 예약금과 반환 보증금을 구분한다',()=>{
  const html=preview({...normalize(input()).body,title:'<img src=x onerror=alert(1)>',description:'첫째 줄\n<script>alert(1)</script>',inquiry_ref:'MS-INQUIRY',name:'비공개 고객명',phone_last4:'9182',settlement:{reservation_paid:487123,balance:578234}});
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img src=x'));
  assert.match(html,/300,000원/);assert.match(html,/메가스팟 건대 1호/);assert.match(html,/예약금은 이용료의 일부/);assert.match(html,/반환하는 보증금과 다릅니다/);
  assert.match(html,/megaspot-official-wordmark-transparent.png/);
  assert.doesNotMatch(html,/MS-INQUIRY|BK-TEST|비공개 고객명|9182|487,123|578,234|수납 현황/);
  assert.ok(!preview({...normalize(input()).body,purpose:'balance'}).includes('apl-preview-note'));
});

test('수납 현황은 예약금 약정액·수납과 잔금을 구분하고 미정 금액을 0원으로 취급하지 않는다',()=>{
  const agreed=settlementSummary({reservation_fee:500000,reservation_paid:400000,reservation_paid_basis:'applied',amount:1100000,received:600000,balance:500000,refunded:20000});
  assert.match(agreed,/<dt>예약금 충당액<\/dt><dd>400,000원<\/dd>/);
  assert.match(agreed,/<dt>남은 잔금<\/dt><dd>500,000원<\/dd>/);
  assert.match(agreed,/<dt>현재 수납액<\/dt><dd>600,000원<\/dd>/);
  assert.match(agreed,/예약금 약정액 500,000원/);
  assert.match(agreed,/문의·예약 수납 기준.*반환 보증금 별도.*환불 20,000원 반영/);
  const tagged=settlementSummary({reservation_paid:55000,reservation_paid_basis:'recorded',amount:100000,balance:0,received:110000,overpaid:10000});
  assert.match(tagged,/<dt>예약금으로 받은 금액<\/dt><dd>55,000원<\/dd>/);
  assert.match(tagged,/<dt>남은 잔금<\/dt><dd>0원<\/dd>/);
  assert.match(tagged,/초과 수납 10,000원/);
  const unknown=settlementSummary({reservation_paid:null,amount:null,balance:null,received:0});
  assert.match(unknown,/<dt>받은 예약금<\/dt><dd>확인 필요<\/dd>/);
  assert.match(unknown,/<dt>남은 잔금<\/dt><dd>금액 미정<\/dd>/);
  assert.match(unknown,/<dt>현재 수납액<\/dt><dd>0원<\/dd>/);
  const review=settlementSummary({reservation_paid:0,amount:100000,balance:null,review_required:true});
  assert.match(review,/<dt>받은 예약금<\/dt><dd>0원<\/dd>/);
  assert.match(review,/<dt>남은 잔금<\/dt><dd>정산 확인 필요<\/dd>/);
});

test('수납 조회는 새 선택이나 연결 해제 뒤에 늦게 도착한 다른 건의 응답을 무시한다',async()=>{
  const requests=new Map(),states=[],seenErrors=[];
  const lookup=createSettlementLookup(path=>new Promise((resolve,reject)=>requests.set(path,{resolve,reject})),
    (...args)=>states.push(args),error=>{seenErrors.push(error);return error.status===401;});
  const inquiry='/payment-links/settlement?inquiry_ref=MS-FIRST',booking='/payment-links/settlement?booking_code=BK-SECOND';
  const first=lookup('inquiry_ref','MS-FIRST'),second=lookup('booking_code','BK-SECOND');
  await Promise.resolve();
  requests.get(booking).resolve({settlement:{received:190000}});
  await second;
  requests.get(inquiry).resolve({settlement:{received:80000}});
  await first;
  assert.deepEqual(states,[['inquiry_ref','loading'],['booking_code','loading'],['booking_code','ready',{received:190000}]]);
  const cleared=lookup('inquiry_ref','MS-FIRST');
  await Promise.resolve();lookup();
  requests.get(inquiry).reject({status:404});
  await cleared;
  assert.deepEqual(states.at(-1),[]);
  assert.deepEqual(seenErrors,[]);
  lookup('booking_code','');
  assert.deepEqual(states.at(-1),['booking_code','invalid']);
  const failure=lookup('booking_code','BK-SECOND');
  await Promise.resolve();requests.get(booking).reject({status:404});await failure;
  assert.deepEqual(states.at(-1),['booking_code','missing']);
  const changed=lookup('inquiry_ref','MS-FIRST');
  await Promise.resolve();requests.get(inquiry).reject({status:409});await changed;
  assert.deepEqual(states.at(-1),['inquiry_ref','changed']);
  const fallback=lookup('booking_code','BK-SECOND');
  await Promise.resolve();requests.get(booking).resolve({});await fallback;
  assert.deepEqual(states.at(-1),['booking_code','error']);
});

test('고객 링크 복사·열기는 지정된 결제 안내 경로만 허용한다',()=>{
  const origin='https://admin.test';
  assert.equal(safeUrl('/payment/?link=opaque-token',origin),'https://admin.test/payment/?link=opaque-token');
  assert.equal(safeUrl('https://megaspot.kr/payment/?link=opaque-token',origin),'https://megaspot.kr/payment/?link=opaque-token');
  for(const url of ['https://evil.test/payment/?link=x','javascript:alert(1)','https://admin.test/admin/?link=x','https://admin.test/payment/','https://user:password@admin.test/payment/?link=x','https://admin.test/payment/?link=x#secret'])
    assert.equal(safeUrl(url,origin),'',url);
});

test('생성·만료 시각은 장치 시간대와 무관하게 한국시간으로 표시한다',()=>{
  assert.equal(kstLabel('2026-11-27T16:30:00Z',false),'2026-11-28 01:30');
  assert.equal(kstLabel('2026-11-27 16:30:00',true),'2026-11-28');
  assert.equal(kstLabel('2026-12-04T23:59:59+09:00',true),'2026-12-04');
  assert.equal(kstLabel(Date.parse('2026-12-04T23:59:59+09:00'),true),'2026-12-04');
  assert.equal(kstLabel('invalid',false),'—');
});

test('로그인 확인이 확장 스크립트보다 먼저 끝나도 결제링크 직접 주소를 대시보드로 바꾸지 않는다',()=>{
  const core=readFileSync(new URL('../assets/js/pages/admin.js',import.meta.url),'utf8');
  const code=core.slice(core.indexOf('  var LOAD='),core.indexOf("  window.addEventListener('hashchange'"));
  let dashboard=0;const location={hash:'#payment-links'};
  const c={location,history:{replaceState(_a,_b,hash){location.hash=hash;}},window:{scrollTo(){}},$$:()=>[]};
  for(const match of code.matchAll(/:\s*(load[A-Z]\w*)/g))c[match[1]]=()=>{if(match[1]==='loadDash')dashboard++;};
  vm.createContext(c);vm.runInContext(code,c);c.go('payment-links');
  assert.equal(location.hash,'#payment-links');assert.equal(dashboard,0);
  let registered=0,opened='';
  vm.runInNewContext(source.slice(source.indexOf("  reset();X.register('payment-links'"),source.lastIndexOf('})(typeof window')),{
    reset(){},load(){},X:{register(id){assert.equal(id,'payment-links');registered++;},visible:()=>true,current:()=> 'payment-links',go(id){opened=id;}}
  });
  assert.equal(registered,1);assert.equal(opened,'payment-links');
});
