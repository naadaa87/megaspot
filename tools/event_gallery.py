"""Build the published event galleries for the homepage and both venues.

기업·단체·행사 이름과 날짜, 출연자 이름은 싣지 않습니다(2026-12-24). 사진 속 이름·날짜도 가린 사진만 씁니다.
"""
from hashlib import sha256
from html import escape
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ASSET_DIR = '/assets/img/events/halloween-party'
FOLDER_ASSET_DIR = '/assets/img/events/reception'
RECENT_ASSET_DIR = '/assets/img/events/wine-dinner'
FAN_MEETING_ASSET_DIR = '/assets/img/events/fan-meeting'
FAN_MEETING_PHOTOS = [
    (3, '간식 배식 코너', '간식을 준비하는 배식 코너'),
    (6, '메가스팟 건대 2호 입구', '메가스팟 2호점 간판과 출입구'),
    (11, '팬미팅 간식 구성', '테이블에 준비된 김밥과 간식'),
    (12, '풍선으로 꾸민 창가', '창가와 천장에 설치한 노란 풍선 장식'),
    (13, '풍선과 포토존 준비', '창가와 바닥에 풍선으로 준비한 포토존'),
    (14, '객석과 스크린 전경', '객석 옆 중앙 통로와 대형 스크린을 함께 본 전경'),
    (15, '연단과 무대 조명', '연단과 보라색 조명이 켜진 무대 옆 좌석'),
    (16, '객석에서 본 팬미팅', '객석 테이블 너머로 본 팬미팅 진행 모습'),
    (17, '팬미팅 홀 전체', '객석 뒤에서 본 테이블 배치와 메인 홀 전체'),
]
FAN_MEETING_NOTE = '<p class="tiny muted mt-3">참석자가 공개한 현장 사진입니다. 얼굴과 이름은 가렸습니다.</p>'
TABLE_LIGHTING_ASSET_DIR = '/assets/img/events/20261127-table-lighting'
TABLE_LIGHTING_PHOTOS = [
    (1, '창가 원형 테이블 조명', '천장과 창가가 보이는 원형 테이블 조명 배치'),
    (2, '스크린 앞 원형 테이블', '대형 스크린 앞 원형 테이블과 테이블 조명'),
    (3, '사각 테이블 조명', '테이블 조명이 있는 사각 테이블과 주변 원형 테이블'),
    (4, '사각 테이블 좌석 배치', '기둥 사이 사각 테이블과 기본 의자의 배치'),
    (5, '보라색 조명과 원형 테이블', '보라색 조명이 켜진 홀의 원형 테이블'),
    (6, '중앙 통로와 기본 좌석', '중앙 통로 양쪽으로 놓인 흰색 사각 테이블과 기본 의자'),
    (7, '스크린 정면 좌석 배치', '대형 스크린을 정면으로 바라보는 사각 테이블 배치'),
    (8, '홀 측면에서 본 가구 배치', '벽면 통로에서 본 사각 테이블과 기본 의자'),
    (9, '대형 스크린과 기본 가구', '기둥 사이로 보이는 대형 스크린과 흰색 기본 가구'),
    (10, '연단 옆 홀 전경', '연단과 보라색 연출 조명 옆으로 이어지는 기본 가구 배치'),
    (11, '강연 공간과 전체 좌석', '연단과 넓은 통로, 창가까지 이어지는 테이블 배치'),
    (12, '홀 끝에서 본 전체 배치', '홀 끝에서 본 스크린과 거울 벽, 기둥 열과 기본 테이블 배치'),
    (13, '발표자 자리에서 본 객석', '강연대 너머로 보이는 원형·사각 테이블과 창가'),
]
NAVY_LINEN_ASSET_DIR = '/assets/img/events/20261202-navy-linen-daylight'
# 테이블보·의자 커버 세팅 예시 (2026-12-14: 사진을 늘리고 묶음을 맨 앞으로 옮김 — 2호 상세에서 가장 먼저 보이게)
NAVY_LINEN_PHOTOS = [
    (3, '창가에서 본 네이비 의자 커버', '창가 쪽에서 본 네이비 테이블보와 의자 커버, 아이보리 리본을 적용한 연회 세팅 예시'),
    (1, '네이비 연회석과 중앙 통로', '스크린을 향해 놓은 네이비 연회석과 가운데 통로, 아이보리 레이스 러너를 적용한 세팅 예시'),
    (4, '아이보리 리본과 레이스 러너', '네이비 의자 커버에 묶은 아이보리 리본과 테이블 위 레이스 러너를 가까이에서 본 세팅 예시'),
    (5, '테이블 조명을 켠 저녁 연회', '원형 테이블마다 조명을 올리고 홀 조명을 낮춘 저녁 연회 세팅 예시'),
    (6, '크리스마스 송년 만찬', '네이비 테이블보와 의자 커버에 초와 장식을 더한 크리스마스 송년 만찬 세팅 예시'),
    (2, '측면에서 본 네이비 세팅', '홀 측면에서 본 네이비 테이블보·의자 커버와 아이보리 레이스 러너 세팅 예시'),
]
NAVY_LINEN_NOTE = '테이블보·의자 커버·레이스 러너는 별도 대여 품목입니다.'
# 모임별 활용 예시 (2026-12-14) — 행사 모습을 미리 그려 보는 예시 이미지이고 실제 행사 사진이 아닙니다
USE_CASE_ASSET_DIR = '/assets/img/events/20261214-use-cases'
USE_CASE_PHOTOS = [
    (1, '기업 교육용 책상 배치', '사각 테이블을 강연대 쪽으로 줄지어 놓고 자리마다 필기구와 물을 둔 교육 배치 예시'),
    (2, '노트북 실습 세미나', '책상형 배치에서 노트북을 펴고 강의를 듣는 실습 세미나 예시 이미지'),
    (3, '긴 테이블에서 즐기는 팀 회식', '네이비 테이블보를 깐 긴 테이블에 마주 앉아 식사하는 저녁 모임 예시 이미지'),
    (4, '동문회와 기수별 오찬', '원형 테이블에 둘러앉아 식사하고 서서 인사를 나누는 오찬 모임 예시 이미지'),
]
USE_CASE_NOTE = '행사 모습을 미리 그려 보는 예시 이미지입니다. 실제 행사 사진이 아닙니다.'
ASSOCIATION_YEAR_END_ASSET_DIR = '/assets/img/events/association-year-end'
ASSOCIATION_YEAR_END_TITLE = '지역 단체 이·취임식과 송년의 밤'
ASSOCIATION_YEAR_END_PHOTOS = [
    (1, '송년 만찬 현장', '레드카펫 옆 원형 테이블에서 식사하는 송년 행사 참석자들'),
    (2, '송년의 밤 홀 전경', '송년 행사 스크린 앞 네이비 원형 테이블과 흰 리본을 묶은 의자'),
]
BUFFET_RECEPTION_ASSET_DIR = '/assets/img/events/gundae-2-buffet'
DINNER_ASSET_DIR = '/assets/img/events/networking-dinner'
AWARDS_YEAR_END_ASSET_DIR = '/assets/img/events/awards-year-end'
AWARDS_YEAR_END_TITLE = '기업 송년회와 연말 시상식'
AWARDS_YEAR_END_PHOTOS = [
    (1, '크리스마스 테마 좌석', '산타 의상을 입은 참석자들과 따뜻한 조명 아래 마련된 좌석'),
    (2, '연말 시상식 스크린', '연말 시상식 화면과 크리스마스 테이블에 둘러앉은 참석자들'),
    (3, '송년의 밤 홀 전경', '펜던트 조명 아래 길게 배치된 테이블과 행사장 중앙 통로'),
]
COMPANY_YEAR_END_ASSET_DIR = '/assets/img/events/company-party-hall1'
COMPANY_YEAR_END_TITLE = '게임과 케이터링이 있는 기업 송년회'
COMPANY_YEAR_END_PHOTOS = [
    (1, '송년회 메인 홀 전경', '대형 스크린을 중심으로 긴 테이블에 참석자들이 둘러앉은 메인 홀'),
    (2, '홀 측면에서 본 송년회', '송년회 현수막과 테이블 배치가 보이는 메인 홀 측면'),
    (3, '창가 뷔페 세팅', '창가를 따라 꽃 장식과 음료를 놓은 뷔페 테이블'),
    (4, '케이터링 이용 현장', '음식과 꽃으로 꾸민 케이터링 테이블을 이용하는 참석자들'),
]
SOLO_TRAVELERS_ASSET_DIR = '/assets/img/events/solo-travelers'
SOLO_TRAVELERS_TITLE = '1인 여행자 네트워킹'
SOLO_TRAVELERS_PHOTOS = [
    (7, '스크린과 도시별 테이블', '스크린 앞에 도시 이름 팻말을 올린 긴 테이블'),
    (8, '측면에서 본 메인 홀', '스크린 옆 바 카운터와 도시별 테이블'),
    (2, '행사 전 테이블 세팅', '도시 이름과 번호 팻말을 올린 긴 테이블과 펜던트 조명'),
    (9, '크리스마스 포토존', '흰 트리와 리본 상자, 오로라 풍선으로 꾸민 포토존'),
    (10, '포토존 측면', '오로라 풍선과 반짝이 트리가 놓인 포토존 옆모습'),
    (6, '입구 복도', '겨울 리스로 꾸민 입구 복도와 안쪽 포토존'),
    (5, '겨울 리스 장식', '벽등과 겨울 리스로 꾸민 입구 복도'),
    (3, '항공권 모양 입장권', '접수대에 놓인 항공권 모양 입장권'),
    (4, '매칭 추첨함', '접수대에 놓인 투명한 매칭 추첨함'),
]
COMPANY_PARTY_ASSET_DIR = '/assets/img/events/company-party-hall2'
COMPANY_PARTY_TITLE = '무대와 경품 추첨이 있는 기업 송년회'
COMPANY_PARTY_PHOTOS = [
    (6, '무대와 메인 홀', '무대 앞 테이블에 모인 송년회 참석자들'),
    (5, '홀 전경', '긴 메인 홀에 줄지어 놓인 테이블'),
    (7, '레크리에이션', '무대 진행에 박수를 치는 참석자들'),
    (8, '테이블 사이', '테이블 사이에 서서 진행을 지켜보는 참석자'),
    (9, '무대 옆 룰렛', '무대 옆 룰렛과 포토월 쪽 테이블'),
    (11, '홀 안쪽까지', '홀 안쪽까지 이어진 좌석'),
    (10, '포토월과 경품 테이블', '은색 커튼 포토월과 경품 추첨 테이블'),
    (1, '준비한 선물', '입구 카운터에 쌓아 둔 선물 상자'),
    (2, '새해 포토존', '새해 인사 풍선과 눈사람·산타 풍선 포토존'),
    (3, '포토존 정면', '은색 커튼과 크리스마스 풍선 포토존 정면'),
    (4, '옷걸이 존', '참석자 외투를 거는 행거'),
]
DINNER_PHOTOS = [
    (1, '메인 홀 단체 촬영', '긴 테이블과 펜던트 조명이 보이는 메인 홀'),
    (2, '스크린 앞 단체 촬영', '대형 스크린 앞에 의자를 배치한 모습'),
    (3, '메인 홀과 테이블 배치', '벽면 조명과 원목 테이블이 있는 행사장 전경'),
    (4, '긴 테이블 디너 세팅', '긴 테이블 양쪽에 참석자들이 둘러앉은 모습'),
    (5, '스크린 앞 기념 촬영', '메인 홀 스크린 앞 기념 촬영'),
    (6, '마이크 진행', '스크린 앞에서 마이크로 행사를 진행하는 모습'),
    (7, '진행자와 패널 좌석', '진행자와 패널을 위해 나란히 놓인 좌석'),
    (8, '패널 토크', '패널 좌석과 마이크를 활용한 토크 현장'),
    (9, '스크린 옆 패널 배치', '스크린 옆의 패널 좌석과 이동 동선'),
    (10, '샹들리에 아래 촬영', '샹들리에와 홀 안쪽의 촬영 배경'),
    (11, '뷔페 테이블 앞 촬영', '홀 안쪽에 마련한 뷔페 테이블'),
    (12, '거울 앞 기념 촬영', '메인 홀의 조명과 장식 거울'),
    (13, '뷔페와 통로', '뷔페 공간에서 메인 홀로 이어지는 통로'),
    (14, '행사 준비 공간', '스크린 옆에 마련한 행사 준비 공간'),
    (15, '벽면 장식과 테이블 준비', '메인 홀 벽면과 원목 테이블의 행사 준비 모습'),
    (17, '입구 쪽 촬영 동선', '메인 홀 입구 쪽 통로와 벽면 좌석'),
]
RECENT_PHOTOS = [
    ('와인잔과 테이블 세팅', '와인잔과 병이 준비된 긴 테이블과 행사 공간'),
    ('대형 스크린 행사 준비', '대형 빔프로젝터 스크린과 행사 준비 공간'),
    ('창가에서 본 행사장', '창가에서 바라본 테이블 배치와 행사장 전경'),
    ('스크린과 테이블 배치', '스크린 앞에서 이어지는 긴 테이블과 와인잔 세팅'),
    ('정면에서 본 테이블 세팅', '행사장 정면에서 본 테이블과 스크린 배치'),
    ('행사 공간과 동선', '스크린과 테이블 사이의 넓은 이동 공간'),
    ('현장 준비 중인 공간', '와인잔과 테이블을 준비한 실제 행사 현장'),
]
CSS_VERSION = sha256((ROOT / 'assets/css/event-gallery.css').read_bytes()).hexdigest()[:12]
CSS_LINK = f'<link rel="stylesheet" href="/assets/css/event-gallery.css?v={CSS_VERSION}">'
SCRIPT_LINK = '<script src="/assets/js/event-gallery.js?v=83aebdd3328e"></script>'
ORIGINAL_PHOTOS = [
    ('테이블에 둘러앉은 모임', '긴 테이블에 둘러앉아 식사와 대화를 나누는 행사 현장'),
    ('함께 나누는 식사', '파티 장식이 있는 공간에서 식사를 나누는 참석자들'),
    ('스크린 앞 행사 현장', '스크린 앞 테이블에 모여 식사하는 행사 전경'),
    ('모임이 채운 공간', '여러 테이블에 참석자들이 모여 있는 실내 행사 전경'),
    ('식사와 대화가 이어지는 시간', '따뜻한 조명 아래 함께 식사하며 교류하는 모임'),
]
FOLDER_PHOTOS = [
    ('네트워킹 리셉션', '창가 공간에서 참석자들이 서서 대화하는 네트워킹 리셉션'),
    ('뷔페 리셉션', '길게 준비된 뷔페 테이블에서 음식을 담는 참석자들'),
    ('만찬과 네트워킹', '테이블 사이에서 대화를 나누며 저녁 모임을 즐기는 참석자들'),
    ('함께하는 저녁 만찬', '스크린이 있는 공간의 테이블에 둘러앉아 식사하는 참석자들'),
    ('따뜻한 조명의 뷔페', '따뜻한 실내 조명 아래 뷔페를 이용하는 행사 현장'),
    ('리셉션 공간의 대화', '음료가 준비된 리셉션 공간에서 대화하는 참석자들'),
    ('스크린 앞 네트워킹', '스크린 앞에서 소그룹으로 모여 교류하는 행사 현장'),
    ('공간을 채운 네트워킹', '테이블과 창가 사이의 넓은 공간에서 대화하는 참석자들'),
    ('만찬 뷔페 테이블', '뷔페와 음료 테이블 주변에서 식사와 대화를 나누는 참석자들'),
    ('저녁 모임의 한 장면', '긴 테이블에 둘러앉거나 서서 대화를 나누는 저녁 모임 현장'),
]
# New folder photos first; retain all five previously published party photos.
PHOTOS = [(directory, i, title, alt)
          for directory, group in [(RECENT_ASSET_DIR,RECENT_PHOTOS),(FOLDER_ASSET_DIR,FOLDER_PHOTOS),(ASSET_DIR,ORIGINAL_PHOTOS)]
          for i,(title,alt) in enumerate(group,1)]

