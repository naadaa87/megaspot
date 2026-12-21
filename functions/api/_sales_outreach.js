import { err, isDate, json, kstToday, log, readJson, sha256 } from './_lib.js';
import { disconnectGmail, finishGmailOAuth, GmailProviderError, gmailConfiguration, listGmailMessages, readGmailMessage, readGmailThread, sendGmail, startGmailOAuth, snippetText } from './_sales_outreach_gmail.js';
import { campaignGmailContent, outreachPublicIdentity, outreachUnsubscribeLink } from './_sales_outreach_unsubscribe.js';
import { PROPOSAL, loadProposalSummary, proposalInfo } from './_sales_outreach_proposal.js';
import { TAXONOMIES, getTaxonomyDescendantIds, getTaxonomyNode } from './_sales_taxonomy.js';
import { cancelFollowupStatements, FOLLOWUP_MARK, kstDay, stopRecipientFollowups } from './_sales_outreach_stop.js';

export { cancelFollowupStatements };

const ROOT = 'sales-crm/outreach';
const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const MAX_APPROVAL = 100;
// Mails one Gmail account may start per KST day. SALES_OUTREACH_DAILY_LIMIT overrides the default;
// a consumer Gmail account stops sending at about 500 a day, so the setting is capped well below that.
const DEFAULT_PER_ACCOUNT_DAY = 20;
const MAX_PER_ACCOUNT_DAY = 300;
const SENDS_PER_RUN = 4;
// Threads read per runner pass. New mail is found by one Gmail search per pass (discoverInbound), so this
// only bounds the slower safety re-check. 20 threads, one token and a few searches stay well inside a
// Pages request's subrequest budget; SALES_OUTREACH_THREADS_PER_RUN can lower it (5–50).
const THREADS_PER_RUN = 20;
const POLL_INTERVAL_MS = 5 * 60e3;
// The safety re-check of a sent thread slows down as the thread ages.
const SYNC_TIERS = [[864e5, 60 * 60e3], [7 * 864e5, 6 * 3600e3], [Infinity, 24 * 3600e3]];
const DISCOVERY_OVERLAP_MS = 10 * 60e3;
const BOUNCE_READS_PER_RUN = 10;
const BOUNCE_MATCH_DAYS = 14;
// Mail goes out from a Gmail address, so the Message-ID uses Gmail's own domain rather than megaspot.kr,
// which has no mail records. Mail sent before this change still carries @megaspot.kr and is still matched.
const MESSAGE_ID_DOMAIN = 'mail.gmail.com';
const RUNNER_STALE_MS = 20 * 60e3;
const RUNNER_KEY = 'sales_outreach_runner';
const BACKOFF_KEY = 'sales_outreach_backoff';
// When the operator last marked the bounce warning as seen: bounces before it no longer raise the warning.
const BOUNCE_ACK_KEY = 'sales_outreach_bounce_ack';
// Sent mail is tracked for replies this long; the oldest threads are re-checked once a day (SYNC_TIERS).
const TRACK_DAYS = 90;
const DOMAIN_GAP_MS = 15 * 60e3;
const INBOUND_READS_PER_RUN = 20;
const UNCERTAIN_PER_RUN = 10;
const UNCERTAIN_CHECK_MS = 10 * 60e3;
const UNCERTAIN_SETTLE_MS = 60 * 60e3;
// Free mail services: one address there says nothing about who else at the same domain is the customer.
const PERSONAL_DOMAINS = ['gmail.com', 'googlemail.com', 'naver.com', 'daum.net', 'hanmail.net', 'kakao.com', 'nate.com',
  'hotmail.com', 'outlook.com', 'outlook.kr', 'live.com', 'live.co.kr', 'msn.com', 'yahoo.com', 'yahoo.co.kr', 'icloud.com',
  'me.com', 'mac.com', 'korea.com', 'empas.com', 'paran.com', 'dreamwiz.com', 'hanmir.com', 'chol.com', 'lycos.co.kr',
  'proton.me', 'protonmail.com', 'aol.com', 'zoho.com', 'yandex.com', 'qq.com', '163.com'];
// Korean public holidays (KST dates) on which campaign mail does not go out, substitute holidays included
// (2027: 한국천문연구원 calendar data for the 월력요항, with 노동절 and 제헌절).
// SALES_OUTREACH_HOLIDAYS replaces this list ("2027-05-01,2027-06-03", or "none").
const DEFAULT_HOLIDAYS = ['2026-12-25', '2027-01-01', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09',
  '2027-03-01', '2027-05-01', '2027-05-03', '2027-05-05', '2027-05-13', '2027-06-06', '2027-07-17', '2027-07-19',
  '2027-08-15', '2027-08-16', '2027-09-14', '2027-09-15', '2027-09-16', '2027-10-03', '2027-10-04', '2027-10-09',
  '2027-10-11', '2027-12-25', '2027-12-27'];
const domainOf = (address) => String(address || '').slice(String(address || '').lastIndexOf('@') + 1).toLowerCase();
const DOMAIN_SQL = (column) => `LOWER(substr(${column},instr(${column},'@')+1))`;
const DISCOVERY_KEY = 'sales_outreach_discovery';
const STALE_CLAIM_MS = 15 * 60e3;
const ACTIVE_JOB_SQL = "('scheduled','sending','uncertain')";
const CLOSED_OPPORTUNITY_SQL = "('종료','행사 완료','예약 확정','보류','회신')";
const FRESH_OPPORTUNITY_SQL = `o.status NOT IN ${CLOSED_OPPORTUNITY_SQL} AND TRIM(o.last_sent_at)=''
  AND LOWER(REPLACE(TRIM(o.send_state),' ','')) NOT IN
  ('발송','발송완료','메일발송완료','발송성공','발송됨','전송완료','전송성공','sent','success','delivered')`;
const FOLLOWUP_OPEN_SQL = "('미접촉','연락 완료')";
const REPLY_CHECK_DAYS = 3;
const FOLLOWUP_RETRY_MS = 30 * 60e3;
const MAX_BULK = 100;
const DAY_MS = 864e5;
const TEMPLATE_FIELDS = {
  업체명: 'customer_name', 상위기관: 'parent_organization', 담당부서: 'organization_unit',
  담당자: 'contact_name', 행사명: 'title', 행사유형: 'event_type',
};

class OutreachError extends Error {
  constructor(message, status = 400, code = 'OUTREACH_INVALID') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const bad = (message, status, code) => { throw new OutreachError(message, status, code); };
const iso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();
const id = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,72}$/.test(value) ? value : '';
const email = (value) => {
  if (typeof value !== 'string') return '';
  const clean = value.trim().toLowerCase();
  return clean.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(clean) ? clean : '';
};
const field = (value, max) => typeof value === 'string' && value.length <= max && !value.includes('\0') ? value.trim() : '';
const raw = (value, max) => typeof value === 'string' && value.length <= max && !value.includes('\0') ? value : null;
const scopesOf = (account) => String(account?.scopes || '').split(/\s+/);
const can = (account, scope) => account?.status === 'connected' && scopesOf(account).includes(scope);
const runnerReady = (env) => typeof env.SALES_OUTREACH_RUNNER_SECRET === 'string' && env.SALES_OUTREACH_RUNNER_SECRET.length >= 32;
const rows = async (query) => (await query.all()).results || [];
const jobSelect = 'SELECT j.id, j.mode, j.step, j.opportunity_id AS opportunityId, j.customer_id AS customerId, j.recipient, j.subject, j.status, j.scheduled_at AS scheduledAt, j.sent_at AS sentAt, j.error_code AS errorCode, c.name AS customerName FROM sales_outreach_jobs j LEFT JOIN sales_customers c ON c.id=j.customer_id';
const replySelect = `SELECT r.id, r.job_id AS jobId, r.kind, r.sender, r.provider_message_id AS messageId, a.email AS accountEmail, r.subject, r.snippet, r.received_at AS receivedAt, r.handled_at AS handledAt,
  j.step, j.customer_id AS customerId, j.opportunity_id AS opportunityId, c.name AS customerName, o.title, o.status AS opportunityStatus,
  o.next_contact_date AS nextContactDate, o.next_action AS nextAction, o.updated_at AS opportunityUpdatedAt,
  a.scopes AS accountScopes, a.status AS accountStatus FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
  JOIN sales_outreach_accounts a ON a.id=r.account_id LEFT JOIN sales_customers c ON c.id=j.customer_id
  LEFT JOIN sales_opportunities o ON o.id=j.opportunity_id`;

// Campaign mail that needs a look: Gmail could not confirm the send, or it failed and was not sent again since.
export const OUTREACH_ATTENTION_SQL = `(j.status='uncertain' OR (j.status='failed' AND NOT EXISTS(SELECT 1 FROM sales_outreach_jobs later
  WHERE later.opportunity_id=j.opportunity_id AND later.mode='campaign' AND later.step=j.step AND later.status IN ('scheduled','sending','sent'))))`;
const REPLY_CHECK_ACTION = '메일 회신 확인';

// Every business address may be mailed unless it was blocked (unsubscribe, refusal of collection, manual stop).
// Proposal mail carries the sender's details and an unsubscribe link instead of a
// per-address send basis; a stored reason or proof is kept only as a note.
function permissionStatus(row) {
  return row?.status === 'blocked' ? 'blocked' : 'allowed';
}

async function account(db, value) {
  const accountId = id(value);
  if (!accountId) bad('발신 계정을 선택해 주세요.');
  const row = await db.prepare('SELECT * FROM sales_outreach_accounts WHERE id=?').bind(accountId).first();
  if (!row) bad('발신 계정을 확인해 주세요.', 404, 'OUTREACH_ACCOUNT');
  return row;
}

async function belongsToCustomer(db, customerId, recipient) {
  if (!customerId || !recipient) return false;
  return !!(await db.prepare(`SELECT 1 FROM sales_customers c WHERE c.id=?
    AND (LOWER(TRIM(c.email))=? OR EXISTS(
      SELECT 1 FROM sales_contact_channels ch WHERE ch.customer_id=c.id AND ch.channel='email'
      AND LOWER(TRIM(ch.normalized_value))=?))`).bind(customerId, recipient, recipient).first());
}

async function replyRows(db) {
  return (await rows(db.prepare(replySelect + ' ORDER BY r.received_at DESC, r.id DESC LIMIT 100'))).map(({ accountScopes, accountStatus, ...item }) => ({
    ...item,
    snippet: snippetText(item.snippet),
    bodyAvailable: can({ scopes: accountScopes, status: accountStatus }, READ_SCOPE),
  }));
}

// Every address of the customer row `c`: its main email and its saved email channels.
const DRAFT_ADDRESSES = `SELECT LOWER(TRIM(c.email)) AS address WHERE TRIM(c.email)<>''
  UNION SELECT LOWER(TRIM(ch.normalized_value)) FROM sales_contact_channels ch
  WHERE ch.customer_id=c.id AND ch.channel='email' AND TRIM(ch.normalized_value)<>''`;
// The mail tab's draft groups: no address, at least one address that is not blocked, or all blocked.
const DRAFT_GROUP_SQL = `CASE WHEN NOT EXISTS(${DRAFT_ADDRESSES}) THEN 'noemail'
  WHEN EXISTS(SELECT 1 FROM (${DRAFT_ADDRESSES}) e WHERE e.address NOT IN
    (SELECT g.email FROM sales_outreach_permissions g WHERE g.status='blocked')) THEN 'ready'
  ELSE 'blocked' END`;
// A draft whose first mail is already scheduled or sent is listed under 예약·발송됨, not with the drafts.
const DRAFT_FROM = `FROM sales_opportunities o JOIN sales_customers c ON c.id=o.customer_id
  WHERE TRIM(o.subject)<>'' AND TRIM(o.body)<>'' AND ${FRESH_OPPORTUNITY_SQL}
  AND NOT EXISTS(SELECT 1 FROM sales_outreach_jobs started WHERE started.opportunity_id=o.id AND started.mode='campaign'
    AND started.status IN ('scheduled','sending','uncertain','sent'))`;
const DRAFT_GROUPS = ['ready', 'noemail', 'blocked'];
const DRAFT_PAGE = 100;

function draftFilters(params = {}) {
  const value = (name, max) => field(params instanceof URLSearchParams ? params.get(name) : params[name], max);
  const type = value('type', 20);
  const organizer = value('organizer', 160);
  const group = value('group', 20) || 'ready';
  const page = Number(value('page', 6) || 1);
  if (type && !['agency', 'direct'].includes(type)) bad('고객 유형을 확인해 주세요.');
  if (organizer && organizer !== 'unclassified' && !getTaxonomyNode('organizer', organizer)) bad('주최자 분류를 확인해 주세요.');
  if (!DRAFT_GROUPS.includes(group)) bad('초안 묶음을 확인해 주세요.');
  if (!Number.isInteger(page) || page < 1) bad('페이지를 확인해 주세요.');
  return { q: value('q', 120), type, organizer, subject: value('subject', 250), group, page };
}

// Filters other than the group and subject, which are counted per value.
function draftWhere(filters, { subject = true } = {}) {
  const parts = [];
  const bindings = [];
  if (filters.q) {
    const like = `%${filters.q.replace(/[\\%_]/g, '\\$&')}%`;
    parts.push("(c.name LIKE ? ESCAPE '\\' OR c.parent_organization LIKE ? ESCAPE '\\' OR c.organization_unit LIKE ? ESCAPE '\\' OR c.email LIKE ? ESCAPE '\\' OR o.subject LIKE ? ESCAPE '\\')");
    bindings.push(like, like, like, like, like);
  }
  if (filters.type) { parts.push('c.type=?'); bindings.push(filters.type); }
  if (filters.organizer === 'unclassified') parts.push("c.organizer_category_id=''");
  else if (filters.organizer) {
    parts.push('c.organizer_category_id IN (SELECT value FROM json_each(?))');
    bindings.push(JSON.stringify(getTaxonomyDescendantIds('organizer', filters.organizer)));
  }
  if (subject && filters.subject) { parts.push('o.subject=?'); bindings.push(filters.subject); }
  return { sql: parts.map(part => ` AND ${part}`).join(''), bindings };
}

// One page of the filtered drafts in a group, with the real totals per group and per subject.
async function draftPage(db, filters) {
  const where = draftWhere(filters);
  const bySubject = draftWhere(filters, { subject: false });
  const [groupRows, subjectRows, drafts] = await Promise.all([
    rows(db.prepare(`SELECT grp, COUNT(*) AS n FROM (SELECT ${DRAFT_GROUP_SQL} AS grp ${DRAFT_FROM}${where.sql}) GROUP BY grp`).bind(...where.bindings)),
    rows(db.prepare(`SELECT o.subject, COUNT(*) AS n ${DRAFT_FROM}${bySubject.sql} AND ${DRAFT_GROUP_SQL}=?
      GROUP BY o.subject ORDER BY n DESC, o.subject LIMIT 30`).bind(...bySubject.bindings, filters.group)),
    draftRows(db, `${where.sql} AND ${DRAFT_GROUP_SQL}=?`, [...where.bindings, filters.group], DRAFT_PAGE, (filters.page - 1) * DRAFT_PAGE),
  ]);
  const groups = Object.fromEntries(DRAFT_GROUPS.map(key => [key, 0]));
  for (const row of groupRows) groups[row.grp] = row.n;
  return { drafts, draftPage: { group: filters.group, page: filters.page, size: DRAFT_PAGE, total: groups[filters.group], groups,
    subjects: subjectRows.map(row => ({ subject: row.subject, count: row.n })) } };
}

function organizerOptions() {
  const list = [];
  for (const top of TAXONOMIES.organizer) {
    list.push({ id: top.id, label: top.label, depth: 0 });
    for (const child of top.children || []) list.push({ id: child.id, label: child.label, depth: 1 });
  }
  return list;
}

async function draftRows(db, where = '', bindings = [], limit = DRAFT_PAGE, offset = 0) {
  const statement = db.prepare(`SELECT o.id AS opportunityId, c.id AS customerId, c.name AS customerName, c.email AS mainEmail,
    CASE WHEN TRIM(c.contact_source_url)<>'' THEN c.contact_source_url ELSE c.source_url END AS mainSource,
    o.title, o.subject, o.body, o.attach_proposal AS attachProposal, o.updated_at AS updatedAt
    ${DRAFT_FROM}${where}
    ORDER BY CASE WHEN o.priority='높음' THEN 0 ELSE 1 END, o.updated_at DESC, o.id DESC LIMIT ? OFFSET ?`);
  const drafts = await rows(statement.bind(...bindings, limit, offset));
  if (!drafts.length) return [];

  const contactRows = await rows(db.prepare(`SELECT customer_id, normalized_value, department, source_url
    FROM sales_contact_channels WHERE channel='email' AND customer_id IN (SELECT value FROM json_each(?))
    ORDER BY customer_id,id`).bind(JSON.stringify([...new Set(drafts.map(draft => draft.customerId))])));
  const byCustomer = new Map();
  const destinations = new Set(drafts.map(draft => email(draft.mainEmail)));
  for (const contact of contactRows) {
    const address = email(contact.normalized_value);
    if (!address) continue;
    if (!byCustomer.has(contact.customer_id)) byCustomer.set(contact.customer_id, []);
    byCustomer.get(contact.customer_id).push({ email: address, label: contact.department || '추가 이메일', sourceUrl: contact.source_url || '' });
    destinations.add(address);
  }
  destinations.delete('');
  const permissionRows = destinations.size ? await rows(db.prepare(
    'SELECT * FROM sales_outreach_permissions WHERE email IN (SELECT value FROM json_each(?))'
  ).bind(JSON.stringify([...destinations]))) : [];
  const permissions = new Map(permissionRows.map(item => [item.email, item]));
  const plans = await followupPlans(db, drafts.map(draft => draft.opportunityId));
  return drafts.map(({ mainEmail, mainSource, ...draft }) => {
    const address = email(mainEmail);
    const unique = new Map(address ? [[address, { email: address, label: '대표 이메일', sourceUrl: mainSource || '' }]] : []);
    for (const extra of byCustomer.get(draft.customerId) || []) {
      const known = unique.get(extra.email);
      if (!known) unique.set(extra.email, extra);
      else if (!known.sourceUrl && extra.sourceUrl) known.sourceUrl = extra.sourceUrl;
    }
    const plan = plans.get(draft.opportunityId) || [];
    return {
      ...draft, attachProposal: draft.attachProposal === 1, followups: plan.map(followupView), followupVersion: followupVersion(plan),
      followupSwitch: followupSwitch(plan), recipients: [...unique.values()].map(entry => {
        const grant = permissions.get(entry.email);
        return { ...entry, permissionStatus: permissionStatus(grant), permissionReason: grant?.reason || '',
          permissionProof: grant?.proof || '', permissionExpiresOn: grant?.expires_on || '' };
      }),
    };
  });
}

function followupView(row) {
  return { id: row.id, step: row.step, delayDays: row.delay_days, body: row.body, status: row.status,
    cancelReason: row.cancel_reason, jobId: row.job_id, updatedAt: row.updated_at };
}

function followupVersion(plan) {
  return plan.map(row => `${row.id}@${row.updated_at}`).sort().join('|');
}

