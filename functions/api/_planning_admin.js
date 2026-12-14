// 본사 관리자 — 행사 준비 요청 (2026-12-15 확장)
//   GET   /api/hq/planning[?status=]        목록 (다음 할 일 계산에 필요한 값 포함)
//   POST  /api/hq/planning                  직접 등록 (카카오톡·전화·문자로 들어온 요청)
//   GET   /api/hq/planning/PL-…             한 건 + 주고받은 글 + 단계별 안내문 (열면 고객 글을 읽음으로 표시)
//   DELETE /api/hq/planning/PL-…            ‘종료’ 상태인 요청 삭제 (시험 건 정리)
//   PATCH /api/hq/planning/PL-…             상태 · 메모 · 기본 정보 · 제안(요약·금액·링크) · 견적 · 진행 기록 · 준비 일정 체크 · 답글 · 제안 보내기
import { json, err, readJson, str, num, isDate, isEmail, now, kstToday, uniqueRef, log } from './_lib.js';
import { safeJson, httpsUrl, phoneOk, last4 } from './_platform.js';
import { PLANNING_STATUS, PURPOSE_LABEL, REGION_LABEL, planningToken } from './_hostplat.js';
import { PLANNING_NEEDS, PLANNING_REF, PLANNING_CHANNEL, adminPlanning, planningMessages, addPlanningMessage, Flow } from './_planning.js';
import { planningMailReady, mailCustomerProposal } from './_planning_mail.js';

const OPEN_SQL = "status IN ('new','planning','proposed','won','preparing')";
const needList = v => (Array.isArray(v) ? v : []).map(x => str(x, 20)).filter((x, i, l) => PLANNING_NEEDS[x] && l.indexOf(x) === i);
const customerUrl = async (env, url, ref) => { const k = await planningToken(env, ref); return k ? url.origin + '/planning/status/?ref=' + ref + '&k=' + k : ''; };
const later = (ctx, p) => { const q = Promise.resolve(p).catch(() => {}); if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(q); return q; };

