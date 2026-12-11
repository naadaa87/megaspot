import {err,kstToday} from './_lib.js';
import {parkingSign} from './_parking_notifications.js';

export async function parkingCheckoutEntries(env, items) {
 if (items.some(item => item.date !== kstToday())) {
  return {error:err('주차권은 오늘 입차한 차량만 구매할 수 있습니다. 주차를 마친 뒤 결제해 주세요.',409,'PARKING_TODAY_ONLY')};
 }
 if (String(env.ALIGO_RELAY_SECRET || '').length < 32) {
  return {error:err('입차 확인에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',503,'ENTRY_CHECK_UNAVAILABLE')};
 }
 const date = items[0].date;
 const plates = items.map(item => item.plate);
 const body = JSON.stringify({action:'checkout-entry',date,plates,time:Date.now()});
 try {
  const r = await fetch('https://relay.naranhistory.com/megaspot/amano', {
   method:'POST',
   headers:{'Content-Type':'application/json','X-Megaspot-Signature':await parkingSign(env.ALIGO_RELAY_SECRET,body)},
   body,redirect:'manual',signal:AbortSignal.timeout(32000)
  });
  const result = await r.json();
  if (r.status === 409 && result.code === 'ENTRY_REQUIRED' &&
      Number.isInteger(result.unavailable) && result.unavailable >= 0 && result.unavailable < plates.length) {
   const label = plates.length > 1 ? (result.unavailable + 1) + '번 차량의 ' : '';
   return {error:err(label+'현재 입차를 확인할 수 없습니다. 주차를 마친 뒤 차량번호를 확인하고 다시 시도해 주세요.',409,'ENTRY_REQUIRED')};
  }
  if (!r.ok || result.ok !== true || result.date !== date || !Array.isArray(result.entries) ||
      result.entries.length !== plates.length ||
      result.entries.some((entry,index) => entry?.plate !== plates[index] || typeof entry.id !== 'string' || !/^[\w-]{1,80}$/.test(entry.id)) ||
      new Set(result.entries.map(entry => entry.id)).size !== plates.length || date !== kstToday()) {
   throw Error('입차 확인 응답 불일치');
  }
  return {entries:Object.fromEntries(result.entries.map(entry => [entry.plate,entry.id]))};
 } catch {
  return {error:err('입차 확인에 시간이 걸리고 있습니다. 잠시 후 다시 시도해 주세요.',503,'ENTRY_CHECK_UNAVAILABLE')};
 }
}
