// 단체 행사 담당자 안내 (/group/) — 2026-12-12
//
// 기업·기관·학교·동아리·팬클럽·커뮤니티 담당자께 메일·공간 제안서와 함께 보내는 한 장짜리 안내 화면입니다.
// 화면은 tools/seo-pages/build.mjs 가 만듭니다 (node tools/seo-pages/build.mjs).
//   · 요금·옵션·환불·인원 숫자는 assets/js/data/pricing-gundae.js, 공간 숫자는 spaces.js,
//     출장뷔페는 catering.js, 케이터링은 reception-quote.js, 칵테일은 cocktail-calc.js 에서 읽습니다.
//   · 인원별 요금표에 보여 줄 달은 아래 MONTHS 에서 고릅니다. 1일 대관(종일 대관) 금액이 정해진 달만 넣을 수 있습니다.
//   · 사례는 주최 측 이름 없이 행사 종류로만 적습니다. 열린 행사 이름과 날짜는 /events/ 화면에서만 보여 줍니다.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { univBand, UNIV_BANDS } from '../univ/band.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = p => readFileSync(path.join(ROOT, p), 'utf8');

export const GROUP = {
  path: '/group/',
  updated: '2027-01-02',
  title: '단체 행사 담당자 안내 | 50~500명 행사장 메가스팟 건대 1·2호점',
  og: '메가스팟 단체 행사 담당자 안내 — 공간·요금·식음료·결제를 한 장에',
  desc: '기업·기관·학교·동아리·팬클럽·커뮤니티 행사 담당자를 위한 한 장 안내. 건대입구 190평·400평 직영 홀(최대 500명)의 인원별 요금, 포함 장비, 출장뷔페, 결제·증빙·환불, 진행 순서, 주차를 정리했고 견적 확인·답사 신청·문의를 바로 할 수 있습니다.',
  keywords: '단체 행사 장소, 기업 행사 대관, 기관 행사장, 송년회 장소, 워크숍 장소, 총회 장소, 대학 행사 대관, 동아리 행사 장소, 팬미팅 장소, 소셜링 파티 장소, 100명 행사장, 200명 행사장, 300명 행사장, 500명 행사장, 건대 대관, 건대입구 행사장, 메가스팟, 메가스팟 건대, MEGASPOT',
  card: '기업·기관·학교·동아리·팬클럽 담당자가 공간·요금·식음료·결제·진행 순서를 한 화면에서 확인하고 바로 문의하는 안내'
};

// 인원별 요금표에 싣는 달 [연-월, 탭 이름, 한 줄 설명]
export const MONTHS = [
  ['2027-01', '2027년 1월', '신년회·시무식·워크숍이 많은 달 · 성수기 요금'],
  ['2027-02', '2027년 2월', '졸업·새 학기·정기 모임이 많은 달 · 평소 요금']
];
export const HEADS = [100, 150, 200, 300, 500];
const REF = '2027-02';   // 본문 예시 금액의 기준 달 (평소 요금)

const KINDS = [
  { id: 'day', label: '낮 대관', time: '10–17시', sub: '7시간', fit: '세미나·교육·총회·낮 정모처럼 낮에 여는 행사' },
  { id: 'eve', label: '저녁 대관', time: '17–24시 중 4시간', sub: '4시간', fit: '송년회·네트워킹·강연처럼 저녁에 여는 행사' },
  { id: 'night', label: '올나잇', time: '18시–다음 날 07시', sub: '13시간', fit: '밤샘 파티, 종강총회와 뒤풀이, 새해맞이 행사' },
  { id: 'full', label: '1일 대관', time: '하루 종일', sub: '00–24시', fit: '설치부터 행사, 철수까지 하루를 다 쓰는 팬미팅·팝업·컨퍼런스' }
];

function foodData() {
  const c = { window: {} }; vm.runInNewContext(read('assets/js/data/catering.js'), c);
  const C = c.window.MEGASPOT_CATERING; if (!C) throw new Error('출장뷔페 자료(assets/js/data/catering.js)를 읽지 못했습니다');
  const r = { window: {} }; vm.runInNewContext(read('assets/js/data/reception-quote.js'), r);
  const R = r.window.MEGASPOT_RECEPTION_QUOTE; if (!R || !R.courses || !R.courses.length) throw new Error('케이터링 자료(assets/js/data/reception-quote.js)를 읽지 못했습니다');
  const m = read('assets/js/cocktail-calc.js').match(/var prices=\{100:(\d+),200:(\d+),300:(\d+),400:(\d+)\}/), b = read('assets/js/cocktail-calc.js').match(/var bartenderFee=(\d+)/);
  if (!m || !b) throw new Error('칵테일 가격(assets/js/cocktail-calc.js)을 읽지 못했습니다');
  const course = id => { const x = C.courses.find(v => v.id === id); if (!x || !x.price) throw new Error('출장뷔페 코스 없음: ' + id); return x; };
  const party = C.courses.filter(x => /^party/.test(x.id)).map(x => x.price);
  return { C, course, partyFrom: Math.min(...party), rc: R.courses.map(x => x.price), cocktail: m.slice(1).map(Number), bartender: Number(b[1]), bbqFrom: Math.min(...C.bbq.rows.map(x => x.price)), bbqHalf: C.bbq.rows[0] };
}

// 화면에 그리는 배치 그림 (스크린은 위쪽)
function layoutSvg(kind) {
  const ink = '#262B2E', cobalt = '#1F53D5', soft = '#C9D6F6', out = [];
  out.push(`<rect x="62" y="9" width="76" height="5" rx="2" fill="${cobalt}"/>`);
  if (kind === 'theater') {
    for (let r = 0; r < 6; r++) for (let i = 0; i < 14; i++) { const x = 22 + i * 11 + (i >= 7 ? 8 : 0); out.push(`<rect x="${x}" y="${30 + r * 13}" width="7" height="6" rx="1.5" fill="${ink}"/>`); }
  } else if (kind === 'class') {
    for (let r = 0; r < 4; r++) for (let t = 0; t < 4; t++) { const x = 20 + t * 42 + (t >= 2 ? 6 : 0), y = 30 + r * 21; out.push(`<rect x="${x}" y="${y}" width="34" height="6" rx="1.5" fill="${soft}"/>`); for (let i = 0; i < 3; i++) out.push(`<rect x="${x + 3 + i * 10.5}" y="${y + 9}" width="7" height="5" rx="1.5" fill="${ink}"/>`); }
  } else if (kind === 'banquet') {
    for (let t = 0; t < 4; t++) { const x = 30 + t * 44; out.push(`<rect x="${x}" y="30" width="10" height="76" rx="2" fill="${soft}"/>`); for (let i = 0; i < 6; i++) { out.push(`<rect x="${x - 8}" y="${33 + i * 12.4}" width="5" height="7" rx="1.5" fill="${ink}"/>`); out.push(`<rect x="${x + 13}" y="${33 + i * 12.4}" width="5" height="7" rx="1.5" fill="${ink}"/>`); } }
  } else {
    const pts = [[34, 42], [70, 34], [108, 44], [146, 36], [174, 52], [50, 74], [88, 70], [126, 78], [160, 84], [34, 100], [74, 102], [110, 104]];
    for (const [x, y] of pts) { out.push(`<circle cx="${x}" cy="${y}" r="7" fill="${soft}"/>`); for (const [dx, dy] of [[-11, -3], [10, -6], [3, 11]]) out.push(`<circle cx="${x + dx}" cy="${y + dy}" r="2.6" fill="${ink}"/>`); }
    out.push(`<rect x="150" y="100" width="36" height="7" rx="2" fill="${cobalt}" opacity=".55"/>`);
  }
  return `<svg viewBox="0 0 200 120" role="img" aria-hidden="true" focusable="false">${out.join('')}</svg>`;
}

