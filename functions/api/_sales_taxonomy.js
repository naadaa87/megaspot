// IDs are persisted in D1. Rename labels as needed and keep existing IDs stable.
function branch(id, label, children) {
  return { id, label, children };
}

function leaves(items) {
  return items.map(([id, label]) => ({ id, label }));
}

const organizer = [
  branch('agency', '행사대행·기획', [
    branch('agency-corporate', '기업·기관 전문', leaves([
      ['agency-conferences', '컨퍼런스·학술행사 대행'],
      ['agency-public-events', '공공·지역행사 대행'],
      ['agency-corporate-events', '기업행사·연회 대행'],
    ])),
    branch('agency-brand', '브랜드·팝업 전문', leaves([
      ['agency-brand-promotion', '브랜드 프로모션 대행'],
      ['agency-exhibitions', '전시·팝업·박람회 대행'],
    ])),
    branch('agency-culture', '팬·문화 전문', leaves([
      ['agency-fan-events', '팬미팅·콘텐츠 행사 대행'],
      ['agency-performances', '공연·축제 대행'],
    ])),
    branch('agency-mice', '국제회의·인바운드', leaves([
      ['agency-convention', '국제회의 전문기획사'],
      ['agency-inbound-mice', '인바운드 관광·마이스 운영사'],
    ])),
  ]),
  branch('education', '대학·학교·교육', [
    branch('education-student', '대학 학생자치', leaves([
      ['education-student-council', '총학생회·단과대·학과 학생회'],
      ['education-student-clubs', '동아리·동아리연합회'],
      ['education-student-society', '학생 학술회·대학 연합모임'],
      ['education-student-planning', '졸업·행사 준비위원회'],
    ])),
    branch('education-campus', '대학 학사·학생지원', leaves([
      ['education-admissions', '입학처·입학홍보팀'],
      ['education-student-support', '학생처·학생지원센터'],
      ['education-international', '국제처·유학생 조직'],
      ['education-career-center', '취업·진로센터'],
      ['education-teaching-center', '교수학습·교육혁신센터'],
    ])),
    branch('education-innovation', '대학 산학·창업', leaves([
      ['education-industry-cooperation', '산학협력단'],
      ['education-startup-support', '대학 창업지원단'],
      ['education-research', '연구소·학술센터'],
      ['education-capstone', '캡스톤·지원사업단'],
    ])),
    branch('education-campus-community', '대학 교직원·동문·대학원', leaves([
      ['education-faculty', '교원협의체'],
      ['education-staff', '인사·총무·직원회'],
      ['education-alumni', '동문회·학과·기수 동문 조직'],
      ['education-graduate', '대학원 원우회·최고위과정'],
    ])),
    branch('education-schools', '유치원·초중고·교육지원', leaves([
      ['education-school-office', '학교·유치원 운영진'],
      ['education-parents', '학부모회'],
      ['education-teachers', '교사 연구회·교육지원기관'],
      ['education-after-school', '방과후·진로교육 운영기관'],
    ])),
    branch('education-private', '입시·어학·예체능 교육업체', leaves([
      ['education-test-prep', '입시학원·학원 프랜차이즈'],
      ['education-language', '어학원·유학원'],
      ['education-coding', '코딩·로봇 학원'],
      ['education-arts-school', '음악·미술·무용 학원'],
    ])),
    branch('education-training', '직무·자격·평생교육', leaves([
      ['education-vocational', '기업교육·직무연수 업체'],
      ['education-certification', '자격·보수교육기관·시험 시행기관'],
      ['education-bootcamp', '부트캠프 운영사'],
      ['education-adult-learning', '평생교육원·시니어 교육기관'],
    ])),
    branch('education-suppliers', '에듀테크·교육출판·교구', leaves([
      ['education-edtech', '학습 플랫폼·교육 소프트웨어'],
      ['education-publishers', '교육 출판사·교구 공급사'],
    ])),
  ]),
  branch('health', '의료·보건·전문직', [
    branch('health-medical-associations', '의료 직능협회·지역 분회', leaves([
      ['health-physicians', '의사 직능협회·지역 분회'],
      ['health-dentists', '치과의사 직능협회·지역 분회'],
      ['health-oriental-medicine', '한의사 직능협회·지역 분회'],
      ['health-pharmacists', '약사 직능협회·지역 분회'],
    ])),
    branch('health-societies', '전문학회·학술모임', leaves([
      ['health-specialty-society', '전문과목별 의학회'],
      ['health-nursing-society', '간호·보건·병원경영 학회'],
      ['health-practitioner-society', '개원의 학술모임'],
    ])),
    branch('health-allied-professions', '간호·의료기사 직능단체', leaves([
      ['health-nursing-association', '간호사·간호조무사 단체'],
      ['health-dental-hygiene', '치과위생사 단체'],
      ['health-rehabilitation', '물리·작업치료사 단체'],
      ['health-medical-technologists', '임상병리사·방사선사 단체'],
    ])),
    branch('health-provider', '병원·의원·의료재단', leaves([
      ['health-hospital-training', '병원 교육수련·간호교육팀'],
      ['health-hospital-operations', '병원 인사·총무·대외협력팀'],
      ['health-clinic-network', '병의원 네트워크·의료재단'],
      ['health-screening-center', '검진센터 운영사'],
    ])),
    branch('health-suppliers', '제약·바이오·의료기기', leaves([
      ['health-pharma-marketing', '제약·바이오 학술·마케팅팀'],
      ['health-medical-devices', '의료기기·치과재료 제품교육팀'],
      ['health-healthtech', '병원용 소프트웨어·헬스케어 업체'],
    ])),
    branch('health-patient', '환우·보호자·건강증진', leaves([
      ['health-patient-support', '환우회·보호자회'],
      ['health-health-foundation', '건강증진 재단·캠페인 운영진'],
    ])),
    branch('health-professions', '비의료 전문직·자격단체', leaves([
      ['health-law-profession', '법률·노무 직능단체'],
      ['health-accounting-profession', '회계·세무 직능단체'],
      ['health-building-profession', '건축·부동산·기술 직능단체'],
    ])),
  ]),
  branch('corporate', '기업·산업·브랜드', [
    branch('corporate-people', '기업 내부 운영', leaves([
      ['corporate-hr', '인사·인재개발·조직문화팀'],
      ['corporate-admin', '총무·의전·경영지원팀'],
      ['corporate-recruiting', '채용·채용 브랜딩팀'],
      ['corporate-esg', '사회공헌·복지 담당'],
      ['corporate-labor', '노동조합·직원협의회'],
    ])),
    branch('corporate-sales', '기업 영업·유통·제조', leaves([
      ['corporate-sales-team', '국내영업·파트너 교육팀'],
      ['corporate-manufacturer', '제조사·수입사·유통사'],
      ['corporate-distributors', '총판·딜러·대리점 협의체'],
    ])),
    branch('corporate-franchise', '프랜차이즈·지점 네트워크', leaves([
      ['corporate-franchisor', '가맹본부·지역 운영본부'],
      ['corporate-franchisees', '가맹점주 협의회·지점 연합'],
    ])),
    branch('corporate-brands', '브랜드·리테일·이커머스', leaves([
      ['corporate-consumer-brand', '소비재 브랜드 마케팅·홍보팀'],
      ['corporate-fashion-brand', '패션 브랜드·디자이너·편집숍'],
      ['corporate-brand-membership', '멤버십·앰배서더 운영팀'],
      ['corporate-ecommerce', '커머스 플랫폼·셀러 운영팀'],
      ['corporate-market-organizer', '페어·마켓을 직접 주최하는 팀'],
    ])),
    branch('corporate-industry', '산업협회·사업자 네트워크', leaves([
      ['corporate-trade-association', '산업협회·조합·상공 조직'],
      ['corporate-entrepreneur-group', '기업인·소상공인·상권 네트워크'],
      ['corporate-export', '수출·구매·산업지원 사업단'],
    ])),
    branch('corporate-technology', '스타트업·투자·기술', leaves([
      ['corporate-investors', '액셀러레이터·투자사·보육기관'],
      ['corporate-coworking', '공유오피스·창업 커뮤니티'],
      ['corporate-developer-team', '기업 기술팀·개발자 커뮤니티'],
    ])),
    branch('corporate-specialized', '도시정비·조사·산업 교육', leaves([
      ['corporate-redevelopment', '정비사업 조합·추진위·시행사'],
      ['corporate-research-firm', '시장조사사·제품연구팀'],
      ['corporate-safety-team', '기업 안전보건팀·안전교육기관'],
      ['corporate-mobility', '자동차·모빌리티 브랜드·정비협회'],
    ])),
  ]),
  branch('finance', '보험·금융', [
    branch('finance-insurance', '보험사 본사·지역 조직', leaves([
      ['finance-insurer-headquarters', '보험사 본사 영업교육팀'],
      ['finance-insurer-regional', '보험사 지역본부·지점 연합'],
      ['finance-insurer-agents', '설계사 조직'],
    ])),
    branch('finance-independent-agency', '독립 보험대리점', leaves([
      ['finance-ga-headquarters', '보험대리점 본사'],
      ['finance-ga-regional', '보험대리점 지역사업단·지사 연합'],
      ['finance-ga-training', '설계사 교육 조직'],
    ])),
    branch('finance-banking', '은행·증권·카드·핀테크', leaves([
      ['finance-regional-sales', '금융사 지역 영업본부'],
      ['finance-customer-education', '고객교육·자산관리 조직'],
      ['finance-payment-partners', '카드·핀테크 제휴·가맹점팀'],
    ])),
  ]),
  branch('public', '공공·복지·지역·국제', [
    branch('public-government', '지자체·공공기관', leaves([
      ['public-local-government', '시·구청·주민센터·보건소 담당 부서'],
      ['public-agency', '공공기관·공단·지방공기업'],
      ['public-foundation', '출연기관·공공재단'],
    ])),
    branch('public-programs', '공공사업 지원·위탁', leaves([
      ['public-employment', '일자리·청년·창업 지원기관'],
      ['public-culture-tourism', '문화·관광·상권 지원기관'],
      ['public-contractors', '공공사업 수탁·공동 수행기관'],
    ])),
    branch('public-welfare', '복지·청소년·가족', leaves([
      ['public-community-welfare', '복지관·장애인·시니어 기관'],
      ['public-youth', '청소년 시설·교육기관'],
      ['public-family', '가족·다문화·1인가구 지원기관'],
    ])),
    branch('public-nonprofits', '시민단체·비영리·재단', leaves([
      ['public-civic-groups', '시민단체·사회적기업 네트워크'],
      ['public-grant-foundations', '공익·장학·기부 재단'],
      ['public-volunteers', '자원봉사·후원회원 조직'],
      ['public-blood-centers', '혈액원·단체헌혈 협력기관'],
      ['public-animal-welfare', '동물보호기관·입양단체'],
    ])),
    branch('public-neighborhood', '주민·상권·입주자', leaves([
      ['public-resident-groups', '주민자치회·마을공동체'],
      ['public-merchants', '상인회·지역 소상공인회'],
      ['public-building-residents', '입주자 대표·상가 협의체'],
    ])),
    branch('public-international', '국제교류·해외 방문단', leaves([
      ['public-international-institutions', '대사관·문화원·외국 상공회의소'],
      ['public-international-exchange', '국제교류기관·국제사업팀'],
      ['public-diaspora', '교민·외국인 거주자 단체'],
      ['public-visitor-hosts', '방문단·인바운드 교류 주최자'],
    ])),
  ]),
  branch('faith', '종교·커뮤니티', [
    branch('faith-community', '개별 종교기관', leaves([
      ['faith-local-groups', '교회·성당·사찰 등 개별 기관'],
      ['faith-youth-groups', '청년·대학·가족 모임'],
      ['faith-education-volunteer', '교육·봉사부서'],
    ])),
    branch('faith-networks', '종교 연합·교단·교구', leaves([
      ['faith-denomination', '교단·교구·지역 종교 연합'],
      ['faith-campus-network', '대학 종교동아리 연합'],
      ['faith-welfare', '종교계 복지·청소년 조직'],
    ])),
    branch('faith-general-community', '친목·온라인 커뮤니티', leaves([
      ['faith-online-groups', '온라인 카페·커뮤니티 운영진'],
      ['faith-reunion-groups', '동창회·향우회·직종별 친목 모임'],
    ])),
  ]),
  branch('culture', '문화·팬덤·스포츠', [
    branch('culture-fan-groups', '팬클럽·팬덤·서포터즈', leaves([
      ['culture-official-fans', '공식 팬클럽·팬마케팅팀'],
      ['culture-fan-collectives', '팬카페·팬연합·서포터즈'],
      ['culture-creator-fandom', '배우·크리에이터·웹툰·애니 팬덤'],
    ])),
    branch('culture-game', '게임·e스포츠·보드게임', leaves([
      ['culture-game-companies', '게임사 커뮤니티팀·리그 운영사'],
      ['culture-tabletop-groups', '보드게임·카드게임 운영진'],
    ])),
    branch('culture-arts', '공연·예술·창작', leaves([
      ['culture-performing-groups', '합창단·밴드·극단·무용단'],
      ['culture-publishers', '출판사·독립서점·창작 페어 운영진'],
      ['culture-galleries', '미술관·갤러리·경매사'],
      ['culture-accessible-arts', '무장애 문화·장애예술단체'],
    ])),
    branch('culture-sports', '생활체육·레저·취미', leaves([
      ['culture-sports-leagues', '체육회·연맹·아마추어 대회 주최자'],
      ['culture-recreation-clubs', '러닝·등산·사이클·취미 동호회'],
      ['culture-fitness-studios', '피트니스·댄스·웰니스 스튜디오'],
    ])),
    branch('culture-lifestyle', '축제·생활문화', leaves([
      ['culture-festival-organizers', '축제 조직위·문화 프로그램 운영팀'],
      ['culture-collectors', '수집·공예·사진 동호회'],
      ['culture-pet-organizers', '반려문화·펫 브랜드 행사 운영진'],
    ])),
  ]),
  branch('celebration', '예식·가족', [
    branch('celebration-wedding-suppliers', '웨딩 서비스', leaves([
      ['celebration-planner', '웨딩플래너·하우스웨딩 기획팀'],
      ['celebration-wedding-styling', '예식 스타일링·케이터링 파트너'],
      ['celebration-wedding-studio', '웨딩 촬영·스튜디오'],
    ])),
    branch('celebration-private', '예비부부·가족', leaves([
      ['celebration-couples', '예비부부·부부'],
      ['celebration-family-organizer', '가족 대표·생애행사 주최자'],
    ])),
  ]),
  branch('media', '미디어·영상 제작', [
    branch('media-studios', '영상·광고 제작사', leaves([
      ['media-production-team', '영화·드라마·광고 프로덕션 제작부'],
      ['media-location-manager', '로케이션 매니저·촬영 코디네이터'],
      ['media-brand-content', '브랜드 콘텐츠·룩북 제작팀'],
    ])),
    branch('media-broadcast', '방송·생중계·커머스', leaves([
      ['media-broadcast-team', '방송·OTT 제작팀'],
      ['media-streaming-team', '라이브 스트리밍 제작팀'],
      ['media-live-commerce', '라이브커머스 제작 조직'],
    ])),
    branch('media-casting', '캐스팅·오디션', leaves([
      ['media-talent-casting', '매니지먼트·캐스팅팀'],
      ['media-academy', '모델·연기 아카데미'],
    ])),
  ]),
];

