// 행사 준비 맡기기 — "메가스팟에 맡겨 주세요" (날짜·인원·1인 예산과 필요한 항목만 남기면 본사가 공간·식음료·진행을 묶어 제안)
//   POST /api/planning                   요청 접수 → 접수번호 PL-… 와 조회 링크
//   GET  /api/planning?ref=&k=           (또는 &p=휴대폰 뒷 4자리) 진행 단계·브리프·제안·준비 일정·주고받은 글
//   PUT  /api/planning                   { ref, k|p, answers }                     행사 브리프 저장
//   POST /api/planning  { action }       accept(이 구성으로 진행) · message(전달 사항·수정 요청) · task(고객 할 일 체크)
import { json, err, hasDb, readJson, str, num, isDate, isEmail, now, kstToday, uniqueRef, log, clientIp, tooMany, hit } from './_lib.js';
import { phoneOk, last4, safeJson } from './_platform.js';
import { tokenEq } from './_confirm.js';
import { PLATFORM, PURPOSE_LABEL, REGION_LABEL, SPACE_REF, planningToken, planningKeyOk } from './_hostplat.js';
import EventLocation from '../../assets/js/event-location.js';
import Time from '../../assets/js/food-time.js';
import { PLANNING_NEEDS, PLANNING_REF as REF, PLANNING_OPEN, publicPlanning, adminPlanning, planningMessages, addPlanningMessage, saveWork, Flow } from './_planning.js';
import { planningMailReady, mailCustomerReceived, mailOps } from './_planning_mail.js';

const NO_DB = () => err('데이터베이스가 연결되어 있지 않습니다.', 503, 'NO_DB');
const later = (ctx, p) => { const q = Promise.resolve(p).catch(() => {}); if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(q); return q; };
const statusUrl = async (env, request, ref) => new URL(request.url).origin + '/planning/status/?ref=' + ref + '&k=' + await planningToken(env, ref);

// 접수번호 + 링크 열쇠(k) 또는 휴대폰 뒷 4자리(p)로 요청 한 건을 찾습니다.
async function find(env, request, ref, k, p) {
  ref = str(ref, 20).toUpperCase(); k = str(k, 40); p = str(p, 4);
  if (!REF.test(ref)) return { error: err('접수번호를 확인해 주세요.', 404, 'NOT_FOUND') };
  const row = await env.DB.prepare('SELECT * FROM planning_requests WHERE ref = ?').bind(ref).first();
  if (k) { if (!row || !(await planningKeyOk(env, ref, k))) return { error: err('요청을 찾을 수 없습니다.', 404, 'NOT_FOUND') }; return { row }; }
  const key = 'plfind:' + clientIp(request);
  if (await tooMany(env, key, 12, 10)) return { error: err('조회 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.', 429, 'TOO_MANY') };
  if (!row || !/^\d{4}$/.test(p) || !tokenEq(row.phone_last4 || '', p)) { await hit(env, key, 10); return { error: err('접수번호 또는 휴대폰 뒷 4자리가 맞지 않습니다.', 404, 'NOT_FOUND') }; }
  return { row };
}
const view = async (env, row) => publicPlanning(row, await planningMessages(env, row.ref));
const fresh = (env, ref) => env.DB.prepare('SELECT * FROM planning_requests WHERE ref = ?').bind(ref).first();