// Mail state of one customer for the CRM detail view: campaign mail, replies, follow-up plans,
// per-address send permission and what the mail footer will say.
export async function customerOutreach(env, customerId, addresses) {
  const db = env.DB;
  const emails = [...new Set(addresses.map(email).filter(Boolean))];
  const [jobs, replies, grants] = await Promise.all([
    rows(db.prepare(`SELECT id, opportunity_id AS opportunityId, step, recipient, subject, status, scheduled_at AS scheduledAt,
      sent_at AS sentAt, error_code AS errorCode, attachment FROM sales_outreach_jobs
      WHERE customer_id=? AND mode='campaign' ORDER BY COALESCE(NULLIF(sent_at,''),scheduled_at) DESC, id LIMIT 100`).bind(customerId)),
    rows(db.prepare(`SELECT r.id, r.job_id AS jobId, j.opportunity_id AS opportunityId, j.step, r.kind, r.sender, r.subject, r.snippet,
      r.received_at AS receivedAt, r.handled_at AS handledAt FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
      WHERE j.customer_id=? AND j.mode='campaign' ORDER BY r.received_at DESC, r.id LIMIT 100`).bind(customerId)),
    emails.length ? rows(db.prepare('SELECT * FROM sales_outreach_permissions WHERE email IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(emails))) : [],
  ]);
  const opportunityIds = (await rows(db.prepare('SELECT id FROM sales_opportunities WHERE customer_id=?').bind(customerId))).map(row => row.id);
  const plans = await followupPlans(db, opportunityIds);
  const byEmail = new Map(grants.map(row => [row.email, row]));
  const identity = outreachPublicIdentity(env);
  return {
    jobs, replies: replies.map(item => ({ ...item, snippet: snippetText(item.snippet) })),
    plans: Object.fromEntries(opportunityIds.map(opportunityId => {
      const plan = plans.get(opportunityId) || [];
      return [opportunityId, { version: followupVersion(plan), steps: plan.map(followupView), switch: followupSwitch(plan) }];
    })),
    permissions: emails.map(address => {
      const grant = byEmail.get(address);
      return { email: address, status: permissionStatus(grant), reason: grant?.reason || '', proof: grant?.proof || '',
        expiresOn: grant?.expires_on || '', updatedAt: grant?.updated_at || '' };
    }),
    settings: { senderName: identity?.name || '', senderContact: identity?.contact || '',
      proposal: proposalInfo(identity?.origin || 'https://megaspot.kr') },
  };
}

async function followupPlans(db, opportunityIds) {
  const plans = new Map();
  if (!opportunityIds.length) return plans;
  const planRows = await rows(db.prepare(`SELECT * FROM sales_outreach_followups
    WHERE opportunity_id IN (SELECT value FROM json_each(?)) ORDER BY opportunity_id, step`).bind(JSON.stringify(opportunityIds)));
  for (const row of planRows) {
    if (!plans.has(row.opportunity_id)) plans.set(row.opportunity_id, []);
    plans.get(row.opportunity_id).push(row);
  }
  return plans;
}

// The mail tab's two lists. Uncertain sends were tried, so they sit with sent mail and carry their status;
// a failed send stays there until it is sent again.
const MAIL_LIST_LIMIT = 500;
const UPCOMING_SQL = `j.mode='campaign' AND j.status IN ('scheduled','sending')`;
const SENT_MAIL_SQL = `j.mode='campaign' AND (j.status='sent' OR ${OUTREACH_ATTENTION_SQL})`;

// First mails that were sent, so a later step can be planned in the same Gmail thread.
async function threadRows(db) {
  const threads = await rows(db.prepare(`SELECT j.id AS jobId, j.opportunity_id AS opportunityId, j.recipient, j.subject,
      j.sent_at AS sentAt, c.name AS customerName, o.title, o.status AS opportunityStatus,
      o.next_contact_date AS nextContactDate, a.email AS accountEmail, a.status AS accountStatus, a.scopes AS accountScopes,
      (SELECT COUNT(*) FROM sales_outreach_replies r JOIN sales_outreach_jobs x ON x.id=r.job_id
        WHERE x.opportunity_id=j.opportunity_id AND x.mode='campaign') AS replyCount,
      (SELECT MAX(x.step) FROM sales_outreach_jobs x WHERE x.opportunity_id=j.opportunity_id AND x.mode='campaign'
        AND x.status='sent') AS sentStep
    FROM sales_outreach_jobs j JOIN sales_opportunities o ON o.id=j.opportunity_id AND o.customer_id=j.customer_id
    JOIN sales_customers c ON c.id=j.customer_id JOIN sales_outreach_accounts a ON a.id=j.account_id
    WHERE j.mode='campaign' AND j.step=1 AND j.status='sent' ORDER BY j.sent_at DESC, j.id DESC LIMIT 100`));
  const plans = await followupPlans(db, threads.map(item => item.opportunityId));
  return threads.map(({ accountStatus, accountScopes, ...item }) => {
    const plan = plans.get(item.opportunityId) || [];
    return { ...item, readConnected: can({ status: accountStatus, scopes: accountScopes }, READ_SCOPE),
      followups: plan.map(followupView), followupVersion: followupVersion(plan) };
  });
}

async function overview(env, url) {
  const db = env.DB;
  const gmail = gmailConfiguration(env);
  const identity = outreachPublicIdentity(env);
  const runnerConfigured = runnerReady(env);
  const dayStart = new Date(`${kstToday()}T00:00:00+09:00`);
  const [accounts, { drafts, draftPage: page }, jobs, replies, threads, templates, alerts, bounces, followupWaiting, upcoming, sentMail, mailCounts, bouncedMail] = await Promise.all([
    // usedToday counts what the daily limit counts (customer mail claimed today); queuedToday is what is still due before midnight.
    rows(db.prepare(`SELECT a.id,a.email,a.scopes,a.status,
      (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE j.account_id=a.id AND j.mode='campaign' AND j.status IN ('sending','sent','uncertain') AND j.claimed_at>=?) AS usedToday,
      (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE j.account_id=a.id AND j.mode='campaign' AND j.status='scheduled' AND j.scheduled_at<?) AS queuedToday
      FROM sales_outreach_accounts a ORDER BY a.updated_at DESC,a.id`).bind(dayStart.toISOString(), new Date(dayStart.getTime() + DAY_MS).toISOString())),
    draftPage(db, draftFilters(url.searchParams)),
    rows(db.prepare(jobSelect + ' ORDER BY j.created_at DESC,j.id DESC LIMIT 100')),
    replyRows(db),
    threadRows(db),
    rows(db.prepare('SELECT id,name,subject,body,attach_proposal AS attachProposal,followups,updated_at AS updatedAt FROM sales_outreach_templates ORDER BY name,id LIMIT 100')),
    outreachAlerts(env),
    bounceStats(db),
    // First mails approved or sent whose follow-ups were never approved: those follow-ups will not go out.
    db.prepare(`SELECT COUNT(DISTINCT f.opportunity_id) AS n FROM sales_outreach_followups f WHERE f.status='planned'
      AND EXISTS(SELECT 1 FROM sales_outreach_jobs j WHERE j.opportunity_id=f.opportunity_id AND j.mode='campaign' AND j.step=1
        AND j.status IN ('scheduled','sending','uncertain','sent'))`).first(),
    // '예약': customer mail not out yet, soonest first. '발송됨': mail that went out (or was tried and needs a look), newest first.
    // Same order the sender takes them in, so each one's expected send time can be worked out.
    rows(db.prepare(`${jobSelect.replace(' FROM ', ', j.account_id AS accountId FROM ')} WHERE ${UPCOMING_SQL}
      ORDER BY j.scheduled_at, j.created_at, j.id LIMIT ${MAIL_LIST_LIMIT}`)),
    rows(db.prepare(`SELECT j.id, j.mode, j.step, j.opportunity_id AS opportunityId, j.customer_id AS customerId, j.recipient, j.subject,
        j.status, j.scheduled_at AS scheduledAt, j.sent_at AS sentAt, j.error_code AS errorCode, c.name AS customerName,
        EXISTS(SELECT 1 FROM sales_outreach_replies r WHERE r.job_id=j.id AND r.kind='bounce') AS bounced
      FROM sales_outreach_jobs j LEFT JOIN sales_customers c ON c.id=j.customer_id
      WHERE ${SENT_MAIL_SQL} ORDER BY COALESCE(NULLIF(j.sent_at,''), j.updated_at) DESC, j.id DESC LIMIT ${MAIL_LIST_LIMIT}`)),
    db.prepare(`SELECT (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE ${UPCOMING_SQL}) AS upcoming,
      (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE ${SENT_MAIL_SQL}) AS sent`).first(),
    // '반송': customer mail that came back, newest bounce first, with the notice's text so the reason can be read here.
    rows(db.prepare(`SELECT j.id, j.mode, j.step, j.opportunity_id AS opportunityId, j.customer_id AS customerId, j.recipient, j.subject,
        j.status, j.scheduled_at AS scheduledAt, j.sent_at AS sentAt, j.error_code AS errorCode, c.name AS customerName,
        r.received_at AS bouncedAt, r.sender AS bounceSender, r.subject AS bounceSubject, r.snippet AS bounceSnippet
      FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id LEFT JOIN sales_customers c ON c.id=j.customer_id
      WHERE j.mode='campaign' AND r.kind='bounce'
        AND r.id=(SELECT r2.id FROM sales_outreach_replies r2 WHERE r2.job_id=j.id AND r2.kind='bounce' ORDER BY r2.received_at DESC, r2.id DESC LIMIT 1)
      ORDER BY r.received_at DESC, j.id DESC LIMIT ${MAIL_LIST_LIMIT}`)),
  ]);
  return json({ ok: true, configuration: { ...gmail, runnerConfigured, dailyLimit: dailyLimit(env),
    campaignReady: Boolean(gmail.configured && runnerConfigured && identity), sendWindow: sendWindow(env), sendsPerRun: SENDS_PER_RUN,
    senderName: identity?.name || '', senderContact: identity?.contact || '',
    proposal: proposalInfo(identity?.origin || 'https://megaspot.kr') }, accounts, drafts, draftPage: page,
    organizerOptions: organizerOptions(), jobs, replies, threads, alerts,
    upcoming: expectedSendTimes(upcoming, accounts, sendWindow(env), dailyLimit(env)), upcomingTotal: Number(mailCounts?.upcoming) || 0,
    sentMail: sentMail.map(item => ({ ...item, bounced: item.bounced === 1 })), sentTotal: Number(mailCounts?.sent) || 0,
    bouncedMail: bouncedMail.map(item => ({ ...item, bounceSnippet: snippetText(item.bounceSnippet), bounced: true })),
    bounceRate: { sent: bounces.sent30, bounced: bounces.bounced30, days: 30 }, followupsUnapproved: followupWaiting.n,
    templates: templates.map(item => ({ ...item, attachProposal: item.attachProposal === 1, followups: templateSteps(item.followups) })) });
}

async function savePermission(env, payload) {
  const db = env.DB;
  const recipient = email(payload.email);
  const customerId = id(payload.customerId);
  const status = payload.status;
  if (!['allowed', 'blocked'].includes(status) || !await belongsToCustomer(db, customerId, recipient)) {
    bad('고객에 등록된 업무 이메일과 발송 상태를 확인해 주세요.');
  }
  const reason = field(payload.reason, 200) || (status === 'blocked' ? '관리자 발송 중지' : '');
  const proof = field(payload.proof, 1500);
  const expiresOn = field(payload.expiresOn, 10);
  if (payload.expiresOn && !isDate(expiresOn)) bad('날짜를 확인해 주세요.');
  const time = iso();
  const statements = [db.prepare(`INSERT INTO sales_outreach_permissions(email,status,reason,proof,expires_on,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET status=excluded.status,reason=excluded.reason,
    proof=excluded.proof,expires_on=excluded.expires_on,updated_at=excluded.updated_at`)
    .bind(recipient, status, reason, proof, status === 'blocked' ? '' : expiresOn, time, time)];
  if (status === 'blocked') {
    statements.push(stopQueued(db, recipient, time, 'PERMISSION_BLOCKED'));
    statements.push(...await stopRecipientFollowups(db, recipient, time, 'PERMISSION_BLOCKED'));
  }
  await db.batch(statements);
  await log(env, 'outreach.permission', customerId, 'admin', { status });
  return json({ ok: true, permissionStatus: status });
}

function stopQueued(db, recipient, time, reason) {
  return db.prepare(`UPDATE sales_outreach_jobs SET status='blocked',error_code=?,updated_at=?
    WHERE mode='campaign' AND status='scheduled' AND recipient=?`).bind(reason, time, recipient);
}

function scheduledTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value) ||
    !isDate(value.slice(0, 10))) bad('예약 발송 시간을 확인해 주세요.');
  const time = Date.parse(value);
  const now = Date.now();
  if (!Number.isFinite(time) || time < now - 60e3 || time > now + 30 * 864e5) {
    bad('예약 시간은 현재부터 30일 이내로 선택해 주세요.');
  }
  return new Date(Math.max(time, now)).toISOString();
}

function insertJob(db, job, { limitTest = false, ignore = false } = {}) {
  const guard = limitTest ? `WHERE NOT EXISTS(SELECT 1 FROM sales_outreach_jobs
    WHERE account_id=? AND mode='test' AND (status='uncertain' OR created_at>=?)) RETURNING id` : '';
  const bindings = [job.id, job.batch_id, job.account_id, job.customer_id, job.opportunity_id, job.recipient,
    job.subject, job.body, job.mode, job.scheduled_at, job.rfc_message_id, job.created_at, job.created_at,
    job.step, job.thread_id, job.in_reply_to, job.reference_ids, job.attachment];
  if (limitTest) bindings.push(job.account_id, iso(-60e3));
  return db.prepare(`INSERT ${ignore ? 'OR IGNORE ' : ''}INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,
    subject,body,mode,status,scheduled_at,rfc_message_id,created_at,updated_at,step,thread_id,in_reply_to,reference_ids,attachment)
    SELECT ?,?,?,?,?,?,?,?,?,'scheduled',?,?,?,?,?,?,?,?,? ${guard}`).bind(...bindings);
}

function newJob({ batchId, accountId, customerId = null, opportunityId = null, recipient, subject, body, mode, scheduledAt, time,
  step = 1, threadId = '', inReplyTo = '', referenceIds = '', attachment = '' }) {
  const key = crypto.randomUUID();
  return {
    id: key, batch_id: batchId, account_id: accountId, customer_id: customerId, opportunity_id: opportunityId,
    recipient, subject, body, mode, scheduled_at: scheduledAt,
    rfc_message_id: `<outreach-${key}@${MESSAGE_ID_DOMAIN}>`, created_at: time,
    step, thread_id: threadId, in_reply_to: inReplyTo, reference_ids: referenceIds, attachment,
  };
}

async function savedBatch(db, batchId, accountId, items) {
  const existing = await rows(db.prepare('SELECT account_id,opportunity_id,recipient FROM sales_outreach_jobs WHERE batch_id=?').bind(batchId));
  if (!existing.length) return false;
  const matching = existing.length === items.length && existing.every(job => job.account_id === accountId
    && items.some(item => item.opportunityId === job.opportunity_id && item.email === job.recipient));
  if (!matching) bad('같은 승인 번호가 이미 사용되었습니다. 발송 검토를 새로 열어 주세요.', 409, 'OUTREACH_BATCH_USED');
  return true;
}

async function approve(env, payload) {
  const db = env.DB;
  if (!gmailConfiguration(env).configured || !runnerReady(env) || !outreachPublicIdentity(env)) {
    bad('Gmail 발신 계정, 예약 실행 및 광고 발신 정보를 먼저 확인해 주세요.', 503, 'OUTREACH_UNCONFIGURED');
  }
  const batchId = id(payload.batchId);
  const sender = await account(db, payload.accountId);
  if (!batchId || !Array.isArray(payload.items) || !payload.items.length || payload.items.length > MAX_APPROVAL) {
    bad(`한 번에 1~${MAX_APPROVAL}개의 초안을 검토해 주세요.`);
  }
  const items = payload.items.map(item => ({
    opportunityId: id(item?.opportunityId), email: email(item?.email), expectedUpdatedAt: field(item?.expectedUpdatedAt, 80),
    followups: item?.followups === true, followupVersion: typeof item?.followupVersion === 'string' ? item.followupVersion : '',
  }));
  if (items.some(item => !item.opportunityId || !item.email || !item.expectedUpdatedAt)) {
    bad('초안 버전과 수신 이메일을 확인해 주세요.');
  }
  if (new Set(items.map(item => item.email)).size !== items.length) {
    bad('같은 수신 이메일이 선택되어 있습니다. 주소별로 한 건만 승인해 주세요.', 409, 'OUTREACH_DUPLICATE_RECIPIENT');
  }
  if (new Set(items.map(item => item.opportunityId)).size !== items.length) {
    bad('같은 고객의 메일이 두 번 선택되어 있습니다. 한 건만 승인해 주세요.', 409, 'OUTREACH_DUPLICATE_OPPORTUNITY');
  }
  if (await savedBatch(db, batchId, sender.id, items)) return json({ ok: true, queued: 0, existing: items.length });
  if (!can(sender, SEND_SCOPE)) bad('Gmail 발송 권한이 있는 연결 계정을 선택해 주세요.', 409, 'OUTREACH_SEND_SCOPE');
  const scheduledAt = scheduledTime(payload.scheduledAt);
  const time = iso();
  const plans = await followupPlans(db, items.filter(item => item.followups).map(item => item.opportunityId));
  // Follow-ups switched off stay off even when the review approves follow-ups for the batch.
  for (const item of items) if (item.followups && followupSwitch(plans.get(item.opportunityId) || []) === 'off') item.followups = false;
  for (const item of items.filter(entry => entry.followups)) {
    const plan = plans.get(item.opportunityId) || [];
    if (!plan.some(row => row.status === 'planned') || plan.some(row => ['approved', 'queued'].includes(row.status))) {
      bad('승인할 후속 메일 계획을 확인해 주세요.', 409, 'OUTREACH_FOLLOWUP_EMPTY');
    }
    if (followupVersion(plan) !== item.followupVersion) {
      bad('수정된 후속 메일이 있습니다. 현재 내용으로 다시 검토해 주세요.', 409, 'OUTREACH_FOLLOWUP_CHANGED');
    }
    if (!can(sender, READ_SCOPE)) {
      bad('후속 메일은 회신 읽기가 연결된 발신 계정에서만 예약할 수 있습니다.', 409, 'OUTREACH_READ_SCOPE');
    }
  }
  const candidates = await rows(db.prepare(`WITH selected AS (
    SELECT json_extract(value,'$.opportunityId') AS opportunity_id, json_extract(value,'$.email') AS email
    FROM json_each(?)
  )
  SELECT o.id AS opportunity_id,o.customer_id,o.subject,o.body,o.updated_at,o.attach_proposal, (${FRESH_OPPORTUNITY_SQL}) AS is_fresh, r.email,
    p.status AS grant_status,p.reason,p.proof,p.expires_on
  FROM selected r JOIN sales_opportunities o ON o.id=r.opportunity_id
  JOIN sales_customers c ON c.id=o.customer_id
  LEFT JOIN sales_outreach_permissions p ON p.email=r.email
  WHERE LOWER(TRIM(c.email))=r.email OR EXISTS(
    SELECT 1 FROM sales_contact_channels ch WHERE ch.customer_id=c.id AND ch.channel='email'
    AND LOWER(TRIM(ch.normalized_value))=r.email)`).bind(JSON.stringify(items)));
  if (candidates.length !== items.length) bad('고객에 등록된 수신 이메일을 다시 확인해 주세요.', 409, 'OUTREACH_RECIPIENT_CHANGED');
  const jobs = await Promise.all(candidates.map(async draft => {
    const selection = items.find(item => item.email === draft.email);
    if (selection.expectedUpdatedAt !== draft.updated_at) {
      bad('수정된 초안이 있습니다. 현재 내용으로 다시 검토해 주세요.', 409, 'OUTREACH_DRAFT_CHANGED');
    }
    if (!draft.is_fresh || !draft.subject.trim() || !draft.body.trim()) {
      bad('첫 연락이 가능한 행사 기회의 초안을 선택해 주세요. 기존 발송 기록과 진행 상태를 확인해 주세요.', 409, 'OUTREACH_CONTACTED');
    }
    const grant = { status: draft.grant_status, reason: draft.reason, proof: draft.proof, expires_on: draft.expires_on };
    if (permissionStatus(grant) !== 'allowed') {
      bad('발송 차단된 수신 주소가 있습니다.', 409, 'OUTREACH_PERMISSION_REQUIRED');
    }
    const job = newJob({
      batchId, accountId: sender.id, customerId: draft.customer_id, opportunityId: draft.opportunity_id,
      recipient: draft.email, subject: draft.subject, body: draft.body, mode: 'campaign', scheduledAt, time,
    });
    // The proposal goes as links, not as an attachment: a PDF on a first contact hurts delivery.
    return { ...job, ...await campaignGmailContent(env, job, { proposalLink: draft.attach_proposal === 1 && 'first' }) };
  }));
  const active = await db.prepare(`SELECT 1 FROM sales_outreach_jobs j JOIN json_each(?) draft
    WHERE j.mode='campaign' AND ((j.status IN ${ACTIVE_JOB_SQL} AND j.recipient=json_extract(draft.value,'$.email'))
      OR (j.status IN ('scheduled','sending','uncertain','sent') AND j.opportunity_id=json_extract(draft.value,'$.opportunityId')))
    LIMIT 1`).bind(JSON.stringify(items)).first();
  if (active) {
    if (await savedBatch(db, batchId, sender.id, items)) return json({ ok: true, queued: 0, existing: items.length });
    bad('이미 예약 중이거나 발송 확인이 필요한 주소가 있습니다.', 409, 'OUTREACH_ACTIVE_RECIPIENT');
  }
  try {
    await db.batch([...jobs.map(job => insertJob(db, job)), ...items.filter(item => item.followups).map(item =>
      db.prepare(`UPDATE sales_outreach_followups SET status='approved',approved_at=?,cancel_reason='',updated_at=?
        WHERE opportunity_id=? AND status='planned'`).bind(time, time, item.opportunityId))]);
  } catch (error) {
    if (!/unique constraint/i.test(String(error?.message || ''))) throw error;
    if (await savedBatch(db, batchId, sender.id, items)) return json({ ok: true, queued: 0, existing: items.length });
    bad('이미 예약 중이거나 발송 확인이 필요한 주소가 있습니다.', 409, 'OUTREACH_ACTIVE_RECIPIENT');
  }
  await log(env, 'outreach.approved', batchId, 'admin', { count: jobs.length, followups: items.filter(item => item.followups).length });
  return json({ ok: true, queued: jobs.length }, 201);
}

export function dailyLimit(env) {
  const value = Number(env?.SALES_OUTREACH_DAILY_LIMIT);
  return Number.isInteger(value) && value >= 1 ? Math.min(value, MAX_PER_ACCOUNT_DAY) : DEFAULT_PER_ACCOUNT_DAY;
}

