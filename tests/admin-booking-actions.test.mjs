import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../assets/js/pages/admin.js',import.meta.url),'utf8');
function ctx(){const c=vm.createContext({esc:String,todayIso:()=>'2026-12-20',kd:String,RS:{today:'2026-12-20',ready:null},
 guideControl:code=>'<button class="btn btn-light btn-xs gm-inline" type="button" data-guide-code="'+code+'">이용 안내</button>',
 payoutBookingButton:code=>'<button type="button" class="btn btn-light btn-xs" data-payout-booking="'+code+'">지급·환급 보기</button>'});
 vm.runInContext(source.slice(source.indexOf('  function rsBookingActions('),source.indexOf("  $('#view-resv').addEventListener('click', function(e){ var vd=")),c);return c;}
const primary=html=>(html.match(/rs-act-next[^>]*>([^<]*)/)||[])[1];
test('확정 예약은 일자별·예약 관리·문의 상세 모두 이용 완료 버튼이 있고 상태 변경 속성은 화면마다 다르다',()=>{
 const c=ctx(),past={code:'BK-1',status:'confirmed',date:'2026-12-19',confirm_issued:1,guide_status:'delivered'};
 assert.match(c.bookingActions(past,{act:'rsact'}),/data-rsact="completed" data-code="BK-1"/);
 assert.match(c.bookingActions({...past,booking_code:'BK-1',code:undefined},{act:'bk'}),/data-bk="completed" data-code="BK-1"/);
 assert.match(c.bookingActions(past,{act:'drawer'}),/data-drawer-bk="completed" data-code="BK-1" data-date="2026-12-19"/);
 assert.equal(primary(c.bookingActions(past,{act:'bk'})),'이용 완료 처리');
});
test('이용일 전 확정 예약도 이용 완료는 더보기에 있고, 지금 할 일은 준비 순서(확정서 → 이용 안내)를 따른다',()=>{
 const c=ctx(),future={code:'BK-2',status:'confirmed',date:'2026-12-28'};
 const html=c.bookingActions(future,{act:'rsact'});
 assert.equal(primary(html),'확정서 발급');
 assert.match(html,/<details class="rs-acts-more">[^]*data-rsact="completed"/);
 assert.equal(primary(c.bookingActions({...future,confirm_issued:1},{act:'rsact'})),'이용 안내 보내기');
});
test('연속 대관은 마지막 날 전에는 이용 완료 대신 안내 문구를 보이고, 취소 예약은 취소 정산이 앞에 온다',()=>{
 const c=ctx();
 const md=c.bookingActions({code:'BK-3',status:'confirmed',date:'2026-12-19',multiday_to:'2026-12-21'},{act:'bk'});
 assert.doesNotMatch(md,/data-bk="completed"/);assert.match(md,/마지막 날\(2026-12-21\) 뒤에/);
 const cancelled=c.bookingActions({code:'BK-4',status:'cancelled',date:'2026-12-19',settlement:{net:0}},{act:'bk',money:true});
 assert.equal(primary(cancelled),'취소 정산·정산서');assert.match(cancelled,/data-reconfirm-code="BK-4"/);
 const done=c.bookingActions({code:'BK-5',status:'completed',date:'2026-12-10',settlement:{net:0}},{act:'bk',money:true});
 assert.equal(primary(done),'수납·환불 기록');assert.match(done,/data-open-feedback="BK-5"/);assert.doesNotMatch(done,/data-bk="completed"/);
});
