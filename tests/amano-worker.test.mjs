import test from 'node:test';import assert from 'node:assert/strict';
import {runCycle,plan,freeCount} from '../deploy/amano-server/worker.mjs';import {DISCOUNTS,AmanoClient,PlateMatchError} from '../deploy/amano-server/client.mjs';
function fixture({ticket='2h',usedFree=false,entries=true}={}){
 const p={oid:'MSTEST001',plate:'123가4567',visit_date:'2026-11-04',ticket,hours:ticket==='daily'?null:Number(ticket[0]),price:ticket==='daily'?30000:Number(ticket[0])*4000,status:'waiting'};
 const entry={id:'100',plate:'123가4567/XXXX나4567',cardType:'0',entryAt:'2026-11-04T13:00:00',out:false};
 let d={entry,balance:50000,types:Object.entries(DISCOUNTS).map(([id,v])=>({id,name:v.name,price:v.price,minutes:v.minutes})),discounts:[]};
 if(usedFree)d.discounts.push({id:'prior-free',code:'1',name:'1시간할인',minutes:60,price:0,charged:0,entryId:'100',memo:'',account:'other',at:'2026-11-04 13:01:00'});
 const memory={},store={read:k=>memory[k]?structuredClone(memory[k]):null,save:(k,v)=>memory[k]=structuredClone(v)};
 let q={...p,payment_status:'paid',refunded_amount:0,refund_pending:false};let failRegister=false,badBalance=false,stop=false;const calls=[],mutations=[];
 const site=async(action,input={})=>{calls.push({action,input});if(action==='orders')return {ok:true,operating:true,items:q.status==='waiting'?[p]:[]};if(action==='claim'){q.status='processing';q.entry_id='100';q.free_hours=input.data.free_used?0:1;q.paid_hours=ticket==='daily'?0:p.hours-q.free_hours;}if(action==='order')return {ok:true,order:structuredClone(q)};if(action==='issue')q.status='issue';if(action==='complete')q.status='applied';return {ok:true};};
 const client={credentials:{username:'operator'},login:async()=>{},entries:async()=>entries?[entry]:[],detail:async()=>structuredClone(d),register:async(e,code,oid)=>{mutations.push(code);if(failRegister)throw Error('응답 결과 불명');const v=DISCOUNTS[code];d.balance-=v.price+(badBalance?100:0);d.discounts.push({id:'NEW'+mutations.length,code,name:v.name,minutes:v.minutes,price:v.price,charged:v.price,entryId:e.id,memo:oid,account:'operator'});if(stop)q.refund_pending=true;}};
 return {p,entry,d,store,memory,q,calls,mutations,site,client,run:()=>runCycle({site,client,store}),fail:()=>failRegister=true,badBalance:()=>badBalance=true,refundAfterFree:()=>stop=true};
}
for(const [ticket,codes,cost] of [['1h',['1'],0],['2h',['1','6'],3000],['3h',['1','7'],6000],['4h',['1','8'],9000],['5h',['1','8','6'],12000],['6h',['1','8','7'],15000],['daily',['1','10'],20000]])test(ticket+'는 무료1시간을 먼저 쓰고 필요한 유료분만 정확히 등록한다',async()=>{const f=fixture({ticket});const r=await f.run();assert.deepEqual(f.mutations,codes);assert.equal(r.processed,1);assert.equal(f.q.status,'applied');assert.equal(f.calls.find(c=>c.action==='complete').input.data.cost,cost);assert.equal(f.memory.operations[f.p.oid].phase,'completed');});
test('기존 무료 사용이 명확하면 중복 무료 없이 추가 구매 시간만 등록한다',async()=>{const f=fixture({ticket:'2h',usedFree:true});await f.run();assert.deepEqual(f.mutations,['7']);assert.equal(f.calls.find(c=>c.action==='claim').input.data.free_used,true);});
test('입차 전은 대기하고 입차 건이 중복되거나 차량·날짜가 다르면 등록하지 않는다',async()=>{const empty=fixture({entries:false});assert.equal((await empty.run()).waiting,1);assert.deepEqual(empty.mutations,[]);for(const change of [f=>f.client.entries=async()=>[f.entry,f.entry],f=>f.d.entry.plate='123나1111',f=>f.d.entry.entryAt='2026-11-03T13:00:00']){const f=fixture();change(f);assert.equal((await f.run()).issues.length,1);assert.deepEqual(f.mutations,[]);}});
test('가격·원가 한도·잔액·무료 이력 불명·이미 같은 주문의 이력이 있으면 선등록하지 않는다',async()=>{for(const change of [f=>f.d.types.find(t=>t.id==='6').price=4000,f=>f.d.balance=0,f=>f.d.discounts.push({id:'X',code:'other',price:0}),f=>f.d.discounts.push({id:'X',code:'6',price:3000,memo:f.p.oid})]){const f=fixture();change(f);assert.equal((await f.run()).issues.length,1);assert.deepEqual(f.mutations,[]);}});
test('전송 결과 불명은 재기동·재실행해도 재등록하지 않는다',async()=>{const f=fixture();f.fail();await f.run();await f.run();assert.deepEqual(f.mutations,['1']);assert.equal(f.q.status,'issue');assert.equal(f.memory.operations[f.p.oid].phase,'review');});
test('무료 적용 후 취소 요청이나 관리자 중지가 발생하면 유료 등록을 중지한다',async()=>{const f=fixture();f.refundAfterFree();await f.run();assert.deepEqual(f.mutations,['1']);assert.equal(f.q.status,'issue');const stopped=fixture();await runCycle({site:stopped.site,client:stopped.client,store:stopped.store,isEnabled:()=>false});assert.deepEqual(stopped.mutations,[]);});
test('차감액이 예상과 다르면 완료로 처리하거나 같은 유료 할인을 재전송하지 않는다',async()=>{const f=fixture();f.badBalance();await f.run();assert.equal(f.q.status,'issue');assert.deepEqual(f.mutations,['1']);assert.ok(!f.calls.some(c=>c.action==='complete'));});
test('프로세스 중단 후 불명확한 진행 건은 확인 필요로 넘기고 재등록하지 않는다',async()=>{const f=fixture();f.memory.operations={[f.p.oid]:{phase:'request_1'}};await f.run();assert.deepEqual(f.mutations,[]);assert.equal(f.q.status,'issue');});
test('이미 적용 완료된 복구 건은 완료 기록만 맞추고 다시 등록하지 않는다',async()=>{const f=fixture();f.q.status='applied';f.memory.operations={[f.p.oid]:{phase:'verified'}};await f.run();assert.equal(f.memory.operations[f.p.oid].phase,'completed');assert.deepEqual(f.mutations,[]);});
test('운영시간 밖에는 아마노 로그인·조회·등록을 실행하지 않는다',async()=>{const f=fixture();let login=false;f.client.login=async()=>login=true;const r=await runCycle({site:async()=>({operating:false,items:[]}),client:f.client,store:f.store});assert.equal(r.operating,false);assert.equal(login,false);assert.deepEqual(f.mutations,[]);});
test('아마노 등록 요청은 검증한 정상 폼만 보내고 실패 응답을 성공으로 간주하지 않는다',async()=>{let sent;const a=new AmanoClient({},async(u,o)=>{sent={u,data:new URLSearchParams(o.body)};return new Response('true');});await a.register({id:'1',cardType:'0',plate:'123가4567'},'1','MSTEST');assert.equal(sent.u,'https://a24188.pweb.kr/discount/registration/save');assert.equal(sent.data.get('saveCnt'),'1');assert.equal(sent.data.get('memo'),'MSTEST');await assert.rejects(()=>a.register({},'999','MSTEST'));});