// Campaign mail goes out only inside the send window (Korean time). The law forbids advertising mail
// from 21:00 to 08:00 without separate consent; the default is stricter: weekdays 09:00–18:00.
// SALES_OUTREACH_SEND_HOURS="9-18" (start 8–20, end 9–21) and SALES_OUTREACH_SEND_DAYS="weekdays"|"all".
// A job due outside the window waits and goes at the next opening. Test mail to the sender's own address is exempt.
export const outreachClock = { now: () => Date.now() };
// The wait between two customer mails to the same company domain.
export const outreachPacing = { domainGapMs: DOMAIN_GAP_MS };

export function sendWindow(env) {
  const match = /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(String(env?.SALES_OUTREACH_SEND_HOURS ?? ''));
  let [start, end] = match ? [Number(match[1]), Number(match[2])] : [9, 18];
  if (!(start >= 8 && end <= 21 && start < end)) [start, end] = [9, 18];
  return { start, end, weekends: String(env?.SALES_OUTREACH_SEND_DAYS || '').trim().toLowerCase() === 'all', holidays: holidayList(env) };
}

function holidayList(env) {
  const value = env?.SALES_OUTREACH_HOLIDAYS;
  if (typeof value !== 'string' || !value.trim()) return DEFAULT_HOLIDAYS;
  if (value.trim().toLowerCase() === 'none') return [];
  return [...new Set(value.split(/[\s,]+/).filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item)))].sort();
}

const kstClock = (ms) => {
  const date = new Date(ms + 9 * 3600e3);
  return { weekday: date.getUTCDay(), minutes: date.getUTCHours() * 60 + date.getUTCMinutes(), dayStart: ms - (date.getTime() % DAY_MS),
    date: date.toISOString().slice(0, 10) };
};

export function inSendWindow(window, ms = outreachClock.now()) {
  const { weekday, minutes, date } = kstClock(ms);
  return (window.weekends || (weekday > 0 && weekday < 6)) && !(window.holidays || []).includes(date)
    && minutes >= window.start * 60 && minutes < window.end * 60;
}

// How many campaign mails an account may have started by `ms` today: the daily limit spread evenly over
// the send window, one run ahead, so the day's last run can reach the full limit. A batch approved late
// in the day catches up at the run speed (SENDS_PER_RUN every five minutes).
export function pacedLimit(window, limit, ms = outreachClock.now()) {
  const span = (window.end - window.start) * 60;
  const elapsed = Math.min(Math.max(kstClock(ms).minutes - window.start * 60, 0), span);
  return Math.min(limit, Math.ceil(limit * Math.min(span, elapsed + POLL_INTERVAL_MS / 60e3) / span));
}

// When each upcoming mail should go out, following the sender: in order, inside the send window, at most
// the daily limit a day per account, spread evenly over the window (pacedLimit), on the next run (every five
// minutes). The gap between mails to one company domain and Gmail pauses are left out, so it is an estimate.
export function expectedSendTimes(jobs, accounts, window, limit, now = outreachClock.now()) {
  const span = (window.end - window.start) * 60;
  const usedToday = new Map(accounts.map(item => [item.id, Number(item.usedToday) || 0]));
  const today = kstClock(now).date;
  const accountState = new Map();
  let lastRun = 0, inRun = 0; // one runner sends SENDS_PER_RUN mails a run, across accounts
  return jobs.map(({ accountId, ...job }) => {
    if (job.status === 'sending') return { ...job, expectedAt: new Date(now).toISOString() };
    const state = accountState.get(accountId) || { date: today, count: usedToday.get(accountId) || 0, floor: now };
    let at = nextSendStart(window, Math.max(state.floor, Date.parse(job.scheduledAt) || now));
    for (let guard = 0; guard < 2000; guard++) {
      const day = kstClock(at);
      if (day.date !== state.date) Object.assign(state, { date: day.date, count: day.date === today ? usedToday.get(accountId) || 0 : 0 });
      const opening = day.dayStart + window.start * 3600e3;
      // The slot-th mail of a day may start once pacedLimit lets that many through.
      const slot = opening + Math.max(0, state.count * span / limit - POLL_INTERVAL_MS / 60e3) * 60e3;
      let run = Math.ceil(Math.max(at, slot) / POLL_INTERVAL_MS) * POLL_INTERVAL_MS;
      if (run === lastRun && inRun >= SENDS_PER_RUN) run += POLL_INTERVAL_MS;
      if (state.count < limit && inSendWindow(window, run)) { at = run; break; }
      at = nextSendStart(window, state.count < limit ? run : day.dayStart + DAY_MS);
    }
    if (at === lastRun) inRun++; else { lastRun = at; inRun = 1; }
    state.count++;
    state.floor = at;
    accountState.set(accountId, state);
    return { ...job, expectedAt: new Date(at).toISOString() };
  });
}

// The first moment at or after `ms` when campaign mail may go out.
export function nextSendStart(window, ms = outreachClock.now()) {
  if (inSendWindow(window, ms)) return ms;
  let { dayStart, minutes } = kstClock(ms);
  if (minutes >= window.end * 60) dayStart += DAY_MS;
  for (let day = 0; day < 31; day++, dayStart += DAY_MS) {
    const opening = dayStart + window.start * 3600e3;
    if (inSendWindow(window, opening)) return Math.max(opening, ms);
  }
  return ms;
}

// Takes the next due job. Campaign mail counts against the account's paced daily limit (test mail does
// not), skips accounts paused after a Gmail limit, and waits DOMAIN_GAP_MS after the last mail to the same
// company domain so one organization does not get a burst. Free mail domains have no gap.
async function claim(db, jobId, { cap = DEFAULT_PER_ACCOUNT_DAY, campaignOpen = true, paused = [] } = {}) {
  const time = iso();
  const dayStart = new Date(`${kstToday()}T00:00:00+09:00`).toISOString();
  const eligible = jobId ? "AND pending.id=? AND pending.mode='test'" : campaignOpen ? '' : "AND pending.mode='test'";
  const bindings = [time, time, time, JSON.stringify(paused), dayStart, cap, JSON.stringify(PERSONAL_DOMAINS), iso(-outreachPacing.domainGapMs)];
  if (jobId) bindings.push(jobId);
  return await db.prepare(`UPDATE sales_outreach_jobs SET status='sending',claimed_at=?,updated_at=?
    WHERE id=(SELECT pending.id FROM sales_outreach_jobs pending
      JOIN sales_outreach_accounts sender ON sender.id=pending.account_id AND sender.status='connected'
      WHERE pending.status='scheduled' AND pending.scheduled_at<=?
      AND pending.account_id NOT IN (SELECT value FROM json_each(?))
      AND (pending.mode='test' OR ((SELECT COUNT(*) FROM sales_outreach_jobs attempted WHERE attempted.account_id=pending.account_id
        AND attempted.mode='campaign' AND attempted.status IN ('sending','sent','uncertain') AND attempted.claimed_at>=?)<?
        AND (${DOMAIN_SQL('pending.recipient')} IN (SELECT value FROM json_each(?)) OR NOT EXISTS(SELECT 1 FROM sales_outreach_jobs recent
          WHERE recent.mode='campaign' AND recent.status IN ('sending','sent','uncertain') AND recent.claimed_at>=?
          AND ${DOMAIN_SQL('recent.recipient')}=${DOMAIN_SQL('pending.recipient')}))))
      AND (pending.mode='test' OR NOT EXISTS(SELECT 1 FROM sales_outreach_jobs prior
        WHERE prior.opportunity_id=pending.opportunity_id AND prior.mode='campaign' AND prior.status='sending'))
      ${eligible} ORDER BY pending.scheduled_at,pending.created_at,pending.id LIMIT 1)
    AND status='scheduled' RETURNING *`).bind(...bindings).first();
}

// A mail Gmail refused before sending (limit, authorization) goes back to the queue in its place.
async function requeue(db, job, reason) {
  await db.prepare(`UPDATE sales_outreach_jobs SET status='scheduled',claimed_at='',error_code=?,updated_at=?
    WHERE id=? AND status='sending'`).bind(reason, iso(), job.id).run();
  return 'deferred';
}

// Accounts whose sending is paused after a Gmail rate, quota or server error, until the time saved.
async function pausedAccounts(db) {
  const state = await settingValue(db, BACKOFF_KEY);
  return Object.entries(state).filter(([, item]) => Date.parse(item?.until) > Date.now()).map(([accountId]) => accountId);
}

async function pauseAccount(env, accountId, error) {
  const db = env.DB;
  const window = sendWindow(env);
  // A daily quota pauses until the next day's send window opens.
  const wait = error.backoffMs === 'day'
    ? nextSendStart(window, kstClock(outreachClock.now()).dayStart + DAY_MS) - outreachClock.now()
    : Number(error.backoffMs) || 0;
  if (wait <= 0) return;
  const state = Object.fromEntries(Object.entries(await settingValue(db, BACKOFF_KEY)).filter(([, item]) => Date.parse(item?.until) > Date.now()));
  state[accountId] = { until: iso(wait), code: String(error.code || '').slice(0, 60), at: iso() };
  await saveSetting(db, BACKOFF_KEY, state).run();
}

async function jobOutcome(db, job, status, reason) {
  await db.prepare(`UPDATE sales_outreach_jobs SET status=?,error_code=?,updated_at=?
    WHERE id=? AND status='sending'`).bind(status, reason, iso(), job.id).run();
  return status;
}

async function campaignAllowed(env, job) {
  if (!runnerReady(env) || !outreachPublicIdentity(env)) return false;
  const db = env.DB;
  const grant = await db.prepare('SELECT * FROM sales_outreach_permissions WHERE email=?').bind(job.recipient).first();
  if (permissionStatus(grant) !== 'allowed' || !await belongsToCustomer(db, job.customer_id, job.recipient)) return false;
  return !!(await db.prepare(`SELECT 1 FROM sales_opportunities o WHERE o.id=? AND o.customer_id=? AND ${FRESH_OPPORTUNITY_SQL}
    AND NOT EXISTS(SELECT 1 FROM sales_outreach_jobs prior WHERE prior.opportunity_id=o.id AND prior.id<>?
      AND prior.mode='campaign' AND prior.status IN ('sent','uncertain'))`).bind(job.opportunity_id, job.customer_id, job.id).first());
}

async function followupAllowed(env, job) {
  if (!runnerReady(env) || !outreachPublicIdentity(env)) return false;
  const db = env.DB;
  const grant = await db.prepare('SELECT * FROM sales_outreach_permissions WHERE email=?').bind(job.recipient).first();
  if (permissionStatus(grant) !== 'allowed' || !await belongsToCustomer(db, job.customer_id, job.recipient)) return false;
  return !!(await db.prepare(`SELECT 1 FROM sales_opportunities o
    JOIN sales_outreach_followups f ON f.opportunity_id=o.id AND f.job_id=? AND f.step=? AND f.status='queued'
    JOIN sales_outreach_jobs prev ON prev.opportunity_id=o.id AND prev.mode='campaign' AND prev.step=?
      AND prev.status='sent' AND prev.recipient=? AND prev.provider_thread_id=?
    WHERE o.id=? AND o.customer_id=? AND o.status IN ${FOLLOWUP_OPEN_SQL}
    AND NOT EXISTS(SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs x ON x.id=r.job_id
      WHERE x.opportunity_id=o.id AND x.mode='campaign')`).bind(
    job.id, job.step, job.step - 1, job.recipient, job.thread_id, job.opportunity_id, job.customer_id).first());
}

async function stopJob(db, job, reason) {
  await jobOutcome(db, job, 'blocked', reason);
  if (job.mode === 'campaign' && job.step > 1) {
    await db.batch(cancelFollowupStatements(db, { opportunityId: job.opportunity_id, reason, time: iso() }));
  }
  return 'blocked';
}

// Every saved address of a customer: its main email and its email channels.
const CUSTOMER_ADDRESSES = `SELECT LOWER(TRIM(c.email)) AS address FROM sales_customers c WHERE c.id=? AND TRIM(c.email)<>''
  UNION SELECT LOWER(TRIM(ch.normalized_value)) FROM sales_contact_channels ch WHERE ch.customer_id=? AND ch.channel='email'
  AND TRIM(ch.normalized_value)<>''`;

// The one customer whose saved addresses use this company domain, or '' when none or several do
// (a university or federation domain shared by many customers says nothing about which one wrote).
async function domainOwner(db, domain) {
  if (!domain || PERSONAL_DOMAINS.includes(domain)) return '';
  const owners = await rows(db.prepare(`SELECT DISTINCT id FROM (
    SELECT c.id FROM sales_customers c WHERE TRIM(c.email)<>'' AND ${DOMAIN_SQL('TRIM(c.email)')}=?
    UNION SELECT ch.customer_id FROM sales_contact_channels ch WHERE ch.channel='email' AND ${DOMAIN_SQL('TRIM(ch.normalized_value)')}=?) LIMIT 2`)
    .bind(domain, domain));
  return owners.length === 1 ? owners[0].id : '';
}

// The latest customer mail this inbound sender answers: the same address, another saved address of
// the same customer, or the customer's own company domain.
async function customerJobFor(db, accountId, address) {
  const latest = `SELECT j.* FROM sales_outreach_jobs j WHERE j.account_id=? AND j.mode='campaign' AND j.status='sent' AND j.sent_at>=?`;
  const since = iso(-TRACK_DAYS * DAY_MS);
  const same = await db.prepare(`${latest} AND (j.recipient=? OR j.customer_id IN (
      SELECT c.id FROM sales_customers c WHERE LOWER(TRIM(c.email))=?
      UNION SELECT ch.customer_id FROM sales_contact_channels ch WHERE ch.channel='email' AND LOWER(TRIM(ch.normalized_value))=?))
    ORDER BY j.sent_at DESC LIMIT 1`).bind(accountId, since, address, address, address).first();
  if (same) return same;
  const owner = await domainOwner(db, domainOf(address));
  return owner ? await db.prepare(`${latest} AND j.customer_id=? ORDER BY j.sent_at DESC LIMIT 1`).bind(accountId, since, owner).first() : null;
}

function replyKind(message, job) {
  if (message.autoSubmitted && String(message.autoSubmitted).toLowerCase() !== 'no') return 'auto_reply';
  return job.mode === 'campaign' && looksLikeOptOut(message) ? 'unsubscribe' : 'reply';
}

// Reads an inbound mail outside every tracked thread and saves it as the customer's reply when the
// sender matches a customer who got campaign mail. Returns whether a reply was saved.
async function matchOutsideReply(env, sender, messageId) {
  const db = env.DB;
  const message = await readGmailMessage(env, sender, messageId, { metadata: true });
  const from = email(message.from);
  const date = Date.parse(message.receivedAt);
  const labels = Array.isArray(message.labels) ? message.labels : [];
  if (!from || from === email(sender.email) || /^(?:mailer-daemon|postmaster)@/i.test(from) || !Number.isFinite(date)
    || labels.includes('SENT') || labels.includes('SPAM') || labels.includes('TRASH')) return false;
  const job = await customerJobFor(db, sender.id, from);
  if (!job || date < Date.parse(job.claimed_at) - 15e3) return false;
  return saveReply(db, message, job, '', { sender: from, kind: replyKind(message, job), receivedAt: new Date(date).toISOString() });
}

