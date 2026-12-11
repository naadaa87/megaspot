import {existsSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {amanoStore} from './server.mjs';
import {auditBatch} from './audit-next-batch.mjs';
import {runWatch} from './watch-next-batch.mjs';

export const WATCH_KEY = 'next-long-hours-watch';
export const CONFIG_KEY = 'long-hours-watch-config';
const LINK = 'https://megaspot.kr/admin/#parking';
const WAIT_MS = 30 * 60_000;
const TICKET = /^[456]h$/;
const PAID_CODES = [[], ['6'], ['7'], ['8'], ['8','6'], ['8','7'], ['8','7','6']];
const deliveries = rows => rows.some(row => ['delivered','sms_delivered'].includes(row.status));
const terminal = rows => rows.length > 0 && rows.every(row => ['failed','unknown','cancelled'].includes(row.status));

export function auditLongHours(batch,operations={},journal={},at=Date.now()){
 if(!batch)return {status:'no_order',batch:null};
 const vehicles=batch.items.filter(item=>TICKET.test(item.ticket));
 if(!vehicles.length)throw Error('검증 대상 시간권이 없습니다.');
 // A free discount used by another Megaspot order on this same entry is also valid.
 const items=vehicles.map(item=>({
  ...item,free_external:item.free_external||Number(!!item.free_order&&item.free_order!==item.oid)
 }));
 const targetTotal=items.reduce((sum,item)=>sum+item.price,0);
 const result=auditBatch({...batch,price:targetTotal,items},operations,journal,at,{minVehicles:1,checkNotifications:false});
 const paidAt=Date.parse(String(batch.paid_at).replace(' ','T')+'Z');
 const overdue=Number.isFinite(paidAt)&&at-paidAt>=WAIT_MS;
 const cancelled=result.batch.cancelled;
 let pending=false;
 const problems=[];
 if(cancelled)problems.push('결제 취소 또는 부분 환불로 검증 종료');
 if(batch.items.reduce((sum,item)=>sum+item.price,0)!==batch.price)problems.push('전체 결제금액과 차량별 금액 대조 필요');
 for(const [index,item] of items.entries()){
  const report=result.batch.items[index],proof=operations[item.oid]?.verification;
  const issues=[...report.issues];
  if(item.status==='applied'){
   const codes=PAID_CODES[item.paid_hours];
   const steps=proof?.steps||[];
   const actual=steps.map(step=>step.phase).filter(phase=>/^(request|verified)_[1678]$/.test(phase));
   const expected=codes&&[...(item.free_hours===1?['1']:[]),...codes].flatMap(code=>['request_'+code,'verified_'+code]);
   if(!expected||actual.join(',')!==expected.join(','))issues.push('무료·유료 할인 등록 순서와 구성 확인 필요');
  }else if(!cancelled&&!['issue','resolved'].includes(item.status)){
   if(overdue)issues.push('결제 후 30분 이내 자동 등록 완료 미확인');else pending=true;
  }

  report.registration_verified=item.status==='applied'&&issues.length===0;
  const notices=item.customer_notifications||[],admin=item.admin_payment_sms||[];
  const applied=notices.filter(row=>row.kind==='applied');
  const paid=notices.filter(row=>row.kind==='paid');
  report.applied_notice=deliveries(applied)?'delivered':'unconfirmed';
  const superseded=item.status==='applied'&&deliveries(applied)&&paid.some(row=>row.status==='cancelled'&&row.error==='현재 상태 또는 안내 유효시간 변경');
  report.paid_notice=deliveries(paid)?'delivered':superseded?'superseded':'unconfirmed';
  const readDelivery=(rows,label)=>{
   if(deliveries(rows))return;
   if(overdue||terminal(rows))issues.push(label+' 전달 미확인');else pending=true;
  };
  if(!cancelled){
   if(!superseded)readDelivery(paid,'고객 결제 안내');
   if(item.status==='applied')readDelivery(applied,'고객 등록 완료 안내');
   for(const tail of ['1886','9580'])readDelivery(admin.filter(row=>row.receiver_last4===tail),'관리자 '+tail+' 결제 문자');
  }
  report.admin_delivered=['1886','9580'].every(tail=>deliveries(admin.filter(row=>row.receiver_last4===tail)));
  report.issues=issues;
  problems.push(...issues.map(issue=>item.oid+': '+issue));
 }
 result.problems=problems;
 result.pending=!cancelled&&pending;
 result.status=result.pending?'waiting':problems.length?'attention':'verified';
 return result;
}

export function longHoursMessage(result){
 const ok=result.status==='verified',batch=result.batch;
 const lines=['[메가스팟 주차권 '+(ok?'검증 완료':'검증 확인 필요')+']','4·5·6시간권 첫 실주문 검증','주문 '+batch.oid];
 for(const item of batch.items){
  const good=item.registration_verified;
  const action=good?(item.free_existing?'기존 무료 확인':'무료 먼저')+' · '+item.actual_cost.toLocaleString('ko-KR')+'원':'등록 미확인';
  lines.push('끝'+item.plate_last4+' '+item.ticket[0]+'시간 · '+action);
 }
 if(ok){
  lines.push('아마노 등록·차감·메가스팟 반영 확인','고객 등록 안내·관리자 결제 문자 전달 확인');
  lines.push(batch.items.some(item=>item.paid_notice==='superseded')?'고객 결제 안내는 등록 완료 안내로 대체 포함':'고객 결제 안내 전달 확인');
 }else{
  for(const problem of result.problems.slice(0,2))lines.push(problem.replace(/^MS[A-Z0-9]+: /,'').slice(0,52));
 }
 return lines.join('\n')+'\n'+LINK;
}

export function runLongHoursWatch(options){
 return runWatch({...options,key:WATCH_KEY,action:'audit-long-hours',audit:auditLongHours,message:longHoursMessage,notifyQueryErrors:false});
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const dir=process.env.AMANO_STATE_DIR||'/var/lib/megaspot-amano';
 if(!existsSync(join(dir,'setup-key.pem')))throw Error('Existing encrypted state required');
 const store=amanoStore(dir,process.env.ALIGO_RELAY_SECRET);
 const config=store.read(CONFIG_KEY);
 if(!config?.since)throw Error('Long hours watch must be armed');
 const result=await runLongHoursWatch({env:process.env,store,since:config.since});
 if(result.phase==='completed')writeFileSync(join(dir,'long-hours-watch.done'),new Date().toISOString(),{mode:0o600});
 console.log(JSON.stringify(result));
 if(!result.ok)process.exitCode=1;
}