def event_photo_grid(asset_dir, photos, featured, caption=''):
    caption_attr = f' data-event-caption="{escape(caption)}"' if caption else ''
    cards = {}
    for i, title, alt in photos:
        version = '-retouched' if (asset_dir, i) == (TABLE_LIGHTING_ASSET_DIR, 8) else ''
        cards[i] = f'<figure class="event-photo"><a href="{asset_dir}/photo-{i:02}{version}.webp" data-event-photo{caption_attr} data-title="{title}" aria-label="{title} 사진 크게 보기"><img src="{asset_dir}/thumb-{i:02}{version}.webp" alt="{alt}" width="720" height="540" loading="lazy" decoding="async"></a><figcaption>{title}</figcaption></figure>'
    preview = ''.join(cards[i] for i in featured)
    more = ''.join(card for i, card in cards.items() if i not in featured)
    return preview, more

def venue_album(marker, album_id, title, note, caption, asset_dir, photos, featured, extra=''):
    preview, more = event_photo_grid(asset_dir, photos, featured)
    # 캐러셀로 보여 주므로 '더 보기' 없이 사진을 모두 한 줄에 넣습니다 (2026-12-21)
    preview, more = preview + more, ''
    remaining = 0
    reveal = ''
    if more:
        reveal = f'''
  <details class="venue-event-more">
    <summary class="venue-event-album-toggle">사진 {remaining}장 더 보기</summary>
    <div class="event-photo-grid">{more}</div>
  </details>'''
    footer = f'\n  {extra}' if extra else ''
    return f'''<!-- {marker}_GALLERY_START -->
<section class="venue-event-album" id="{album_id}" aria-labelledby="{album_id}-title" data-event-gallery data-event-caption="{escape(caption)}">
  <header class="venue-event-album-head">
    <h3 class="h-m" id="{album_id}-title">{escape(title)}</h3>
    <p class="small muted">{escape(note)} · 사진 {len(photos)}장</p>
  </header>
  <div class="event-photo-grid venue-event-preview">{preview}</div>{reveal}{footer}
</section>
<!-- {marker}_GALLERY_END -->'''


