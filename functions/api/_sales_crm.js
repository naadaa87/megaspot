import { err, isDate, json, kstToday, log, readJson } from './_lib.js';
import { TAXONOMIES, getTaxonomyDescendantIds, getTaxonomyNode, getTaxonomyPath } from './_sales_taxonomy.js';
import { OUTREACH_ATTENTION_SQL, cancelFollowupStatements, customerOutreach, outreachToday } from './_sales_outreach.js';

const CUSTOMER_TYPES = ['agency', 'direct'];
const STATUSES = ['미접촉', '연락 완료', '회신', '답사 협의', '답사 완료', '견적 발송', '예약 확정', '행사 완료', '재문의', '보류', '종료'];
const IN_PROGRESS = ['연락 완료', '회신', '답사 협의', '답사 완료', '견적 발송'];
// The screen shows one simple stage per customer. Each stage covers these stored statuses; the first one
// is what a stage change writes.
export const STATUS_GROUPS = {
  '미발송': ['미접촉'],
  '발송함': ['연락 완료'],
  '회신': ['회신'],
  '상담 중': ['답사 협의', '답사 완료', '견적 발송', '예약 확정', '행사 완료', '재문의'],
  '종료': ['종료', '보류']
};
const PRIORITIES = ['높음', '보통', '낮음'];
const VENUES = ['미정', '건대 1호점', '건대 2호점', '건대 1·2호점'];
const LEAD_TYPES = ['신규', '재문의', '재예약'];
const DIRECTIONS = ['outbound', 'inbound', 'internal'];
const CHANNELS = ['email', 'phone', 'form', 'meeting', 'note', 'sms', 'kakao', 'other'];
const CONTACT_CHANNELS = ['email', 'phone', 'form', 'sns', 'messenger', 'fax', 'web', 'other'];
// Mail follow-ups wait only while the opportunity has had no answer.
const FOLLOWUP_OPEN = ['미접촉', '연락 완료'];
const CLOSED_SQL = "('행사 완료','종료')";
const CRM_ID = /^[a-z0-9-]{1,64}$/i;
const IMPORT_CUSTOMER_ID = /^(?:MS-\d{3,8}|P-[A-F0-9]{12})$/;
const UNCLASSIFIED = 'unclassified';
const TAXONOMY_LABEL = { organizer: '주최자 분류', event: '행사 형태' };

class InputError extends Error {
  constructor(message, status = 400, code = 'CRM_INPUT') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function invalid(field) {
  throw new InputError(`${field} 값을 확인해 주세요.`);
}

function object(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid('요청 형식');
  return value;
}

function text(value, label, max, { required = false, preserve = false } = {}) {
  if (value == null) value = '';
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) invalid(label);
  if (required && !value.trim()) invalid(label);
  return preserve ? value : value.trim();
}

function enumValue(value, label, values, fallback) {
  if (value == null || value === '') value = fallback;
  if (!values.includes(value)) invalid(label);
  return value;
}

function date(value, label) {
  const s = text(value, label, 10);
  if (s && !isDate(s)) invalid(label);
  return s;
}

function occurredOn(value) {
  const label = '행사 개최 시기';
  const s = text(value, label, 10);
  if (!s) return s;
  if (!/^[1-9]\d{3}(?:-\d{2}(?:-\d{2})?)?$/.test(s)) invalid(label);
  if ((s.length === 7 && !isDate(s + '-01')) || (s.length === 10 && !isDate(s))) invalid(label);
  if (s > kstToday()) throw new InputError('지난 행사로 기록할 개최 시기를 확인해 주세요.');
  return s;
}

function categoryId(value, axis, allowUnclassified = false) {
  const label = TAXONOMY_LABEL[axis];
  const s = text(value, label, 160);
  if (s && !(allowUnclassified && s === UNCLASSIFIED) && !getTaxonomyNode(axis, s)) invalid(label);
  return s;
}

function categoryCondition(column, axis, value, params) {
  if (value === UNCLASSIFIED) return `${column} = ''`;
  params.push(JSON.stringify(getTaxonomyDescendantIds(axis, value)));
  return `${column} IN (SELECT value FROM json_each(?))`;
}

function timestamp(value, label) {
  const input = text(value, label, 40);
  if (!input) return '';
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(input) || !isDate(input.slice(0, 10))) invalid(label);
  const parsed = new Date(input);
  if (!Number.isFinite(parsed.getTime())) invalid(label);
  return parsed.toISOString();
}

function urlValue(value, label) {
  const s = text(value, label, 2000);
  if (!s) return '';
  let url;
  try { url = new URL(s); } catch { invalid(label); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) invalid(label);
  return url.href;
}

function email(value) {
  const s = text(value, '업무 이메일', 254);
  if (s && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s)) invalid('업무 이메일');
  return s;
}

function id(value, label) {
  if (typeof value !== 'string' || !CRM_ID.test(value)) invalid(label);
  return value;
}

function optionalId(value, label) {
  return value == null || value === '' ? null : id(value, label);
}

function headcount(value, label = '예상 인원') {
  if (value === '' || value == null) return null;
  if ((typeof value !== 'number' && (typeof value !== 'string' || !/^\d+$/.test(value))) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > 100000) invalid(label);
  return Number(value);
}

function permissions(value) {
  if (value == null) return 0;
  if (typeof value !== 'boolean') invalid('이메일 수신 근거 확인');
  return Number(value);
}