// Searches the mailbox, right before a follow-up, for mail from the customer since the first mail:
// any of its saved addresses, or its company domain when no other customer shares it.
async function outsideReply(env, job, sender) {
  const db = env.DB;
  const first = await db.prepare(`SELECT MIN(claimed_at) AS at FROM sales_outreach_jobs WHERE opportunity_id=? AND mode='campaign'
    AND status='sent'`).bind(job.opportunity_id).first();
  const since = Date.parse(first?.at);
  if (!Number.isFinite(since)) return null;
  const terms = new Set([job.recipient, ...(await rows(db.prepare(CUSTOMER_ADDRESSES).bind(job.customer_id, job.customer_id))).map(row => row.address)]);
  const domain = domainOf(job.recipient);
  if (await domainOwner(db, domain) === job.customer_id) terms.add(`@${domain}`);
  const list = [];
  for (const term of terms) {
    if (!/^[^\s()"]+$/.test(term) || `${list.join(' OR ')} OR ${term}`.length > 360) continue;
    list.push(term);
  }
  if (!list.length) return null;
  const found = await listGmailMessages(env, sender, `after:${Math.floor(since / 1000) - 60} -in:sent -in:drafts -in:chats `
    + `-from:(mailer-daemon OR postmaster) from:(${list.join(' OR ')})`, 5);
  return found.find(item => item.threadId !== job.thread_id) || null;
}

// Reads the Gmail thread right before a follow-up: any message that is not ours (a reply, auto-reply or
// bounce, even one the periodic sync has not stored yet) stops the follow-up. The thread also gives the
// Message-ID Gmail actually used, for In-Reply-To and References.
async function prepareFollowup(env, job, sender) {
  const db = env.DB;
  if (!can(sender, READ_SCOPE)) return stopJob(db, job, 'FOLLOWUP_READ_SCOPE');
  if (!await followupAllowed(env, job)) return stopJob(db, job, 'SEND_PERMISSION_CHANGED');
  const retry = async () => {
    if (job.error_code === 'FOLLOWUP_THREAD_RETRY') return stopJob(db, job, 'FOLLOWUP_THREAD_UNAVAILABLE');
    await db.prepare(`UPDATE sales_outreach_jobs SET status='scheduled',claimed_at='',scheduled_at=?,
      error_code='FOLLOWUP_THREAD_RETRY',updated_at=? WHERE id=? AND status='sending'`).bind(iso(FOLLOWUP_RETRY_MS), iso(), job.id).run();
    return 'retry';
  };
  let messages;
  try {
    messages = await readGmailThread(env, sender, job.thread_id);
  } catch {
    return retry();
  }
  const own = email(sender.email);
  if (!messages.length || messages.some(message => message.from !== own)) return stopJob(db, job, 'FOLLOWUP_THREAD_ACTIVITY');
  // A reply written as a new mail, or from a colleague at the same company, is outside the thread.
  let outside;
  try {
    outside = await outsideReply(env, job, sender);
  } catch {
    return retry();
  }
  if (outside) {
    await matchOutsideReply(env, sender, outside.id).catch(() => false);
    return stopJob(db, job, 'FOLLOWUP_OUTSIDE_REPLY');
  }
  const previous = await db.prepare(`SELECT provider_message_id FROM sales_outreach_jobs
    WHERE opportunity_id=? AND mode='campaign' AND step=? AND status='sent'`).bind(job.opportunity_id, job.step - 1).first();
  const idsOf = value => (String(value || '').match(/<[^<>\s]+>/g) || []).map(item => item.slice(1, -1));
  const parent = idsOf(messages.find(message => message.id === previous?.provider_message_id)?.rfcMessageId)[0]
    || idsOf(job.in_reply_to)[0];
  const sent = messages.flatMap(message => idsOf(message.rfcMessageId));
  const references = [...new Set(sent.length ? sent : idsOf(job.reference_ids))].slice(-20);
  if (!parent) return stopJob(db, job, 'FOLLOWUP_THREAD_UNAVAILABLE');
  return { threadId: job.thread_id, inReplyTo: parent, references: references.includes(parent) ? references : [...references, parent].slice(-20) };
}

function jobActivity(db, job, { activityId, direction, note, occurredAt, at }) {
  return db.prepare(`INSERT INTO sales_activities(id,customer_id,opportunity_id,direction,channel,note,occurred_at,created_at)
    VALUES(?,?,?,?,'email',?,?,?) ON CONFLICT(id) DO NOTHING`).bind(
    activityId, job.customer_id, job.opportunity_id, direction, note, occurredAt, at);
}

async function recordSent(db, job, response) {
  const time = iso();
  const statements = [
    db.prepare(`UPDATE sales_outreach_jobs SET status='sent',sent_at=?,provider_message_id=?,provider_thread_id=?,next_sync_at=?,
      error_code='',updated_at=? WHERE id=? AND status IN ('sending','uncertain')`).bind(
      time, response.id, response.threadId, iso(POLL_INTERVAL_MS), time, job.id),
  ];
  if (job.mode === 'campaign' && job.step > 1) {
    statements.push(jobActivity(db, job, {
      activityId: `SA-OUT-${job.id}`, direction: 'outbound',
      note: `Gmail에서 후속 메일 ${job.step}차 발송 요청을 확인했습니다. ${job.subject.slice(0, 300)}`, occurredAt: time, at: time,
    }));
    statements.push(db.prepare(`UPDATE sales_opportunities SET last_sent_at=?,send_state=?,updated_at=? WHERE id=? AND customer_id=?`)
      .bind(time, `후속 ${job.step}차 발송 완료`, time, job.opportunity_id, job.customer_id));
    statements.push(db.prepare(`UPDATE sales_outreach_followups SET status='sent',updated_at=? WHERE job_id=? AND status='queued'`)
      .bind(time, job.id));
  } else if (job.mode === 'campaign') {
    statements.push(jobActivity(db, job, {
      activityId: `SA-OUT-${job.id}`, direction: 'outbound',
      note: `Gmail에서 발송 요청을 확인했습니다. ${job.subject.slice(0, 300)}`, occurredAt: time, at: time,
    }));
    statements.push(db.prepare(`UPDATE sales_opportunities SET status=CASE WHEN status='미접촉' THEN '연락 완료' ELSE status END,
      last_sent_at=?,send_state='발송 완료',updated_at=? WHERE id=? AND customer_id=?`).bind(
      time, time, job.opportunity_id, job.customer_id));
  }
  if (job.mode === 'campaign') statements.push(await nextContactAfterSend(db, job, time));
  await db.batch(statements);
}

// After a campaign mail goes out, the CRM gets a next-contact date: the next approved follow-up, or a reply
// check a few days later. An operator's own date and action are kept.
async function nextContactAfterSend(db, job, time) {
  const next = await db.prepare(`SELECT step, delay_days FROM sales_outreach_followups
    WHERE opportunity_id=? AND step=? AND status='approved'`).bind(job.opportunity_id, job.step + 1).first();
  const step = job.step > 1 ? `후속 메일 ${job.step}차` : '메일';
  const [days, action] = next
    ? [next.delay_days, `${step} 발송 완료 · 후속 메일 ${next.step}차 발송 예정 ${FOLLOWUP_MARK}`]
    : [REPLY_CHECK_DAYS, `${step} 발송 완료 · 회신 확인 ${FOLLOWUP_MARK}`];
  return db.prepare(`UPDATE sales_opportunities SET next_contact_date=?,next_action=?,updated_at=?
    WHERE id=? AND customer_id=? AND (next_contact_date='' OR next_action='' OR next_action LIKE ?)`).bind(
    kstDay(new Date(Date.parse(time) + days * DAY_MS).toISOString()), action, time,
    job.opportunity_id, job.customer_id, `%${FOLLOWUP_MARK}`);
}

async function sendClaim(env, job) {
  const db = env.DB;
  const sender = await db.prepare('SELECT * FROM sales_outreach_accounts WHERE id=?').bind(job.account_id).first();
  if (!can(sender, SEND_SCOPE) || !gmailConfiguration(env).configured) {
    return await jobOutcome(db, job, 'blocked', 'SENDER_DISCONNECTED');
  }
  if (job.mode === 'test' && email(sender.email) !== job.recipient) {
    return await jobOutcome(db, job, 'blocked', 'TEST_RECIPIENT_CHANGED');
  }
  const followup = job.mode === 'campaign' && job.step > 1;
  let thread = {};
  if (followup) {
    thread = await prepareFollowup(env, job, sender);
    if (typeof thread === 'string') return thread;
  } else if (job.mode === 'campaign' && !await campaignAllowed(env, job)) {
    return await jobOutcome(db, job, 'blocked', 'SEND_PERMISSION_CHANGED');
  }
  let attachment = null;
  if (job.attachment === PROPOSAL.summary.key) {
    try {
      attachment = await loadProposalSummary(env, outreachPublicIdentity(env)?.origin || 'https://megaspot.kr');
    } catch {
      return await jobOutcome(db, job, 'failed', 'ATTACHMENT_UNAVAILABLE');
    }
  } else if (job.attachment) {
    return await jobOutcome(db, job, 'failed', 'ATTACHMENT_UNAVAILABLE');
  }
  let listUnsubscribe = '';
  if (job.mode === 'campaign') {
    try {
      listUnsubscribe = await outreachUnsubscribeLink(env, job.id);
    } catch {
      return await jobOutcome(db, job, 'blocked', 'SENDER_UNCONFIGURED');
    }
  }
  let response;
  try {
    response = await sendGmail(env, sender, {
      recipient: job.recipient, subject: job.subject, body: job.body, rfcMessageId: job.rfc_message_id, ...thread, attachment, listUnsubscribe,
      beforeDispatch: async () => job.mode !== 'campaign' || await (followup ? followupAllowed(env, job) : campaignAllowed(env, job)),
    });
  } catch (error) {
    if (error?.code === 'GMAIL_DISPATCH_BLOCKED') return await stopJob(db, job, 'SEND_PERMISSION_CHANGED');
    if (error?.retry) {
      // Not sent: the mail waits in the queue. The account is paused or marked for reconnection.
      if (error.reauthorize) {
        await db.prepare(`UPDATE sales_outreach_accounts SET status='reauthorization',updated_at=? WHERE id=? AND status='connected'`)
          .bind(iso(), job.account_id).run();
      }
      if (error.backoffMs) await pauseAccount(env, job.account_id, error);
      return await requeue(db, job, error.reauthorize ? 'GMAIL_REAUTHORIZE' : String(error.code || 'GMAIL_RETRY').slice(0, 60));
    }
    if (error?.backoffMs) await pauseAccount(env, job.account_id, error);
    if (error?.definite) {
      await jobOutcome(db, job, 'failed', 'GMAIL_REJECTED');
      if (followup) await db.batch(cancelFollowupStatements(db, { opportunityId: job.opportunity_id, reason: 'GMAIL_REJECTED', time: iso() }));
      return 'failed';
    }
    return await jobOutcome(db, job, 'uncertain', 'GMAIL_RESULT_UNKNOWN');
  }
  if (!field(response?.id, 255) || !field(response?.threadId, 255)) {
    return await jobOutcome(db, job, 'uncertain', 'GMAIL_RESULT_UNKNOWN');
  }
  try {
    await recordSent(db, job, response);
  } catch {
    return await jobOutcome(db, job, 'uncertain', 'GMAIL_RESULT_UNKNOWN');
  }
  return 'sent';
}

async function sendTest(env, payload) {
  const db = env.DB;
  if (!gmailConfiguration(env).configured) bad('Gmail 연동 설정을 먼저 완료해 주세요.', 503, 'OUTREACH_UNCONFIGURED');
  const sender = await account(db, payload.accountId);
  if (!can(sender, SEND_SCOPE) || !email(sender.email)) {
    bad('발송 권한이 있는 본인 Gmail 계정을 연결해 주세요.', 409, 'OUTREACH_SEND_SCOPE');
  }
  const time = iso();
  const job = newJob({
    batchId: crypto.randomUUID(), accountId: sender.id, recipient: email(sender.email),
    subject: '[메가스팟] 본인 Gmail 연결 시험',
    body: '메가스팟 관리자에서 발송한 본인 계정 연결 시험 메일입니다.\n회신 확인을 시험하려면 이 메일에 짧게 답장해 주세요.',
    mode: 'test', scheduledAt: time, time,
  });
  const inserted = await insertJob(db, job, { limitTest: true }).first();
  if (!inserted) bad('직전 시험 발송을 확인한 뒤 다시 시도해 주세요.', 429, 'OUTREACH_TEST_LIMIT');
  await runSalesOutreach(env, { jobId: job.id });
  // A test that did not go now (not claimed, or put back after a Gmail limit) is closed, not sent later.
  await db.prepare(`UPDATE sales_outreach_jobs SET status='blocked',
    error_code=CASE WHEN error_code<>'' THEN error_code ELSE 'TEST_SEND_LIMIT' END,updated_at=?
    WHERE id=? AND status='scheduled'`).bind(iso(), job.id).run();
  return json({ ok: true, job: await db.prepare(jobSelect + ' WHERE j.id=?').bind(job.id).first() }, 201);
}

function headerIds(input) {
  return (Array.isArray(input) ? input.join(' ') : String(input || '')).toLowerCase().match(/<[^<>\s]+>/g) || [];
}

function looksLikeOptOut(message) {
  const first = String(message.body || message.snippet || '').split(/\r?\n/).find(line => line.trim()) || '';
  return /^(?:수신\s*거부(?:\s*(?:요청(?:합니다)?|부탁드립니다))?|구독\s*해지(?:\s*요청)?|unsubscribe)[\s.!?]*$/i.test(first.trim());
}

// A delivery failure notice. "Delivery Status Notification (Delay)" and other delay notices are not:
// the mail may still arrive.
function isBounceNotice(sender, subject) {
  const text = String(subject || '');
  return /^(?:mailer-daemon|postmaster)@/i.test(sender) && /delivery|undeliver|failure|failed|returned|전송 실패|반송|발송 실패/i.test(text)
    && !/delay|지연/i.test(text);
}

function replyDetails(message, job, originalRfc) {
  if (!field(message?.id, 255) || message.id === job.provider_message_id || message.threadId !== job.provider_thread_id) return null;
  const sender = email(message.from);
  const labels = Array.isArray(message.labels) ? message.labels : [];
  const date = Date.parse(message.receivedAt);
  if (!sender || !Number.isFinite(date) || date < Date.parse(job.claimed_at) - 15e3 ||
    labels.includes('TRASH') || labels.includes('SPAM')) return null;

  const rfcKnown = new Set([...headerIds(job.rfc_message_id), ...headerIds(originalRfc)]);
  const headers = [...headerIds(message.inReplyTo), ...headerIds(message.references)];
  const hasReference = headers.some(ref => rfcKnown.has(ref));
  const isBounce = isBounceNotice(sender, message.subject);
  if (job.mode === 'test') {
    if (sender !== job.recipient || !hasReference) return null;
  } else {
    if (labels.includes('SENT') || (!isBounce && sender !== job.recipient) || (headers.length && !hasReference && !isBounce)) return null;
  }

  let kind = 'reply';
  if (isBounce) kind = 'bounce';
  else if (message.autoSubmitted && String(message.autoSubmitted).toLowerCase() !== 'no') kind = 'auto_reply';
  else if (job.mode === 'campaign' && looksLikeOptOut(message)) kind = 'unsubscribe';
  return { sender, kind, receivedAt: new Date(date).toISOString() };
}

async function saveReply(db, message, job, originalRfc, details = replyDetails(message, job, originalRfc)) {
  if (!details) return false;
  const { sender, kind, receivedAt } = details;
  const replyId = 'SR-' + (await sha256(JSON.stringify([job.account_id, message.id]))).slice(0, 48);
  const received = await db.prepare('SELECT 1 FROM sales_outreach_replies WHERE id=?').bind(replyId).first();
  if (received) return false;
  const time = iso();
  const subject = String(message.subject || '').replace(/[\r\n\0]/g, ' ').slice(0, 400);
  const snippet = String(message.snippet || '').replace(/[\r\n\0]/g, ' ').slice(0, 300);
  const statements = [
    db.prepare(`INSERT INTO sales_outreach_replies(id,account_id,job_id,provider_message_id,sender,kind,subject,snippet,received_at,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id,provider_message_id) DO NOTHING`).bind(
      replyId, job.account_id, job.id, message.id, sender, kind, subject, snippet, receivedAt, time),
  ];
  if (job.mode === 'campaign' && (kind === 'reply' || kind === 'unsubscribe')) {
    const summary = kind === 'unsubscribe' ? 'Gmail 수신거부 회신을 확인했습니다.' : 'Gmail 회신을 확인했습니다.';
    const belongs = 'EXISTS(SELECT 1 FROM sales_outreach_replies r WHERE r.id=? AND r.job_id=?)';
    statements.push(db.prepare(`INSERT INTO sales_activities(id,customer_id,opportunity_id,direction,channel,note,occurred_at,created_at)
      SELECT ?,?,?,'inbound','email',?,?,? WHERE ${belongs} ON CONFLICT(id) DO NOTHING`).bind(
      `SA-${replyId}`, job.customer_id, job.opportunity_id, summary, receivedAt, time, replyId, job.id));
    if (kind === 'reply') {
      statements.push(db.prepare(`UPDATE sales_opportunities SET status='회신',updated_at=?
        WHERE id=? AND customer_id=? AND status IN ('미접촉','연락 완료') AND ${belongs}`).bind(
        time, job.opportunity_id, job.customer_id, replyId, job.id));
    } else {
      statements.push(db.prepare(`INSERT INTO sales_outreach_permissions(email,status,reason,proof,created_at,updated_at)
        SELECT ?,'blocked','Gmail 수신거부 회신','수신자가 Gmail 답장으로 수신거부를 요청함',?,? WHERE ${belongs}
        ON CONFLICT(email) DO UPDATE SET status='blocked',reason=excluded.reason,proof=excluded.proof,
        expires_on='',updated_at=excluded.updated_at WHERE sales_outreach_permissions.updated_at<=excluded.updated_at`).bind(
        job.recipient, receivedAt, receivedAt, replyId, job.id));
    }
    statements.push(stopQueued(db, job.recipient, time, kind === 'unsubscribe' ? 'RECIPIENT_UNSUBSCRIBED' : 'RECIPIENT_REPLIED'));
  }
  if (job.mode === 'campaign' && (kind === 'bounce' || kind === 'auto_reply')) {
    statements.push(stopQueued(db, job.recipient, time, kind === 'bounce' ? 'RECIPIENT_BOUNCED' : 'RECIPIENT_AUTO_REPLIED'));
  }
  if (job.mode === 'campaign' && kind === 'bounce') {
    // A bounced address is blocked like an unsubscribe. An address already blocked keeps its reason;
    // the operator can allow it again from the customer's contact tab.
    statements.push(db.prepare(`INSERT INTO sales_outreach_permissions(email,status,reason,proof,created_at,updated_at)
      SELECT ?,'blocked','반송',?,?,? WHERE EXISTS(SELECT 1 FROM sales_outreach_replies r WHERE r.id=? AND r.job_id=?)
      ON CONFLICT(email) DO UPDATE SET status='blocked',reason=excluded.reason,proof=excluded.proof,expires_on='',updated_at=excluded.updated_at
      WHERE sales_outreach_permissions.status='allowed'`).bind(
      job.recipient, `반송 알림: ${subject.slice(0, 300) || '제목 없음'}`, receivedAt, receivedAt, replyId, job.id));
  }
  if (job.mode === 'campaign') {
    const reason = { reply: 'RECIPIENT_REPLIED', unsubscribe: 'RECIPIENT_UNSUBSCRIBED', bounce: 'RECIPIENT_BOUNCED', auto_reply: 'RECIPIENT_AUTO_REPLIED' }[kind];
    statements.push(...await stopRecipientFollowups(db, job.recipient, time, reason, job.opportunity_id));
  }
  await db.batch(statements);
  return true;
}

function threadsPerRun(env) {
  const value = Number(env?.SALES_OUTREACH_THREADS_PER_RUN);
  return Number.isInteger(value) && value >= 5 ? Math.min(value, 50) : THREADS_PER_RUN;
}

// The next safety re-check of a sent thread: hourly on its first day, every 6 hours in its first week,
// then daily. New mail is normally found sooner by discoverInbound.
function nextThreadCheck(sentAt, now = Date.now()) {
  const age = now - (Date.parse(sentAt) || now);
  return new Date(now + SYNC_TIERS.find(([within]) => age < within)[1]).toISOString();
}

async function settingValue(db, key) {
  try {
    return JSON.parse((await db.prepare('SELECT value FROM settings WHERE key=?').bind(key).first())?.value || '{}') || {};
  } catch {
    return {};
  }
}

function saveSetting(db, key, value) {
  return db.prepare(`INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`).bind(key, JSON.stringify(value), iso());
}

// One Gmail search per account finds the threads that got mail since the last pass; their tracked jobs
// become due now. A second search finds bounce notices, which some providers send outside the original
// thread: those are matched to the sent job by its Message-ID, or else by the failed recipient address.
async function discoverInbound(env, accounts) {
  const db = env.DB;
  const state = await settingValue(db, DISCOVERY_KEY);
  const now = Date.now();
  let bounces = 0, replies = 0;
  for (const sender of accounts) {
    const since = Math.max(Date.parse(state[sender.id] || '') - DISCOVERY_OVERLAP_MS || 0, now - 2 * DAY_MS);
    const after = `after:${Math.floor(since / 1000)}`;
    try {
      const inbound = await listGmailMessages(env, sender, `${after} -in:sent -in:drafts -in:chats`, 200);
      const threads = [...new Set(inbound.map(item => item.threadId))];
      const tracked = new Set();
      if (threads.length) {
        await db.prepare(`UPDATE sales_outreach_jobs SET next_sync_at=? WHERE account_id=? AND status='sent'
          AND provider_thread_id IN (SELECT value FROM json_each(?))`).bind(iso(), sender.id, JSON.stringify(threads)).run();
        for (const row of await rows(db.prepare(`SELECT DISTINCT provider_thread_id AS t FROM sales_outreach_jobs
          WHERE account_id=? AND provider_thread_id IN (SELECT value FROM json_each(?))`).bind(sender.id, JSON.stringify(threads)))) tracked.add(row.t);
      }
      // Mail outside every tracked thread may still be a customer's reply (a new mail, or a colleague's).
      // Each is read once; when more arrive than one pass reads, the checkpoint stays until all are read.
      const seen = new Set(state.seen?.[sender.id] || []);
      const unread = inbound.filter(item => !tracked.has(item.threadId) && !seen.has(item.id)).reverse();
      for (const item of unread.slice(0, INBOUND_READS_PER_RUN)) {
        if (await matchOutsideReply(env, sender, item.id).catch(() => false)) replies++;
        seen.add(item.id);
      }
      const complete = unread.length <= INBOUND_READS_PER_RUN;
      const notices = await listGmailMessages(env, sender, `${after} from:(mailer-daemon OR postmaster)`, 50);
      bounces += await matchBounces(env, sender, notices);
      state.seen = { ...state.seen, [sender.id]: complete ? inbound.map(item => item.id) : [...seen].slice(-1000) };
      if (complete) state[sender.id] = new Date(now).toISOString();
    } catch {
      // The next pass searches from the same point again.
    }
  }
  await saveSetting(db, DISCOVERY_KEY, state).run();
  return bounces + replies;
}

async function matchBounces(env, sender, notices) {
  const db = env.DB;
  if (!notices.length) return 0;
  const tracked = new Set((await rows(db.prepare(`SELECT provider_thread_id AS t FROM sales_outreach_jobs
    WHERE account_id=? AND status='sent' AND provider_thread_id IN (SELECT value FROM json_each(?))`)
    .bind(sender.id, JSON.stringify(notices.map(item => item.threadId))))).map(row => row.t));
  const seen = new Set((await rows(db.prepare(`SELECT provider_message_id AS m FROM sales_outreach_replies
    WHERE account_id=? AND provider_message_id IN (SELECT value FROM json_each(?))`)
    .bind(sender.id, JSON.stringify(notices.map(item => item.id))))).map(row => row.m));
  const own = email(sender.email);
  let saved = 0;
  // A notice inside a tracked thread is read with that thread.
  for (const notice of notices.filter(item => !tracked.has(item.threadId) && !seen.has(item.id)).slice(0, BOUNCE_READS_PER_RUN)) {
    let message;
    try {
      message = await readGmailMessage(env, sender, notice.id);
    } catch {
      continue;
    }
    const from = email(message.from);
    const date = Date.parse(message.receivedAt);
    if (!from || !isBounceNotice(from, message.subject) || !Number.isFinite(date)) continue;
    const ids = [...new Set([...message.text.matchAll(/outreach-[0-9a-f-]{36}@(?:megaspot\.kr|mail\.gmail\.com)/gi)].map(match => `<${match[0].toLowerCase()}>`))];
    const recipients = [...new Set([...message.text.matchAll(/(?:final-recipient|original-recipient|x-failed-recipients)\s*:\s*(?:rfc822\s*;)?\s*<?([^\s<>;,]+@[^\s<>;,]+)/gi)]
      .map(match => email(match[1])).filter(address => address && address !== own))];
    const job = (ids.length && await db.prepare(`SELECT * FROM sales_outreach_jobs WHERE account_id=? AND mode='campaign' AND status='sent'
        AND LOWER(rfc_message_id) IN (SELECT value FROM json_each(?)) ORDER BY sent_at DESC LIMIT 1`).bind(sender.id, JSON.stringify(ids)).first())
      || (recipients.length === 1 && await db.prepare(`SELECT * FROM sales_outreach_jobs WHERE account_id=? AND mode='campaign' AND status='sent'
        AND recipient=? AND sent_at<=? AND sent_at>=? ORDER BY sent_at DESC LIMIT 1`).bind(
        sender.id, recipients[0], new Date(date).toISOString(), new Date(date - BOUNCE_MATCH_DAYS * DAY_MS).toISOString()).first());
    if (!job || date < Date.parse(job.claimed_at) - 15e3) continue;
    if (await saveReply(db, message, job, '', { sender: from, kind: 'bounce', receivedAt: new Date(date).toISOString() })) saved++;
  }
  return saved;
}

async function syncReplies(env, force) {
  const db = env.DB;
  const time = iso();
  const accounts = await rows(db.prepare(`SELECT * FROM sales_outreach_accounts WHERE status='connected' AND instr(' '||scopes||' ',?)>0
    AND EXISTS(SELECT 1 FROM sales_outreach_jobs j WHERE j.account_id=sales_outreach_accounts.id AND j.status='sent'
      AND j.provider_thread_id<>'' AND j.sent_at>=?)`).bind(` ${READ_SCOPE} `, iso(-TRACK_DAYS * DAY_MS)));
  if (!accounts.length) return { received: 0, synced: 0, syncErrors: 0 };
  const bounced = await discoverInbound(env, accounts);
  const senders = new Map(accounts.map(item => [item.id, item]));
  const candidates = await rows(db.prepare(`WITH tracked AS (
    SELECT j.*, EXISTS(SELECT 1 FROM sales_outreach_jobs pending WHERE pending.recipient=j.recipient AND pending.mode='campaign'
      AND pending.status='scheduled' AND pending.scheduled_at<=?) AS has_due
    FROM sales_outreach_jobs j JOIN sales_outreach_accounts a ON a.id=j.account_id AND a.status='connected'
    WHERE j.status='sent' AND j.provider_thread_id<>'' AND j.sent_at>=? AND instr(' '||a.scopes||' ',?)>0
  ) SELECT * FROM tracked WHERE (?=1 OR next_sync_at<=? OR has_due=1)
    ORDER BY has_due DESC, next_sync_at, sent_at DESC LIMIT ?`).bind(
    time, iso(-TRACK_DAYS * DAY_MS), ` ${READ_SCOPE} `, force ? 1 : 0, time, threadsPerRun(env)));
  let received = bounced, synced = 0, syncErrors = 0;
  for (const job of candidates) {
    const claimed = await db.prepare(`UPDATE sales_outreach_jobs SET next_sync_at=?
      WHERE id=? AND next_sync_at=? RETURNING id`).bind(nextThreadCheck(job.sent_at), job.id, job.next_sync_at).first();
    if (!claimed) continue;
    try {
      const sender = senders.get(job.account_id);
      if (!can(sender, READ_SCOPE)) continue;
      const messages = await readGmailThread(env, sender, job.provider_thread_id);
      const original = messages.find(message => message.id === job.provider_message_id);
      for (const message of messages) {
        if (await saveReply(db, message, job, original?.rfcMessageId)) received++;
      }
      synced++;
    } catch {
      syncErrors++;
      await db.prepare('UPDATE sales_outreach_jobs SET next_sync_at=? WHERE id=?').bind(iso(POLL_INTERVAL_MS), job.id).run();
    }
  }
  return { received, synced, syncErrors };
}

function followupStop(item) {
  if (!can({ status: item.account_status, scopes: item.account_scopes }, READ_SCOPE)) return 'FOLLOWUP_READ_SCOPE';
  if (item.has_reply) return 'RECIPIENT_REPLIED';
  if (!['미접촉', '연락 완료'].includes(item.opportunity_status)) return 'OPPORTUNITY_PROGRESSED';
  const grant = { status: item.grant_status, reason: item.reason, proof: item.proof, expires_on: item.expires_on };
  const status = permissionStatus(grant);
  if (status === 'blocked') return 'PERMISSION_BLOCKED';
  if (status !== 'allowed') return 'PERMISSION_REQUIRED';
  return '';
}

// Turns approved follow-up steps into scheduled jobs once the previous step was sent, and closes plans
// whose previous mail can no longer go out. Each job keeps its own content snapshot and unsubscribe link.
async function advanceFollowups(env) {
  if (!runnerReady(env) || !outreachPublicIdentity(env)) return 0;
  const db = env.DB;
  const time = iso();
  const stopped = await rows(db.prepare(`SELECT DISTINCT f.opportunity_id AS opportunityId,
      CASE WHEN j.error_code<>'' THEN j.error_code ELSE 'FOLLOWUP_' || UPPER(j.status) END AS reason
    FROM sales_outreach_followups f JOIN sales_outreach_jobs j ON j.id=f.job_id
    WHERE f.status='queued' AND j.status IN ('blocked','canceled','failed')
    UNION SELECT DISTINCT f.opportunity_id, 'PREVIOUS_STEP_STOPPED' FROM sales_outreach_followups f
    WHERE f.status='approved' AND NOT EXISTS(SELECT 1 FROM sales_outreach_jobs p WHERE p.opportunity_id=f.opportunity_id
      AND p.mode='campaign' AND p.step=f.step-1 AND p.status IN ('scheduled','sending','uncertain','sent'))
    AND NOT EXISTS(SELECT 1 FROM sales_outreach_followups q WHERE q.opportunity_id=f.opportunity_id
      AND q.step=f.step-1 AND q.status IN ('approved','queued'))
    LIMIT 20`));
  for (const item of stopped) {
    await db.batch(cancelFollowupStatements(db, { opportunityId: item.opportunityId, reason: item.reason, time }));
  }
  const due = await rows(db.prepare(`SELECT f.id AS followup_id,f.step,f.delay_days,f.body AS followup_body,
      f.opportunity_id,f.customer_id,p.account_id,p.recipient,p.subject,p.sent_at,p.provider_thread_id,
      p.rfc_message_id,p.reference_ids,o.status AS opportunity_status,o.attach_proposal,o.title,o.event_type,
      c.name AS customer_name,c.parent_organization,c.organization_unit,c.contact_name,a.status AS account_status,a.scopes AS account_scopes,
      g.status AS grant_status,g.reason,g.proof,g.expires_on,
      EXISTS(SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs x ON x.id=r.job_id
        WHERE x.opportunity_id=f.opportunity_id AND x.mode='campaign') AS has_reply
    FROM sales_outreach_followups f
    JOIN sales_outreach_jobs p ON p.opportunity_id=f.opportunity_id AND p.mode='campaign' AND p.step=f.step-1 AND p.status='sent'
    JOIN sales_opportunities o ON o.id=f.opportunity_id AND o.customer_id=f.customer_id
    JOIN sales_customers c ON c.id=o.customer_id
    JOIN sales_outreach_accounts a ON a.id=p.account_id
    LEFT JOIN sales_outreach_permissions g ON g.email=p.recipient
    WHERE f.status='approved' AND p.provider_thread_id<>'' ORDER BY p.sent_at LIMIT 10`));
  let queued = 0;
  for (const item of due) {
    const scheduledAt = new Date(Math.max(Date.now(), Date.parse(item.sent_at) + item.delay_days * DAY_MS)).toISOString();
    // A plan saved before variables were filled, or changed by find-and-replace, is filled here.
    // A variable that still has no value stops the plan instead of sending the braces.
    const problems = new Set();
    const body = fillTemplate(item.followup_body, item, problems);
    let reason = followupStop(item) || (problems.size ? 'FOLLOWUP_VARIABLE' : '');
    if (reason) {
      await db.batch(cancelFollowupStatements(db, { opportunityId: item.opportunity_id, reason, time, replied: reason === 'RECIPIENT_REPLIED' }));
      continue;
    }
    const job = newJob({
      batchId: `followup-${item.followup_id}`, accountId: item.account_id, customerId: item.customer_id,
      opportunityId: item.opportunity_id, recipient: item.recipient, subject: item.subject, body,
      mode: 'campaign', scheduledAt, time, step: item.step, threadId: item.provider_thread_id,
      inReplyTo: item.rfc_message_id, referenceIds: `${item.reference_ids} ${item.rfc_message_id}`.trim(),
    });
    // Follow-ups link the detailed proposal only; the first mail linked both files.
    const content = { ...job, ...await campaignGmailContent(env, job, { proposalLink: item.attach_proposal === 1 && 'followup' }) };
    const exists = 'EXISTS(SELECT 1 FROM sales_outreach_jobs WHERE id=?)';
    await db.batch([
      insertJob(db, content, { ignore: true }),
      db.prepare(`UPDATE sales_outreach_followups SET status='queued',job_id=?,updated_at=?
        WHERE id=? AND status='approved' AND ${exists}`).bind(job.id, time, item.followup_id, job.id),
      db.prepare(`UPDATE sales_opportunities SET next_contact_date=?,next_action=?,updated_at=?
        WHERE id=? AND ${exists} AND (next_contact_date='' OR next_action='' OR next_action LIKE ?)`).bind(
        kstDay(scheduledAt), `후속 메일 ${item.step}차 발송 예정 ${FOLLOWUP_MARK}`, time, item.opportunity_id, job.id, `%${FOLLOWUP_MARK}`),
    ]);
    if (await db.prepare("SELECT 1 FROM sales_outreach_followups WHERE id=? AND status='queued'").bind(item.followup_id).first()) queued++;
  }
  return queued;
}

// A mail whose send result is unknown is looked up in the sender's mailbox by its own Message-ID.
// Found (in Sent, or anywhere): it went out, and is recorded as sent. Still absent an hour after the
// attempt: Gmail never took it, so it is closed as not sent and the first mail's draft can be approved
// again. It is never re-sent automatically: a copy Gmail sent but that is no longer in the mailbox
// would otherwise reach the customer twice.
async function settleUncertain(env) {
  const db = env.DB;
  const time = iso();
  const pending = await rows(db.prepare(`SELECT j.* FROM sales_outreach_jobs j JOIN sales_outreach_accounts a ON a.id=j.account_id
    WHERE j.status='uncertain' AND j.next_sync_at<=? AND a.status='connected' AND instr(' '||a.scopes||' ',?)>0
    ORDER BY j.updated_at LIMIT ?`).bind(time, ` ${READ_SCOPE} `, UNCERTAIN_PER_RUN));
  let settled = 0;
  for (const job of pending) {
    const sender = await db.prepare('SELECT * FROM sales_outreach_accounts WHERE id=?').bind(job.account_id).first();
    const messageId = String(job.rfc_message_id || '').replace(/^\s*<|>\s*$/g, '');
    let found = null;
    try {
      if (!/^[^\s<>()"]+@[^\s<>()"]+$/.test(messageId)) throw new Error('message id');
      found = (await listGmailMessages(env, sender, `in:anywhere rfc822msgid:${messageId}`, 5))[0] || null;
    } catch {
      await db.prepare(`UPDATE sales_outreach_jobs SET next_sync_at=? WHERE id=? AND status='uncertain'`).bind(iso(UNCERTAIN_CHECK_MS), job.id).run();
      continue;
    }
    if (found) {
      await recordSent(db, job, found);
      settled++;
    } else if (Date.now() - Date.parse(job.updated_at) >= UNCERTAIN_SETTLE_MS) {
      await db.prepare(`UPDATE sales_outreach_jobs SET status='failed',error_code='GMAIL_NOT_SENT',next_sync_at='',updated_at=?
        WHERE id=? AND status='uncertain'`).bind(iso(), job.id).run();
      settled++;
    } else {
      await db.prepare(`UPDATE sales_outreach_jobs SET next_sync_at=? WHERE id=? AND status='uncertain'`).bind(iso(UNCERTAIN_CHECK_MS), job.id).run();
    }
  }
  return settled;
}

export async function runSalesOutreach(env, { jobId = '', syncOnly = false } = {}) {
  if (!gmailConfiguration(env).configured) return { claimed: 0, sent: 0, received: 0, synced: 0, syncErrors: 0 };
  const db = env.DB;
  await db.prepare(`UPDATE sales_outreach_jobs SET status='uncertain',error_code='GMAIL_RESULT_UNKNOWN',updated_at=?
    WHERE status='sending' AND claimed_at<?`).bind(iso(), iso(-STALE_CLAIM_MS)).run();
  const settled = jobId ? 0 : await settleUncertain(env);
  const replySync = jobId ? { received: 0, synced: 0, syncErrors: 0 } : await syncReplies(env, syncOnly);
  if (!jobId && !syncOnly) await advanceFollowups(env);
  if (!jobId && !syncOnly) await sendDailySummary(env).catch(() => {});
  let claimed = 0, sent = 0;
  const window = sendWindow(env);
  const campaignOpen = inSendWindow(window);
  const cap = pacedLimit(window, dailyLimit(env));
  if (!syncOnly && (jobId || runnerReady(env))) {
    const paused = await pausedAccounts(db);
    for (let index = 0; index < (jobId ? 1 : SENDS_PER_RUN); index++) {
      const job = await claim(db, jobId, { cap, campaignOpen, paused });
      if (!job) break;
      claimed++;
      const outcome = await sendClaim(env, job);
      if (outcome === 'sent') sent++;
      // A refused or paused account sends nothing more in this run.
      if (outcome === 'deferred' || (await pausedAccounts(db)).includes(job.account_id)) paused.push(job.account_id);
    }
  }
  return { claimed, sent, settled, ...replySync };
}

// The mail exactly as it was fixed at approval: subject, and body with the proposal links, sender
// details and unsubscribe link, so the operator can read what will go out.
async function jobContent(env, jobId) {
  const job = await env.DB.prepare(`SELECT j.id,j.step,j.recipient,j.subject,j.body,j.status,j.scheduled_at AS scheduledAt,c.name AS customerName
    FROM sales_outreach_jobs j LEFT JOIN sales_customers c ON c.id=j.customer_id WHERE j.id=?`).bind(jobId).first();
  if (!job) bad('메일을 찾을 수 없습니다.', 404, 'OUTREACH_JOB');
  return json({ ok: true, job });
}

async function replyBody(env, replyId) {
  const db = env.DB;
  const reply = await db.prepare(`SELECT r.id,r.account_id,r.provider_message_id,j.provider_thread_id
    FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id AND j.account_id=r.account_id
    WHERE r.id=?`).bind(replyId).first();
  if (!reply) bad('회신을 찾을 수 없습니다.', 404, 'OUTREACH_REPLY');
  const sender = await account(db, reply.account_id);
  if (!can(sender, READ_SCOPE)) bad('회신 원문을 읽을 Gmail 권한을 연결해 주세요.', 409, 'OUTREACH_READ_SCOPE');
  const messages = await readGmailThread(env, sender, reply.provider_thread_id);
  const message = messages.find(item => item.id === reply.provider_message_id && item.threadId === reply.provider_thread_id);
  if (!message) bad('Gmail에서 회신 원문을 찾을 수 없습니다.', 404, 'OUTREACH_REPLY_SOURCE');
  return json({ ok: true, body: String(message.body || message.snippet || '').slice(0, 20000) });
}

async function disconnect(env, payload) {
  const db = env.DB;
  const sender = await account(db, payload.accountId);
  await disconnectGmail(env, sender.id);
  await db.prepare(`UPDATE sales_outreach_jobs SET status='blocked',error_code='SENDER_DISCONNECTED',updated_at=?
    WHERE account_id=? AND status='scheduled'`).bind(iso(), sender.id).run();
  await log(env, 'outreach.disconnected', sender.id, 'admin');
  return json({ ok: true });
}

async function cancel(env, payload) {
  const time = iso();
  const result = await env.DB.prepare(`UPDATE sales_outreach_jobs SET status='canceled',updated_at=?
    WHERE id=? AND status='scheduled' RETURNING id,mode,opportunity_id`).bind(time, id(payload.jobId)).first();
  if (!result) bad('발송 예약 중인 메일만 취소할 수 있습니다.', 409, 'OUTREACH_CANCEL_STATE');
  if (result.mode === 'campaign') {
    await env.DB.batch(cancelFollowupStatements(env.DB, { opportunityId: result.opportunity_id, reason: 'ADMIN_CANCELED', time }));
  }
  await log(env, 'outreach.cancelled', result.id, 'admin');
  return json({ ok: true });
}

// Marking the last open reply of an opportunity handled also clears the "메일 회신 확인" next contact
// this module set when the reply came in. A date the operator set in the meantime is kept.
async function markHandled(env, payload) {
  const db = env.DB;
  const time = iso();
  const result = await db.prepare(`UPDATE sales_outreach_replies SET handled_at=CASE WHEN handled_at='' THEN ? ELSE handled_at END
    WHERE id=? RETURNING id,handled_at,job_id`).bind(time, id(payload.replyId)).first();
  if (!result) bad('회신을 찾을 수 없습니다.', 404, 'OUTREACH_REPLY');
  const cleared = await db.prepare(`UPDATE sales_opportunities SET next_contact_date='',next_action='',updated_at=?
    WHERE id=(SELECT opportunity_id FROM sales_outreach_jobs WHERE id=?) AND next_action=?
    AND NOT EXISTS(SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
      WHERE j.opportunity_id=sales_opportunities.id AND r.kind='reply' AND r.handled_at='')
    RETURNING id`).bind(time, result.job_id, REPLY_CHECK_ACTION).first();
  return json({ ok: true, handledAt: result.handled_at, clearedNextContact: Boolean(cleared) });
}

// The runner endpoint records every pass, so the admin screen can tell when scheduled sending stopped.
export async function recordRunnerResult(env, { ok, code = '' }) {
  const db = env.DB;
  const state = await settingValue(db, RUNNER_KEY);
  const time = iso();
  // A passing run clears the last failure: the warning lasts until the runner works again.
  const next = ok ? { lastRunAt: time, lastOkAt: time } : { ...state, lastRunAt: time, lastErrorAt: time, lastErrorCode: String(code).slice(0, 60) };
  await saveSetting(db, RUNNER_KEY, next).run();
}

// `after` leaves out bounces received before it (the warning's "확인함"); the shown bounce rate passes none.
async function bounceStats(db, after = '') {
  const since = (days) => { const time = iso(-days * DAY_MS); return after > time ? after : time; };
  return await db.prepare(`SELECT
    (SELECT COUNT(*) FROM sales_outreach_jobs WHERE mode='campaign' AND status='sent' AND sent_at>=?) AS sent30,
    (SELECT COUNT(DISTINCT r.job_id) FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
      WHERE j.mode='campaign' AND r.kind='bounce' AND r.received_at>=?) AS bounced30,
    (SELECT COUNT(*) FROM sales_outreach_jobs WHERE mode='campaign' AND status='sent' AND sent_at>=?) AS sent7,
    (SELECT COUNT(DISTINCT r.job_id) FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
      WHERE j.mode='campaign' AND r.kind='bounce' AND r.received_at>=?) AS bounced7,
    (SELECT COUNT(DISTINCT r.job_id) FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
      WHERE j.mode='campaign' AND r.kind='bounce' AND r.received_at>=?) AS bounced1`)
    .bind(iso(-30 * DAY_MS), since(30), iso(-7 * DAY_MS), since(7), since(1)).first();
}

// Problems that stop or endanger automatic mail, for the top of the sales screen and the admin dashboard.
// Each names what stopped and what to do. Nothing here sends a message outside the admin screen.
export async function outreachAlerts(env) {
  const db = env.DB;
  const [accounts, work, stats, runner, backoff, senders] = await Promise.all([
    rows(db.prepare(`SELECT a.email,a.status,
      (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE j.account_id=a.id AND j.status='scheduled') AS waiting,
      (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE j.account_id=a.id AND j.status='sent' AND j.sent_at>=?) AS tracked
      FROM sales_outreach_accounts a WHERE a.status<>'connected'`).bind(iso(-TRACK_DAYS * DAY_MS))),
    db.prepare(`SELECT
      (SELECT COUNT(*) FROM sales_outreach_jobs WHERE status='uncertain') AS uncertain,
      (SELECT COUNT(*) FROM sales_outreach_jobs j JOIN sales_outreach_accounts a ON a.id=j.account_id WHERE j.status='uncertain'
        AND (a.status<>'connected' OR instr(' '||a.scopes||' ',?)=0)) AS uncertainManual,
      (SELECT COUNT(*) FROM sales_outreach_jobs WHERE mode='campaign' AND status='scheduled') AS scheduled,
      (SELECT COUNT(*) FROM sales_outreach_followups WHERE status IN ('approved','queued')) AS followups,
      (SELECT COUNT(*) FROM sales_outreach_jobs WHERE mode='campaign' AND status='sent' AND sent_at>=?) AS tracked`).bind(` ${READ_SCOPE} `, iso(-TRACK_DAYS * DAY_MS)).first(),
    settingValue(db, BOUNCE_ACK_KEY).then(ack => bounceStats(db, typeof ack.at === 'string' ? ack.at : '')),
    settingValue(db, RUNNER_KEY),
    settingValue(db, BACKOFF_KEY),
    rows(db.prepare('SELECT id,email FROM sales_outreach_accounts')),
  ]);
  const alerts = [];
  for (const item of accounts) {
    if (item.status === 'reauthorization') {
      alerts.push({ code: 'GMAIL_REAUTHORIZE', text: `Gmail 연결이 만료됐습니다(${item.email}). 다시 연결할 때까지 예약 메일과 회신 확인이 멈춥니다.` });
    } else if (item.waiting || item.tracked) {
      alerts.push({ code: 'GMAIL_DISCONNECTED', text: `Gmail 연결이 끊겼습니다(${item.email}). 예약 ${item.waiting}건이 나가지 않고 회신 확인도 멈춥니다.` });
    }
  }
  if (runnerReady(env) && (work.scheduled || work.followups || work.tracked)) {
    const lastOk = Date.parse(runner.lastOkAt || '');
    const failing = Boolean(runner.lastErrorAt);
    if (!Number.isFinite(lastOk) || Date.now() - lastOk > RUNNER_STALE_MS) {
      alerts.push({ code: 'RUNNER_STALE', text: Number.isFinite(lastOk)
        ? `예약 실행이 ${kstMinute(runner.lastOkAt)} 이후 멈췄습니다. 예약 메일과 회신 확인이 진행되지 않습니다.`
        : '예약 실행 기록이 없습니다. 예약 메일과 회신 확인이 진행되지 않습니다.' });
    } else if (failing) {
      alerts.push({ code: 'RUNNER_FAILED', text: `예약 실행이 ${kstMinute(runner.lastErrorAt)}에 실패했습니다. 다음 실행에서 다시 시도합니다.` });
    }
  }
  const causes = { GMAIL_DAILY_LIMIT: '하루 발송 한도', GMAIL_SERVER_ERROR: 'Gmail 서버 오류', GMAIL_TOKEN_UNAVAILABLE: 'Google 인증 서버 오류' };
  for (const [accountId, item] of Object.entries(backoff)) {
    if (!(Date.parse(item?.until) > Date.now())) continue;
    const address = senders.find(row => row.id === accountId)?.email || '발신 계정';
    alerts.push({ code: 'GMAIL_PAUSED', text: `${causes[item.code] || 'Gmail 발송 속도 제한'} 때문에 ${kstMinute(item.until)}까지 발송을 멈췄습니다(${address}). 그 뒤 자동으로 이어서 보냅니다.` });
  }
  if (work.uncertain) {
    alerts.push({ code: 'UNCERTAIN', text: work.uncertainManual
      ? `발송 결과를 확인하지 못한 메일이 ${work.uncertain}건 있습니다. 그중 ${work.uncertainManual}건은 회신 읽기 연결이 없어 Gmail 보낸편지함에서 직접 확인해야 합니다.`
      : `발송 결과를 확인하지 못한 메일이 ${work.uncertain}건 있습니다. Gmail 보낸편지함을 자동으로 확인해 1시간 안에 정리합니다.` });
  }
  if (stats.bounced1 >= 5 || (stats.sent7 >= 20 && stats.bounced7 / stats.sent7 >= 0.05)) {
    alerts.push({ code: 'BOUNCE_SURGE', text: `반송이 많습니다(최근 7일 ${stats.bounced7}/${stats.sent7}통, 24시간 ${stats.bounced1}통). 수신 주소 목록을 확인해 주세요.` });
  }
  return alerts;
}

function kstMinute(value) {
  const date = new Date(Date.parse(value) + 9 * 3600e3);
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()} ${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
}

// The numbers on the CRM's "오늘 할 일" line.
export async function outreachToday(env) {
  const db = env.DB;
  const dayStart = new Date(`${kstToday()}T00:00:00+09:00`);
  const dayEnd = new Date(dayStart.getTime() + DAY_MS).toISOString();
  const [counts, ready] = await Promise.all([
    db.prepare(`SELECT
      (SELECT COUNT(*) FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id WHERE j.mode='campaign' AND r.kind='reply' AND r.handled_at='') AS openReplies,
      (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE j.mode='campaign' AND j.status IN ('scheduled','sending') AND j.scheduled_at<?) AS scheduledToday,
      (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE j.mode='campaign' AND j.status IN ('scheduled','sending')) AS scheduled,
      (SELECT COUNT(*) FROM sales_outreach_jobs j WHERE j.mode='campaign' AND j.status IN ('sending','sent','uncertain') AND j.claimed_at>=?) AS usedToday,
      (SELECT COUNT(DISTINCT j.opportunity_id) FROM sales_outreach_jobs j WHERE j.mode='campaign' AND ${OUTREACH_ATTENTION_SQL}) AS attention,
      (SELECT COUNT(*) FROM sales_outreach_accounts a WHERE a.status='connected') AS accounts`)
      .bind(dayEnd, dayStart.toISOString()).first(),
    db.prepare(`SELECT COUNT(*) AS n ${DRAFT_FROM} AND ${DRAFT_GROUP_SQL}='ready'`).first(),
  ]);
  return { ...counts, dailyLimit: dailyLimit(env) * Math.max(1, counts.accounts || 0),
    readyToSend: ready.n, alerts: await outreachAlerts(env) };
}

function requireCampaignSetup(env) {
  if (!gmailConfiguration(env).configured || !runnerReady(env) || !outreachPublicIdentity(env)) {
    bad('Gmail 발신 계정, 예약 실행 및 광고 발신 정보를 먼저 확인해 주세요.', 503, 'OUTREACH_UNCONFIGURED');
  }
}

async function opportunityRow(db, value) {
  const opportunityId = id(value);
  const row = opportunityId ? await db.prepare('SELECT * FROM sales_opportunities WHERE id=?').bind(opportunityId).first() : null;
  if (!row) bad('고객 메일 기록을 찾을 수 없습니다.', 404, 'OUTREACH_OPPORTUNITY');
  return row;
}

// The CRM values that template variables read, for one opportunity.
async function templateValues(db, opportunityId) {
  return await db.prepare(`SELECT o.title,o.event_type,c.name AS customer_name,c.parent_organization,c.organization_unit,c.contact_name
    FROM sales_opportunities o JOIN sales_customers c ON c.id=o.customer_id WHERE o.id=?`).bind(opportunityId).first() || {};
}

async function saveFollowups(env, payload) {
  const db = env.DB;
  const opportunity = await opportunityRow(db, payload.opportunityId);
  const current = (await followupPlans(db, [opportunity.id])).get(opportunity.id) || [];
  if (current.some(row => ['approved', 'queued'].includes(row.status))) {
    bad('승인된 후속 메일이 있습니다. 바꾸려면 먼저 남은 후속 메일을 취소해 주세요.', 409, 'OUTREACH_FOLLOWUP_LOCKED');
  }
  if (typeof payload.expectedVersion !== 'string' || payload.expectedVersion !== followupVersion(current)) {
    bad('다른 화면에서 바뀐 후속 메일입니다. 새로 불러온 뒤 다시 저장해 주세요.', 409, 'OUTREACH_FOLLOWUP_CHANGED');
  }
  if (!Array.isArray(payload.steps) || payload.steps.length > 2) bad('후속 메일은 2차와 3차까지 저장할 수 있습니다.');
  const sent = new Set(current.filter(row => row.status === 'sent').map(row => row.step));
  const steps = payload.steps.map(item => ({ step: item?.step, delayDays: item?.delayDays, body: field(item?.body, 20000) }));
  for (const item of steps) {
    if (![2, 3].includes(item.step) || !Number.isInteger(item.delayDays) || item.delayDays < 1 || item.delayDays > 30 || !item.body) {
      bad('후속 메일의 단계, 앞 메일 뒤 일수(1~30일)와 본문을 확인해 주세요.');
    }
    if (sent.has(item.step)) bad('이미 보낸 후속 메일은 바꿀 수 없습니다.', 409, 'OUTREACH_FOLLOWUP_SENT');
  }
  const numbers = steps.map(item => item.step);
  if (new Set(numbers).size !== numbers.length || (numbers.includes(3) && !numbers.includes(2) && !sent.has(2))) {
    bad('3차 후속 메일은 2차 후속 메일이 있어야 저장할 수 있습니다.');
  }
  // Variables are filled when the plan is saved, so the plan shows the text that will be sent.
  const values = await templateValues(db, opportunity.id);
  const problems = new Set();
  for (const item of steps) item.body = fillTemplate(item.body, values, problems);
  if (problems.size) bad(`후속 메일 변수를 확인해 주세요: ${[...problems].join(', ')}`, 400, 'OUTREACH_FOLLOWUP_VARIABLE');
  if (steps.some(item => item.body.length > 20000)) bad('후속 메일 문안이 너무 깁니다.');
  const time = iso();
  await db.batch([
    db.prepare("DELETE FROM sales_outreach_followups WHERE opportunity_id=? AND status IN ('planned','canceled')").bind(opportunity.id),
    ...steps.map(item => db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,'planned',?,?)`).bind(`SF-${crypto.randomUUID()}`, opportunity.id, opportunity.customer_id,
      item.step, item.delayDays, item.body, time, time)),
  ]);
  await log(env, 'outreach.followups.saved', opportunity.id, 'admin', { steps: numbers.length });
  const plan = (await followupPlans(db, [opportunity.id])).get(opportunity.id) || [];
  return json({ ok: true, followups: plan.map(followupView), followupVersion: followupVersion(plan) });
}

// Follow-ups for a first mail that was already sent. A first mail that is still a draft approves its
// follow-ups together with the first mail in the normal review.
async function approveFollowups(env, payload) {
  const db = env.DB;
  requireCampaignSetup(env);
  const opportunity = await opportunityRow(db, payload.opportunityId);
  const plan = (await followupPlans(db, [opportunity.id])).get(opportunity.id) || [];
  if (!plan.some(row => row.status === 'planned') || plan.some(row => ['approved', 'queued'].includes(row.status))) {
    bad('승인할 후속 메일 계획을 확인해 주세요.', 409, 'OUTREACH_FOLLOWUP_EMPTY');
  }
  if (payload.expectedVersion !== followupVersion(plan)) {
    bad('수정된 후속 메일이 있습니다. 현재 내용으로 다시 검토해 주세요.', 409, 'OUTREACH_FOLLOWUP_CHANGED');
  }
  const first = await db.prepare(`SELECT j.recipient,a.status,a.scopes,
      EXISTS(SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs x ON x.id=r.job_id
        WHERE x.opportunity_id=j.opportunity_id AND x.mode='campaign') AS has_reply
    FROM sales_outreach_jobs j JOIN sales_outreach_accounts a ON a.id=j.account_id
    WHERE j.opportunity_id=? AND j.mode='campaign' AND j.step=1 AND j.status='sent'`).bind(opportunity.id).first();
  if (!first) bad('1차 메일 발송이 확인된 고객만 후속 메일을 예약할 수 있습니다.', 409, 'OUTREACH_FOLLOWUP_NO_FIRST');
  if (!can(first, READ_SCOPE)) bad('후속 메일은 회신 읽기가 연결된 발신 계정에서만 예약할 수 있습니다.', 409, 'OUTREACH_READ_SCOPE');
  if (first.has_reply) bad('회신·반송이 확인된 메일에는 후속 메일을 예약하지 않습니다.', 409, 'OUTREACH_FOLLOWUP_REPLIED');
  if (!['미접촉', '연락 완료'].includes(opportunity.status)) {
    bad('아직 회신이 없는 고객만 후속 메일을 예약할 수 있습니다.', 409, 'OUTREACH_FOLLOWUP_PROGRESSED');
  }
  const grant = await db.prepare('SELECT * FROM sales_outreach_permissions WHERE email=?').bind(first.recipient).first();
  if (permissionStatus(grant) !== 'allowed') bad('발송 차단된 수신 주소입니다.', 409, 'OUTREACH_PERMISSION_REQUIRED');
  const time = iso();
  await db.prepare(`UPDATE sales_outreach_followups SET status='approved',approved_at=?,cancel_reason='',updated_at=?
    WHERE opportunity_id=? AND status='planned'`).bind(time, time, opportunity.id).run();
  await log(env, 'outreach.followups.approved', opportunity.id, 'admin');
  return json({ ok: true, queued: await advanceFollowups(env) });
}

// Follow-ups switched off keep their rows, canceled with FOLLOWUP_OFF (a planned step) or
// FOLLOWUP_OFF_APPROVED (an approved or queued one), so switching on restores them as they were.
const OFF_REASONS = ['FOLLOWUP_OFF', 'FOLLOWUP_OFF_APPROVED'];
const MAX_SETTINGS = 2000;

export function followupSwitch(plan) {
  if (plan.some(row => ['planned', 'approved', 'queued'].includes(row.status))) return 'on';
  if (plan.some(row => row.status === 'canceled' && OFF_REASONS.includes(row.cancel_reason))) return 'off';
  return 'none';
}

// The newest template with follow-up text for the customer's type. Templates have no type of their own,
// so a template named with 대행 counts as the agencies' one and any other as the direct customers' one.
function templateFor(templates, type) {
  return templates.find(item => templateSteps(item.followups).length && /대행/.test(item.name) === (type === 'agency')) || null;
}

// Turns one opportunity's follow-ups on or off. Returns '' when changed, or why it was left alone.
async function switchFollowups(db, opportunity, on, templates) {
  const time = iso();
  const plan = (await followupPlans(db, [opportunity.id])).get(opportunity.id) || [];
  const state = followupSwitch(plan);
  if (!on) {
    if (state !== 'on') return state === 'off' ? '이미 꺼져 있음' : '후속 메일 없음';
    await db.batch([
      db.prepare(`UPDATE sales_outreach_jobs SET status='canceled',error_code='FOLLOWUP_OFF',updated_at=?
        WHERE mode='campaign' AND step>1 AND status='scheduled' AND opportunity_id=?`).bind(time, opportunity.id),
      db.prepare(`UPDATE sales_outreach_followups SET status='canceled',
        cancel_reason=CASE WHEN status='planned' THEN 'FOLLOWUP_OFF' ELSE 'FOLLOWUP_OFF_APPROVED' END,job_id='',updated_at=?
        WHERE opportunity_id=? AND status IN ('planned','approved','queued')`).bind(time, opportunity.id),
      db.prepare(`UPDATE sales_opportunities SET next_contact_date='',next_action='',updated_at=? WHERE id=? AND next_action LIKE ?`)
        .bind(time, opportunity.id, `%${FOLLOWUP_MARK}`),
    ]);
    return '';
  }
  if (state === 'on') return '이미 켜져 있음';
  const answered = await db.prepare(`SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
    WHERE j.opportunity_id=? AND j.mode='campaign' LIMIT 1`).bind(opportunity.id).first();
  if (answered || !['미접촉', '연락 완료'].includes(opportunity.status)) return '회신이 왔거나 진행 중인 고객';
  if (state === 'off') {
    await db.prepare(`UPDATE sales_outreach_followups SET status=CASE WHEN cancel_reason='FOLLOWUP_OFF_APPROVED' THEN 'approved' ELSE 'planned' END,
      cancel_reason='',job_id='',updated_at=? WHERE opportunity_id=? AND status='canceled' AND cancel_reason IN ('FOLLOWUP_OFF','FOLLOWUP_OFF_APPROVED')`)
      .bind(time, opportunity.id).run();
    return '';
  }
  // No plan, or one stopped for another reason: a new plan from the customer type's template, for the
  // steps after the last mail that went out. Delays count from that mail when the plan is approved.
  const customer = await db.prepare('SELECT type FROM sales_customers WHERE id=?').bind(opportunity.customer_id).first();
  const template = templateFor(templates, customer?.type);
  const sentStep = Math.max(1, ...plan.filter(row => row.status === 'sent').map(row => row.step));
  // Without a template of the type, the text of the stopped plan is used again.
  const source = template ? templateSteps(template.followups)
    : plan.filter(row => row.status === 'canceled').map(row => ({ step: row.step, delayDays: row.delay_days, body: row.body }));
  if (!source.length) return '후속 문안이 있는 템플릿 없음';
  const steps = source.filter(step => step.step > sentStep);
  if (!steps.length) return '남은 후속 단계 없음';
  const values = await templateValues(db, opportunity.id);
  const problems = new Set();
  const filled = steps.map(step => ({ ...step, body: fillTemplate(step.body, values, problems) }));
  if (problems.size) return `변수 확인 필요: ${[...problems].join(', ')}`;
  await db.batch([
    db.prepare(`DELETE FROM sales_outreach_followups WHERE opportunity_id=? AND status='canceled'
      AND step IN (SELECT value FROM json_each(?))`).bind(opportunity.id, JSON.stringify(filled.map(step => step.step))),
    ...filled.map(step => db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,'planned',?,?)`).bind(`SF-${crypto.randomUUID()}`, opportunity.id, opportunity.customer_id,
      step.step, step.delayDays, step.body, time, time)),
  ]);
  return '';
}