def fan_meeting_gallery():
    featured = (17, 13, 14)
    return venue_album(
        'FAN_MEETING', 'fan-meeting-gallery', '가수 데뷔 기념 팬미팅', '행사 현장',
        '메가스팟 건대 2호 · 가수 데뷔 기념 팬미팅', FAN_MEETING_ASSET_DIR, FAN_MEETING_PHOTOS, featured,
        FAN_MEETING_NOTE,
    )

def table_lighting_gallery():
    return venue_album(
        'TABLE_LIGHTING', 'table-lighting-gallery', '기본 가구와 조명 배치', '현장 사진 · 기본 제공 테이블·의자',
        '메가스팟 건대 2호 · 기본 가구와 조명 배치', TABLE_LIGHTING_ASSET_DIR, TABLE_LIGHTING_PHOTOS, (11, 1, 5),
    )


def navy_linen_gallery():
    return venue_album(
        'NAVY_LINEN', 'navy-linen-gallery', '테이블보·의자 커버 세팅 예시', '세팅 예시 이미지 · 테이블보·의자 커버·레이스 러너 별도 대여',
        f'세팅 예시 이미지 · {NAVY_LINEN_NOTE}', NAVY_LINEN_ASSET_DIR, NAVY_LINEN_PHOTOS, (3, 1, 4, 5),
    )


