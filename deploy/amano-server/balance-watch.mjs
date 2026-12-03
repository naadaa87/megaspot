import {randomUUID,createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {AmanoClient} from './client.mjs';
import {amanoStore} from './server.mjs';
import {notifyProblems} from './alerts.mjs';
import {retryRead} from './read-retry.mjs';

export const BALANCE_THRESHOLD=200000;
const STATE='balance-watch-state',JOURNAL='balance-watch-alert-journal',LINK='https://megaspot.kr/admin/#parking';
const receivers=env=>[...new Set(String(env.ALIGO_PARKING_ADMIN_RECEIVERS||'').split(',').map(s=>s.trim()).filter(s=>/^01[016789]\d{7,8}$/.test(s)))];

export function parseBalance(html){
 const matches=[...String(html).matchAll(/<([a-z][\w:-]*)\b[^>]*\bid\s*=\s*["']lblRemainTimeCharge["'][^>]*>([\s\S]*?)<\/\1\s*>/gi)];
 if(matches.length!==1)throw Error('아마노 충전 잔액 표시 확인 필요');
 const text=matches[0][2].replace(/&nbsp;|&#160;|&#xA0;/gi,' ').trim();
 if(!/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\s*원)?$/.test(text))throw Error('아마노 충전 잔액 형식 확인 필요');
 const balance=Number(text.replace(/[,\s원]/g,''));
 if(!Number.isSafeInteger(balance)||balance<0)throw Error('아마노 충전 잔액 범위 확인 필요');
 return balance;
}
export async function readBalance(client,retryOptions){
 // The ordinary authenticated registration page displays the account's credit.
 // No entry lookup, discount registration, refund or recharge is performed.
 return retryRead(async()=>parseBalance(await client.login()),retryOptions);
}
export function balanceMessage(incident){
 const checked=new Date(incident.detected_at).toLocaleString('sv-SE',{timeZone:'Asia/Seoul',hourCycle:'h23'});
 return '[메가스팟 주차권 잔액 부족]\n아마노 충전 잔액이 20만 원 미만입니다.\n현재 잔액: '+incident.balance.toLocaleString('ko-KR')+'원\n알림 기준: 200,000원 미만\n확인 시각: '+checked+' (한국시간)\n주차권 자동 등록에 필요한 잔액을 충전해 주세요.\n충전 후 20만 원 이상으로 회복되면 다음 하락 때 다시 안내합니다.\n'+LINK;
}
const requestId=key=>{const h=createHash('sha256').update('amano-balance-watch-v1:'+key).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);};
const isolatedStore=store=>({read:key=>store.read(key==='alert-journal'?JOURNAL:'balance-watch-'+key),save:(key,value)=>store.save(key==='alert-journal'?JOURNAL:'balance-watch-'+key,value)});

export async function runBalanceWatch({env,store,client,upstream=fetch,at=Date.now(),retryOptions}){
 const phones=receivers(env);if(!phones.length||String(env.ALIGO_RELAY_SECRET||'').length<32)throw Error('잔액 알림 관리자 문자 연결 확인 필요');
 const prior=store.read(STATE)||{},state={...prior,threshold:BALANCE_THRESHOLD};
 let balance;
 try{balance=await readBalance(client,retryOptions);}
 catch(error){
  state.failures=(prior.failures||0)+1;state.last_attempt_at=new Date(at).toISOString();state.last_error='아마노 잔액 조회 실패 · 다음 주기에 재확인';store.save(STATE,state);
  // Refresh delivery of an already observed low balance; never invent a balance.
  await notifyProblems({...env,ALIGO_PARKING_ADMIN_RECEIVERS:phones.join(',')},isolatedStore(store),[],upstream,at);
  throw error;
 }
 Object.assign(state,{balance,checked_at:new Date(at).toISOString(),last_attempt_at:new Date(at).toISOString(),failures:0});delete state.last_error;
 if(balance<BALANCE_THRESHOLD){
  if(!state.active||!state.incident){state.incident={id:randomUUID(),balance,detected_at:state.checked_at};state.active=true;}
 }else{
  if(state.active&&state.incident)state.last_recovery={incident_id:state.incident.id,balance,checked_at:state.checked_at};
  state.active=false;
 }
 // Persist the incident before enqueueing. A restart reuses the same recipient IDs.
 store.save(STATE,state);
 if(state.active){
  const journal=store.read(JOURNAL)||{};
  for(const receiver of phones){const key='balance-threshold:'+state.incident.id+':'+receiver;if(!journal[key])journal[key]={key,receiver,message:balanceMessage(state.incident),request_id:requestId(key),status:'queued',attempts:0,created_at:at};}
  store.save(JOURNAL,journal);
 }
 const notifications=await notifyProblems({...env,ALIGO_PARKING_ADMIN_RECEIVERS:phones.join(',')},isolatedStore(store),[],upstream,at);
 return {ok:true,threshold:BALANCE_THRESHOLD,balance,low:state.active,checked_at:state.checked_at,recipients:phones.map(p=>p.slice(-4)),notifications:notifications.items.map(e=>({receiver_last4:e.receiver_last4,status:e.status,created_at:e.created_at}))};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const env=process.env,store=amanoStore(env.AMANO_STATE_DIR||'/var/lib/megaspot-amano',env.ALIGO_RELAY_SECRET),credentials=store.read('credentials');
  if(!credentials)throw Error('아마노 계정 연결 필요');
  const client=new AmanoClient(credentials);
  const result=process.argv.includes('--check-only')?{ok:true,read_only:true,balance:await readBalance(client),threshold:BALANCE_THRESHOLD,recipients:receivers(env).map(p=>p.slice(-4))}:await runBalanceWatch({env,store,client});
  console.log(JSON.stringify(result));
 }catch{console.error('아마노 잔액 감시 조회 실패 · 인증정보는 출력하지 않습니다.');process.exitCode=1;}
}
