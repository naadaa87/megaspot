// 대학(원)생 단체 할인 배너 (2026-12-26)
//
// 공간 상세 · 단체 안내 · 대학 행사 · 문의 화면에 같은 문구로 넣는 띠 배너입니다.
// 화면 생성기(tools/seo-pages)는 이 함수를 불러 쓰고, 손으로 쓰는 화면은 이 함수가 만든 HTML을 그대로 붙여 둡니다.
// tests/univ.test.mjs 가 화면마다 이 함수의 결과와 똑같은지 확인하므로, 문구는 여기서만 고칩니다.
//   · 링크 주소의 ?ref= 값으로 어느 배너에서 왔는지 문의와 함께 남깁니다(메가스팟 배너는 ms-…).
//   · 숫자에는 늘 '최대'를 붙입니다. 실제 할인율은 날짜·인원에 따라 상담에서 정합니다.
export const KAKAO = 'https://pf.kakao.com/_LnxbmX/chat';
export const UNIV_PATH = '/univ/';

// 배너를 넣는 화면과 꼬리표
export const UNIV_BANDS = {
  'spaces/megaspot-gundae/index.html': 'ms-space1',
  'spaces/megaspot-gundae-2/index.html': 'ms-space2',
  'group/index.html': 'ms-group',
  'venues/campus/index.html': 'ms-campus',
  'inquiry/index.html': 'ms-inquiry'
};

export function univBand(ref) {
  if (!/^ms-[a-z0-9-]{1,30}$/.test(ref)) throw new Error('배너 꼬리표 형식: ' + ref);
  return `<aside class="univ-band" aria-label="대학(원)생 단체 할인 안내">
  <div class="univ-band-txt">
    <span class="univ-band-tag">대학(원)생 단체 · 학기 중 혜택</span>
    <b class="univ-band-title">평일(월~목) 최대 40% · 주말(금~일) 최대 20% 할인</b>
    <span class="univ-band-sub">학생회·동아리·학회·연합 모임 · 건대입구역 1번 출구 도보 5분</span>
  </div>
  <div class="univ-band-cta">
    <a class="btn btn-primary btn-sm" href="${UNIV_PATH}?ref=${ref}">혜택 보고 신청하기 <span class="arrow">→</span></a>
    <a class="btn btn-kakao btn-sm" href="${KAKAO}" target="_blank" rel="noopener" data-kakao>카톡으로 바로 물어보기</a>
  </div>
</aside>`;
}

// 홈 화면은 띠 배너 대신 아래에서 올라오는 안내 창(바텀시트)으로 보여 줍니다 (2026-12-26 운영자 요청).
//   · 움직임은 운영자가 고른 참고 사이트(디자인 랩)의 Modal 을 따릅니다: 어두운 배경 + 위 모서리가 둥근 판이 아래에서 올라옴.
//   · 언제 뜨는지·닫으면 숨기는 기간은 assets/js/univ-sheet.js 에 있습니다.
//   · 창을 닫은 사람도 다시 찾을 수 있게 첫 화면에 한 줄 링크(univLink)를 남깁니다.
export const UNIV_HOME = { page: 'index.html', link: 'ms-home', sheet: 'ms-home-pop' };

// 제휴 안내(/club/)는 제휴 문의가 먼저 보이도록 띠 배너 대신 한 줄 링크를 씁니다 (2027-01-02).
export const UNIV_LINKS = { 'club/index.html': 'ms-club' };

export function univLink(ref) {
  if (!/^ms-[a-z0-9-]{1,30}$/.test(ref)) throw new Error('배너 꼬리표 형식: ' + ref);
  return `<p class="univ-link"><a href="${UNIV_PATH}?ref=${ref}"><b>대학(원)생 단체</b> 학기 중 월~목 최대 40% · 금~일 최대 20% 할인 <span class="arrow">→</span></a></p>`;
}

export function univSheet(ref) {
  if (!/^ms-[a-z0-9-]{1,30}$/.test(ref)) throw new Error('배너 꼬리표 형식: ' + ref);
  return `<dialog class="univ-sheet" id="univ-sheet" aria-labelledby="univ-sheet-title" aria-describedby="univ-sheet-desc">
  <div class="univ-sheet-dim" data-univ-close></div>
  <div class="univ-sheet-panel" tabindex="-1" autofocus>
    <button class="univ-sheet-x" type="button" data-univ-close aria-label="닫기"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
    <span class="univ-sheet-tag">대학(원)생 단체 · 학기 중 혜택</span>
    <h2 class="univ-sheet-title" id="univ-sheet-title">학생회·동아리 행사,<br>메가스팟에서 할인받으세요</h2>
    <ul class="univ-sheet-rates" aria-label="할인율">
      <li><span>평일(월~목)</span><b>최대 40%</b></li>
      <li><span>주말(금~일)</span><b>최대 20%</b></li>
    </ul>
    <p class="univ-sheet-desc" id="univ-sheet-desc">학생회·동아리·학회·연합 모임 · 건대입구역 1번 출구 도보 5분</p>
    <div class="univ-sheet-cta">
      <a class="univ-sheet-btn is-main" href="${UNIV_PATH}?ref=${ref}">혜택 신청하기</a>
      <a class="univ-sheet-btn is-kakao" href="${KAKAO}" target="_blank" rel="noopener" data-kakao>카톡으로 바로 물어보기</a>
    </div>
    <button class="univ-sheet-later" type="button" data-univ-hide>7일 동안 보지 않기</button>
  </div>
</dialog>`;
}
