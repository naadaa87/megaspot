// 메가스팟 이벤트(/events/) 내용 — 행사 목록과 행사 기록
//
// 행사를 더하거나 고칠 때는 이 파일만 고치고 `node tools/events/build.mjs` 를 돌립니다.
//  · ASOF: 저장되는 화면에서 '다가오는 행사 / 지난 행사'를 나누는 기준일입니다. 행사를 고친 날로 바꿔 주세요.
//          (방문자 화면에서는 assets/js/pages/events.js 가 방문한 날 기준으로 다시 나눕니다.)
//  · 주최 측이 공개한 안내·보도·현장 기록으로 확인한 내용만 적습니다. 확인하지 못한 인원·금액은 적지 않습니다.
//  · 주최 측 담당자 이름·전화번호·입금 계좌, 참석자 실명은 넣지 않습니다 (tests/events.test.mjs 가 확인합니다).
//  · 인물 얼굴이 크게 나온 사진은 쓰지 않습니다. 참석자 얼굴은 가림 처리한 사진만 씁니다.
//  · story 가 있는 행사는 /events/<slug>/ 행사 기록 화면이 함께 만들어집니다.
//  · 지난 행사는 '몇 월에 열린 행사'까지만 보입니다(2026-12-08). date·start 는 정렬과 나누기에만 쓰고, 글에는 날짜·요일·시각을 적지 않습니다.
//    행사가 지나 ASOF 를 바꿨을 때 빌드가 '지난 행사라 날짜·시각을 뺄 곳'을 알려 주면 그 문장을 고쳐 주세요.
//  · done: true 는 끝나고 현장 기록을 넣은 행사입니다. ASOF 와 상관없이 지난 행사로 다룹니다.
//  · 행사마다 적은 sources(주최 측 안내·보도·후기)는 이벤트 화면의 '소식·후기' 구간(#news)에도 모여 나옵니다.
//    행사 카드가 없는 소식은 아래 NEWS 에 따로 적습니다. 직접 열어 확인하지 못한 글은 넣지 않습니다.

export const ASOF = '2026-12-09';

export const VENUES = {
  g1: { space: 'megaspot-gundae', label: '건대 1호점', path: '/spaces/megaspot-gundae/' },
  g2: { space: 'megaspot-gundae-2', label: '건대 2호점', path: '/spaces/megaspot-gundae-2/' },
};

// 행사 유형 — link 는 그 유형의 공간 안내 화면
export const TYPES = {
  fan: { label: '팬미팅·팬 이벤트', link: '/purpose/culture/', linkLabel: '공연·상영회 공간 안내', desc: '스크린과 연단을 둔 테이블 좌석에 간식 코너와 포토존을 더한 구성' },
  dinner: { label: '네트워킹 디너', link: '/venues/networking/', linkLabel: '네트워킹 파티 장소 안내', desc: '식사와 스피치, 공연, 부스를 한 홀에서 이어 가는 저녁 행사' },
  networking: { label: '네트워킹·교류', link: '/venues/networking/', linkLabel: '네트워킹 행사 장소 안내', desc: '처음 만난 참가자들이 팀별 미션이나 관심사 매칭을 통해 교류하는 모임' },
  viewing: { label: '뷰잉파티·단체 관람', link: '/venues/screening/', linkLabel: '상영회·뷰잉파티 장소 안내', desc: '대형 스크린으로 경기나 방송을 함께 보고 식사와 이벤트를 곁들이는 자리' },
  hackathon: { label: '해커톤·경진대회', link: '/venues/hackathon/', linkLabel: '해커톤·데모데이 장소 안내', desc: '팀·기업별 자리에서 작업하고 메인 홀에서 발표와 결선을 여는 하루 행사' },
  campus: { label: '대학 행사', link: '/venues/campus/', linkLabel: '대학 행사 장소 안내', desc: '학생회 갈라, 결산총회, 종강총회, 동아리 행사' },
  public: { label: '기관·단체 프로그램', link: '/venues/year-end/', linkLabel: '송년회·신년회 장소 안내', desc: '센터와 단체가 회원을 초대해 여는 연말 프로그램' },
  talk: { label: '강연·정기 모임', link: '/venues/seminar/', linkLabel: '세미나·강연장 안내', desc: '초청 강연과 회원 교류를 함께 여는 정기 모임' },
  corporate: { label: '기업 송년회', link: '/venues/year-end/', linkLabel: '송년회·신년회 장소 안내', desc: '회사·팀 단위 송년회와 시상, 레크리에이션' },
  party: { label: '연말·새해 파티', link: '/venues/party/', linkLabel: '대형 파티 장소 안내', desc: 'DJ 공연과 스탠딩으로 밤늦게까지 이어지는 파티' },
};

// 화면 맨 위 설명
export const HUB = {
  title: '메가스팟 이벤트 | 건대 1호·2호점 행사 소식·레퍼런스',
  og: '메가스팟 이벤트 — 건대 1호·2호점에서 열리는 행사',
  desc: '메가스팟 건대 1호점·2호점에서 열렸거나 열릴 행사를 한곳에 모았습니다. 팬미팅, 네트워킹 디너, 뷰잉파티, 해커톤, 대학 행사의 일정과 공간 구성, 현장 사진, 주최 측 공지·보도·후기를 확인해 보세요.',
  keywords: '메가스팟 이벤트, 메가스팟 행사, 메가스팟 소식, 메가스팟 후기, 메가스팟 건대 행사, 메가스팟 건대 1호, 메가스팟 건대 2호, 건대 팬미팅 장소, 건대 행사장, 건대 대관 레퍼런스',
  h1: '메가스팟에서<br><em>열린 행사, 열릴 행사</em>',
  lead: '팬미팅과 네트워킹 디너, e스포츠 뷰잉파티, 해커톤, 대학 행사까지. 건대 1호점과 2호점에서 열렸거나 곧 열릴 행사를 한곳에 모았습니다. 어떤 행사가 어떤 구성으로 열렸는지 보고 우리 행사 준비에 참고해 보세요.',
  faq: [
    ['메가스팟 이벤트에는 어떤 행사가 올라오나요?', '메가스팟 건대 1호점과 2호점에서 열렸거나 열릴 행사 가운데, 주최 측이 장소와 일정을 공개적으로 알린 행사를 정리해 올립니다. 팬미팅, 네트워킹 디너, 뷰잉파티, 해커톤, 대학 행사처럼 종류가 다양합니다.'],
    ['올라온 행사에 참가하려면 어떻게 하나요?', '참가 신청과 문의는 각 행사의 주최 측에서 받습니다. 행사마다 붙여 둔 주최 측 안내 링크에서 신청 방법과 마감일을 확인해 주세요. 초청이나 회원 대상 행사는 일반 참가가 어려울 수 있습니다.'],
    ['같은 날 1호점과 2호점에서 서로 다른 행사가 열릴 수 있나요?', '네. 두 공간은 같은 층의 서로 다른 호실이라 각각 따로 예약합니다. 2026년 11월에는 같은 날 2호점에서 팬미팅이, 1호점에서 네트워킹 디너쇼가 열렸습니다.'],
    ['우리 행사도 메가스팟 이벤트에 소개할 수 있나요?', '메가스팟에서 여는 행사라면 가능합니다. 예약할 때나 행사를 마친 뒤 카카오톡 채널로 알려 주시면 일정과 소개 글을 올려 드립니다. 소개를 원하지 않는 행사는 올리지 않고, 이미 올라간 글도 요청하시면 바로 내립니다.'],
    ['비슷한 행사를 열려면 무엇부터 하면 되나요?', '날짜와 시간, 예상 인원을 정해 날짜·견적 확인에서 금액을 먼저 확인해 보세요. 공간을 직접 보고 정하고 싶다면 사전답사를 신청하시면 됩니다.'],
  ],
};

// 같은 날 두 홀에서 따로 열린(열리는) 행사 — [날짜, [slug, slug]]
export const SAME_DAY = [
  ['2026-11-28', ['rocky-fanmeeting-2026', 'the-table-2026']],
  ['2026-12-18', ['air-year-end-party-2026', 'gsis-winter-gala-2026']],
];

const X = 'https://x.com', IG = 'https://www.instagram.com';
const PHARMS_NIGHT_POST = `${IG}/p/Dfw2vfjPfQD/`;

// 소식·후기 구간(#news)의 묶음 — sources 의 kind 를 세 갈래로 나눕니다
export const NEWS_GROUPS = {
  review: { label: '행사 후기', kinds: ['참석자 후기', '주최 측 후기', '연사 후기'], note: '행사를 마친 뒤 참석자와 주최 측, 연사가 남긴 글입니다.' },
  press: { label: '언론 보도', kinds: ['보도'], note: '메가스팟에서 열렸거나 열릴 행사를 다룬 기사입니다.' },
  notice: { label: '주최 측 공지', kinds: ['주최 측 안내', '행사 안내'], note: '메가스팟을 대관한 주최 측이 올린 모집·일정 안내입니다.' },
};

// 행사 카드가 없는 소식 — order 는 목록에서 놓일 자리를 정하는 날짜이고 화면에는 나오지 않습니다
export const NEWS = [
  { kind: '주최 측 안내', label: '성균지능 AI 메이커스 데이 2027 참가자 모집', where: 'PHYSICBOX', about: '성균지능 AI 메이커스 데이 2027', date: '2026-12-07', order: '2026-12-07', url: 'https://www.physicbox.com/notice/skku-2027-0116-free-edu' },
  { kind: '주최 측 안내', label: '12월 파티 & 클래스 일정 안내', where: 'Instagram · 뽕그루브', about: '뽕그루브 건대 연말 파티', order: '2026-12-03', url: `${IG}/p/Dgb-W0DEsEK/` },
];

