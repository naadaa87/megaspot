import { err, json } from './_lib.js';

export async function salesPromoReview(env, url, method) {
  if (method !== 'GET') return err('조회만 지원합니다.', 405);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 120);
  const outcome = url.searchParams.get('outcome') || '';
  const page = Math.max(1, Math.min(150, Number.parseInt(url.searchParams.get('page'), 10) || 1));
  if (outcome && !['registered', 'linked', 'review'].includes(outcome)) return err('검토 상태를 확인해 주세요.', 400);
  const filter = `WHERE (? = '' OR r.outcome = ?) AND
    (? = '' OR instr(lower(r.name || ' ' || r.source_id || ' ' || coalesce(c.name,'')), lower(?)) > 0)`;
  const from = 'FROM sales_promo_reviews r LEFT JOIN sales_customers c ON c.id = r.customer_id ';
  const params = [outcome, outcome, q, q];
  const [counts, matches, rows] = await Promise.all([
    env.DB.prepare('SELECT outcome,count(*) AS total FROM sales_promo_reviews GROUP BY outcome').all(),
    env.DB.prepare('SELECT count(*) AS total ' + from + filter).bind(...params).first(),
    env.DB.prepare(`SELECT r.*, c.name AS customer_name ${from} ${filter}
      ORDER BY r.source_row LIMIT 25 OFFSET ?`).bind(...params, (page - 1) * 25).all()
  ]);
  return json({ counts: counts.results, total: matches.total, page, rows: rows.results.map(({ evidence_json, ...row }) => ({
    ...row, evidence: JSON.parse(evidence_json)
  })) }, 200, { 'cache-control': 'no-store' });
}
