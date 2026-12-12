import { err, isDate, json, kstToday, log, readJson, sha256 } from './_lib.js';
import { disconnectGmail, finishGmailOAuth, GmailProviderError, gmailConfiguration, readGmailThread, sendGmail, startGmailOAuth } from './_sales_outreach_gmail.js';
import { campaignGmailContent, outreachPublicIdentity } from './_sales_outreach_unsubscribe.js';

const ROOT = 'sales-crm/outreach';
const SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const READ_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const MAX_APPROVAL = 20;
const PER_ACCOUNT_DAY = 20;
const SENDS_PER_RUN = 4;
const THREADS_PER_RUN = 6;
const POLL_INTERVAL_MS = 5 * 60e3;
const STALE_CLAIM_MS = 15 * 60e3;
const ACTIVE_JOB_SQL = "('scheduled','sending','uncertain')";
const CLOSED_OPPORTUNITY_SQL = "('종료','행사 완료','예약 확정','보류','회신')";
const FRESH_OPPORTUNITY_SQL = `o.status NOT IN ${CLOSED_OPPORTUNITY_SQL} AND TRIM(o.last_sent_at)=''
  AND LOWER(REPLACE(TRIM(o.send_state),' ','')) NOT IN
  ('발송','발송완료','메일발송완료','발송성공','발송됨','전송완료','전송성공','sent','success','delivered')`;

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
const scopesOf = (account) => String(account?.scopes || '').split(/\s+/);
const can = (account, scope) => account?.status === 'connected' && scopesOf(account).includes(scope);
const runnerReady = (env) => typeof env.SALES_OUTREACH_RUNNER_SECRET === 'string' && env.SALES_OUTREACH_RUNNER_SECRET.length >= 32;
const rows = async (query) => (await query.all()).results || [];
const jobSelect = 'SELECT j.id, j.mode, j.recipient, j.subject, j.status, j.scheduled_at AS scheduledAt, j.sent_at AS sentAt, j.error_code AS errorCode, c.name AS customerName FROM sales_outreach_jobs j LEFT JOIN sales_customers c ON c.id=j.customer_id';
const replySelect = 'SELECT r.id, r.job_id AS jobId, r.kind, r.sender, r.subject, r.snippet, r.received_at AS receivedAt, r.handled_at AS handledAt, c.name AS customerName, a.scopes AS accountScopes, a.status AS accountStatus FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id JOIN sales_outreach_accounts a ON a.id=r.account_id LEFT JOIN sales_customers c ON c.id=j.customer_id';

function permissionStatus(row) {
  if (!row) return 'unverified';
  if (row.status === 'blocked') return 'blocked';
  if (row.expires_on && row.expires_on < kstToday()) return 'expired';
  return row.proof && row.reason ? 'allowed' : 'unverified';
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
    bodyAvailable: can({ scopes: accountScopes, status: accountStatus }, READ_SCOPE),
  }));
}

async function draftRows(db, q) {
  let query = `SELECT o.id AS opportunityId, c.id AS customerId, c.name AS customerName, c.email AS mainEmail,
    o.title, o.subject, o.body, o.updated_at AS updatedAt
    FROM sales_opportunities o JOIN sales_customers c ON c.id=o.customer_id
    WHERE TRIM(o.subject)<>'' AND TRIM(o.body)<>'' AND ${FRESH_OPPORTUNITY_SQL}`;
  const bindings = [];
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    query += " AND (c.name LIKE ? ESCAPE '\\' OR c.parent_organization LIKE ? ESCAPE '\\' OR o.title LIKE ? ESCAPE '\\' OR o.subject LIKE ? ESCAPE '\\')";
    bindings.push(like, like, like, like);
  }
  query += " ORDER BY CASE WHEN o.priority='높음' THEN 0 ELSE 1 END, o.updated_at DESC, o.id DESC LIMIT 100";
  const statement = db.prepare(query);
  const drafts = await rows(bindings.length ? statement.bind(...bindings) : statement);
  if (!drafts.length) return [];

  const contactRows = await rows(db.prepare(`SELECT customer_id, normalized_value, department
    FROM sales_contact_channels WHERE channel='email' AND customer_id IN (SELECT value FROM json_each(?))
    ORDER BY customer_id,id`).bind(JSON.stringify([...new Set(drafts.map(draft => draft.customerId))])));
  const byCustomer = new Map();
  const destinations = new Set(drafts.map(draft => email(draft.mainEmail)));
  for (const contact of contactRows) {
    const address = email(contact.normalized_value);
    if (!address) continue;
    if (!byCustomer.has(contact.customer_id)) byCustomer.set(contact.customer_id, []);
    byCustomer.get(contact.customer_id).push({ email: address, label: contact.department || '추가 이메일' });
    destinations.add(address);
  }
  destinations.delete('');
  const permissionRows = destinations.size ? await rows(db.prepare(
    'SELECT * FROM sales_outreach_permissions WHERE email IN (SELECT value FROM json_each(?))'
  ).bind(JSON.stringify([...destinations]))) : [];
  const permissions = new Map(permissionRows.map(item => [item.email, item]));
  return drafts.map(({ mainEmail, ...draft }) => {
    const address = email(mainEmail);
    const unique = new Map(address ? [[address, { email: address, label: '대표 이메일' }]] : []);
    for (const extra of byCustomer.get(draft.customerId) || []) {
      if (!unique.has(extra.email)) unique.set(extra.email, extra);
    }
    return {
      ...draft, recipients: [...unique.values()].map(entry => {
        const grant = permissions.get(entry.email);
        return { ...entry, permissionStatus: permissionStatus(grant), permissionReason: grant?.reason || '',
          permissionProof: grant?.proof || '', permissionExpiresOn: grant?.expires_on || '' };
      }),
    };
  });
}

