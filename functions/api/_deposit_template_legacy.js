// Preserve the IBK template fingerprint for existing settings and delivery results.
export const LEGACY_DEPOSIT_PAYMENT_CODE='UN_8363';
export const LEGACY_DEPOSIT_PAYMENT_TEMPLATE=Object.freeze({
 name:'메가스팟_보증금_입금안내_기업은행_v2',
 content:`[메가스팟 보증금 입금 안내]

#{고객명}님, 예약하신 공간의 이용 보증금을 안내드립니다.

■ 예약 공간: #{공간명}
■ 이용일: #{이용일}
■ 보증금: #{보증금액}원
■ 입금 기한: #{입금기한}
■ 기업은행 064-179058-04018
■ 예금주: 주식회사 지유공간개발

시설 상태와 청소·정리 여부를 확인한 뒤, 이용 종료일이 속한 주의 다음 주 수요일에 보증금을 환급해 드립니다.
문의: 메가스팟 카카오톡`,
 buttons:Object.freeze([])
});