test('실제 완료 시 무료 선등록 순서와 원가를 검증 기록으로 남긴다',async()=>{const f=fixture();await f.run();const proof=f.memory['verification-2026-11-04'].orders[0];assert.equal(proof.free_first_verified,true);assert.equal(proof.cost,3000);assert.ok(proof.steps.findIndex(s=>s.phase==='verified_1')<proof.steps.findIndex(s=>s.phase==='request_6'));assert.equal(proof.site_status,'applied');});
test('잔액 부족은 별도 알림 종류로 기록하고 아마노 등록을 실행하지 않는다',async()=>{const f=fixture();f.d.balance=0;const r=await f.run();assert.equal(r.issues[0].kind,'balance');assert.deepEqual(f.mutations,[]);});
test('번호 대조 실패는 대기가 아닌 확인 필요로 보류하고 다음 주문 확인 전에 알린다',async()=>{
 const f=fixture();let notified=false,checks=0;
 f.client.entries=async()=>{if(++checks===1)throw new PlateMatchError(f.p.plate,[{carNo:'XXXX123XX4567'}]);assert.equal(notified,true);return [];};
 const r=await runCycle({client:f.client,store:f.store,site:(action,data)=>action==='orders'?Promise.resolve({operating:true,items:[f.p,{...f.p,oid:'MSNEXT',plate:'234나5678'}]}):f.site(action,data),onIssue:async issue=>{assert.equal(f.q.status,'issue');assert.equal(issue.kind,'plate');assert.equal(issue.plate,f.p.plate);assert.equal(issue.visit_date,f.p.visit_date);assert.deepEqual(f.mutations,[]);notified=true;}});
 assert.equal(r.waiting,1);assert.equal(r.issues.length,1);assert.equal(f.memory.operations[f.p.oid].phase,'review');assert.equal(r.processed,0);
});
test('문자 접수 오류가 있어도 번호 대조 실패 보류와 오류 요약은 유지한다',async()=>{const f=fixture();f.client.entries=async()=>{throw new PlateMatchError(f.p.plate,[{carNo:'XXXX123XX4567'}]);};const r=await runCycle({site:f.site,client:f.client,store:f.store,onIssue:async()=>{throw Error('relay unavailable');}});assert.equal(f.q.status,'issue');assert.equal(r.issues[0].kind,'plate');assert.deepEqual(f.mutations,[]);});
test('initial wake and subsequent scheduled entry keep first-check time while completion records actual free-first proof',async()=>{
 const f=fixture({entries:false});let clock=Date.parse('2026-11-04T04:00:01Z');const now=()=>clock;
 await runCycle({site:f.site,client:f.client,store:f.store,now,trigger:'wake'});assert.equal(f.memory['registration-timing'][f.p.oid].first_trigger,'wake');assert.equal(f.memory['registration-timing'][f.p.oid].first_checked_at,'2026-11-04T04:00:01.000Z');assert.deepEqual(f.mutations,[]);
 clock+=60000;f.client.entries=async()=>[f.entry];await runCycle({site:f.site,client:f.client,store:f.store,now,trigger:'scheduled'});
 const proof=f.memory.operations[f.p.oid].verification;assert.equal(proof.first_trigger,'wake');assert.equal(proof.first_checked_at,'2026-11-04T04:00:01.000Z');assert.equal(proof.completed_at,'2026-11-04T04:01:01.000Z');assert.equal(proof.entry_at,f.entry.entryAt);assert.equal(proof.free_first_verified,true);assert.deepEqual(f.mutations,['1','6']);
});

test('6시간권의 기존 무료 사용 건은 유료 3+2+1시간을 한 번씩 등록한다',async()=>{
 const f=fixture({ticket:'6h',usedFree:true});
 assert.equal((await f.run()).processed,1);
 assert.deepEqual(f.mutations,['8','7','6']);
 assert.equal(f.calls.find(c=>c.action==='complete').input.data.cost,18000);
});
test('복합 시간권의 두 번째 유료 할인 결과가 불명확하면 완료 처리하거나 재등록하지 않는다',async()=>{
 const f=fixture({ticket:'6h'}),register=f.client.register;
 f.client.register=async(e,code,oid)=>{
  await register(e,code,oid);
  if(code==='7')throw Error('응답 결과 불명');
 };
 await f.run();
 await f.run();
 assert.deepEqual(f.mutations,['1','8','7']);
 assert.equal(f.q.status,'issue');
 assert.ok(!f.calls.some(c=>c.action==='complete'));
});
