"""Build the published event galleries for the homepage and both venues."""
from hashlib import sha256
from html import escape
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
ASSET_DIR = '/assets/img/events/20261102'
FOLDER_ASSET_DIR = '/assets/img/events/20261102-folder'
RECENT_ASSET_DIR = '/assets/img/events/20261104-wine-setting'
FAN_MEETING_ASSET_DIR = '/assets/img/events/2026-11-fanmeeting'
FAN_MEETING_PHOTOS = [
    (2, '창가 간식 코너', '창가에 설치한 팬미팅 간식 코너'),
    (3, '간식 배식 코너', '간식을 준비하는 배식 코너'),
    (4, '핑거푸드 세팅', '컵에 담은 간식과 핑거푸드 테이블'),
    (5, '포스터와 기념품', '포스터를 붙인 벽과 기념품 테이블'),
    (6, '메가스팟 건대 2호 입구', '메가스팟 2호점 간판과 출입구'),
    (8, '마이크로 전하는 인사', '메가스팟 건대 2호에서 마이크를 든 라키'),
    (10, '팬미팅 포스터', '솔로 데뷔 3주년 팬미팅 안내 포스터'),
    (11, '팬미팅 간식 구성', '테이블에 준비된 김밥과 간식'),
    (12, '풍선으로 꾸민 창가', '창가와 천장에 설치한 노란 풍선 장식'),
    (13, '풍선과 포토존 준비', '창가와 바닥에 풍선으로 준비한 포토존'),
    (14, '객석과 스크린 전경', '객석 옆 중앙 통로와 대형 스크린을 함께 본 전경'),
    (15, '연단과 무대 조명', '연단과 보라색 조명이 켜진 무대 옆 좌석'),
    (16, '객석에서 본 팬미팅', '객석 테이블 너머로 본 팬미팅 진행 모습'),
    (17, '팬미팅 홀 전체', '객석 뒤에서 본 테이블 배치와 메인 홀 전체'),
]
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
FAN_MEETING_SOURCES = [
    ('Kelly · 현장 사진', 'https://x.com/Kelly_Minhyuk/status/2126656694348546198'),
    ('Kelly · 팬미팅 사진', 'https://x.com/Kelly_Minhyuk/status/2126778903700410537'),
    ('Tweety · 현장 사진', 'https://x.com/tweety_R_/status/2126668868458615146'),
]
JCI_YEAR_END_ASSET_DIR = '/assets/img/events/2026-gwangjin-jci-year-end-mosaic'
JCI_YEAR_END_TITLE = '서울광진청년회의소 2026년 이·취임식 및 전역식 겸 송년의 밤'
BUFFET_RECEPTION_ASSET_DIR = '/assets/img/events/gundae-2-buffet'
MISOPE_YEAR_END_ASSET_DIR = '/assets/img/events/2026-misope-year-end-mosaic'
OB_YEAR_END_ASSET_DIR = '/assets/img/events/ob-beer-year-end-redacted-v2'
SHADOWVERSE_ASSET_DIR = '/assets/img/events/2026-shadowverse-viewing-v2'
SHADOWVERSE_TITLE = '섀도우버스 월드 그랑프리 2026 한국 뷰잉파티'
SHADOWVERSE_PHOTOS = [
    (3, '결승 중계를 보는 홀', '대형 스크린과 TV 여러 대로 결승 중계를 보는 참가자들'),
    (4, '무대 이벤트와 경품', 'Korea Viewing Party 화면 앞에서 경품을 들어 보이는 진행자들'),
    (2, '뷰잉파티 사인보드', '벽등 아래 걸린 Korea Viewing Party 사인보드'),
    (1, '대회 키 비주얼 포토월', '섀도우버스 월드 그랑프리 2026 키 비주얼 포토월'),
    (5, '카드 일러스트 전시', '복도 이젤에 세운 섀도우버스 카드 일러스트 보드'),
    (6, '행사 라벨 생수', 'Korea Viewing Party 라벨을 붙인 생수'),
]
HANATOUR_ASSET_DIR = '/assets/img/events/2026-hanatour-mingling-v2'
HANATOUR_TITLE = '하나투어 글로벌 밍글링 타임 서울편'
HANATOUR_PHOTOS = [
    (7, '스크린과 도시별 테이블', 'MERRY MINGLING 화면 앞에 도시 이름 팻말을 올린 긴 테이블'),
    (8, '측면에서 본 메인 홀', '스크린 옆 바 카운터와 도시별 테이블'),
    (2, '행사 전 테이블 세팅', '도시 이름과 번호 팻말을 올린 긴 테이블과 펜던트 조명'),
    (9, '크리스마스 포토존', '흰 트리와 리본 상자, 오로라 풍선으로 꾸민 포토존'),
    (10, '포토존 측면', '오로라 풍선과 반짝이 트리가 놓인 포토존 옆모습'),
    (1, '입구 현수막', '하나투어 글로벌 밍글링 타임 서울 편 현수막'),
    (6, '입구 복도', '겨울 리스로 꾸민 입구 복도와 안쪽 포토존'),
    (5, '겨울 리스 장식', '벽등과 겨울 리스로 꾸민 입구 복도'),
    (3, '항공권 모양 입장권', '접수대에 놓인 항공권 모양 입장권'),
    (4, '매칭 추첨함', '하나투어 로고와 WOMEN·MEN 추첨함'),
]
AIR_YEAR_END_ASSET_DIR = '/assets/img/events/2026-air-yearend'
AIR_YEAR_END_TITLE = '기업 송년회 2026 AIR Year-End Party'
AIR_YEAR_END_PHOTOS = [
    (6, '무대와 메인 홀', '무대 앞 테이블에 모인 송년회 참석자들'),
    (5, '홀 전경', '긴 메인 홀에 줄지어 놓인 테이블'),
    (7, '레크리에이션', '무대 진행에 박수를 치는 참석자들'),
    (8, '테이블 사이', '테이블 사이에 서서 진행을 지켜보는 참석자'),
    (9, '무대 옆 룰렛', '무대 옆 룰렛과 포토월 쪽 테이블'),
    (11, '홀 안쪽까지', '홀 안쪽까지 이어진 좌석'),
    (10, '포토월과 경품 테이블', '은색 커튼 포토월과 경품 추첨 테이블'),
    (1, '준비한 선물', '입구 카운터에 쌓아 둔 선물 상자'),
    (2, '새해 포토존', 'HAPPY NEW YEAR 풍선과 눈사람·산타 풍선 포토존'),
    (3, '포토존 정면', '은색 커튼과 크리스마스 풍선 포토존 정면'),
    (4, '옷걸이 존', '참석자 외투를 거는 행거'),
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

def home_second_gallery():
    sources = ' · '.join(f'<a href="{url}" target="_blank" rel="noopener">{label}</a>'
                         for label, url in FAN_MEETING_SOURCES)
    albums = [
        ('table-lighting-gallery', '기본 가구와 조명 배치',
         TABLE_LIGHTING_ASSET_DIR, TABLE_LIGHTING_PHOTOS, 8,
         '메가스팟 건대 2호 · 기본 가구와 조명 배치', ''),
        ('fan-meeting-gallery', '라키 데뷔 3주년 팬미팅',
         FAN_MEETING_ASSET_DIR, FAN_MEETING_PHOTOS, 17,
         '메가스팟 건대 2호 · 라키 데뷔 3주년 팬미팅',
         f'<p class="event-photo-sources tiny muted mt-3">X 게시물 사진 출처 · {sources}</p>'),
        ('air-year-end-gallery', AIR_YEAR_END_TITLE,
         AIR_YEAR_END_ASSET_DIR, AIR_YEAR_END_PHOTOS, 6,
         f'메가스팟 건대 2호 · {AIR_YEAR_END_TITLE}', ''),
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
    hana_cards, _ = event_photo_grid(HANATOUR_ASSET_DIR, HANATOUR_PHOTOS, [i for i, _t, _a in HANATOUR_PHOTOS], f'메가스팟 건대 1호점 · {HANATOUR_TITLE}')
    preview=''.join(cards[:len(featured)])
    sv_cards, _ = event_photo_grid(SHADOWVERSE_ASSET_DIR, SHADOWVERSE_PHOTOS, [i for i, _t, _a in SHADOWVERSE_PHOTOS], f'메가스팟 건대 1호점 · {SHADOWVERSE_TITLE}')
    rest=hana_cards+sv_cards+''.join(cards[len(featured):])
    more_count=len(cards)-len(featured)+len(HANATOUR_PHOTOS)+len(SHADOWVERSE_PHOTOS)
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
        <p>하나투어 밍글링 타임, 섀도우버스 뷰잉파티, 만찬과 뷔페 리셉션 등 실제 행사 사진 {len(PHOTOS)+len(HANATOUR_PHOTOS)+len(SHADOWVERSE_PHOTOS)}장</p>
      </header>
      <div data-event-gallery data-event-caption="메가스팟 건대 1호점 · 실제 행사 현장">
        <div class="home-event-preview">{preview}</div>{more}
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

# 공간 상세의 행사 사진 — 호점마다 서로 다른 장면 6장만 둡니다 (2027-01-02)
# (폴더, 번호, 화면에 적는 쓰임새, 크게 볼 때 나오는 행사 이름, 사진 설명)
VENUE_PICKS = {
    'megaspot-gundae': {
        'label': '건대 1호', 'hall': 'g1',
        'photos': [
            (HANATOUR_ASSET_DIR, 7, '네트워킹 모임', HANATOUR_TITLE, 'MERRY MINGLING 화면 앞에 도시 이름 팻말을 올린 긴 테이블'),
            (SHADOWVERSE_ASSET_DIR, 3, '뷰잉파티', f'{SHADOWVERSE_TITLE} · 사진 Cygames Korea', '대형 스크린과 TV 여러 대로 결승 중계를 보는 참가자들'),
            (MISOPE_YEAR_END_ASSET_DIR, 2, '기업 송년회', '미소페 2026년 송년의밤', '연말 시상식 화면과 크리스마스 테이블에 둘러앉은 참석자들'),
            (OB_YEAR_END_ASSET_DIR, 1, '연회 만찬', '2026 IH Year-End Party', '대형 스크린을 중심으로 긴 테이블에 참석자들이 둘러앉은 메인 홀'),
            (OB_YEAR_END_ASSET_DIR, 3, '뷔페 세팅', '2026 IH Year-End Party', '창가를 따라 꽃 장식과 음료를 놓은 뷔페 테이블'),
            (RECENT_ASSET_DIR, 2, '발표·설명회', '행사 준비 현장', '대형 빔프로젝터 스크린과 행사 준비 공간'),
        ],
        'sources': '뷰잉파티 사진 출처 · Cygames Korea',
    },
    'megaspot-gundae-2': {
        'label': '건대 2호', 'hall': 'g2',
        'photos': [
            (JCI_YEAR_END_ASSET_DIR, 4, '이·취임식', JCI_YEAR_END_TITLE, '2027년 회장단 이·취임식 현수막 아래 무대와 강연대, 무대까지 이어진 레드카펫'),
            (BUFFET_RECEPTION_ASSET_DIR, 1, '뷔페 리셉션', '뷔페 리셉션', '건대 2호점 창가에 길게 차린 뷔페와 네이비 연회 좌석'),
            (FAN_MEETING_ASSET_DIR, 17, '팬미팅', '라키 데뷔 3주년 팬미팅', '객석 뒤에서 본 테이블 배치와 메인 홀 전체'),
            (AIR_YEAR_END_ASSET_DIR, 5, '기업 송년회', AIR_YEAR_END_TITLE, '긴 메인 홀에 줄지어 놓인 테이블'),
            (JCI_YEAR_END_ASSET_DIR, 3, '연회 만찬', JCI_YEAR_END_TITLE, '이·취임식 스크린 옆 원형 테이블에서 식사하며 대화하는 참석자들'),
            (AIR_YEAR_END_ASSET_DIR, 2, '포토존', AIR_YEAR_END_TITLE, 'HAPPY NEW YEAR 풍선과 눈사람·산타 풍선 포토존'),
        ],
        'sources': '팬미팅 사진 출처 · ' + ' · '.join(
            f'<a href="{url}" target="_blank" rel="noopener">X {label}</a>' for label, url in FAN_MEETING_SOURCES),
    },
}


def venue_picks_section(space):
    v = VENUE_PICKS[space]
    cards = []
    for directory, i, title, event, alt in v['photos']:
        ext = 'jpg' if directory == RECENT_ASSET_DIR else 'webp'
        cards.append(f'''      <figure class="event-photo"><a href="{directory}/photo-{i:02}.{ext}" data-event-photo data-event-caption="{escape(f'메가스팟 {v["label"]} · {event}')}" data-title="{title}" aria-label="{title} 사진 크게 보기"><img src="{directory}/thumb-{i:02}.webp" alt="{escape(alt)}" width="720" height="540" loading="lazy" decoding="async"></a><figcaption>{title}</figcaption></figure>''')
    photos = '\n'.join(cards)
    return f'''<!-- VENUE_EVENT_GALLERY_START -->
<section class="section sec-white sec-line" id="event-gallery" aria-labelledby="event-gallery-title">
  <div class="container">
    <div class="section-head"><h2 class="h-l" id="event-gallery-title">실제 행사 현장</h2></div>
    <div class="venue-event-picks" data-event-gallery>
{photos}
    </div>
    <p class="mt-3"><a class="read-more" href="/events/?hall={v["hall"]}">{v["label"]}점 행사 사례 더 보기 →</a></p>
    <p class="event-photo-sources tiny muted mt-1">{v["sources"]}</p>
  </div>
</section>
<!-- VENUE_EVENT_GALLERY_END -->'''


def build_venue(space):
    path = ROOT / f'spaces/{space}/index.html'
    page = path.read_text()
    page, count = re.subn(r'<!-- VENUE_EVENT_GALLERY_START -->.*?<!-- VENUE_EVENT_GALLERY_END -->',
                          lambda _: venue_picks_section(space), page, flags=re.S)
    if count != 1:
        raise ValueError(f'{space}: venue gallery markers missing')
    page = re.sub(r'<link rel="stylesheet" href="/assets/css/event-gallery\.css\?v=[0-9a-f]+">', CSS_LINK, page)
    path.write_text(page)

if __name__=='__main__':
    # 첫 화면의 2호점 사진은 2026-12-24 에 손으로 다시 골랐고 이 도구에는 반영되지 않았습니다.
    # build_home() 을 돌리면 그 구성이 예전으로 돌아가므로 기본 실행에서는 공간 상세만 만듭니다.
    for space in VENUE_PICKS:
        build_venue(space)