def use_case_gallery():
    return venue_album(
        'USE_CASE', 'use-case-gallery', '모임별 활용 예시', '예시 이미지 · 실제 행사 사진이 아닙니다',
        f'모임별 활용 예시 · {USE_CASE_NOTE}', USE_CASE_ASSET_DIR, USE_CASE_PHOTOS, (1, 2, 3, 4),
    )



def association_year_end_gallery():
    return venue_album(
        'ASSOCIATION_YEAR_END', 'association-year-end-gallery', ASSOCIATION_YEAR_END_TITLE, '행사 현장',
        f'메가스팟 건대 2호 · {ASSOCIATION_YEAR_END_TITLE}', ASSOCIATION_YEAR_END_ASSET_DIR, ASSOCIATION_YEAR_END_PHOTOS, (2, 1),
    )


def buffet_reception_gallery():
    asset_dir = BUFFET_RECEPTION_ASSET_DIR
    photos = [(1, '창가 뷔페와 연회 좌석', '건대 2호점 창가에 길게 차린 뷔페와 네이비 연회 좌석')]
    preview, _ = event_photo_grid(asset_dir, photos, (1,))
    return f'''<!-- BUFFET_RECEPTION_GALLERY_START -->
<section class="venue-event-album" id="buffet-reception-gallery" aria-labelledby="buffet-reception-title" data-event-gallery data-event-caption="메가스팟 건대 2호 · 뷔페 리셉션">
  <header class="venue-event-album-head">
    <h3 class="h-m" id="buffet-reception-title">뷔페 리셉션</h3>
    <p class="small muted">행사 현장 · 사진 1장 · 무음 영상 1편</p>
  </header>
  <div class="venue-event-media">
    {preview}
    <video controls playsinline muted preload="none" width="720" height="1280" poster="{asset_dir}/buffet-poster.webp" aria-label="건대 2호점 뷔페 리셉션 현장 영상">
      <source src="{asset_dir}/buffet-reception.mp4" type="video/mp4">
      <a href="{asset_dir}/buffet-reception.mp4">뷔페 리셉션 영상 보기</a>
    </video>
  </div>
</section>
<!-- BUFFET_RECEPTION_GALLERY_END -->'''


