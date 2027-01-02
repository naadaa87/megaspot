// 행사 사례(/events/) 내용 — 메가스팟에서 열린 행사의 현장 사진과 기사·주최 측 게시물
//
// 행사를 더하거나 고칠 때는 이 파일만 고치고 `node tools/events/build.mjs` 를 돌립니다.
//  · 지난 행사만 화면에 나옵니다. ASOF(기준일)를 오늘로 바꾸고 다시 만들면 그날까지 끝난 행사가 나옵니다.
//  · 지난 행사의 글에는 날짜·요일·시각을 적지 않습니다. date·start·end 는 정렬과 나누기에만 씁니다.
//  · 주최 측이 공개한 안내·보도·현장 기록으로 확인한 내용만 적습니다. 확인하지 못한 인원·금액은 적지 않습니다.
//  · 주최 측 담당자 이름·전화번호·입금 계좌, 참석자 실명은 넣지 않습니다 (tests/events.test.mjs 가 확인합니다).
//  · 참석자 얼굴은 가림 처리한 사진만 쓰고, 얼굴 처리 안내 문구는 화면에 적지 않습니다.
//
// 행사 한 건
//  name   사진 위와 카드에 쓰는 짧은 이름        use    공간을 꾸민 방식 한 줄
//  cover  기사 카드의 사진                     photos 사진 창에 나오는 사진(dir 폴더의 photo-NN · thumb-NN)
//  videos 무음 영상   credit 사진·영상 출처    sources press(기사) · host(주최 측 게시물)

export const ASOF = '2027-01-02';

export const VENUES = {
  g1: { space: 'megaspot-gundae', label: '건대 1호점', path: '/spaces/megaspot-gundae/' },
  g2: { space: 'megaspot-gundae-2', label: '건대 2호점', path: '/spaces/megaspot-gundae-2/' },
};

export const TYPES = {
  fan: '팬미팅·팬 이벤트',
  dinner: '네트워킹 디너',
  networking: '네트워킹·교류',
  viewing: '뷰잉파티·단체 관람',
  hackathon: '해커톤·경진대회',
  campus: '대학 행사',
  public: '기관·단체 프로그램',
  talk: '강연·정기 모임',
  corporate: '기업 송년회',
  party: '연말·새해 파티',
};

export const HUB = {
  title: '행사 사례 | 메가스팟 건대 1호·2호점 현장 사진',
  og: '메가스팟 행사 사례 — 건대 1호·2호점 현장 사진',
  desc: '메가스팟 건대 1호점·2호점에서 열린 행사의 현장 사진입니다. 송년회, 팬미팅, 네트워킹 디너, 뷰잉파티, 대학 갈라에서 홀과 무대, 테이블, 포토존을 어떻게 꾸몄는지 살펴보세요.',
  keywords: '메가스팟 행사 사례, 메가스팟 레퍼런스, 메가스팟 현장 사진, 메가스팟 이벤트, 메가스팟 건대 1호점, 메가스팟 건대 2호점, 건대 행사장, 건대 팬미팅 장소, 건대 송년회 장소',
  h1: '메가스팟 행사 사례',
  lead: '실제 행사 사진으로 공간을 살펴보세요.',
};

