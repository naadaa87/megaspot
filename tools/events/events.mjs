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
//  cover  목록과 기사 카드의 사진                     photos 사진 창에 나오는 사진(dir 폴더의 photo-NN · thumb-NN)
//  undated true 면 정확한 날짜를 모르는 행사입니다. date 는 정렬에만 쓰는 어림값이고, 달도 내보내지 않습니다
//  videos 무음 영상   credit 사진·영상 출처(내부 기록, 화면에는 안 나옴)    sources press(기사) · host(주최 측 게시물)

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
  banquet: '연회·리셉션',
};

export const HUB = {
  title: '행사 사례 | 메가스팟 건대 1호·2호점 현장 사진',
  og: '메가스팟 행사 사례 — 건대 1호·2호점 현장 사진',
  desc: '메가스팟 건대 1호점·2호점에서 열린 행사의 현장 사진입니다. 송년회, 팬미팅, 네트워킹 디너, 뷰잉파티, 대학 갈라에서 홀과 무대, 테이블, 포토존을 어떻게 꾸몄는지 살펴보세요.',
  keywords: '메가스팟 행사 사례, 메가스팟 레퍼런스, 메가스팟 현장 사진, 메가스팟 이벤트, 메가스팟 건대 1호점, 메가스팟 건대 2호점, 건대 행사장, 건대 팬미팅 장소, 건대 송년회 장소',
  h1: '메가스팟 행사 사례',
  lead: '실제 행사 사진으로 공간을 살펴보세요.',
};

// 유형 필터 — 행사가 늘어도 네다섯 개로 유지합니다. 새 유형(TYPES)을 만들면 여기 한 곳에 꼭 넣습니다
export const KINDS = {
  party: { label: '송년회·연회', types: ['corporate', 'party', 'banquet'] },
  org: { label: '기관·단체', types: ['public', 'talk'] },
  meet: { label: '네트워킹·대학', types: ['networking', 'dinner', 'campus', 'hackathon'] },
  fan: { label: '팬미팅·관람', types: ['fan', 'viewing'] },
};

// 목록에는 행사마다 대표 사진 한 장만 나옵니다. 현장 사진이나 영상이 있는 행사가 최신순으로 저절로 들어갑니다.
//  대표 사진은 cover 이고, 다른 사진을 쓰려면 행사에 lead: 번호 를 적습니다.
//  현장 사진이 없어도 기사 사진으로 목록에 넣으려면 행사에 listed: true 를 적습니다.
//  PINNED 는 맨 앞에 두는 행사입니다. 첫 번째로 보이는 행사 사진이 크게 나오므로 호점마다 하나씩 적습니다.
export const PINNED = ['hanatour-global-mingling-time-2026', 'rocky-fanmeeting-2026'];
export const STEP = 12;   // 처음 보이는 행사 수이자 '더 보기'를 누를 때마다 늘어나는 수 (3칸 줄에 맞게 3의 배수)

// 기사·주최 측 게시물 카드 순서
export const NEWS_ORDER = ['hanatour-global-mingling-time-2026', 'shadowverse-wgp-viewing-2026', 'pharms-night-2026', 'the-table-2026', 'gsis-winter-gala-2026', 'gwangjin-solo-christmas-2026', 'rocky-fanmeeting-2026', 'new-year-party-2026', 'apex-talk-2026-11'];