def home_second_gallery():
    albums = [
        ('table-lighting-gallery', '기본 가구와 조명 배치',
         TABLE_LIGHTING_ASSET_DIR, TABLE_LIGHTING_PHOTOS, 8,
         '메가스팟 건대 2호 · 기본 가구와 조명 배치', ''),
        ('fan-meeting-gallery', '가수 데뷔 기념 팬미팅',
         FAN_MEETING_ASSET_DIR, FAN_MEETING_PHOTOS, 17,
         '메가스팟 건대 2호 · 가수 데뷔 기념 팬미팅', FAN_MEETING_NOTE),
        ('company-party-gallery', COMPANY_PARTY_TITLE,
         COMPANY_PARTY_ASSET_DIR, COMPANY_PARTY_PHOTOS, 6,
         f'메가스팟 건대 2호 · {COMPANY_PARTY_TITLE}',
         '<p class="tiny muted mt-3">참석자 얼굴은 모자이크 처리했습니다.</p>'),
    ]
    previews, sections = [], []
    remaining = 0
    for album_id, heading, directory, photos, featured, caption, extra in albums:
        preview, more = event_photo_grid(directory, photos, (featured,), caption)
        previews.append(preview)
        remaining += len(photos) - 1
        footer = f'\n          {extra}' if extra else ''
        sections.append(f'''<div id="{album_id}">
          <h4 class="h-m mb-2">{heading}</h4>
          <div class="event-photo-grid">{more}</div>{footer}
        </div>''')
    more_sections = '\n            '.join(sections)
    return f'''<div data-event-gallery>
        <div class="home-event-preview">{''.join(previews)}</div>
        <details class="home-gallery-more">
          <summary>사진 {remaining}장 더 보기</summary>
          <div class="home-gallery-more-content">
            {more_sections}
          </div>
        </details>
      </div>'''