export async function onRequestPost(ctx) {
  const { request, env } = ctx;
  if (!hasDb(env)) return NO_DB();
  let d; try { d = await readJson(request); } catch (e) { return err(e.message); }
  if (d.action) return act(ctx, d);
  if (d.website) return json({ ok: true, ref: 'PL-0000-SPAM' });
  const key = 'planning:' + clientIp(request);
  try { if (await tooMany(env, key, 5, 10)) return err('짧은 시간에 너무 많은 요청이 들어왔습니다. 잠시 후 다시 시도해 주세요.', 429, 'TOO_MANY'); } catch {}
  const name = str(d.name, 40), phone = phoneOk(d.phone), email = str(d.email, 120).toLowerCase(), date = str(d.date, 10);
  if (!name) return err('이름을 적어 주세요.'); if (!phone) return err('연락처를 확인해 주세요.');
  if (email && !isEmail(email)) return err('이메일 형식을 확인해 주세요.');
  if (date && (!isDate(date) || date < kstToday())) return err('행사 날짜를 확인해 주세요.');
  const people = num(d.people) > 0 ? Math.min(num(d.people), 100000) : null, budget = num(d.budget_pp) > 0 ? Math.min(num(d.budget_pp), 100000000) : null;
  if (!people) return err('예상 인원을 적어 주세요.');
  if (!d.agree_privacy) return err('개인정보 수집·이용 동의가 필요합니다.');
  const needs = (Array.isArray(d.needs) ? d.needs : []).map(x => str(x, 20)).filter((x, i, l) => PLANNING_NEEDS[x] && l.indexOf(x) === i);
  if (!needs.length) return err('맡기고 싶은 항목을 한 가지 이상 골라 주세요.');
  const event_location = d.event_location == null ? null : EventLocation.normalize(d.event_location, true);
  if (d.event_location != null && !event_location) return err('행사 장소를 확인해 주세요.');
  const start_time = d.start_time || '', meal_time = needs.some(n => n === 'buffet' || n === 'catering') ? d.meal_time || '' : '';
  const cocktail_time = needs.includes('cocktail') ? d.cocktail_time || '' : '';
  if ([start_time, meal_time, cocktail_time].some(t => t && !Time.valid(t))) return err('시작 시간은 30분 단위로 선택해 주세요.');
  const data = { event_location, start_time, meal_time, cocktail_time, purpose: PURPOSE_LABEL[d.purpose] ? d.purpose : '', needs, date_note: str(d.date_note, 80), hours: str(d.hours, 40), org: str(d.org, 60), space: SPACE_REF.test(d.space || '') || ['megaspot-gundae', 'megaspot-gundae-2'].includes(d.space) ? d.space : '',
    message: str(d.message, 2000), contact_pref: ['kakao', 'phone', 'email'].includes(d.contact_pref) ? d.contact_pref : 'phone', channel: 'web', agreed_at: now() };
  try {
    try { await hit(env, key, 10); } catch {}
    const ref = await uniqueRef(env, 'planning_requests', 'ref', 'PL'), t = now();
    await env.DB.prepare('INSERT INTO planning_requests (ref, status, name, phone, phone_last4, email, event_date, people, budget_pp, region, data, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(ref, 'new', name, phone, last4(phone), email, date || null, people, budget, REGION_LABEL[d.region] ? d.region : '', JSON.stringify(data), t, t).run();
    await log(env, 'planning.created', ref, 'customer', { people, needs });
    // 접수 확인(고객)·새 요청(운영팀) 메일 — 메일 설정이 있을 때만, 응답을 기다리게 하지 않습니다
    const row = await fresh(env, ref);
    if (row) { const it = adminPlanning(row), url = await statusUrl(env, request, ref);
      later(ctx, mailOps(env, it, 'created', it.message ? '요청 내용: ' + it.message.slice(0, 300) : ''));
      if (email) later(ctx, mailCustomerReceived(env, it, email, url)); }
    return json({ ok: true, ref, k: await planningToken(env, ref), mailed: !!email && planningMailReady(env) });
  } catch (e) { console.error('planning', e && e.message); return err('저장 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', 500, 'DB_ERROR'); }
}

export async function onRequestGet({ request, env }) {
  if (!hasDb(env)) return NO_DB();
  const q = new URL(request.url).searchParams, f = await find(env, request, q.get('ref'), q.get('k'), q.get('p'));
  if (f.error) return f.error;
  return json({ ok: true, item: await view(env, f.row), needs: PLANNING_NEEDS, platform: { addons: PLATFORM.addons } });
}

// 행사 브리프 저장 — 보낸 답만 바꾸고(섹션 단위 저장), 나머지 답은 그대로 둡니다.
export async function onRequestPut(ctx) {
  const { request, env } = ctx;
  if (!hasDb(env)) return NO_DB();
  let d; try { d = await readJson(request); } catch (e) { return err(e.message); }
  const f = await find(env, request, d.ref, d.k, d.p); if (f.error) return f.error;
  const row = f.row;
  if (!PLANNING_OPEN.includes(row.status)) return err('마무리된 요청은 고칠 수 없습니다. 담당자에게 알려 주세요.', 409, 'CLOSED');
  const input = d.answers && typeof d.answers === 'object' ? d.answers : {}, old = safeJson(row.brief), before = Flow.cleanBrief(old.answers);
  const merged = { ...before }; for (const id of Object.keys(input)) if (Flow.QUESTIONS[id]) merged[id] = input[id];
  const answers = Flow.cleanBrief(merged), was = Flow.briefProgress(before), nowP = Flow.briefProgress(answers);
  await env.DB.prepare('UPDATE planning_requests SET brief = ?, updated_at = ? WHERE ref = ?').bind(JSON.stringify({ answers, updated_at: now(), started_at: old.started_at || now() }), now(), row.ref).run();
  await log(env, 'planning.brief', row.ref, 'customer', { pct: nowP.pct, answered: nowP.answered });
  // 필수 질문을 처음 다 채웠을 때 한 번만 운영팀에 알립니다
  if (was.pct < 100 && nowP.pct === 100) later(ctx, mailOps(env, adminPlanning({ ...row, brief: JSON.stringify({ answers }) }), 'brief', '필수 질문을 모두 채웠습니다. 제안서를 준비해 주세요.'));
  return json({ ok: true, item: await view(env, await fresh(env, row.ref)) });
}

async function act(ctx, d) {
  const { request, env } = ctx;
  const f = await find(env, request, d.ref, d.k, d.p); if (f.error) return f.error;
  const row = f.row, action = str(d.action, 12), w = safeJson(row.work), p = safeJson(row.proposal);
  const key = 'plact:' + clientIp(request);
  if (await tooMany(env, key, 30, 10)) return err('잠시 후 다시 시도해 주세요.', 429, 'TOO_MANY');
  await hit(env, key, 10);
  if (action === 'accept') {
    if (row.status !== 'proposed' || !p.sent_at) return err('지금은 진행을 정할 수 있는 단계가 아닙니다.', 409, 'NOT_PROPOSED');
    const options = (w.quote && w.quote.options) || [], opt = options.find(o => o.id === d.option) || options[0] || null;
    const note = str(d.note, 500);
    await saveWork(env, row, { accepted: { option: opt ? opt.id : '', name: opt ? opt.name : '', at: now() } }, 'won');
    await addPlanningMessage(env, row.ref, 'customer', 'accept', (opt ? '‘' + opt.name + '’ 구성으로 진행하겠습니다.' : '제안대로 진행하겠습니다.') + (note ? '\n' + note : ''));
    await log(env, 'planning.accepted', row.ref, 'customer', { option: opt ? opt.id : '' });
    later(ctx, mailOps(env, adminPlanning(row), 'accept', (opt ? '선택한 안: ' + opt.name : '') + (note ? '\n' + note : '')));
  } else if (action === 'message') {
    const kind = d.kind === 'change' ? 'change' : 'note', body = str(d.body, 1500);
    if (!body) return err('내용을 적어 주세요.');
    if (row.status === 'closed') return err('종료된 요청입니다. 새로 맡겨 주세요.', 409, 'CLOSED');
    await addPlanningMessage(env, row.ref, 'customer', kind, body);
    await env.DB.prepare('UPDATE planning_requests SET updated_at = ? WHERE ref = ?').bind(now(), row.ref).run();
    await log(env, 'planning.message', row.ref, 'customer', { kind });
    later(ctx, mailOps(env, adminPlanning(row), kind === 'change' ? 'change' : 'message', body.slice(0, 500)));
  } else if (action === 'task') {
    if (!['won', 'preparing'].includes(row.status)) return err('지금은 준비 일정을 바꿀 수 없습니다.', 409, 'NOT_LIVE');
    const t = Flow.TASKS.find(x => x.id === d.id && x.who === 'customer'); if (!t) return err('항목을 확인해 주세요.');
    const tasks = { ...(w.tasks || {}) }; if (d.done) tasks[t.id] = kstToday(); else delete tasks[t.id];
    await saveWork(env, row, { tasks });
    await log(env, 'planning.task', row.ref, 'customer', { id: t.id, done: !!d.done });
  } else return err('요청을 확인해 주세요.');
  return json({ ok: true, item: await view(env, await fresh(env, row.ref)) });
}
