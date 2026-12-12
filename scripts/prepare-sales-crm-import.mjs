import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SEOUL_OFFSET = '+09:00';
const DAY_MS = 86400000;
const SHEETS_EPOCH = Date.UTC(1899, 11, 30);
const AGENCY_ID = /^MS-\d+$/;
const statuses = new Set([
  '미접촉', '연락 완료', '회신', '답사 협의', '답사 완료', '견적 발송',
  '예약 확정', '행사 완료', '재문의', '보류', '종료'
]);

const venueByLabel = new Map([
  ['', '미정'], ['미정', '미정'], ['1호점', '건대 1호점'], ['2호점', '건대 2호점'],
  ['1·2호점', '건대 1·2호점'], ['건대 1호점', '건대 1호점'],
  ['건대 2호점', '건대 2호점'], ['건대 1·2호점', '건대 1·2호점']
]);

const channelByLabel = new Map([
  ['업무 이메일', 'email'], ['메일', 'email'], ['이메일', 'email'],
  ['대표·업무 전화', 'phone'], ['업무 전화', 'phone'], ['전화', 'phone'],
  ['공식 문의폼', 'form'], ['공식 업무 문의', 'form'], ['제휴 문의폼', 'form'],
  ['문자', 'sms'], ['카카오톡', 'kakao'], ['미팅', 'meeting'], ['답사', 'meeting']
]);

const activityColumns = [
  { field: '첫 연락일', suffix: 'first-contact', direction: 'outbound', note: '첫 연락' },
  { field: '회신일', suffix: 'reply', direction: 'inbound', note: '회신' },
  { field: '답사일', suffix: 'visit', direction: 'internal', channel: 'meeting', note: '현장 답사' },
  { field: '견적 발송일', suffix: 'quote', direction: 'outbound', note: '견적 발송' },
  { field: '예약일', suffix: 'booking', direction: 'internal', channel: 'note', note: '예약' },
  { field: '재문의일', suffix: 'inquiry', direction: 'inbound', note: '재문의' }
];

function text(value) {
  return String(value ?? '').trim();
}

function required(value, field, id) {
  const result = text(value);
  if (!result) throw new Error(`${id}의 ${field} 값이 없습니다.`);
  return result;
}

function mailText(value, field, id) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${id}의 ${field} 값이 없습니다.`);
  return value;
}

function indexRows(rows, label, columns) {
  if (!Array.isArray(rows) || !Array.isArray(rows[0])) throw new Error(`${label} 행을 찾을 수 없습니다.`);
  const headers = rows[0].map(text);
  for (const column of columns) {
    if (headers.filter(header => header === column).length !== 1) {
      throw new Error(`${label}에 ${column} 열이 하나 있어야 합니다.`);
    }
  }
  const indexed = new Map();
  for (const row of rows.slice(1)) {
    if (row.every(value => !text(value))) continue;
    const record = Object.fromEntries(headers.flatMap((header, index) => header ? [[header, row[index]]] : []));
    const id = text(record['업체 ID']);
    if (!AGENCY_ID.test(id)) throw new Error(`${label}에 유효한 업체 ID가 없는 행이 있습니다.`);
    if (indexed.has(id)) throw new Error(`${label}에서 ${id} 업체 ID가 중복되었습니다.`);
    indexed.set(id, record);
  }
  return indexed;
}

function exactCoverage(primary, secondary, label) {
  if (primary.size !== secondary.size || [...primary.keys()].some(id => !secondary.has(id))) {
    throw new Error(`대행사 목록과 ${label}의 업체 ID가 일치하지 않습니다.`);
  }
}

function url(value, field, id) {
  const raw = text(value);
  if (!raw) return '';
  const matched = /^=\s*HYPERLINK\(\s*"((?:[^"]|"")+)"/i.exec(raw);
  const link = matched ? matched[1].replaceAll('""', '"') : raw;
  let parsed;
  try {
    parsed = new URL(link);
  } catch {
    throw new Error(`${id}의 ${field} URL을 확인해 주세요.`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error(`${id}의 ${field} URL을 확인해 주세요.`);
  }
  return link;
}

function calendarDate(value, field, id) {
  if (value == null || value === '') return '';
  const date = typeof value === 'number' && Number.isFinite(value)
    ? new Date(SHEETS_EPOCH + Math.floor(value) * DAY_MS).toISOString().slice(0, 10)
    : text(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(`${date}T00:00:00Z`).toJSON()?.slice(0, 10) !== date) {
    throw new Error(`${id}의 ${field} 날짜를 확인해 주세요.`);
  }
  return date;
}

function localTimestamp(value, field, id) {
  if (value == null || value === '') return '';
  if (typeof value === 'number') {
    const date = new Date(SHEETS_EPOCH + Math.round(value * DAY_MS));
    return `${date.toISOString().slice(0, 23)}${SEOUL_OFFSET}`;
  }
  const raw = text(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return `${calendarDate(raw, field, id)}T00:00:00${SEOUL_OFFSET}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(raw) || !Number.isFinite(Date.parse(raw))) {
    throw new Error(`${id}의 ${field} 시각을 확인해 주세요.`);
  }
  return raw;
}