async function templatesByDate(db) {
  return rows(db.prepare('SELECT id,name,followups FROM sales_outreach_templates ORDER BY updated_at DESC,id'));
}

async function setFollowupSwitch(env, payload) {
  const db = env.DB;
  const opportunity = await opportunityRow(db, payload.opportunityId);
  if (typeof payload.on !== 'boolean') bad('후속 메일 켜기·끄기를 확인해 주세요.');
  const before = (await followupPlans(db, [opportunity.id])).get(opportunity.id) || [];
  if (typeof payload.expectedVersion === 'string' && payload.expectedVersion !== followupVersion(before)) {
    bad('다른 화면에서 바뀐 후속 메일입니다. 새로 불러온 뒤 다시 바꿔 주세요.', 409, 'OUTREACH_FOLLOWUP_CHANGED');
  }
  const skipped = await switchFollowups(db, opportunity, payload.on, await templatesByDate(db));
  if (skipped) bad(`후속 메일을 ${payload.on ? '켜지' : '끄지'} 못했습니다: ${skipped}`, 409, 'OUTREACH_FOLLOWUP_SWITCH');
  await log(env, payload.on ? 'outreach.followups.on' : 'outreach.followups.off', opportunity.id, 'admin');
  const plan = (await followupPlans(db, [opportunity.id])).get(opportunity.id) || [];
  return json({ ok: true, followups: plan.map(followupView), followupVersion: followupVersion(plan), followupSwitch: followupSwitch(plan) });
}