export const EVENTS = [
  {
    slug: 'rocky-fanmeeting-2026', venue: 'g2', type: 'fan',
    date: '2026-11-28', start: '13:00',
    title: '라키(ROCKY) 솔로 데뷔 3주년 팬미팅', name: '라키 데뷔 3주년 팬미팅', host: '원이진엔터테인먼트',
    summary: '가수 라키(ROCKY)의 솔로 데뷔 3주년 팬미팅입니다. 100분 팬미팅에 이어 하이터치와 1:1 특전회까지 2호점 한 공간에서 이어서 진행했습니다.',
    use: '테이블 좌석 앞에 연단을 두고, 창가에 간식 코너와 노란 풍선 포토존을 꾸몄습니다.',
    cover: { dir: '2026-11-fanmeeting', n: 18, alt: '객석 뒤에서 본 팬미팅 홀 전체 — 흰 테이블 좌석과 메인 홀' },
    dir: '2026-11-fanmeeting',
    photos: [
      { n: 18, title: '팬미팅 홀 전체', alt: '객석 뒤에서 본 테이블 배치와 메인 홀 전체' },
      { n: 13, title: '풍선과 포토존 준비', alt: '창가와 바닥에 풍선으로 준비한 포토존' },
      { n: 2, title: '창가 간식 코너', alt: '창가에 설치한 팬미팅 간식 코너' },
      { n: 3, title: '간식 배식 코너', alt: '간식을 준비하는 배식 코너' },
      { n: 4, title: '꼬치·어묵·김밥', alt: '테이블에 차린 꼬치와 어묵, 김밥' },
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
    use: '대형 스크린을 향해 긴 테이블을 나란히 놓고, 벽면에 강연 현수막을 걸었습니다.',
    cover: { dir: '2026-apex-november', n: 1, alt: '강연 화면과 벽면 현수막을 바라보며 긴 테이블에 앉은 참석자들' },
    dir: '2026-apex-november',
    photos: [
      { n: 1, title: '강연장 전경', alt: '강연 화면과 벽면 현수막을 바라보며 긴 테이블에 앉은 참석자들' },
      { n: 2, title: '초청 강연', alt: '대형 스크린 앞에서 마이크를 들고 강연하는 연사' },
      { n: 3, title: '모임 소개', alt: 'APEX 소개 화면 옆 연단에서 진행하는 사회자와 참석자들' },
      { n: 4, title: '객석 뒤에서 본 홀', alt: '객석 뒤에서 본 스크린과 펜던트 조명, 벽면 현수막' },
      { n: 5, title: '단체 촬영', alt: '현수막 앞 테이블에 앉아 함께 사진을 찍는 참석자들' },
    ],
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
    lead: 5,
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
    lead: 1,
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
    slug: 'pharms-night-2026', venue: 'g1', type: 'campus', listed: true,
    date: '2026-12-22', start: '16:00', end: '19:00',
    title: '2026 약대협 결산총회: 팜즈나잇', name: '약대협 결산총회 팜즈나잇', host: '대한약학대학학생협회',
    summary: '전국 약대생이 모여 약대협의 한 해 활동을 돌아보고 교류한 결산총회입니다. 우수 협력동아리 시상과 결산발표에 이어 크리스마스 퀴즈와 사연 읽기 레크리에이션을 진행했습니다.',
    use: '메인 스크린 앞에 객석을 두고 시상과 결산발표, 레크리에이션을 진행했습니다.',
    cover: { src: '/assets/img/events/news/pharms-night-2026.webp', pos: 'center top', width: 556, height: 417, credit: '대한약학대학학생협회 제공 · 약사공론', alt: 'Pharm\'s Night 화면이 띄워진 메가스팟 건대 1호점 홀과 객석 · 참석자 얼굴 흐림 처리' },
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
  {
    slug: 'misope-year-end-2026', venue: 'g1', type: 'corporate', private: true, undated: true,
    date: '2026-12-12',
    title: '미소페 2026년 송년의밤', name: '미소페 송년의밤', host: '미소페',
    summary: '메가스팟 건대 1호점에서 열린 미소페의 송년 행사입니다. 산타와 트리 의상을 맞춰 입고 연말 시상식을 함께했습니다.',
    use: '긴 테이블에 크리스마스 식탁 매트를 깔고, 대형 스크린에 연말 시상식 화면을 띄웠습니다.',
    cover: { dir: '2026-misope-year-end-mosaic', n: 2, alt: '연말 시상식 화면과 크리스마스 테이블에 둘러앉은 참석자들' },
    dir: '2026-misope-year-end-mosaic',
    photos: [
      { n: 2, title: '연말 시상식 스크린', alt: '연말 시상식 화면과 크리스마스 테이블에 둘러앉은 참석자들' },
      { n: 3, title: '송년의밤 홀 전경', alt: '펜던트 조명 아래 길게 배치된 테이블과 행사장 중앙 통로' },
      { n: 1, title: '크리스마스 테마 좌석', alt: '산타 의상을 입은 참석자들과 흰 식탁보를 깐 테이블' },
    ],
    sources: [],
  },
  {
    slug: 'ih-year-end-party-2026', venue: 'g1', type: 'corporate', private: true, undated: true,
    date: '2026-12-07',
    title: '2026 IH Year-End Party', name: 'IH 기업 송년회', host: '기업 단체 고객',
    summary: '메가스팟 건대 1호점에서 열린 기업 송년회입니다. 메인 홀에서 식사와 게임을 진행하고, 홀 안쪽에는 케이터링 뷔페를 따로 차렸습니다.',
    use: '메인 홀에 긴 테이블을 나란히 놓고, 커튼 앞에 꽃과 조명으로 꾸민 뷔페를 차렸습니다.',
    cover: { dir: 'ob-beer-year-end-redacted-v2', n: 1, alt: '대형 스크린을 중심으로 긴 테이블에 참석자들이 둘러앉은 메인 홀' },
    dir: 'ob-beer-year-end-redacted-v2',
    photos: [
      { n: 1, title: '송년회 메인 홀 전경', alt: '대형 스크린을 중심으로 긴 테이블에 참석자들이 둘러앉은 메인 홀' },
      { n: 5, title: '케이터링 상차림', alt: '꽃 장식 사이로 핑거푸드와 샌드위치를 길게 차린 케이터링 테이블' },
      { n: 3, title: '뷔페 세팅', alt: '커튼을 따라 꽃 장식과 음료를 놓은 뷔페 테이블' },
      { n: 4, title: '케이터링 이용 현장', alt: '음식과 꽃으로 꾸민 케이터링 테이블을 이용하는 참석자들' },
      { n: 2, title: '홀 측면에서 본 송년회', alt: '송년회 현수막과 테이블 배치가 보이는 메인 홀 측면' },
    ],
    sources: [],
  },
  {
    slug: 'buffet-reception-2026', venue: 'g2', type: 'banquet', private: true, undated: true,
    date: '2026-12-01',
    title: '뷔페 리셉션', name: '뷔페 리셉션', host: '단체 고객',
    summary: '메가스팟 건대 2호점에서 열린 뷔페 리셉션입니다. 창가를 따라 뷔페를 길게 차리고 홀에는 연회 좌석을 놓았습니다.',
    use: '창가를 따라 뷔페를 길게 차리고, 네이비 테이블보와 의자 커버로 좌석을 꾸몄습니다.',
    cover: { dir: 'gundae-2-buffet', n: 2, alt: '건대 2호점 창가에 길게 차린 뷔페와 네이비 연회 좌석' },
    dir: 'gundae-2-buffet',
    photos: [
      { n: 2, title: '창가 뷔페와 연회 좌석', alt: '건대 2호점 창가에 길게 차린 뷔페와 네이비 연회 좌석' },
    ],
    videos: [
      { src: '/assets/img/events/gundae-2-buffet/buffet-reception.mp4', poster: '/assets/img/events/gundae-2-buffet/buffet-poster.webp', width: 720, height: 1280, cap: '뷔페 둘러보기' },
    ],
    sources: [],
  },
  {
    slug: 'wine-dinner-setting-2026', venue: 'g1', type: 'banquet', private: true, undated: true,
    date: '2026-11-04',
    title: '와인 테이블 행사 준비 현장', name: '와인 테이블 세팅', host: '단체 고객',
    summary: '메가스팟 건대 1호점에서 행사를 준비하는 모습입니다. 긴 테이블마다 와인과 잔을 놓고 대형 스크린을 내렸습니다.',
    use: '긴 원목 테이블을 스크린 쪽으로 나란히 놓고, 자리마다 와인잔을 올렸습니다.',
    cover: { dir: '20261104-wine-setting', n: 4, alt: '스크린 앞에서 이어지는 긴 테이블과 와인잔 세팅' },
    dir: '20261104-wine-setting',
    photos: [
      { n: 4, title: '스크린과 테이블 배치', alt: '스크린 앞에서 이어지는 긴 테이블과 와인잔 세팅' },
      { n: 1, title: '와인잔과 테이블 세팅', alt: '와인잔과 병이 준비된 긴 테이블과 행사 공간' },
      { n: 5, title: '정면에서 본 테이블 세팅', alt: '행사장 정면에서 본 테이블과 스크린 배치' },
      { n: 3, title: '창가에서 본 행사장', alt: '창가 쪽으로 이어지는 테이블 배치와 행사장 전경' },
      { n: 2, title: '대형 스크린', alt: '대형 빔프로젝터 스크린과 행사 준비 공간' },
    ],
    sources: [],
  },
  {
    slug: 'smhwc-team-building-2026', venue: 'g2', type: 'public', private: true, undated: true,
    date: '2026-12-13',
    title: '서울시정신건강복지센터 액티비티 팀빌딩', name: '정신건강복지센터 팀빌딩', host: '서울시정신건강복지센터',
    summary: '서울시정신건강복지센터가 메가스팟 건대 2호점에서 연 액티비티 팀빌딩입니다. 팀 조끼를 나눠 입고 넓은 홀에서 몸을 움직이는 프로그램을 했습니다.',
    use: '가운데를 넓게 비워 활동 공간으로 쓰고, 스크린 앞과 창가에 좌석과 짐 놓을 테이블을 두었습니다.',
    cover: { dir: '2026-smhwc-team-building-v2', n: 1, alt: '팀빌딩 화면을 띄운 스크린 앞 좌석과 가운데를 비운 홀' },
    dir: '2026-smhwc-team-building-v2',
    photos: [
      { n: 1, title: '넓게 비운 홀과 스크린', alt: '팀빌딩 화면을 띄운 스크린 앞 좌석과 가운데를 비운 홀' },
      { n: 2, title: '팀별 테이블', alt: '팀 조끼를 입고 테이블에 모인 참가자들과 비워 둔 활동 공간' },
      { n: 3, title: '창가 짐 보관 테이블', alt: '창가에 짐을 올려 둔 긴 테이블과 참가자 좌석' },
    ],
    sources: [],
  },
  {
    slug: 'ecobuddha-workshop-2026', venue: 'g2', type: 'public', private: true, undated: true,
    date: '2026-12-08',
    title: '2026 에코붓다 환경 워크숍 「사는 재미 말고 사는 재미」', name: '에코붓다 환경 워크숍', host: '에코붓다',
    summary: '에코붓다가 메가스팟 건대 2호점에서 연 환경 워크숍입니다. 지회마다 전시와 체험 부스를 차리고, 무대에서 이야기를 나누었습니다.',
    use: '가운데에 테이블 좌석을 깔고, 창가와 거울 벽을 따라 지회별 전시·체험 부스를 둘렀습니다.',
    cover: { dir: '2026-ecobuddha-workshop-v2', n: 1, alt: '테이블 좌석을 채운 홀과 무대 대담을 띄운 스크린' },
    lead: 2,
    dir: '2026-ecobuddha-workshop-v2',
    photos: [
      { n: 1, title: '홀 전체와 무대', alt: '테이블 좌석을 채운 홀과 무대 대담을 띄운 스크린' },
      { n: 2, title: '창가 체험 부스', alt: '창가를 따라 늘어선 양천·노원 지회 부스와 테이블 좌석' },
      { n: 3, title: '두 대의 스크린과 무대', alt: '스크린 두 대 사이에 현수막과 대담석을 둔 무대' },
      { n: 4, title: '오래된 물건 전시', alt: '구로 지회가 차린 오래된 물건 전시 테이블' },
      { n: 5, title: '제주 지회 부스', alt: '제주 지회 현수막 앞에서 바느질을 함께하는 참가자들' },
      { n: 6, title: '수선·업사이클 부스', alt: '통창 앞에 차린 송파 지회 수선·업사이클 부스' },
      { n: 7, title: '옷장 교환소', alt: '거울 벽 앞에 옷걸이와 테이블을 둔 옷장 교환소' },
      { n: 8, title: '소비멈춤 퀴즈와 MBTI', alt: '모니터와 보드를 세운 노원 지회 퀴즈 부스' },
    ],
    sources: [],
  },
  {
    slug: 'coupang-ads-year-end-2026', venue: 'g1', type: 'corporate', private: true, undated: true,
    date: '2026-12-05',
    title: 'Coupang Ads Year-End Party 2026', name: '쿠팡 애즈 송년회', host: 'Coupang Ads',
    summary: '메가스팟 건대 1호점에서 열린 쿠팡 애즈 팀의 송년회입니다. 식사를 하며 대형 스크린에 띄운 게임을 함께 즐겼습니다.',
    use: '긴 원목 테이블에 크리스마스 매트와 랜턴을 놓고, 대형 스크린에 참여 게임을 띄웠습니다.',
    cover: { dir: '2026-coupang-ads-year-end-v2', n: 1, alt: '크리스마스 풍선과 대형 스크린 사이 긴 테이블에 앉은 참석자들' },
    dir: '2026-coupang-ads-year-end-v2',
    photos: [
      { n: 1, title: '송년회 홀 전경', alt: '크리스마스 풍선과 대형 스크린 사이 긴 테이블에 앉은 참석자들' },
      { n: 2, title: '스크린을 향한 테이블', alt: '펜던트 조명 아래 스크린을 향해 놓은 긴 테이블' },
      { n: 3, title: '현수막과 게임 화면', alt: '송년회 현수막과 게임 화면 앞에서 식사하는 참석자들' },
      { n: 4, title: '함께 보는 게임 화면', alt: '게임 화면을 함께 보는 참석자들과 크리스마스 테이블' },
    ],
    sources: [],
  },
];