// 사진 그리드 — [행사, 사진 번호('v0' 은 첫 번째 영상), 크기]
//  크기: b 가로 2칸·세로 2칸 · w 가로 2칸 · t 세로 2칸 · '' 한 칸
//  first 는 처음 보이는 사진, more 는 '사진 더 보기'를 누르면 이어지는 사진입니다.
//  PC(4칸)와 모바일(2칸) 모두 빈칸이 없게 맞췄습니다. 고친 뒤 시험(tests/events.test.mjs)이 빈칸을 확인합니다.
export const GRID = {
  all: { first: [
    ['hanatour-global-mingling-time-2026', 7, 'b'],
    ['gsis-winter-gala-2026', 1, 't'],
    ['air-year-end-party-2026', 5, ''],
    ['hanatour-global-mingling-time-2026', 9, ''],
    ['gwangjin-solo-christmas-2026', 4, 't'],
    ['shadowverse-wgp-viewing-2026', 3, 'w'],
    ['gwangjin-jci-inauguration-2026', 4, ''],
    ['rocky-fanmeeting-2026', 17, 'b'],
    ['gsis-winter-gala-2026', 6, ''],
    ['gsis-winter-gala-2026', 8, ''],
    ['air-year-end-party-2026', 2, ''],
    ['new-year-party-2026', 'v0', 'w'],
    ['gsis-winter-gala-2026', 5, 'w'],
  ], more: [
    ['air-year-end-party-2026', 7, 'w'],
    ['shadowverse-wgp-viewing-2026', 5, ''],
    ['gsis-winter-gala-2026', 3, ''],
    ['hanatour-global-mingling-time-2026', 6, ''],
    ['gsis-winter-gala-2026', 12, ''],
    ['gwangjin-solo-christmas-2026', 1, 'w'],
    ['rocky-fanmeeting-2026', 14, 'w'],
    ['air-year-end-party-2026', 10, ''],
    ['gsis-winter-gala-2026', 10, ''],
    ['shadowverse-wgp-viewing-2026', 4, 'w'],
    ['gwangjin-jci-inauguration-2026', 1, 'w'],
    ['the-table-2026', 1, 'w'],
    ['hanatour-global-mingling-time-2026', 2, 'w'],
  ] },
  g1: { first: [
    ['hanatour-global-mingling-time-2026', 7, 'b'],
    ['gsis-winter-gala-2026', 1, 't'],
    ['gsis-winter-gala-2026', 6, ''],
    ['hanatour-global-mingling-time-2026', 9, ''],
    ['gwangjin-solo-christmas-2026', 4, 't'],
    ['shadowverse-wgp-viewing-2026', 3, 'w'],
    ['gsis-winter-gala-2026', 10, ''],
    ['gwangjin-solo-christmas-2026', 3, 'b'],
    ['hanatour-global-mingling-time-2026', 6, ''],
    ['gsis-winter-gala-2026', 8, ''],
    ['shadowverse-wgp-viewing-2026', 5, ''],
    ['hanatour-global-mingling-time-2026', 8, 'w'],
    ['gsis-winter-gala-2026', 5, 'w'],
  ], more: [
    ['gwangjin-solo-christmas-2026', 1, 'w'],
    ['gsis-winter-gala-2026', 3, ''],
    ['gsis-winter-gala-2026', 12, ''],
    ['hanatour-global-mingling-time-2026', 10, ''],
    ['shadowverse-wgp-viewing-2026', 2, ''],
    ['shadowverse-wgp-viewing-2026', 4, 'w'],
    ['new-year-party-2026', 'v0', 'w'],
    ['the-table-2026', 1, 'w'],
    ['hanatour-global-mingling-time-2026', 2, 'w'],
    ['gsis-winter-gala-2026', 15, ''],
    ['hanatour-global-mingling-time-2026', 4, ''],
    ['gwangjin-solo-christmas-2026', 2, 'w'],
    ['gsis-winter-gala-2026', 7, 'w'],
  ] },
  g2: { first: [
    ['rocky-fanmeeting-2026', 17, 'b'],
    ['gwangjin-jci-inauguration-2026', 4, 'w'],
    ['air-year-end-party-2026', 5, ''],
    ['air-year-end-party-2026', 2, ''],
    ['air-year-end-party-2026', 7, 'w'],
    ['gwangjin-jci-inauguration-2026', 2, 'w'],
    ['air-year-end-party-2026', 10, ''],
    ['rocky-fanmeeting-2026', 14, ''],
    ['air-year-end-party-2026', 11, 'w'],
  ], more: [
    ['rocky-fanmeeting-2026', 13, 'w'],
    ['air-year-end-party-2026', 6, 'w'],
    ['rocky-fanmeeting-2026', 2, ''],
    ['gwangjin-jci-inauguration-2026', 3, ''],
    ['air-year-end-party-2026', 9, 'w'],
    ['gwangjin-jci-inauguration-2026', 1, 'w'],
    ['air-year-end-party-2026', 4, ''],
    ['rocky-fanmeeting-2026', 3, ''],
  ] },
};
export const MOBILE_FIRST = 9;   // 모바일에서 처음 보이는 사진 수