// Splits rows so that each piece, as JSON, stays under `limit` bytes.
function byteChunks(items, limit) {
  const chunks = [];
  let chunk = [], size = 2;
  for (const item of items) {
    const length = new TextEncoder().encode(JSON.stringify(item)).length + 1;
    if (chunk.length && size + length > limit) { chunks.push(chunk); chunk = []; size = 2; }
    chunk.push(item);
    size += length;
  }
  if (chunk.length) chunks.push(chunk);
  return chunks;
}

// One setting (proposal link, or follow-ups on/off) for chosen drafts, or for every draft the filters
// find. Drafts whose first mail is already scheduled or sent are skipped; the result counts both.
async function draftSettings(env, payload) {
  const db = env.DB;
  const attach = typeof payload.attach === 'boolean' ? payload.attach : null;
  const followups = typeof payload.followups === 'boolean' ? payload.followups : null;
  if ((attach === null) === (followups === null)) bad('바꿀 설정을 하나 골라 주세요.');
  let ids;
  if (payload.all === true) {
    const filters = draftFilters(payload.filters && typeof payload.filters === 'object' ? payload.filters : {});
    const where = draftWhere(filters);
    ids = (await rows(db.prepare(`SELECT o.id ${DRAFT_FROM}${where.sql} AND ${DRAFT_GROUP_SQL}=? LIMIT ?`)
      .bind(...where.bindings, filters.group, MAX_SETTINGS + 1))).map(row => row.id);
    if (ids.length > MAX_SETTINGS) bad(`한 번에 ${MAX_SETTINGS}건까지 바꿀 수 있습니다. 필터를 좁혀 주세요.`);
  } else {
    ids = Array.isArray(payload.opportunityIds) ? [...new Set(payload.opportunityIds.map(id))] : [];
    if (!ids.length || ids.length > MAX_SETTINGS || ids.includes('')) bad(`초안을 1~${MAX_SETTINGS}건 골라 주세요.`);
  }
  // Everything is read in a few set queries and written in one batch (a single transaction), so a large
  // filter (up to MAX_SETTINGS drafts) neither runs out of D1 calls nor stops half-way.
  const list = JSON.stringify(ids);
  const [startedRows, opportunityRows, plans, answeredRows] = await Promise.all([
    rows(db.prepare(`SELECT DISTINCT opportunity_id AS id FROM sales_outreach_jobs WHERE mode='campaign'
      AND status IN ('scheduled','sending','uncertain','sent') AND opportunity_id IN (SELECT value FROM json_each(?))`).bind(list)),
    rows(db.prepare(`SELECT o.*, c.type AS customer_type, c.name AS customer_name, c.parent_organization, c.organization_unit, c.contact_name
      FROM sales_opportunities o JOIN sales_customers c ON c.id=o.customer_id WHERE o.id IN (SELECT value FROM json_each(?))`).bind(list)),
    followups === null ? new Map() : followupPlans(db, ids),
    followups !== true ? [] : rows(db.prepare(`SELECT DISTINCT j.opportunity_id AS id FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
      WHERE j.mode='campaign' AND j.opportunity_id IN (SELECT value FROM json_each(?))`).bind(list)),
  ]);
  const started = new Set(startedRows.map(row => row.id));
  const answered = new Set(answeredRows.map(row => row.id));
  const opportunities = new Map(opportunityRows.map(row => [row.id, row]));
  const templates = followups === true ? await templatesByDate(db) : [];
  const reasons = {};
  const skip = (reason) => { reasons[reason] = (reasons[reason] || 0) + 1; };
  const time = iso();
  const targets = [], restore = [], built = [];
  for (const opportunityId of ids) {
    const opportunity = opportunities.get(opportunityId);
    if (!opportunity) { skip('초안 없음'); continue; }
    if (started.has(opportunityId)) { skip('예약·발송됨'); continue; }
    if (attach !== null) {
      if (opportunity.attach_proposal === (attach ? 1 : 0)) skip('이미 같은 설정');
      else targets.push(opportunityId);
      continue;
    }
    const plan = plans.get(opportunityId) || [];
    const state = followupSwitch(plan);
    if (!followups) {
      if (state !== 'on') skip(state === 'off' ? '이미 꺼져 있음' : '후속 메일 없음');
      else targets.push(opportunityId);
      continue;
    }
    if (state === 'on') { skip('이미 켜져 있음'); continue; }
    if (answered.has(opportunityId) || !['미접촉', '연락 완료'].includes(opportunity.status)) { skip('회신이 왔거나 진행 중인 고객'); continue; }
    if (state === 'off') { restore.push(opportunityId); continue; }
    // No plan, or one stopped for another reason: a new plan from the customer type's template, as switchFollowups does.
    const template = templateFor(templates, opportunity.customer_type);
    const sentStep = Math.max(1, ...plan.filter(row => row.status === 'sent').map(row => row.step));
    const source = template ? templateSteps(template.followups)
      : plan.filter(row => row.status === 'canceled').map(row => ({ step: row.step, delayDays: row.delay_days, body: row.body }));
    if (!source.length) { skip('후속 문안이 있는 템플릿 없음'); continue; }
    const steps = source.filter(step => step.step > sentStep);
    if (!steps.length) { skip('남은 후속 단계 없음'); continue; }
    const problems = new Set();
    const filled = steps.map(step => ({ ...step, body: fillTemplate(step.body, opportunity, problems) }));
    if (problems.size) { skip(`변수 확인 필요: ${[...problems].join(', ')}`); continue; }
    for (const step of filled) built.push({ id: `SF-${crypto.randomUUID()}`, o: opportunityId, c: opportunity.customer_id, s: step.step, d: step.delayDays, b: step.body });
  }

  const statements = [];
  const each = 'SELECT value FROM json_each(?)';
  let changed = 0;
  if (attach !== null && targets.length) {
    // The draft's version moves on by at least a millisecond, so an open editor notices the change.
    statements.push(db.prepare(`UPDATE sales_opportunities AS o SET attach_proposal=?,
      updated_at=CASE WHEN o.updated_at<? THEN ? ELSE strftime('%Y-%m-%dT%H:%M:%fZ', o.updated_at, '+0.001 seconds') END
      WHERE o.id IN (${each}) AND o.attach_proposal<>? AND ${FRESH_OPPORTUNITY_SQL}
      AND NOT EXISTS(SELECT 1 FROM sales_outreach_jobs j WHERE j.opportunity_id=o.id AND j.mode='campaign'
        AND j.status IN ('scheduled','sending','uncertain','sent'))`).bind(attach ? 1 : 0, time, time, JSON.stringify(targets), attach ? 1 : 0));
  } else if (followups === false && targets.length) {
    const set = JSON.stringify(targets);
    statements.push(
      db.prepare(`UPDATE sales_outreach_jobs SET status='canceled',error_code='FOLLOWUP_OFF',updated_at=?
        WHERE mode='campaign' AND step>1 AND status='scheduled' AND opportunity_id IN (${each})`).bind(time, set),
      db.prepare(`UPDATE sales_outreach_followups SET status='canceled',
        cancel_reason=CASE WHEN status='planned' THEN 'FOLLOWUP_OFF' ELSE 'FOLLOWUP_OFF_APPROVED' END,job_id='',updated_at=?
        WHERE opportunity_id IN (${each}) AND status IN ('planned','approved','queued')`).bind(time, set),
      db.prepare(`UPDATE sales_opportunities SET next_contact_date='',next_action='',updated_at=?
        WHERE id IN (${each}) AND next_action LIKE ?`).bind(time, set, `%${FOLLOWUP_MARK}`));
  } else if (followups === true) {
    if (restore.length) {
      statements.push(db.prepare(`UPDATE sales_outreach_followups SET status=CASE WHEN cancel_reason='FOLLOWUP_OFF_APPROVED' THEN 'approved' ELSE 'planned' END,
        cancel_reason='',job_id='',updated_at=? WHERE opportunity_id IN (${each}) AND status='canceled'
        AND cancel_reason IN ('FOLLOWUP_OFF','FOLLOWUP_OFF_APPROVED')`).bind(time, JSON.stringify(restore)));
    }
    // New steps go in as JSON rows, in pieces that keep each bound value well under D1's size limit.
    for (const chunk of byteChunks(built, 400_000)) {
      const value = JSON.stringify(chunk);
      statements.push(
        db.prepare(`DELETE FROM sales_outreach_followups WHERE status='canceled' AND opportunity_id||':'||step IN
          (SELECT json_extract(value,'$.o')||':'||json_extract(value,'$.s') FROM json_each(?))`).bind(value),
        db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,created_at,updated_at)
          SELECT json_extract(value,'$.id'),json_extract(value,'$.o'),json_extract(value,'$.c'),json_extract(value,'$.s'),
            json_extract(value,'$.d'),json_extract(value,'$.b'),'planned',?,? FROM json_each(?)`).bind(time, time, value));
    }
    changed = restore.length + new Set(built.map(row => row.o)).size;
  }
  if (statements.length) {
    const results = await db.batch(statements);
    if (attach !== null) {
      changed = Number(results[0]?.meta?.changes ?? results[0]?.changes ?? 0);
      if (changed < targets.length) skip('예약·발송됨');
    } else if (followups === false) changed = targets.length;
  }
  await log(env, 'outreach.drafts.settings', '', 'admin', { attach, followups, changed, skipped: ids.length - changed });
  // The drafts the screen has chosen for review come back fresh, so the review sends their new versions.
  const refresh = Array.isArray(payload.refreshIds) ? [...new Set(payload.refreshIds.map(id))].filter(Boolean).slice(0, MAX_APPROVAL) : [];
  const drafts = refresh.length ? await draftRows(db, ' AND o.id IN (SELECT value FROM json_each(?))', [JSON.stringify(refresh)], MAX_APPROVAL, 0) : [];
  return json({ ok: true, total: ids.length, changed, skipped: ids.length - changed, reasons, drafts });
}

async function cancelFollowups(env, payload) {
  const db = env.DB;
  const opportunity = await opportunityRow(db, payload.opportunityId);
  await db.batch(cancelFollowupStatements(db, { opportunityId: opportunity.id, reason: 'ADMIN_CANCELED', time: iso() }));
  await log(env, 'outreach.followups.canceled', opportunity.id, 'admin');
  return json({ ok: true });
}

// Turns the proposal (summary attached, detailed version linked) on or off for one first-touch draft.
async function setAttachment(env, payload) {
  const db = env.DB;
  const opportunity = await opportunityRow(db, payload.opportunityId);
  if (typeof payload.attach !== 'boolean') bad('제안서 첨부 여부를 확인해 주세요.');
  const stamp = new Date(Math.max(Date.now(), Date.parse(opportunity.updated_at) + 1)).toISOString();
  const updated = await db.prepare(`UPDATE sales_opportunities AS o SET attach_proposal=?,updated_at=?
    WHERE o.id=? AND o.updated_at=? AND ${FRESH_OPPORTUNITY_SQL} AND NOT EXISTS(SELECT 1 FROM sales_outreach_jobs j
      WHERE j.opportunity_id=o.id AND j.mode='campaign' AND j.status IN ('scheduled','sending','uncertain','sent'))
    RETURNING updated_at`).bind(payload.attach ? 1 : 0, stamp, opportunity.id, String(payload.expectedUpdatedAt || '')).first();
  if (!updated) bad('예약·발송됐거나 다른 화면에서 바뀐 초안입니다. 새로 불러온 뒤 다시 바꿔 주세요.', 409, 'OUTREACH_DRAFT_CHANGED');
  return json({ ok: true, attachProposal: payload.attach, updatedAt: updated.updated_at });
}

// A template's 2nd/3rd steps as stored. Anything unreadable counts as "no follow-ups".
function templateSteps(value) {
  try {
    const steps = JSON.parse(value || '[]');
    return Array.isArray(steps) ? steps.filter(item => [2, 3].includes(item?.step) && typeof item.body === 'string')
      .map(({ step, delayDays, body }) => ({ step, delayDays, body })) : [];
  } catch {
    return [];
  }
}

function followupStepsInput(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 2) bad('후속 메일은 2차와 3차까지 저장할 수 있습니다.');
  const steps = value.map(item => ({ step: item?.step, delayDays: item?.delayDays, body: field(item?.body, 20000) }));
  for (const item of steps) {
    if (![2, 3].includes(item.step) || !Number.isInteger(item.delayDays) || item.delayDays < 1 || item.delayDays > 30 || !item.body) {
      bad('후속 메일의 단계, 앞 메일 뒤 일수(1~30일)와 본문을 확인해 주세요.');
    }
  }
  const numbers = steps.map(item => item.step);
  if (new Set(numbers).size !== numbers.length || (numbers.includes(3) && !numbers.includes(2))) {
    bad('3차 후속 메일은 2차 후속 메일이 있어야 저장할 수 있습니다.');
  }
  return steps.sort((a, b) => a.step - b.step);
}

async function saveTemplate(env, payload) {
  const db = env.DB;
  const name = field(payload.name, 100);
  const subject = field(payload.subject, 300);
  const body = field(payload.body, 20000);
  if (!name || !subject || !body || /[\r\n]/.test(subject)) bad('템플릿 이름, 한 줄 제목과 본문을 입력해 주세요.');
  const attach = payload.attachProposal === false ? 0 : 1;
  const followups = JSON.stringify(followupStepsInput(payload.followups));
  const time = iso();
  if (payload.id) {
    const updated = await db.prepare(`UPDATE sales_outreach_templates SET name=?,subject=?,body=?,attach_proposal=?,followups=?,updated_at=?
      WHERE id=? AND updated_at=? RETURNING id`).bind(name, subject, body, attach, followups, time, id(payload.id), String(payload.expectedUpdatedAt || '')).first();
    if (!updated) bad('다른 화면에서 바뀐 템플릿입니다. 새로 불러온 뒤 다시 저장해 주세요.', 409, 'OUTREACH_TEMPLATE_CHANGED');
    return json({ ok: true, id: updated.id });
  }
  const templateId = `ST-${crypto.randomUUID()}`;
  await db.prepare(`INSERT INTO sales_outreach_templates(id,name,subject,body,attach_proposal,followups,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)`)
    .bind(templateId, name, subject, body, attach, followups, time, time).run();
  return json({ ok: true, id: templateId }, 201);
}

async function deleteTemplate(env, payload) {
  const removed = await env.DB.prepare('DELETE FROM sales_outreach_templates WHERE id=? RETURNING id').bind(id(payload.id)).first();
  if (!removed) bad('템플릿을 찾을 수 없습니다.', 404, 'OUTREACH_TEMPLATE');
  return json({ ok: true });
}

// {업체명}, {담당부서|담당자님}: a value from the CRM, or the text after | when the CRM field is empty.
function fillTemplate(text, values, problems) {
  return text.replace(/\{([^{}|\n]{1,20})(?:\|([^{}\n]{0,80}))?\}/g, (whole, name, fallback) => {
    const key = name.trim();
    if (!Object.hasOwn(TEMPLATE_FIELDS, key)) {
      problems.add(`알 수 없는 변수 {${key}}`);
      return whole;
    }
    const value = String(values[TEMPLATE_FIELDS[key]] || '').trim();
    if (value) return value;
    if (fallback !== undefined) return fallback;
    problems.add(`{${key}} 값이 비어 있음`);
    return whole;
  });
}

function countOf(text, find) {
  return find ? text.split(find).length - 1 : 0;
}

async function draftChangeRequest(db, payload) {
  const ids = Array.isArray(payload.opportunityIds) ? [...new Set(payload.opportunityIds.map(id))] : [];
  if (!ids.length || ids.length > MAX_BULK || ids.includes('')) bad(`고객을 1~${MAX_BULK}곳 선택해 주세요.`);
  if (payload.mode === 'template') {
    const template = await db.prepare('SELECT * FROM sales_outreach_templates WHERE id=?').bind(id(payload.templateId)).first();
    if (!template) bad('템플릿을 찾을 수 없습니다.', 404, 'OUTREACH_TEMPLATE');
    return { mode: 'template', ids, template, steps: templateSteps(template.followups) };
  }
  if (payload.mode === 'replace') {
    const find = raw(payload.find, 2000);
    const replacement = raw(payload.replace, 2000);
    const fields = Array.isArray(payload.fields) ? payload.fields : ['subject', 'body'];
    if (!find || replacement === null || !fields.length || fields.some(item => !['subject', 'body'].includes(item))) {
      bad('찾을 문구와 바꿀 문구, 적용할 위치를 확인해 주세요.');
    }
    return { mode: 'replace', ids, find, replacement, fields, followups: payload.includeFollowups === true && fields.includes('body') };
  }
  bad('템플릿 적용 또는 찾아 바꾸기를 선택해 주세요.');
}

// Draft changes touch only first-touch drafts that have no approved job, and follow-up text that is
// still a plan. Approved jobs keep the content that was reviewed.
async function draftChanges(db, request) {
  const targets = await rows(db.prepare(`SELECT o.id,o.customer_id,o.title,o.event_type,o.subject,o.body,o.attach_proposal,o.updated_at,
      c.name AS customer_name,c.parent_organization,c.organization_unit,c.contact_name,(${FRESH_OPPORTUNITY_SQL}) AS is_fresh,
      EXISTS(SELECT 1 FROM sales_outreach_jobs j WHERE j.opportunity_id=o.id AND j.mode='campaign'
        AND j.status IN ('scheduled','sending','uncertain','sent')) AS has_job
    FROM sales_opportunities o JOIN sales_customers c ON c.id=o.customer_id
    WHERE o.id IN (SELECT value FROM json_each(?)) ORDER BY c.name, o.id`).bind(JSON.stringify(request.ids)));
  const plans = await followupPlans(db, targets.map(row => row.id));
  return Promise.all(targets.map(async row => {
    const problems = new Set();
    const plan = plans.get(row.id) || [];
    const planned = plan.filter(item => item.status === 'planned');
    // Each company gets the first mail only: a new plan stays switched off unless the follow-ups were already on.
    const followupsOn = followupSwitch(plan) === 'on';
    let subject = row.subject, body = row.body, attach = row.attach_proposal, matches = 0;
    const followups = [];
    let replacePlan = null;
    if (request.mode === 'template') {
      subject = fillTemplate(request.template.subject, row, problems);
      body = fillTemplate(request.template.body, row, problems);
      attach = request.template.attach_proposal;
      // A sequence template replaces the whole follow-up plan; a template without follow-ups leaves it as it is.
      if (request.steps.length) {
        if (plan.some(item => ['approved', 'queued', 'sent'].includes(item.status))) problems.add('승인된 후속 메일이 있습니다');
        replacePlan = request.steps.map(step => ({ step: step.step, delayDays: step.delayDays, body: fillTemplate(step.body, row, problems) }));
        const current = followupsOn ? planned : plan.filter(item => item.status === 'canceled' && OFF_REASONS.includes(item.cancel_reason));
        const before = new Map(current.map(item => [item.step, item]));
        const same = replacePlan.length === current.length && replacePlan.every(step =>
          before.get(step.step)?.body === step.body && before.get(step.step)?.delay_days === step.delayDays);
        if (!same) {
          for (const step of replacePlan) {
            const old = before.get(step.step);
            followups.push({ step: step.step, delayDays: step.delayDays, before: old?.body || '', beforeDelayDays: old?.delay_days || 0, after: step.body });
          }
          for (const old of current) {
            if (!replacePlan.some(step => step.step === old.step)) followups.push({ step: old.step, delayDays: 0, before: old.body, beforeDelayDays: old.delay_days, after: '' });
          }
        }
      }
    } else {
      if (request.fields.includes('subject')) {
        matches += countOf(subject, request.find);
        subject = subject.split(request.find).join(request.replacement);
        if (/[\r\n]/.test(subject)) problems.add('제목에 줄바꿈이 들어갑니다');
      }
      if (request.fields.includes('body')) {
        matches += countOf(body, request.find);
        body = body.split(request.find).join(request.replacement);
      }
      for (const item of planned) {
        const count = countOf(item.body, request.find);
        if (!count) continue;
        matches += count;
        followups.push({ id: item.id, step: item.step, before: item.body, after: item.body.split(request.find).join(request.replacement) });
      }
    }
    if (subject.length > 400 || body.length > 20000 || followups.some(item => item.after.length > 20000)) problems.add('문안이 너무 깁니다');
    if (!subject.trim() || !body.trim()) problems.add('제목 또는 본문이 비게 됩니다');
    const locked = !row.is_fresh || !!row.has_job;
    const changed = subject !== row.subject || body !== row.body || attach !== row.attach_proposal || followups.length > 0;
    const hash = (await sha256(JSON.stringify([row.updated_at, row.subject, row.body, row.attach_proposal,
      plan.map(item => [item.id, item.updated_at, item.status, item.body])]))).slice(0, 32);
    return {
      opportunityId: row.id, customerName: row.customer_name, title: row.title, locked, problems: [...problems], changed, matches,
      before: { subject: row.subject, body: row.body, attachProposal: row.attach_proposal === 1 },
      after: { subject, body, attachProposal: attach === 1 }, followups, replacePlan, followupsOn, hash, updatedAt: row.updated_at,
      customerId: row.customer_id,
    };
  }));
}

// Proposal drafts for customers picked in the list. Each customer gets its open, never-sent sales record
// (or a new "제안서 발송" record) filled from the template, with the template's 2nd/3rd mail as a plan.
// Customers that cannot get a new first mail are skipped with the reason, and nothing is written for them.
const COMPOSE_TITLE = '제안서 발송';

async function composeDrafts(env, payload) {
  const db = env.DB;
  const customerIds = Array.isArray(payload.customerIds) ? [...new Set(payload.customerIds.map(id))] : [];
  if (!customerIds.length || customerIds.length > MAX_BULK || customerIds.includes('')) bad(`고객을 1~${MAX_BULK}곳 선택해 주세요.`);
  const template = await db.prepare('SELECT * FROM sales_outreach_templates WHERE id=?').bind(id(payload.templateId)).first();
  if (!template) bad('템플릿을 찾을 수 없습니다.', 404, 'OUTREACH_TEMPLATE');
  const steps = templateSteps(template.followups);
  const list = JSON.stringify(customerIds);
  const [customers, records, addresses] = await Promise.all([
    rows(db.prepare(`SELECT id,name,parent_organization,organization_unit,contact_name FROM sales_customers
      WHERE id IN (SELECT value FROM json_each(?))`).bind(list)),
    // The newest record of each customer that has never sent mail and is still open.
    rows(db.prepare(`SELECT o.id,o.customer_id,o.title,o.event_type,o.subject,o.body,o.updated_at,
        EXISTS(SELECT 1 FROM sales_outreach_followups f WHERE f.opportunity_id=o.id AND f.status IN ('approved','queued','sent')) AS locked_plan
      FROM sales_opportunities o WHERE o.customer_id IN (SELECT value FROM json_each(?)) AND ${FRESH_OPPORTUNITY_SQL}
        AND NOT EXISTS(SELECT 1 FROM sales_outreach_jobs j WHERE j.opportunity_id=o.id AND j.mode='campaign'
          AND j.status IN ('scheduled','sending','uncertain','sent'))
      ORDER BY o.updated_at DESC, o.id`).bind(list)),
    rows(db.prepare(`SELECT c.id AS customer_id, LOWER(TRIM(c.email)) AS address FROM sales_customers c
        WHERE c.id IN (SELECT value FROM json_each(?1)) AND TRIM(c.email)<>''
      UNION SELECT ch.customer_id, LOWER(ch.normalized_value) FROM sales_contact_channels ch
        WHERE ch.customer_id IN (SELECT value FROM json_each(?1)) AND ch.channel='email'`).bind(list))
  ]);
  const blockedRows = addresses.length ? await rows(db.prepare(`SELECT email FROM sales_outreach_permissions
    WHERE status='blocked' AND email IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(addresses.map(row => row.address)))) : [];
  const blocked = new Set(blockedRows.map(row => row.email));
  const sent = new Set((await rows(db.prepare(`SELECT DISTINCT customer_id FROM sales_outreach_jobs WHERE mode='campaign'
    AND status IN ('scheduled','sending','uncertain','sent') AND customer_id IN (SELECT value FROM json_each(?))`).bind(list))).map(row => row.customer_id));
  const recordOf = new Map();
  for (const record of records) if (!recordOf.has(record.customer_id)) recordOf.set(record.customer_id, record);
  const reachable = new Map();
  for (const row of addresses) {
    if (!blocked.has(row.address)) reachable.set(row.customer_id, true);
    else if (!reachable.has(row.customer_id)) reachable.set(row.customer_id, false);
  }

  const time = new Date().toISOString();
  const statements = [];
  const skipped = [];
  let created = 0;
  let filled = 0;
  const byId = new Map(customers.map(row => [row.id, row]));
  for (const customerId of customerIds) {
    const customer = byId.get(customerId);
    if (!customer) { skipped.push({ customerId, name: '', reason: '고객을 찾을 수 없음' }); continue; }
    const skip = (reason) => skipped.push({ customerId, name: customer.name, reason });
    if (!reachable.has(customerId)) { skip('이메일 없음'); continue; }
    if (!reachable.get(customerId)) { skip('수신거부·발송 차단'); continue; }
    const record = recordOf.get(customerId);
    if (!record && sent.has(customerId)) { skip('이미 제안서를 보냄'); continue; }
    if (record && (record.subject.trim() || record.body.trim())) { skip('이미 메일 초안이 있음'); continue; }
    if (record?.locked_plan) { skip('승인된 후속 메일이 있음'); continue; }
    const values = { ...customer, customer_name: customer.name, title: record?.title || COMPOSE_TITLE, event_type: record?.event_type || '' };
    const problems = new Set();
    const subject = fillTemplate(template.subject, values, problems);
    const body = fillTemplate(template.body, values, problems);
    // Each company gets the first mail only, so a new draft's follow-ups are kept switched off
    // (canceled with FOLLOWUP_OFF): '후속 메일 켜기' brings them back.
    const plan = steps.map(step => ({ ...step, body: fillTemplate(step.body, values, problems) }));
    if (problems.size) { skip([...problems].join(', ')); continue; }
    const recordId = record?.id || `SO-${crypto.randomUUID()}`;
    if (record) {
      const stamp = new Date(Math.max(Date.now(), Date.parse(record.updated_at) + 1)).toISOString();
      statements.push(db.prepare(`UPDATE sales_opportunities SET subject=?,body=?,attach_proposal=?,updated_at=?
        WHERE id=? AND updated_at=? AND TRIM(subject)='' AND TRIM(body)=''`).bind(subject, body, template.attach_proposal, stamp, record.id, record.updated_at));
      if (plan.length) {
        const applied = 'EXISTS(SELECT 1 FROM sales_opportunities WHERE id=? AND updated_at=?)';
        statements.push(db.prepare(`DELETE FROM sales_outreach_followups WHERE opportunity_id=? AND status IN ('planned','canceled') AND ${applied}`)
          .bind(record.id, record.id, stamp));
        for (const step of plan) {
          statements.push(db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,cancel_reason,created_at,updated_at)
            SELECT ?,?,?,?,?,?,'canceled','FOLLOWUP_OFF',?,? WHERE ${applied}`).bind(`SF-${crypto.randomUUID()}`, record.id, customerId,
            step.step, step.delayDays, step.body, stamp, stamp, record.id, stamp));
        }
      }
      filled++;
    } else {
      statements.push(db.prepare(`INSERT INTO sales_opportunities(id,customer_id,title,subject,body,attach_proposal,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?)`).bind(recordId, customerId, COMPOSE_TITLE, subject, body, template.attach_proposal, time, time));
      for (const step of plan) {
        statements.push(db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,cancel_reason,created_at,updated_at)
          VALUES(?,?,?,?,?,?,'canceled','FOLLOWUP_OFF',?,?)`).bind(`SF-${crypto.randomUUID()}`, recordId, customerId, step.step, step.delayDays, step.body, time, time));
      }
      created++;
    }
  }
  if (statements.length) await db.batch(statements);
  await log(env, 'outreach.drafts.compose', template.id, 'admin', { created, filled, skipped: skipped.length });
  return json({ ok: true, created, filled, skipped });
}