function customerInput(input) {
  const d = object(input);
  const type = enumValue(d.type, '고객 유형', CUSTOMER_TYPES, 'direct');
  return {
    type,
    organizer_category_id: categoryId(d.organizerCategoryId ?? (type === 'agency' ? 'agency' : ''), 'organizer'),
    name: text(d.name, '기관·업체명', 200, { required: true }),
    parent_organization: text(d.parentOrganization, '상위 기관', 200),
    organization_unit: text(d.organizationUnit, '주최 부서·모임', 200),
    category: text(d.category, '고객 분류', 200),
    region: text(d.region, '소재 지역', 160),
    website_url: urlValue(d.websiteUrl, '홈페이지'),
    contact_url: urlValue(d.contactUrl, '공식 문의 페이지'),
    email: email(d.email),
    phone: text(d.phone, '업무 전화', 120),
    contact_name: text(d.contactName, '담당자', 160),
    contact_role: text(d.contactRole, '담당 팀·직책', 200),
    source_url: urlValue(d.sourceUrl, '조사 자료 출처'),
    contact_source_url: urlValue(d.contactSourceUrl, '연락처 출처'),
    verified_at: date(d.verifiedAt, '확인일'),
    representative_event: text(d.representativeEvent, '대표 행사', 300),
    representative_event_url: urlValue(d.representativeEventUrl, '대표 행사 출처'),
    representative_event_date: text(d.representativeEventDate, '대표 행사 시기', 100),
    notes: text(d.notes, '고객 메모', 6000, { preserve: true }),
    email_permission: permissions(d.emailPermission)
  };
}

function contactAddress(channel, input) {
  const label = '연락처';
  const value = text(input, label, 2000, { required: true });
  if (/[\r\n]/.test(value)) invalid(label);
  if (channel === 'email') {
    const address = email(value);
    return { value: address, normalized_value: address.toLowerCase() };
  }
  if (channel === 'phone' || channel === 'fax') {
    const phone = text(value, '전화·팩스 번호', 120);
    const parts = phone.normalize('NFKC').match(/^(\+?[\d().\s-]+)(?:\s*(?:ext\.?|x|#|내선)\s*(\d{1,8}))?$/i);
    if (!parts) invalid('전화·팩스 번호');
    const digits = parts[1].replace(/[^\d+]/g, '');
    if (!/^\+?\d{3,20}$/.test(digits)) invalid('전화·팩스 번호');
    const domestic = digits.replace(/^\+82(?:0)?(?=\d{8,10}$)/, '0');
    return { value: phone, normalized_value: parts[2] ? `${domestic}x${parts[2]}` : domestic };
  }
  const webOnly = channel === 'form' || channel === 'web';
  const socialLink = (channel === 'sns' || channel === 'messenger') && /^[a-z][a-z0-9+.-]*:/i.test(value);
  if (webOnly || socialLink) {
    const address = urlValue(value, label);
    return { value: address, normalized_value: address };
  }
  return { value, normalized_value: value.normalize('NFKC').replace(/\s+/g, ' ').toLowerCase() };
}

function contactInput(input) {
  const d = object(input);
  const channel = enumValue(d.channel, '연락 채널 종류', CONTACT_CHANNELS);
  return {
    channel,
    ...contactAddress(channel, d.value),
    department: text(d.department, '담당 부서', 200),
    contact_name: text(d.contactName, '담당자', 160),
    contact_role: text(d.contactRole, '담당자 직책', 200),
    source_url: urlValue(d.sourceUrl, '연락처 출처'),
    verified_on: date(d.verifiedOn, '연락처 확인일')
  };
}

function opportunityInput(input) {
  const d = object(input);
  const subject = text(d.subject, '메일 제목', 400, { preserve: true });
  if (/[\r\n]/.test(subject)) invalid('메일 제목');
  return {
    title: text(d.title, '영업 건 이름', 300, { required: true }),
    event_type: text(d.eventType, '행사 유형', 200),
    event_category_id: categoryId(d.eventCategoryId, 'event'),
    status: enumValue(d.status, '진행 상태', STATUSES, '미접촉'),
    priority: enumValue(d.priority, '우선순위', PRIORITIES, '보통'),
    venue: enumValue(d.venue, '추천 지점', VENUES, '미정'),
    lead_type: enumValue(d.leadType, '유입 구분', LEAD_TYPES, '신규'),
    headcount: headcount(d.headcount),
    event_date: date(d.eventDate, '예상 행사일'),
    next_contact_date: date(d.nextContactDate, '다음 연락일'),
    next_action: text(d.nextAction, '다음 할 일', 500, { preserve: true }),
    owner: text(d.owner, '내부 담당자', 160),
    subject,
    body: text(d.body, '메일 본문', 20000, { preserve: true }),
    notes: text(d.notes, '영업 메모', 6000, { preserve: true }),
    inquiry_ref: optionalId(d.inquiryRef, '문의번호'),
    booking_code: optionalId(d.bookingCode, '예약번호')
  };
}

function eventInput(input) {
  const d = object(input);
  return {
    title: text(d.title, '행사명', 300, { required: true }),
    event_category_id: categoryId(d.eventCategoryId, 'event'),
    occurred_on: occurredOn(d.occurredOn),
    location: text(d.location, '개최 지역·장소', 200),
    headcount: headcount(d.headcount, '참석 인원'),
    source_url: urlValue(d.sourceUrl, '행사 출처'),
    notes: text(d.notes, '행사 메모', 6000, { preserve: true })
  };
}

function activityInput(input, time) {
  const d = object(input);
  return {
    direction: enumValue(d.direction, '연락 구분', DIRECTIONS, 'internal'),
    channel: enumValue(d.channel, '연락 채널', CHANNELS, 'note'),
    note: text(d.note, '연락 기록', 3000, { required: true, preserve: true }),
    link: urlValue(d.link, '연락 원문 링크'),
    occurred_at: timestamp(d.at, '연락 일시') || time
  };
}

const camel = (value) => value.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
const camelRow = (row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [camel(key), value]));

function customerView(raw) {
  const { opportunity, matched_event: matchedEvent, ...row } = raw;
  const view = camelRow(row);
  view.emailPermission = Boolean(view.emailPermission);
  if (opportunity !== undefined) view.opportunity = opportunity === null ? null : JSON.parse(opportunity);
  if (matchedEvent !== undefined) view.matchedEvent = matchedEvent === null ? null : JSON.parse(matchedEvent);
  return view;
}

function contactView({ normalized_value: _, ...fields }) {
  return camelRow(fields);
}

function opportunityView(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [camel(key), value ?? (key === 'headcount' ? null : '')]));
}

