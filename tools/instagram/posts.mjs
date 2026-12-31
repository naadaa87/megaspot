// 메가스팟 인스타그램(@megaspot.kr)에서 고른 게시물 (2026-12-31)
//
// 여기 있는 게시물은 사진·영상을 저장소에 함께 담아, 인스타그램이 느리거나 연결이 끊겨도 그대로 보입니다.
// 이후에 올리는 게시물은 관리자 › 인스타그램에서 가져와 공개합니다(functions/api/_instagram.js).
// 고친 뒤: node tools/instagram/build.mjs → node tools/asset-version.mjs
//
// 사진: assets/img/instagram/<code>-<번호>.webp (표지는 <code>-cover.webp) · 영상: assets/video/instagram/<code>.mp4
export const ACCOUNT = { handle: 'megaspot.kr', url: 'https://www.instagram.com/megaspot.kr/' };
export const CATS = { hall1: '건대 1호점', hall2: '건대 2호점', food: '식음료', tip: '행사 준비', host: '공간 등록' };
const DATE = { label: '날짜·견적 확인', href: '/#date-first' };
const HALL1 = { label: '1호점 날짜·견적 확인', href: '/spaces/megaspot-gundae/#estimate' };
const HALL2 = { label: '2호점 날짜·견적 확인', href: '/spaces/megaspot-gundae-2/#estimate' };
const FOOD = { label: '식음료 안내 보기', href: '/catering/' };
const PRICE_NOTE = '영상 속 금액은 만들 당시 기준입니다. 지금 금액은 식음료 안내에서 확인해 주세요.';

