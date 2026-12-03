import {mobilePhone} from './_contacts.js';

export const DEPOSIT_INTAKE_NOTICE = 'deposit_intake_admin';
export const DEPOSIT_INTAKE_MESSAGE = '[메가스팟 보증금 확인 요청]\n환급 계좌 접수가 들어왔습니다. 관리자에서 확인해 주세요.\nhttps://megaspot.kr/admin/#deposit-refunds';
export const INTAKE_MISMATCH = {not_found:'입금 내역 없음', amount:'금액 불일치', ambiguous:'일치 내역 여러 건', combined:'이용료와 합산 입금'};

export function payerName(raw) {
 if(typeof raw!=='string'||/[\p{C}<>]/u.test(raw))return '';
 const name=raw.normalize('NFKC').trim().replace(/\s+/gu,' ');
 return name.length<=50&&/[\p{L}\p{N}]/u.test(name)?name:'';
}

async function intakeLookup(env,purpose,value) {
 const encoder=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.DEPOSIT_ACCOUNT_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const bytes=await crypto.subtle.sign('HMAC',key,encoder.encode('megaspot:deposit:'+purpose+':'+value));
 return Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('');
}

export const payerLookup=(env,name)=>intakeLookup(env,'payer',name.toLowerCase().replace(/\s+/gu,''));
export const bankReferenceLookup=(env,reference)=>intakeLookup(env,'blank-bank-reference',reference);

export async function depositIntakeRecipients(env) {
 const {results}=await env.DB.prepare(`SELECT j.value AS phone FROM settings s,
  json_each(CASE WHEN json_valid(s.value) THEN s.value ELSE '{}' END,'$.phones') j
  WHERE s.key='parking_admin_alerts'`).all();
 return [...new Set((results||[]).map(row=>mobilePhone(row.phone)).filter(Boolean))];
}
