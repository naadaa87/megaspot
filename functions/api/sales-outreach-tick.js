import { err, json, sha256 } from './_lib.js';
import { recordRunnerResult, runSalesOutreach } from './_sales_outreach.js';

async function authorized(request, secret) {
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ') || header.length > 256) return false;
  const [expected, received] = await Promise.all([sha256(secret), sha256(header.slice(7))]);
  let difference = 0;
  for (let index = 0; index < expected.length; index++) {
    difference |= expected.charCodeAt(index) ^ received.charCodeAt(index);
  }
  return difference === 0;
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return err('지원하지 않는 요청입니다.', 405, 'OUTREACH_METHOD');
  const secret = env.SALES_OUTREACH_RUNNER_SECRET;
  if (typeof secret !== 'string' || secret.length < 32) {
    return err('메일 예약 실행이 준비 중입니다.', 503, 'OUTREACH_RUNNER_UNCONFIGURED');
  }
  if (!await authorized(request, secret)) return err('허용되지 않은 요청입니다.', 403, 'FORBIDDEN');
  // Each pass is recorded so the admin screen can warn when scheduled sending stops or keeps failing.
  try {
    await runSalesOutreach(env);
  } catch (error) {
    await recordRunnerResult(env, { ok: false, code: error?.code || 'OUTREACH_RUNNER_FAILED' }).catch(() => {});
    return err('예약 작업을 완료하지 못했습니다.', 503, 'OUTREACH_RUNNER_FAILED');
  }
  await recordRunnerResult(env, { ok: true }).catch(() => {});
  return json({ ok: true }, 200, { 'cache-control': 'no-store' });
}