// 기사·주최 측 게시물 카드 순서
export const NEWS_ORDER = ['hanatour-global-mingling-time-2026', 'shadowverse-wgp-viewing-2026', 'pharms-night-2026', 'the-table-2026', 'gsis-winter-gala-2026', 'gwangjin-solo-christmas-2026', 'rocky-fanmeeting-2026', 'new-year-party-2026', 'apex-talk-2026-11'];

export const EVENTS = [
  {
    slug: 'rocky-fanmeeting-2026', venue: 'g2', type: 'fan',
    date: '2026-11-28', start: '13:00',
    title: '라키(ROCKY) 솔로 데뷔 3주년 팬미팅', name: '라키 데뷔 3주년 팬미팅', host: '원이진엔터테인먼트',
    summary: '가수 라키(ROCKY)의 솔로 데뷔 3주년 팬미팅입니다. 100분 팬미팅에 이어 하이터치와 1:1 특전회까지 2호점 한 공간에서 이어서 진행했습니다.',
    use: '테이블 좌석 앞에 연단을 두고, 창가에 간식 코너와 노란 풍선 포토존을 꾸몄습니다.',
    cover: { dir: '2026-11-fanmeeting', n: 17, alt: '객석 뒤에서 본 팬미팅 홀 전체 — 흰 테이블 좌석과 메인 홀' },
    dir: '2026-11-fanmeeting',
    photos: [
      { n: 17, title: '팬미팅 홀 전체', alt: '객석 뒤에서 본 테이블 배치와 메인 홀 전체' },
      { n: 14, title: '스크린과 객석 옆 통로', alt: '대형 스크린과 연단, 객석 옆으로 비워 둔 통로' },
      { n: 13, title: '풍선과 포토존 준비', alt: '창가와 바닥에 풍선으로 준비한 포토존' },
      { n: 2, title: '창가 간식 코너', alt: '창가에 설치한 팬미팅 간식 코너' },
      { n: 3, title: '간식 배식 코너', alt: '간식을 준비하는 배식 코너' },
    ],
    credit: [['X @Kelly_Minhyuk', 'https://x.com/Kelly_Minhyuk/status/2126656694348546198'], ['X @tweety_R_', 'https://x.com/tweety_R_/status/2126668868458615146']],
    sources: [
      { kind: 'host', where: 'X · WONIJIN OFFICIAL', label: 'VIP 선예매·현장 안내', url: 'https://x.com/wonijin_ent/status/2123347042642575440' },
      { kind: 'host', where: 'X · WONIJIN OFFICIAL', label: '1:1 특전회 안내', url: 'https://x.com/wonijin_ent/status/2124835359364177950' },
    ],
  },
  {
    slug: 'the-table-2026', venue: 'g1', type: 'dinner',
    date: '2026-11-28', start: '17:00', end: '22:00',
    title: 'THE TABLE 2026 · 청년 네트워킹 디너쇼', name: 'THE TABLE 청년 네트워킹 디너', host: '6·3청년연대 WAVE',
    summary: '전국에서 모인 청년들이 저녁을 함께하며 교류한 네트워킹 디너쇼입니다. 스피치와 공개 대담, 공연, 플리마켓, 사진전을 한 홀에서 다섯 시간 동안 진행했습니다.',
    use: '긴 원목 테이블에 둘러앉는 디너로 잡고, 스크린 앞에 무대와 패널 좌석을 두었습니다.',
    cover: { dir: '2026-11-dinner', n: 1, alt: 'THE TABLE 2026 행사에서 건대 1호점 메인 홀에 모인 참석자들의 단체 사진' },
    dir: '2026-11-dinner',
    photos: [
      { n: 3, title: '메인 홀과 테이블 배치', alt: '벽면 조명과 원목 테이블이 있는 행사장 전경' },
      { n: 1, title: '메인 홀 단체 촬영', alt: '긴 테이블과 펜던트 조명이 보이는 메인 홀' },
      { n: 8, title: '패널 토크', alt: '패널 좌석과 마이크를 활용한 토크 현장' },
      { n: 13, title: '뷔페와 통로', alt: '뷔페 공간에서 메인 홀로 이어지는 통로' },
      { n: 15, title: '벽면 장식과 테이블 준비', alt: '메인 홀 벽면과 원목 테이블의 행사 준비 모습' },
    ],
    sources: [
      { kind: 'host', where: 'Instagram · 6.3청년연대 WAVE', label: '행사 안내와 프로그램', url: 'https://www.instagram.com/p/Df3D47mmjEo/' },
      { kind: 'host', where: 'Instagram · 6.3청년연대 WAVE', label: '참석 예정 인원 공지', url: 'https://www.instagram.com/p/DgMMKiuz1GK/' },
      { kind: 'press', where: '프리진뉴스', label: '개최 예고 기사', url: 'https://www.freezinenews.com/news/articleView.html?idxno=30836' },
    ],
  },
  {
    slug: 'apex-talk-2026-11', venue: 'g1', type: 'talk',
    date: '2026-11-18', start: '18:30',
    title: 'APEX 11월 모임 · 초청 강연', name: 'APEX 초청 강연', host: 'APEX',
    summary: '젊은 사업가들이 매달 모이는 APEX의 11월 모임입니다. 초청 연사의 강연 「당신은 무엇을 팔고 있습니까?」와 회원 교류로 진행됐습니다.',
    use: '초청 연사의 강연과 회원 교류를 한 홀에서 이어 갔습니다.',
    cover: { src: '/assets/img/events/instagram/apex-november-talk.webp', alt: 'APEX 초청 강연 「당신은 무엇을 팔고 있습니까?」 포스터', width: 719, height: 900, poster: true },
    sources: [
      { kind: 'host', where: 'Instagram · APEX', label: '11월 모임 초청 강연 안내', url: 'https://www.instagram.com/p/DfTQ3euk7Xx/' },
    ],
  },
  {
    slug: 'shadowverse-wgp-viewing-2026', venue: 'g1', type: 'viewing',
    date: '2026-12-12', start: '10:00',
    title: 'Shadowverse World Grand Prix 2026 Grand Finals 한국 뷰잉파티', name: '섀도우버스 한국 뷰잉파티', host: '사이게임스(Cygames)',
    summary: '일본 요코하마에서 열린 섀도우버스 세계 대회 결승을 국내 이용자들이 함께 본 단체 관람 행사입니다. 식사와 다과, 미니 이벤트와 럭키 드로우가 함께 열렸습니다.',
    use: '메인 스크린 옆과 홀 안쪽에 TV를 더 놓고, 입구 복도에 카드 일러스트를 전시했습니다.',
    cover: { dir: '2026-shadowverse-viewing-v2', n: 3, alt: '대형 스크린과 TV 여러 대로 결승 중계를 보는 뷰잉파티 참가자들' },
    dir: '2026-shadowverse-viewing-v2',
    photos: [
      { n: 3, title: '결승 중계를 보는 홀', alt: '대형 스크린과 TV 여러 대로 결승 중계를 보는 참가자들' },
      { n: 4, title: '무대 이벤트와 경품', alt: 'Korea Viewing Party 화면 앞에서 경품을 들어 보이는 진행자들' },
      { n: 2, title: '뷰잉파티 사인보드', alt: '벽등 아래 걸린 Korea Viewing Party 사인보드' },
      { n: 1, title: '대회 키 비주얼 포토월', alt: '섀도우버스 월드 그랑프리 2026 키 비주얼 포토월' },
      { n: 5, title: '카드 일러스트 전시', alt: '복도 이젤에 세운 섀도우버스 카드 일러스트 보드' },
    ],
    credit: [['Instagram Cygames Korea']],
    sources: [
      { kind: 'host', where: 'Instagram · Cygames Korea', label: '뷰잉파티 초대 공지', url: 'https://www.instagram.com/p/DgMhMDKh6aT/' },
      { kind: 'host', where: 'Instagram · Cygames Korea', label: '한국 뷰잉파티 현장 사진', url: 'https://www.instagram.com/p/Dg7MLFZkiMK/' },
      { kind: 'host', where: '네이버 게임 라운지 · 섀도우버스 월즈 비욘드', label: '한국 뷰잉파티 공식 모집 안내', url: 'https://game.naver.com/lounge/Shadowverse_Worlds_Beyond/board/detail/8511824' },
      { kind: 'press', where: '게임메카', label: '섀도우버스 결승 뷰잉파티와 현장 미니 이벤트', url: 'https://www.gamemeca.com/view.php?gid=1784435' },
      { kind: 'press', where: '경향게임스', label: '세계 대회 국내 단체 관람 행사 마련', url: 'https://www.khgames.co.kr/news/articleView.html?idxno=310859' },
      { kind: 'press', where: '게임포커스', label: '뷰잉파티 참가자 모집', url: 'https://gamefocus.co.kr/detail.php?number=180868' },
      { kind: 'press', where: '플레이포럼', label: 'WGP 2026 결승 한국서 응원한다', url: 'https://www.playforum.net/news/articleView.html?idxno=635971' },
      { kind: 'press', where: '뉴스탭', label: '섀도우버스 한국 뷰잉파티 개최', url: 'https://www.newstap.co.kr/news/articleView.html?idxno=338694' },
    ],
  },
  {
    slug: 'gwangjin-solo-christmas-2026', venue: 'g1', type: 'public', done: true,
    date: '2026-12-14', start: '19:00', end: '21:00',
    title: '광진구1인가구지원센터 「미리크리스마스」', name: '광진구1인가구지원센터 미리크리스마스', host: '광진구1인가구지원센터',
    summary: '여러 세대의 1인가구가 함께 모여 어울린 센터의 연말 특별 프로그램입니다. 크리스마스 장식으로 꾸민 홀에서 뷔페와 함께 진행됐습니다.',
    use: '긴 테이블을 여러 줄로 놓고, 벽면 현수막과 크리스마스 뷔페로 꾸몄습니다.',
    cover: { dir: '2026-gwangjin-christmas-mosaic-v3', n: 2, alt: '크리스마스 현수막 아래 테이블에 앉아 진행자를 보는 참석자들' },
    dir: '2026-gwangjin-christmas-mosaic-v3',
    photos: [
      { n: 2, title: '스크린과 현수막', alt: '크리스마스 현수막 아래 테이블에 앉아 진행자를 보는 참석자들' },
      { n: 1, title: '홀 전경', alt: '미리크리스마스 화면과 현수막이 걸린 홀에 모인 참석자들' },
      { n: 3, title: '테이블을 채운 참석자', alt: '크리스마스트리와 풍선 장식을 둔 홀을 가득 채운 참석자들' },
      { n: 4, title: '크리스마스 뷔페', alt: '체크 테이블보와 전구로 꾸민 크리스마스 뷔페 테이블' },
    ],
    videos: [
      { src: '/assets/img/events/2026-gwangjin-christmas-mosaic-v3/buffet.mp4', poster: '/assets/img/events/2026-gwangjin-christmas-mosaic-v3/buffet-poster.webp', width: 720, height: 1280, cap: '크리스마스 뷔페' },
    ],
    sources: [
      { kind: 'host', where: 'Instagram · 광진구1인가구지원센터', label: '참여자 모집 안내', url: 'https://www.instagram.com/p/DgOiygdifsQ/' },
    ],
  },
  {
    slug: 'gwangjin-jci-inauguration-2026', venue: 'g2', type: 'public', private: true,
    date: '2026-12-10',
    title: '서울광진청년회의소 「2026년 이·취임식 및 전역식 겸 송년의 밤」', name: '광진청년회의소 이·취임식', host: '서울광진청년회의소',
    summary: '서울광진청년회의소가 메가스팟 건대 2호점에서 연 2027년 회장단 이·취임식과 전역식, 송년의 밤입니다. 레드카펫과 무대, 연단을 두고 원형 테이블에서 만찬을 함께했습니다.',
    use: '무대까지 레드카펫을 깔고, 네이비 테이블보를 씌운 원형 테이블로 만찬 자리를 만들었습니다.',
    cover: { dir: '2026-gwangjin-jci-year-end-mosaic', n: 4, alt: '이·취임식 현수막 아래 무대와 강연대, 무대까지 이어진 레드카펫' },
    dir: '2026-gwangjin-jci-year-end-mosaic',
    photos: [
      { n: 4, title: '레드카펫과 무대', alt: '이·취임식 현수막 아래 무대와 강연대, 무대까지 이어진 레드카펫' },
      { n: 2, title: '홀 전경', alt: '행사 스크린 앞 네이비 원형 테이블과 흰 리본을 묶은 의자' },
      { n: 1, title: '만찬 현장', alt: '레드카펫 옆 원형 테이블에서 식사하는 참석자들' },
      { n: 3, title: '원형 테이블 만찬', alt: '이·취임식 스크린 옆 원형 테이블에서 식사하며 대화하는 참석자들' },
    ],
    sources: [],
  },
  {
    slug: 'air-year-end-party-2026', venue: 'g2', type: 'corporate', private: true,
    date: '2026-12-18',
    title: '기업 송년회 「2026 AIR Year-End Party」', name: 'AIR 기업 송년회', host: '기업 단체 고객',
    summary: '한 기업 팀이 메가스팟 건대 2호점에서 연 송년회입니다. 무대 진행과 레크리에이션, 경품 추첨, 크리스마스·새해 포토존을 한 홀에 꾸몄습니다.',
    use: '홀 전체에 테이블을 깔고, 은색 커튼 포토월과 새해 풍선 포토존을 따로 꾸몄습니다.',
    cover: { dir: '2026-air-yearend', n: 6, alt: '무대 앞 테이블에 모인 송년회 참석자들' },
    dir: '2026-air-yearend',
    photos: [
      { n: 6, title: '무대와 메인 홀', alt: '무대 앞 테이블에 모인 송년회 참석자들' },
      { n: 5, title: '홀 전경', alt: '긴 메인 홀에 줄지어 놓인 테이블' },
      { n: 7, title: '레크리에이션', alt: '무대 진행에 박수를 치는 참석자들' },
      { n: 8, title: '테이블 사이', alt: '테이블 사이에 서서 진행을 지켜보는 참석자' },
      { n: 9, title: '무대 옆 룰렛', alt: '무대 옆 룰렛과 포토월 쪽 테이블' },
      { n: 11, title: '홀 안쪽까지', alt: '홀 안쪽까지 이어진 좌석' },
      { n: 10, title: '포토월과 경품 테이블', alt: '은색 커튼 포토월과 경품 추첨 테이블' },
      { n: 2, title: '새해 포토존', alt: 'HAPPY NEW YEAR 풍선과 눈사람·산타 풍선 포토존' },
      { n: 4, title: '옷걸이 존', alt: '참석자 외투를 거는 행거' },
    ],
    sources: [],
  },
  {
    slug: 'gsis-winter-gala-2026', venue: 'g1', type: 'campus',
    date: '2026-12-18', start: '18:00', end: '23:00',
    title: '연세대학교 국제학대학원 「GSIS Winter Gala」', name: '연세대 GSIS 윈터 갈라', host: '연세대학교 국제학대학원(GSIS) 학생회',
    summary: '연세대학교 국제학대학원 학생회가 연 겨울 갈라입니다. ‘A Night in Hollywood’를 주제로 레드카펫 입장, 디너, 영화 게임, DJ 공연을 저녁 다섯 시간 동안 진행했습니다.',
    use: '입구에 레드카펫과 골드 포토월을 두고, 메인 홀 곳곳에 영화 게임 보드를 놓았습니다.',
    cover: { dir: '2026-gsis-gala-v2', n: 7, alt: 'GSIS Winter Gala 메인 홀에서 식사하는 참석자들' },
    dir: '2026-gsis-gala-v2',
    photos: [
      { n: 1, title: '레드카펫 입장', alt: '레드카펫과 포토월이 있는 갈라 입구' },
      { n: 2, title: '입구 접수', alt: '레드카펫 옆 접수 테이블' },
      { n: 4, title: '웰컴 존', alt: '입구에서 손님을 맞는 리셉션' },
      { n: 3, title: '골드 포토월', alt: '금색 틴슬 커튼 포토월' },
      { n: 7, title: '메인 홀 디너', alt: '메인 홀에 모여 식사하는 참석자들' },
      { n: 5, title: '메인 홀 전경', alt: '조명 아래 테이블이 놓인 메인 홀' },
      { n: 9, title: '테이블 사이 교류', alt: '테이블 사이에서 대화하는 참석자들' },
      { n: 6, title: '바', alt: '음료를 준비하는 바 카운터' },
      { n: 8, title: '뷔페', alt: '뷔페 테이블에 차린 음식' },
      { n: 10, title: '장미 장식 기둥', alt: '장미로 꾸민 벽돌 기둥' },
      { n: 11, title: '스타 맞히기 게임', alt: 'Who Are These Stars 게임 보드' },
      { n: 12, title: '이모지 영화 게임', alt: '풍선과 이모지 영화 맞히기 게임' },
      { n: 13, title: '명대사 잇기 게임', alt: 'Finish the Movie Quote 게임 보드' },
      { n: 14, title: '사인북', alt: '오스카 트로피와 사인북 테이블' },
      { n: 15, title: 'DJ 부스', alt: '음악을 맡은 DJ 부스' },
      { n: 16, title: '영화 기대작 투표', alt: '가장 기대되는 영화 투표 보드' },
    ],
    sources: [
      { kind: 'host', where: 'Instagram · Yonsei GSIS Student Association', label: 'GSIS Winter Gala 안내', url: 'https://www.instagram.com/p/DgMFuicTawv/' },
    ],
  },
  {
    slug: 'pharms-night-2026', venue: 'g1', type: 'campus',
    date: '2026-12-22', start: '16:00', end: '19:00',
    title: '2026 약대협 결산총회: 팜즈나잇', name: '약대협 결산총회 팜즈나잇', host: '대한약학대학학생협회',
    summary: '전국 약대생이 모여 약대협의 한 해 활동을 돌아보고 교류한 결산총회입니다. 우수 협력동아리 시상과 결산발표에 이어 크리스마스 퀴즈와 사연 읽기 레크리에이션을 진행했습니다.',
    use: '메인 스크린 앞에 객석을 두고 시상과 결산발표, 레크리에이션을 진행했습니다.',
    cover: { src: '/assets/img/events/news/pharms-night-2026.webp', width: 556, height: 417, credit: '대한약학대학학생협회 제공 · 약사공론', alt: 'Pharm\'s Night 화면이 띄워진 메가스팟 건대 1호점 홀과 객석 · 참석자 얼굴 흐림 처리' },
    credit: [['대한약학대학학생협회 제공 · 약사공론']],
    sources: [
      { kind: 'host', where: 'Instagram · 대한약학대학학생협회', label: '팜즈나잇 일정과 모집 안내', url: 'https://www.instagram.com/p/Dfw2vfjPfQD/' },
      { kind: 'press', where: '약사공론', label: '약대협 결산총회 팜즈나잇 성료', url: 'https://www.kpanews.co.kr/news/articleView.html?idxno=552123' },
    ],
  },
  {
    slug: 'hanatour-global-mingling-time-2026', venue: 'g1', type: 'networking',
    date: '2026-12-24',
    title: '하나투어 글로벌 밍글링 타임 서울편', name: '하나투어 글로벌 밍글링 타임', host: '하나투어',
    summary: '혼자 여행을 즐기는 또래 참가자들이 팀별 미션과 여행 취향 매칭을 통해 서로 알아간 크리스마스 네트워킹 행사입니다.',
    use: '도시 이름을 붙인 긴 테이블과 크리스마스 포토존으로 꾸몄습니다.',
    cover: { dir: '2026-hanatour-mingling-v2', n: 7, alt: 'MERRY MINGLING 화면 앞에 도시 이름 팻말을 올린 긴 테이블' },
    dir: '2026-hanatour-mingling-v2',
    photos: [
      { n: 7, title: '스크린과 도시별 테이블', alt: 'MERRY MINGLING 화면 앞에 도시 이름 팻말을 올린 긴 테이블' },
      { n: 8, title: '측면에서 본 메인 홀', alt: '스크린 옆 바 카운터와 도시별 테이블' },
      { n: 2, title: '행사 전 테이블 세팅', alt: '도시 이름과 번호 팻말을 올린 긴 테이블과 펜던트 조명' },
      { n: 9, title: '크리스마스 포토존', alt: '흰 트리와 리본 상자, 오로라 풍선으로 꾸민 포토존' },
      { n: 10, title: '포토존 측면', alt: '오로라 풍선과 반짝이 트리가 놓인 포토존 옆모습' },
      { n: 1, title: '입구 현수막', alt: '하나투어 글로벌 밍글링 타임 서울 편 현수막' },
      { n: 6, title: '입구 복도', alt: '겨울 리스로 꾸민 입구 복도와 안쪽 포토존' },
      { n: 3, title: '항공권 모양 입장권', alt: '접수대에 놓인 항공권 모양 입장권' },
      { n: 4, title: '매칭 추첨함', alt: '하나투어 로고와 WOMEN·MEN 추첨함' },
    ],
    sources: [
      { kind: 'host', where: '하나투어 뉴스룸', label: '글로벌 밍글링 타임 서울편 공식 발표', url: 'https://hanatourcompany.com/kr/newsroom/news/view?idx=3264' },
      { kind: 'press', where: '매일경제', label: '혼자 떠나는 여행객을 위한 서울 교류 모임', url: 'https://www.mk.co.kr/news/pick/12228901' },
      { kind: 'press', where: '헤럴드경제', label: '크리스마스이브에 열리는 하나투어 교류 행사', url: 'https://biz.heraldcorp.com/article/10961999' },
      { kind: 'press', where: '이투데이', label: '겨울여행 특집에서 소개한 서울 밍글링 타임', url: 'https://www.etoday.co.kr/news/view/2659041' },
      { kind: 'press', where: '뉴스핌', label: '국내외 7개 도시에서 이어지는 네트워킹 행사', url: 'https://www.newspim.com/news/view/20261207000327' },
      { kind: 'press', where: '디지틀조선일보', label: '혼자 온 또래 여행객을 잇는 글로벌 밍글링 타임', url: 'https://digitalchosun.dizzo.com/site/data/html_dir/2026/12/07/2026120780032.html' },
      { kind: 'press', where: '뉴데일리', label: '연말 맞춤형 여행과 서울 밍글링 타임', url: 'https://biz.newdaily.co.kr/site/data/html/2026/12/09/2026120950043.html' },
      { kind: 'press', where: '에너지경제신문', label: '똑똑한여행에 소개된 하나투어 연말 교류 행사', url: 'https://www.ekn.kr/web/view.php?key=20261207024099648' },
    ],
  },
  {
    slug: 'new-year-party-2026', venue: 'g1', type: 'party', done: true,
    date: '2026-12-31', start: '21:00', end: '02:00', endNextDay: true,
    title: 'New Year’s Eve 파티 · The Movement × The Boys', name: '새해맞이 DJ 파티', host: 'The Movement',
    summary: '라이브 DJ와 칵테일을 즐기며 함께 새해를 맞은 스탠딩 파티입니다. 메인 스크린에 카운트다운을 띄우고 잔을 들어 2027년을 맞았습니다.',
    use: '대형 스크린에 카운트다운을 띄우고, 바 위에 DJ 부스를 두었습니다.',
    cover: { dir: '2026-new-year-party-mosaic', n: 1, alt: '2027 새해 화면을 띄운 메인 스크린 앞에서 잔과 손을 든 참석자들' },
    videos: [
      { src: '/assets/img/events/2026-new-year-party-mosaic/countdown.mp4', poster: '/assets/img/events/2026-new-year-party-mosaic/countdown-poster.webp', width: 720, height: 1280, cap: '새해 카운트다운' },
      { src: '/assets/img/events/2026-new-year-party-mosaic/dj.mp4', poster: '/assets/img/events/2026-new-year-party-mosaic/dj-poster.webp', width: 720, height: 1280, cap: '라이브 DJ' },
      { src: '/assets/img/events/2026-new-year-party-mosaic/venue.mp4', poster: '/assets/img/events/2026-new-year-party-mosaic/venue-poster.webp', width: 720, height: 1280, cap: '파티 현장 둘러보기' },
      { src: '/assets/img/events/2026-new-year-party-mosaic/hall.mp4', poster: '/assets/img/events/2026-new-year-party-mosaic/hall-poster.webp', width: 720, height: 1280, cap: '새해를 맞은 홀' },
    ],
    credit: [['Instagram The Movement']],
    sources: [
      { kind: 'host', where: 'Instagram · The Movement', label: '새해 파티 안내', url: 'https://www.instagram.com/p/DgJ4MizIxcm/' },
    ],
  },
];