async function unreadMap(env) {
  const { results } = await env.DB.prepare("SELECT ref, COUNT(*) AS n FROM planning_messages WHERE who = 'customer' AND read_at IS NULL GROUP BY ref").all();
  return Object.fromEntries((results || []).map(r => [r.ref, r.n]));
}
// 관리자 ‘오늘 할 일’ 숫자: 새 요청 + 고객 글을 아직 안 읽은 요청 + 고객이 진행을 정한 요청
export async function planningTodo(env) {
  const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM planning_requests p WHERE p.status IN ('new','won')
    OR (p.${OPEN_SQL} AND EXISTS (SELECT 1 FROM planning_messages m WHERE m.ref = p.ref AND m.who = 'customer' AND m.read_at IS NULL))`).first();
  return (r && r.n) || 0;
}
async function detail(env, url, row, markRead) {
  if (markRead) await env.DB.prepare("UPDATE planning_messages SET read_at = ? WHERE ref = ? AND who = 'customer' AND read_at IS NULL").bind(now(), row.ref).run();
  const msgs = await planningMessages(env, row.ref), link = await customerUrl(env, url, row.ref);
  const item = adminPlanning(row, { messages: msgs, unread: msgs.filter(m => m.who === 'customer' && !m.read_at).length, customer_url: link });
  const { results: logs } = await env.DB.prepare("SELECT kind, actor, detail, created_at FROM event_log WHERE ref = ? AND kind LIKE 'planning.%' ORDER BY id DESC LIMIT 40").bind(row.ref).all();
  return { ok: true, item, templates: Flow.messages(item, link || url.origin + '/planning/status/'), log: (logs || []).map(l => ({ kind: l.kind, actor: l.actor, detail: safeJson(l.detail), at: l.created_at })), mail_ready: planningMailReady(env) };
}

export async function hqPlanning({ env, request, path, method, url, ctx }) {
  const q = url.searchParams;
  if (path === 'planning' && method === 'GET') {
    const status = str(q.get('status'), 12), where = [], bind = [];
    if (status === 'open') where.push(OPEN_SQL); else if (status) { if (!PLANNING_STATUS[status]) return err('상태를 확인해 주세요.'); where.push('status = ?'); bind.push(status); }
    const { results } = await env.DB.prepare(`SELECT * FROM planning_requests ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'won' THEN 1 WHEN 'planning' THEN 2 WHEN 'proposed' THEN 3 WHEN 'preparing' THEN 4 ELSE 5 END, id DESC LIMIT 500`).bind(...bind).all();
    const { results: cnt } = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM planning_requests GROUP BY status').all();
    const unread = await unreadMap(env), items = [];
    for (const r of results || []) items.push(adminPlanning(r, { unread: unread[r.ref] || 0, customer_url: await customerUrl(env, url, r.ref) }));
    return json({ ok: true, statuses: PLANNING_STATUS, needs: PLANNING_NEEDS, channels: PLANNING_CHANNEL, purposes: PURPOSE_LABEL, regions: REGION_LABEL, counts: Object.fromEntries((cnt || []).map(c => [c.status, c.n])), today: kstToday(), mail_ready: planningMailReady(env), items });
  }
  // 직접 등록 — 카카오톡·전화로 들어온 요청을 같은 흐름에 올립니다. 이름과 연락처만 있어도 됩니다.
  if (path === 'planning' && method === 'POST') {
    const d = await readJson(request), name = str(d.name, 40), phone = phoneOk(d.phone), email = str(d.email, 120).toLowerCase(), date = str(d.date, 10);
    if (!name) return err('이름을 적어 주세요.'); if (!phone) return err('연락처를 확인해 주세요.');
    if (email && !isEmail(email)) return err('이메일 형식을 확인해 주세요.');
    if (date && !isDate(date)) return err('행사 날짜를 확인해 주세요.');
    const people = num(d.people) > 0 ? Math.min(num(d.people), 100000) : null, budget = num(d.budget_pp) > 0 ? Math.min(num(d.budget_pp), 100000000) : null;
    const data = { event_location: null, start_time: '', meal_time: '', cocktail_time: '', purpose: PURPOSE_LABEL[d.purpose] ? d.purpose : '', needs: needList(d.needs), date_note: str(d.date_note, 80), hours: '', org: str(d.org, 60),
      space: ['megaspot-gundae', 'megaspot-gundae-2'].includes(d.space) ? d.space : '', message: str(d.message, 2000), contact_pref: ['kakao', 'phone', 'email'].includes(d.contact_pref) ? d.contact_pref : 'kakao',
      channel: PLANNING_CHANNEL[d.channel] ? d.channel : 'kakao', source: 'admin', agreed_at: '' };
    if (data.space) data.event_location = { id: data.space, detail: '' };
    const ref = await uniqueRef(env, 'planning_requests', 'ref', 'PL'), t = now();
    await env.DB.prepare('INSERT INTO planning_requests (ref, status, name, phone, phone_last4, email, event_date, people, budget_pp, region, data, memo, work, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(ref, 'new', name, phone, last4(phone), email, date || null, people, budget, REGION_LABEL[d.region] ? d.region : '', JSON.stringify(data), str(d.memo, 2000), JSON.stringify({ owner: str(d.owner, 20) }), t, t).run();
    await log(env, 'planning.created', ref, 'admin', { channel: data.channel });
    return json(await detail(env, url, await env.DB.prepare('SELECT * FROM planning_requests WHERE ref = ?').bind(ref).first(), false));
  }
  const m = path.match(/^planning\/(PL-[A-Z0-9-]+)$/);
  if (!m) return null;
  if (!PLANNING_REF.test(m[1])) return err('요청을 찾을 수 없습니다.', 404, 'NOT_FOUND');
  const r = await env.DB.prepare('SELECT * FROM planning_requests WHERE ref = ?').bind(m[1]).first();
  if (!r) return err('요청을 찾을 수 없습니다.', 404, 'NOT_FOUND');
  if (method === 'GET') return json(await detail(env, url, r, q.get('read') !== '0'));
  // 삭제 — 시험으로 넣은 요청 정리용. 잘못 지우지 않도록 ‘종료’ 상태인 요청만 지웁니다.
  if (method === 'DELETE') {
    if (r.status !== 'closed') return err('‘종료’ 상태로 바꾼 요청만 삭제할 수 있습니다.', 409, 'NOT_CLOSED');
    await env.DB.prepare('DELETE FROM planning_messages WHERE ref = ?').bind(r.ref).run();
    await env.DB.prepare('DELETE FROM planning_requests WHERE ref = ?').bind(r.ref).run();
    await log(env, 'planning.deleted', r.ref, 'admin', { status: r.status });
    return json({ ok: true });
  }
  if (method !== 'PATCH') return null;

  const d = await readJson(request, 256 * 1024), data = safeJson(r.data), work = safeJson(r.work), old = safeJson(r.proposal);
  let status = d.status === undefined ? r.status : str(d.status, 12); if (!PLANNING_STATUS[status]) return err('상태를 확인해 주세요.');
  // 기본 정보 (상담하면서 바뀐 날짜·인원·예산 등을 고칩니다)
  const set = { name: r.name, phone: r.phone, email: r.email || '', event_date: r.event_date, people: r.people, budget_pp: r.budget_pp, region: r.region || '' };
  if (d.basics && typeof d.basics === 'object') { const b = d.basics;
    if (b.name !== undefined) { set.name = str(b.name, 40); if (!set.name) return err('이름을 적어 주세요.'); }
    if (b.phone !== undefined) { set.phone = phoneOk(b.phone); if (!set.phone) return err('연락처를 확인해 주세요.'); }
    if (b.email !== undefined) { set.email = str(b.email, 120).toLowerCase(); if (set.email && !isEmail(set.email)) return err('이메일 형식을 확인해 주세요.'); }
    if (b.date !== undefined) { const v = str(b.date, 10); if (v && !isDate(v)) return err('행사 날짜를 확인해 주세요.'); set.event_date = v || null; }
    if (b.people !== undefined) set.people = num(b.people) > 0 ? Math.min(num(b.people), 100000) : null;
    if (b.budget_pp !== undefined) set.budget_pp = num(b.budget_pp) > 0 ? Math.min(num(b.budget_pp), 100000000) : null;
    if (b.region !== undefined) set.region = REGION_LABEL[b.region] ? b.region : '';
    if (b.purpose !== undefined) data.purpose = PURPOSE_LABEL[b.purpose] ? b.purpose : '';
    if (b.needs !== undefined) data.needs = needList(b.needs);
    if (b.org !== undefined) data.org = str(b.org, 60);
    if (b.date_note !== undefined) data.date_note = str(b.date_note, 80);
    if (b.channel !== undefined && PLANNING_CHANNEL[b.channel]) data.channel = b.channel;
    if (b.message !== undefined) data.message = str(b.message, 2000);
  }
  // 진행 기록
  if (d.work && typeof d.work === 'object') { const x = d.work;
    if (x.owner !== undefined) work.owner = str(x.owner, 20);
    if (x.consult_note !== undefined) work.consult_note = str(x.consult_note, 2000);
    if (x.contacted !== undefined) work.contacted_at = x.contacted ? work.contacted_at || now() : '';
    if (x.consulted !== undefined) work.consulted_at = x.consulted ? work.consulted_at || now() : '';
    if (x.tasks && typeof x.tasks === 'object') { const tasks = { ...(work.tasks || {}) };
      for (const t of Flow.TASKS) if (x.tasks[t.id] !== undefined) { if (x.tasks[t.id]) tasks[t.id] = tasks[t.id] || kstToday(); else delete tasks[t.id]; }
      work.tasks = tasks; }
  }
  if (d.quote !== undefined) work.quote = Flow.cleanQuote(d.quote);
  // 제안 — 요약·금액·링크. 견적 줄이 있으면 제안 금액은 첫 번째 안의 합계(부가세 포함)로 맞춥니다.
  let proposal = { summary: old.summary || '', amount: old.amount ?? null, link: old.link || '', sent_at: old.sent_at || '' };
  if (d.proposal !== undefined) { const p = d.proposal || {};
    proposal.summary = str(p.summary, 3000); proposal.link = httpsUrl(p.link, 300);
    proposal.amount = p.amount === '' || p.amount == null ? null : Math.max(0, num(p.amount) || 0); }
  const first = work.quote && work.quote.options && work.quote.options[0];
  if (first && first.lines.some(l => l.price != null)) proposal.amount = Flow.quoteSum(first, work.quote.vat).total;
  const hasProposal = !!(proposal.summary || proposal.amount != null || proposal.link || first);
  // 제안 보내기: 상태를 ‘제안 발송’으로 바꾸고 고객 화면에 제안을 엽니다. (다시 보내면 보낸 시각을 새로 적습니다)
  if (d.send) { if (!hasProposal) return err('보낼 제안이 없습니다. 견적이나 제안 요약을 먼저 적어 주세요.'); status = 'proposed'; proposal.sent_at = now(); if (work.accepted) delete work.accepted; }
  else if (!proposal.sent_at && hasProposal && ['proposed', 'won', 'preparing', 'done'].includes(status)) proposal.sent_at = now();
  // 상담 기록이 생기면 접수 → 상담·기획 중으로 넘깁니다
  if (status === 'new' && d.status === undefined && (work.consulted_at || (d.quote !== undefined && first))) status = 'planning';

  await env.DB.prepare('UPDATE planning_requests SET status = ?, name = ?, phone = ?, phone_last4 = ?, email = ?, event_date = ?, people = ?, budget_pp = ?, region = ?, data = ?, proposal = ?, work = ?, memo = ?, updated_at = ? WHERE ref = ?')
    .bind(status, set.name, set.phone, last4(set.phone), set.email, set.event_date, set.people, set.budget_pp, set.region, JSON.stringify(data), hasProposal ? JSON.stringify(proposal) : (d.proposal !== undefined || d.quote !== undefined ? null : r.proposal), JSON.stringify(work), d.memo !== undefined ? str(d.memo, 2000) : r.memo, now(), r.ref).run();
  if (d.reply) await addPlanningMessage(env, r.ref, 'team', 'note', d.reply);
  await log(env, 'planning.updated', r.ref, 'admin', { status, sent: !!d.send, reply: !!d.reply });
  const row = await env.DB.prepare('SELECT * FROM planning_requests WHERE ref = ?').bind(r.ref).first(), out = await detail(env, url, row, false);
  // 제안을 보낼 때 ‘이메일로도 알리기’를 고르면 고객 메일로 안내합니다 (메일 설정과 고객 이메일이 있을 때만)
  out.mailed = false;
  if (d.send && d.notify && set.email && planningMailReady(env)) { out.mailed = true; later(ctx, mailCustomerProposal(env, out.item, set.email, out.item.customer_url)); }
  return json(out);
}
