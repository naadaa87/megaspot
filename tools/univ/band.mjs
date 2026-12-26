// 대학(원)생 단체 할인 배너 (2026-12-26)
//
// 홈 · 공간 상세 · 단체 안내 · 대학 행사 · 동아리 제휴 · 문의 화면에 같은 문구로 넣는 띠 배너입니다.
// 화면 생성기(tools/seo-pages)는 이 함수를 불러 쓰고, 손으로 쓰는 화면은 이 함수가 만든 HTML을 그대로 붙여 둡니다.
// tests/univ.test.mjs 가 화면마다 이 함수의 결과와 똑같은지 확인하므로, 문구는 여기서만 고칩니다.
//   · 링크 주소의 ?ref= 값으로 어느 배너에서 왔는지 문의와 함께 남깁니다(메가스팟 배너는 ms-…).
//   · 숫자에는 늘 '최대'를 붙입니다. 실제 할인율은 날짜·인원에 따라 상담에서 정합니다.
export const KAKAO = 'https://pf.kakao.com/_LnxbmX/chat';
export const UNIV_PATH = '/univ/';

// 배너를 넣는 화면과 꼬리표
export const UNIV_BANDS = {
  'index.html': 'ms-home',
  'spaces/megaspot-gundae/index.html': 'ms-space1',
  'spaces/megaspot-gundae-2/index.html': 'ms-space2',
  'group/index.html': 'ms-group',
  'venues/campus/index.html': 'ms-campus',
  'club/index.html': 'ms-club',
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
