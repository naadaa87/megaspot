// =====================================================================
//  메가스팟 · 공간 데이터
//  - 플랫폼에 노출되는 모든 공간은 이 파일의 형식을 따릅니다.
//  - 새 공간(직영·외부 호스트)을 추가할 때는 아래 객체를 복사해 채우고,
//    확인되지 않은 값은 비워 두거나 note에 "확인 필요"로 적습니다.
//  - type: 'direct'(직영) | 'managed'(운영 위탁) | 'host'(외부 호스트)
// =====================================================================

// cover: 목적 카드 대표 이미지 — 's'로 시작하면 활용 장면, 'p'로 시작하면 공간 사진
window.MEGASPOT_PURPOSES = [
  { id:'seminar',    label:'강연·세미나',        en:'SEMINAR',     cover:'s01', desc:'발표가 잘 보이고 잘 들리는 행사. 좌석·화면·마이크·연결 지원이 핵심입니다.' },
  { id:'workshop',   label:'워크숍·팀빌딩',      en:'WORKSHOP',    cover:'s05', desc:'팀별 토론과 활동이 이어지는 기업 행사. 테이블 배치와 전원, 진행 동선이 중요합니다.' },
  { id:'networking', label:'네트워킹·리셉션',    en:'NETWORKING',  cover:'s04', desc:'서서 움직이며 대화하는 교류 행사. 접수 동선과 음료 자리, 활동 면적을 먼저 봅니다.' },
  { id:'community',  label:'커뮤니티 정기 모임', en:'COMMUNITY',   cover:'s13', desc:'보드게임·독서·동호회처럼 반복되는 모임. 일정 협의와 반복 견적이 필요합니다.' },
  { id:'class',      label:'원데이 클래스·멘토링', en:'CLASS',     cover:'s11', desc:'플라워·드로잉 같은 원데이 클래스와 소그룹 멘토링. 작업 테이블과 재료 정리, 물 사용을 확인합니다.' },
  { id:'culture',    label:'공연·상영회',        en:'CULTURE',     cover:'s07', desc:'어쿠스틱 공연과 영화 상영, 토크 콘서트. 화면·음향과 객석 시야, 종료 시각을 먼저 맞춥니다.' },
  { id:'party',      label:'단체 파티·기념행사', en:'CELEBRATION', cover:'s22', desc:'장식·음식·프로그램을 함께 하는 모임. 반입·주류·소음·정리 조건을 먼저 확인합니다.' },
  { id:'popup',      label:'팝업·마켓·전시',     en:'POP-UP',      cover:'s16', desc:'판매 부스와 전시를 함께 꾸리는 행사. 반입 동선·전력·설치·철수 조건을 견적에 담습니다.' },
  { id:'shooting',   label:'촬영·콘텐츠',        en:'SHOOTING',    cover:'v02', desc:'통제 가능한 촬영 환경. 자연광·소음·전력과 초상권 관리를 확인합니다.' }
];

window.MEGASPOT_REGIONS = [
  { id:'seoul-east',  label:'서울 동부권 (광진·성동·동대문)', active:true },
  { id:'seoul-north', label:'서울 북부권', active:false },
  { id:'seoul-south', label:'서울 남부권', active:false },
  { id:'seoul-west',  label:'서울 서부권', active:false },
  { id:'gyeonggi',    label:'경기·인천', active:false }
];

window.MEGASPOT_FEATURES = [
  { id:'screen',   label:'대형 화면·프로젝터' },
  { id:'sound',    label:'음향·무선마이크' },
  { id:'kitchen',  label:'싱크·냉장고 준비 공간' },
  { id:'parking',  label:'주차 가능' },
  { id:'elevator', label:'엘리베이터' },
  { id:'wifi',     label:'와이파이' },
  { id:'lounge',   label:'라운지·창가 좌석' },
  { id:'booth',    label:'진행부스' },
  { id:'stage',    label:'무대 설치 가능' },
  { id:'outdoor',  label:'야외 공간' }
];

window.MEGASPOT_THEMES = [
  { id:'industrial', label:'인더스트리얼' },
  { id:'bright',     label:'밝은 홀' },
  { id:'lounge',     label:'라운지형' },
  { id:'rooftop',    label:'루프탑·야외' },
  { id:'classic',    label:'클래식·연회장' }
];

