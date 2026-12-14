// Shared by the admin outreach module and the public unsubscribe endpoint: stopping follow-up mail
// and keeping the CRM next-contact fields that this feature sets in step.

export const FOLLOWUP_MARK = '(자동 예약)';
export const kstDay = (value) => new Date(Date.parse(value) + 9 * 3600e3).toISOString().slice(0, 10);

// Stops the remaining follow-up steps of one opportunity. The CRM next-contact date is changed only
// while it still holds the date this module set, so an operator's own schedule is never overwritten.
export function cancelFollowupStatements(db, { opportunityId, reason, time, replied = false }) {
  return [
    db.prepare(`UPDATE sales_outreach_jobs SET status='canceled',error_code=?,updated_at=?
      WHERE mode='campaign' AND step>1 AND status='scheduled' AND opportunity_id=?`).bind(reason, time, opportunityId),
    db.prepare(`UPDATE sales_outreach_followups SET status='canceled',cancel_reason=?,updated_at=?
      WHERE opportunity_id=? AND status IN ('planned','approved','queued')`).bind(reason, time, opportunityId),
    db.prepare(`UPDATE sales_opportunities SET next_contact_date=?,next_action=?,updated_at=?
      WHERE id=? AND next_action LIKE ?`).bind(replied ? kstDay(time) : '', replied ? '메일 회신 확인' : '', time,
      opportunityId, `%${FOLLOWUP_MARK}`),
  ];
}

// A reply, opt-out or bounce from one address stops every follow-up still waiting for that address.
export async function stopRecipientFollowups(db, recipient, time, reason, repliedOpportunity = '') {
  const affected = (await db.prepare(`SELECT DISTINCT f.opportunity_id FROM sales_outreach_followups f
    WHERE f.status IN ('approved','queued') AND EXISTS(SELECT 1 FROM sales_outreach_jobs j
      WHERE j.opportunity_id=f.opportunity_id AND j.mode='campaign' AND j.recipient=?)`).bind(recipient).all()).results || [];
  const ids = new Set(affected.map(row => row.opportunity_id));
  if (repliedOpportunity) ids.add(repliedOpportunity);
  return [...ids].flatMap(opportunityId => cancelFollowupStatements(db, {
    opportunityId, reason, time, replied: opportunityId === repliedOpportunity && reason === 'RECIPIENT_REPLIED',
  }));
}