export const INSTAGRAM_GALLERY = [
  { title: '2026 약대협 결산총회: 팜즈나잇', source: '대한약학대학학생협회', image: 'kpsa-pharms-night', url: PHARMS_NIGHT_POST },
  { title: '뽕그루브 건대 연말 파티', source: '뽕그루브', image: 'bbong-groove', url: `${IG}/p/Dgb-W0DEsEK/` },
  { title: '섀도우버스 월드 그랑프리 뷰잉파티', source: 'Cygames KR', image: 'cygames-viewing-party', url: `${IG}/p/DgMhMDKh6aT/` },
  { title: '미리크리스마스', source: '광진구1인가구지원센터', image: 'gwangjin-christmas', url: `${IG}/p/DgOiygdifsQ/` },
  { title: 'GSIS 윈터 갈라', source: '연세대 국제학대학원 학생회', image: 'yonsei-hollywood-gala', url: `${IG}/p/DgMFuicTawv/` },
  { title: 'THE TABLE 2026', source: '6·3청년연대 WAVE', image: 'wave-the-table', url: `${IG}/p/Df3D47mmjEo/` },
  { title: '라키 솔로 데뷔 3주년 팬미팅', source: '현장 사진 · 참석자 릴스', photo: '/assets/img/events/2026-11-fanmeeting/thumb-17.webp', url: `${IG}/reel/DgSfn03udr-/` },
  { title: 'APEX 11월 초청 강연', source: 'APEX', image: 'apex-november-talk', url: `${IG}/p/DfTQ3euk7Xx/` },
  { title: 'The 2027 New Year’s Gala', source: 'The Movement × The Boys', image: 'movement-new-year', url: `${IG}/p/DgJ4MizIxcm/` },
];