export function groupPage(c, h) {
  const { esc, man, won, SITE } = h, P = c.P, g1 = c.g1, g2 = c.g2, PLACE = c.place, F = foodData();
  const TOUR1 = c.tour['megaspot-gundae'], TOUR2 = c.tour['megaspot-gundae-2'];
  const url = SITE + GROUP.path, KAKAO = 'https://pf.kakao.com/_LnxbmX/chat', MAIL = 'spaceblank0100@gmail.com';
  const num = n => Number(n).toLocaleString('ko-KR');

  // ---------- 요금 계산 (요금표 자료에서) ----------
  const COLS = P.cols.map(x => x.id);
  const colName = { wd: '월–목', fri: '금', sat: '토', sun: '일' }, colLong = { wd: '평일(월–목)', fri: '금요일', sat: '토요일', sun: '일요일' };
  const pkgOf = id => { const p = P.packages.find(x => x.id === id); if (!p) throw new Error('패키지 없음: ' + id); return p; };
  const typeOf = (ym, col) => { const pm = P.peak.months[ym]; if (!pm) { if (P.peak.periods.some(x => x.from.slice(0, 7) <= ym && ym <= x.to.slice(0, 7))) throw new Error(ym + ': 성수기 기간인데 달 전체 요금 구분이 없습니다'); return null; } const t = P.peak.types[pm[col]]; if (!t) throw new Error(ym + ' ' + col + ': 성수기 요금 구분이 없습니다'); return t; };
  const base = (ym, col, kind) => {
    const t = typeOf(ym, col);
    if (kind === 'day') return t ? t.pkg.day : pkgOf('day').price[col];
    if (kind === 'night') return t ? t.pkg.allnight : pkgOf('allnight').price[col];
    if (kind === 'eve') return (t ? t.hourly.evening : P.hourly[col].evening) * 4 + (t ? t.surcharge : P.surcharge.amount);
    const f = P.fullDayOffer.prices[ym]; if (!f || !f[col]) throw new Error(ym + ': 1일 대관 금액이 요금표에 없습니다. MONTHS 를 고쳐 주세요'); return f[col];
  };
  const total = (ym, col, kind, n) => base(ym, col, kind) + Math.max(0, n - P.people.base) * P.people.extra;
  const per = (sum, n) => { const v = sum / n; return Number.isInteger(v) ? won(v) : '약 ' + won(Math.round(v / 100) * 100); };
  const ex = (col, kind, n, ym = REF) => { const sum = total(ym, col, kind, n); return { sum, man: man(sum), per: per(sum, n) }; };
  const refLabel = MONTHS.find(m => m[0] === REF)[1].replace(/^\d+년 /, '');   // '2월'
  const opt = id => { const o = P.options.find(x => x.id === id); if (!o) throw new Error('옵션 없음: ' + id); return o; };
  const refundLine = P.refund.filter(r => !/2시간/.test(r.k)).map(r => `${r.k.replace('이용일 ', '').replace(' 이상 전', ' 전까지')} ${r.rate ? Math.round(r.rate * 100) + '%' : '환불 없음'}`).join(' · ');
  const fromMan = ex('wd', 'day', 100).man;

  // ---------- 식음료 숫자 ----------
  const buffetMin = F.course('basic').price, buffetMax = F.course('signature').price, classic = F.course('classic');
  const buffet100 = Math.round((classic.price * 100 + F.C.delivery.fee) * (1 + F.C.vat));
  const dinner = ex('wd', 'eve', 100), dinnerAll = dinner.sum + buffet100;

  // ---------- 한눈에 보기 ----------
  const glance = [
    ['공간', `건대 1호점 ${g1.area.pyeong}평 · 최대 ${g1.capacity.max}명<br>건대 2호점 ${g2.area.pyeong}평 · 최대 ${g2.capacity.max}명 <span class="gp-sub">같은 층에 나란히 있는 직영 홀 두 곳</span>`, '#halls', '공간 1호점 2호점 면적 평수 규모 수용 인원 몇 명 최대'],
    ['위치', `${esc(PLACE.full)} <span class="gp-sub">${esc(PLACE.transit)} · 건물 주차 ${g1.parking.spaces}여 대(유료)</span>`, '#access', '위치 주소 지하철 건대입구역 교통 오시는 길 지도'],
    ['이용 시간', `새벽 ${c.open}부터 다음 날 ${c.close}까지 · ${c.minHours}시간 단위 <span class="gp-sub">조찬 모임부터 밤샘 행사까지, 준비·정리 시간을 포함해 잡습니다</span>`, '#price', '시간 이용 시간 새벽 밤샘 올나잇 조찬 몇 시'],
    ['대관 요금', `100명 평일 낮 대관 ${fromMan}부터 (${refLabel} 기준 · 부가세 포함) <span class="gp-sub">1·2호점 같은 요금 · 기준 ${P.people.base}명 포함, ${P.people.base + 1}명째부터 1명당 ${man(P.people.extra)}</span>`, '#price', '요금 가격 비용 얼마 대관료 금액 견적 인원별'],
    ['포함 장비', `200인치 레이저 빔프로젝터(2호점 2대) · 무선마이크 2대 · 4웨이 음향 · 테이블·의자 <span class="gp-sub">대관료에 들어 있어 따로 빌리지 않습니다</span>`, '#equip', '장비 시설 빔프로젝터 마이크 음향 스피커 테이블 의자 와이파이'],
    ['음식', `출장뷔페 1인 ${won(buffetMin)}부터 · 케이터링 · 칵테일 바 <span class="gp-sub">외부 음식·주류를 직접 가져오셔도 됩니다</span>`, '#food', '음식 식사 뷔페 출장뷔페 케이터링 다과 주류 술 칵테일 반입'],
    ['결제·증빙', `견적서 · 예약확정서 · 전자 계약서 · 세금계산서 <span class="gp-sub">법인 결제 가능 · 이용 보증금 ${man(P.deposit.amount)}은 이용 뒤 환급</span>`, '#pay', '결제 증빙 세금계산서 계약서 견적서 법인카드 법인 결제 보증금 예약금 잔금'],
    ['취소·환불', `${refundLine} <span class="gp-sub">결제 후 2시간 안에는 전액 환불</span>`, '#pay', '취소 환불 위약금 변경'],
    ['사전답사', `무료 · 홈페이지에서 날짜와 시간을 골라 신청 <span class="gp-sub">오시기 전에 <a class="read-more" href="${TOUR1}">1호점 3D</a> · <a class="read-more" href="${TOUR2}" target="_blank" rel="noopener">2호점 3D 공간투어</a>로 먼저 둘러볼 수 있습니다</span>`, '/visit/', '답사 사전답사 방문 미리 보기 투어 3D'],
    ['문의', `카카오톡 1:1 채팅 · 예약·견적 문의서 · 이메일 <a class="read-more" href="mailto:${MAIL}">${MAIL}</a> <span class="gp-sub">상담 평일 10:00–19:00 · 영업시간에는 보통 2시간 안에 첫 답을 드립니다</span>`, '#contact', '문의 연락처 카카오톡 이메일 상담 전화']
  ];
  const summaryText = [
    '[메가스팟 건대 1·2호점 — 단체 행사 안내 요약]',
    `· 공간: 1호점 ${g1.area.pyeong}평(최대 ${g1.capacity.max}명), 2호점 ${g2.area.pyeong}평(최대 ${g2.capacity.max}명) — 같은 층 직영 홀 두 곳`,
    `· 위치: ${PLACE.full} (${PLACE.transit}) · 건물 주차 ${g1.parking.spaces}여 대(유료)`,
    `· 이용 시간: 새벽 ${c.open}~다음 날 ${c.close}, ${c.minHours}시간 단위`,
    `· 대관 요금: 1·2호점 같은 요금, 기준 ${P.people.base}명 포함·${P.people.base + 1}명째부터 1명당 ${man(P.people.extra)}, 부가세 포함`,
    `  예) ${refLabel} 평일 낮 대관(10–17시) 100명 ${fromMan} / 평일 저녁 4시간 100명 ${dinner.man} / 금요일 올나잇 150명 ${ex('fri', 'night', 150).man}`,
    '· 대관료에 포함: 200인치 레이저 빔프로젝터(2호점 2대), 무선마이크 2대, 4웨이 음향, 테이블·의자, 와이파이',
    `· 음식: 출장뷔페 1인 ${won(buffetMin)}부터(부가세 별도), 케이터링·칵테일 바, 외부 음식·주류 반입 가능`,
    `· 결제·증빙: 예약금 결제로 확정, 잔금은 이용일 15일 전까지, 보증금 ${man(P.deposit.amount)}(이용 뒤 환급), 견적서·계약서·세금계산서 발행, 법인 결제 가능`,
    `· 환불: ${refundLine}`,
    '· 사전답사 무료: https://megaspot.kr/visit/',
    `· 3D로 먼저 보기: 1호점 ${SITE}${TOUR1} / 2호점 ${TOUR2}`,
    `· 안내 페이지: ${url}`,
    `· 문의: 카카오톡 ${KAKAO} / ${MAIL} (평일 10:00–19:00)`
  ].join('\n');

  // ---------- 대상별 안내 ----------
  const fan = ex('sat', 'full', 300), camp1 = ex('wd', 'day', 100), camp2 = ex('fri', 'night', 150), spk = dinner;
  const WHO = [
    { id: 'company', tab: '기업·기관', en: 'Companies · Organizations', head: '송년회부터 교육·총회까지,<br>총액이 보이는 행사장',
      points: [
        ['발표 자료만 챙겨 오세요', '200인치 레이저 빔프로젝터와 무선마이크, 음향, 강단, 테이블·의자가 대관료에 들어 있습니다.'],
        ['식사까지 한 번에', `출장뷔페(1인 ${won(buffetMin)}부터), 다과 파티, 갈비탕 상차림을 대관과 함께 신청합니다. 세팅부터 철수까지 메가스팟이 진행합니다.`],
        ['증빙이 깔끔합니다', '견적서, 예약확정서, 대관 계약서, 세금계산서를 드리고 법인 결제로 진행할 수 있습니다.'],
        ['직원이 오기 편한 곳', `2·7호선 건대입구역 인근이고 같은 건물에 ${g1.parking.spaces}여 대를 댑니다. 주차권은 최대 10대까지 한 번에 결제합니다.`]
      ],
      events: ['송년회·신년회·시무식', '워크숍·직원 교육', '정기총회·결산총회', '기관 프로그램·교류회', '조찬 세미나', '고객 초청 행사'],
      plan: [['예시', '평일 저녁 4시간 · 100명 송년회'], ['대관', `${dinner.man} <small>${refLabel} 기준 · 부가세 포함</small>`], ['식사', `클래식 뷔페 ${man(buffet100)} <small>부가세 포함</small>`], ['합계', `<b>${man(dinnerAll)}</b> · 1인 ${per(dinnerAll, 100)}`]],
      qa: [
        ['사회자나 레크리에이션도 되나요?', '사회자·아나운서·강사 섭외를 함께 요청하실 수 있고, 추첨·퀴즈·빙고 도구는 무료입니다.'],
        ['인원이 확정되지 않았어요', '예상 인원으로 견적을 받고, 준비 단계에서 최종 인원을 다시 확인합니다.'],
        ['참석자 주차를 회사가 한 번에 낼 수 있나요?', '주차는 유료이고, 차량번호를 넣어 주차권을 최대 10대씩 한 번에 결제할 수 있습니다.']
      ],
      refs: '기관 회원 100명 연말 파티, 기업 연말 파티, 커뮤니티 정기 모임 초청 강연',
      cta: ['/inquiry/?purpose=seminar', '기업·기관 행사 문의'], more: ['/planning/', '행사 준비를 통째로 맡기고 싶다면 →'] },
    { id: 'campus', tab: '대학·학생회·동아리', en: 'Campus · Student groups', head: '총회와 뒤풀이를 한 곳에서,<br>회비로 계산되는 큰 자리',
      points: [
        ['총회부터 뒤풀이까지 한 번에', '강연형으로 총회와 활동 보고를 하고, 식사 뒤에는 시상과 경품 추첨, 퀴즈·빙고로 이어 갑니다. 뒤풀이 장소를 따로 잡지 않아도 됩니다.'],
        ['밤샘 모임도 됩니다', '저녁 6시부터 다음 날 아침 7시까지 쓰는 올나잇이 있어 막차 뒤에도 첫차 시간까지 머물 수 있습니다.'],
        ['회비로 미리 계산됩니다', `${refLabel} 평일 낮 100명이면 ${camp1.man}(1인 ${camp1.per}), 금요일 올나잇 150명이면 ${camp2.man}(1인 ${camp2.per})입니다.`],
        ['정기·제휴 모임은 조건을 따로', '매주·격주·매월 여는 모임을 4회 이상 미리 예약하면 할인을 안내하고, 제휴 모임은 규모와 횟수를 듣고 조건을 정합니다.']
      ],
      events: ['개강·종강총회', '결산총회·시상식', '신입 환영회', '학술제·발표회', '갈라·졸업 파티', '연합 행사'],
      plan: [['공간', '200명까지 1호점, 연합 행사는 2호점'], ['시간', '낮 대관 또는 올나잇(18–07시)'], ['더하기', `1회용 세트 1인 ${won(opt('disposable').price)} · 뒷정리 ${man(opt('cleaning').price)}`], ['무료', '사전답사 · 초대장 · 추첨·퀴즈·빙고 도구']],
      qa: [
        ['학생 단체라 예산이 빠듯해요', '요금이 낮은 평일과 낮 시간대를 고르고 음식은 직접 준비하면 가장 많이 줄어듭니다. 인원이 많을수록 1인당 부담도 줄어듭니다.'],
        ['술과 음식을 가져가도 되나요?', '외부 음식과 주류를 가져오실 수 있습니다. 준비 공간에 싱크대와 냉장고가 있습니다.'],
        ['학교 예산으로 결제해야 해요', '견적서와 계약서, 세금계산서를 드립니다. 예산 집행에 필요한 서류가 더 있으면 상담 때 알려 주세요.']
      ],
      refs: '전국 단위 학생 단체 결산총회, 대학원 학생회 겨울 갈라',
      cta: ['/inquiry/?purpose=community', '대학·동아리 행사 문의'], more: ['/contents/save-venue-cost/', '대관비 줄이는 방법 읽기 →'] },
    { id: 'fan', tab: '팬클럽·엔터', en: 'Fan events · Entertainment', head: '객석과 무대, 특전회 동선이<br>한 층에서 나옵니다',
      points: [
        [`${g2.capacity.max}명까지 한 공간에`, `2호점은 ${g2.area.pyeong}평에 최대 ${g2.capacity.max}명입니다. 테이블 좌석형과 극장식 가운데 행사에 맞는 배치를 함께 정합니다.`],
        ['화면 두 대와 무선마이크', '200인치 화면 2대로 영상과 사진, 퀴즈를 띄우고 아티스트와 진행자가 무선마이크를 함께 씁니다.'],
        ['입장·본 행사·특전회 동선 분리', '티켓 수령과 입장 대기, 하이터치와 촬영 구역을 객석과 나눠 잡습니다. 1호점이나 4층 룸을 대기실·굿즈 수령처로 함께 쓸 수 있습니다.'],
        ['앞뒤 시간을 넉넉하게', '특전회는 본 행사보다 길어지기도 합니다. 1일 대관이나 새벽·심야 시간까지 원하는 만큼 잡을 수 있습니다.']
      ],
      events: ['팬미팅', '생일·기념일 이벤트', '팬클럽 정모', '단체 관람·상영회', '굿즈 나눔', '쇼케이스'],
      plan: [['공간', '2호점 본 행사 + 1호점 또는 4층 룸 대기실'], ['시간', '1일 대관 (입장 준비 + 본 행사 + 특전회 + 철수)'], ['예시', `${refLabel} 토요일 1일 대관 300명 <b>${fan.man}</b> <small>1인 ${fan.per}</small>`], ['더하기', `현수막 ${man(opt('banner').price)} · X배너 ${man(opt('xbanner').price)} · 간식 케이터링`]],
      qa: [
        ['대기 줄은 어디에 서나요?', '엘리베이터 앞과 복도에 줄이 길어지지 않도록 입장 시간을 나눠 안내하는 방법을 함께 짭니다.'],
        ['행사 사진이 외부에 공개되나요?', '주최 측이 확인하고 동의한 내용만 소개하고, 원하지 않으시면 싣지 않습니다.'],
        ['출연자 대기 공간이 있나요?', '진행팀 공간이 있고, 옆 홀이나 4층 세미나실을 대기실로 함께 잡을 수 있습니다.']
      ],
      refs: '2호점에서 열린 가수 솔로 데뷔 기념 팬미팅(본 행사 뒤 하이터치와 1:1 특전회까지 한 공간에서 진행)',
      cta: ['/inquiry/?purpose=culture', '팬 행사 문의'], more: ['/contents/fan-meeting-venue/', '팬미팅 장소 고르는 법 읽기 →'] },
    { id: 'speaker', tab: '강사·크리에이터', en: 'Speakers · Creators', head: '강연과 클래스, 팔로워 모임을<br>여는 큰 무대',
      points: [
        ['무대가 이미 갖춰져 있습니다', '200인치 화면과 무선마이크 2대, 강단, 스크린을 향한 강연형 배치. 2호점은 화면이 2대라 뒷자리에서도 잘 보입니다.'],
        ['참가비로 계산되는 대관료', `${refLabel} 평일 저녁 4시간에 100명이 모이면 대관료는 ${spk.man}, 1인 ${spk.per}입니다. 인원이 많을수록 1인당 부담이 줄어듭니다.`],
        ['모집부터 참석 확인까지 무료 도구', '참가 신청과 대기를 받는 모집 페이지, 참석 응답을 모으는 초대장을 무료로 씁니다. 길찾기와 주차 안내가 자동으로 붙습니다.'],
        ['정기 강의는 제휴 할인', '매주·격주·매월 여는 강의나 클래스는 일정을 한 번에 잡으시면 제휴 할인 혜택을 안내해 드립니다.']
      ],
      events: ['초청 강연·북토크', '유료 세미나·클래스', '팔로워 밋업·정모', '수료식·발표회', '출간·론칭 행사', '정기 강의'],
      plan: [['공간', '200명까지 1호점 강연형, 그 이상은 2호점'], ['시간', '평일 저녁 4시간 또는 주말 낮 대관'], ['더하기', `X배너 ${man(opt('xbanner').price)} · 다과 케이터링`], ['도구', '모집 페이지 · 초대장 · 웰컴 스크린']],
      qa: [
        ['신청자가 적게 모이면 어떡하죠?', '100명보다 적은 인원도 이용할 수 있습니다. 예상 인원을 알려 주시면 금액을 안내해 드립니다.'],
        ['책이나 굿즈를 팔아도 되나요?', '라운지나 입구 쪽에 접수대와 판매 부스를 둘 수 있습니다.'],
        ['강연을 촬영해도 되나요?', '직접 촬영하실 수 있고, 사진 기사가 필요하면 상담해 드립니다.']
      ],
      refs: '커뮤니티 정기 모임 초청 강연, 여행사 1인 참가자 네트워킹 파티',
      cta: ['/inquiry/?purpose=seminar', '강연·클래스 문의'], more: ['/meetups/start/', '참가자 모집 페이지 만들기 →'] },
    { id: 'social', tab: '소셜링·파티·대회', en: 'Socials · Parties · Contests', head: '밤새 이어지는 파티도,<br>수백 명 대회도 한 공간에서',
      points: [
        ['새벽 5시부터 다음 날 아침 7시까지', '저녁 6시부터 다음 날 7시까지 쓰는 올나잇으로 밤샘 행사를 엽니다. 막차 뒤에도 첫차 시간까지 머물 수 있습니다.'],
        ['분위기 장비가 기본', '레이저 미러볼과 4웨이 음향이 대관료에 들어 있고, 1호점에는 스모그머신과 샹들리에 조명이 있습니다.'],
        ['술과 음식은 자유롭게', `주류와 음식을 직접 가져오셔도 되고, 칵테일 바(100잔 ${man(F.cocktail[0])}부터)·생맥주·바베큐를 맡기셔도 됩니다.`],
        ['참가비 계산이 쉽습니다', `${refLabel} 금요일 올나잇에 150명이면 대관료 ${camp2.man}, 1인 ${camp2.per}입니다. 요금표가 공개돼 있어 모집 전에 미리 계산됩니다.`]
      ],
      events: ['소셜링·네트워킹 파티', '연말·새해 파티', '게임·e스포츠 대회', '단체 관람', '보드게임·취미 대회', 'DJ 파티'],
      plan: [['공간', '200명까지 1호점, 대회·대규모 파티는 2호점'], ['시간', '올나잇(18–07시) 또는 저녁 4시간 + 연장'], ['더하기', `뒷정리·청소 ${man(opt('cleaning').price)} · 1회용 세트 1인 ${won(opt('disposable').price)}`], ['기준', '심야에는 음량을 낮추고 창문을 닫습니다']],
      qa: [
        ['음악을 크게 틀어도 되나요?', '음량은 행사 성격에 맞춰 미리 정하고, 심야 시간에는 음량을 낮추는 것이 기준입니다.'],
        ['끝나고 정리는 어떻게 하나요?', '기본 정리 후 퇴실이 원칙이고, 뒷정리·청소 지원을 더하면 바로 퇴실하실 수 있습니다.'],
        ['당일에 인원이 늘면 어떻게 되나요?', '최대 인원 안에서 진행해 주시고, 예약 인원보다 늘어난 만큼 대관료가 더해집니다.']
      ],
      refs: '라이브 DJ와 함께한 새해맞이 파티, 게임 세계 대회 결승 단체 관람, 팀 미션 네트워킹 파티',
      cta: ['/inquiry/?purpose=party', '파티·대회 문의'], more: ['/play/', '추첨·팀 나누기·퀴즈 도구 보기 →'] },
    { id: 'agency', tab: '행사·홍보 대행사', en: 'Event · PR · Marketing agencies', head: '클라이언트 행사, 견적부터<br>현장까지 빠르게 맞춥니다',
      points: [
        ['견적이 빨리 나옵니다', '요금표가 공개돼 있어 날짜·시간·인원만 주시면 총액을 바로 드립니다. 견적서와 예약확정서, 전자 계약서까지 온라인으로 받으실 수 있습니다.'],
        ['인원이 바뀌어도 같은 창구', `${P.people.base}명부터 ${g2.capacity.max}명까지 두 홀에서 받습니다. 클라이언트 인원이 늘거나 줄어도 장소를 다시 찾지 않아도 됩니다.`],
        ['반입·설치는 미리 알려만 주세요', '설치물과 장비, 외부 음식은 미리 알려 주시면 들여올 수 있습니다. 엘리베이터와 대형 창고가 있습니다.'],
        ['필요한 것만 맡기시면 됩니다', '출장뷔페·칵테일 바·사회자·현장 매니저·현수막 제작을 한 창구에서 붙일 수 있고, 대행사가 직접 준비하셔도 됩니다.']
      ],
      events: ['기업 송년회·시무식', '브랜드 팝업·쇼케이스', '컨퍼런스·세미나', '네트워킹 파티', '단체 관람', '시상식'],
      plan: [['답사', '무료 · 클라이언트와 함께 오셔도 됩니다'], ['시간', '설치가 있으면 1일 대관, 저녁 행사면 저녁 4시간 + 준비 시간'], ['공간', '본 행사 2호점 + 대기·식사 1호점'], ['제휴', '연간 건수·규모를 듣고 조건 안내']],
      qa: [
        ['제안 단계인데 날짜를 잡아 둘 수 있나요?', '날짜는 예약금 결제로 확정됩니다. 후보 날짜를 주시면 비어 있는지 먼저 확인해 드립니다.'],
        ['전날 세팅이나 짐 보관이 되나요?', '세팅 시간은 이용 시간으로 잡으시고, 사전 짐 보관은 일정에 맞춰 상담해 드립니다.'],
        ['외부 케이터링이나 장비 업체가 들어와도 되나요?', '네. 들어오는 업체와 시간, 설치 범위를 미리 알려 주시면 됩니다.']
      ],
      refs: '게임사 세계 대회 단체 관람, 여행사 참가자 140명 네트워킹 파티',
      cta: ['/inquiry/', '대행사 견적 문의'], more: ['/docs/?type=space', '클라이언트에게 보낼 공간소개서 만들기 →'] },
    { id: 'community', tab: '동호회·커뮤니티', en: 'Clubs · Communities', head: '회원이 모두 모이는 날,<br>정모와 송년회를 여는 자리',
      points: [
        ['첫 오프라인 정모도 부담 없이', '웰컴 스크린에 모임 이름을 띄우고, 다과와 함께 교류형으로 테이블을 돌며 인사한 뒤 회원 발표나 초청 강연을 엽니다.'],
        ['송년회와 시상식', '2호점은 연회형으로, 1호점은 공연 대기실과 포토존으로 쓰고 사회자·현수막·출장뷔페를 한 창구에서 준비합니다.'],
        ['모임 소개와 회원 모집도 함께', '제휴한 모임의 행사는 행사 사례 화면과 인스타그램(@megaspot.kr)에 함께 소개하고, 모임 소개·참가자 모집 페이지를 무료로 씁니다.'],
        ['여러 번 여는 모임은 할인', '매주·격주·매월 모임을 4회 이상 미리 예약하면 할인을 안내합니다. 조찬 모임과 평일 정기 모임은 제휴 할인 혜택이 있습니다.']
      ],
      events: ['오프라인 정모', '송년회·신년회', '동문회·연합 행사', '회원 대상 클래스', '대회 뒤 시상·뒤풀이', '밤샘 모임'],
      plan: [['공간', '정모는 1호점, 연합·송년 행사는 2호점'], ['시간', '평일 저녁 4시간 또는 주말 낮 대관'], ['회비로', `${refLabel} 평일 낮 100명 ${camp1.man} · 1인 ${camp1.per}`], ['무료', '사전답사 · 모임 키트 · 모임 소개·모집 페이지']],
      qa: [
        ['회원이 50명이 안 되는데 이용할 수 있나요?', `이용할 수 있습니다. 기준 인원 ${P.people.base}명까지는 대관료가 같습니다. 30명 안팎이면 같은 건물 4층 소셜팩토리 룸(15~40명)이 더 잘 맞을 수도 있어 함께 안내해 드립니다.`],
        ['제휴를 맺으면 비용이 드나요?', '제휴 상담과 사전답사, 모임 소개·모집 페이지, 모임 키트는 비용이 들지 않습니다. 실제로 쓰는 공간과 음식, 옵션만 결제합니다.'],
        ['회비를 모아 결제하는데 증빙은요?', '온라인 결제, 계좌 입금, 법인카드 결제 가운데 모임 사정에 맞는 방법으로 진행하고 필요한 서류를 드립니다.']
      ],
      refs: '매달 여는 커뮤니티 정기 모임과 초청 강연, 청년 네트워킹 디너',
      cta: ['/inquiry/?purpose=community', '동호회·커뮤니티 행사 문의'], more: ['/club/', '단체·모임 제휴 안내 자세히 보기 →'] }
  ];

  // ---------- 자주 묻는 질문 ----------
  const FAQ = [
    ['공간·장비', [
      ['몇 명까지 앉을 수 있나요?', `최대 인원(1호점 ${g1.capacity.max}명, 2호점 ${g2.capacity.max}명)은 전체 이용 인원 기준입니다. 테이블·의자는 1호점 200명분, 2호점 350명분이 있고, 배치별 착석 인원은 무대·장비·통로를 반영해 배치도와 함께 확정해 드립니다.`],
      [`${P.people.base}명보다 적은 인원도 이용할 수 있나요?`, `이용할 수 있습니다. 기준 인원 ${P.people.base}명까지는 대관료가 같고, ${P.people.base + 1}명째부터 1명당 ${man(P.people.extra)}을 더합니다. 인원이 적으면 같은 건물 4층 세미나실(룸 5개, 15~40명)을 함께 안내해 드립니다.`],
      ['무대나 단상이 있나요?', '1호점에는 강단이 있고 두 홀 모두 스크린 앞을 무대로 씁니다. 별도 무대나 구조물은 미리 알려 주시면 반입해 설치할 수 있습니다.'],
      ['노트북 연결과 영상 송출은 어떻게 하나요?', '빔프로젝터·마이크·음향 연결 방법은 현장에서 안내해 드립니다. 와이파이와 유선 랜을 쓸 수 있습니다.'],
      ['행사 중에 배치를 바꿀 수 있나요?', `네. 바꾸는 시간을 진행표에 넣어 주시고, 손이 필요하면 현장 매니저(1인 1시간 ${won(opt('manager').price)})를 더하세요.`],
      ['대기실이나 분과 공간이 있나요?', '진행팀 공간과 대형 창고가 있습니다. 더 필요하면 옆 홀이나 같은 건물 4층 세미나실(룸 5개, 15~40명)을 함께 잡을 수 있습니다.'],
      ['다른 행사와 공간을 같이 쓰나요?', '예약한 시간에는 홀 전체를 한 팀만 씁니다. 옆 홀에서는 다른 행사가 열릴 수 있습니다.'],
      ['전날 세팅이나 짐 보관이 되나요?', '세팅과 철수는 예약한 이용 시간 안에 진행합니다. 전날 세팅이 필요하면 그 시간도 함께 잡고, 사전 짐 보관은 일정에 맞춰 상담해 드립니다.'],
      ['미리 가 볼 수 있나요?', '사전답사는 무료입니다. 홈페이지 사전답사 신청 화면에서 날짜와 시간을 골라 신청하시면 됩니다. 오시기 전에 1호점 3D 둘러보기와 2호점 3D 공간투어로 홀의 구조를 먼저 확인하실 수도 있습니다.']
    ]],
    ['요금·결제·계약', [
      ['견적은 어떻게 받나요?', '날짜·시간·인원·행사 성격을 알려 주시면 항목별 금액을 정리해 드립니다. 요금표가 공개돼 있어 홈페이지 날짜·견적 확인에서 직접 계산해 보실 수도 있습니다.'],
      ['예약은 언제 확정되나요?', `예약금을 결제하시면 예약번호가 나오고 날짜가 확정됩니다. 잔금은 이용일 15일 전까지 결제하고, 이용 보증금 ${man(P.deposit.amount)}은 따로 받아 이용 뒤 확인하고 돌려 드립니다.`],
      ['아직 제안·품의 단계인데 날짜를 잡아 둘 수 있나요?', '문의만으로는 날짜가 확정되지 않고, 예약금 결제로 확정됩니다. 후보 날짜를 여러 개 주시면 비어 있는지 먼저 확인해 드립니다.'],
      ['인원이 확정되지 않았는데 견적을 받을 수 있나요?', '예상 인원으로 견적을 받고, 준비 단계에서 최종 인원을 다시 확인합니다.'],
      ['당일에 인원이 늘면 어떻게 되나요?', `최대 인원 안에서 진행해 주시고, 예약 인원보다 늘어난 만큼 1명당 ${man(P.people.extra)}이 더해집니다.`],
      ['취소하면 환불은 어떻게 되나요?', `${refundLine}입니다. 결제 후 2시간 안에는 이용일과 관계없이 전액 환불됩니다.`],
      ['계약서와 세금계산서를 받을 수 있나요?', '대관 계약서(전자 서명), 견적서, 예약확정서, 세금계산서를 드립니다. 대관료는 부가세 포함 금액이고 법인 결제도 됩니다.'],
      ['여러 번 여는 행사는 할인이 있나요?', '매주·격주·매월 여는 모임을 4회 이상 미리 예약하시면 별도 할인을 안내해 드립니다. 조찬 모임과 제휴 행사는 일정과 규모를 듣고 조건을 따로 정합니다.']
    ]],
    ['음식·진행', [
      ['음식과 주류를 가져가도 되나요?', `외부 음식·음료와 주류를 가져오실 수 있습니다. 준비 공간에 싱크대와 냉장고가 있고, 1회용 세트(1인 ${won(opt('disposable').price)})를 더할 수 있습니다.`],
      ['외부 케이터링이나 장비 업체가 들어와도 되나요?', '네. 들어오는 업체와 시간, 설치 범위를 미리 알려 주시면 됩니다.'],
      ['사회자나 레크리에이션 진행도 맡길 수 있나요?', '사회자·아나운서·강사 섭외를 함께 요청하실 수 있습니다. 요청은 무료이고 출연료는 견적으로 안내합니다. 추첨·퀴즈·빙고 같은 진행 도구는 무료입니다.'],
      ['현수막이나 포토존을 설치해도 되나요?', `설치할 수 있습니다. 현수막은 디자인을 포함해 1장 ${man(opt('banner').price)}에 제작해 드리고, 직접 제작해 오실 때는 설치 위치와 고정 방식을 운영팀과 먼저 확인해 주세요.`],
      ['소음이나 음향에 제한이 있나요?', '음량은 행사 성격에 맞춰 미리 정합니다. 심야 시간에는 음량을 낮추고 창문을 닫는 것이 기준입니다.'],
      ['끝나고 정리는 어떻게 하나요?', `기본 정리 후 퇴실이 원칙입니다. 뒷정리·청소 지원(1회 ${man(opt('cleaning').price)})을 더하면 정리를 맡기고 바로 퇴실하실 수 있습니다.`]
    ]],
    ['주차·기타', [
      ['주차는 몇 대나 되나요?', `같은 건물 주차장에 ${g1.parking.spaces}여 대를 댈 수 있습니다(유료). 메가스팟 주차권은 1시간 4,000원, 당일권 30,000원입니다.`],
      ['참석자 주차비를 주최 측이 한 번에 낼 수 있나요?', '차량번호를 넣어 주차권을 최대 10대까지 한 번에 결제할 수 있습니다. 주차 안내 화면에서 미리 사 두실 수도 있습니다.'],
      ['참석자에게 보낼 길 안내가 있나요?', '오시는 길과 주차 안내 화면을 그대로 공유하실 수 있고, 무료 초대장을 쓰면 길찾기와 주차 안내가 자동으로 붙습니다.'],
      ['행사 사진이나 후기를 메가스팟이 쓰나요?', '주최 측이 확인하고 동의한 내용만 소개합니다. 원하지 않으시면 싣지 않고, 이미 실린 내용도 요청하시면 내립니다.']
    ]]
  ];
  let qn = 0;
  const faqFlat = FAQ.flatMap(([, list]) => list);

  // ---------- 행사 당일 시간표 예시 (단체·모임 제휴 안내에서 옮김, 2027-01-02) ----------
  const TIMELINES = [
    ['종강총회와 밤샘 뒤풀이', '1호점 · 80명 · 올나잇 18시–다음 날 07시', [
      ['18:00', '입장·접수. 라운지에서 명찰과 회비 확인'],
      ['18:30', '총회와 한 해 활동 보고. 강연형 배치, 200인치 화면에 발표 자료'],
      ['19:30', '출장뷔페 식사. 준비 공간 쪽에 뷔페 라인'],
      ['21:00', '시상과 경품 추첨. 모임 키트의 추첨 도구로 당첨자 발표'],
      ['22:00', '팀 대항 퀴즈·빙고, 미러볼 켜고 파티'],
      ['06:00', '정리 후 07시 퇴실. 뒷정리 옵션을 쓰면 바로 퇴실']
    ], 'MT 장소를 따로 잡지 않아도 됩니다. 귀가가 어려운 회원은 첫차 시간까지 머물 수 있습니다.'],
    ['첫 오프라인 정모와 네트워킹', '2호점 · 150명 · 낮 대관 10–17시', [
      ['10:00', '운영진 입장·세팅. 웰컴 스크린에 모임 이름과 일정'],
      ['12:00', '회원 입장. 닉네임 명찰, 테이블별 자리 안내'],
      ['12:30', '운영진 인사와 커뮤니티 1년 돌아보기'],
      ['13:00', '다과 파티. 교류형 배치로 테이블을 돌며 인사'],
      ['14:30', '회원 발표나 초청 강연. 화면 2대로 뒷자리까지'],
      ['16:00', '팀 나누기 미션, 단체 사진 뒤 마무리']
    ], '2차는 같은 건물 1층 가챠샵을 둘러보거나, 근처 플레이션 게임파티룸·쏘플파티룸으로 소그룹을 나눠 이어 가기 좋습니다.'],
    ['연말 송년회와 시상식', '2호점 + 1호점 · 250명 · 저녁 시간제', [
      ['17:00', '세팅. 2호점은 연회형, 1호점은 공연 대기실과 포토존'],
      ['18:30', '입장. 입구에 현수막과 X배너, 접수대 운영'],
      ['19:00', '개회와 감사패 전달. 사회자 섭외로 진행'],
      ['19:30', '출장뷔페 만찬. 100명 넘으면 즉석 코너가 함께 운영'],
      ['21:00', '회원 공연, 경품 추첨, 빙고'],
      ['22:30', '폐회 후 정리·퇴실']
    ], '사회자, 현수막, 출장뷔페를 각각 다른 업체에 맡기지 않고 메가스팟 한 창구에서 같이 준비할 수 있습니다.']
  ];

  // ---------- 화면 조각 ----------
  const kakaoIco = '<svg class="ico-talk" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3.2C6.6 3.2 2.3 6.6 2.3 10.9c0 2.7 1.8 5.1 4.5 6.5l-.9 3.4c-.1.3.3.6.6.4l4-2.6c.5.1 1 .1 1.5.1 5.4 0 9.7-3.4 9.7-7.8S17.4 3.2 12 3.2z"/></svg>';
  const head = (idx, en, h2, lead) => `<div class="section-head split">
      <div>
        <div class="eyebrow"><span class="idx">${idx}</span>${en}</div>
        <h2 class="h-l">${h2}</h2>
      </div>
      <p class="lead">${lead}</p>
    </div>`;
  const NAV = [['glance', '한눈에 보기'], ['who', '대상별 안내'], ['halls', '공간'], ['layout', '배치'], ['equip', '장비·시설'], ['price', '요금'], ['food', '식음료·서비스'], ['pay', '결제·환불'], ['steps', '진행 순서'], ['access', '오시는 길'], ['faq', '자주 묻는 질문'], ['contact', '문의']];
  const QUICK = ['주차', '환불', '세금계산서', '음식 반입', '최대 인원', '빔프로젝터', '답사', '밤샘', '현수막', '보증금'];

  const priceTable = ([ym, label, note], i) => `<div class="gp-month" id="price-${ym}" data-gp-month="${ym}"${i ? ' data-gp-rest' : ''}>
        <h3 class="gp-month-h">${label} 인원별 대관 요금 <small>${esc(note)}</small></h3>
        <div class="gp-ptable-wrap" tabindex="0" role="region" aria-label="${label} 인원별 대관 요금표">
          <table class="gp-ptable">
            <thead><tr><th scope="col">요일</th><th scope="col">대관 방식</th>${HEADS.map(n => `<th scope="col">${n}명${n > g1.capacity.max ? '<small>2호점</small>' : ''}</th>`).join('')}</tr></thead>
            <tbody>${COLS.map(col => KINDS.map((k, j) => `<tr${j === 0 ? ' class="first"' : ''}>${j === 0 ? `<th scope="rowgroup" rowspan="${KINDS.length}" class="dow">${colName[col]}</th>` : ''}<th scope="row">${k.label}<small>${k.time}</small></th>${HEADS.map(n => `<td>${num(total(ym, col, k.id, n) / 10000)}<small>만</small></td>`).join('')}</tr>`).join('')).join('')}</tbody>
          </table>
        </div>
      </div>`;
  const rates = { base: P.people.base, extra: P.people.extra, max1: g1.capacity.max, max2: g2.capacity.max, months: Object.fromEntries(MONTHS.map(([ym]) => [ym, Object.fromEntries(COLS.map(col => [col, Object.fromEntries(KINDS.map(k => [k.id, base(ym, col, k.id)]))]))])) };

  const whoPanel = (w, i) => `<article class="gp-who-panel" id="for-${w.id}" role="tabpanel" aria-labelledby="tab-${w.id}" data-find="${esc(w.tab + ' ' + w.events.join(' '))}"${i ? ' data-gp-rest' : ''}>
        <div class="gp-who-main">
          <div class="gp-who-en">${esc(w.en)}</div>
          <h3>${w.head}</h3>
          <ul class="gp-who-points">${w.points.map(([b, p]) => `<li><b>${esc(b)}</b><p>${esc(p)}</p></li>`).join('')}</ul>
          <div class="gp-who-events"><span>자주 여는 행사</span>${w.events.map(e => `<em>${esc(e)}</em>`).join('')}</div>
        </div>
        <aside class="gp-who-side">
          <div class="gp-who-plan">
            <h4>추천 구성</h4>
            <dl>${w.plan.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
          </div>
          <div class="gp-who-qa">
            <h4>먼저 물으시는 것</h4>
            ${w.qa.map(([q, a]) => `<p><b>${esc(q)}</b>${esc(a)}</p>`).join('')}
          </div>
          <p class="gp-who-refs"><b>메가스팟에서 열린 비슷한 행사</b>${esc(w.refs)}</p>
          <div class="gp-who-cta"><a class="btn btn-primary" href="${esc(w.cta[0])}">${esc(w.cta[1])} <span class="arrow">→</span></a><a class="read-more" href="${esc(w.more[0])}">${esc(w.more[1])}</a></div>
        </aside>
      </article>`;

  const main = `
<section class="page-hero gp-hero-sec">
  <div class="container gp-hero">
    <div>
      ${h.crumbs([['단체 행사 안내', GROUP.path]])}
      <div class="eyebrow mt-2">For Event Organizers</div>
      <h1 class="h-xl">50명부터 500명까지,<br>단체 행사에 필요한 것을<br><em>한 장</em>에 모았습니다</h1>
      <p class="lead">메가스팟은 건대입구역 인근에서 ${g1.area.pyeong}평·${g2.area.pyeong}평 대형 홀 두 곳을 직접 운영합니다. 기업·기관·학교·동아리·팬클럽·커뮤니티 행사를 준비하는 담당자께서 공간과 요금, 음식, 결제까지 한 화면에서 확인하고 바로 예약하거나 문의하실 수 있게 정리했습니다.</p>
      <div class="gp-cta" aria-label="예약과 문의">
        <a class="btn btn-primary btn-lg gp-cta-main" href="/#date-first">예약하기 <span class="arrow">→</span></a>
        <a class="btn btn-kakao btn-lg" href="${KAKAO}" target="_blank" rel="noopener" data-kakao>${kakaoIco}카톡문의</a>
      </div>
      <p class="gp-cta-links"><a href="#food">출장뷔페·케이터링</a><a href="/visit/">사전답사 신청</a></p>
      <p class="gp-hours">상담 평일 10:00–19:00 · 문의만으로는 날짜가 확정되지 않고 비용도 들지 않습니다</p>
    </div>
    <div class="gp-mosaic">
      <figure><img src="/assets/img/views/m/v08.webp" width="960" height="640" alt="샹들리에가 켜진 메가스팟 건대 1호점 메인 홀" fetchpriority="high"><figcaption>건대 1호점 · ${g1.area.pyeong}평</figcaption></figure>
      <figure><img src="/assets/img/gundae2/m/r24.webp" width="960" height="640" alt="메가스팟 건대 2호점 ${g2.area.pyeong}평 메인 홀 전경" loading="lazy"><figcaption>건대 2호점 · ${g2.area.pyeong}평</figcaption></figure>
      <figure><img src="/assets/img/events/gundae-2-buffet/photo-01.webp" width="960" height="640" alt="메가스팟 건대 2호점 뷔페 리셉션 행사 현장" loading="lazy"><figcaption>뷔페 리셉션 현장</figcaption></figure>
    </div>
  </div>
  <div class="container">
    ${univBand(UNIV_BANDS['group/index.html'])}
    <ul class="gp-facts" aria-label="메가스팟 한눈에 보기">
      <li><b>${g1.area.pyeong}평 · ${g2.area.pyeong}평</b>한 층에 직영 홀 두 곳</li>
      <li><b>최대 ${g2.capacity.max}명</b>1호점 ${g1.capacity.max}명 · 2호점 ${g2.capacity.max}명</li>
      <li><b>05시–다음 날 07시</b>1시간 단위 · 밤샘 가능</li>
      <li><b>100명 ${fromMan}부터</b>평일 낮 대관 · 부가세 포함</li>
      <li><b>장비 기본 포함</b>200인치 빔·마이크·음향</li>
      <li><b>건대입구역 인근</b>2·7호선 · 주차 ${g1.parking.spaces}여 대</li>
    </ul>
  </div>
</section>

<div class="gp-bar" data-gp-bar>
  <div class="container gp-bar-in">
    <form class="gp-find" role="search" data-gp-find-form>
      <label class="sr-only" for="gp-q">이 안내에서 찾기</label>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <input id="gp-q" type="search" name="q" autocomplete="off" placeholder="궁금한 것을 찾아보세요 · 예: 주차, 환불, 세금계산서" aria-controls="gp-results">
    </form>
    <nav class="gp-nav" aria-label="이 안내의 순서">${NAV.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav>
  </div>
  <div class="container"><div class="gp-results" id="gp-results" role="region" aria-live="polite" aria-label="찾은 내용" hidden></div></div>
</div>

<section class="section" id="glance">
  <div class="container">
    ${head('01', 'At a glance', '한눈에 보는<br>메가스팟 건대', '보고나 품의에 필요한 내용만 먼저 추렸습니다. 항목을 누르면 자세한 설명으로 내려가고, 요약 복사를 누르면 메신저나 메일에 붙여 넣을 수 있는 글이 복사됩니다.')}
    <div class="gp-quick" aria-label="자주 찾는 말"><span>자주 찾는 말</span>${QUICK.map(q => `<button type="button" class="tag" data-gp-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <dl class="gp-glance">${glance.map(([k, v, to, kw], i) => `<div id="g-${i + 1}" data-find="${esc(k + ' ' + kw)}"><dt>${k}</dt><dd>${v}</dd><a class="go" href="${to}"${to.startsWith('#') ? '' : ' data-out'} aria-label="${k} 자세히 보기">자세히 <span aria-hidden="true">${to.startsWith('#') ? '↓' : '→'}</span></a></div>`).join('')}</dl>
    <div class="gp-glance-tools">
      <button class="btn btn-light btn-sm" type="button" data-gp-copy="#gp-summary" data-gp-done="요약을 복사했습니다. 메신저나 메일에 붙여 넣으세요.">요약 복사</button>
      <button class="btn btn-light btn-sm" type="button" data-gp-copy-text="${url}" data-gp-done="안내 주소를 복사했습니다.">이 안내 주소 복사</button>
      <span class="small">요금과 조건은 ${esc(P.version.replace(/^.*?(v[\d.]+).*$/, '요금표 $1'))} 기준이며, 날짜·요일·인원에 따라 달라집니다.</span>
    </div>
    <textarea id="gp-summary" class="sr-only" readonly tabindex="-1" aria-hidden="true">${esc(summaryText)}</textarea>
  </div>
</section>

<section class="section sec-white sec-line" id="who">
  <div class="container">
    ${head('02', 'Who you are', '어떤 행사를<br>준비하고 계신가요', '행사마다 먼저 확인하는 것이 다릅니다. 해당하는 쪽을 고르면 잘 맞는 구성과 담당자들이 먼저 묻는 질문을 보여 드립니다.')}
    <div class="gp-who" data-gp-tabs>
      <div class="gp-who-tabs" role="tablist" aria-label="행사 주최 유형">${WHO.map((w, i) => `<a role="tab" id="tab-${w.id}" href="#for-${w.id}" aria-controls="for-${w.id}" aria-selected="${i ? 'false' : 'true'}">${esc(w.tab)}</a>`).join('')}</div>
      ${WHO.map(whoPanel).join('\n      ')}
    </div>
  </div>
</section>

<section class="section" id="halls">
  <div class="container">
    ${head('03', 'Two halls', '같은 층, 분위기가<br>다른 두 홀', `${esc(PLACE.full)}에 두 홀이 나란히 있습니다. 요금이 같아서 인원과 분위기로 고르시면 되고, 두 홀을 함께 잡아 본 행사와 식사·대기 공간으로 나눠 쓸 수도 있습니다.`)}
    <div class="gp-halls">
      <article class="gp-hall" id="hall-1" data-find="건대 1호점 190평 200명 인더스트리얼 벽돌 샹들리에 천장고 3D 투어">
        <div class="ph"><img src="/assets/img/views/m/v01.webp" width="960" height="640" alt="창으로 낮빛이 드는 메가스팟 건대 1호점 메인 홀" loading="lazy"></div>
        <div class="bd">
          <div class="tt"><h3>메가스팟 건대 1호점</h3><span class="size">${g1.area.pyeong}평 · 최대 ${g1.capacity.max}명</span></div>
          <p class="mood">노출 천장과 콘크리트 기둥, 벽돌 화단과 샹들리에가 있는 인더스트리얼 홀입니다. 창가 좌석과 안쪽 라운지가 한 층에 이어져 발표와 식사, 대화를 한 자리에서 진행합니다.</p>
          <dl>
            <div><dt>면적·인원</dt><dd>${g1.area.pyeong}평(약 ${num(g1.area.m2)}㎡) · 최대 ${g1.capacity.max}명</dd></div>
            <div><dt>화면·음향</dt><dd>200인치 레이저 빔프로젝터 1대 · 무선마이크 2대 · 4웨이 음향</dd></div>
            <div><dt>테이블·의자</dt><dd>200명분 · 창가 바 좌석 · 라운지 벤치</dd></div>
            <div><dt>천장고</dt><dd>${(g1.ceiling.mm / 1000).toFixed(1)}m 노출 천장</dd></div>
            <div><dt>잘 맞는 행사</dt><dd>100~200명 세미나·강연, 송년회, 네트워킹 파티, 단체 관람, 밤샘 모임</dd></div>
          </dl>
          <div class="row"><a class="btn btn-light btn-sm" href="/spaces/megaspot-gundae/">1호점 사진·도면 보기 →</a><a class="btn btn-light btn-sm" href="${TOUR1}">3D로 둘러보기</a></div>
        </div>
      </article>
      <article class="gp-hall" id="hall-2" data-find="건대 2호점 400평 500명 화이트 홀 화면 2대 대형 행사 3D 투어 공간투어">
        <div class="ph"><img src="/assets/img/gundae2/m/r33-side-furniture-layout-retouched.webp" width="960" height="640" alt="기본 가구를 배치한 메가스팟 건대 2호점 홀" loading="lazy"></div>
        <div class="bd">
          <div class="tt"><h3>메가스팟 건대 2호점</h3><span class="size">${g2.area.pyeong}평 · 최대 ${g2.capacity.max}명</span></div>
          <p class="mood">1호점의 두 배가 넘는 화이트 홀입니다. 밝은 천장과 긴 창으로 낮에는 자연광이 들고, 200인치 화면이 2대라 뒷자리까지 잘 보입니다. 수백 명이 한 공간에 모이는 행사에 맞습니다.</p>
          <dl>
            <div><dt>면적·인원</dt><dd>${g2.area.pyeong}평(약 ${num(g2.area.m2)}㎡) · 최대 ${g2.capacity.max}명</dd></div>
            <div><dt>화면·음향</dt><dd>200인치 레이저 빔프로젝터 2대 · 무선마이크 2대 · 4웨이 음향</dd></div>
            <div><dt>테이블·의자</dt><dd>350명분 · 원형·사각 테이블</dd></div>
            <div><dt>구조</dt><dd>가운데 기둥 열을 사이에 둔 긴 홀 · 거울 벽 · 리셉션 통로</dd></div>
            <div><dt>잘 맞는 행사</dt><dd>200명 이상 총회·컨퍼런스, 송년회·시상식, 팬미팅, 대회·해커톤, 마켓·팝업</dd></div>
          </dl>
          <div class="row"><a class="btn btn-light btn-sm" href="/spaces/megaspot-gundae-2/">2호점 사진·배치 보기 →</a><a class="btn btn-light btn-sm" href="${TOUR2}" target="_blank" rel="noopener">3D 공간투어 ↗</a><a class="read-more" href="/contents/gundae-1-vs-2/">1호점·2호점 차이 읽기</a></div>
        </div>
      </article>
    </div>
    <ul class="gp-both" id="halls-both" data-find="두 홀 함께 쓰기 대기실 분과 세미나실 4층 소셜팩토리">
      <li><b>인원에 맞춰 한 곳</b>${g1.capacity.max}명까지는 1호점과 2호점 모두 가능하고, ${g1.capacity.max}명이 넘으면 2호점에서 진행합니다.</li>
      <li><b>두 홀을 함께</b>본 행사는 2호점, 식사·뒤풀이·출연자 대기실·굿즈 수령처는 1호점처럼 나눠 씁니다. 같은 층이라 이동이 짧습니다.</li>
      <li><b>분과·대기 공간 더하기</b>분과 세션이나 운영진 대기 공간이 필요하면 같은 건물 4층 세미나실(룸 5개, 15~40명)을 함께 잡을 수 있습니다.</li>
    </ul>
    <p class="gp-note">예약한 시간에는 홀 전체를 한 팀만 씁니다. 두 홀은 따로 예약되어 같은 날 서로 다른 행사가 열리기도 합니다.</p>
  </div>
</section>

<section class="section sec-white sec-line" id="layout">
  <div class="container">
    ${head('04', 'Layouts', '행사에 맞춰 바꾸는<br>자리 배치', '같은 홀이라도 배치에 따라 앉는 인원과 동선이 달라집니다. 무대·장비·통로까지 반영한 인원은 행사 조건을 듣고 배치도와 함께 확정해 드립니다.')}
    <div class="gp-layouts">
      ${[['theater', 'THEATER', '강연형', '화면을 향해 의자를 줄지어 놓습니다. 가장 많은 인원이 앉습니다.', '세미나 · 강연 · 설명회 · 총회 · 단체 관람'],
        ['class', 'CLASSROOM', '책상형', '긴 테이블을 화면 쪽으로 놓고 조별로 앉습니다. 필기와 노트북 작업에 맞습니다.', '교육 · 워크숍 · 클래스 · 해커톤'],
        ['banquet', 'BANQUET', '연회형', '테이블에 마주 앉아 식사와 프로그램을 함께 진행합니다. 2호점은 원형 테이블도 씁니다.', '송년회 · 시상식 · 동문회 · 만찬'],
        ['standing', 'STANDING', '교류형', '하이 테이블 사이를 오가며 대화하고, 한쪽에 음료 바를 둡니다.', '네트워킹 · 리셉션 · 파티 · 마켓']].map(([k, en, ko, d, fit]) => `<article class="gp-layout" data-find="${ko} 배치 ${fit}">${layoutSvg(k)}<span class="en">${en}</span><h3>${ko}</h3><p>${d}</p><p class="fit">${fit}</p></article>`).join('\n      ')}
    </div>
    <div class="notice mt-3"><div><b>행사 중에 배치를 바꿀 수 있습니다</b><br>총회는 강연형으로 시작해 식사 때 연회형으로 바꾸는 식입니다. 바꾸는 시간을 진행표에 넣고, 손이 부족하면 현장 매니저 옵션을 함께 잡아 두세요.</div></div>
    <h3 class="gp-h3">이런 행사라면 이렇게 씁니다</h3>
    <div class="gp-table-wrap" tabindex="0" role="region" aria-label="행사 목적별 공간 활용표">
      <table class="gp-table gp-use">
        <thead><tr><th scope="col">행사 목적</th><th scope="col">1호점 <small>${g1.area.pyeong}평 · ${g1.capacity.max}명</small></th><th scope="col">2호점 <small>${g2.area.pyeong}평 · ${g2.capacity.max}명</small></th><th scope="col">공간 쓰는 법</th></tr></thead>
        <tbody>${[
          ['세미나 · 강연 · 설명회', '● 강연형', '● 200명 넘는 총회·컨퍼런스', '화면 앞 객석, 라운지·통로에서 접수, 창가에서 다과'],
          ['교육 · 워크숍 · 클래스', '● 책상형', '● 팀이 많은 기업 교육', '조별 테이블, 화면에 과제와 타이머, 준비 공간에서 재료 준비'],
          ['송년회 · 시상식 · 갈라', '● 연회형', '● 원형 테이블 연회', '무대 앞을 비워 시상·공연, 창가나 준비 공간 앞에 뷔페'],
          ['팬미팅 · 쇼케이스', '○ 소규모 팬미팅', '● 객석 + 특전회 구역', '대기 줄은 홀 밖에서, 특전회는 객석과 떨어진 구역에'],
          ['네트워킹 · 소셜링 파티', '● 하이 테이블·라운지', '● 수백 명 교류 행사', '하이 테이블과 음료 바, 라운지·창가는 쉬는 자리'],
          ['마켓 · 팝업 · 전시', '● 벽을 따라 부스', '● 대규모 박람회', '벽을 따라 부스, 가운데 섬 부스, 화면엔 브랜드 영상'],
          ['단체 관람 · e스포츠 · 대회', '● 200인치 화면', '● 화면 2대에 경기·점수판', '경기 화면 앞 객석이나 팀 테이블, 응원 이벤트와 경품 추첨'],
          ['밤샘 파티 · DJ 파티', '● 샹들리에·스모그머신', '● 대규모 스탠딩', '올나잇(18–07시), 화면 앞을 비워 플로어로'],
          ['동아리 총회 · 정모 · 동문회', '● 총회 뒤 뒤풀이까지', '● 연합 행사·대규모 정모', '강연형으로 총회를 마치고 교류형·연회형으로 이어서']
        ].map(([a, b, c2, d]) => `<tr data-find="${esc(a)}"><th scope="row">${a}</th><td>${b}</td><td>${c2}</td><td>${d}</td></tr>`).join('')}</tbody>
      </table>
    </div>
    <p class="gp-note">● 잘 맞음 · ○ 규모에 따라 가능. 필요한 면적이 궁금하면 <a class="read-more" href="/event-guide/capacity/">필요 평수 계산기</a>로 계산해 보세요.</p>
  </div>
</section>

<section class="section" id="equip">
  <div class="container">
    ${head('05', 'Facilities', '따로 빌리지 않아도<br>되는 것들', '행사 진행에 꼭 필요한 장비와 가구는 대관료에 들어 있습니다. 돈이 따로 드는 것은 사람 손이 들거나 소모되는 항목뿐이라 예산을 잡기 쉽습니다.')}
    <div class="gp-equip">
      <div data-find="1호점 장비 빔프로젝터 마이크 스피커 강단 스모그머신 미러볼 와인잔"><h3>1호점 장비 <small>대관료 포함</small></h3><ul><li>200인치 레이저 빔프로젝터</li><li>무선마이크 2대</li><li>4웨이 앰프·스피커</li><li>테이블·의자 200명분</li><li>강단</li><li>스모그머신 · 레이저 미러볼</li><li>와인잔·행사용품</li><li>레크리에이션 물품</li></ul></div>
      <div data-find="2호점 장비 빔프로젝터 2대 마이크 스피커 원형 테이블 미러볼"><h3>2호점 장비 <small>대관료 포함</small></h3><ul><li>200인치 레이저 빔프로젝터 2대</li><li>무선마이크 2대</li><li>4웨이 앰프·스피커</li><li>테이블·의자 350명분 (원형·사각)</li><li>레이저 미러볼</li><li>행사용품·레크리에이션 물품</li></ul></div>
      <div data-find="공통 시설 싱크대 냉장고 창고 와이파이 유선 랜 인터넷 엘리베이터 진행팀"><h3>두 공간 공통 시설</h3><ul><li>싱크대·냉장고</li><li>대형 창고</li><li>진행팀 공간·카운터</li><li>와이파이·유선 랜</li><li>엘리베이터 (1층에서 2층까지 바로)</li><li>건물 주차 ${g1.parking.spaces}여 대 <small>유료</small></li></ul></div>
    </div>
    <p class="gp-note">장비 수량과 연결 방법은 예약 확정 뒤 현장 안내와 함께 알려 드립니다. 목록에 없는 장비가 필요하면 문의 때 적어 주세요.</p>
  </div>
</section>

<section class="section sec-white sec-line" id="price">
  <div class="container">
    ${head('06', 'Pricing', '1인당으로 나눠 보는<br>대관 요금', `1호점과 2호점은 요금이 같습니다. 기준 인원 ${P.people.base}명이 대관료에 들어 있고 ${P.people.base + 1}명째부터 1명당 ${man(P.people.extra)}을 더하는 구조라, 인원이 많을수록 1인당 부담이 줄어듭니다.`)}
    <ul class="gp-kinds">${KINDS.map(k => `<li data-find="${k.label} ${k.time}"><b>${k.label}</b><span>${k.time}</span><p>${k.fit}</p></li>`).join('')}</ul>
    <div class="gp-price-tabs" data-gp-months role="tablist" aria-label="요금표 달 고르기" hidden>${MONTHS.map(([ym, label], i) => `<button type="button" role="tab" data-ym="${ym}" aria-selected="${i ? 'false' : 'true'}">${label}</button>`).join('')}</div>
    ${MONTHS.map(priceTable).join('\n    ')}
    <p class="gp-note">단위 만 원 · 대관료 부가세 포함 · 저녁 대관은 17–24시 사이 4시간 기준입니다. 300명·500명은 2호점에서 이용할 수 있습니다(1호점은 최대 ${g1.capacity.max}명). 새벽 05시부터 다음 날 07시까지 원하는 시간만 골라 대관할 수도 있고, 표에 없는 인원·시간이나 다른 달 일정은 <a class="read-more" href="/#date-first">날짜·견적 확인</a>에서 바로 계산됩니다. 선택 옵션과 이용 보증금(${man(P.deposit.amount)})은 따로입니다.</p>

    <div class="gp-calc" id="calc" data-gp-calc data-find="계산기 1인당 참가비 회비 인원 계산" hidden>
      <script type="application/json" data-gp-rates>${JSON.stringify(rates)}</script>
      <div class="gp-calc-form">
        <h3>우리 인원으로 계산해 보기</h3>
        <div class="gp-calc-fields">
          <label><span>인원</span><input type="number" inputmode="numeric" min="1" max="${g2.capacity.max}" step="1" value="100" data-k="n" aria-describedby="gp-calc-hint"></label>
          <label><span>달</span><select data-k="ym">${MONTHS.map(([ym, label]) => `<option value="${ym}">${label}</option>`).join('')}</select></label>
          <label><span>요일</span><select data-k="col">${COLS.map(col => `<option value="${col}">${colLong[col]}</option>`).join('')}</select></label>
          <label><span>대관 방식</span><select data-k="kind">${KINDS.map(k => `<option value="${k.id}">${k.label} (${k.time})</option>`).join('')}</select></label>
        </div>
        <p class="hint" id="gp-calc-hint">공휴일과 연휴, 12월 일부 날짜는 요금이 다를 수 있습니다. 날짜가 정해졌다면 날짜·견적 확인이 가장 정확합니다.</p>
      </div>
      <div class="gp-calc-out" aria-live="polite">
        <div><span>대관료 (부가세 포함)</span><b data-o="sum">—</b></div>
        <div><span>1인당</span><b data-o="per">—</b></div>
        <p data-o="hall"></p>
        <a class="btn btn-primary" href="/#date-first">날짜 넣고 정확한 금액 보기 <span class="arrow">→</span></a>
      </div>
    </div>

    <div class="gp-price-2">
      <div id="options" data-find="선택 옵션 현장 매니저 청소 뒷정리 테이블 세팅 1회용 현수막 X배너">
        <h3 class="gp-h3">필요한 것만 더하는 선택 옵션 <small>부가세 포함</small></h3>
        <table class="gp-table gp-opt"><tbody>${P.options.map(o => `<tr><th scope="row">${esc(o.label)}<small>${esc(o.desc)}</small></th><td>${won(o.price)} <small>/ ${esc(o.unit)}</small></td></tr>`).join('')}</tbody></table>
        <p class="gp-note">사진 기사, 사전 짐 보관, 사회자·강연자 섭외는 상담으로 정합니다.</p>
      </div>
      <div id="partner" data-find="제휴 할인 정기 모임 조찬 팝업 전시 촬영 협찬">
        <h3 class="gp-h3">여러 번 여는 행사 · 함께 여는 행사</h3>
        <ul class="gp-perks">
          <li><b>정기 모임</b><p>매주·격주·매월 여는 모임을 4회 이상 미리 예약하시면 별도 할인을 안내해 드립니다.</p></li>
          <li><b>조찬 모임 · 평일 정기 모임</b><p>이른 아침과 평일에 여는 모임은 제휴 할인 혜택이 있습니다. 새벽 05시부터 잡을 수 있습니다.</p></li>
          <li><b>기획·대행사 · 기관 · 브랜드 · 커뮤니티 제휴</b><p>함께 여는 행사는 연간 건수와 규모, 홍보 범위를 듣고 요금표와 별도로 조건을 정합니다.</p></li>
          <li><b>팝업 · 전시 · 촬영</b><p>며칠씩 쓰는 행사와 촬영은 성격과 기간에 맞춰 조건을 따로 안내합니다.</p></li>
        </ul>
        <p class="gp-note">조건은 행사마다 다르게 정해서 이 화면에는 할인율을 적지 않았습니다. <a class="read-more" href="/inquiry/?type=partner">제휴·협력 제안 남기기 →</a></p>
      </div>
    </div>
    <div class="row mt-3"><a class="btn btn-light btn-sm" href="/spaces/megaspot-gundae/pricing/">1호점 요금표 전체</a><a class="btn btn-light btn-sm" href="/spaces/megaspot-gundae-2/pricing/">2호점 요금표 전체</a><a class="read-more" href="/contents/save-venue-cost/">대관비 줄이는 7가지 방법 →</a></div>
  </div>
</section>

<section class="section" id="food">
  <div class="container">
    ${head('07', 'Food &amp; services', '음식과 진행도<br>한 창구에서', '음식은 맡기셔도 되고 직접 준비하셔도 됩니다. 사회자 섭외부터 참가자 모집까지, 필요한 만큼만 붙이시면 됩니다.')}
    <div class="gp-food">
      <a class="gp-food-card" href="/catering/" data-find="출장뷔페 뷔페 식사 다과 파티 갈비탕 상차림">
        <b>출장뷔페</b><span class="p">1인 ${won(buffetMin)}~${won(buffetMax)}</span>
        <ul><li>VIP 스페셜 1인 ${won(F.course('vip').price)}</li><li>다과 파티 1인 ${won(F.partyFrom)}부터 · 갈비탕 상차림 1인 ${won(F.course('galbi').price)}</li><li>주문 ${F.C.minPeople}명부터 · 세팅·식기·철수까지 진행</li></ul>
        <small>부가세 별도 · 주문 1건마다 출장·세팅비 ${man(F.C.delivery.fee)}</small><em>메뉴와 사진 보기 →</em>
      </a>
      <a class="gp-food-card" href="/reception/" data-find="케이터링 다과 핑거푸드 샌드위치 도시락 리셉션">
        <b>출장 케이터링</b><span class="p">1인 ${won(Math.min(...F.rc))}~${won(Math.max(...F.rc))}</span>
        <ul><li>샌드위치·다과·핑거푸드 구성</li><li>강연 · 회의 · 리셉션에</li><li>구성과 수량은 행사에 맞춰 상담</li></ul>
        <small>부가세 별도 · 코스 기준</small><em>구성 보기 →</em>
      </a>
      <a class="gp-food-card" href="/cocktail/" data-find="칵테일 바 바텐더 주류 술 생맥주 바베큐">
        <b>칵테일 바 · 바베큐 · 생맥주</b><span class="p">칵테일 100잔 ${man(F.cocktail[0])}부터</span>
        <ul><li>칵테일 200 · 300 · 400잔 ${man(F.cocktail[1])} · ${man(F.cocktail[2])} · ${man(F.cocktail[3])}</li><li>통돌이 바베큐 ${esc(F.bbqHalf.size)}(${esc(F.bbqHalf.people)}) ${man(F.bbqHalf.price)}부터</li><li>생맥주 ${esc(F.C.beer.unit)} ${man(F.C.beer.price)}</li></ul>
        <small>부가세 별도 · 칵테일은 바텐더 출장·제조비 ${man(F.bartender)} 추가</small><em>패키지 보기 →</em>
      </a>
    </div>
    <div class="gp-food-2">
      <div class="notice" data-find="외부 음식 주류 반입 직접 준비 싱크대 냉장고"><div><b>직접 준비하셔도 됩니다</b><br>외부 음식·음료와 주류를 가져오실 수 있고, 준비 공간에 싱크대와 냉장고가 있습니다. 1회용 세트(1인 ${won(opt('disposable').price)})와 뒷정리 옵션을 더하면 정리 부담도 줄어듭니다.</div></div>
      <div class="gp-sum" data-find="예산 예시 총액 송년회 100명 합계"><b>예산 예시 · 평일 저녁 100명 송년회</b><span>대관 4시간 ${dinner.man} + 클래식 뷔페 ${man(buffet100)}</span><strong>합계 ${man(dinnerAll)} · 1인 ${per(dinnerAll, 100)}</strong><small>${refLabel} 기준 · 부가세 포함 · 옵션과 보증금 별도</small></div>
    </div>
    <h3 class="gp-h3">진행을 돕는 서비스</h3>
    <div class="gp-svc">
      <a href="/mc/" data-find="사회자 MC 아나운서 강사 섭외 레크리에이션 통역"><b>사회자·아나운서·강사 섭외</b><p>기념식 사회, 포럼 진행, 송년회 레크리에이션, 직원 특강, 영어·중국어·일본어 진행까지. 요청은 무료이고 출연료는 견적으로 안내합니다.</p><em>진행자 둘러보기 →</em></a>
      <a href="/planning/" data-find="행사 준비 대행 기획 맡기기 원스톱"><b>행사 준비 맡기기</b><p>공간, 식음료, 진행자, 현장 진행, 현수막과 리플렛까지 한 담당자가 구성과 견적을 제안합니다. 기획 수수료는 따로 받지 않습니다.</p><em>조건 남기기 →</em></a>
      <a href="/kit/" data-find="초대장 모임 키트 웰컴 스크린 추첨 퀴즈 빙고 참석 응답"><b>모임 초대장 · 모임 키트</b><p>날짜·장소·길찾기·주차 안내가 붙은 초대장으로 참석 응답을 모으고, 당일에는 웰컴 스크린·추첨·퀴즈·빙고를 화면에 띄웁니다. 무료입니다.</p><em>모임 키트 보기 →</em></a>
      <a href="/meetups/start/" data-find="참가자 모집 페이지 신청 대기 명단"><b>참가자 모집 페이지</b><p>날짜·장소·정원을 적으면 참가 신청 페이지가 만들어집니다. 정원이 차면 대기 신청을 받고 명단을 내려받습니다. 무료입니다.</p><em>모임 올리기 →</em></a>
    </div>
    <div class="gp-banner" id="banner" data-find="현수막 규격 크기 사이즈 X배너">
      <h3 class="gp-h3">현수막 규격 <small>단위 mm · 가로 × 높이</small></h3>
      <ul><li><span>1호점 복도</span>7,450 × 2,370</li><li><span>1호점 실내 벽면</span>5,300 × 1,700</li><li><span>1호점 실내 창문 한 짝</span>1,720 × 2,180</li><li><span>2호점 오른쪽 대형 창문</span>8,020 × 2,800~2,850</li><li><span>2호점 왼쪽 대형 창문</span>가로 3,630</li></ul>
      <p class="gp-note">현수막(${man(opt('banner').price)})과 X배너(${man(opt('xbanner').price)})는 디자인까지 포함해 제작해 드립니다. 직접 제작해 오실 때는 설치 위치와 고정 방식을 운영팀과 먼저 확인해 주세요.</p>
    </div>
  </div>
</section>

<section class="section sec-white sec-line" id="pay">
  <div class="container">
    ${head('08', 'Payment &amp; refund', '결제와 계약,<br>증빙과 환불', '회사나 학교 예산으로 진행하는 행사는 서류가 먼저입니다. 결제 일정과 받을 수 있는 서류, 취소 기준을 정리했습니다.')}
    <div class="gp-pay">
      <ol class="gp-pay-flow">
        <li data-find="예약금 예약 확정 예약번호"><b>예약금 결제로 확정</b><p>예약금을 결제하시면 예약번호가 나오고 날짜가 확정됩니다. 문의만으로는 날짜가 잡히지 않습니다.</p></li>
        <li data-find="잔금 결제 일정 15일"><b>잔금은 이용일 15일 전까지</b><p>이용일이 가까운 예약은 확정할 때 함께 결제합니다. 온라인 결제와 계좌 입금으로 진행합니다.</p></li>
        <li data-find="보증금 환급 반환"><b>이용 보증금 ${man(P.deposit.amount)}</b><p>이용료와 따로 받고, 이용 뒤 기본 정리와 파손·오염 여부를 확인한 다음 돌려 드립니다.</p></li>
        <li data-find="견적서 예약확정서 계약서 세금계산서 법인 결제 법인카드 증빙 서류"><b>서류와 법인 결제</b><p>견적서, 예약확정서, 대관 계약서(전자 서명), 세금계산서를 드립니다. ${esc(P.corporate)}</p></li>
      </ol>
      <div class="gp-refund" id="refund" data-find="환불 규정 취소 위약금">
        <h3 class="gp-h3">취소·환불 기준</h3>
        <table class="gp-table"><thead><tr><th scope="col">취소 시점</th><th scope="col">환불</th></tr></thead><tbody>${P.refund.map(r => `<tr><th scope="row">${esc(r.k)}</th><td>${r.rate ? Math.round(r.rate * 100) + '%' : '환불 없음'}${r.note ? ` <small>${esc(r.note)}</small>` : ''}</td></tr>`).join('')}</tbody></table>
        <p class="gp-note">${esc(P.refundNote)} 대관료는 부가세 포함 금액이며, 출장뷔페·케이터링·칵테일은 부가세 별도입니다. <a class="read-more" href="/guide/">이용 안내 전체 보기 →</a></p>
      </div>
    </div>
  </div>
</section>

<section class="section" id="steps">
  <div class="container">
    ${head('09', 'Process', '문의부터 행사 뒤<br>정산까지 여섯 단계', '아직 날짜가 정해지지 않았어도 상담할 수 있습니다. 아래 여섯 가지를 보내 주시면 한 번에 답해 드립니다.')}
    <ol class="gp-steps">
      <li><b>문의</b><p>날짜·시간·인원과 행사 성격을 알려 주세요.</p></li>
      <li><b>일정 확인·답사</b><p>비어 있는지 확인하고, 원하시면 무료 답사를 잡습니다.</p></li>
      <li><b>견적 안내</b><p>공간·옵션·식음료를 항목별로 정리해 드립니다.</p></li>
      <li><b>결제·확정</b><p>예약금 결제로 날짜가 확정됩니다. 계약서도 드립니다.</p></li>
      <li><b>준비</b><p>최종 인원·배치·음식·장비를 다시 확인합니다.</p></li>
      <li><b>행사·정산</b><p>이용 뒤 보증금을 돌려 드리고 후기를 나눕니다.</p></li>
    </ol>
    <div class="gp-timeline" id="timeline" data-find="시간표 진행표 타임테이블 식순 일정 예시 총회 정모 송년회 시상식">
      <h3 class="gp-h3">행사 당일 시간표 예시</h3>
      <p class="gp-note">행사를 누르면 시간표가 펼쳐집니다. 실제 일정은 상담에서 함께 조정합니다.</p>
      <div class="acc">${TIMELINES.map(([name, spec, rows, tip]) => `<details><summary>${esc(name)}<small>${esc(spec)}</small></summary><div class="body"><ol>${rows.map(([at, what]) => `<li><time>${at}</time><span>${esc(what)}</span></li>`).join('')}</ol><p>${esc(tip)}</p></div></details>`).join('')}</div>
    </div>
    <div class="gp-tpl" id="template" data-find="문의 양식 템플릿 문의 방법 복사">
      <div>
        <h3>이렇게 보내 주시면 한 번에 답해 드립니다</h3>
        <p>아래 양식을 복사해 카카오톡이나 메일에 붙여 넣고 빈칸만 채워 보내세요. 모르는 항목은 비워 두셔도 됩니다. 평일 10:00–19:00에는 보통 2시간 안에 첫 답을 드립니다.</p>
        <div class="row">
          <button class="btn btn-primary" type="button" data-gp-copy="#gp-tpl-text" data-gp-done="문의 양식을 복사했습니다. 카카오톡이나 메일에 붙여 넣으세요.">문의 양식 복사</button>
          <a class="btn btn-kakao" href="${KAKAO}" target="_blank" rel="noopener" data-kakao>${kakaoIco}카카오톡 열기</a>
          <a class="btn btn-light" href="/inquiry/">홈페이지 문의서</a>
        </div>
      </div>
      <pre id="gp-tpl-text" tabindex="0">[메가스팟 대관 문의]
1. 행사 날짜: (후보 날짜도 좋습니다)
2. 이용 시간: (준비·정리 포함)
3. 예상 인원:
4. 행사 성격: (예: 송년회, 총회, 팬미팅, 강연)
5. 필요한 것: (식사, 사회자, 현수막 등)
6. 단체·회사 이름 / 담당자 이름과 연락처:</pre>
    </div>
    <div class="gp-cases" id="cases" data-find="사례 레퍼런스 열린 행사 실제 행사 후기">
      <h3 class="gp-h3">메가스팟에서 이런 행사가 열렸습니다</h3>
      <div class="tags">${['가수 데뷔 기념 팬미팅', '게임 세계 대회 단체 관람', '여행사 글로벌 네트워킹 파티', '기관 회원 연말 파티', '대학원 학생회 겨울 갈라', '학생 단체 결산총회', '커뮤니티 정기 초청 강연', '청년 네트워킹 디너', '새해맞이 DJ 파티'].map(t => `<span class="tag">${t}</span>`).join('')}</div>
      <p class="gp-note">주최 측이 공개한 행사만 소개합니다. 현장 사진은 <a class="read-more" href="/events/">행사 사례 →</a>에서 호점별로 볼 수 있습니다.</p>
    </div>
  </div>
</section>

<section class="section sec-white sec-line" id="access">
  <div class="container">
    ${head('10', 'Location &amp; parking', '오시는 길과<br>주차', '참석자에게 보낼 길 안내는 예약 확정 뒤 링크로 드립니다. 아래 안내 화면을 그대로 공유하셔도 됩니다.')}
    <div class="gp-access">
      <dl>
        <div data-find="주소 지번 도로명"><dt>주소</dt><dd>${esc(PLACE.full)}<small>지번 ${esc(PLACE.jibun)}</small></dd></div>
        <div data-find="지하철 건대입구역 2호선 7호선"><dt>지하철</dt><dd>2·7호선 건대입구역 인근</dd></div>
        <div data-find="주차장 주차 대수 입구"><dt>건물 주차</dt><dd>${g1.parking.spaces}여 대 (유료)<small>GS THE FRESH 옆 차단기로 들어와 1층(전면·뒤편)과 4층 옥상에 댑니다</small></dd></div>
        <div data-find="주차권 주차비 주차 요금 당일권 24시간권"><dt>메가스팟 주차권</dt><dd>1시간 4,000원(1~6시간권) · 당일권 30,000원 · 24시간권 40,000원<small>주차 뒤 차량번호로 결제하면 자동 등록되고, 최대 10대를 한 번에 결제합니다</small></dd></div>
        <div data-find="엘리베이터 짐 반입"><dt>엘리베이터</dt><dd>1층에서 2층까지 바로 올라옵니다<small>1호점과 2호점은 2층에 나란히 있습니다</small></dd></div>
      </dl>
      <div class="gp-access-btns">
        <a class="btn btn-light" href="https://map.naver.com/p/search/${encodeURIComponent(PLACE.road)}" target="_blank" rel="noopener">네이버 지도에서 보기 ↗</a>
        <a class="btn btn-light" href="/parking/">오시는 길·주차 안내 →</a>
        <a class="btn btn-light" href="/parking/purchase/">주차권 구매·차량 등록 →</a>
      </div>
    </div>
  </div>
</section>

<section class="section" id="faq">
  <div class="container">
    ${head('11', 'FAQ', '담당자들이<br>먼저 묻는 질문', `질문 ${faqFlat.length}개를 주제별로 모았습니다. 위쪽 찾기 칸에 낱말을 넣으면 해당하는 질문만 골라 볼 수 있습니다.`)}
    <p class="gp-faq-state" data-gp-faq-state hidden></p>
    <div class="gp-faq">
      ${FAQ.map(([group, list]) => `<div class="gp-faq-group"><h3>${group}</h3><div class="acc">${list.map(([q, a]) => `<details id="q-${++qn}" data-gp-faq><summary>${esc(q)}</summary><div class="body">${esc(a)}</div></details>`).join('')}</div></div>`).join('\n      ')}
    </div>
    <p class="gp-note">찾는 내용이 없으면 <a class="read-more" href="/help/">자주 묻는 질문 모음 →</a>에서 더 찾아보거나 카카오톡으로 물어봐 주세요.</p>
  </div>
</section>

<section class="section sec-white sec-line" id="contact">
  <div class="container">
    <div class="gp-contact">
      <div>
        <div class="eyebrow">Contact</div>
        <h2 class="h-l mt-1">다음 행사, 날짜와 인원만<br>알려 주세요</h2>
        <p class="lead mt-2">맞는 홀과 배치, 금액과 제휴 조건까지 정리해서 답해 드립니다. 문의만으로는 날짜가 확정되지 않고 비용도 들지 않습니다.</p>
        <ul class="gp-contact-info">
          <li><span>상담 시간</span>평일 10:00–19:00 · 카카오톡은 언제든 남겨 주세요</li>
          <li><span>이메일</span><a href="mailto:${MAIL}">${MAIL}</a></li>
          <li><span>주소</span>${esc(PLACE.full)}</li>
          <li><span>이 안내 주소</span><code>megaspot.kr/group</code> <button class="btn btn-light btn-sm" type="button" data-gp-copy-text="${url}" data-gp-done="안내 주소를 복사했습니다.">주소 복사</button></li>
        </ul>
        <div class="gp-docs" data-find="자료 소개서 PDF 요금표 도면 다운로드 내려받기">
          <b>함께 보면 좋은 자료</b>
          <a href="${TOUR1}">1호점 3D 둘러보기</a>
          <a href="${TOUR2}" target="_blank" rel="noopener">2호점 3D 공간투어 ↗</a>
          <a href="/docs/?type=space">공간소개서 PDF 만들기</a>
          <a href="/spaces/megaspot-gundae/pricing/">1호점 요금표</a>
          <a href="/spaces/megaspot-gundae-2/pricing/">2호점 요금표</a>
          <a href="/assets/docs/megaspot-gundae-floorplan-v01.pdf">1호점 도면 PDF</a>
          <a href="/assets/docs/megaspot-catering-guide.pdf">출장뷔페 안내 PDF</a>
          <a href="/events/">열린 행사 보기</a>
        </div>
      </div>
      <div class="gp-ways">
        <a class="main" href="/#date-first"><b>예약하기</b><small>날짜와 인원을 넣으면 두 홀 금액이 바로 나오고 예약 신청까지 이어집니다</small><span class="go">→</span></a>
        <a href="${KAKAO}" target="_blank" rel="noopener" data-kakao><b>카카오톡 문의</b><small>메가스팟 카카오톡 채널 1:1 채팅 · 가장 빠른 답변</small><span class="go">↗</span></a>
        <a href="/inquiry/"><b>예약·견적 문의서</b><small>홈페이지에서 조건을 적어 보내기 · 담당자가 연락드립니다</small><span class="go">→</span></a>
        <a href="/visit/"><b>사전답사 신청</b><small>원하는 날짜와 시간을 골라 신청 · 답사는 무료</small><span class="go">→</span></a>
        <a href="/catering/"><b>출장뷔페·케이터링</b><small>메뉴와 금액을 보고 대관과 함께 신청</small><span class="go">→</span></a>
        <a href="/inquiry/?type=partner"><b>제휴문의</b><small>정기 행사, 대행사·기관·커뮤니티 제휴 조건 상담</small><span class="go">→</span></a>
        <a href="mailto:${MAIL}?subject=${encodeURIComponent('[단체 행사 문의] ')}"><b>이메일 문의</b><small>${MAIL}</small><span class="go">→</span></a>
      </div>
    </div>
  </div>
</section>`;

  const graph = [
    { '@type': 'WebPage', '@id': url + '#webpage', url, name: GROUP.title, description: GROUP.desc, inLanguage: 'ko', isPartOf: { '@id': SITE + '/#website' }, about: [{ '@id': SITE + '/spaces/megaspot-gundae/#venue' }, { '@id': SITE + '/spaces/megaspot-gundae-2/#venue' }], primaryImageOfPage: SITE + '/assets/img/views/m/v08.jpg', dateModified: GROUP.updated,
      audience: { '@type': 'Audience', audienceType: '기업·기관·학교·동아리·팬클럽·커뮤니티 행사 담당자' }, speakable: { '@type': 'SpeakableSpecification', cssSelector: ['.gp-glance'] } },
    h.crumbsLd(url, [['단체 행사 안내', GROUP.path]]),
    h.faqLd(url, faqFlat)
  ];
  return { main, graph, faq: faqFlat, who: WHO.map(w => w.id), cells: MONTHS.flatMap(([ym]) => COLS.flatMap(col => KINDS.flatMap(k => HEADS.map(n => ({ ym, col, kind: k.id, n, sum: total(ym, col, k.id, n) }))))) };
}
