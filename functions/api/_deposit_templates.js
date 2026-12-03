export const DEPOSIT_TEMPLATE_CODES={payment:'UN_2759',account:'UN_2760',refunded:'UN_2761'};
export const DEPOSIT_BUTTON={name:'환급 계좌 등록',linkType:'WL',linkMo:'https://megaspot.kr/deposit/#refund-account=#{등록코드}',linkPc:'https://megaspot.kr/deposit/#refund-account=#{등록코드}'};
export const DEPOSIT_TEMPLATES={
 payment:Object.freeze({
  name:'메가스팟_보증금_입금안내_v1',
  content:`[메가스팟 보증금 입금 안내]

#{고객명}님, 예약하신 공간의 이용 보증금을 안내드립니다.

■ 예약 공간: #{공간명}
■ 이용일: #{이용일}
■ 보증금: #{보증금액}원
■ 입금 기한: #{입금기한}
■ 하나은행 298-910064-39104
■ 예금주: 주식회사 블랭크

시설 상태와 청소·정리 여부를 확인한 뒤, 이용 종료일이 속한 주의 다음 주 수요일에 보증금을 환급해 드립니다.
문의: 메가스팟 카카오톡`,
  buttons:Object.freeze([])
 }),
 account:{name:'메가스팟_보증금_환급계좌등록_v1',content:`[메가스팟 환급 계좌 등록 안내]

#{고객명}님, 보증금 입금이 확인되었습니다.
환급받으실 은행·계좌번호·예금주를 아래 버튼에서 등록해 주세요.

■ 예약 공간: #{공간명}
■ 이용일: #{이용일}
■ 환급 예정일: #{환급예정일}

시설 상태와 청소·정리 여부를 확인한 뒤 등록하신 계좌로 환급해 드립니다.
예약 담당자 전용 링크이므로 다른 분께 공유하지 말아 주세요.
문의: 메가스팟 카카오톡`,buttons:[DEPOSIT_BUTTON]},
 refunded:{name:'메가스팟_보증금_환급완료_v1',content:`[메가스팟 보증금 환급 완료]

#{고객명}님, 이용 보증금의 환급 처리가 완료되었습니다.

■ 예약 공간: #{공간명}
■ 이용일: #{이용일}
■ 보증금: #{보증금액}원
■ 차감액: #{차감액}원
■ 최종 환급액: #{환급금액}원
■ 처리일: #{처리일}

최종 환급액이 0원인 경우 사전 안내된 전액 차감 정산입니다.
입금 내역 확인이나 정산 문의는 메가스팟 카카오톡으로 연락해 주세요.
이용해 주셔서 감사합니다.`,buttons:[]}
};

export const PAYMENT_REGISTRATION_CODE='UO_7437';
export const PAYMENT_REGISTRATION_TEMPLATE=Object.freeze({
 name:'메가스팟_보증금_입금안내_환급계좌등록_v3',
 content:DEPOSIT_TEMPLATES.payment.content.replace(
  '\n\n시설 상태',
  '\n\n입금하신 뒤 아래 버튼에서 송금에 사용한 입금자명과 환급받을 계좌를 등록해 주세요.\n예약 담당자 전용 링크이므로 다른 분께 공유하지 말아 주세요.\n\n시설 상태'
 ),
 buttons:Object.freeze([Object.freeze({...DEPOSIT_BUTTON,name:'입금 후 환급 계좌 등록'})])
});

export const CARD_REFUND_ACCOUNT_CODE='UO_0282';
export const CARD_REFUND_ACCOUNT_TEMPLATE={
 name:"메가스팟_보증금_환급방법안내_v2",
 content:`[메가스팟 환급 계좌 등록 안내]

#{고객명}님, 보증금 결제가 확인되었습니다.

■ 예약 공간: #{공간명}
■ 이용일: #{이용일}
■ 환급 예정일: #{환급예정일}

시설 상태와 청소·정리 여부를 확인한 뒤 위 예정일에 일괄 환급합니다.

■ 계좌이체로 결제하신 경우: 아래 버튼에서 환급받으실 은행·계좌번호·예금주를 등록해 주세요.
■ 카드로 결제하신 경우: 기존 보증금 카드 결제를 취소하는 방식으로 환급합니다. 환급 계좌 등록은 필요하지 않습니다.
예약 담당자 전용 링크이므로 다른 분께 공유하지 말아 주세요.
문의: 메가스팟 카카오톡`,
 buttons:[DEPOSIT_BUTTON]
};
export function depositTemplateFor(kind,code){
 if(kind==='payment'&&code===PAYMENT_REGISTRATION_CODE)return PAYMENT_REGISTRATION_TEMPLATE;
 if(kind==='account'&&code===CARD_REFUND_ACCOUNT_CODE)return CARD_REFUND_ACCOUNT_TEMPLATE;
 return DEPOSIT_TEMPLATES[kind];
}