const event = [
  branch('training', '학술·연수', [
    branch('training-conference', '학술대회·컨퍼런스', leaves([
      ['training-plenary', '학술대회·본회의'],
      ['training-poster', '포스터·증례 발표'],
      ['training-symposium', '심포지엄·전문 세미나'],
    ])),
    branch('training-workshops', '직무·보수교육·실습', leaves([
      ['training-professional-development', '직무·보수교육'],
      ['training-workshop', '소그룹 워크숍·실습'],
      ['training-medical-device', '의료기기·실무 장비 교육'],
    ])),
    branch('training-campus-events', '교육 과정·설명회', leaves([
      ['training-education-briefing', '입시·유학·진로 설명회'],
      ['training-teacher-program', '교사·강사 연수'],
      ['training-course-ceremony', '기수별 개강·수료식'],
    ])),
  ]),
  branch('company-events', '기업·기관 행사', [
    branch('company-internal', '사내 교육·교류', leaves([
      ['company-townhall', '타운홀·임직원 워크숍'],
      ['company-onboarding', '신입 교육·온보딩'],
      ['company-outreach', '가족 초청·복지 행사'],
    ])),
    branch('company-ceremonies', '기념식·시상·연회', leaves([
      ['company-anniversary', '창립·개원·사업 기념식'],
      ['company-awards', '영업·회원 시상식'],
      ['company-banquet', '신년회·송년회·만찬'],
    ])),
    branch('company-partners', '브랜드·파트너 행사', leaves([
      ['company-product-launch', '신제품 론칭·제품 시연'],
      ['company-gathering', '고객·파트너 네트워킹'],
      ['company-sales-kickoff', '영업 킥오프·위촉식'],
      ['company-brand-reception', '공식 리셉션·방문단 환영'],
    ])),
    branch('company-placement', '채용·사업 설명', leaves([
      ['company-employer-briefing', '채용·모집 설명회'],
      ['company-program-briefing', '지원사업·가맹·입점 설명회'],
    ])),
  ]),
  branch('competition', '경진·해커톤·시험·선발', [
    branch('competition-hackathon', '해커톤', leaves([
      ['competition-hackathon-day', '당일 개발형'],
      ['competition-hackathon-overnight', '무박 개발형'],
      ['competition-ideathon', '공공데이터·정책 아이디어톤'],
      ['competition-hackathon-corporate', '사내 혁신·문제해결형'],
    ])),
    branch('competition-demonstration', '경진대회·데모데이', leaves([
      ['competition-pitch', '창업 피칭·데모데이'],
      ['competition-capstone', '캡스톤·졸업작품 경진'],
      ['competition-maker', '메이커·로봇·기능 경진'],
      ['competition-public-judging', '공모전 본선·예술 경연'],
    ])),
    branch('competition-selection', '시험·선발', leaves([
      ['competition-exam', '어학·민간자격·필기시험'],
      ['competition-interviews', '채용 면접·집단평가'],
      ['competition-scholarship', '장학생·참가자 선발'],
      ['competition-audition', '오디션·캐스팅 심사'],
    ])),
    branch('competition-simulation', '모의회의·토론', leaves([
      ['competition-mun', '모의유엔·모의회의'],
      ['competition-moot-court', '모의재판'],
      ['competition-debate', '토론대회·정책 발표'],
    ])),
  ]),
  branch('fashion', '패션·쇼룸', [
    branch('fashion-runway', '런웨이', leaves([
      ['fashion-designer-runway', '브랜드 런웨이·오프사이트 쇼'],
      ['fashion-graduation-runway', '졸업 패션쇼'],
      ['fashion-academy-runway', '모델 아카데미·시니어 발표회'],
    ])),
    branch('fashion-showroom', '쇼룸·프레젠테이션', leaves([
      ['fashion-buyer-showroom', '바이어 수주 쇼룸'],
      ['fashion-press-preview', '프레스 프리뷰·브랜드 프레젠테이션'],
      ['fashion-sample-sale', '시즌 샘플·패밀리 세일'],
    ])),
  ]),
  branch('fairs', '박람회·상담회·마켓', [
    branch('fairs-business', '거래형 박람회·상담회', leaves([
      ['fairs-buyer-matching', '바이어 매칭·수출상담회'],
      ['fairs-purchasing', '납품사 전시·구매 상담회'],
      ['fairs-franchise', '가맹·입점 박람회'],
    ])),
    branch('fairs-recruitment', '채용·입학·유학 박람회', leaves([
      ['fairs-jobs', '채용·일자리 박람회'],
      ['fairs-education', '입학·유학·진로 상담박람회'],
    ])),
    branch('fairs-retail', '판매형 페어·마켓', leaves([
      ['fairs-artbook', '아트북·독립출판 페어'],
      ['fairs-craft', '일러스트·공예·굿즈 마켓'],
      ['fairs-vintage', '빈티지·교환·수집품 페어'],
      ['fairs-auction', '경매 프리뷰·기부 경매'],
    ])),
    branch('fairs-experience', '체험형 전시·팝업', leaves([
      ['fairs-brand-popup', '브랜드 팝업·제품 체험전'],
      ['fairs-science', '과학·진로·안전 체험전'],
      ['fairs-pets', '반려문화·펫용품 체험전'],
      ['fairs-local-products', '지역상품 전시·바자회'],
    ])),
  ]),
  branch('ceremonies', '예식·가족행사', [
    branch('ceremonies-wedding', '웨딩', leaves([
      ['ceremonies-wedding-main', '웨딩 본식·하우스웨딩'],
      ['ceremonies-wedding-traditional', '전통·국제 혼례'],
      ['ceremonies-wedding-reception', '피로연·리셉션'],
      ['ceremonies-wedding-afterparty', '웨딩 애프터파티'],
      ['ceremonies-vow-renewal', '리마인드 웨딩'],
    ])),
    branch('ceremonies-family', '가족 의례·기념', leaves([
      ['ceremonies-first-birthday', '돌잔치'],
      ['ceremonies-senior-birthday', '환갑·칠순·팔순'],
      ['ceremonies-family-reunion', '가족 상봉·기념 만찬'],
      ['ceremonies-memorial', '추모·기념 행사'],
    ])),
  ]),
  branch('production', '촬영·방송·리허설', [
    branch('production-location', '로케이션·화보', leaves([
      ['production-film', '영화·드라마 로케이션 촬영'],
      ['production-ad', '광고·콘텐츠 촬영'],
      ['production-music-video', '뮤직비디오 촬영'],
      ['production-lookbook', '패션 룩북·브랜드 화보'],
      ['production-portraits', '웨딩 화보·단체 촬영'],
    ])),
    branch('production-broadcast', '공개 녹화·생중계', leaves([
      ['production-taping', '공개 녹화·관객 참여 방송'],
      ['production-livestream', '공연·행사 라이브 방송'],
      ['production-commerce', '라이브커머스 촬영'],
    ])),
    branch('production-rehearsal', '연습·준비 공간', leaves([
      ['production-rehearsal-stage', '무대·공연 리허설'],
      ['production-fitting', '피팅·분장·출연진 대기'],
    ])),
  ]),
  branch('audience', '공연·팬미팅·관람', [
    branch('audience-fans', '팬클럽·팬덤 행사', leaves([
      ['audience-fan-meeting', '공식 팬미팅·팬클럽 창단식'],
      ['audience-fan-anniversary', '생일·데뷔 기념 모임'],
      ['audience-fan-exhibition', '팬 전시·굿즈 교환회'],
    ])),
    branch('audience-stage', '공연·발표·쇼케이스', leaves([
      ['audience-concert', '공연·쇼케이스·발표회'],
      ['audience-dance', '댄스 배틀·소셜댄스 행사'],
      ['audience-reading', '북토크·작가와의 만남'],
    ])),
    branch('audience-viewing', '상영·단체 관람', leaves([
      ['audience-screening', '시사회·기념 상영회'],
      ['audience-viewing-party', 'e스포츠·스포츠 뷰잉파티'],
      ['audience-accessible', '무장애·수어·감각친화 관람 회차'],
    ])),
    branch('audience-community', '동호·교류·문화모임', leaves([
      ['audience-cultural-exchange', '문화·국제·지역 교류회'],
      ['audience-reunion', '동문·동창·향우 모임'],
      ['audience-tabletop', '보드게임·카드게임·수집 동호회'],
    ])),
  ]),
  branch('research', '시음·품평·소비자 조사', [
    branch('research-food', '식음료 시음·품평', leaves([
      ['research-tasting', '와인·전통주 시음·커피 커핑'],
      ['research-food-demo', '식품 시식·셰프 시연'],
      ['research-judging', '블라인드 품평·선호도 조사'],
    ])),
    branch('research-product', '제품·사용자 조사', leaves([
      ['research-product-testing', '신제품 체험 평가'],
      ['research-focus-groups', '사용자 인터뷰·포커스 그룹'],
      ['research-product-demo', '시연·사용성 테스트'],
    ])),
  ]),
  branch('governance', '총회·의결·숙의', [
    branch('governance-meetings', '총회·대표자 회의', leaves([
      ['governance-member-meeting', '정기·임시 회원총회'],
      ['governance-delegates', '대의원대회·지부 대표자 회의'],
      ['governance-membership-committee', '조합원·입주자 의결 회의'],
    ])),
    branch('governance-public-dialogue', '설명회·정책 숙의', leaves([
      ['governance-briefing', '주민·시공사 합동설명회'],
      ['governance-deliberation', '주민참여예산·정책 숙의'],
      ['governance-panel', '공청회·정책 포럼'],
    ])),
  ]),
  branch('practice', '안전·체험·사회공헌', [
    branch('practice-safety', '안전·재난·실습', leaves([
      ['practice-emergency', '응급처치·안전 체험 교육'],
      ['practice-disaster', '재난 도상훈련·위기대응 모의훈련'],
      ['practice-industrial-safety', '산업안전·정비 이론교육'],
    ])),
    branch('practice-wellbeing', '건강·웰니스·참여', leaves([
      ['practice-wellness', '단체 요가·명상·웰니스데이'],
      ['practice-healthy-community', '공개 건강강좌·환우 가족 교류'],
      ['practice-pet-care', '반려동물 돌봄·입양 안내'],
    ])),
    branch('practice-volunteering', '봉사·사회공헌', leaves([
      ['practice-volunteer-assembly', '봉사 발대식·성과 공유'],
      ['practice-kit-assembly', '봉사 키트 포장·후원 물품 집하'],
      ['practice-blood-donation', '단체헌혈'],
      ['practice-fundraising', '후원자의 밤·모금 행사'],
    ])),
    branch('practice-faith-gatherings', '종교·청년 교육', leaves([
      ['practice-faith-retreat', '수련회 실내 프로그램·청년 교류'],
      ['practice-faith-leadership', '종교 연합 연수·리더 교육'],
    ])),
  ]),
  branch('event-support', '야외행사 연계 실내 운영', [
    branch('event-support-backup', '우천·별도 행사 공간', leaves([
      ['event-support-rain', '우천 대비 실내 대체 공간'],
      ['event-support-secondary', '축제·박람회 부대행사'],
      ['event-support-evening', '전야제·별도 시상·리셉션'],
    ])),
    branch('event-support-operations', '등록·대기·물류 공간', leaves([
      ['event-support-team-registration', '선수 등록·키트 수령'],
      ['event-support-audience-registration', '관객 접수·대기'],
      ['event-support-crew', '운영팀 준비·물품 보관'],
    ])),
  ]),
];

export const TAXONOMIES = { organizer, event };

function visitNodes(nodes, visitor, ancestors = []) {
  for (const node of nodes) {
    const path = [...ancestors, node];
    visitor(node, path);
    if (node.children) visitNodes(node.children, visitor, path);
  }
}

const pathsByAxis = new Map(Object.entries(TAXONOMIES).map(([axis, nodes]) => {
  const paths = new Map();
  visitNodes(nodes, (node, path) => {
    if (paths.has(node.id)) throw new Error(`Duplicate ${axis} category ID: ${node.id}`);
    paths.set(node.id, path);
  });
  return [axis, paths];
}));

export function getTaxonomyPath(axis, id) {
  return pathsByAxis.get(axis)?.get(id)?.slice() ?? null;
}

export function getTaxonomyNode(axis, id) {
  return pathsByAxis.get(axis)?.get(id)?.at(-1) ?? null;
}

export function getTaxonomyDescendantIds(axis, id) {
  const node = getTaxonomyNode(axis, id);
  const descendantIds = [];
  if (node) visitNodes([node], ({ id }) => descendantIds.push(id));
  return descendantIds;
}