function activityView({ id, customer_id, opportunity_id, direction, channel, note, link, occurred_at, created_at }) {
  return { id, customerId: customer_id, opportunityId: opportunity_id || '', direction, channel, note, link, at: occurred_at, createdAt: created_at };
}

const placeholders = (count) => Array(count).fill('?').join(', ');

// Table names and column sets here are defined entirely by this module.
function insert(db, table, values, ignoreDuplicate = false) {
  const keys = Object.keys(values);
  const target = table === 'sales_contact_channels' ? '' : '(id)';
  const conflict = ignoreDuplicate ? ` ON CONFLICT${target} DO NOTHING` : '';
  return db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders(keys.length)})${conflict}`).bind(...Object.values(values));
}

async function findRow(db, table, rowId) {
  const found = await db.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(rowId).first();
  if (!found) throw new InputError('CRM에서 이 기록을 찾지 못했습니다.', 404, 'CRM_NOT_FOUND');
  return found;
}

function conflict() {
  throw new InputError('다른 화면에서 변경된 기록입니다. 새로고침한 뒤 다시 수정해 주세요.', 409, 'CRM_CONFLICT');
}

async function updateRow(db, table, row, values, expectedUpdatedAt) {
  if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== row.updated_at) conflict();
  if (Object.entries(values).every(([key, value]) => value === row[key])) return row;
  const updated_at = new Date(Math.max(Date.now(), Date.parse(row.updated_at) + 1)).toISOString();
  const written = { ...values, updated_at };
  const columns = Object.keys(written).map((column) => `${column} = ?`).join(', ');
  const result = await db.prepare(`UPDATE ${table} SET ${columns} WHERE id = ? AND updated_at = ?`)
    .bind(...Object.values(written), row.id, row.updated_at).run();
  if ((result.meta?.changes ?? result.changes) === 0) conflict();
  return { ...row, ...written };
}

async function checkReservationLinks(db, values) {
  const { inquiry_ref, booking_code } = values;
  if (inquiry_ref) {
    const inquiry = await db.prepare('SELECT ref FROM inquiries WHERE ref = ?').bind(inquiry_ref).first();
    if (!inquiry) invalid('기존 문의번호');
  }
  if (booking_code) {
    const booking = await db.prepare('SELECT booking_code, inquiry_ref FROM bookings WHERE booking_code = ?').bind(booking_code).first();
    if (!booking) invalid('기존 예약번호');
    if (inquiry_ref && booking.inquiry_ref && inquiry_ref !== booking.inquiry_ref) {
      throw new InputError('이 예약에 연결된 문의번호와 입력한 문의번호가 다릅니다.');
    }
  }
}

// Mail state of the listed opportunity, for the customer list's mail chip. Outreach tables are part of the schema.
const outreachJobs = "FROM sales_outreach_jobs j WHERE j.opportunity_id=op.id AND j.mode='campaign'";
const customerEmails = `SELECT lower(trim(c.email)) AS address WHERE trim(c.email)<>''
  UNION SELECT lower(ch.normalized_value) FROM sales_contact_channels ch WHERE ch.customer_id=c.id AND ch.channel='email'`;
const listMailProjection = `json_object(
  'sentStep',(SELECT MAX(j.step) ${outreachJobs} AND j.status='sent'),
  'sentAt',(SELECT MAX(j.sent_at) ${outreachJobs} AND j.status='sent'),
  'nextStep',(SELECT j.step ${outreachJobs} AND j.status IN ('scheduled','sending') ORDER BY j.scheduled_at LIMIT 1),
  'nextAt',(SELECT j.scheduled_at ${outreachJobs} AND j.status IN ('scheduled','sending') ORDER BY j.scheduled_at LIMIT 1),
  'uncertain',EXISTS(SELECT 1 ${outreachJobs} AND j.status='uncertain'),
  'replyKind',(SELECT r.kind FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
    WHERE j.opportunity_id=op.id AND j.mode='campaign' ORDER BY r.received_at DESC LIMIT 1),
  'replyAt',(SELECT MAX(r.received_at) FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
    WHERE j.opportunity_id=op.id AND j.mode='campaign'),
  'replyOpen',EXISTS(SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
    WHERE j.opportunity_id=op.id AND j.mode='campaign' AND r.kind='reply' AND r.handled_at=''),
  'access',CASE
    WHEN NOT EXISTS(${customerEmails}) THEN 'none'
    WHEN NOT EXISTS(SELECT 1 FROM (${customerEmails}) e WHERE e.address NOT IN
      (SELECT g.email FROM sales_outreach_permissions g WHERE g.status='blocked')) THEN 'blocked'
    ELSE 'allowed' END
)`;

const listOpportunityProjection = `CASE WHEN op.id IS NULL THEN NULL ELSE json_object(
  'id',op.id,'customerId',op.customer_id,'title',op.title,'eventType',op.event_type,'eventCategoryId',op.event_category_id,
  'status',op.status,'priority',op.priority,'venue',op.venue,'leadType',op.lead_type,'headcount',op.headcount,
  'eventDate',op.event_date,'nextContactDate',op.next_contact_date,'nextAction',op.next_action,
  'owner',op.owner,'inquiryRef',COALESCE(op.inquiry_ref,''),'bookingCode',COALESCE(op.booking_code,''),
  'lastSentAt',op.last_sent_at,'sendState',op.send_state,'updatedAt',op.updated_at,'mail',${listMailProjection}
) END AS opportunity`;

const listEventProjection = `json_object(
  'id',history.id,'title',history.title,'eventCategoryId',history.event_category_id,
  'occurredOn',history.occurred_on,'location',history.location
) AS matched_event`;

function taxonomyCounts(axis, rows) {
  const counts = {};
  let unclassified = 0;
  for (const { category_id: categoryId, n } of rows) {
    const path = getTaxonomyPath(axis, categoryId);
    if (path) {
      for (const node of path) counts[node.id] = (counts[node.id] || 0) + n;
    } else if (!categoryId) {
      unclassified += n;
    }
  }
  return { counts, unclassified };
}

async function taxonomy(db) {
  const [customerRows, opportunityRows, historyRows] = await Promise.all([
    db.prepare('SELECT organizer_category_id AS category_id, COUNT(*) AS n FROM sales_customers GROUP BY organizer_category_id').all(),
    db.prepare('SELECT event_category_id AS category_id, COUNT(*) AS n FROM sales_opportunities GROUP BY event_category_id').all(),
    db.prepare('SELECT event_category_id AS category_id, COUNT(*) AS n FROM sales_event_history GROUP BY event_category_id').all()
  ]);
  const organizer = taxonomyCounts('organizer', customerRows.results || []);
  const event = taxonomyCounts('event', opportunityRows.results || []);
  const history = taxonomyCounts('event', historyRows.results || []);
  return json({
    ok: true,
    taxonomies: TAXONOMIES,
    counts: {
      organizer: organizer.counts, event: event.counts, history: history.counts,
      unclassifiedOrganizer: organizer.unclassified, unclassifiedEvent: event.unclassified,
      unclassifiedHistory: history.unclassified
    }
  });
}

async function listCustomers(env, url) {
  const db = env.DB;
  const p = url.searchParams;
  const type = p.get('type') || '';
  if (type && !CUSTOMER_TYPES.includes(type)) invalid('고객 유형');
  const status = p.get('status') || '';
  if (status && ![...STATUSES, ...Object.keys(STATUS_GROUPS), '진행 중'].includes(status)) invalid('진행 상태');
  const contactCoverage = enumValue(p.get('contactCoverage'), '연락 채널', ['', 'email', 'present', 'missing'], '');
  const priority = enumValue(p.get('priority'), '우선 연락', ['', 'high'], '');
  const organizerCategory = categoryId(p.get('organizerCategoryId'), 'organizer', true);
  const eventCategory = categoryId(p.get('eventCategoryId'), 'event', true);
  // An event format matches a customer through its sales record or its past events alike.
  const filterHistoryType = Boolean(eventCategory);
  const due = p.get('due') === '1';
  const mail = enumValue(p.get('mail'), '메일 상태', ['', 'reply', 'scheduled', 'attention'], '');
  const page = Math.max(0, Math.min(10000, Number.parseInt(p.get('page'), 10) || 0));
  const limit = Math.max(1, Math.min(100, Number.parseInt(p.get('limit'), 10) || 30));
  const sort = enumValue(p.get('sort'), '정렬', ['', 'next', 'sent', 'name', 'created'], '');
  const find = text(p.get('q'), '검색어', 180);
  const today = kstToday();

  const opportunities = ['o.customer_id = c.id'];
  const params = [];
  if (status === '진행 중') {
    opportunities.push(`o.status IN (${placeholders(IN_PROGRESS.length)})`);
    params.push(...IN_PROGRESS);
  } else if (STATUS_GROUPS[status] && !STATUSES.includes(status)) {
    opportunities.push(`o.status IN (${placeholders(STATUS_GROUPS[status].length)})`);
    params.push(...STATUS_GROUPS[status]);
  } else if (status === '재문의') {
    opportunities.push("(o.status = '재문의' OR o.lead_type = '재문의')");
  } else if (status) {
    opportunities.push('o.status = ?');
    params.push(status);
  }
  if (due) {
    opportunities.push(`o.next_contact_date <> '' AND o.next_contact_date <= ? AND o.status NOT IN ${CLOSED_SQL}`);
    params.push(today);
  }
  if (priority) opportunities.push("o.priority = '높음'");
  if (mail === 'reply') {
    opportunities.push(`EXISTS(SELECT 1 FROM sales_outreach_replies r JOIN sales_outreach_jobs j ON j.id=r.job_id
      WHERE j.opportunity_id=o.id AND j.mode='campaign' AND r.kind='reply' AND r.handled_at='')`);
  } else if (mail === 'scheduled') {
    opportunities.push("EXISTS(SELECT 1 FROM sales_outreach_jobs j WHERE j.opportunity_id=o.id AND j.mode='campaign' AND j.status IN ('scheduled','sending'))");
  } else if (mail === 'attention') {
    opportunities.push(`EXISTS(SELECT 1 FROM sales_outreach_jobs j WHERE j.opportunity_id=o.id AND j.mode='campaign' AND ${OUTREACH_ATTENTION_SQL})`);
  }

  const filters = [];
  let historyJoin = '';
  if (filterHistoryType) {
    const match = categoryCondition('past.event_category_id', 'event', eventCategory, params);
    historyJoin = `LEFT JOIN sales_event_history history ON history.id = (
      SELECT past.id FROM sales_event_history past WHERE past.customer_id = c.id AND ${match}
      ORDER BY past.occurred_on DESC, past.id LIMIT 1
    )`;
    const planned = categoryCondition('typed.event_category_id', 'event', eventCategory, params);
    filters.push(`(history.id IS NOT NULL OR EXISTS (SELECT 1 FROM sales_opportunities typed WHERE typed.customer_id = c.id AND ${planned}))`);
  }
  if (type) {
    filters.push('c.type = ?');
    params.push(type);
  }
  if (contactCoverage === 'email') {
    // Mail first: a business address on the customer itself or among its saved channels.
    filters.push(`(TRIM(c.email) <> '' OR EXISTS (
      SELECT 1 FROM sales_contact_channels channel WHERE channel.customer_id = c.id AND channel.channel = 'email'
    ))`);
  } else if (contactCoverage) {
    const hasContact = `(c.email <> '' OR c.phone <> '' OR c.contact_url <> '' OR EXISTS (
      SELECT 1 FROM sales_contact_channels channel WHERE channel.customer_id = c.id
    ))`;
    filters.push(contactCoverage === 'present' ? hasContact : `NOT ${hasContact}`);
  }
  if (organizerCategory) {
    filters.push(categoryCondition('c.organizer_category_id', 'organizer', organizerCategory, params));
  }
  if (['미접촉', '미발송'].includes(status) && !due && !priority && !mail) {
    filters.push('(op.id IS NOT NULL OR NOT EXISTS (SELECT 1 FROM sales_opportunities other WHERE other.customer_id = c.id))');
  } else if (status || due || priority || mail) {
    filters.push('op.id IS NOT NULL');
  }
  if (find) {
    const escaped = `%${find.replace(/[\\%_]/g, '\\$&')}%`;
    const columns = ['c.name', 'c.parent_organization', 'c.organization_unit', 'c.category', 'c.region', 'c.email', 'c.phone', 'c.contact_name', 'c.representative_event'];
    const contactColumns = ['contact.value', 'contact.normalized_value', 'contact.department', 'contact.contact_name', 'contact.contact_role'];
    const match = column => {
      params.push(escaped);
      return `${column} LIKE ? ESCAPE '\\'`;
    };
    filters.push(`(${columns.map(match).join(' OR ')} OR EXISTS (
      SELECT 1 FROM sales_opportunities searched WHERE searched.customer_id = c.id
      AND (${match('searched.title')} OR ${match('searched.event_type')})
    ) OR EXISTS (
      SELECT 1 FROM sales_event_history searched WHERE searched.customer_id = c.id AND ${match('searched.title')}
    ) OR EXISTS (
      SELECT 1 FROM sales_contact_channels contact WHERE contact.customer_id = c.id
      AND (${contactColumns.map(match).join(' OR ')})
    ))`);
  }

  const from = `FROM sales_customers c
    LEFT JOIN sales_opportunities op ON op.id = (
      SELECT o.id FROM sales_opportunities o WHERE ${opportunities.join(' AND ')}
      ORDER BY CASE WHEN o.status IN ${CLOSED_SQL} THEN 1 ELSE 0 END,
        CASE WHEN o.next_contact_date = '' THEN 1 ELSE 0 END, o.next_contact_date, o.updated_at DESC, o.id
      LIMIT 1
    ) ${historyJoin}${sort === 'sent' ? ` LEFT JOIN (SELECT customer_id, MAX(sent_at) AS last_sent FROM sales_outreach_jobs
      WHERE mode = 'campaign' AND status = 'sent' GROUP BY customer_id) sent ON sent.customer_id = c.id` : ''} ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}`;
  const nextFirst = `CASE WHEN COALESCE(op.next_contact_date, '') = '' THEN 1 ELSE 0 END, op.next_contact_date`;
  const order = {
    '': `CASE op.priority WHEN '높음' THEN 0 WHEN '낮음' THEN 2 ELSE 1 END, ${nextFirst}, c.name COLLATE NOCASE`,
    next: `${nextFirst}, c.name COLLATE NOCASE`,
    sent: `CASE WHEN sent.last_sent IS NULL THEN 1 ELSE 0 END, sent.last_sent DESC, c.name COLLATE NOCASE`,
    name: 'c.name COLLATE NOCASE',
    created: 'c.created_at DESC',
  }[sort];
  const projection = filterHistoryType ? `${listOpportunityProjection}, ${listEventProjection}` : listOpportunityProjection;

  const stageCase = `CASE ${Object.entries(STATUS_GROUPS).map(([group, list]) =>
    `WHEN o.status IN (${list.map(value => `'${value}'`).join(',')}) THEN '${group}'`).join(' ')} END`;
  const [items, total, typeCounts, statusCounts, summary, mailToday, groupCounts] = await Promise.all([
    db.prepare(`SELECT c.*, ${projection} ${from}
      ORDER BY ${order}, c.id LIMIT ? OFFSET ?`).bind(...params, limit, page * limit).all(),
    db.prepare(`SELECT COUNT(*) AS n ${from}`).bind(...params).first(),
    db.prepare('SELECT type, COUNT(*) AS n FROM sales_customers GROUP BY type').all(),
    db.prepare('SELECT status, COUNT(DISTINCT customer_id) AS n FROM sales_opportunities GROUP BY status').all(),
    db.prepare(`SELECT
      (SELECT COUNT(*) FROM sales_customers c WHERE NOT EXISTS (SELECT 1 FROM sales_opportunities o WHERE o.customer_id = c.id)) AS without_opportunity,
      (SELECT COUNT(DISTINCT customer_id) FROM sales_opportunities WHERE status IN (${placeholders(IN_PROGRESS.length)})) AS in_progress,
      (SELECT COUNT(DISTINCT customer_id) FROM sales_opportunities WHERE next_contact_date <> '' AND next_contact_date <= ? AND status NOT IN ${CLOSED_SQL}) AS due,
      (SELECT COUNT(DISTINCT customer_id) FROM sales_opportunities WHERE status = '재문의' OR lead_type = '재문의') AS reinquiries`).bind(...IN_PROGRESS, today).first(),
    outreachToday(env).catch((error) => {
      if (/no such (?:table|column)/i.test(String(error?.message))) return null;
      throw error;
    }),
    // Each customer counts once, at the stage of its current sales record (open ones first, newest first).
    db.prepare(`SELECT stage, COUNT(*) AS n FROM (SELECT (SELECT ${stageCase} FROM sales_opportunities o WHERE o.customer_id = c.id
      ORDER BY CASE WHEN o.status IN ${CLOSED_SQL} THEN 1 ELSE 0 END, o.updated_at DESC, o.id LIMIT 1) AS stage
      FROM sales_customers c) WHERE stage IS NOT NULL GROUP BY stage`).all()
  ]);
  const byType = Object.fromEntries((typeCounts.results || []).map(({ type, n }) => [type, n]));
  const byStatus = Object.fromEntries(STATUSES.map(status => [status, 0]));
  for (const row of statusCounts.results || []) byStatus[row.status] = row.n;
  byStatus['미접촉'] += summary.without_opportunity;
  byStatus['재문의'] = summary.reinquiries;
  const byGroup = Object.fromEntries(Object.keys(STATUS_GROUPS).map(group => [group, 0]));
  for (const row of groupCounts.results || []) byGroup[row.stage] = row.n;
  byGroup['미발송'] += summary.without_opportunity;
  const agency = byType.agency || 0;
  const direct = byType.direct || 0;
  return json({
    ok: true,
    items: (items.results || []).map(customerView),
    total: total.n,
    page,
    limit,
    counts: { customers: agency + direct, agency, direct, due: summary.due, inProgress: summary.in_progress, byStatus, byGroup },
    mailToday,
    statuses: STATUSES,
    statusGroups: STATUS_GROUPS,
    customerTypes: CUSTOMER_TYPES,
    priorityOptions: PRIORITIES,
    venueOptions: VENUES,
    leadTypes: LEAD_TYPES
  });
}

// Mail state for the detail view. Missing outreach tables (before their migration) leave it empty.
async function outreachForDetail(env, customer, contacts) {
  const addresses = [customer.email, ...contacts.filter(row => row.channel === 'email').map(row => row.normalized_value)];
  try {
    return await customerOutreach(env, customer.id, addresses);
  } catch (error) {
    if (/no such (?:table|column)/i.test(String(error?.message))) return null;
    throw error;
  }
}

// The follow-up table arrives with a separate migration; until then the detail view simply has none.
async function followupRows(db, customerId) {
  try {
    const result = await db.prepare(`SELECT f.id, f.opportunity_id, f.step, f.delay_days, f.status, f.cancel_reason,
      j.scheduled_at, j.sent_at FROM sales_outreach_followups f LEFT JOIN sales_outreach_jobs j ON j.id = f.job_id
      WHERE f.customer_id = ? ORDER BY f.opportunity_id, f.step`).bind(customerId).all();
    return (result.results || []).map(row => ({
      id: row.id, opportunityId: row.opportunity_id, step: row.step, delayDays: row.delay_days, status: row.status,
      cancelReason: row.cancel_reason, scheduledAt: row.scheduled_at || '', sentAt: row.sent_at || ''
    }));
  } catch (error) {
    if (/no such (?:table|column)/i.test(error?.message || '')) return [];
    throw error;
  }
}

async function customerDetail(env, customerId) {
  const db = env.DB;
  const customer = customerView(await findRow(db, 'sales_customers', customerId));
  const [opportunities, activities, events, contacts, followups] = await Promise.all([
    db.prepare(`SELECT * FROM sales_opportunities WHERE customer_id = ?
      ORDER BY CASE WHEN status IN ${CLOSED_SQL} THEN 1 ELSE 0 END, updated_at DESC, id`).bind(customerId).all(),
    db.prepare('SELECT * FROM sales_activities WHERE customer_id = ? ORDER BY occurred_at DESC, id').bind(customerId).all(),
    db.prepare('SELECT * FROM sales_event_history WHERE customer_id = ? ORDER BY occurred_on DESC, id').bind(customerId).all(),
    db.prepare('SELECT * FROM sales_contact_channels WHERE customer_id = ? ORDER BY created_at desc, id').bind(customerId).all(),
    followupRows(db, customerId)
  ]);
  return json({
    ok: true, customer,
    opportunities: (opportunities.results || []).map(opportunityView),
    activities: (activities.results || []).map(activityView),
    events: (events.results || []).map(camelRow),
    contacts: (contacts.results || []).map(contactView),
    followups,
    outreach: await outreachForDetail(env, customer, contacts.results || [])
  });
}

async function writeContact(env, payload, time, contactId) {
  const db = env.DB;
  if (!contactId) {
    const customerId = id(payload.customerId, '고객 번호');
    await findRow(db, 'sales_customers', customerId);
    const newId = `SCL-${crypto.randomUUID()}`;
    const row = { id: newId, customer_id: customerId, ...contactInput(payload), created_at: time, updated_at: time };
    await insert(db, 'sales_contact_channels', row).run();
    await log(env, 'sales.contact.created', newId, 'admin', { customerId, channel: row.channel });
    return json({ ok: true, contact: contactView(row) }, 201);
  }
  const row = await findRow(db, 'sales_contact_channels', contactId);
  if (payload.customerId !== undefined && payload.customerId !== row.customer_id) invalid('고객 번호');
  const patch = contactInput({ ...contactView(row), ...payload });
  const updated = await updateRow(db, 'sales_contact_channels', row, patch, payload.expectedUpdatedAt);
  if (updated !== row) await log(env, 'sales.contact.updated', contactId, 'admin', { customerId: row.customer_id, channel: updated.channel });
  return json({ ok: true, contact: contactView(updated) });
}

async function writeCustomer(env, payload, time, customerId) {
  const db = env.DB;
  if (!customerId) {
    const newId = `SC-${crypto.randomUUID()}`;
    const row = { id: newId, ...customerInput(payload), created_at: time, updated_at: time };
    await insert(db, 'sales_customers', row).run();
    await log(env, 'sales.customer.created', newId, 'admin', { type: row.type });
    return json({ ok: true, customer: customerView(row) }, 201);
  }
  const row = await findRow(db, 'sales_customers', customerId);
  const patch = customerInput({ ...customerView(row), ...payload });
  if (row.email_permission && row.email.toLowerCase() !== patch.email.toLowerCase()) patch.email_permission = 0;
  const updated = await updateRow(db, 'sales_customers', row, patch, payload.expectedUpdatedAt);
  if (updated !== row) await log(env, 'sales.customer.updated', customerId, 'admin', {});
  return json({ ok: true, customer: customerView(updated) });
}

async function writeOpportunity(env, payload, time, opportunityId) {
  const db = env.DB;
  if (!opportunityId) {
    const customerId = id(payload.customerId, '고객 번호');
    await findRow(db, 'sales_customers', customerId);
    const fields = opportunityInput(payload);
    await checkReservationLinks(db, fields);
    const newId = `SO-${crypto.randomUUID()}`;
    const row = { id: newId, customer_id: customerId, ...fields, last_sent_at: '', send_state: '', created_at: time, updated_at: time };
    await insert(db, 'sales_opportunities', row).run();
    await log(env, 'sales.opportunity.created', newId, 'admin', { customerId, status: row.status });
    return json({ ok: true, opportunity: opportunityView(row) }, 201);
  }
  const row = await findRow(db, 'sales_opportunities', opportunityId);
  if (payload.customerId !== undefined && payload.customerId !== row.customer_id) invalid('고객 번호');
  const patch = opportunityInput({ ...opportunityView(row), ...payload });
  await checkReservationLinks(db, patch);
  const updated = await updateRow(db, 'sales_opportunities', row, patch, payload.expectedUpdatedAt);
  if (updated !== row) await log(env, 'sales.opportunity.updated', opportunityId, 'admin', { from: row.status, to: updated.status });
  if (FOLLOWUP_OPEN.includes(row.status) && !FOLLOWUP_OPEN.includes(updated.status)) {
    try {
      await db.batch(cancelFollowupStatements(db, { opportunityId, reason: 'OPPORTUNITY_PROGRESSED', time: updated.updated_at }));
    } catch (error) {
      if (!/no such (?:table|column)/i.test(error?.message || '')) throw error;
    }
    const current = await db.prepare('SELECT * FROM sales_opportunities WHERE id = ?').bind(opportunityId).first();
    return json({ ok: true, opportunity: opportunityView(current || updated) });
  }
  return json({ ok: true, opportunity: opportunityView(updated) });
}

async function writeEvent(env, payload, time, eventId) {
  const db = env.DB;
  if (!eventId) {
    const customerId = id(payload.customerId, '고객 번호');
    await findRow(db, 'sales_customers', customerId);
    const newId = `SE-${crypto.randomUUID()}`;
    const row = { id: newId, customer_id: customerId, ...eventInput(payload), created_at: time, updated_at: time };
    await insert(db, 'sales_event_history', row).run();
    await log(env, 'sales.event.created', newId, 'admin', { customerId });
    return json({ ok: true, event: camelRow(row) }, 201);
  }
  const row = await findRow(db, 'sales_event_history', eventId);
  if (payload.customerId !== undefined && payload.customerId !== row.customer_id) invalid('고객 번호');
  const patch = eventInput({ ...camelRow(row), ...payload });
  const updated = await updateRow(db, 'sales_event_history', row, patch, payload.expectedUpdatedAt);
  if (updated !== row) await log(env, 'sales.event.updated', eventId, 'admin', {});
  return json({ ok: true, event: camelRow(updated) });
}

async function writeActivity(env, payload, time) {
  const db = env.DB;
  const customerId = id(payload.customerId, '고객 번호');
  const opportunityId = optionalId(payload.opportunityId, '대관 기회 번호');
  await findRow(db, 'sales_customers', customerId);
  if (opportunityId && (await findRow(db, 'sales_opportunities', opportunityId)).customer_id !== customerId) invalid('대관 기회 번호');
  const newId = `SA-${crypto.randomUUID()}`;
  const row = { id: newId, customer_id: customerId, opportunity_id: opportunityId, ...activityInput(payload, time), created_at: time };
  await insert(db, 'sales_activities', row).run();
  await log(env, 'sales.activity.created', newId, 'admin', { customerId, opportunityId, channel: row.channel });
  return json({ ok: true, activity: activityView(row) }, 201);
}

function importArray(value, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) invalid(label);
  return value;
}

function matchesRepresentativeContact(customer, contact) {
  const { channel, normalized_value } = contact;
  const values = {
    email: [customer.email],
    phone: [customer.phone],
    form: [customer.contact_url],
    sns: [customer.contact_url],
    messenger: [customer.contact_url],
    web: [customer.contact_url, customer.website_url]
  }[channel] ?? [];
  return values.filter(Boolean).some(value => {
    try { return contactAddress(channel, value).normalized_value === normalized_value; }
    catch (error) {
      if (!(error instanceof InputError)) throw error;
      return false;
    }
  });
}

async function importCustomers(env, payload, time) {
  const db = env.DB;
  const records = payload.customers;
  if (!Array.isArray(records) || !records.length || records.length > 15) {
    throw new InputError('가져올 고객을 1~15곳으로 나눠 주세요.');
  }
  const sources = records.map(record => {
    const source = object(record);
    const customerId = id(source.id, '이관 고객 번호');
    if (!IMPORT_CUSTOMER_ID.test(customerId)) invalid('이관 고객 번호');
    return { source, customerId, contacts: importArray(source.contacts, '이관 연락 채널') };
  });
  const contactCustomerIds = sources.filter(({ contacts }) => contacts.length).map(({ customerId }) => customerId);
  const representatives = new Map();
  if (contactCustomerIds.length) {
    const { results = [] } = await db.prepare(`SELECT id, email, phone, contact_url, website_url FROM sales_customers
      WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(contactCustomerIds)).all();
    for (const row of results) representatives.set(row.id, row);
  }
  const operations = [];
  const seen = new Set();
  const inserted = { customers: 0, opportunities: 0, activities: 0 };
  function add(table, values, skip = false) {
    if (seen.size >= 60) throw new InputError('한 번에 최대 60개 기록을 가져올 수 있습니다.');
    if (seen.has(values.id)) throw new InputError('가져올 기록 번호가 중복됩니다.');
    seen.add(values.id);
    if (!skip) operations.push({ table, statement: insert(db, table, values, true) });
  }
  for (const { source, customerId, contacts } of sources) {
    const customer = customerInput(source);
    add('sales_customers', { id: customerId, ...customer, created_at: time, updated_at: time });
    if (source.contacts !== undefined) inserted.contacts = 0;
    const representative = representatives.get(customerId);
    for (const entry of contacts) {
      const data = object(entry);
      const contactId = id(data.id, '이관 연락 채널 번호');
      if (!contactId.startsWith(`${customerId}-`) || (data.customerId !== undefined && data.customerId !== customerId)) invalid('이관 연락 채널 번호');
      const contact = contactInput(data);
      const matchesRepresentative = Boolean(representative && matchesRepresentativeContact(representative, contact));
      add('sales_contact_channels', { id: contactId, customer_id: customerId, ...contact, created_at: time, updated_at: time }, matchesRepresentative);
    }
    const opportunityIds = new Set();
    for (const entry of importArray(source.opportunities, '이관 대관 기회')) {
      const data = object(entry);
      const opportunityId = id(data.id, '이관 대관 기회 번호');
      if (!opportunityId.startsWith(`${customerId}-`) || (data.customerId !== undefined && data.customerId !== customerId)) invalid('이관 대관 기회 번호');
      const values = opportunityInput(data);
      await checkReservationLinks(db, values);
      const last_sent_at = timestamp(data.lastSentAt, '기존 발송 일시');
      const send_state = text(data.sendState, '기존 발송 상태', 160);
      add('sales_opportunities', { id: opportunityId, customer_id: customerId, ...values, last_sent_at, send_state, created_at: time, updated_at: time });
      opportunityIds.add(opportunityId);
    }
    for (const entry of importArray(source.activities, '이관 연락 기록')) {
      const data = object(entry);
      const activityId = id(data.id, '이관 연락 기록 번호');
      const opportunityId = optionalId(data.opportunityId, '이관 대관 기회 번호');
      if (!activityId.startsWith(`${customerId}-`) || (data.customerId !== undefined && data.customerId !== customerId)) invalid('이관 연락 기록 번호');
      if (opportunityId && !opportunityIds.has(opportunityId) && (await findRow(db, 'sales_opportunities', opportunityId)).customer_id !== customerId) invalid('이관 대관 기회 번호');
      add('sales_activities', { id: activityId, customer_id: customerId, opportunity_id: opportunityId, ...activityInput(data, time), created_at: time });
    }
    for (const entry of importArray(source.events, '이관 행사 이력')) {
      const data = object(entry);
      const eventId = id(data.id, '이관 행사 이력 번호');
      if (!eventId.startsWith(`${customerId}-`) || (data.customerId !== undefined && data.customerId !== customerId)) invalid('이관 행사 이력 번호');
      add('sales_event_history', { id: eventId, customer_id: customerId, ...eventInput(data), created_at: time, updated_at: time });
    }
  }
  const results = await db.batch(operations.map(op => op.statement));
  const childCounts = { sales_event_history: 'events', sales_contact_channels: 'contacts' };
  for (const [index, result] of results.entries()) {
    const table = operations[index].table;
    const key = childCounts[table] ?? table.replace('sales_', '');
    inserted[key] = (inserted[key] ?? 0) + (result.meta?.changes ?? result.changes ?? 0);
  }
  await log(env, 'sales.imported', '', 'admin', { submitted: records.length, inserted });
  return json({ ok: true, submitted: records.length, inserted });
}