async function overview(env, url) {
  const db = env.DB;
  const gmail = gmailConfiguration(env);
  const identity = outreachPublicIdentity(env);
  const runnerConfigured = runnerReady(env);
  const [accounts, drafts, jobs, replies] = await Promise.all([
    rows(db.prepare('SELECT id,email,scopes,status FROM sales_outreach_accounts ORDER BY updated_at DESC,id')),
    draftRows(db, field(url.searchParams.get('q'), 120)),
    rows(db.prepare(jobSelect + ' ORDER BY j.created_at DESC,j.id DESC LIMIT 100')),
    replyRows(db),
  ]);
  return json({ ok: true, configuration: { ...gmail, runnerConfigured,
    campaignReady: Boolean(gmail.configured && runnerConfigured && identity),
    senderName: identity?.name || '', senderContact: identity?.contact || '' }, accounts, drafts, jobs, replies });
}

async function savePermission(env, payload) {
  const db = env.DB;
  const recipient = email(payload.email);
  const customerId = id(payload.customerId);
  const status = payload.status;
  if (!['allowed', 'blocked'].includes(status) || !await belongsToCustomer(db, customerId, recipient)) {
    bad('고객에 등록된 업무 이메일과 발송 근거 상태를 확인해 주세요.');
  }
  const reason = field(payload.reason, 200) || (status === 'blocked' ? '관리자 발송 중지' : '');
  const proof = field(payload.proof, 1500);
  const expiresOn = field(payload.expiresOn, 10);
  if (status === 'allowed' && (!reason || !proof)) bad('채널별 발송 근거와 확인 자료를 입력해 주세요.');
  if (payload.expiresOn && (!isDate(expiresOn) || (status === 'allowed' && expiresOn < kstToday()))) {
    bad('발송 근거 유효일을 확인해 주세요.');
  }
  const time = iso();
  const statements = [db.prepare(`INSERT INTO sales_outreach_permissions(email,status,reason,proof,expires_on,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(email) DO UPDATE SET status=excluded.status,reason=excluded.reason,
    proof=excluded.proof,expires_on=excluded.expires_on,updated_at=excluded.updated_at`)
    .bind(recipient, status, reason, proof, status === 'blocked' ? '' : expiresOn, time, time)];
  if (status === 'blocked') statements.push(stopQueued(db, recipient, time, 'PERMISSION_BLOCKED'));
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

function insertJob(db, job, { limitTest = false } = {}) {
  const guard = limitTest ? `WHERE NOT EXISTS(SELECT 1 FROM sales_outreach_jobs
    WHERE account_id=? AND mode='test' AND (status='uncertain' OR created_at>=?)) RETURNING id` : '';
  const bindings = [job.id, job.batch_id, job.account_id, job.customer_id, job.opportunity_id, job.recipient,
    job.subject, job.body, job.mode, job.scheduled_at, job.rfc_message_id, job.created_at, job.created_at];
  if (limitTest) bindings.push(job.account_id, iso(-60e3));
  return db.prepare(`INSERT INTO sales_outreach_jobs(id,batch_id,account_id,customer_id,opportunity_id,recipient,
    subject,body,mode,status,scheduled_at,rfc_message_id,created_at,updated_at)
    SELECT ?,?,?,?,?,?,?,?,?,'scheduled',?,?,?,? ${guard}`).bind(...bindings);
}

function newJob({ batchId, accountId, customerId = null, opportunityId = null, recipient, subject, body, mode, scheduledAt, time }) {
  const key = crypto.randomUUID();
  return {
    id: key, batch_id: batchId, account_id: accountId, customer_id: customerId, opportunity_id: opportunityId,
    recipient, subject, body, mode, scheduled_at: scheduledAt,
    rfc_message_id: `<outreach-${key}@megaspot.kr>`, created_at: time,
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
  }));
  if (items.some(item => !item.opportunityId || !item.email || !item.expectedUpdatedAt)) {
    bad('초안 버전과 수신 이메일을 확인해 주세요.');
  }
  if (new Set(items.map(item => item.email)).size !== items.length) {
    bad('같은 수신 이메일이 선택되어 있습니다. 주소별로 한 건만 승인해 주세요.', 409, 'OUTREACH_DUPLICATE_RECIPIENT');
  }
  if (new Set(items.map(item => item.opportunityId)).size !== items.length) {
    bad('같은 행사 기회가 선택되어 있습니다. 기회별로 한 건만 승인해 주세요.', 409, 'OUTREACH_DUPLICATE_OPPORTUNITY');
  }
  if (await savedBatch(db, batchId, sender.id, items)) return json({ ok: true, queued: 0, existing: items.length });
  if (!can(sender, SEND_SCOPE)) bad('Gmail 발송 권한이 있는 연결 계정을 선택해 주세요.', 409, 'OUTREACH_SEND_SCOPE');
  const scheduledAt = scheduledTime(payload.scheduledAt);
  const scheduledDay = new Date(Date.parse(scheduledAt) + 9 * 3600e3).toISOString().slice(0, 10);
  const time = iso();
  const candidates = await rows(db.prepare(`WITH selected AS (
    SELECT json_extract(value,'$.opportunityId') AS opportunity_id, json_extract(value,'$.email') AS email
    FROM json_each(?)
  )
  SELECT o.id AS opportunity_id,o.customer_id,o.subject,o.body,o.updated_at, (${FRESH_OPPORTUNITY_SQL}) AS is_fresh, r.email,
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
      bad('발송 근거를 확인할 수 없는 수신 주소가 있습니다.', 409, 'OUTREACH_PERMISSION_REQUIRED');
    }
    if (draft.expires_on && draft.expires_on < scheduledDay) {
      bad('예약일에 발송 근거가 만료되는 수신 주소가 있습니다.', 409, 'OUTREACH_PERMISSION_EXPIRES');
    }
    const job = newJob({
      batchId, accountId: sender.id, customerId: draft.customer_id, opportunityId: draft.opportunity_id,
      recipient: draft.email, subject: draft.subject, body: draft.body, mode: 'campaign', scheduledAt, time,
    });
    return { ...job, ...await campaignGmailContent(env, job) };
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
    await db.batch(jobs.map(job => insertJob(db, job)));
  } catch (error) {
    if (!/unique constraint/i.test(String(error?.message || ''))) throw error;
    if (await savedBatch(db, batchId, sender.id, items)) return json({ ok: true, queued: 0, existing: items.length });
    bad('이미 예약 중이거나 발송 확인이 필요한 주소가 있습니다.', 409, 'OUTREACH_ACTIVE_RECIPIENT');
  }
  await log(env, 'outreach.approved', batchId, 'admin', { count: jobs.length });
  return json({ ok: true, queued: jobs.length }, 201);
}

async function claim(db, jobId) {
  const time = iso();
  const dayStart = new Date(`${kstToday()}T00:00:00+09:00`).toISOString();
  const eligible = jobId ? "AND pending.id=? AND pending.mode='test'" : '';
  const bindings = [time, time, time, dayStart, PER_ACCOUNT_DAY];
  if (jobId) bindings.push(jobId);
  return await db.prepare(`UPDATE sales_outreach_jobs SET status='sending',claimed_at=?,updated_at=?
    WHERE id=(SELECT pending.id FROM sales_outreach_jobs pending
      JOIN sales_outreach_accounts sender ON sender.id=pending.account_id AND sender.status='connected'
      WHERE pending.status='scheduled' AND pending.scheduled_at<=?
      AND (SELECT COUNT(*) FROM sales_outreach_jobs attempted WHERE attempted.account_id=pending.account_id
        AND attempted.status IN ('sending','sent','uncertain') AND attempted.claimed_at>=?)<?
      AND (pending.mode='test' OR NOT EXISTS(SELECT 1 FROM sales_outreach_jobs prior
        WHERE prior.opportunity_id=pending.opportunity_id AND prior.mode='campaign' AND prior.status='sending'))
      ${eligible} ORDER BY pending.scheduled_at,pending.created_at,pending.id LIMIT 1)
    AND status='scheduled' RETURNING *`).bind(...bindings).first();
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
  if (job.mode === 'campaign') {
    statements.push(jobActivity(db, job, {
      activityId: `SA-OUT-${job.id}`, direction: 'outbound',
      note: `Gmail에서 발송 요청을 확인했습니다. ${job.subject.slice(0, 300)}`, occurredAt: time, at: time,
    }));
    statements.push(db.prepare(`UPDATE sales_opportunities SET status=CASE WHEN status='미접촉' THEN '연락 완료' ELSE status END,
      last_sent_at=?,send_state='발송 완료',updated_at=? WHERE id=? AND customer_id=?`).bind(
      time, time, job.opportunity_id, job.customer_id));
  }
  await db.batch(statements);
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
  if (job.mode === 'campaign' && !await campaignAllowed(env, job)) {
    return await jobOutcome(db, job, 'blocked', 'SEND_PERMISSION_CHANGED');
  }
  let response;
  try {
    response = await sendGmail(env, sender, {
      recipient: job.recipient, subject: job.subject, body: job.body, rfcMessageId: job.rfc_message_id,
      beforeDispatch: async () => job.mode !== 'campaign' || await campaignAllowed(env, job),
    });
  } catch (error) {
    if (error?.code === 'GMAIL_DISPATCH_BLOCKED') return await jobOutcome(db, job, 'blocked', 'SEND_PERMISSION_CHANGED');
    if (error?.definite) return await jobOutcome(db, job, 'failed', 'GMAIL_REJECTED');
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
  const result = await runSalesOutreach(env, { jobId: job.id });
  if (!result.claimed) {
    await db.prepare(`UPDATE sales_outreach_jobs SET status='blocked',error_code='TEST_SEND_LIMIT',updated_at=?
      WHERE id=? AND status='scheduled'`).bind(iso(), job.id).run();
  }
  return json({ ok: true, job: await db.prepare(jobSelect + ' WHERE j.id=?').bind(job.id).first() }, 201);
}

function headerIds(input) {
  return (Array.isArray(input) ? input.join(' ') : String(input || '')).toLowerCase().match(/<[^<>\s]+>/g) || [];
}

function looksLikeOptOut(message) {
  const first = String(message.body || message.snippet || '').split(/\r?\n/).find(line => line.trim()) || '';
  return /^(?:수신\s*거부(?:\s*(?:요청(?:합니다)?|부탁드립니다))?|구독\s*해지(?:\s*요청)?|unsubscribe)[\s.!?]*$/i.test(first.trim());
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
  const isBounce = /^(?:mailer-daemon|postmaster)@/i.test(sender) && /delivery|undeliver|failure|전송 실패/i.test(message.subject);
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

async function saveReply(db, message, job, originalRfc) {
  const details = replyDetails(message, job, originalRfc);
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
  await db.batch(statements);
  return true;
}

async function syncReplies(env, force) {
  const db = env.DB;
  const time = iso();
  const candidates = await rows(db.prepare(`WITH tracked AS (
    SELECT j.*, EXISTS(SELECT 1 FROM sales_outreach_jobs pending WHERE pending.recipient=j.recipient AND pending.mode='campaign'
      AND pending.status='scheduled' AND pending.scheduled_at<=?) AS has_due
    FROM sales_outreach_jobs j JOIN sales_outreach_accounts a ON a.id=j.account_id AND a.status='connected'
    WHERE j.status='sent' AND j.provider_thread_id<>'' AND j.sent_at>=? AND instr(' '||a.scopes||' ',?)>0
  ) SELECT * FROM tracked WHERE (?=1 OR next_sync_at<=? OR has_due=1)
    ORDER BY has_due DESC, next_sync_at, sent_at DESC LIMIT ?`).bind(
    time, iso(-30 * 864e5), ` ${READ_SCOPE} `, force ? 1 : 0, time, THREADS_PER_RUN));
  let received = 0, synced = 0, syncErrors = 0;
  for (const job of candidates) {
    const claimed = await db.prepare(`UPDATE sales_outreach_jobs SET next_sync_at=?
      WHERE id=? AND next_sync_at=? RETURNING id`).bind(iso(POLL_INTERVAL_MS), job.id, job.next_sync_at).first();
    if (!claimed) continue;
    try {
      const sender = await db.prepare('SELECT * FROM sales_outreach_accounts WHERE id=?').bind(job.account_id).first();
      if (!can(sender, READ_SCOPE)) continue;
      const messages = await readGmailThread(env, sender, job.provider_thread_id);
      const original = messages.find(message => message.id === job.provider_message_id);
      for (const message of messages) {
        if (await saveReply(db, message, job, original?.rfcMessageId)) received++;
      }
      synced++;
    } catch {
      syncErrors++;
    }
  }
  return { received, synced, syncErrors };
}

export async function runSalesOutreach(env, { jobId = '', syncOnly = false } = {}) {
  if (!gmailConfiguration(env).configured) return { claimed: 0, sent: 0, received: 0, synced: 0, syncErrors: 0 };
  const db = env.DB;
  await db.prepare(`UPDATE sales_outreach_jobs SET status='uncertain',error_code='GMAIL_RESULT_UNKNOWN',updated_at=?
    WHERE status='sending' AND claimed_at<?`).bind(iso(), iso(-STALE_CLAIM_MS)).run();
  const replySync = jobId ? { received: 0, synced: 0, syncErrors: 0 } : await syncReplies(env, syncOnly);
  let claimed = 0, sent = 0;
  if (!syncOnly && (jobId || runnerReady(env))) {
    for (let index = 0; index < (jobId ? 1 : SENDS_PER_RUN); index++) {
      const job = await claim(db, jobId);
      if (!job) break;
      claimed++;
      if (await sendClaim(env, job) === 'sent') sent++;
    }
  }
  return { claimed, sent, ...replySync };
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
  const result = await env.DB.prepare(`UPDATE sales_outreach_jobs SET status='canceled',updated_at=?
    WHERE id=? AND status='scheduled' RETURNING id`).bind(iso(), id(payload.jobId)).first();
  if (!result) bad('발송 예약 중인 메일만 취소할 수 있습니다.', 409, 'OUTREACH_CANCEL_STATE');
  await log(env, 'outreach.cancelled', result.id, 'admin');
  return json({ ok: true });
}

async function markHandled(env, payload) {
  const result = await env.DB.prepare(`UPDATE sales_outreach_replies SET handled_at=CASE WHEN handled_at='' THEN ? ELSE handled_at END
    WHERE id=? RETURNING id,handled_at`).bind(iso(), id(payload.replyId)).first();
  if (!result) bad('회신을 찾을 수 없습니다.', 404, 'OUTREACH_REPLY');
  return json({ ok: true, handledAt: result.handled_at });
}

export async function salesOutreachAdmin({ env, request, url, path, method }) {
  try {
    if (method === 'GET') {
      if (path === ROOT) return await overview(env, url);
      if (path === `${ROOT}/oauth/callback`) return await finishGmailOAuth({ env, url, request });
      const reply = path.match(/^sales-crm\/outreach\/replies\/([A-Za-z0-9_-]{1,72})\/body$/);
      if (reply) return await replyBody(env, reply[1]);
    }
    if (method === 'POST') {
      const contentType = request.headers.get('content-type') || '';
      if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) bad('JSON 요청 형식을 확인해 주세요.', 415);
      let payload;
      try { payload = await readJson(request, 32000); }
      catch { bad('요청 형식 또는 크기를 확인해 주세요.'); }
      if (!payload || Array.isArray(payload) || typeof payload !== 'object') bad('요청 형식을 확인해 주세요.');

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
      }
    }
    return err('영업 자동화 기능을 찾을 수 없습니다.', 404, 'OUTREACH_ROUTE');
  } catch (error) {
    if (error instanceof OutreachError || error instanceof GmailProviderError) return err(error.message, error.status, error.code);
    if (/no such table/i.test(String(error?.message))) return err('영업 자동화 데이터베이스 설정이 필요합니다.', 503, 'OUTREACH_DATABASE');
    console.error('Sales outreach operation failed');
    return err('영업 자동화 작업을 완료하지 못했습니다.', 500, 'OUTREACH_ERROR');
  }
}