export const EVENTS = [
  {
    slug: 'rocky-fanmeeting-2026', venue: 'g2', type: 'fan',
    date: '2026-11-28', start: '13:00', timeText: '13:00 시작 · 약 100분, 이어서 하이터치·1:1 특전회',
    title: '라키(ROCKY) 솔로 데뷔 3주년 팬미팅', host: '원이진엔터테인먼트',
    summary: '가수 라키(ROCKY)의 솔로 데뷔 3주년 팬미팅입니다. 100분 팬미팅에 이어 하이터치와 1:1 특전회까지 2호점 한 공간에서 이어서 진행했습니다.',
    facts: [['구성', '테이블 좌석 · 스크린 앞 연단 · 창가 간식 코너 · 풍선 포토존'], ['참가', '사전 예매']],
    cover: { dir: '2026-11-fanmeeting', n: 17, alt: '객석 뒤에서 본 팬미팅 홀 전체 — 흰 테이블 좌석과 메인 홀' },
    sources: [
      { kind: '주최 측 안내', label: 'VIP 선예매·현장 안내', where: 'X · WONIJIN OFFICIAL', date: '2026-11-19', url: `${X}/wonijin_ent/status/2123347042642575440` },
      { kind: '주최 측 안내', label: '1:1 특전회 안내', where: 'X · WONIJIN OFFICIAL', date: '2026-11-23', url: `${X}/wonijin_ent/status/2124835359364177950` },
      { kind: '참석자 후기', label: '간식과 팬서비스에 오히려 대접을 받았다는 후기', where: 'X · Kelly', date: '2026-11-28', url: `${X}/Kelly_Minhyuk/status/2126656694348546198` },
      { kind: '참석자 후기', label: '“친구의 홈파티에 초대받은 느낌”이었다는 후기', where: 'X · Kelly', date: '2026-11-29', url: `${X}/Kelly_Minhyuk/status/2126778903700410537` },
      { kind: '참석자 후기', label: '따뜻한 공간을 마련해 줘서 고맙다는 인사', where: 'X · Tweety', date: '2026-11-28', url: `${X}/tweety_R_/status/2126668868458615146` },
      { kind: '참석자 후기', label: '팬미팅 현장을 담은 참석자 릴스', where: 'Instagram · 참석자', url: `${IG}/reel/DgSfn03udr-/` },
    ],
    story: {
      title: '라키(ROCKY) 솔로 데뷔 3주년 팬미팅 | 메가스팟 건대 2호점',
      og: '라키(ROCKY) 솔로 데뷔 3주년 팬미팅 · 메가스팟 건대 2호점',
      desc: '2026년 11월 메가스팟 건대 2호점에서 열린 라키(ROCKY) 솔로 데뷔 3주년 팬미팅 기록입니다. 당일 흐름과 테이블 좌석·간식 코너·포토존 구성, 현장 사진, 주최 측 안내와 참석자 후기를 모았습니다.',
      lead: '2026년 11월, 메가스팟 건대 2호점에서 가수 라키(ROCKY)의 솔로 데뷔 3주년 팬미팅이 열렸습니다. 100분 팬미팅에 이어 하이터치와 1:1 특전회까지, 반나절 일정을 한 공간에서 이어 간 행사입니다.',
      table: [
        ['행사', 'ROCKY 솔로 데뷔 3주년 팬미팅<small>ROCKY 3RD DEBUT ANNIVERSARY FAN MEETING</small>'],
        ['시기', '2026년 11월'],
        ['장소', '<a href="/spaces/megaspot-gundae-2/">메가스팟 건대 2호점</a>'],
        ['주최', '원이진엔터테인먼트'],
        ['참가', '사전 예매 (b.stage ROCKY OFFICIAL)'],
        ['진행', '팬미팅 약 100분 → 하이터치 → 1:1 특전회 약 2시간'],
      ],
      flowNote: '주최 측 공지 기준',
      flow: [
        ['12:00', '티켓 수령 시작', '현장에서 티켓을 받는 시간을 본 행사 한 시간 전부터 열었습니다.'],
        ['12:10', '입장 시작', ''],
        ['13:00', '팬미팅', '약 100분 동안 진행했습니다. 현장에서는 간식을 한정 수량으로 나눴습니다.'],
        ['이어서', '하이터치', '팬미팅이 끝난 뒤 VIP·일반 관객이 모두 참여했습니다.'],
        ['이어서', '1:1 특전회', '사진·폴라로이드·영상 촬영을 약 2시간 동안 진행했습니다.'],
      ],
      zones: [
        { h: '메인 홀 — 테이블 좌석과 연단', p: '객석은 테이블에 둘러앉는 배치로 잡고, 대형 스크린 앞에 연단을 두었습니다. 객석 옆으로는 통로를 넓게 비웠습니다.', img: { dir: '2026-11-fanmeeting', n: 17, alt: '객석 뒤에서 본 테이블 배치와 메인 홀 전체' } },
        { h: '창가 간식 코너', p: '창가 쪽에 간식 코너를 따로 차렸습니다. 주최 측은 현장에서 간식을 한정 수량으로 제공한다고 미리 안내했습니다.', img: { dir: '2026-11-fanmeeting', n: 2, alt: '창가에 설치한 팬미팅 간식 코너' } },
        { h: '풍선 포토존', p: '창가와 천장을 노란 풍선으로 꾸며 사진을 남길 자리를 만들었습니다.', img: { dir: '2026-11-fanmeeting', n: 13, alt: '창가와 바닥에 풍선으로 준비한 포토존' } },
      ],
      galleryCaption: '메가스팟 건대 2호점 · 라키 솔로 데뷔 3주년 팬미팅',
      gallery: [
        { dir: '2026-11-fanmeeting', n: 17, title: '팬미팅 홀 전체', alt: '객석 뒤에서 본 테이블 배치와 메인 홀 전체' },
        { dir: '2026-11-fanmeeting', n: 13, title: '풍선과 포토존 준비', alt: '창가와 바닥에 풍선으로 준비한 포토존' },
        { dir: '2026-11-fanmeeting', n: 2, title: '창가 간식 코너', alt: '창가에 설치한 팬미팅 간식 코너' },
        { dir: '2026-11-fanmeeting', n: 3, title: '간식 배식 코너', alt: '간식을 준비하는 배식 코너' },
        { dir: '2026-11-fanmeeting', n: 11, title: '팬미팅 간식 구성', alt: '테이블에 준비된 김밥과 간식' },
      ],
      galleryNote: '현장 사진은 참석자가 X에 올린 게시물에서 가져왔습니다. 출처는 아래 ‘참석자 후기’에 적었습니다.',
      voices: '참석자들은 X에 간식과 팬서비스에 오히려 대접을 받았다는 후기를 남겼습니다. 한 참석자는 “친구의 홈파티에 초대받은 느낌”이었다고 적었습니다.',
      tips: [
        '티켓 수령과 입장을 본 행사보다 한 시간쯤 앞에 두면 줄이 한꺼번에 몰리지 않습니다. 이 행사는 본 행사 한 시간 전에 수령을, 그 10분 뒤에 입장을 시작했습니다.',
        '본 행사 뒤에 하이터치나 촬영이 이어진다면 대관 시간을 넉넉히 잡아야 합니다. 이 행사는 팬미팅 100분 뒤 특전회만 약 2시간이었습니다.',
        '간식이나 굿즈 자리는 객석과 떨어진 창가나 입구 쪽에 두면 동선이 엇갈리지 않습니다.',
        '2호점은 200인치 레이저 빔프로젝터 2대가 기본으로 들어 있어, 좌석이 많은 행사에서도 화면을 나눠 쓸 수 있습니다.',
      ],
      related: [['/purpose/culture/', '공연·상영회 공간 안내'], ['/reception/', '간식·핑거푸드 케이터링'], ['/event-guide/seating-layout/', '좌석 배치 고르는 법']],
    },
  },
  {
    slug: 'the-table-2026', venue: 'g1', type: 'dinner',
    date: '2026-11-28', start: '17:00', end: '22:00', timeText: '17:00–22:00 · 1부, 식사, 2부',
    title: 'THE TABLE 2026 · 청년 네트워킹 디너쇼', host: '6·3청년연대 WAVE',
    summary: '전국에서 모인 청년들이 저녁을 함께하며 교류한 네트워킹 디너쇼입니다. 스피치와 공개 대담, 공연, 플리마켓, 사진전을 한 홀에서 다섯 시간 동안 진행했습니다.',
    facts: [['구성', '긴 테이블 디너 · 스크린 앞 무대와 패널 좌석 · 뷔페 · 부스'], ['참가', '개별 초청·사전 참석 확정']],
    cover: { dir: '2026-11-dinner', n: 1, alt: 'THE TABLE 2026 행사에서 건대 1호점 메인 홀에 모인 참석자들의 단체 사진' },
    cardPoster: { src: '/assets/img/events/instagram/wave-the-table.webp', alt: 'THE TABLE 2026 청년 네트워킹 디너쇼 포스터', width: 900, height: 900 },
    sources: [
      { kind: '주최 측 안내', label: '행사 안내와 프로그램', where: 'Instagram · 6.3청년연대 WAVE', date: '2026-11-17', url: `${IG}/p/Df3D47mmjEo/` },
      { kind: '주최 측 안내', label: '참석 예정 인원 공지', where: 'Instagram · 6.3청년연대 WAVE', date: '2026-11-26', url: `${IG}/p/DgMMKiuz1GK/` },
      { kind: '주최 측 후기', label: '행사 마무리 인사', where: 'Instagram · 6.3청년연대 WAVE', url: `${IG}/p/DgUhU9QTi9k/` },
      { kind: '보도', label: '개최 예고 기사', where: '프리진뉴스', date: '2026-10-23', url: 'https://www.freezinenews.com/news/articleView.html?idxno=30836' },
    ],
    story: {
      title: 'THE TABLE 2026 청년 네트워킹 디너쇼 | 메가스팟 건대 1호점',
      og: 'THE TABLE 2026 청년 네트워킹 디너쇼 · 메가스팟 건대 1호점',
      desc: '2026년 11월 메가스팟 건대 1호점에서 열린 청년 네트워킹 디너쇼 THE TABLE 2026 기록입니다. 1부·식사·2부로 나눈 당일 흐름과 디너 테이블·무대·뷔페 구성, 현장 사진, 주최 측 안내를 모았습니다.',
      lead: '2026년 11월 어느 저녁, 메가스팟 건대 1호점에서 청년 네트워킹 디너쇼 「THE TABLE 2026」이 열렸습니다. 디너와 스피치, 공개 대담, 공연, 플리마켓, 사진전을 한 홀에서 다섯 시간 동안 이어 간 행사입니다.',
      table: [
        ['행사', 'THE TABLE 2026<small>청년 네트워킹 디너쇼</small>'],
        ['시기', '2026년 11월 · 저녁 다섯 시간'],
        ['장소', '<a href="/spaces/megaspot-gundae/">메가스팟 건대 1호점</a><small>주최 측 표기: 메가스팟 건대점 2층</small>'],
        ['주최', '6·3청년연대 WAVE'],
        ['참가', '개별 초청·사전 참석 확정'],
        ['규모', '참석 예정 80명 이상<small>행사 이틀 전 주최 측 공지 기준</small>'],
      ],
      flowNote: '현장 안내 배너 기준',
      flow: [
        ['17:00', '입장·접수', '1층 안내 배너를 따라 올라와 2층 접수처에서 입장을 확인했습니다.'],
        ['17:30', '1부', '스피치와 대담을 중심으로 두 시간 넘게 이어 갔습니다.'],
        ['18:00', '식사', '1부가 진행되는 동안 두 시간가량 식사 시간을 함께 두었습니다.'],
        ['20:00', '2부', '두 시간 가까이 진행한 뒤 행사를 마쳤습니다.'],
      ],
      programs: ['전국 청년 네트워킹 디너', '3분 스피치와 공개 대담', '댄스팀 특별공연', '활동 사진전과 포토존', '플리마켓과 경품 이벤트', '생맥주존과 자유 네트워킹'],
      programsNote: '주최 측 안내 기준',
      zones: [
        { h: '1층 엘리베이터 앞 안내 배너', p: '건물 1층 엘리베이터 앞에 안내 배너를 세워 행사장 층과 일정, 접수 위치를 알렸습니다.', img: { src: '/assets/img/events/2026-11-dinner/guide-banner.webp', thumb: '/assets/img/events/2026-11-dinner/guide-banner-thumb.webp', alt: '1층 엘리베이터 앞에 세운 THE TABLE 2026 안내 배너 — 2층 행사장과 프로그램 순서 안내' } },
        { h: '메인 홀 — 긴 테이블 디너', p: '긴 원목 테이블에 둘러앉아 식사하고 대화하는 배치로 잡았습니다.', img: { dir: '2026-11-dinner', n: 3, alt: '벽면 조명과 원목 테이블이 있는 행사장 전경' } },
        { h: '스크린 앞 무대와 패널 좌석', p: '대형 스크린 앞에 진행자와 패널 좌석을 나란히 두고 스피치와 공개 대담을 진행했습니다.', img: { dir: '2026-11-dinner', n: 8, alt: '패널 좌석과 마이크를 활용한 토크 현장' } },
        { h: '홀 안쪽 뷔페', p: '식사는 홀 안쪽에 차린 뷔페 테이블에서 이뤄졌습니다.', img: { dir: '2026-11-dinner', n: 13, alt: '뷔페 공간에서 메인 홀로 이어지는 통로' } },
      ],
      galleryCaption: '메가스팟 건대 1호점 · THE TABLE 2026',
      gallery: [
        { dir: '2026-11-dinner', n: 3, title: '메인 홀과 테이블 배치', alt: '벽면 조명과 원목 테이블이 있는 행사장 전경' },
        { dir: '2026-11-dinner', n: 1, title: '메인 홀 단체 촬영', alt: '긴 테이블과 펜던트 조명이 보이는 메인 홀' },
        { dir: '2026-11-dinner', n: 8, title: '패널 토크', alt: '패널 좌석과 마이크를 활용한 토크 현장' },
        { dir: '2026-11-dinner', n: 13, title: '뷔페와 통로', alt: '뷔페 공간에서 메인 홀로 이어지는 통로' },
        { dir: '2026-11-dinner', n: 15, title: '벽면 장식과 테이블 준비', alt: '메인 홀 벽면과 원목 테이블의 행사 준비 모습' },
        { src: '/assets/img/events/2026-11-dinner/guide-banner.webp', thumb: '/assets/img/events/2026-11-dinner/guide-banner-thumb.webp', title: '1층 안내 배너', alt: '1층 엘리베이터 앞에 세운 THE TABLE 2026 안내 배너' },
        { src: '/assets/img/events/2026-11-dinner/poster.webp', thumb: '/assets/img/events/2026-11-dinner/poster-thumb.webp', title: '행사 포스터', alt: 'THE TABLE 2026 청년 네트워킹 디너쇼 포스터 — 메가스팟 건대점 2층 (일시는 가림)' },
      ],
      galleryNote: '참석자 얼굴과 일부 게시물은 가림 처리했습니다.',
      voices: '주최 측은 행사를 마친 뒤 성황리에 마무리했다는 인사를 올렸고, 그 글에는 준비가 꼼꼼했고 음식이 맛있었다는 참석자 댓글이 달렸습니다.',
      tips: [
        '식사와 프로그램이 겹치는 행사는 1부·식사·2부로 시간을 나눠 안내하면 참석자가 흐름을 따라가기 쉽습니다.',
        '초청 행사는 1층에 안내 배너를, 행사장 입구에 접수처를 두면 입장 확인이 한곳에서 끝납니다.',
        '차로 오는 참석자가 있다면 주차 안내를 미리 넣어 주세요. 건물 주차장은 주차권을 따로 구매해 이용합니다.',
        '뷔페와 생맥주는 대관과 함께 메가스팟에 맡기실 수 있습니다.',
      ],
      related: [['/venues/networking/', '네트워킹 파티 장소 안내'], ['/catering/', '출장뷔페·생맥주'], ['/parking/', '오시는 길·주차'], ['/event-guide/networking-party/', '네트워킹 파티 준비 가이드']],
    },
  },
  {
    slug: 'apex-talk-2026-11', venue: 'g1', type: 'talk',
    date: '2026-11-18', start: '18:30', timeText: '18:30 시작',
    title: 'APEX 11월 모임 · 초청 강연', host: 'APEX',
    summary: '젊은 사업가들이 매달 모이는 APEX의 11월 모임입니다. 초청 연사의 강연 「당신은 무엇을 팔고 있습니까?」와 회원 교류로 진행됐습니다.',
    facts: [['구성', '초청 강연 · 회원 교류'], ['참가', '회원 모임']],
    venueNote: '주최 측 안내의 장소 표기는 ‘메가스팟 건대’입니다.',
    cover: { src: '/assets/img/events/instagram/apex-november-talk.webp', alt: 'APEX 초청 강연 「당신은 무엇을 팔고 있습니까?」 포스터', width: 719, height: 900, poster: true },
    sources: [
      { kind: '주최 측 안내', label: '11월 모임 초청 강연 안내', where: 'Instagram · APEX', url: `${IG}/p/DfTQ3euk7Xx/` },
      { kind: '연사 후기', label: '강연을 마친 연사의 후기', where: 'Instagram · 컬처플레이', date: '2026-11-21', url: `${IG}/reel/DgB8RxiPP39/` },
    ],
  },
  {
    slug: 'shadowverse-wgp-viewing-2026', venue: 'g1', type: 'viewing',
    date: '2026-12-12', start: '10:00', timeText: '10:00부터 대회 종료 시까지',
    title: 'Shadowverse World Grand Prix 2026 Grand Finals 한국 뷰잉파티', host: '사이게임스(Cygames)',
    summary: '일본 요코하마에서 열리는 섀도우버스 세계 대회 결승을 국내 이용자들이 함께 보는 단체 관람 행사입니다. 식사와 다과, 미니 이벤트와 럭키 드로우가 함께 열립니다.',
    facts: [['구성', '대형 스크린 단체 관람 · 식사·다과 · 미니 이벤트·럭키 드로우'], ['참가', '사전 신청(12월 6일 마감) 뒤 선정 · 12월 7일 개별 안내']],
    cover: { dir: '2026-12-12-shadowverse-viewing-v2', n: 3, alt: '대형 스크린과 TV 여러 대로 결승 중계를 보는 뷰잉파티 참가자들' },
    sources: [
      { kind: '주최 측 안내', label: '뷰잉파티 초대 공지', where: 'Instagram · Cygames Korea', url: `${IG}/p/DgMhMDKh6aT/` },
      { kind: '주최 측 안내', label: '한국 뷰잉파티 현장 사진', where: 'Instagram · Cygames Korea', url: `${IG}/p/Dg7MLFZkiMK/` },
      { kind: '주최 측 안내', label: '한국 뷰잉파티 공식 모집 안내', where: '네이버 게임 라운지 · 섀도우버스 월즈 비욘드', url: 'https://game.naver.com/lounge/Shadowverse_Worlds_Beyond/board/detail/8511824' },
      { kind: '보도', label: 'WGP 2026 결승 한국서 응원한다', where: '플레이포럼', date: '2026-11-30', url: 'https://www.playforum.net/news/articleView.html?idxno=635971' },
      { kind: '보도', label: '섀도우버스 한국 뷰잉파티 개최', where: '뉴스탭', date: '2026-12-01', url: 'https://www.newstap.co.kr/news/articleView.html?idxno=338694' },
      { kind: '보도', label: '세계 대회 국내 단체 관람 행사 마련', where: '경향게임스', url: 'https://www.khgames.co.kr/news/articleView.html?idxno=310859' },
      { kind: '보도', label: '뷰잉파티 참가자 모집', where: '게임포커스', url: 'https://gamefocus.co.kr/detail.php?number=180868' },
      { kind: '보도', label: '섀도우버스 결승 뷰잉파티와 현장 미니 이벤트', where: '게임메카', date: '2026-11-30', url: 'https://www.gamemeca.com/view.php?gid=1784435' },
    ],
    story: {
      title: '섀도우버스 월드 그랑프리 2026 한국 뷰잉파티 | 메가스팟 건대 1호점',
      og: 'Shadowverse World Grand Prix 2026 한국 뷰잉파티 · 메가스팟 건대 1호점',
      desc: '2026년 12월 12일 메가스팟 건대 1호점에서 열린 사이게임스 섀도우버스 월드 그랑프리 2026 결승 한국 뷰잉파티의 현장 사진과 공간 구성을 모았습니다.',
      lead: '2026년 12월 12일, 메가스팟 건대 1호점에서 사이게임스(Cygames)의 「Shadowverse World Grand Prix 2026 Grand Finals 한국 뷰잉파티」가 열렸습니다. 일본 요코하마에서 열린 세계 대회 결승을 메인 스크린과 TV 여러 대로 함께 보고, 무대 이벤트와 럭키 드로우를 즐겼습니다.',
      table: [
        ['행사', 'Shadowverse World Grand Prix 2026<small>Korea Viewing Party</small>'],
        ['일시', '2026년 12월 12일(토) 10:00부터 대회 종료 시까지'],
        ['장소', '<a href="/spaces/megaspot-gundae/">메가스팟 건대 1호점</a>'],
        ['주최', '사이게임스(Cygames)'],
      ],
      flowNote: '주최 측 안내와 현장 사진 기준',
      flow: [
        ['입장', '포토월과 전시', '입구 포토월과 복도의 카드 일러스트 전시를 지나 홀로 들어왔습니다.'],
        ['관람', '결승 단체 관람', '메인 스크린과 홀 곳곳의 TV로 결승 경기를 함께 봤습니다.'],
        ['이벤트', '미니 이벤트·럭키 드로우', '무대에서 진행자가 경품을 소개하고 추첨을 진행했습니다.'],
      ],
      programs: ['결승 단체 관람', '미니 이벤트', '럭키 드로우', '식사·다과', '카드 일러스트 전시'],
      programsNote: '주최 측 발표와 현장 구성 기준',
      zones: [
        { h: '메인 스크린과 TV 중계', p: '메인 스크린 옆과 홀 안쪽에 TV를 더 놓아 어느 자리에서도 경기를 볼 수 있게 했습니다.', img: { dir: '2026-12-12-shadowverse-viewing-v2', n: 3, alt: '대형 스크린과 TV 여러 대로 결승 중계를 보는 참가자들' } },
        { h: '무대 이벤트', p: 'Korea Viewing Party 화면 앞에서 진행자들이 경품 추첨을 진행했습니다.', img: { dir: '2026-12-12-shadowverse-viewing-v2', n: 4, alt: 'Korea Viewing Party 화면 앞에서 경품을 들어 보이는 진행자들' } },
        { h: '포토월과 사인보드', p: '대회 키 비주얼 포토월과 사인보드로 입구를 꾸몄습니다.', img: { dir: '2026-12-12-shadowverse-viewing-v2', n: 2, alt: '벽등 아래 걸린 Korea Viewing Party 사인보드' } },
        { h: '복도 일러스트 전시', p: '입구 복도에 카드 일러스트 보드를 이젤로 줄지어 세웠습니다.', img: { dir: '2026-12-12-shadowverse-viewing-v2', n: 5, alt: '복도 이젤에 세운 섀도우버스 카드 일러스트 보드' } },
      ],
      galleryCaption: '메가스팟 건대 1호점 · 섀도우버스 월드 그랑프리 2026 한국 뷰잉파티',
      gallery: [
        { dir: '2026-12-12-shadowverse-viewing-v2', n: 3, title: '결승 중계를 보는 홀', alt: '대형 스크린과 TV 여러 대로 결승 중계를 보는 참가자들' },
        { dir: '2026-12-12-shadowverse-viewing-v2', n: 4, title: '무대 이벤트와 경품', alt: 'Korea Viewing Party 화면 앞에서 경품을 들어 보이는 진행자들' },
        { dir: '2026-12-12-shadowverse-viewing-v2', n: 2, title: '뷰잉파티 사인보드', alt: '벽등 아래 걸린 Korea Viewing Party 사인보드' },
        { dir: '2026-12-12-shadowverse-viewing-v2', n: 1, title: '대회 키 비주얼 포토월', alt: '섀도우버스 월드 그랑프리 2026 키 비주얼 포토월' },
        { dir: '2026-12-12-shadowverse-viewing-v2', n: 5, title: '카드 일러스트 전시', alt: '복도 이젤에 세운 섀도우버스 카드 일러스트 보드' },
        { dir: '2026-12-12-shadowverse-viewing-v2', n: 6, title: '행사 라벨 생수', alt: 'Korea Viewing Party 라벨을 붙인 생수' },
      ],
      galleryNote: '사진 출처: Cygames Korea 인스타그램. 참석자 얼굴은 모자이크 처리했습니다.',
      tips: [
        '단체 관람은 메인 스크린 하나보다 홀 곳곳에 TV를 더하면 뒷자리에서도 경기를 편하게 볼 수 있습니다.',
        '입구 복도에 전시물이나 포토월을 두면 경기 전 대기 시간에도 볼거리가 생깁니다.',
        '생수 라벨 같은 작은 굿즈로 행사 분위기를 통일할 수 있습니다.',
      ],
      related: [['/venues/screening/', '상영회·뷰잉파티 장소 안내'], ['/catering/', '출장뷔페·생맥주'], ['/parking/', '오시는 길·주차']],
    },
  },
  {
    slug: 'gwangjin-solo-christmas-2026', venue: 'g1', type: 'public',
    date: '2026-12-14', start: '19:00', end: '21:00', timeText: '19:00–21:00',
    title: '광진구1인가구지원센터 「미리크리스마스」', host: '광진구1인가구지원센터',
    // 2026-12-30: 운영자가 보낸 현장 사진 4장·영상 1개로 행사 기록을 만듦. 참석자 얼굴은 가림 처리, 영상은 소리를 뺌.
    done: true,
    summary: '여러 세대의 1인가구가 함께 모여 어울린 센터의 연말 특별 프로그램입니다. 크리스마스 장식으로 꾸민 홀에서 뷔페와 함께 진행됐습니다.',
    facts: [['규모', '센터 등록 회원 100명 모집 (청년 50 · 중장년 50)'], ['구성', '메인 스크린 · 테이블 좌석 · 크리스마스 뷔페']],
    cover: { dir: '2026-gwangjin-christmas-mosaic-v3', n: 2, alt: '크리스마스 현수막 아래 테이블에 앉아 진행자를 보는 참석자들' },
    sources: [
      { kind: '주최 측 안내', label: '참여자 모집 안내', where: 'Instagram · 광진구1인가구지원센터', url: `${IG}/p/DgOiygdifsQ/` },
    ],
    story: {
      title: '광진구1인가구지원센터 미리크리스마스 | 메가스팟 건대 1호점',
      og: '광진구1인가구지원센터 미리크리스마스 · 메가스팟 건대 1호점',
      desc: '2026년 12월 메가스팟 건대 1호점에서 열린 광진구1인가구지원센터 「미리크리스마스」의 현장 사진과 뷔페 영상, 공간 구성을 모았습니다.',
      lead: '2026년 12월, 광진구1인가구지원센터가 메가스팟 건대 1호점에서 사회적 관계망 특별프로그램 「미리크리스마스」를 열었습니다. 메인 스크린과 현수막, 트리와 풍선으로 홀을 꾸미고, 한쪽에 크리스마스 뷔페를 차렸습니다.',
      table: [
        ['행사', '미리크리스마스<small>2026년 사회적 관계망 특별프로그램</small>'],
        ['주최', '광진구1인가구지원센터'],
        ['장소', '<a href="/spaces/megaspot-gundae/">메가스팟 건대 1호점</a>'],
        ['모집', '센터 등록 회원 100명<small>청년 50 · 중장년 50</small>'],
      ],
      flowNote: '주최 측 안내와 현장 사진 기준',
      flow: [
        ['진행', '메인 스크린 앞 진행', '참석자들이 테이블에 앉아 메인 스크린 앞 진행자의 안내를 들었습니다.'],
        ['식사', '크리스마스 뷔페', '홀 한쪽에 크리스마스 뷔페를 길게 차렸습니다.'],
      ],
      zones: [
        { h: '메인 스크린과 현수막', p: '메인 스크린에 행사 화면을 띄우고, 벽면에 같은 디자인의 대형 현수막을 걸었습니다.', img: { dir: '2026-gwangjin-christmas-mosaic-v3', n: 1, alt: '미리크리스마스 화면과 현수막이 걸린 홀에 모인 참석자들' } },
        { h: '테이블 좌석', p: '긴 테이블을 여러 줄로 놓고 자리마다 매트와 와인잔을 준비했습니다.', img: { dir: '2026-gwangjin-christmas-mosaic-v3', n: 3, alt: '크리스마스트리와 풍선 장식을 둔 홀을 가득 채운 참석자들' } },
        { h: '크리스마스 뷔페', p: '체크 테이블보와 전구, 포인세티아로 꾸민 테이블에 떡과 과일 꼬치, 김밥, 샌드위치를 차렸습니다.', img: { dir: '2026-gwangjin-christmas-mosaic-v3', n: 4, alt: '체크 테이블보와 전구로 꾸민 크리스마스 뷔페 테이블' } },
      ],
      galleryCaption: '메가스팟 건대 1호점 · 광진구1인가구지원센터 미리크리스마스',
      gallery: [
        { dir: '2026-gwangjin-christmas-mosaic-v3', n: 2, title: '스크린과 현수막', alt: '크리스마스 현수막 아래 테이블에 앉아 진행자를 보는 참석자들' },
        { dir: '2026-gwangjin-christmas-mosaic-v3', n: 1, title: '홀 전경', alt: '미리크리스마스 화면과 현수막이 걸린 홀에 모인 참석자들' },
        { dir: '2026-gwangjin-christmas-mosaic-v3', n: 3, title: '테이블을 채운 참석자', alt: '크리스마스트리와 풍선 장식을 둔 홀을 가득 채운 참석자들' },
        { dir: '2026-gwangjin-christmas-mosaic-v3', n: 4, title: '크리스마스 뷔페', alt: '체크 테이블보와 전구로 꾸민 크리스마스 뷔페 테이블' },
      ],
      video: { src: '/assets/img/events/2026-gwangjin-christmas-mosaic-v3/buffet.mp4', poster: '/assets/img/events/2026-gwangjin-christmas-mosaic-v3/buffet-poster.webp', width: 720, height: 1280, cap: '크리스마스 뷔페 · 무음 영상' },
      voices: '센터가 인스타그램에 올린 참여자 모집 안내를 연결했습니다.',
      tips: [
        '스크린 화면과 현수막을 같은 디자인으로 맞추면 홀 어디에서 찍어도 행사 이름이 사진에 남습니다.',
        '뷔페를 홀 한쪽에 길게 차리면 여러 명이 나란히 음식을 담을 수 있습니다.',
        '트리와 풍선, 전구 같은 소품만 더해도 연말 분위기를 낼 수 있습니다.',
      ],
      related: [['/venues/year-end/', '송년회·신년회 장소 안내'], ['/catering/', '출장뷔페·생맥주'], ['/parking/', '오시는 길·주차']],
    },
  },
  {
    // 2026-12-28 추가: 운영자가 보낸 현장 사진 4장. 행사명·날짜는 현장 스크린과 현수막 기준.
    // 참석자 얼굴과 현수막 속 회장단 인물 사진은 가림 처리함 (사진은 2호점 상세 '지난 행사'와 같은 파일)
    slug: 'gwangjin-jci-inauguration-2026', venue: 'g2', type: 'public', private: true,
    date: '2026-12-10',
    title: '서울광진청년회의소 「2026년 이·취임식 및 전역식 겸 송년의 밤」', host: '서울광진청년회의소',
    summary: '서울광진청년회의소가 메가스팟 건대 2호점에서 연 2027년 회장단 이·취임식과 전역식, 송년의 밤입니다. 레드카펫과 무대, 연단을 두고 원형 테이블에서 만찬을 함께했습니다.',
    facts: [['구성', '무대·연단 · 레드카펫 · 양쪽 스크린 · 원형 테이블 만찬']],
    cover: { dir: '2026-gwangjin-jci-year-end-mosaic', n: 4, alt: '이·취임식 현수막 아래 무대와 강연대, 무대까지 이어진 레드카펫' },
    sources: [],
    story: {
      title: '서울광진청년회의소 이·취임식 및 송년의 밤 | 메가스팟 건대 2호점',
      og: '서울광진청년회의소 이·취임식 · 메가스팟 건대 2호점',
      desc: '2026년 12월 메가스팟 건대 2호점에서 열린 서울광진청년회의소 이·취임식 및 전역식 겸 송년의 밤 현장 사진과 공간 구성을 모았습니다.',
      lead: '2026년 12월, 서울광진청년회의소가 메가스팟 건대 2호점에서 2027년 회장단 이·취임식과 전역식을 겸한 송년의 밤을 열었습니다. 무대 앞까지 레드카펫을 깔고, 메인 홀 전체에 원형 테이블을 두어 식사와 의식을 한자리에서 이어 갔습니다.',
      table: [
        ['행사', '2026년 이·취임식 및 전역식 겸 송년의 밤<small>2027년 회장단 이·취임식</small>'],
        ['주최', '서울광진청년회의소'],
        ['장소', '<a href="/spaces/megaspot-gundae-2/">메가스팟 건대 2호점</a>'],
      ],
      flowNote: '행사 구성 (현장 스크린·현수막 기준)',
      flow: [
        ['만찬', '원형 테이블 만찬', '참석자들이 이름표가 놓인 원형 테이블에 앉아 식사를 함께했습니다.'],
        ['의식', '이·취임식과 전역식', '레드카펫 끝 무대와 연단에서 2027년 회장단 이·취임식과 전역식을 열었습니다.'],
        ['송년', '송년의 밤', '한 해를 마무리하는 송년의 밤을 겸했습니다.'],
      ],
      programs: ['2027년 회장단 이·취임식', '전역식', '송년의 밤 만찬'],
      programsNote: '현장 스크린·현수막 기준',
      zones: [
        { h: '무대와 레드카펫', p: '거울 벽 앞에 무대와 연단 두 개를 놓고, 홀 가운데로 레드카펫을 깔았습니다. 현수막과 회장단 배너, 국기와 단체기를 무대 양옆에 세웠습니다.', img: { dir: '2026-gwangjin-jci-year-end-mosaic', n: 4, alt: '이·취임식 현수막 아래 무대와 강연대, 무대까지 이어진 레드카펫' } },
        { h: '원형 테이블 만찬', p: '네이비 테이블보와 흰 리본 의자 커버를 씌운 원형 테이블에서 식사를 함께했습니다. 테이블마다 이름표를 두어 자리를 안내했습니다.', img: { dir: '2026-gwangjin-jci-year-end-mosaic', n: 3, alt: '이·취임식 스크린 옆 원형 테이블에서 식사하며 대화하는 참석자들' } },
        { h: '양쪽 스크린', p: '무대 양쪽 스크린에 행사명을 띄워 홀 어디에서든 보이게 했습니다.', img: { dir: '2026-gwangjin-jci-year-end-mosaic', n: 2, alt: '행사 스크린 앞 네이비 원형 테이블과 흰 리본을 묶은 의자' } },
      ],
      galleryCaption: '메가스팟 건대 2호점 · 서울광진청년회의소 이·취임식',
      gallery: [
        { dir: '2026-gwangjin-jci-year-end-mosaic', n: 4, title: '레드카펫과 무대', alt: '이·취임식 현수막 아래 무대와 강연대, 무대까지 이어진 레드카펫' },
        { dir: '2026-gwangjin-jci-year-end-mosaic', n: 2, title: '홀 전경', alt: '행사 스크린 앞 네이비 원형 테이블과 흰 리본을 묶은 의자' },
        { dir: '2026-gwangjin-jci-year-end-mosaic', n: 1, title: '만찬 현장', alt: '레드카펫 옆 원형 테이블에서 식사하는 참석자들' },
        { dir: '2026-gwangjin-jci-year-end-mosaic', n: 3, title: '원형 테이블 만찬', alt: '이·취임식 스크린 옆 원형 테이블에서 식사하며 대화하는 참석자들' },
      ],
      galleryNote: '참석자 얼굴과 배너 속 인물 사진은 가림 처리했습니다.',
      tips: [
        '이·취임식처럼 입장 순서가 있는 행사는 무대 앞까지 레드카펫을 깔면 동선이 분명해집니다.',
        '연단을 두 개 두면 이임사와 취임사를 번갈아 진행하기 좋습니다.',
        '테이블보·의자 커버와 출장뷔페는 대관과 함께 메가스팟에 맡기실 수 있습니다.',
      ],
      related: [['/venues/year-end/', '송년회·신년회 장소 안내'], ['/catering/', '출장뷔페·생맥주'], ['/parking/', '오시는 길·주차']],
    },
  },
  {
    slug: 'air-year-end-party-2026', venue: 'g2', type: 'corporate', private: true,
    date: '2026-12-18',
    title: '기업 송년회 「2026 AIR Year-End Party」', host: '기업 단체 고객',
    summary: '한 기업 팀이 메가스팟 건대 2호점에서 연 송년회입니다. 무대 진행과 레크리에이션, 경품 추첨, 크리스마스·새해 포토존을 한 홀에 꾸몄습니다.',
    facts: [['구성', '테이블 좌석 · 무대와 스크린 · 포토존 · 경품 테이블']],
    cover: { dir: '2026-12-18-air-yearend', n: 6, alt: '무대 앞 테이블에 모인 송년회 참석자들' },
    sources: [],
    story: {
      title: '기업 송년회 2026 AIR Year-End Party | 메가스팟 건대 2호점',
      og: '기업 송년회 · 메가스팟 건대 2호점',
      desc: '2026년 12월 메가스팟 건대 2호점에서 열린 기업 송년회 현장 사진과 공간 구성을 모았습니다.',
      lead: '2026년 12월 18일, 메가스팟 건대 2호점에서 한 기업 팀의 송년회가 열렸습니다. 넓은 메인 홀에 테이블을 깔고, 무대 진행과 레크리에이션, 경품 추첨을 이어 갔습니다.',
      table: [
        ['행사', '2026 AIR Year-End Party<small>기업 송년회</small>'],
        ['일시', '2026년 12월 18일(금) 저녁'],
        ['장소', '<a href="/spaces/megaspot-gundae-2/">메가스팟 건대 2호점</a>'],
      ],
      flowNote: '현장 진행 순서',
      flow: [
        ['입장', '입장과 식사', '입구 행거에 외투를 걸고 테이블에 앉아 식사를 시작했습니다.'],
        ['본행사', '무대 진행', '양쪽 스크린과 무대에서 레크리에이션을 진행했습니다.'],
        ['마무리', '경품 추첨', '룰렛과 추첨함으로 경품을 나눴습니다.'],
      ],
      programs: ['테이블 디너', '무대 레크리에이션', '룰렛·경품 추첨', '크리스마스·새해 포토존'],
      programsNote: '현장 구성 기준',
      zones: [
        { h: '메인 홀 테이블 좌석', p: '홀 전체에 테이블을 깔아 많은 인원이 함께 앉았습니다.', img: { dir: '2026-12-18-air-yearend', n: 11, alt: '홀 안쪽까지 이어진 좌석' } },
        { h: '무대와 양쪽 스크린', p: '무대 양쪽 스크린에 진행 화면을 띄웠습니다.', img: { dir: '2026-12-18-air-yearend', n: 7, alt: '무대 진행에 박수를 치는 참석자들' } },
        { h: '포토월과 경품 테이블', p: '은색 커튼 포토월 옆에 룰렛과 경품 테이블을 두었습니다.', img: { dir: '2026-12-18-air-yearend', n: 10, alt: '은색 커튼 포토월과 경품 추첨 테이블' } },
        { h: '새해 포토존', p: '입구 쪽에 HAPPY NEW YEAR 풍선 포토존을 꾸몄습니다.', img: { dir: '2026-12-18-air-yearend', n: 3, alt: 'HAPPY NEW YEAR 풍선 포토존' } },
      ],
      galleryCaption: '메가스팟 건대 2호점 · 기업 송년회',
      gallery: [
        { dir: '2026-12-18-air-yearend', n: 6, title: '무대와 메인 홀', alt: '무대 앞 테이블에 모인 송년회 참석자들' },
        { dir: '2026-12-18-air-yearend', n: 5, title: '홀 전경', alt: '긴 메인 홀에 줄지어 놓인 테이블' },
        { dir: '2026-12-18-air-yearend', n: 7, title: '레크리에이션', alt: '무대 진행에 박수를 치는 참석자들' },
        { dir: '2026-12-18-air-yearend', n: 8, title: '테이블 사이', alt: '테이블 사이에 서서 진행을 지켜보는 참석자' },
        { dir: '2026-12-18-air-yearend', n: 9, title: '무대 옆 룰렛', alt: '무대 옆 룰렛과 포토월 쪽 테이블' },
        { dir: '2026-12-18-air-yearend', n: 11, title: '홀 안쪽까지', alt: '홀 안쪽까지 이어진 좌석' },
        { dir: '2026-12-18-air-yearend', n: 10, title: '포토월과 경품 테이블', alt: '은색 커튼 포토월과 경품 추첨 테이블' },
        { dir: '2026-12-18-air-yearend', n: 1, title: '준비한 선물', alt: '입구 카운터에 쌓아 둔 선물 상자' },
        { dir: '2026-12-18-air-yearend', n: 2, title: '새해 포토존', alt: 'HAPPY NEW YEAR 풍선과 눈사람·산타 풍선 포토존' },
        { dir: '2026-12-18-air-yearend', n: 3, title: '포토존 정면', alt: '은색 커튼과 크리스마스 풍선 포토존 정면' },
        { dir: '2026-12-18-air-yearend', n: 4, title: '옷걸이 존', alt: '참석자 외투를 거는 행거' },
      ],
      galleryNote: '참석자 얼굴은 가림 처리했습니다.',
      tips: [
        '인원이 많은 송년회는 입구에 외투 행거를 두면 테이블 주변이 넓어집니다.',
        '경품 추첨은 룰렛을 무대 옆에 두면 진행이 한눈에 보입니다.',
        '뷔페와 주류는 대관과 함께 메가스팟에 맡기실 수 있습니다.',
      ],
      related: [['/venues/year-end/', '송년회·신년회 장소 안내'], ['/catering/', '출장뷔페·생맥주'], ['/parking/', '오시는 길·주차']],
    },
  },
  {
    slug: 'gsis-winter-gala-2026', venue: 'g1', type: 'campus',
    date: '2026-12-18', start: '18:00', end: '23:00', timeText: '18:00–23:00',
    title: '연세대학교 국제학대학원 「GSIS Winter Gala」', host: '연세대학교 국제학대학원(GSIS) 학생회',
    summary: '연세대학교 국제학대학원 학생회가 연 겨울 갈라입니다. ‘A Night in Hollywood’를 주제로 레드카펫 입장, 디너, 영화 게임, DJ 공연을 저녁 다섯 시간 동안 진행했습니다.',
    facts: [['주제', 'A Night in Hollywood'], ['구성', '레드카펫 입구 · 메인 홀 디너 · 바 · 영화 게임 존 · DJ 부스']],
    cover: { dir: '2026-12-18-gsis-gala-v2', n: 7, alt: 'GSIS Winter Gala 메인 홀에서 식사하는 참석자들' },
    venueNote: '주최 측 안내의 장소 표기는 ‘Konkuk Univ Megaspot’입니다.',
    sources: [
      { kind: '주최 측 안내', label: 'GSIS Winter Gala 안내', where: 'Instagram · Yonsei GSIS Student Association', url: `${IG}/p/DgMFuicTawv/` },
    ],
    story: {
      title: '연세대 국제학대학원 GSIS Winter Gala | 메가스팟 건대 1호점',
      og: 'GSIS Winter Gala · A Night in Hollywood · 메가스팟 건대 1호점',
      desc: '2026년 12월 메가스팟 건대 1호점에서 열린 연세대학교 국제학대학원 학생회 겨울 갈라 「A Night in Hollywood」 현장 사진과 공간 구성을 모았습니다.',
      lead: '2026년 12월 18일 금요일 저녁, 메가스팟 건대 1호점에서 연세대학교 국제학대학원 학생회의 겨울 갈라가 열렸습니다. 할리우드를 주제로 레드카펫 입구부터 영화 게임, DJ 부스까지 공간 전체를 꾸몄습니다.',
      table: [
        ['행사', 'GSIS Winter Gala<small>A Night in Hollywood</small>'],
        ['일시', '2026년 12월 18일(금) 18:00–23:00'],
        ['장소', '<a href="/spaces/megaspot-gundae/">메가스팟 건대 1호점</a>'],
        ['주최', '연세대학교 국제학대학원(GSIS) 학생회'],
      ],
      flowNote: '현장 Guest Timeline 안내판 기준',
      flow: [
        ['18:00', '입장·레드카펫', '골든 티켓을 받고 레드카펫과 포토월에서 사진을 남겼습니다.'],
        ['18:45', '환영사', '주최 측과 동문 게스트가 인사를 전했습니다.'],
        ['19:00', '디너', '뷔페에서 음식을 담아 테이블에서 식사했습니다.'],
        ['20:00', '테이블 퀴즈·골든 티켓 추첨', '테이블별 영화 퀴즈와 경품 추첨을 진행했습니다.'],
        ['21:00', 'DJ와 댄스', 'DJ 음악에 맞춰 춤추며 어울렸습니다.'],
        ['22:45', '마지막 곡·마무리 인사', '마지막 곡과 주최 측 감사 인사로 마쳤습니다.'],
      ],
      programs: ['레드카펫 포토월', '메인 홀 디너', '바', '영화 맞히기 게임', '사인북', 'DJ 공연'],
      programsNote: '현장 구성 기준',
      zones: [
        { h: '레드카펫 입구', p: '입구에 레드카펫과 접수 테이블을 두고 손님을 맞았습니다.', img: { dir: '2026-12-18-gsis-gala-v2', n: 1, alt: '레드카펫과 포토월이 있는 갈라 입구' } },
        { h: '메인 홀 디너', p: '메인 홀 테이블에서 식사하며 교류했습니다.', img: { dir: '2026-12-18-gsis-gala-v2', n: 7, alt: '메인 홀에 모여 식사하는 참석자들' } },
        { h: '영화 게임 존', p: '스타 맞히기, 이모지 영화, 명대사 잇기 게임 보드를 곳곳에 두었습니다.', img: { dir: '2026-12-18-gsis-gala-v2', n: 11, alt: 'Who Are These Stars 게임 보드' } },
        { h: 'DJ 부스', p: '홀 한쪽에 DJ 부스를 두고 음악을 이어 갔습니다.', img: { dir: '2026-12-18-gsis-gala-v2', n: 15, alt: '음악을 맡은 DJ 부스' } },
      ],
      galleryCaption: '메가스팟 건대 1호점 · GSIS Winter Gala',
      gallery: [
        { dir: '2026-12-18-gsis-gala-v2', n: 1, title: '레드카펫 입장', alt: '레드카펫과 포토월이 있는 갈라 입구' },
        { dir: '2026-12-18-gsis-gala-v2', n: 2, title: '입구 접수', alt: '레드카펫 옆 접수 테이블' },
        { dir: '2026-12-18-gsis-gala-v2', n: 4, title: '웰컴 존', alt: '입구에서 손님을 맞는 리셉션' },
        { dir: '2026-12-18-gsis-gala-v2', n: 3, title: '골드 포토월', alt: '금색 틴슬 커튼 포토월' },
        { dir: '2026-12-18-gsis-gala-v2', n: 7, title: '메인 홀 디너', alt: '메인 홀에 모여 식사하는 참석자들' },
        { dir: '2026-12-18-gsis-gala-v2', n: 5, title: '메인 홀 전경', alt: '조명 아래 테이블이 놓인 메인 홀' },
        { dir: '2026-12-18-gsis-gala-v2', n: 9, title: '테이블 사이 교류', alt: '테이블 사이에서 대화하는 참석자들' },
        { dir: '2026-12-18-gsis-gala-v2', n: 6, title: '바', alt: '음료를 준비하는 바 카운터' },
        { dir: '2026-12-18-gsis-gala-v2', n: 8, title: '뷔페', alt: '뷔페 테이블에 차린 음식' },
        { dir: '2026-12-18-gsis-gala-v2', n: 10, title: '장미 장식 기둥', alt: '장미로 꾸민 벽돌 기둥' },
        { dir: '2026-12-18-gsis-gala-v2', n: 11, title: '스타 맞히기 게임', alt: 'Who Are These Stars 게임 보드' },
        { dir: '2026-12-18-gsis-gala-v2', n: 12, title: '이모지 영화 게임', alt: '풍선과 이모지 영화 맞히기 게임' },
        { dir: '2026-12-18-gsis-gala-v2', n: 13, title: '명대사 잇기 게임', alt: 'Finish the Movie Quote 게임 보드' },
        { dir: '2026-12-18-gsis-gala-v2', n: 14, title: '사인북', alt: '오스카 트로피와 사인북 테이블' },
        { dir: '2026-12-18-gsis-gala-v2', n: 15, title: 'DJ 부스', alt: '음악을 맡은 DJ 부스' },
        { dir: '2026-12-18-gsis-gala-v2', n: 16, title: '영화 기대작 투표', alt: '가장 기대되는 영화 투표 보드' },
      ],
      galleryNote: '참석자 얼굴과 일부 게시물은 가림 처리했습니다.',
      stories: {
        title: '주최 측 인스타그램 스토리',
        desc: '주최 측 학생회 계정(@yonseigsis_gsa)에 올라온 당일 스토리입니다.',
        caption: 'Instagram 스토리 · Yonsei GSIS Student Association',
        note: '스토리는 24시간 뒤 사라져 화면을 캡처해 옮겼습니다. 참석자 얼굴과 게시물 속 인물 사진은 가림 처리했습니다.',
        items: [
          { src: '/assets/img/events/2026-12-18-gsis-gala-v2/story-01.webp', thumb: '/assets/img/events/2026-12-18-gsis-gala-v2/story-01-thumb.webp', title: '레드카펫 입구와 순서 안내', alt: '레드카펫 입구와 Guest Timeline 안내판' },
          { src: '/assets/img/events/2026-12-18-gsis-gala-v2/story-02.webp', thumb: '/assets/img/events/2026-12-18-gsis-gala-v2/story-02-thumb.webp', title: '행사 준비 모습', alt: '게임 테이블, 트로피, 디너 테이블, 창가 뷔페' },
          { src: '/assets/img/events/2026-12-18-gsis-gala-v2/story-03.webp', thumb: '/assets/img/events/2026-12-18-gsis-gala-v2/story-03-thumb.webp', title: '초대 티켓과 트로피', alt: 'GSIS Winter Gala 초대 티켓, 트로피, 풍선 장식' },
          { src: '/assets/img/events/2026-12-18-gsis-gala-v2/story-04.webp', thumb: '/assets/img/events/2026-12-18-gsis-gala-v2/story-04-thumb.webp', title: '포토 소품과 게임 테이블', alt: '포토 소품, 테이블 장식, 스타 맞히기 게임' },
          { src: '/assets/img/events/2026-12-18-gsis-gala-v2/story-05.webp', thumb: '/assets/img/events/2026-12-18-gsis-gala-v2/story-05-thumb.webp', title: '뷔페와 게임 시작', alt: '뷔페 음식, 개인 접시, Let the games begin 화면' },
          { src: '/assets/img/events/2026-12-18-gsis-gala-v2/story-06.webp', thumb: '/assets/img/events/2026-12-18-gsis-gala-v2/story-06-thumb.webp', title: '디너 현장', alt: '카메라 너머로 보이는 디너 테이블 전경' },
        ],
      },
      tips: [
        '테마 파티는 입구에 레드카펫·포토월을 두면 입장부터 분위기가 잡힙니다.',
        '홀 곳곳에 게임 보드를 나눠 두면 식사 뒤에도 참석자가 자연스럽게 섞입니다.',
        '뷔페와 생맥주는 대관과 함께 메가스팟에 맡기실 수 있습니다.',
      ],
      related: [['/venues/networking/', '네트워킹 파티 장소 안내'], ['/catering/', '출장뷔페·생맥주'], ['/parking/', '오시는 길·주차']],
    },
  },
  {
    slug: 'pharms-night-2026', venue: 'g1', type: 'campus',
    date: '2026-12-22', start: '16:00', end: '19:00', timeText: '16:00–19:00',
    title: '2026 약대협 결산총회: 팜즈나잇', host: '대한약학대학학생협회',
    summary: '전국 약대생이 모여 약대협의 한 해 활동을 돌아보고 교류한 결산총회입니다. 우수 협력동아리 시상과 결산발표에 이어 크리스마스 퀴즈와 사연 읽기 레크리에이션을 진행했습니다.',
    facts: [['구성', '우수 협력동아리 시상 · 결산발표 · 크리스마스 퀴즈 · 사연 읽기'], ['참가', '약대생 대상 사전 모집']],
    newsThumbnail: { src: '/assets/img/events/news/pharms-night-2026.webp', credit: '대한약학대학학생협회 제공 · 약사공론' },
    cover: { src: '/assets/img/events/news/pharms-night-2026.webp', width: 556, height: 417, credit: '대한약학대학학생협회 제공 · 약사공론', alt: 'Pharm\'s Night 화면이 띄워진 메가스팟 건대 1호점 홀과 객석 · 참석자 얼굴 흐림 처리' },
    sources: [
      { kind: '주최 측 안내', label: '팜즈나잇 일정과 모집 안내', where: 'Instagram · 대한약학대학학생협회', date: '2026-11-15', url: PHARMS_NIGHT_POST },
      { kind: '보도', label: '약대협 결산총회 팜즈나잇 성료', where: '약사공론', date: '2026-12-24', url: 'https://www.kpanews.co.kr/news/articleView.html?idxno=552123' },
    ],
  },
  {
    slug: 'hanatour-global-mingling-time-2026', venue: 'g1', type: 'networking',
    date: '2026-12-24',
    title: '하나투어 글로벌 밍글링 타임 서울편', host: '하나투어',
    summary: '혼자 여행을 즐기는 또래 참가자들이 팀별 미션과 여행 취향 매칭을 통해 서로 알아가는 크리스마스이브 네트워킹 행사입니다.',
    facts: [['구성', '팀별 미션 · 여행 취향 매칭 게임'], ['대상', '20~35세 1인 참가자 140명'], ['참가', '세부 일정과 신청은 주최 측 안내에서 확인']],
    newsThumbnail: { src: '/assets/img/events/news/hanatour-mingling-2026.webp', credit: '하나투어 제공', poster: true },
    cover: { dir: '2026-12-24-hanatour-mingling-v2', n: 7, alt: 'MERRY MINGLING 화면 앞에 도시 이름 팻말을 올린 긴 테이블' },
    sources: [
      { kind: '주최 측 안내', label: '글로벌 밍글링 타임 서울편 공식 발표', where: '하나투어 뉴스룸', date: '2026-12-07', url: 'https://hanatourcompany.com/kr/newsroom/news/view?idx=3264' },
      { kind: '보도', label: '혼자 떠나는 여행객을 위한 서울 교류 모임', where: '매일경제', date: '2026-12-08', url: 'https://www.mk.co.kr/news/pick/12228901' },
      { kind: '보도', label: '크리스마스이브에 열리는 하나투어 교류 행사', where: '헤럴드경제', date: '2026-12-08', url: 'https://biz.heraldcorp.com/article/10961999' },
      { kind: '보도', label: '국내외 7개 도시에서 이어지는 네트워킹 행사', where: '뉴스핌', date: '2026-12-07', url: 'https://www.newspim.com/news/view/20261207000327' },
      { kind: '보도', label: '혼자 온 또래 여행객을 잇는 글로벌 밍글링 타임', where: '디지틀조선일보', date: '2026-12-07', url: 'https://digitalchosun.dizzo.com/site/data/html_dir/2026/12/07/2026120780032.html' },
      { kind: '보도', label: '겨울여행 특집에서 소개한 서울 밍글링 타임', where: '이투데이', date: '2026-12-11', url: 'https://www.etoday.co.kr/news/view/2659041' },
      { kind: '보도', label: '연말 맞춤형 여행과 서울 밍글링 타임', where: '뉴데일리', date: '2026-12-09', url: 'https://biz.newdaily.co.kr/site/data/html/2026/12/09/2026120950043.html' },
      { kind: '보도', label: '똑똑한여행에 소개된 하나투어 연말 교류 행사', where: '에너지경제신문', date: '2026-12-07', url: 'https://www.ekn.kr/web/view.php?key=20261207024099648' },
    ],
    story: {
      title: '하나투어 글로벌 밍글링 타임 서울편 | 메가스팟 건대 1호점',
      og: '하나투어 글로벌 밍글링 타임 서울편 · 메가스팟 건대 1호점',
      desc: '2026년 크리스마스이브 메가스팟 건대 1호점에서 열린 하나투어 글로벌 밍글링 타임 서울편의 현장 사진과 공간 구성을 모았습니다.',
      lead: '2026년 12월 24일 크리스마스이브, 메가스팟 건대 1호점에서 하나투어의 「글로벌 밍글링 타임 서울편」이 열렸습니다. 혼자 여행을 즐기는 20~35세 참가자 140명이 도시 이름을 붙인 테이블에 나눠 앉아 팀별 미션과 여행 취향 매칭 게임으로 어울렸습니다.',
      table: [
        ['행사', '글로벌 밍글링 타임 서울편<small>Be a Mingler</small>'],
        ['일시', '2026년 12월 24일(목) 크리스마스이브'],
        ['장소', '<a href="/spaces/megaspot-gundae/">메가스팟 건대 1호점</a>'],
        ['주최', '하나투어'],
        ['규모', '20~35세 1인 참가자 140명<small>주최 측 발표 기준</small>'],
      ],
      flowNote: '현장 구성 기준',
      flow: [
        ['입장', '접수와 입장권', '접수대에서 항공권 모양 입장권을 받고 매칭 추첨함에 번호표를 넣었습니다.'],
        ['본행사', '도시별 팀 미션', '파리·카이로·뉴델리 같은 도시 이름 테이블에 나눠 앉아 팀별 미션을 진행했습니다.'],
        ['교류', '여행 취향 매칭', '여행 취향 매칭 게임으로 다른 테이블 참가자와도 어울렸습니다.'],
      ],
      programs: ['항공권 모양 입장권', '도시 이름 테이블', '팀별 미션', '여행 취향 매칭 게임', '크리스마스 포토존'],
      programsNote: '주최 측 발표와 현장 구성 기준',
      zones: [
        { h: '입구 현수막과 복도', p: '입구에 행사 현수막을 걸고, 복도를 겨울 리스와 벽등으로 꾸몄습니다.', img: { dir: '2026-12-24-hanatour-mingling-v2', n: 6, alt: '겨울 리스로 꾸민 입구 복도와 안쪽 포토존' } },
        { h: '메인 홀 도시별 테이블', p: '긴 테이블마다 도시 이름과 번호 팻말을 올려 팀을 나눴습니다.', img: { dir: '2026-12-24-hanatour-mingling-v2', n: 7, alt: 'MERRY MINGLING 화면 앞에 도시 이름 팻말을 올린 긴 테이블' } },
        { h: '크리스마스 포토존', p: '흰 트리와 리본 상자, 오로라 풍선으로 홀 한쪽에 포토존을 만들었습니다.', img: { dir: '2026-12-24-hanatour-mingling-v2', n: 9, alt: '흰 트리와 리본 상자, 오로라 풍선으로 꾸민 포토존' } },
        { h: '접수와 매칭 추첨함', p: '접수대에 항공권 모양 입장권과 WOMEN·MEN 추첨함을 두었습니다.', img: { dir: '2026-12-24-hanatour-mingling-v2', n: 4, alt: '하나투어 로고와 WOMEN·MEN 추첨함' } },
      ],
      galleryCaption: '메가스팟 건대 1호점 · 하나투어 글로벌 밍글링 타임 서울편',
      gallery: [
        { dir: '2026-12-24-hanatour-mingling-v2', n: 7, title: '스크린과 도시별 테이블', alt: 'MERRY MINGLING 화면 앞에 도시 이름 팻말을 올린 긴 테이블' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 8, title: '측면에서 본 메인 홀', alt: '스크린 옆 바 카운터와 도시별 테이블' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 2, title: '행사 전 테이블 세팅', alt: '도시 이름과 번호 팻말을 올린 긴 테이블과 펜던트 조명' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 9, title: '크리스마스 포토존', alt: '흰 트리와 리본 상자, 오로라 풍선으로 꾸민 포토존' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 10, title: '포토존 측면', alt: '오로라 풍선과 반짝이 트리가 놓인 포토존 옆모습' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 1, title: '입구 현수막', alt: '하나투어 글로벌 밍글링 타임 서울 편 현수막' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 6, title: '입구 복도', alt: '겨울 리스로 꾸민 입구 복도와 안쪽 포토존' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 5, title: '겨울 리스 장식', alt: '벽등과 겨울 리스로 꾸민 입구 복도' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 3, title: '항공권 모양 입장권', alt: '접수대에 놓인 항공권 모양 입장권' },
        { dir: '2026-12-24-hanatour-mingling-v2', n: 4, title: '매칭 추첨함', alt: '하나투어 로고와 WOMEN·MEN 추첨함' },
      ],
      galleryNote: '참석자 얼굴은 가림 처리했습니다.',
      tips: [
        '처음 만난 참가자가 많은 행사는 테이블마다 도시·팀 이름을 붙이면 자리를 찾고 대화를 시작하기 쉽습니다.',
        '입장권과 추첨함을 접수대에 함께 두면 입장 확인과 매칭 준비가 한곳에서 끝납니다.',
        '포토존은 메인 홀 한쪽에 두면 프로그램 사이 쉬는 시간에 자연스럽게 사람이 모입니다.',
      ],
      related: [['/venues/networking/', '네트워킹 행사 장소 안내'], ['/catering/', '출장뷔페·생맥주'], ['/parking/', '오시는 길·주차']],
    },
  },
  {
    slug: 'new-year-party-2026', venue: 'g1', type: 'party',
    date: '2026-12-31', start: '21:00', end: '02:00', endNextDay: true, timeText: '21:00–다음 날 02:00',
    title: 'New Year’s Eve 파티 · The Movement × The Boys', host: 'The Movement',
    // 2027-01-02: 운영자가 보낸 주최 측 스토리 영상 4개로 행사 기록을 만듦. 참석자 얼굴과 벽면 안내문은 가림 처리, 소리는 뺌.
    done: true,
    summary: '라이브 DJ와 칵테일을 즐기며 함께 새해를 맞은 스탠딩 파티입니다. 메인 스크린에 카운트다운을 띄우고 잔을 들어 2027년을 맞았습니다.',
    facts: [['구성', '라이브 DJ · 칵테일 스타일 스탠딩 · 새해 카운트다운'], ['참가', '사전 등록 또는 현장 구매']],
    cover: { dir: '2026-new-year-party-mosaic', n: 1, alt: '2027 새해 화면을 띄운 메인 스크린 앞에서 잔과 손을 든 참석자들' },
    sources: [
      { kind: '주최 측 안내', label: '새해 파티 안내', where: 'Instagram · The Movement', url: `${IG}/p/DgJ4MizIxcm/` },
    ],
    story: {
      title: '새해맞이 DJ 파티 The Movement × The Boys | 메가스팟 건대 1호점',
      og: 'New Year’s Eve 파티 · 메가스팟 건대 1호점',
      desc: '2026년 12월 메가스팟 건대 1호점에서 열린 The Movement × The Boys 새해맞이 파티의 현장 영상 4개와 공간 구성을 모았습니다.',
      lead: '2026년 12월, The Movement와 The Boys가 메가스팟 건대 1호점에서 새해맞이 파티를 열었습니다. 바에 DJ 장비를 놓고 홀은 스탠딩으로 비웠고, 메인 스크린에 카운트다운을 띄워 다 같이 2027년을 맞았습니다.',
      table: [
        ['행사', 'New Year’s Eve 파티<small>The 2027 New Year’s Gala</small>'],
        ['주최', 'The Movement × The Boys'],
        ['장소', '<a href="/spaces/megaspot-gundae/">메가스팟 건대 1호점</a>'],
        ['형식', '칵테일 스타일 스탠딩<small>라이브 DJ · 새해 카운트다운</small>'],
      ],
      flowNote: '주최 측 안내와 현장 영상 기준',
      flow: [
        ['교류', '칵테일 스탠딩', '참석자들이 바에서 음료를 받아 홀 곳곳에서 어울렸습니다.'],
        ['카운트다운', '새해 카운트다운', '메인 스크린에 남은 시간을 띄우고, 잔을 들어 함께 새해를 맞았습니다.'],
        ['공연', '라이브 DJ', '바에 놓은 DJ 부스 앞으로 모여 음악을 즐겼습니다.'],
      ],
      zones: [
        { h: '메인 스크린', p: '대형 스크린에 카운트다운과 새해 화면을 띄워 홀 뒤쪽에서도 함께 볼 수 있게 했습니다.', img: { dir: '2026-new-year-party-mosaic', n: 2, alt: '새해 카운트다운을 띄운 메인 스크린과 휴대폰으로 찍는 참석자들' } },
        { h: '바 위의 DJ 부스', p: '바 상판에 DJ 컨트롤러와 모니터 스피커를 놓아 참석자와 마주 보는 부스를 만들었습니다.', img: { dir: '2026-new-year-party-mosaic', n: 3, alt: '바 위에 놓은 DJ 컨트롤러와 스피커, 그 앞에 모인 참석자들' } },
        { h: '스탠딩 홀', p: '가운데를 비워 서서 이야기하고 춤출 자리를 넓게 두었습니다.', img: { dir: '2026-new-year-party-mosaic', n: 4, alt: '초록 조명 아래 홀을 가득 채운 참석자들' } },
      ],
      videos: [
        { src: '/assets/img/events/2026-new-year-party-mosaic/countdown.mp4', poster: '/assets/img/events/2026-new-year-party-mosaic/countdown-poster.webp', width: 720, height: 1280, cap: '새해 카운트다운' },
        { src: '/assets/img/events/2026-new-year-party-mosaic/dj.mp4', poster: '/assets/img/events/2026-new-year-party-mosaic/dj-poster.webp', width: 720, height: 1280, cap: '라이브 DJ' },
        { src: '/assets/img/events/2026-new-year-party-mosaic/venue.mp4', poster: '/assets/img/events/2026-new-year-party-mosaic/venue-poster.webp', width: 720, height: 1280, cap: '파티 현장 둘러보기' },
        { src: '/assets/img/events/2026-new-year-party-mosaic/hall.mp4', poster: '/assets/img/events/2026-new-year-party-mosaic/hall-poster.webp', width: 720, height: 1280, cap: '새해를 맞은 홀' },
      ],
      videosNote: '영상 출처 · Instagram The Movement',
      voices: '주최 측이 인스타그램에 올린 새해 파티 안내를 연결했습니다.',
      tips: [
        '카운트다운은 메인 스크린에 크게 띄우면 홀 어디에서나 같은 순간을 맞을 수 있습니다.',
        'DJ 부스를 바에 두면 홀 바닥을 스탠딩 공간으로 넓게 쓸 수 있습니다.',
        '자정을 넘기는 파티라면 정리와 귀가 시간까지 넣어 이용 시간을 잡아 보세요.',
      ],
      related: [['/venues/party/', '대형 파티 장소 안내'], ['/catering/', '출장뷔페·생맥주'], ['/parking/', '오시는 길·주차']],
    },
  },
];