// The enclosing /api/admin handler owns the session and same-origin checks.
export async function salesCrmAdmin({ env, request, url, path, method }) {
  try {
    if (path === 'sales-crm' && method === 'GET') return await listCustomers(env, url);
    if (path === 'sales-crm/taxonomy' && method === 'GET') return await taxonomy(env.DB);
    const customerMatch = path.match(/^sales-crm\/customers\/([a-z0-9-]{1,64})$/i);
    if (customerMatch && method === 'GET') return await customerDetail(env, customerMatch[1]);
    const opportunityMatch = path.match(/^sales-crm\/opportunities\/([a-z0-9-]{1,64})$/i);
    const eventMatch = path.match(/^sales-crm\/events\/([a-z0-9-]{1,64})$/i);
    const contactMatch = path.match(/^sales-crm\/contacts\/([a-z0-9-]{1,64})$/i);
    const incoming = method === 'POST' && ['sales-crm/customers', 'sales-crm/opportunities', 'sales-crm/activities', 'sales-crm/events', 'sales-crm/contacts', 'sales-crm/import'].includes(path);
    const updating = method === 'PATCH' && (customerMatch || opportunityMatch || eventMatch || contactMatch);
    if (!incoming && !updating) return err('지원하지 않는 고객·영업 요청입니다.', 404, 'CRM_ROUTE');
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) {
      return err('JSON 형식으로 요청해 주세요.', 415, 'CRM_CONTENT_TYPE');
    }
    let payload;
    try { payload = object(await readJson(request, path === 'sales-crm/import' ? 240 * 1024 : 64 * 1024)); }
    catch (error) { throw new InputError(error.message); }
    const time = new Date().toISOString();
    if (customerMatch || path === 'sales-crm/customers') return await writeCustomer(env, payload, time, customerMatch?.[1]);
    if (opportunityMatch || path === 'sales-crm/opportunities') return await writeOpportunity(env, payload, time, opportunityMatch?.[1]);
    if (eventMatch || path === 'sales-crm/events') return await writeEvent(env, payload, time, eventMatch?.[1]);
    if (contactMatch || path === 'sales-crm/contacts') return await writeContact(env, payload, time, contactMatch?.[1]);
    if (path === 'sales-crm/activities') return await writeActivity(env, payload, time);
    return await importCustomers(env, payload, time);
  } catch (error) {
    if (error instanceof InputError) return err(error.message, error.status, error.code);
    if (/UNIQUE constraint failed: sales_contact_channels\.customer_id, sales_contact_channels\.channel, sales_contact_channels\.normalized_value/i.test(error?.message || '')) {
      return err('이 고객에게 같은 연락 채널이 이미 있습니다.', 409, 'CRM_CONTACT_DUPLICATE');
    }
    if (/no such table: sales_|(?:no such column|has no column named):?.*\b(?:organizer_category_id|event_category_id|parent_organization)\b/i.test(error?.message || '')) {
      return err('고객·영업 데이터베이스를 준비 중입니다. 관리자에게 문의해 주세요.', 503, 'CRM_SCHEMA_REQUIRED');
    }
    throw error;
  }
}
