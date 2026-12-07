/* 메가스팟 직영 공간의 행사 사진 촬영 안내 */
(function(){
  'use strict';
  var contact='https://pf.kakao.com/_LnxbmX/chat';
  var heading='행사 촬영·홍보 활용 안내';
  var purpose='메가스팟은 공간 이용 사례 소개와 광고·홍보를 위해 행사장 전경, 공간 연출, 음식 및 행사 진행 모습을 촬영할 수 있습니다.';
  var publication='참석자가 나온 사진은 얼굴과 개인 식별 정보를 가린 뒤 메가스팟 공식 홈페이지, SNS 및 광고·홍보 콘텐츠에 활용할 수 있습니다.';
  function mount(element, audience){
    var organizer=audience==='organizer';
    var help=organizer
      ? '촬영 또는 홍보 활용을 원하지 않으시면 행사 전에 메가스팟 운영팀에 알려 주세요. 촬영 일정이 잡힌 경우 이 안내를 참석자에게도 전달해 주세요.'
      : '촬영 또는 홍보 활용을 원하지 않으시면 행사 전에 주최자나 메가스팟 운영팀에 알려 주세요. 당일에는 현장 담당자에게 말씀하실 수 있습니다.';
    element.classList.add('event-photo-notice');
    element.innerHTML='<h3>'+heading+'</h3><p>'+purpose+' '+publication+'</p><p>'+help+'</p>'
      +'<div class="event-photo-links"><a href="'+contact+'" target="_blank" rel="noopener noreferrer">카카오톡으로 문의하기 ↗</a>'
      +(organizer?'<a href="/arrival/photography/" target="_blank" rel="noopener noreferrer">행사장 입구 안내문 인쇄 ↗</a>':'')+'</div>';
  }
  function init(){
    document.querySelectorAll('[data-event-photography]').forEach(function(element){
      mount(element,element.dataset.eventPhotography);
    });
    var print=document.querySelector('[data-print-photography]');
    if(print)print.addEventListener('click',function(){window.print();});
  }
  window.MEGASPOT_EVENT_PHOTOGRAPHY={mount:mount};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