def event_gallery_section():
    featured = [(ASSET_DIR, 5), (FOLDER_ASSET_DIR, 4), (FOLDER_ASSET_DIR, 2)]
    by_key = {photo[:2]: photo for photo in PHOTOS}
    ordered = [by_key[key] for key in featured] + [photo for photo in PHOTOS if photo[:2] not in featured]
    cards=[]
    for directory,i,title,alt in ordered:
        version = '-redacted' if (directory, i) == (FOLDER_ASSET_DIR, 2) else ''
        cards.append(f'''<figure class="event-photo"><a href="{directory}/photo-{i:02}{version}.jpg" data-event-photo data-title="{title}" aria-label="{title} 사진 크게 보기"><img src="{directory}/thumb-{i:02}{version}.jpg" alt="{alt} · 참석자 얼굴 가림 처리" width="720" height="540" loading="lazy" decoding="async"></a><figcaption>{title}</figcaption></figure>''')
    solo_cards, _ = event_photo_grid(SOLO_TRAVELERS_ASSET_DIR, SOLO_TRAVELERS_PHOTOS, [i for i, _t, _a in SOLO_TRAVELERS_PHOTOS], f'메가스팟 건대 1호점 · {SOLO_TRAVELERS_TITLE}')
    preview=''.join(cards[:len(featured)])
    rest=solo_cards+''.join(cards[len(featured):])
    more_count=len(cards)-len(featured)+len(SOLO_TRAVELERS_PHOTOS)
    more=f'<details class="home-gallery-more"><summary>현장 사진 {more_count}장 더 보기</summary><div class="event-photo-grid">{rest}</div></details>' if rest else ''
    return f'''<!-- EVENT_GALLERY_START -->
<section class="section" id="event-gallery" aria-labelledby="home-gallery-title">
  <div class="container">
    <div class="section-head">
      <h2 class="h-l" id="home-gallery-title">호점별 공간 사진</h2>
      <nav class="home-gallery-nav" data-home-gallery-tabs aria-label="사진 호점 선택">
        <a href="#gallery-gundae-1" id="gallery-gundae-1-tab">1호점 사진</a>
        <a href="#gallery-gundae-2" id="gallery-gundae-2-tab">2호점 사진</a>
      </nav>
    </div>

    <section class="home-gallery-venue" id="gallery-gundae-1" aria-labelledby="gallery-gundae-1-title" tabindex="-1">
      <header class="home-gallery-venue-head">
        <h3 class="h-l" id="gallery-gundae-1-title">건대 1호점</h3>
        <p>네트워킹 행사와 만찬, 뷔페 리셉션 등 실제 행사 사진 {len(PHOTOS)+len(SOLO_TRAVELERS_PHOTOS)}장</p>
      </header>
      <div data-event-gallery data-event-caption="메가스팟 건대 1호점 · 실제 행사 현장">
        <div class="home-event-preview">{preview}</div>{more}
        <p class="tiny muted mt-3">참석자 얼굴은 모자이크·흐림 처리했습니다.</p>
      </div>
    </section>

    <section class="home-gallery-venue" id="gallery-gundae-2" aria-labelledby="gallery-gundae-2-title" tabindex="-1">
      <header class="home-gallery-venue-head">
        <h3 class="h-l" id="gallery-gundae-2-title">건대 2호점</h3>
        <p>기업 송년회와 팬미팅 현장, 기본 가구·조명 배치</p>
      </header>
      {home_second_gallery()}
    </section>
  </div>
</section>
<!-- EVENT_GALLERY_END -->'''

