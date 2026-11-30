import { kstToday, uniqueRef } from './_lib.js';
import { F, updateFood } from './_food_services.js';
import { syncReceptionInput } from './_reception.js';
import Calculation from '../../assets/js/quote-calculation.js';

const sum = rows => (Array.isArray(rows) ? rows : []).reduce((total, row) => total + (Number(row?.amount) || 0), 0);
const hour = value => String(value % 24).padStart(2, '0') + ':00';
function snapshotOf(quote) {
  try { return quote && JSON.parse(quote.data); } catch { return null; }
}

export async function updateVenueBuffet(env, inquiry, old, value, time) {
  const confirm = value.status === 'confirmed' && F.amount('catering', value) > 0;
  const effective = inquiry.effective_amount;
  if (confirm && effective == null) return { unpriced: true };
  const prior = old.amount_mode === 'quote' && old.quote_no
    ? await env.DB.prepare('SELECT quote_no,data FROM quotes WHERE inquiry_ref=? AND quote_no=?').bind(inquiry.ref, old.quote_no).first()
    : null;
  const original = snapshotOf(prior);
  // Older saved quotes can carry the buffet line without a separate included-amount field.
  const legacyAmount = old.included_catering_amount == null && original?.total === effective && Array.isArray(original.extras)
    ? sum(original.extras.filter(row => row && F.isRow('catering', row))) : 0;
  const previousAmount = Number(old.included_catering_amount ?? legacyAmount) || 0;
  const previouslyIncluded = !!old.catering_in_quote || previousAmount > 0;
  const include = effective != null && (previouslyIncluded || confirm);
  const result = updateFood(include ? { ...old, total: effective, catering_in_quote: true, included_catering_amount: previousAmount } : old, 'catering', value);
  const next = result.data;
  const changed = result.changed || (include && Number(next.included_catering_amount) !== (Number(old.included_catering_amount) || 0));
  if (!include || !changed) return { next, include, changed };
  if (!result.changed) next.reception_revision = (Number(old.reception_revision) || 0) + 1;

  const extrasBefore = Array.isArray(old.quote_input?.extras) ? old.quote_input.extras : original?.extras;
  const keepBreakdown = Array.isArray(original?.lines) && original.lines.length &&
    Number(original.total) - sum(original.extras) + sum(extrasBefore) === Number(effective);
  const options = old.options || {};
  const date = inquiry.event_date || old.date || '';
  const people = inquiry.headcount ?? old.headcount;
  const start = old.start_h ?? original?.input?.start ?? 13;
  const end = old.end_h ?? original?.input?.end ?? 17;
  const range = hour(start) + '–' + (end >= 24 && end !== 24 ? '다음 날 ' + hour(end) : end === 24 ? '24:00' : hour(end));
  let input = keepBreakdown ? { ...(old.quote_input || original.input), extras: extrasBefore || [] } : {
    space: inquiry.space_id, customer: inquiry.name || '', phone: inquiry.phone || '', email: inquiry.email || '',
    date, people, start, end, packageId: old.pkg || '', ref: inquiry.ref, purpose: old.purpose || '',
    regular: !!old.regular, opts: { ...options, manager: { on: !!options.manager, count: options.manager?.count || 1, hours: options.manager?.hours || 4 } },
    discType: 'none', discVal: 0, discWhy: '', valid: 1, deposit: 150000, note: old.quote_input?.note || '', extras: []
  };
  input.cateringExcluded = false;
  input = F.syncQuote(syncReceptionInput(input, next, !!next.reception_in_quote || Number(next.included_reception_amount) > 0), next);
  const base = Math.max(0, next.total - sum(input.extras));
  if (!keepBreakdown) input.roomAgreement = { base };
  const quoteNo = await uniqueRef(env, 'quotes', 'quote_no', 'Q');
  input.quoteNo = quoteNo;
  const snapshot = {
    ...(keepBreakdown ? original : { space: inquiry.space_id, date, people, range,
      lines: [{ label: '공간 이용료 (협의 금액)', desc: range, amount: base }],
      subtotal: base, discount: 0, deposit: 150000, validUntil: kstToday(1), taxNote: '부가세 포함' }),
    input, total: next.total, extras: input.extras, source_quote_no: prior?.quote_no || old.quote_no || null
  };
  delete snapshot.settlement;
  if (old.estimate && old.source !== 'admin' && !old.estimate_admin && !old.estimate_customer) next.estimate_customer = old.estimate;
  Object.assign(next, { quote_no: quoteNo, quote_input: input, amount_mode: 'quote',
    estimate: Calculation.text(snapshot), estimate_admin: true, estimate_quote_no: quoteNo });
  const quote = `INSERT INTO quotes(quote_no,inquiry_ref,customer,event_date,total,data,created_at)
    SELECT ?,?,?,?,?,?,?`;
  return { next, include, changed, quoteNo, quote, quoteArgs: [quoteNo, inquiry.ref, inquiry.name, date || null, next.total, JSON.stringify(snapshot), time] };
}

// Issued links retain their settings and read the current settlement after a buffet update.
export function buffetDocumentSql(value, included, time) {
  const item = F.documents({ catering: value, included_catering_amount: included }, Number.MAX_SAFE_INTEGER)[0];
  const items = `(SELECT COALESCE(json_group_array(json(value)),json('[]')) FROM json_each(confirm_doc,'$.food_services') WHERE json_extract(value,'$.kind') IS NOT 'catering')`;
  return {
    sql: `CASE WHEN json_extract(confirm_doc,'$.issued_at') IS NOT NULL THEN json_set(
      confirm_doc,'$.catering_live',json('true'),'$.updated_at',?,'$.food_services',${item ? "json_insert("+items+",'$[#]',json(?))" : items}) ELSE confirm_doc END`,
    args: item ? [time, JSON.stringify(item)] : [time]
  };
}