window.MEGASPOT_SPACES = [
  {
    id: 'megaspot-gundae',
    slug: 'megaspot-gundae',
    name: '메가스팟 건대 1호',
    shortName: '건대 1호',
    nameEn: 'MEGASPOT GUNDAE 1',
    type: 'direct',
    typeLabel: '직영',
    status: 'open',
    statusLabel: '지금 예약 가능',
    sibling: { id: 'megaspot-gundae-2', note: '같은 층 다른 호실에 400평 메가스팟 건대 2호가 있습니다. 100명이 넘는 행사는 2호도 함께 비교해 보세요.' },
    tagline: '건대입구 한아름건물 2층 190평 초대형 개방형 홀 · 최대 200명 · 실제 운영 사진',
    summary: '190평 전용 홀 전체를 단독으로 쓰는 초대형 홀입니다. 기둥 사이로 긴 테이블을 길게 놓아도 통로가 남고, 200인치 레이저 빔프로젝터와 무선마이크·4웨이 음향, 200명분 테이블·의자, 진행부스와 진행팀 공간, 싱크·냉장고 준비 공간, 대형 창고, 창가와 안쪽 라운지가 한 층에 이어져 있습니다. 세미나와 워크숍은 물론 클래스, 공연·상영회, 가족 행사까지 배치만 바꿔 열 수 있고, 메가스팟이 직접 운영합니다.',
    address: '서울 광진구 능동로13길 39 한아름건물 2층',
    jibunAddress: '서울 광진구 화양동 10-1',
    addressShort: '광진구 능동로13길 39 · 한아름건물 2층',
    roadAddress: '서울 광진구 능동로13길 39',
    building: '한아름건물',
    floor: '2층',
    region: 'seoul-east',
    regionLabel: '서울 광진구',
    nearby: '지하철 2·7호선 건대입구역 인근 · 화양동',
    mapQuery: '서울 광진구 화양동 10-1',
    area: { pyeong: 190, m2: 628, note: '190평은 운영자 확인 기준 전체 면적이며, 배치별 사용 면적은 행사 조건에 맞춰 안내합니다.' },
    capacity: { max: 200, base: 50, note: '최대 200명은 운영자 확인 기준입니다. 배치별 착석 인원은 행사 조건을 확인한 뒤 확정해 안내합니다.', recommended: '50~200명' },
    parking: { spaces: 120, note: '건물 1층·4층 주차장 120여 대 · 주차권은 1시간 4,000원, 일일권 30,000원' },
    ceiling: { mm: 4300, note: '실측 도면 기준 바닥~천장 높이. 보·설비 아래 유효 높이는 별도 안내' },
    purposes: ['seminar','workshop','networking','community','class','culture','party','popup','shooting'],
    purposeFit: { seminar:'적합', workshop:'적합', networking:'적합', community:'적합', class:'적합', culture:'조건 확인', party:'조건 확인', popup:'조건 확인', shooting:'조건 확인' },
    features: ['screen','sound','kitchen','parking','elevator','wifi','lounge','booth'],
    themes: ['industrial','lounge'],
    cover: 'v01',   // 공간 카드 대표 이미지 (v: 공간 전경, p: 공간 사진)
    highlights: [
      { k:'190평', v:'초대형 개방형 홀', d:'기둥 4개 외에 시야를 막는 벽이 없는 한 층 통짜 공간' },
      { k:'최대 200명', v:'기준 50명 포함', d:'배치별 착석 인원은 행사 조건 확인 후 확정' },
      { k:'H 4.3m', v:'천장고', d:'노출 천장과 보, 콘크리트 기둥의 인더스트리얼 마감' },
      { k:'200인치', v:'레이저 빔프로젝터 · 무료', d:'메인 홀을 향한 초대형 화면, 연결 방법 현장 안내' },
      { k:'마이크·음향', v:'무선마이크 2대 · 4웨이', d:'무선마이크 2대, 4웨이 앰프·스피커, 강단이 공간료에 포함' },
      { k:'준비 공간', v:'싱크 2곳·냉장고 2대', d:'전자레인지 2대, 와인잔·컵 비품 선반' },
      { k:'주차 120여 대', v:'건물 주차장 · 엘리베이터', d:'차로 오는 참석자가 많아도 넉넉합니다. 주차권은 1시간 4,000원, 일일권 30,000원' }
    ],
    photos: [
      { id:'p22', title:'200인치 스크린 (측면)',         cap:'레이저 프로젝터로 투사한 200인치 화면을 측면에서 본 모습입니다.', zone:'screen' },
      { id:'p23', title:'200인치 스크린 (정면)',         cap:'정면에서 본 투사 화면. 발표 자료와 영상 상영에 씁니다.', zone:'screen' },
      { id:'p21', title:'진행부스와 장비',               cap:'노트북·마우스와 행사 소품이 놓인 진행 카운터입니다.', zone:'booth' },
      { id:'p18', title:'싱크대와 준비 공간',            cap:'싱크·수전 2곳과 스테인리스 작업대가 있는 준비 공간입니다.', zone:'service' },
      { id:'p20', title:'잔·컵 비품 선반',              cap:'와인잔·유리잔·컵류를 보관하는 비품 선반입니다. 제공 수량은 견적에서 확인합니다.', zone:'service' }
    ],
    // 3D 뷰어와 같은 좌표계(m). 평면도 SVG와 주요 지점 안내에 사용
    zones: [
      { id:'hall',     n:'01', label:'메인 홀',        en:'MAIN HALL',   desc:'기둥 4개 사이로 긴 테이블을 길게 놓는 개방형 홀. 발표·식사·교류를 한 자리에서 진행합니다.', photo:'v10' },
      { id:'screen',   n:'02', label:'200인치 스크린', en:'SCREEN',      desc:'메인 홀을 향한 대형 화면. 레이저 프로젝터로 투사하며 연결 방법은 현장에서 안내합니다.', photo:'p23' },
      { id:'booth',    n:'03', label:'진행부스',       en:'OPERATION',   desc:'행사 진행자와 장비가 자리하는 카운터. 노트북·음향 조작 위치입니다.', photo:'p21' },
      { id:'service',  n:'04', label:'싱크·냉장고',    en:'SERVICE',     desc:'스크린 뒤편 준비 공간. 싱크 2곳, 냉장고 2대, 전자레인지 2대와 비품 선반이 있습니다.', photo:'p18' },
      { id:'storage',  n:'05', label:'대형 창고',      en:'STORAGE',     desc:'행사 물품과 비품을 보관할 수 있는 대형 창고입니다. 보관할 물품과 일정은 예약 때 알려 주세요.' },
      { id:'entrance', n:'06', label:'주출입구',       en:'ENTRANCE',    desc:'엘리베이터에서 홀로 이어지는 진입 동선. 반입 경로와 문 규격은 현장 확인 후 안내합니다.' },
      { id:'windows',  n:'07', label:'창가 좌석',      en:'WINDOW SIDE', desc:'검정 프레임 연속창을 따라 놓인 바 테이블 좌석. 거리 풍경이 들어옵니다.', photo:'v02' },
      { id:'lounge',   n:'08', label:'라운지',         en:'LOUNGE',      desc:'벽돌 벽과 벤치 좌석의 라운지 구역. 접수·휴식·대화 자리로 분리해 쓸 수 있습니다.', photo:'v09' }
    ],
    layouts: [
      { id:'lecture',  label:'강연형',   en:'THEATER',  scene:'s01', fit:'강연·세미나·발표회', desc:'스크린을 향해 좌석을 열로 배치합니다. 무대 폭과 통로를 확보하면 가장 많은 인원이 앉습니다.', check:'좌석 수·시야·마이크 수량·준비 시간', capacityNote:'행사 조건 확인 후 확정' },
      { id:'classroom',label:'책상형',   en:'CLASSROOM',scene:'s09', fit:'워크숍·교육·클래스', desc:'긴 테이블을 스크린 방향으로 두고 팀별로 앉습니다. 필기와 노트북 사용, 팀 활동에 맞습니다.', check:'테이블 수·전원 위치·다과 동선', capacityNote:'행사 조건 확인 후 확정' },
      { id:'banquet',  label:'연회형',   en:'BANQUET',  scene:'s02', fit:'단체 식사·기념행사·동문회', desc:'긴 테이블을 마주 보게 놓고 식사와 프로그램을 함께 진행합니다. 준비 공간과 가까운 쪽에 음식 동선을 둡니다.', check:'음식 반입 범위·정리 기준·소음', capacityNote:'행사 조건 확인 후 확정' },
      { id:'standing', label:'교류형',   en:'STANDING', scene:'s14', fit:'네트워킹·리셉션·마켓', desc:'바 테이블과 라운지 좌석을 중심으로 서서 이동하며 대화하는 배치입니다. 활동 면적이 가장 넓습니다.', check:'음료 동선·연출 장비·철수 시간', capacityNote:'행사 조건 확인 후 확정' }
    ],
    hours: { note:'새벽 05시부터 다음 날 07시까지 1시간 단위로 이용 시간을 잡습니다. 시간당 요금 × 이용 시간에 1건당 기본 인원 가산액을 더하고, 낮(10–17시)·올데이(10–24시)·올나잇(18시–다음 날 07시) 패키지로 묶으면 더 저렴합니다. 05–07시와 자정을 넘기는 시간은 이용일 기준 심야 요금이며, 10월 30·31일과 12월·1월은 성수기 요금이 적용됩니다.' },
    booking: {
      unit: '시간당 요금 × 이용 시간 + 1건당 가산액 (기준 50명 포함) + 인원 추가 + 옵션',
      slots: [
        { id:'morning', label:'아침', time:'07–12시' },
        { id:'day',     label:'낮',   time:'12–17시' },
        { id:'evening', label:'저녁', time:'17–24시' },
        { id:'night',   label:'심야', time:'24–07시' }
      ],
      flow: ['예약 신청','일정 확인','금액·결제 안내','결제','예약 확정','이용','보증금 반환·후기'],
      response: '영업시간에 들어온 예약 신청과 문의는 2시간 안에 첫 답변, 조건이 갖춰진 건은 1영업일 안에 확정 금액을 안내하는 것을 운영 목표로 합니다. 일자·시간·인원만 알려 주셔도 됩니다.'
    },
    // 요금 요약 — 자세한 요금은 data/pricing-gundae.js (요금표 v2.0)
    price: { from:40000, unit:'시간당', surcharge:300000, minTotal:340000, pkgFrom:600000, pkgLabel:'낮 패키지 7시간', note:'평소 월–목 아침 1시간 총 34만 원부터 · 기준 50명 포함 · 51명째부터 1명당 1만 원', page:'/spaces/megaspot-gundae/pricing/' },
    rules: [
      { k:'이용 시간', d:'예약한 시간 안에 준비·행사·정리가 모두 들어 있습니다. 입실은 시작 시각, 퇴실은 끝나는 시각이고, 시간을 늘리고 싶으면 미리 알려 주시면 같은 시간당 요금으로 안내합니다.' },
      { k:'인원', d:'기준 인원 50명이 공간료에 들어 있고 51명째부터 1명당 1만 원을 더합니다. 최대 200명까지 이용할 수 있으며, 배치별 착석 인원은 행사 조건을 확인한 뒤 안내합니다.' },
      { k:'음식·음료', d:'외부 음식과 음료를 가져오실 수 있습니다. 1회용 세트(1인당 5천 원)와 뒷정리·청소 지원(20만 원)은 옵션이고, 케이터링·출장뷔페는 상담에서 구성과 금액을 정합니다. 조리 범위와 냉장고 사용 공간은 현장에서 안내합니다.' },
      { k:'주류·소음', d:'주류 반입은 가능하고, 음향 음량은 행사 성격에 맞춰 미리 합의합니다. 심야 시간에는 음량을 낮추고 창문을 닫습니다.' },
      { k:'장비', d:'200인치 레이저 빔프로젝터, 무선마이크 2대, 4웨이 앰프·스피커, 강단, 스모그머신, 레이저 미러볼, 와인잔, 행사용품·레크리에이션 물품은 무료로 쓸 수 있습니다. 테이블·의자는 최대 200명분이 있고 배치를 바꿔 쓸 수 있습니다. 사용 방법은 현장에서 안내합니다.' },
      { k:'반입·설치', d:'설치물과 장비는 엘리베이터 규격과 동선을 확인한 뒤 들여옵니다. 사전 짐 보관과 사전 답사는 가능하며 일정을 미리 문의해 주세요. 팝업·전시·행사·촬영은 성격에 맞춰 별도 할인을 안내합니다.' },
      { k:'보증금·정리', d:'이용 보증금 15만 원은 이용료와 따로 받습니다. 기본 정리, 파손·오염, 부착물 제거 여부를 확인한 뒤 돌려 드리고, 공제할 때는 기준과 근거 사진을 함께 보내 드립니다.' },
      { k:'취소·환불', d:'예약 후 2시간 안이나 이용일 15일 이상 전에는 전액, 8~14일 전 80%, 6~7일 전 60%, 4~5일 전 30%를 환불하고, 3일 전부터는 환불이 어렵습니다.' }
    ],
    access: {
      transit: '지하철 2·7호선 건대입구역 인근. 역에서의 도보 소요 시간은 경로 기준으로 상담 시 안내합니다.',
      parking: '건물 1층·4층 주차장에 120여 대를 댈 수 있습니다. 주차권은 1시간 4,000원, 일일권 30,000원입니다.',
      elevator: '엘리베이터 이용 가능. 탑승 위치와 짐 반입 조건은 현장 안내',
      note: '최상급 와이파이와 유선 랜을 쓸 수 있습니다. 화장실·와이파이 접속 정보는 이용 당일 현장에서 안내합니다.'
    },
    docs: {
      floorplanPdf: '/assets/docs/megaspot-gundae-floorplan-v01.pdf',
      floorplanImg: '/assets/docs/floorplan-dimensions.png',
      floorplanBasic: '/assets/docs/floorplan-basic.png',
      sketch: '/assets/docs/floorplan-hand-sketch.png',
      glb: '/spaces/megaspot-gundae/3d/MEGASPOT_2F.glb',
      viewer: '/spaces/megaspot-gundae/3d/'
    },
    operator: { label:'메가스팟 직영', contract:'메가스팟 운영사가 계약 상대방이며 현장 운영을 직접 맡습니다.' }
  },

  // ---------------------------------------------------------------------
  //  메가스팟 건대 2호 — 2026-11-13 정식 오픈(운영 중). 1호와 같은 건물 2층 다른 호실.
  //  연회 배치 예시, 기본 가구 배치 예시, 공간 전경을 제공합니다.
  //  요금은 data/pricing-gundae2.js (요금표 v1.1).
  // ---------------------------------------------------------------------
  {
    id: 'megaspot-gundae-2',
    slug: 'megaspot-gundae-2',
    name: '메가스팟 건대 2호',
    shortName: '건대 2호',
    nameEn: 'MEGASPOT GUNDAE 2',
    type: 'direct',
    typeLabel: '직영',
    status: 'open',               // open(운영 중) | opening(오픈 예정 · 사전 예약) | planned(준비 중)
    statusLabel: '지금 예약 가능',
    opening: '2026-11-13',        // 오픈일 — 화면에는 쓰지 않습니다. 달력·계산기가 이 날짜 이전을 고르지 못하게 할 때만 씁니다
    renders: false,               // 공간 전경과 기본 가구 배치는 사진의 tag로 구분
    sibling: { id: 'megaspot-gundae', note: '같은 층의 190평 메가스팟 건대 1호는 지금 바로 이용할 수 있습니다.' },
    tagline: '건대입구 한아름건물 2층 · 1호 옆 400평 초대형 홀 · 최대 500명',
    summary: '메가스팟 건대 1호와 같은 층에 새로 문을 연 400평 초대형 홀입니다. 1호의 두 배가 넘는 면적에 최대 500명까지 한 공간에 모일 수 있고, 200인치 레이저 빔프로젝터 2대와 무선마이크·4웨이 음향, 350명분 테이블·의자를 갖추고 있습니다. 밝은 천장과 콘크리트 바닥의 개방형 공간이라 대규모 세미나·총회·송년회·연회·마켓처럼 1호로는 인원이 넘치는 행사를 열 수 있습니다. 날짜·시간·인원을 넣어 금액을 바로 확인하고 예약을 신청할 수 있습니다.',
    address: '서울 광진구 능동로13길 39 한아름건물 2층',
    jibunAddress: '서울 광진구 화양동 10-1',
    addressShort: '광진구 능동로13길 39 · 한아름건물 2층 (1호 옆)',
    roadAddress: '서울 광진구 능동로13길 39',
    building: '한아름건물',
    floor: '2층',
    region: 'seoul-east',
    regionLabel: '서울 광진구',
    nearby: '지하철 2·7호선 건대입구역 인근 · 화양동 · 메가스팟 건대 1호와 같은 층',
    mapQuery: '서울 광진구 화양동 10-1',
    area: { pyeong: 400, m2: 1322, note: '400평은 운영자 확인 기준 전체 면적입니다(전용·계약 면적 기준은 확정 뒤 표기). 배치별 사용 면적은 행사 조건에 맞춰 안내합니다.' },
    capacity: { max: 500, base: 50, note: '최대 500명은 운영자 확인 기준입니다. 배치별 착석 인원은 행사 조건에 맞춰 실제 배치로 안내합니다.', recommended: '50~500명' },
    parking: { spaces: 120, note: '건물 주차 120여 대 · 주차권은 1시간 4,000원, 일일권 30,000원 (1호와 같은 건물 주차장)' },
    ceiling: { mm: null, note: '천장고는 예약 상담에서 안내합니다.' },
    purposes: ['seminar','workshop','networking','community','class','culture','party','popup','shooting'],
    purposeFit: { seminar:'적합', workshop:'적합', networking:'적합', community:'조건 확인', class:'조건 확인', culture:'조건 확인', party:'적합', popup:'적합', shooting:'조건 확인' },
    features: ['screen','sound','kitchen','parking','elevator','wifi','booth','stage'],
    themes: ['bright'],
    cover: 'r34-navy-banquet-daylight',
    coverNote: '네이비 세팅 시안 · 별도 대여',
    highlights: [
      { k:'400평', v:'초대형 개방형 홀', d:'1호(190평)의 두 배가 넘는 한 층 한 호실. 기둥 외에 시야를 막는 벽이 없습니다' },
      { k:'최대 500명', v:'기준 50명 포함', d:'공간료에 50명이 들어 있고 51명째부터 1명당 1만 원. 배치별 착석 인원은 상담으로 안내' },
      { k:'200인치 × 2', v:'초대형 레이저 빔프로젝터 2대', d:'무선마이크 2대·4웨이 앰프·스피커·레이저 미러볼까지 공간료에 포함' },
      { k:'지금 예약', v:'금액 확인 · 예약 신청', d:'날짜·시간·인원을 넣으면 요금표 그대로 금액이 나옵니다. 예약 전 현장 답사도 안내' },
      { k:'1호와 같은 층', v:'한아름건물 2층', d:'건대입구역 인근, 엘리베이터·건물 주차장을 1호와 함께 씁니다. 두 공간을 동시에 쓰는 행사도 상담' },
      { k:'주차 120여 대', v:'건물 주차장 · 엘리베이터', d:'주차권은 1시간 4,000원, 일일권 30,000원' }
    ],
    // 사진 순서 = 상세 화면 위쪽 갤러리 순서 (2026-12-14: 테이블보·의자 커버 세팅을 앞에, 이어서 현장 사진·3D 조감도·모임별 활용 예시)
    //  · isIllustration: 예시 이미지(세팅 예시·활용 예시·3D 조감도) — 설명 글만 보여 주고 '현장 사진'과 구분합니다
    photos: [
      { id:'r34-navy-banquet-daylight', title:'창가에서 본 네이비 의자 커버 세팅', cap:'네이비 테이블보와 의자 커버, 아이보리 리본을 적용한 연회 세팅 예시 이미지입니다. 테이블보·의자 커버·레이스 러너는 별도 대여 품목입니다.', zone:'hall', tag:'세팅 예시 · 별도 대여', isIllustration:true },
      { id:'r35-navy-aisle', title:'네이비 연회석과 중앙 통로', cap:'스크린을 향해 긴 테이블을 놓고 가운데 통로를 낸 연회 세팅 예시 이미지입니다. 테이블보·의자 커버·레이스 러너는 별도 대여 품목입니다.', zone:'hall', tag:'세팅 예시 · 별도 대여', isIllustration:true },
      { id:'r37-evening-table-lamps', title:'테이블 조명을 켠 저녁 연회', cap:'원형·사각 테이블에 테이블 조명을 올리고 홀 조명을 낮춘 저녁 연회 세팅 예시 이미지입니다. 테이블보·의자 커버·레이스 러너는 별도 대여 품목입니다.', zone:'hall', tag:'세팅 예시 · 별도 대여', isIllustration:true },
      { id:'r36-ivory-ribbon-lace', title:'아이보리 리본과 레이스 러너', cap:'의자 커버에 묶은 아이보리 리본과 테이블 위 레이스 러너를 가까이에서 본 세팅 예시 이미지입니다. 테이블보·의자 커버·레이스 러너는 별도 대여 품목입니다.', zone:'hall', tag:'세팅 예시 · 별도 대여', isIllustration:true },
      { id:'r24', title:'통창에서 본 빈 메인홀', cap:'가구를 놓지 않은 메인 홀입니다. 가운데 기둥 열과 거울 벽, 바닥 구획을 볼 수 있습니다.', zone:'hall', tag:'현장 사진' },
      { id:'r47-plan-3d-entrance', title:'3D 조감도 · 입구 쪽에서 본 전체 구조', cap:'긴 창과 가운데 기둥 열, 출입 통로와 준비 공간의 위치를 보여 주는 3D 조감도입니다. 그림 속 테이블은 배치 예시이고, 기둥·출입구 위치와 치수는 답사에서 확인해 주세요.', zone:'hall', tag:'3D 조감도', isIllustration:true },
      { id:'r41-lectern-front-row', title:'강연대와 기본 테이블·의자', cap:'강연대 앞으로 기본 제공 사각 테이블과 의자를 놓은 모습입니다.', zone:'hall', tag:'현장 사진', isBasicFurniture:true },
      { id:'r38-christmas-dinner', title:'크리스마스 송년 만찬 세팅', cap:'네이비 테이블보와 의자 커버에 초와 장식을 더한 송년 만찬 세팅 예시 이미지입니다. 테이블보·의자 커버·레이스 러너는 별도 대여 품목입니다. 식기와 장식은 따로 준비합니다.', zone:'hall', tag:'세팅 예시 · 별도 대여', isIllustration:true },
      { id:'r39-twin-screens-mirror', title:'두 스크린과 전면 거울', cap:'거울 벽에 200인치 스크린 두 개를 내린 모습을 보여 주는 예시 이미지입니다. 발표와 영상의 정면으로 쓰는 쪽입니다.', zone:'screen', tag:'활용 예시', isIllustration:true },
      { id:'r40-full-layout-from-end', title:'홀 끝에서 본 전체 배치', cap:'홀 끝에서 스크린과 거울 벽, 기둥 열, 창가 쪽 테이블까지 한눈에 본 모습입니다.', zone:'hall', tag:'현장 사진', isBasicFurniture:true },
      { id:'r26', title:'입구에서 본 메인홀', cap:'입구 쪽에서 바라본 메인 홀입니다. 왼쪽은 창가, 오른쪽은 거울 벽입니다.', zone:'hall', tag:'현장 사진' },
      { id:'r25', title:'창가에서 본 메인 홀', cap:'연속창 쪽에서 홀 안쪽을 바라본 모습입니다. 행사에 필요한 활동 면적과 동선을 확인해보세요.', zone:'windows', tag:'현장 사진' },
      { id:'r27', title:'출입구와 리셉션 동선', cap:'홀로 이어지는 출입구와 리셉션 구역입니다. 행사 접수와 참석자 이동 동선을 계획할 때 참고해주세요.', zone:'entrance', tag:'현장 사진' },
      { id:'r42-lectern-view-seats', title:'발표자 자리에서 본 객석', cap:'강연대에서 객석 쪽을 바라본 모습입니다. 기본 제공 원형·사각 테이블과 의자가 놓여 있습니다.', zone:'hall', tag:'현장 사진', isBasicFurniture:true },
      { id:'r49-plan-top', title:'3D 조감도 · 위에서 본 평면', cap:'홀과 출입 통로, 준비 공간을 위에서 본 3D 조감도입니다. 그림 속 테이블은 배치 예시이고, 기둥·출입구 위치와 치수는 답사에서 확인해 주세요.', zone:'hall', tag:'3D 조감도', isIllustration:true },
      { id:'r48-plan-3d-annex', title:'3D 조감도 · 스크린 벽 쪽에서 본 전체 구조', cap:'스크린 두 개가 걸린 벽과 긴 창가, 리셉션 통로의 위치를 보여 주는 3D 조감도입니다. 그림 속 테이블은 배치 예시입니다.', zone:'screen', tag:'3D 조감도', isIllustration:true },
      { id:'r43-classroom-training', title:'기업 교육용 책상 배치', cap:'사각 테이블을 강연대 쪽으로 줄지어 놓은 교육·세미나 배치 예시 이미지입니다.', zone:'hall', tag:'활용 예시', isIllustration:true },
      { id:'r44-laptop-seminar', title:'노트북 실습 세미나', cap:'책상형 배치에서 진행하는 실습 세미나 모습을 그린 예시 이미지입니다. 실제 행사 사진이 아닙니다.', zone:'hall', tag:'활용 예시', isIllustration:true },
      { id:'r45-team-dinner', title:'긴 테이블에서 즐기는 팀 회식', cap:'긴 테이블에 마주 앉은 저녁 식사 모습을 그린 예시 이미지입니다. 실제 행사 사진이 아닙니다. 테이블보·의자 커버·레이스 러너는 별도 대여 품목입니다.', zone:'hall', tag:'활용 예시', isIllustration:true },
      { id:'r46-alumni-lunch', title:'동문회와 기수별 오찬', cap:'원형 테이블에 둘러앉아 식사하고 인사를 나누는 모습을 그린 예시 이미지입니다. 실제 행사 사진이 아닙니다. 테이블보·의자 커버는 별도 대여 품목입니다.', zone:'hall', tag:'활용 예시', isIllustration:true }
    ],
    photoNote: '가구·장식 구성과 제공 조건은 예약 전 상담으로 확인해 주세요.',
    zones: [
      { id:'hall',    n:'01', label:'메인 홀',            en:'MAIN HALL',   desc:'400평 개방형 홀. 발표·식사·교류를 한 자리에서 진행하고, 인원에 따라 일부만 나눠 쓸 수도 있습니다.', photo:'r24' },
      { id:'screen',  n:'02', label:'스크린·거울 벽',     en:'SCREEN WALL', desc:'200인치 스크린 두 개가 걸린 거울 벽 쪽입니다. 발표와 영상, 공연의 정면으로 씁니다.', photo:'r39-twin-screens-mirror' },
      { id:'windows', n:'03', label:'창가',               en:'WINDOW SIDE', desc:'자연광이 들어오는 창가. 휴식·대화·접수 자리로 분리해 쓸 수 있습니다.', photo:'r25' },
      { id:'furniture',n:'04', label:'기본 테이블·의자',  en:'FURNITURE',   desc:'기본 제공 사각·원형 테이블과 의자입니다. 350명분이 있고 행사에 맞춰 배치를 바꿉니다.', photo:'r40-full-layout-from-end' },
      { id:'entrance',n:'05', label:'출입구·동선',        en:'ENTRANCE',    desc:'리셉션 구역에서 홀로 이어지는 진입 동선입니다. 접수대 운영과 장비 반입 조건을 상담합니다.', photo:'r27' },
      { id:'plan',    n:'06', label:'전체 구조 (3D)',     en:'3D PLAN',     desc:'긴 창과 가운데 기둥 열, 스크린 벽, 출입 통로와 준비 공간의 위치를 3D 조감도로 볼 수 있습니다.', photo:'r49-plan-top' }
    ],
    layouts: [
      { id:'lecture',  label:'강연형',   en:'THEATER',  photo:'r41-lectern-front-row', photoLabel:'현장 사진 · 기본 가구', fit:'총회·강연·대규모 세미나', desc:'스크린을 향해 좌석을 열로 배치합니다. 350명 규모 발표형 행사에 맞춰 통로와 무대 폭을 넓게 잡습니다.', check:'좌석 수·시야·마이크 수량·무대 설치', capacityNote:'실제 배치로 확인해 안내' },
      { id:'classroom',label:'책상형',   en:'CLASSROOM',photo:'r43-classroom-training', photoLabel:'활용 예시', fit:'워크숍·교육·클래스', desc:'긴 테이블을 스크린 방향으로 두고 팀별로 앉습니다. 팀 수가 많은 기업 교육에 맞습니다.', check:'테이블 수·전원 위치·다과 동선', capacityNote:'실제 배치로 확인해 안내' },
      { id:'banquet',  label:'연회형',   en:'BANQUET',  photo:'r35-navy-aisle', photoLabel:'세팅 예시 · 별도 대여', fit:'송년회·시상식·동문회·만찬', desc:'테이블에 마주 앉아 식사와 프로그램을 함께 진행합니다. 테이블보·의자 커버 같은 장식과 출장뷔페 동선을 함께 상담합니다.', check:'음식 반입 범위·출장뷔페·장식 대여·정리 기준', capacityNote:'실제 배치로 확인해 안내' },
      { id:'standing', label:'교류형',   en:'STANDING', photo:'r46-alumni-lunch', photoLabel:'활용 예시', fit:'네트워킹·리셉션·동문회·마켓', desc:'원형 테이블 사이를 넓게 띄워 오가며 인사하는 배치입니다. 홀을 비우고 바 테이블과 부스를 둘 수도 있습니다.', check:'테이블 간격·부스 수·전력·설치·철수 시간', capacityNote:'실제 배치로 확인해 안내' }
    ],
    hours: { note:'1호와 같이 새벽 05시부터 다음 날 07시까지 1시간 단위로 이용 시간을 잡습니다. 시간당 요금 × 이용 시간에 1건당 기본 인원 가산액을 더하고, 낮(10–17시)·올데이(10–24시)·올나잇(18시–다음 날 07시) 패키지로 묶으면 더 저렴합니다. 12월·1월은 성수기 요금이 적용됩니다.' },
    booking: {
      unit: '시간당 요금 × 이용 시간 + 1건당 가산액 (기준 50명 포함) + 인원 추가 + 옵션',
      slots: [
        { id:'morning', label:'아침', time:'07–12시' },
        { id:'day',     label:'낮',   time:'12–17시' },
        { id:'evening', label:'저녁', time:'17–24시' },
        { id:'night',   label:'심야', time:'24–07시' }
      ],
      flow: ['예약 신청','일정 확인','금액·결제 안내','결제','예약 확정','이용','보증금 반환·후기'],
      response: '1호와 같은 창구에서 받습니다. 영업시간에 들어온 예약 신청과 문의는 2시간 안에 첫 답변, 조건이 갖춰진 건은 1영업일 안에 확정 금액을 안내하는 것을 운영 목표로 합니다.'
    },
    // 요금 요약 — 자세한 요금은 data/pricing-gundae2.js (요금표 v1.1)
    price: { from:40000, unit:'시간당', surcharge:300000, minTotal:340000, pkgFrom:600000, pkgLabel:'낮 패키지 7시간', note:'평소 월–목 아침 1시간 총 34만 원부터 · 기준 50명 포함 · 인원 추가·옵션·보증금 별도', page:'/spaces/megaspot-gundae-2/pricing/' },
    rules: [
      { k:'이용 시간', d:'예약한 시간 안에 준비·행사·정리가 모두 들어 있습니다. 입실은 시작 시각, 퇴실은 끝나는 시각이고, 시간을 늘리고 싶으면 미리 알려 주시면 같은 시간당 요금으로 안내합니다.' },
      { k:'인원', d:'기준 인원 50명이 공간료에 들어 있고 51명째부터 1명당 1만 원을 더합니다. 최대 500명까지 이용할 수 있으며, 배치별 착석 인원은 행사 조건에 맞춰 실제 배치로 안내합니다.' },
      { k:'음식·음료', d:'외부 음식과 음료를 가져오실 수 있습니다. 1회용 세트(1인당 5천 원)와 뒷정리·청소 지원(20만 원)은 옵션이고, 출장뷔페는 1호와 같은 메뉴·금액으로 함께 준비해 드립니다.' },
      { k:'주류·소음', d:'주류 반입은 가능하고, 음향 음량은 행사 성격에 맞춰 미리 합의합니다. 심야 시간에는 음량을 낮추고 창문을 닫습니다.' },
      { k:'장비', d:'200인치 레이저 빔프로젝터 2대, 무선마이크 2대, 4웨이 앰프·스피커, 레이저 미러볼, 행사용품·레크리에이션 물품은 공간료에 들어 있습니다. 테이블·의자는 최대 350명분이 있고 배치를 바꿔 쓸 수 있습니다. 수량과 사용 방법은 예약 확정 뒤 현장 안내와 함께 알려 드립니다.' },
      { k:'반입·설치', d:'설치물과 장비는 엘리베이터 규격과 동선을 확인한 뒤 들여옵니다. 예약 전 현장 답사도 일정을 잡아 안내합니다. 팝업·전시·행사·촬영은 성격에 맞춰 별도 할인을 안내합니다.' },
      { k:'보증금·정리', d:'이용 보증금 15만 원은 이용료와 따로 받습니다. 기본 정리, 파손·오염, 부착물 제거 여부를 확인한 뒤 돌려 드리고, 공제할 때는 기준과 근거 사진을 함께 보내 드립니다.' },
      { k:'취소·환불', d:'예약 후 2시간 안이나 이용일 15일 이상 전에는 전액, 8~14일 전 80%, 6~7일 전 60%, 4~5일 전 30%를 환불하고, 3일 전부터는 환불이 어렵습니다.' }
    ],
    access: {
      transit: '지하철 2·7호선 건대입구역 인근. 역에서의 도보 소요 시간은 경로 기준으로 상담 시 안내합니다.',
      parking: '건물 주차 120여 대(1호와 같은 주차장). 주차권은 1시간 4,000원, 일일권 30,000원입니다.',
      elevator: '엘리베이터 이용 가능. 탑승 위치와 짐 반입 조건은 예약 상담에서 안내',
      note: '최상급 와이파이와 유선 랜을 쓸 수 있습니다. 화장실·와이파이 접속 정보는 이용 당일 현장에서 안내합니다.'
    },
    docs: { tour3d: 'https://megaspot-kondae2-tour.choisijun.chatgpt.site/' },   // 3D 공간투어 (새 창, 2026-12-12)
    operator: { label:'메가스팟 직영', contract:'메가스팟 운영사가 계약 상대방이며 현장 운영을 직접 맡습니다. 1호와 같은 담당자가 응대합니다.' }
  }
];

window.MEGASPOT_GET_SPACE = function(id){ return window.MEGASPOT_SPACES.find(function(s){ return s.id===id || s.slug===id; }); };