async function previewDrafts(env, payload) {
  const items = await draftChanges(env.DB, await draftChangeRequest(env.DB, payload));
  return json({ ok: true, items });
}

async function applyDrafts(env, payload) {
  const db = env.DB;
  const request = await draftChangeRequest(db, payload);
  const confirmed = Array.isArray(payload.items) ? payload.items : [];
  const hashes = new Map(confirmed.map(item => [id(item?.opportunityId), String(item?.hash || '')]));
  if (!hashes.size || hashes.has('') || hashes.size !== confirmed.length) bad('미리보기에서 확인한 고객을 선택해 주세요.');
  const items = (await draftChanges(db, request)).filter(item => hashes.has(item.opportunityId));
  if (items.length !== hashes.size || items.some(item => item.hash !== hashes.get(item.opportunityId))) {
    bad('미리보기 뒤에 바뀐 초안이 있습니다. 미리보기를 다시 열어 주세요.', 409, 'OUTREACH_DRAFT_CHANGED');
  }
  if (items.some(item => item.locked || item.problems.length || !item.changed)) {
    bad('예약·발송된 기회나 확인이 필요한 초안은 바꿀 수 없습니다. 미리보기를 다시 확인해 주세요.', 409, 'OUTREACH_DRAFT_LOCKED');
  }
  const now = Date.now();
  const statements = [];
  for (const item of items) {
    const stamp = new Date(Math.max(now, Date.parse(item.updatedAt) + 1)).toISOString();
    statements.push(db.prepare(`UPDATE sales_opportunities AS o SET subject=?,body=?,attach_proposal=?,updated_at=?
      WHERE o.id=? AND o.updated_at=? AND ${FRESH_OPPORTUNITY_SQL} AND NOT EXISTS(SELECT 1 FROM sales_outreach_jobs j
        WHERE j.opportunity_id=o.id AND j.mode='campaign' AND j.status IN ('scheduled','sending','uncertain','sent'))`).bind(
      item.after.subject, item.after.body, item.after.attachProposal ? 1 : 0, stamp, item.opportunityId, item.updatedAt));
    if (item.replacePlan && item.followups.length) {
      // Only when the draft update above went through (its row now carries this stamp).
      const applied = 'EXISTS(SELECT 1 FROM sales_opportunities WHERE id=? AND updated_at=?)';
      statements.push(db.prepare(`DELETE FROM sales_outreach_followups WHERE opportunity_id=? AND status IN ('planned','canceled') AND ${applied}`)
        .bind(item.opportunityId, item.opportunityId, stamp));
      for (const step of item.replacePlan) {
        // Follow-ups that were on stay on; any other plan is kept switched off ('후속 메일 켜기' brings it back).
        statements.push(db.prepare(`INSERT INTO sales_outreach_followups(id,opportunity_id,customer_id,step,delay_days,body,status,cancel_reason,created_at,updated_at)
          SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${applied}`).bind(`SF-${crypto.randomUUID()}`, item.opportunityId, item.customerId,
          step.step, step.delayDays, step.body, item.followupsOn ? 'planned' : 'canceled', item.followupsOn ? '' : 'FOLLOWUP_OFF',
          stamp, stamp, item.opportunityId, stamp));
      }
    } else {
      for (const followup of item.followups) {
        statements.push(db.prepare(`UPDATE sales_outreach_followups SET body=?,updated_at=? WHERE id=? AND status='planned'`)
          .bind(followup.after, stamp, followup.id));
      }
    }
  }
  await db.batch(statements);
  await log(env, 'outreach.drafts.bulk', request.mode, 'admin', { count: items.length });
  return json({ ok: true, updated: items.length });
}

