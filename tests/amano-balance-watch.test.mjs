import test from 'node:test';
import assert from 'node:assert/strict';
import {BALANCE_THRESHOLD,parseBalance,runBalanceWatch} from '../deploy/amano-server/balance-watch.mjs';
const at=Date.parse('2026-12-03T14:00:00+09:00');
function fixture(){
 const data={},store={read:key=>data[key]?structuredClone(data[key]):null,save:(key,value)=>{data[key]=structuredClone(value);}},env={ALIGO_RELAY_SECRET:'test-balance-secret-at-least-32-characters',ALIGO_PARKING_ADMIN_RECEIVERS:'01011112222,01033334444'};
 let balance=372000,fails=0,unknown=false,delivered=false;const sent=[],client={async login(){if(fails-->0)throw Object.assign(Error('temporary network'),{code:'ECONNRESET'});return '<span id="lblRemainTimeCharge">'+balance.toLocaleString('en-US')+'</span>';},register(){throw Error('No discount writes allowed');}},upstream=async(url,opts)=>{
  assert.equal(url,'http://127.0.0.1:8787/v1/aligo');const body=JSON.parse(opts.body);
  if(body.path==='sms/detail')return Response.json({result_code:1,list:delivered?[{receiver:body.data.mid==='100'?'01011112222':'01033334444',sms_state:'발송완료',send_date:'2026-12-03 14:05:00'}]:[]});
  assert.equal(body.path,'parking-admin/send');sent.push(body);if(unknown)throw Error('timeout');return Response.json({result_code:1,msg_id:body.data.receiver.endsWith('2222')?'100':'101',success_cnt:1,error_cnt:0});
 };
 return {data,store,env,sent,client,balance:n=>balance=n,fail:n=>fails=n,unknown:v=>unknown=v,delivered:()=>delivered=true,run:(time=at)=>runBalanceWatch({env,store,client,upstream,at:time,retryOptions:{sleep:async()=>{}}})};
}
test('credit parser reads only the unique authenticated credit field and fails closed on missing or malformed values',()=>{
 assert.equal(parseBalance('<span id="lblRemainTimeCharge"> 372,000\n</span>'),372000);assert.equal(parseBalance('<label id=\'lblRemainTimeCharge\'>0</label>'),0);
 for(const html of ['', '<span id="lblRemainTimeBasic">999,999</span>','<span id="lblRemainTimeCharge">-1</span>','<span id="lblRemainTimeCharge">1,00</span>','<span id="lblRemainTimeCharge">200,000.5</span>','<span id="lblRemainTimeCharge"><script>123</script></span>','<span id="lblRemainTimeCharge">1</span><span id="lblRemainTimeCharge">2</span>'])assert.throws(()=>parseBalance(html));
});
test('strictly below 200000 sends once per administrator; equal or above does not send',async()=>{
 const f=fixture();assert.equal(BALANCE_THRESHOLD,200000);await f.run();f.balance(200000);await f.run(at+300000);assert.equal(f.sent.length,0);
 f.balance(199999);const r=await f.run(at+600000);assert.equal(r.low,true);assert.deepEqual(r.recipients,['2222','4444']);assert.equal(f.sent.length,2);
 for(const call of f.sent){assert.match(call.data.msg,/^\[메가스팟 주차권 잔액 부족\]\n/);assert.match(call.data.msg,/199,999원/);assert.ok(call.data.msg.endsWith('https://megaspot.kr/admin/#parking'));assert.ok(call.data.msg.length<600);}
});
test('continued low credit across restarts and days stays silent, recovery then another drop creates one new incident',async()=>{
 const f=fixture();f.balance(190000);await f.run();const first=f.sent.map(s=>s.request_id);f.balance(100000);await f.run(at+300000);await f.run(at+86400000);assert.equal(f.sent.length,2);
 f.balance(200000);await f.run(at+86400300);assert.equal(f.data['balance-watch-state'].active,false);f.balance(199000);await f.run(at+86400600);assert.equal(f.sent.length,4);assert.ok(f.sent.slice(2).every(s=>!first.includes(s.request_id)));
});
test('a failed read retries without manufacturing a low value or rearming an existing incident',async()=>{
 const f=fixture();f.balance(180000);await f.run();f.fail(3);await assert.rejects(f.run(at+300000));assert.equal(f.data['balance-watch-state'].balance,180000);assert.equal(f.data['balance-watch-state'].active,true);assert.equal(f.data['balance-watch-state'].failures,1);assert.equal(f.sent.length,2);
 f.fail(1);await f.run(at+600000);assert.equal(f.data['balance-watch-state'].failures,0);assert.equal(f.sent.length,2);
});
test('SMS uncertainty reuses the same request IDs and confirms delivery, keeping registration/error state isolated',async()=>{
 const f=fixture();f.store.save('operations',{MSKEEP:{phase:'completed'}});f.store.save('alert-journal',{keep:{status:'delivered'}});f.store.save('settings',{enabled:true});f.balance(100000);f.unknown(true);await f.run();const ids=f.sent.map(s=>s.request_id);f.unknown(false);await f.run(at+300000);assert.deepEqual(f.sent.slice(2).map(s=>s.request_id),ids);
 f.delivered();await f.run(at+600000);assert.ok(Object.values(f.data['balance-watch-alert-journal']).every(e=>e.status==='delivered'));assert.deepEqual(f.data['operations'],{MSKEEP:{phase:'completed'}});assert.deepEqual(f.data['alert-journal'],{keep:{status:'delivered'}});assert.deepEqual(f.data['settings'],{enabled:true});assert.equal(f.sent.length,4);
});