def build_home():
    path=ROOT/'index.html';page=path.read_text()
    section=event_gallery_section()
    if '<!-- EVENT_GALLERY_START -->' in page:
        page=re.sub(r'<!-- EVENT_GALLERY_START -->.*?<!-- EVENT_GALLERY_END -->',lambda _:section,page,flags=re.S)
    elif 'id="event-gallery"' in page:
        page=re.sub(r'<section\b[^>]*id="event-gallery"[^>]*>.*?</section>',lambda _:section,page,count=1,flags=re.S)
    else:
        marker='<!-- ===== 활용 장면 ===== -->'
        if marker not in page:raise ValueError('Home-page insertion point missing')
        page=page.replace(marker,section+'\n\n'+marker,1)
    page=re.sub(r'<link rel="stylesheet" href="/assets/css/event-gallery.css\?v=[^"]+">',lambda _:CSS_LINK,page)
    page=re.sub(r'<script src="/assets/js/event-gallery.js\?v=[^"]+"></script>',lambda _:SCRIPT_LINK,page)
    if CSS_LINK not in page:page=page.replace('</head>',CSS_LINK+'\n</head>')
    if SCRIPT_LINK not in page:page=page.replace('</body>',SCRIPT_LINK+'\n</body>')
    path.write_text(page)

def build_venue():
    path=ROOT/'spaces/megaspot-gundae/index.html';page=path.read_text()
    cards=[]
    for i,(title,alt) in enumerate(RECENT_PHOTOS,1):
        cards.append(f'<figure class="event-photo"><a href="{RECENT_ASSET_DIR}/photo-{i:02}.jpg" data-event-photo data-title="{title}" aria-label="{title} 사진 크게 보기"><img src="{RECENT_ASSET_DIR}/thumb-{i:02}.webp" alt="{alt}" width="720" height="540" loading="lazy" decoding="async"></a><figcaption>{title}</figcaption></figure>')
    dinner = [
        f'<figure class="event-photo"><a href="{DINNER_ASSET_DIR}/photo-{i:02}.webp" data-event-photo data-title="{title}" aria-label="{title} 사진 크게 보기"><img src="{DINNER_ASSET_DIR}/thumb-{i:02}.webp" alt="{alt}" width="720" height="540" loading="lazy" decoding="async"></a><figcaption>{title}</figcaption></figure>'
        for i,title,alt in DINNER_PHOTOS
    ]
    featured = (0, 2, 3)
    dinner_preview = ''.join(dinner[i] for i in featured)
    dinner_more = ''.join(card for i,card in enumerate(dinner) if i not in featured)
    awards_year_end = venue_album(
        'AWARDS_YEAR_END', 'awards-year-end-gallery', AWARDS_YEAR_END_TITLE, '행사 현장',
        f'메가스팟 건대 1호 · {AWARDS_YEAR_END_TITLE}', AWARDS_YEAR_END_ASSET_DIR, AWARDS_YEAR_END_PHOTOS, (2, 1, 3),
    )
    solo_travelers = venue_album(
        'SOLO_TRAVELERS', 'solo-travelers-gallery', SOLO_TRAVELERS_TITLE, '행사 현장',
        f'메가스팟 건대 1호 · {SOLO_TRAVELERS_TITLE}', SOLO_TRAVELERS_ASSET_DIR, SOLO_TRAVELERS_PHOTOS, (7, 9, 2),
    )
    year_end = venue_album(
        'COMPANY_YEAR_END', 'company-year-end-gallery', COMPANY_YEAR_END_TITLE, '송년 만찬과 케이터링 세팅',
        f'메가스팟 건대 1호 · {COMPANY_YEAR_END_TITLE}', COMPANY_YEAR_END_ASSET_DIR, COMPANY_YEAR_END_PHOTOS, (1, 3, 4),
    )
    section=f'''<!-- VENUE_EVENT_GALLERY_START -->
<section class="section sec-white sec-line" id="event-gallery">
  <div class="container">
    <div class="section-head"><h2 class="h-l">실제 행사 현장</h2></div>
{solo_travelers}
{awards_year_end}
{year_end}
    <div class="mt-5" data-event-gallery data-event-caption="메가스팟 건대 1호 · 디너 행사">
      <h3 class="h-m">디너 행사 현장</h3>
      <p class="small muted mt-1 mb-3">만찬 테이블, 단체 촬영과 패널 토크 · 사진 {len(dinner)}장</p>
      <div class="event-photo-grid">{dinner_preview}{dinner_more}</div>
    </div>
    <div class="mt-5" data-event-gallery data-event-caption="메가스팟 건대 1호 · 행사 준비">
      <h3 class="h-m">행사 준비 현장</h3>
      <p class="small muted mt-1 mb-3">와인잔을 준비한 테이블부터 대형 스크린과 전체 배치까지 확인하세요.</p>
      <div class="event-photo-grid">{''.join(cards)}</div>
    </div>
  </div>
</section>
<!-- VENUE_EVENT_GALLERY_END -->'''
    if '<!-- VENUE_EVENT_GALLERY_START -->' in page:
        page=re.sub(r'<!-- VENUE_EVENT_GALLERY_START -->.*?<!-- VENUE_EVENT_GALLERY_END -->',lambda _:section,page,flags=re.S)
    else:
        marker='<!-- ===== ② 내부 배치와 동선 ===== -->'
        if marker not in page:raise ValueError('Venue gallery insertion point missing')
        page=page.replace(marker,section+'\n\n'+marker,1)
    if '/assets/css/event-gallery.css?' not in page:page=page.replace('</head>',CSS_LINK+'\n</head>')
    if '/assets/js/event-gallery.js?' not in page:page=page.replace('</body>',SCRIPT_LINK+'\n</body>')
    path.write_text(page)