// slides: 사진 번호와 사진 속 문구(화면을 읽어 주는 기능과 검색용)
export const POSTS = [
  { code: 'Dg7tKOwSku4', kind: 'reel', at: '2026-12-14', sec: 35, cats: ['hall1', 'hall2'], home: true, title: '건대입구 모임공간 총정리',
    text: '1호점과 2호점의 규모, 기본 장비, 식음료와 주차까지 35초에 담았습니다.', note: PRICE_NOTE, cta: DATE },
  { code: 'Dg331qNz6Uu', kind: 'reel', at: '2026-12-13', sec: 32, cats: ['hall1'], home: true, title: '건대 1호점 둘러보기',
    text: '최대 200명이 모이는 홀입니다. 낮의 통창과 저녁 조명, 200인치 빔프로젝터를 볼 수 있습니다.', cta: HALL1 },
  { code: 'Dg5IyJxTvpZ', kind: 'reel', at: '2026-12-13', sec: 42, cats: ['hall2'], home: true, title: '건대 2호점 둘러보기',
    text: '최대 500명이 모이는 400평 홀입니다. 강의식, 연회식, 원형 테이블 배치와 진행팀 공간을 소개합니다.', cta: HALL2 },
  { code: 'Dg4FkvizqnS', kind: 'reel', at: '2026-12-13', sec: 30, cats: ['hall1', 'tip'], home: true, title: '1호점에서 열 수 있는 행사',
    text: '강연과 워크숍, 팬모임, 전시, 공연까지 테이블 배치에 따라 달라지는 모습입니다.', cta: HALL1 },
  { code: 'Dg43KEmT38m', kind: 'reel', at: '2026-12-13', sec: 43, cats: ['hall2', 'tip'], title: '2호점에서 열 수 있는 행사',
    text: '컨퍼런스, 박람회, 송년회처럼 수백 명이 모이는 행사에 맞춘 배치를 모았습니다.', cta: HALL2 },
  { code: 'Dg6OA1lSRMA', kind: 'reel', at: '2026-12-14', sec: 35, cats: ['food'], title: '행사 음식, 따로 부르는 법',
    text: '출장뷔페, 케이터링, 출장 칵테일은 공간을 대관하지 않아도 주문할 수 있습니다.', note: PRICE_NOTE, cta: FOOD },
  { code: 'DgrpNNrEiAP', kind: 'post', at: '2026-12-08', cats: ['hall1', 'hall2', 'food'], title: '큰 모임의 장소부터 식사까지',
    text: '두 호점의 규모와 장비, 연회 세팅, 식음료, 주차, 사전답사를 10장으로 정리했습니다.', cta: DATE,
    slides: [[0, '큰 모임의 장소부터 식사까지. 건대 1호점 최대 200명, 건대 2호점 최대 500명'], [1, '건대 1호점. 190평, 최대 200명. 워크숍·세미나·네트워킹'], [2, '건대 2호점. 400평, 최대 500명. 총회·컨퍼런스·송년회'],
      [3, '200인치 스크린과 레이저 빔프로젝터. 1호점 1대, 2호점 2대. 마이크·음향은 기본 제공'], [4, '2호점 테이블보·의자커버·레이스 러너 연회 세팅'], [5, '출장뷔페 연계 상담. 메뉴 선택부터 세팅·철수까지'],
      [6, '다과·핑거푸드·도시락 케이터링 구성 상담'], [7, '2·7호선 건대입구역 인근. 건물 공용 주차 120여 대, 유료'], [8, '예약 전 사전답사 신청 가능. 좌석 배치·행사 동선·장비 위치 확인'], [9, '행사 날짜, 이용 시간, 예상 인원으로 예약 가능 여부와 예상 금액 확인']] },
  { code: 'DgDI_Z4Eqjr', kind: 'post', at: '2026-11-23', cats: ['hall2'], title: '우리 행사에 400평을 펼치다',
    text: '2호점의 넓은 홀, 200인치 빔프로젝터 2대, 원형 테이블 연회 배치를 볼 수 있습니다.', cta: HALL2,
    slides: [[0, '우리 행사에 400평을 펼치다. 세미나·워크숍·총회·전시'], [2, '200인치 레이저 빔프로젝터 2대. 공간료에 포함'], [3, '무선마이크 2대, 4웨이 앰프·스피커, 테이블·의자 350명분'], [7, '송년회·시상식·동문회·단체 연회 배치 예시'],
      [4, '공간부터 식사까지. 출장뷔페·케이터링·출장 칵테일 상담'], [5, '건대입구역 인근, 건물 주차 120여 대. 주차 요금 별도'], [6, '답사·대관 문의에 필요한 날짜, 시간, 인원, 행사 내용']] },
  { code: 'DfCqzGHSUdt', kind: 'post', at: '2026-10-28', cats: ['hall1'], title: '이번 모임은 우리끼리 넓게',
    text: '190평 1호점을 한 팀이 단독으로 이용합니다.', cta: HALL1, slides: [[0, '이번 모임은 우리끼리 넓게. 메가스팟 건대 1호 190평 단독 대관']] },
  { code: 'DfMwLbHkhUY', kind: 'post', at: '2026-11-01', cats: ['food', 'hall1'], title: '장소 다음 고민, 식사',
    text: '코스별 메뉴와 인원에 따른 예상 금액을 홈페이지에서 미리 볼 수 있습니다.', cta: FOOD,
    slides: [[0, '장소 다음 고민, 식사. 대관과 출장뷔페를 함께 상담하세요'], [1, '메뉴부터 예상 금액까지 홈페이지에서 먼저 살펴보세요'], [2, '모임과 식사를 같은 공간에서. 1호점 긴 테이블 식사 세팅'], [3, '모여 앉으면 할 이야기가 참 많죠. 1호점 저녁 모임']] },
  { code: 'De6lIboEmQV', kind: 'post', at: '2026-10-25', cats: ['tip', 'hall1'], title: '송년회 준비, 무엇부터 정할까',
    text: '기본 장비와 주차, 문의할 때 알려 주시면 좋은 내용을 정리했습니다.', cta: DATE,
    slides: [[0, '올해 송년회, 조금 더 특별하게. 함께 보고, 웃고, 이야기하는 시간'], [1, '행사에 필요한 기본 장비. 200인치 스크린, 무선마이크, 스피커·앰프, 와이파이'], [2, '차 가져와도 되나요? 건물 내 최대 120대 주차 가능. 이용 조건과 요금은 예약 시 확인'],
      [3, '대관 문의는 이용 날짜, 시작·종료 시간, 예상 인원, 모임·행사 내용을 보내 주세요'], [4, '날짜는 정했는데 장소는 아직? 공간 규모, 스크린·음향, 주차 확인']] },
];
// 홈페이지에 넣지 않는 게시물 — 자동으로 가져올 때도 건너뜁니다
export const SKIP = {
  DgFitvtElzB: '호스트 모집(2026-11-23): 입점 조건이 바뀌기 전 내용이라 지금 안내와 다름',
};
// 호점 상세 화면에 넣는 게시물
export const VENUE_PICKS = { 1: ['Dg331qNz6Uu', 'Dg4FkvizqnS', 'Dg7tKOwSku4'], 2: ['Dg5IyJxTvpZ', 'Dg43KEmT38m', 'Dg7tKOwSku4'] };
