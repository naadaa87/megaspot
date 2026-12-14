// 행사 준비 맡기기 공통 — 맡길 수 있는 항목 · 고객에게 보여 주는 정보 · 브리프·견적·준비 일정·주고받은 글
//   planning.js(고객) 와 hq/[[path]].js(관리자) 가 함께 씁니다.
//   단계·질문·준비 일정의 정의는 assets/js/planning-flow.js 한 곳에 있습니다(화면과 같은 파일).
import EventLocation from '../../assets/js/event-location.js';
import Flow from '../../assets/js/planning-flow.js';
import { safeJson } from './_platform.js';
import { now, str, kstToday } from './_lib.js';
import { PLANNING_STATUS, PURPOSE_LABEL, REGION_LABEL, ADDON_LABEL } from './_hostplat.js';

export const PLANNING_NEEDS = { space: '공간 찾기·예약', ...ADDON_LABEL, etc: '그 밖의 준비' };
export const PLANNING_REF = /^PL-\d{4}-[A-Z0-9]{4}$/;
export const PLANNING_OPEN = Flow.OPEN;
export const PLANNING_CHANNEL = Object.fromEntries(Flow.CHANNELS);

// 서버 기록(UTC 'YYYY-MM-DD HH:MM:SS') → 한국 날짜
export function kstDay(utc) {
  const t = Date.parse(String(utc || '').replace(' ', 'T') + 'Z');
  return Number.isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : '';
}
const sent = p => !!(p && p.sent_at);
const needIds = d => (Array.isArray(d.needs) ? d.needs : []).filter(n => PLANNING_NEEDS[n]);

// 고객에게 보여 주는 요청 한 건. 제안과 견적은 ‘제안 보내기’를 한 뒤(sent_at)에만 들어갑니다.
export function publicPlanning(row, messages = []) {
  const d = safeJson(row.data), p = safeJson(row.proposal), w = safeJson(row.work), b = safeJson(row.brief);
  const answers = Flow.cleanBrief(b.answers), ids = needIds(d), today = kstToday();
  const shown = sent(p) && (p.summary || p.amount != null || p.link || (w.quote && w.quote.options && w.quote.options.length));
  const quote = shown && w.quote && w.quote.options && w.quote.options.length ? w.quote : null;
  const live = ['won', 'preparing', 'done'].includes(row.status);
  return {
    ref: row.ref, status: row.status, status_label: PLANNING_STATUS[row.status] || row.status, stage: Flow.stageIndex(row.status),
    name: row.name, date: row.event_date || '', date_note: d.date_note || '', people: row.people, budget_pp: row.budget_pp,
    budget_total: row.people && row.budget_pp ? row.people * row.budget_pp : null, region: row.region || '', region_label: REGION_LABEL[row.region] || '',
    purpose: d.purpose || '', purpose_label: PURPOSE_LABEL[d.purpose] || '', needs: ids.map(n => PLANNING_NEEDS[n]), need_ids: ids,
    space: d.space || '', event_location: EventLocation.label(d.event_location), start_time: d.start_time || '', meal_time: d.meal_time || '', cocktail_time: d.cocktail_time || '', message: d.message || '',
    proposal: shown ? { summary: p.summary || '', amount: p.amount ?? null, link: p.link || '', sent_at: p.sent_at || '' } : null,
    quote: quote ? { ...quote, options: quote.options.map(o => ({ ...o, sum: Flow.quoteSum(o, quote.vat) })) } : null,
    accepted: w.accepted || null,
    brief: answers, brief_progress: Flow.briefProgress(answers), brief_updated_at: b.updated_at || '',
    tasks: live ? Flow.timeline(row.event_date || '', ids, w.tasks, today) : [],
    messages: messages.map(m => ({ id: m.id, who: m.who, kind: m.kind, body: m.body, at: m.created_at })),
    today, created_at: row.created_at
  };
}

// 관리자에게 보여 주는 요청 한 건 (연락처·메모·견적 초안·진행 기록 포함)
export function adminPlanning(row, { unread = 0, messages = null, customer_url = '' } = {}) {
  const d = safeJson(row.data), w = safeJson(row.work), p = safeJson(row.proposal);
  const base = publicPlanning(row, messages || []);
  return { ...base, phone: row.phone, email: row.email || '', org: d.org || '', hours: d.hours || '', contact_pref: d.contact_pref || '', memo: row.memo || '',
    channel: d.channel || 'web', channel_label: PLANNING_CHANNEL[d.channel || 'web'] || '', source: d.source || 'customer',
    proposal_raw: p, proposal: p.summary || p.amount != null || p.link ? { summary: p.summary || '', amount: p.amount ?? null, link: p.link || '', sent_at: p.sent_at || '' } : null,
    quote: w.quote && w.quote.options ? { ...w.quote, options: w.quote.options.map(o => ({ ...o, sum: Flow.quoteSum(o, w.quote.vat) })) } : null,
    work: { owner: w.owner || '', contacted_at: w.contacted_at || '', consulted_at: w.consulted_at || '', consult_note: w.consult_note || '', tasks: w.tasks || {} },
    tasks: Flow.timeline(row.event_date || '', needIds(d), w.tasks, kstToday()),
    unread, updated_at: row.updated_at || '', created_kst: kstDay(row.created_at), updated_kst: kstDay(row.updated_at || row.created_at), customer_url };
}

export async function planningMessages(env, ref) {
  const { results } = await env.DB.prepare('SELECT id, who, kind, body, read_at, created_at FROM planning_messages WHERE ref = ? ORDER BY id LIMIT 200').bind(ref).all();
  return results || [];
}
export async function addPlanningMessage(env, ref, who, kind, body) {
  const text = str(body, 1500); if (!text) return false;
  await env.DB.prepare('INSERT INTO planning_messages (ref, who, kind, body, read_at, created_at) VALUES (?,?,?,?,?,?)').bind(ref, who, kind, text, who === 'team' ? now() : null, now()).run();
  return true;
}
// 진행 기록(work) 일부만 바꿔 저장합니다.
export async function saveWork(env, row, patch, status) {
  const work = { ...safeJson(row.work), ...patch };
  await env.DB.prepare('UPDATE planning_requests SET work = ?, status = ?, updated_at = ? WHERE ref = ?').bind(JSON.stringify(work), status || row.status, now(), row.ref).run();
  return work;
}
export { Flow };