def build_second_venue():
    path = ROOT / 'spaces/megaspot-gundae-2/index.html'
    page = path.read_text()
    marker = '<!-- FAN_MEETING_GALLERY_START -->'
    if marker in page:
        page = re.sub(r'<!-- FAN_MEETING_GALLERY_START -->.*?<!-- FAN_MEETING_GALLERY_END -->',
                      lambda _: fan_meeting_gallery(), page, flags=re.S)
    else:
        controls_end = 'id="open-all-photos">전체 보기</button>\n    </div>'
        if controls_end not in page:
            raise ValueError('Second venue gallery insertion point missing')
        page = page.replace(controls_end, controls_end + '\n\n' + fan_meeting_gallery(), 1)
    lighting_end = '<!-- FAN_MEETING_GALLERY_END -->'
    if '<!-- TABLE_LIGHTING_GALLERY_START -->' in page:
        page = re.sub(r'<!-- TABLE_LIGHTING_GALLERY_START -->.*?<!-- TABLE_LIGHTING_GALLERY_END -->',
                      lambda _: table_lighting_gallery(), page, flags=re.S)
    else:
        page = page.replace(lighting_end, lighting_end + '\n\n' + table_lighting_gallery(), 1)
    if '<!-- NAVY_LINEN_GALLERY_START -->' in page:
        page = re.sub(r'<!-- NAVY_LINEN_GALLERY_START -->.*?<!-- NAVY_LINEN_GALLERY_END -->',
                      lambda _: navy_linen_gallery(), page, flags=re.S)
    else:
        marker = '<!-- TABLE_LIGHTING_GALLERY_END -->'
        page = page.replace(marker, marker + '\n\n' + navy_linen_gallery(), 1)
    if '<!-- USE_CASE_GALLERY_START -->' in page:
        page = re.sub(r'<!-- USE_CASE_GALLERY_START -->.*?<!-- USE_CASE_GALLERY_END -->',
                      lambda _: use_case_gallery(), page, flags=re.S)
    else:
        marker = '<!-- TABLE_LIGHTING_GALLERY_END -->'
        page = page.replace(marker, marker + '\n\n' + use_case_gallery(), 1)
    if '<!-- BUFFET_RECEPTION_GALLERY_START -->' in page:
        page = re.sub(r'<!-- BUFFET_RECEPTION_GALLERY_START -->.*?<!-- BUFFET_RECEPTION_GALLERY_END -->',
                      lambda _: buffet_reception_gallery(), page, flags=re.S)
    else:
        marker = '<!-- FAN_MEETING_GALLERY_START -->'
        page = page.replace(marker, buffet_reception_gallery() + '\n\n' + marker, 1)
    if '<!-- ASSOCIATION_YEAR_END_GALLERY_START -->' in page:
        page = re.sub(r'<!-- ASSOCIATION_YEAR_END_GALLERY_START -->.*?<!-- ASSOCIATION_YEAR_END_GALLERY_END -->',
                      lambda _: association_year_end_gallery(), page, flags=re.S)
    else:
        marker = '<!-- BUFFET_RECEPTION_GALLERY_START -->'
        page = page.replace(marker, association_year_end_gallery() + '\n\n' + marker, 1)
    if '/assets/css/event-gallery.css?' not in page:
        page = page.replace('</head>', CSS_LINK + '\n</head>')
    if '/assets/js/event-gallery.js?' not in page:
        page = page.replace('</body>', SCRIPT_LINK + '\n</body>')
    path.write_text(page)

if __name__=='__main__':
    build_home()
    build_venue()
    build_second_venue()
