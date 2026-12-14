// 행사 준비 맡기기 — 이메일 안내 (2026-12-15)
//   Cloudflare 환경 변수 RESEND_API_KEY · MAIL_FROM 이 있을 때만 나갑니다. 없으면 아무 일도 하지 않습니다.
//   · 고객: 접수 확인(브리프 주소 포함) · 제안 도착 — 이메일을 적은 고객에게만
//   · 운영팀: 새 요청 · 브리프 작성 · 고객 글(수정 요청) · 진행 결정  → PLANNING_ALERT_TO (없으면 대표 메일)
import { log } from './_lib.js';
import Flow from '../../assets/js/planning-flow.js';

const OPS = 'spaceblank0100@gmail.com', ORIGIN = 'https://megaspot.kr';
export const planningMailReady = env => !!(env && env.RESEND_API_KEY && /@/.test(env.MAIL_FROM || ''));
const opsTo = env => (/^[^@\s,]+@[^@\s,]+$/.test(env.PLANNING_ALERT_TO || '') ? env.PLANNING_ALERT_TO : OPS);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const won = n => Number(n || 0).toLocaleString('ko-KR') + '원';

function layout(title, lines, button) {
  const body = lines.filter(Boolean).map(l => '<p style="margin:0 0 12px;font-size:15px;line-height:1.7;color:#1E2225">' + esc(l).replace(/\n/g, '<br>') + '</p>').join('');
  const btn = button ? '<p style="margin:20px 0 0"><a href="' + esc(button[1]) + '" style="display:inline-block;background:#1F53D5;color:#fff;font-weight:700;font-size:15px;padding:12px 20px;border-radius:8px;text-decoration:none">' + esc(button[0]) + '</a></p>' : '';
  return '<div style="background:#F7F5F1;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,\'Apple SD Gothic Neo\',\'Malgun Gothic\',sans-serif"><div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #E6E2DB;border-radius:12px;padding:28px 24px">'
    + '<p style="margin:0 0 6px;font-size:12px;font-weight:800;letter-spacing:.08em;color:#1F53D5">MEGASPOT</p><h1 style="margin:0 0 18px;font-size:20px;line-height:1.35;color:#1E2225">' + esc(title) + '</h1>' + body + btn
    + '<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #E6E2DB;font-size:12.5px;line-height:1.6;color:#6B7178">메가스팟 행사 준비팀 · 010-2384-9580 · megaspot.kr</p></div></div>';
}
async function send(env, to, subject, title, lines, button, ref, kind) {
  if (!planningMailReady(env) || !to) return false;
  const text = [title, '', ...lines.filter(Boolean), button ? '\n' + button[0] + ': ' + button[1] : '', '', '메가스팟 행사 준비팀 · 010-2384-9580'].join('\n');
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html: layout(title, lines, button), text }), signal: AbortSignal.timeout(10000), redirect: 'manual' });
    await log(env, 'planning.mail', ref, 'system', { kind, ok: r.ok, status: r.status });
    return r.ok;
  } catch (e) { await log(env, 'planning.mail', ref, 'system', { kind, ok: false, error: String(e && e.message || e).slice(0, 120) }); return false; }
}
const what = it => [it.date ? Flow.kdate(it.date) : it.date_note || '날짜 협의', it.people ? it.people + '명' : '', it.purpose_label || '행사'].filter(Boolean).join(' · ');

// ---------- 고객 ----------
export function mailCustomerReceived(env, it, email, url) {
  return send(env, email, '[메가스팟] 행사 준비 요청을 접수했습니다 (' + it.ref + ')', it.name + '님, 행사 준비 요청을 잘 받았습니다',
    ['접수번호 ' + it.ref + ' · ' + what(it), '담당자가 내용을 확인하고 평일 10:00~19:00에 접수 순서대로 연락드립니다.',
      '기다리시는 동안 행사 브리프를 채워 주시면 상담이 짧아지고 제안이 정확해집니다. 3분이면 되고, 모르는 것은 비워 두셔도 됩니다.'], ['행사 브리프 채우기', url], it.ref, 'customer.received');
}
export function mailCustomerProposal(env, it, email, url) {
  const o = it.quote && it.quote.options && it.quote.options[0], sum = o ? Flow.quoteSum(o, it.quote.vat) : null;
  return send(env, email, '[메가스팟] 행사 구성과 견적을 보내 드립니다 (' + it.ref + ')', it.name + '님, 메가스팟 제안이 도착했습니다',
    [what(it), sum ? '제안 금액 ' + won(sum.total) + ' (부가세 포함' + (it.people ? ' · 1인당 약 ' + won(Math.round(sum.total / it.people)) : '') + ')' : (it.proposal && it.proposal.amount != null ? '제안 금액 ' + won(it.proposal.amount) : ''),
      '아래 화면에서 항목별 내용을 확인해 주세요. 그대로 진행하시려면 ‘이 구성으로 진행’을, 바꾸고 싶은 점이 있으면 ‘수정 요청’을 누르시면 됩니다.',
      it.quote && it.quote.valid_until ? '이 견적은 ' + Flow.kdate(it.quote.valid_until) + '까지 유효합니다.' : ''], ['제안 확인하기', url], it.ref, 'customer.proposal');
}
// ---------- 운영팀 ----------
export function mailOps(env, it, kind, extra) {
  const head = { created: '새 행사 준비 요청', brief: '행사 브리프 작성', message: '고객이 글을 남겼습니다', change: '제안 수정 요청', accept: '고객이 진행을 정했습니다' }[kind] || '행사 준비 요청';
  return send(env, opsTo(env), '[메가스팟 행사준비] ' + head + ' · ' + it.name + ' · ' + it.ref, head,
    [it.name + (it.org ? ' (' + it.org + ')' : '') + ' · ' + what(it), it.needs && it.needs.length ? '맡긴 항목: ' + it.needs.join(' · ') : '', extra || ''], ['관리자에서 열기', ORIGIN + '/admin/#hp-planning'], it.ref, 'ops.' + kind);
}
