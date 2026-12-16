// 연속 대관 기간 읽기·표기 (의존성 없는 작은 모듈 · 2026-12-15). 예약·안내 모듈이 순환 참조 없이 가져다 씁니다.
import { isDate } from './_lib.js';

// 문의 data 에서 연속 대관 기간을 꺼냅니다. 2일 이상일 때만 돌려줍니다.
export function multidayOf(data) {
  const m = data && data.multiday;
  if (!m || !Array.isArray(m.days) || m.days.length < 2) return null;
  const days = m.days.filter(x => x && isDate(x.date));
  return days.length === m.days.length ? { ...m, days, from: days[0].date, to: days[days.length - 1].date } : null;
}
// 고객 안내용 기간 표기: '2027년 2월 11일(목) ~ 2월 14일(일) (4일)'
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export function multidayLabel(m, withYear = true) {
  if (!m) return '';
  const f = d => { const t = new Date(d + 'T00:00:00Z'); return (t.getUTCMonth() + 1) + '월 ' + t.getUTCDate() + '일(' + DOW[t.getUTCDay()] + ')'; };
  return (withYear ? m.from.slice(0, 4) + '년 ' : '') + f(m.from) + ' ~ ' + f(m.to) + ' (' + m.days.length + '일)';
}

// 예약 행(bookings)에 붙여 쓰는 연결 문의의 연속 대관 기간 (JSON 문자열 또는 NULL)
export const multidaySql = (alias = '') => `(SELECT json_extract(mdi.data,'$.multiday') FROM inquiries mdi WHERE mdi.ref=${alias ? alias + '.' : ''}inquiry_ref)`;
// 예약 행에서 기간 꺼내기: multiday 열(위 SQL) 또는 문의 data(idata)
export function multidayOfRow(row) {
  if (!row) return null;
  try { if (row.multiday) return multidayOf({ multiday: typeof row.multiday === 'string' ? JSON.parse(row.multiday) : row.multiday }); } catch {}
  try { if (row.idata) return multidayOf(typeof row.idata === 'string' ? JSON.parse(row.idata) : row.idata); } catch {}
  return null;
}
// 고객 화면용 짧은 기간 정보
export const publicPeriod = m => m ? { from: m.from, to: m.to, days: m.days.map(x => ({ date: x.date, start: x.start, end: x.end })) } : null;

// 연속 대관 금액을 기간 날짜별로 나눕니다 (2026-12-16). 하루 몫은 원 단위로 똑같이(0 쪽으로 버림),
// 나누어떨어지지 않는 원은 첫날에 붙여 합계를 그대로 지킵니다. 환불·음수 잔금도 같은 방식입니다.
export function splitByDays(amount, dates) {
  const n = dates.length, q = Math.trunc(amount / n), r = amount - q * n;
  return dates.map((date, i) => ({ date, amount: q + (i === 0 ? r : 0) }));
}
// 기간 중 [from, to]에 드는 날의 몫 합계 (금액이 없으면 null)
export function shareInRange(amount, dates, from, to) {
  if (amount == null) return null;
  return splitByDays(Number(amount), dates).filter(x => x.date >= from && x.date <= to).reduce((a, x) => a + x.amount, 0);
}