// Fills the "public business address" basis for many addresses at once. The proof is the page where each
// address was published. Blocked addresses (opt-outs, sites that refuse collection) are never changed.


// ---------- 운영자 일일 요약 메일 · 저장 답장 문안 · 성과 ----------
// Settings live in the key-value `settings` table, so none of this needs a new table.
const SUMMARY_KEY = 'sales_outreach_daily_summary';
const SNIPPETS_KEY = 'sales_outreach_reply_snippets';
const SUMMARY_MINUTE = 9 * 60;
const MAX_SNIPPETS = 20;
const ADVANCED = ['답사 협의', '답사 완료', '견적 발송', '예약 확정', '행사 완료', '재문의'];

async function summarySettings(db) {
  const value = await settingValue(db, SUMMARY_KEY);
  return { enabled: value.enabled === true, lastSentOn: typeof value.lastSentOn === 'string' ? value.lastSentOn : '' };
}

// One mail to the sending account's own address on weekday mornings from 09:00 KST, when switched on.
// It is not a job: it does not count toward the daily limit and is never sent to a customer. The day is
// claimed in the settings row before sending, so two runs cannot both send it.
export async function sendDailySummary(env, { force = false } = {}) {
  const db = env.DB;
  const raw = await db.prepare('SELECT value FROM settings WHERE key=?').bind(SUMMARY_KEY).first();
  const current = await summarySettings(db);
  if (!current.enabled && !force) return 'off';
  const now = outreachClock.now();
  const { weekday, minutes, date } = kstClock(now);
  if (!force) {
    if (weekday === 0 || weekday === 6 || holidayList(env).includes(date) || minutes < SUMMARY_MINUTE) return 'later';
    if (current.lastSentOn === date) return 'done';
  }
  const sender = (await rows(db.prepare(`SELECT * FROM sales_outreach_accounts WHERE status='connected' ORDER BY updated_at DESC`)))
    .find(item => can(item, SEND_SCOPE) && email(item.email));
  if (!sender) return 'no-account';
  if (!force) {
    const claimed = await db.prepare('UPDATE settings SET value=?,updated_at=? WHERE key=? AND value=?')
      .bind(JSON.stringify({ ...current, lastSentOn: date }), iso(), SUMMARY_KEY, raw?.value ?? '').run();
    if (!Number(claimed.meta?.changes ?? claimed.changes)) return 'done';
  }
  const dayStart = Date.parse(`${date}T00:00:00+09:00`);
  const [today, yesterday] = await Promise.all([
    outreachToday(env),
    db.prepare(`SELECT COUNT(*) AS n FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
      WHERE j.mode='campaign' AND r.kind='reply' AND r.received_at>=? AND r.received_at<?`)
      .bind(new Date(dayStart - DAY_MS).toISOString(), new Date(dayStart).toISOString()).first(),
  ]);
  const origin = outreachPublicIdentity(env)?.origin || 'https://megaspot.kr';
  const lines = [
    `메가스팟 영업 메일 요약 (${date})`, '',
    `· 어제 받은 회신: ${yesterday?.n || 0}건`,
    `· 처리하지 않은 회신: ${today.openReplies || 0}건`,
    `· 오늘 발송 예정: ${today.scheduledToday || 0}통 (하루 한도 ${today.dailyLimit}통)`,
    `· 메일 확인 필요: ${today.attention || 0}건`,
    `· 바로 보낼 수 있는 초안: ${today.readyToSend || 0}건`,
  ];
  if (today.alerts?.length) lines.push('', '경고', ...today.alerts.map(item => `· ${item.text}`));
  lines.push('', `관리자 화면: ${origin}/admin/#sales-crm`, '', '이 메일은 관리자 고객·영업 화면의 ‘일일 요약 메일’ 설정으로 발신 계정 본인에게만 보냅니다.');
  try {
    await sendGmail(env, sender, {
      recipient: email(sender.email), subject: `[메가스팟] 영업 메일 요약 ${date} · 미처리 회신 ${today.openReplies || 0}건`,
      body: lines.join('\n'), rfcMessageId: `<summary-${crypto.randomUUID()}@${MESSAGE_ID_DOMAIN}>`,
    });
  } catch (error) {
    // Certainly not sent (token or rate trouble): give the day back so a later run tries again.
    if (!force && error?.retry) await saveSetting(db, SUMMARY_KEY, { ...current, lastSentOn: current.lastSentOn }).run();
    throw error;
  }
  return 'sent';
}

async function saveSummarySettings(env, payload) {
  if (typeof payload.enabled !== 'boolean') bad('일일 요약 메일 설정을 확인해 주세요.');
  const current = await summarySettings(env.DB);
  await saveSetting(env.DB, SUMMARY_KEY, { ...current, enabled: payload.enabled }).run();
  return json({ ok: true, summary: { ...current, enabled: payload.enabled } });
}

async function snippetList(db) {
  const value = await settingValue(db, SNIPPETS_KEY);
  return Array.isArray(value.items) ? value.items : [];
}

// Reply snippets are only copied from the admin screen; nothing here sends them.
async function saveSnippets(env, payload) {
  if (!Array.isArray(payload.items) || payload.items.length > MAX_SNIPPETS) bad(`답장 문안은 ${MAX_SNIPPETS}개까지 저장할 수 있습니다.`);
  const items = payload.items.map(item => {
    const title = field(item?.title, 60);
    const body = field(item?.body, 4000);
    if (!title || !body) bad('답장 문안의 이름과 내용을 모두 적어 주세요.');
    return { id: /^[A-Za-z0-9-]{1,64}$/.test(item.id || '') ? item.id : crypto.randomUUID(), title, body };
  });
  await saveSetting(env.DB, SNIPPETS_KEY, { items }).run();
  return json({ ok: true, items });
}

// A template subject such as "{행사유형|기업행사} 장소로 …" matches the subjects it produced.
function subjectPattern(subject) {
  const parts = String(subject || '').split(/\{[^{}]*\}/).map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return parts.join('') ? new RegExp(`^${parts.join('.+?')}$`) : null;
}

// Results of first mails sent in the last 7, 30 or 90 days, by template and by customer type.
async function outreachStats(env, url) {
  const db = env.DB;
  const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
  const since = iso(-days * DAY_MS);
  const [items, templates] = await Promise.all([
    rows(db.prepare(`SELECT o.id, c.type, o.status,
      (SELECT f.subject FROM sales_outreach_jobs f WHERE f.opportunity_id=o.id AND f.mode='campaign' AND f.step=1 AND f.status='sent' ORDER BY f.sent_at LIMIT 1) AS subject,
      SUM(j.step=1) AS s1, SUM(j.step=2) AS s2, SUM(j.step=3) AS s3,
      (SELECT MIN(rj.step) FROM sales_outreach_replies r JOIN sales_outreach_jobs rj ON rj.id=r.job_id WHERE rj.opportunity_id=o.id AND r.kind='reply') AS replyStep,
      (EXISTS(SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs rj ON rj.id=r.job_id WHERE rj.opportunity_id=o.id AND r.kind='unsubscribe')
        OR EXISTS(SELECT 1 FROM sales_outreach_permissions p WHERE p.status='blocked' AND p.reason LIKE '수신거부%'
          AND p.email IN (SELECT pj.recipient FROM sales_outreach_jobs pj WHERE pj.opportunity_id=o.id AND pj.mode='campaign'))) AS unsubscribed,
      (EXISTS(SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs rj ON rj.id=r.job_id WHERE rj.opportunity_id=o.id AND r.kind='bounce')
        OR EXISTS(SELECT 1 FROM sales_outreach_jobs fj WHERE fj.opportunity_id=o.id AND fj.mode='campaign' AND fj.status='failed' AND fj.error_code='GMAIL_REJECTED')) AS bounced
      FROM sales_outreach_jobs j JOIN sales_opportunities o ON o.id=j.opportunity_id JOIN sales_customers c ON c.id=o.customer_id
      WHERE j.mode='campaign' AND j.status='sent' AND o.id IN (SELECT s.opportunity_id FROM sales_outreach_jobs s
        WHERE s.mode='campaign' AND s.step=1 AND s.status='sent' AND s.sent_at>=?)
      GROUP BY o.id`).bind(since)),
    rows(db.prepare('SELECT id, name, subject FROM sales_outreach_templates ORDER BY updated_at DESC')),
  ]);
  const patterns = templates.map(item => ({ key: item.id, label: item.name, pattern: subjectPattern(item.subject) })).filter(item => item.pattern);
  const empty = (key, label) => ({ key, label, customers: 0, sent: { 1: 0, 2: 0, 3: 0 }, replied: 0, repliedBy: { 1: 0, 2: 0, 3: 0 }, unsubscribed: 0, bounced: 0, advanced: 0 });
  const byTemplate = new Map(), byType = new Map(), total = empty('all', '전체');
  const add = (group, item) => {
    group.customers++;
    for (const step of [1, 2, 3]) group.sent[step] += Number(item[`s${step}`]) || 0;
    if (item.replyStep) { group.replied++; group.repliedBy[item.replyStep] = (group.repliedBy[item.replyStep] || 0) + 1; }
    if (item.unsubscribed) group.unsubscribed++;
    if (item.bounced) group.bounced++;
    if (ADVANCED.includes(item.status)) group.advanced++;
  };
  for (const item of items) {
    const subject = String(item.subject || '').replace(/^\(광고\)\s*/, '');
    const template = patterns.find(entry => entry.pattern.test(subject)) || { key: 'other', label: '직접 작성·기타' };
    if (!byTemplate.has(template.key)) byTemplate.set(template.key, empty(template.key, template.label));
    const type = item.type === 'agency' ? ['agency', '대행사'] : ['direct', '직접 고객'];
    if (!byType.has(type[0])) byType.set(type[0], empty(...type));
    add(byTemplate.get(template.key), item);
    add(byType.get(type[0]), item);
    add(total, item);
  }
  const order = (list) => [...list.values()].sort((a, b) => b.customers - a.customers);
  return json({ ok: true, days, since, total, byTemplate: order(byTemplate), byType: order(byType) });
}

export async function salesOutreachAdmin({ env, request, url, path, method }) {
  try {
    if (method === 'GET') {
      if (path === ROOT) return await overview(env, url);
      if (path === `${ROOT}/alerts`) return json({ ok: true, alerts: await outreachAlerts(env) });
      if (path === `${ROOT}/stats`) return await outreachStats(env, url);
      if (path === `${ROOT}/assistant`) {
        return json({ ok: true, summary: await summarySettings(env.DB), snippets: await snippetList(env.DB) });
      }
      if (path === `${ROOT}/oauth/callback`) return await finishGmailOAuth({ env, url, request });
      const job = path.match(/^sales-crm\/outreach\/jobs\/([A-Za-z0-9_-]{1,72})$/);
      if (job) return await jobContent(env, job[1]);
      const reply = path.match(/^sales-crm\/outreach\/replies\/([A-Za-z0-9_-]{1,72})\/body$/);
      if (reply) return await replyBody(env, reply[1]);
    }
    if (method === 'POST') {
      const contentType = request.headers.get('content-type') || '';
      if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) bad('JSON 요청 형식을 확인해 주세요.', 415);
      let payload;
      try { payload = await readJson(request, 128 * 1024); }
      catch { bad('요청 형식 또는 크기를 확인해 주세요.'); }
      if (!payload || Array.isArray(payload) || typeof payload !== 'object') bad('요청 형식을 확인해 주세요.');
      if (path === `${ROOT}/alerts/bounce-ack`) {
        await saveSetting(env.DB, BOUNCE_ACK_KEY, { at: iso() }).run();
        return json({ ok: true, alerts: await outreachAlerts(env) });
      }

      switch (path) {
        case `${ROOT}/connect`: {
          const { mode, accountId } = payload;
          if (!['send', 'read'].includes(mode) || (mode === 'read' && !id(accountId))) bad('연결할 Gmail 권한을 확인해 주세요.');
          const { authorizeUrl, browserCookie } = await startGmailOAuth({ env, mode, accountId: id(accountId) });
          return json({ ok: true, authorizeUrl }, 200, { 'set-cookie': browserCookie });
        }
        case `${ROOT}/disconnect`: return await disconnect(env, payload);
        case `${ROOT}/permission`: return await savePermission(env, payload);
        case `${ROOT}/approve`: return await approve(env, payload);
        case `${ROOT}/test`: return await sendTest(env, payload);
        case `${ROOT}/cancel`: return await cancel(env, payload);
        case `${ROOT}/sync`: return json({ ok: true, ...await runSalesOutreach(env, { syncOnly: true }) });
        case `${ROOT}/replies/handled`: return await markHandled(env, payload);
        case `${ROOT}/followups/save`: return await saveFollowups(env, payload);
        case `${ROOT}/followups/approve`: return await approveFollowups(env, payload);
        case `${ROOT}/followups/cancel`: return await cancelFollowups(env, payload);
        case `${ROOT}/followups/switch`: return await setFollowupSwitch(env, payload);
        case `${ROOT}/drafts/settings`: return await draftSettings(env, payload);
        case `${ROOT}/attachment`: return await setAttachment(env, payload);
        case `${ROOT}/templates/save`: return await saveTemplate(env, payload);
        case `${ROOT}/templates/delete`: return await deleteTemplate(env, payload);
        case `${ROOT}/drafts/preview`: return await previewDrafts(env, payload);
        case `${ROOT}/drafts/apply`: return await applyDrafts(env, payload);
        case `${ROOT}/drafts/compose`: return await composeDrafts(env, payload);
        case `${ROOT}/summary`: return await saveSummarySettings(env, payload);
        case `${ROOT}/summary/test`: {
          const result = await sendDailySummary(env, { force: true });
          if (result === 'no-account') bad('발송 권한이 있는 본인 Gmail 계정을 연결해 주세요.', 409, 'OUTREACH_SEND_SCOPE');
          return json({ ok: true, result });
        }
        case `${ROOT}/snippets`: return await saveSnippets(env, payload);
      }
    }
    return err('영업 자동화 기능을 찾을 수 없습니다.', 404, 'OUTREACH_ROUTE');
  } catch (error) {
    if (error instanceof OutreachError || error instanceof GmailProviderError) return err(error.message, error.status, error.code);
    if (/no such (?:table|column)|has no column named/i.test(String(error?.message))) return err('영업 자동화 데이터베이스 설정이 필요합니다.', 503, 'OUTREACH_DATABASE');
    console.error('Sales outreach operation failed');
    return err('영업 자동화 작업을 완료하지 못했습니다.', 500, 'OUTREACH_ERROR');
  }
}