function sameWhenPresent(primary, secondary, field, id) {
  if (primary && secondary && primary !== secondary) {
    throw new Error(`${id}의 ${field} 값이 시트별로 다릅니다.`);
  }
  return primary || secondary;
}

function noteLines(fields) {
  return fields.flatMap(([label, value]) => text(value) ? [`${label} · ${text(value)}`] : []).join('\n');
}

function contactPermission(value, id) {
  if (value === true) return true;
  if (value === false || value == null || value === '') return false;
  throw new Error(`${id}의 메일 수신 근거 값이 체크박스가 아닙니다.`);
}

export function prepareSalesCrmImport(snapshot) {
  if (snapshot.timeZone !== 'Asia/Seoul') throw new Error('원본 시트 시간대는 Asia/Seoul이어야 합니다.');
  const directory = indexRows(snapshot.directory, '대행사 목록', ['대행사', '추천 지점', '업체 ID']);
  const tracker = indexRows(snapshot.tracker, '컨택 관리', ['대행사', '진행 상태', '업체 ID']);
  const drafts = indexRows(snapshot.drafts, '1차 연락 메일', ['대행사', '메일 제목', '메일 본문', '업체 ID']);
  exactCoverage(directory, tracker, '컨택 관리');
  exactCoverage(directory, drafts, '메일 초안');
  if (!directory.size) throw new Error('가져올 대행사가 없습니다.');

  const customers = [...directory].map(([id, row]) => {
    const follow = tracker.get(id);
    const draft = drafts.get(id);
    const name = required(row['대행사'], '대행사명', id);
    sameWhenPresent(name, text(follow['대행사']), '대행사명', id);
    sameWhenPresent(name, text(draft['대행사']), '대행사명', id);
    const branch = sameWhenPresent(text(row['추천 지점']), text(follow['추천 지점']), '추천 지점', id);
    const venue = venueByLabel.get(branch);
    if (!venue) throw new Error(`${id}의 추천 지점 값이 정의되지 않았습니다.`);
    const contactUrl = sameWhenPresent(url(row['업무 문의 URL'], '업무 문의', id),
      url(draft['공식 문의 페이지'], '공식 문의', id), '공식 문의 URL', id);
    const workEmail = sameWhenPresent(text(row['공개 업무 이메일']), text(draft['공개 업무 이메일']), '업무 이메일', id);
    const workPhone = sameWhenPresent(text(row['공개 업무 전화']), text(draft['공개 업무 전화']), '업무 전화', id);
    const eventSource = url(row['대표 실적 URL'], '대표 실적', id);
    const eventDate = calendarDate(row['행사 시기'], '대표 행사 시기', id);
    const opportunityId = `${id}-first`;
    const channelLabel = text(follow['연락 채널']);
    const channel = channelByLabel.get(channelLabel) ?? 'other';
    const activities = activityColumns.flatMap(activity => {
      const date = follow[activity.field];
      if (date == null || date === '') return [];
      return [{
        id: `${id}-initial-${activity.suffix}`, customerId: id, opportunityId,
        direction: activity.direction, channel: activity.channel ?? channel,
        note: `${activity.note} · 기존 컨택 관리 시트 이관${channelLabel ? ` · ${channelLabel}` : ''}`,
        at: localTimestamp(date, activity.field, id)
      }];
    });
    const sourceChannel = text(draft['권장 채널']) || text(row['첫 연락 채널']);
    const nextEvent = follow['다음 행사 시기'];
    const hasDay = typeof nextEvent === 'number' || /^\d{4}-\d{2}-\d{2}$/.test(text(nextEvent));
    const status = required(follow['진행 상태'], '진행 상태', id);
    if (!statuses.has(status)) throw new Error(`${id}의 진행 상태 값이 정의되지 않았습니다.`);
    return {
      id, type: 'agency', name, category: text(row['주력 분야']), region: text(row['소재지']),
      websiteUrl: url(row['공식 홈페이지 URL'], '홈페이지', id), contactUrl, email: workEmail, phone: workPhone,
      contactRole: text(row['공개 담당 팀·직책·이름']), sourceUrl: eventSource,
      contactSourceUrl: url(row['연락처 보강 출처'], '연락처 보강 출처', id) || contactUrl,
      verifiedAt: calendarDate(row['확인일'], '확인일', id), representativeEvent: text(row['대표 행사']),
      representativeEventUrl: eventSource, representativeEventDate: eventDate,
      emailPermission: contactPermission(follow['메일 수신 근거 확인'], id),
      notes: noteLines([
        ['1차 연락 순번', row['1차 연락 순번']], ['권장 채널', sourceChannel],
        ['분야', ['기업·기관', '브랜드·팝업', '팬·문화'].filter(key => text(row[key]) === '해당').join(' · ')],
        ['대표 행사 지역·장소', row['행사 지역·장소']], ['수행 역할', row['수행 역할']],
        ['장소 섭외', row['장소 섭외']], ['추가·반복 실적', row['추가·반복 실적']],
        ['제안 포인트', row['제안 포인트']], ['비고', row['비고']],
        ['날짜·장소 근거', url(row['날짜·장소 보강 출처'], '날짜·장소 보강 출처', id)],
        ['추가 실적 근거', url(row['추가·반복 출처'], '추가·반복 출처', id)],
        ['장소 섭외 근거', url(row['장소 섭외 출처'], '장소 섭외 출처', id)]
      ]),
      opportunities: [{
        id: opportunityId, customerId: id, title: '행사 장소 후보 등록·답사 제안',
        eventType: text(row['주력 분야']), status,
        priority: text(row['1차 연락 순번']) ? '높음' : '보통', venue,
        eventDate: hasDay ? calendarDate(nextEvent, '다음 행사 시기', id) : '',
        nextContactDate: calendarDate(follow['다음 연락일'], '다음 연락일', id),
        nextAction: text(follow['다음 할 일']), owner: text(follow['내부 담당']),
        leadType: status === '재문의' || text(follow['재문의일']) ? '재문의' : '신규',
        subject: mailText(draft['메일 제목'], '메일 제목', id), body: mailText(draft['메일 본문'], '메일 본문', id),
        notes: noteLines([['대화·제휴 메모', follow['대화·제휴 메모']], ['다음 행사 시기', hasDay ? '' : nextEvent]]),
        lastSentAt: localTimestamp(draft['발송일시'], '발송일시', id), sendState: text(draft['발송 상태'])
      }],
      activities
    };
  });
  return { customers };
}

// An input snapshot has {timeZone, directory, tracker, drafts}. Each array includes its original
// headers as row 1 and uses Sheets FORMULA rendering so HYPERLINK destinations are retained.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    process.stdout.write(`${JSON.stringify(prepareSalesCrmImport(input))}\n`);
  } catch (error) {
    process.stderr.write(`이관 자료 오류 · ${error.message}\n`);
    process.exitCode = 1;
  }
}
