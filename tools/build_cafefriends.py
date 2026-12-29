"""Build the active reception page from the current supplier catalog.
The historical catalog in reception_data.py is retained for saved quotations only.
"""
from pathlib import Path
from html import escape as e
import json,re
ROOT=Path(__file__).resolve().parents[1]
DATA=json.loads((ROOT/'tools/cafefriends_catalog.json').read_text())
V=DATA['version'];IMG='/assets/img/reception/cafefriends/'
def photo(filename,alt,lazy=True):
 return f'<img src="{IMG+filename}" alt="{e(alt)}" width="960" height="640" '+('loading="lazy" decoding="async"' if lazy else 'fetchpriority="high"')+'>'
def head(eyebrow,title,desc=''):
 return f'<div class="section-head"><div class="eyebrow">{eyebrow}</div><h2 class="h-l">{title}</h2>'+ (f'<p class="lead">{desc}</p>' if desc else '')+'</div>'
def recent_event_gallery(event_dir):
    video_path = '/assets/video/reception/20261212-table-setup.mp4'
    photos = [
        ('wide', '연말 케이터링 테이블 전경', '꽃 장식과 조명을 곁들인 연말 행사 케이터링 테이블', 900, 1800, 1014),
        ('detail', '핑거푸드와 테이블 장식', '과일과 한입 요리, 촛불이 놓인 테이블', 480, 1014, 1800),
    ]
    gallery = '<div class="photo-car-box"><div class="photo-car one" role="group" aria-label="연말 케이터링 현장">'
    for filename, title, description, thumb, width, height in photos:
        path = f'{event_dir}20261212-table-{filename}'
        gallery += f"""
<figure>
  <a href="{path}.webp" data-field-photo data-title="{e(title)}" data-caption="{e(description)}" aria-label="{e(title)} 사진 크게 보기">
    <img src="{path}-{thumb}.webp" srcset="{path}-{thumb}.webp {thumb}w, {path}.webp {width}w"
      sizes="auto, calc(100vw - 40px)" alt="{e(description)}" width="{width}" height="{height}" loading="lazy" decoding="async">
  </a>
  <figcaption>{e(title)}</figcaption>
</figure>"""
    # 영상을 먼저, 넓게 보여 주고 사진은 옆에서 넘깁니다
    return f"""<div class="photo-duo rev">
<figure class="photo-video">
  <video controls playsinline muted preload="none" width="1280" height="720"
    poster="{event_dir}20261212-table-setup-poster.webp" aria-labelledby="cf-recent-video-caption">
    <source src="{video_path}" type="video/mp4">
    <a href="{video_path}">연말 케이터링 현장 영상 열기</a>
  </video>
  <figcaption id="cf-recent-video-caption">연말 테이블 세팅 영상</figcaption>
</figure>
""" + gallery + """
</div></div>
</div>
"""

def event_gallery():
 event_dir='/assets/img/reception/events/'
 video_path='/assets/video/reception/20261207-event-highlight.mp4'
 event_photos=[
  ('20261207-event-1-toneup','행사 케이터링 전경','긴 테이블에 차린 핑거푸드와 컵 음료','행사 공간에 길게 놓인 테이블과 음식, 테이블 주변 참석자'),
  ('20261207-event-2-retouched','꽃 장식과 샌드위치 세팅','꽃 장식 사이로 배치한 샌드위치와 한입 메뉴','꽃 장식과 샌드위치가 놓인 테이블'),
  ('20261207-event-3-toneup','샌드위치와 핑거푸드','바구니에 담은 샌드위치와 접시에 담은 한입 요리','샌드위치 바구니 너머로 보이는 한입 요리 접시와 음료')
 ]
 gallery='<section class="section sec-white sec-line" id="gallery"><div class="container">'
 gallery+=head('Catering in real spaces','케이터링 현장 사례','실제 행사에서 준비한 메뉴와 테이블 세팅을 사진과 영상으로 확인해 보세요.')
 gallery+=recent_event_gallery(event_dir)
 gallery+='<div class="photo-duo"><div class="photo-car-box"><div class="photo-car one" role="group" aria-label="실제 행사 사진">'
 for i,(filename,title,detail,alt) in enumerate(event_photos,1):
  path=event_dir+filename
  caption_id=f'cf-event-photo-detail-{i}'
  show_full_on_desktop=i in (1,3)
  responsive=(
   f' srcset="{path}-thumb.webp 960w, {path}.webp 1280w" sizes="auto, calc(100vw - 40px)"'
   if show_full_on_desktop else ''
  )
  image=(f'<img src="{path}-thumb.webp"{responsive} alt="{e(alt)}" width="960" height="720" '
         'loading="lazy" decoding="async">')
  if show_full_on_desktop:
   image=f'<picture><source media="(min-width: 720px)" srcset="{path}.webp">{image}</picture>'
  gallery+=(f'<figure><a href="{path}.webp" data-field-photo data-title="{e(title)}" data-caption="{e(detail)}" '
            f'aria-label="{e(title)} 사진 크게 보기" aria-describedby="{caption_id}">{image}</a>'
            f'<figcaption><strong>{e(title)}</strong><span id="{caption_id}">{e(detail)}</span></figcaption></figure>')
 gallery+='</div></div>'
 gallery+=f'''
<figure class="photo-video tall">
  <video controls playsinline muted preload="none" width="720" height="1280" poster="{event_dir}20261207-event-video-poster.webp" aria-labelledby="cf-gallery-video-caption">
    <source src="{video_path}" type="video/mp4">
    <a href="{video_path}">케이터링 현장 영상 열기</a>
  </video>
  <figcaption id="cf-gallery-video-caption">테이블 세팅 현장 영상</figcaption>
</figure>
</div>
'''
 gallery+='<div class="cf-gallery-partner"><h3 id="cf-gallery-partner-title" class="h-s">협력사 현장 사례</h3><p class="small muted">메뉴와 세팅 범위는 행사 공간과 예산에 맞춰 상담합니다.</p>'
 gallery+='<div class="photo-car" role="group" aria-labelledby="cf-gallery-partner-title">'
 for filename,label in [('field-80.jpg','꽃과 기물을 활용한 테이블 연출'),('field-65.jpg','긴 테이블에 준비한 핑거푸드'),('field-76.jpg','공간 분위기에 맞춘 케이터링'),('field-75.jpg','박스형 메뉴와 다과 진열'),('field-78.jpg','개별 다과와 샌드위치 구성')]:
  gallery+=f'<figure><a href="{IMG+filename}" data-field-photo data-title="{e(label)}">{photo(filename.replace(".jpg",".webp"),label+" 협력사 현장 사례")}</a><figcaption>{e(label)}</figcaption></figure>'
 return gallery+'</div></div></div></section>'
def value_package():
    photos = {
        "cf-value-10000": '''
      <figure class="cf-gallery cf-value-option-photo" id="sandwich-set-12000">
        <a class="cf-value-photo-frame" href="/assets/img/reception/events/20261209-sandwich-12000-overview.webp" data-field-photo
          data-title="샌드위치·컵과일 세트 전경" data-caption="샌드위치 · 컵과일 · 커피 또는 과일 주스"
          aria-label="샌드위치·컵과일 세트 전경 사진 크게 보기">
          <img src="/assets/img/reception/events/20261209-sandwich-12000-overview-1000.webp"
            srcset="/assets/img/reception/events/20261209-sandwich-12000-overview-1000.webp 1000w, /assets/img/reception/events/20261209-sandwich-12000-overview.webp 2022w"
            sizes="auto, (min-width: 900px) 365px, calc(100vw - 90px)"
            alt="커피와 주스 디스펜서 옆에 컵과일과 샌드위치를 진열한 테이블"
            width="1000" height="385" loading="lazy" decoding="async">
        </a>
        <figcaption>
          <span>샌드위치·컵과일 세트</span>
          <a href="/assets/img/reception/events/20261209-sandwich-12000-closeup.webp" data-field-photo
            data-title="샌드위치·컵과일 세트 상세" data-caption="개별 포장한 샌드위치와 컵과일"
            aria-label="샌드위치·컵과일 세트 상세 사진 크게 보기">상세 사진</a>
        </figcaption>
      </figure>''',
        "cf-value-15000": '''
      <figure class="cf-gallery cf-value-option-photo" id="sandwich-set">
        <a class="cf-value-photo-frame" href="/assets/img/reception/events/20261209-sandwich-set.webp" data-field-photo
          data-title="샌드위치 세트" data-caption="샌드위치, 컵과일, 쿠키와 음료를 진열한 모습"
          aria-label="샌드위치 세트 사진 크게 보기">
          <img src="/assets/img/reception/events/20261209-sandwich-set-1080.webp"
            srcset="/assets/img/reception/events/20261209-sandwich-set-1080.webp 1080w, /assets/img/reception/events/20261209-sandwich-set.webp 2172w"
            sizes="auto, (min-width: 900px) 365px, calc(100vw - 90px)"
            alt="테이블에 진열한 병 음료, 개별 포장한 쿠키 3종, 컵과일과 샌드위치"
            width="1080" height="360" loading="lazy" decoding="async">
        </a>
        <figcaption>샌드위치 세트</figcaption>
      </figure>''',
        "cf-value-20000": '''
      <figure class="cf-gallery cf-value-option-photo cf-value-reference-photo">
        <a class="cf-value-photo-frame" href="/assets/img/reception/cafefriends/croissant-sandwich-reference.webp"
          data-reception-photo-dialog aria-haspopup="dialog" aria-controls="cf-reference-photo"
          aria-label="크로아상 샌드위치 참고 사진 크게 보기">
          <img src="/assets/img/reception/cafefriends/croissant-sandwich-reference.webp"
            alt="검은 접시에 담긴 크로아상 샌드위치 세 개"
            width="1063" height="591" loading="lazy" decoding="async">
        </a>
        <dialog class="cf-reference-dialog" id="cf-reference-photo" aria-labelledby="cf-reference-photo-title">
          <form method="dialog">
            <strong id="cf-reference-photo-title">크로아상 샌드위치 참고 사진</strong>
            <button type="submit" autofocus aria-label="닫기">×</button>
          </form>
          <img src="/assets/img/reception/cafefriends/croissant-sandwich-reference.webp"
            alt="검은 접시에 담긴 크로아상 샌드위치 세 개"
            width="1063" height="591" loading="lazy" decoding="async">
          <p>
            <a href="https://commons.wikimedia.org/wiki/File:Croissant_sandwiches_(8691108157).jpg" target="_blank" rel="noopener">Croissant sandwiches · Cafeterías Nebraska</a>
            · <a href="https://creativecommons.org/licenses/by/2.0/" target="_blank" rel="noopener">CC BY 2.0</a> · 목록에서는 사진 일부가 잘려 표시됩니다
          </p>
        </dialog>
        <figcaption>샌드위치 참고 사진</figcaption>
      </figure>''',
    }
    section = '''<article class="cf-value-package" id="course-value">
  <div class="cf-value-heading">
    <div><p class="eyebrow">Simple &amp; flexible</p><h3>실속 구성</h3></div>
    <p>가벼운 회의 다과부터 핑거푸드까지, 세 가지 가격대를 한눈에 비교해 보세요.</p>
  </div>
  <div class="cf-value-options">'''
    for course in DATA['offerings']:
        if course.get('group') != 'value':
            continue
        course_id = e(course['id'])
        menus = ''.join(f'<li>{e(menu)}</li>' for menu in course['menus'])
        section += f'''
    <div class="cf-value-option" id="course-{course_id}">{photos.get(course['id'], '')}
      <h4>{e(course['name'])}</h4>
      <p class="cf-package-price" data-cf-price="{course_id}">1인 {course['price']:,}원 · 부가세 별도</p>
      <p>{e(course['intro'])}</p>
      <ul class="cf-course-menu">{menus}</ul>
      <a class="btn btn-light btn-sm" href="#calc" data-reception-course="{course_id}">이 가격대로 계산 →</a>
    </div>'''
    return section + '''
  </div>
  <p class="cf-reference-note">메뉴와 제공량은 계절과 요청에 따라 조정할 수 있습니다. 테이블 출장세팅비 또는 박스 배송비와 부가세는 별도입니다.</p>
  <figure class="cf-gallery cf-value-cookie" id="cookie-set-10000">
    <a class="cf-value-photo-frame" href="/assets/img/reception/events/20261209-cookie-10000-overview.webp" data-field-photo
      data-title="쿠키 다과 코스 전경" data-caption="쿠키 9종 · 음료 또는 커피 · 1인 10,000원 (부가세 별도)"
      aria-label="쿠키 다과 코스 사진 3장 크게 보기">
      <img src="/assets/img/reception/events/20261209-cookie-10000-overview-1000.webp"
        alt="커피 디스펜서와 바구니에 담은 여러 종류의 쿠키를 나란히 놓은 다과 테이블"
        width="1000" height="385" loading="lazy" decoding="async">
    </a>
    <div hidden>
      <a href="/assets/img/reception/events/20261209-cookie-10000-side.webp" data-field-photo
        data-title="쿠키 다과 코스 테이블 세팅" data-caption="커피 디스펜서와 종이컵 옆으로 쿠키 바구니가 놓인 다과 테이블">쿠키 다과 테이블 사진</a>
      <a href="/assets/img/reception/events/20261209-cookie-10000-detail.webp" data-field-photo
        data-title="쿠키 다과 코스 상세" data-caption="바구니마다 종류별로 나누어 진열한 쿠키">쿠키 상세 사진</a>
    </div>
    <figcaption>
      <div><h4>쿠키 다과 코스</h4><span>쿠키 9종 · 음료 또는 커피</span></div>
      <div class="cf-value-cookie-price"><b>1인 10,000원</b><small>부가세 별도</small></div>
    </figcaption>
  </figure>
</article>'''

def build_web():
 p=ROOT/'reception/index.html';html=p.read_text();title='메가스팟 출장 케이터링 | 테이블 세팅·박스·다과·도시락';desc='행사에 맞는 다섯 가지 제공 방식과 식사·샌드위치·핑거푸드·디저트·떡·한과·음료 메뉴. 희망 구성과 인원·메뉴를 골라 메가스팟에 상담하세요.'
 html=re.sub(r'<title>.*?</title>',f'<title>{title}</title>',html)
 html=re.sub(r'(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*',lambda m:m[1]+desc,html)
 html=re.sub(r'(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*',lambda m:m[1]+title,html)
 html=html.replace('https://megaspot.kr/assets/img/reception/hero.jpg','https://megaspot.kr'+IMG+'field-80.jpg')
 schema={'@context':'https://schema.org','@type':'Service','name':'메가스팟 출장 케이터링','url':'https://megaspot.kr/reception/','description':desc,'image':'https://megaspot.kr'+IMG+'field-80.jpg','provider':{'@type':'Organization','name':'메가스팟','url':'https://megaspot.kr/'}}
 html=re.sub(r'<script type="application/ld\+json">.*?</script>','<script type="application/ld+json">'+json.dumps(schema,ensure_ascii=False)+'</script>',html,flags=re.S)
 main='''<main id="main" data-reception-provider="cafefriends">
<section class="page-hero cf-hero"><div class="container"><div class="crumbs"><a href="/">홈</a><span>/</span><span>출장 케이터링</span></div><div class="reception-hero mt-3"><div><div class="eyebrow">Megaspot Catering</div><h1 class="h-xl">도시락·핑거푸드·현장 테이블 세팅</h1><p class="lead">회의 다과부터 개별 도시락과 현장 핑거푸드까지, 행사에 맞춰 구성을 상담합니다.</p><div class="cf-facts"><span><b>5가지</b><small>제공 방식</small></span><span><b>30가지</b><small>참고 메뉴</small></span></div><div class="row mt-3"><a class="btn btn-primary" href="#calc">우리 행사 구성하기 →</a><a class="btn btn-light" href="/assets/docs/megaspot-reception-guide.pdf?v=VERSION" target="_blank" rel="noopener">소개서 PDF ↗</a></div><p class="tiny muted mt-2">메뉴·출장·세팅비는 부가세 별도이며 최종 공급가액에 부가세 10%를 더합니다. 공간 대관료는 별도입니다.</p></div><figure>HERO<figcaption>카페프렌즈 제공 현장 사례 · 장식·기물·제공 범위는 행사별 상담</figcaption></figure></div><nav class="reception-jump" aria-label="케이터링 페이지 목차"><a href="#formats">제공 방식</a><a href="#packages">행사별 추천</a><a href="#calc">구성·견적 상담</a><a href="#catalog">메뉴 선택</a><a href="#gallery">현장 사례</a><a href="#faq">주문 안내</a></nav></div></section>
'''.replace('HERO',photo('field-80.jpg','꽃과 기물에 핑거푸드를 배치한 협력사 케이터링 테이블',False))
 main+='<section class="section sec-white sec-line" id="formats"><div class="container">'+head('Choose your style','어떤 방식으로 준비할까요?','현장 연출부터 개별 포장까지, 행사에 맞는 방식을 선택하세요.')+'<div class="cf-formats">'
 for i,f in enumerate(DATA['formats'],1):
  main+=f'<article class="cf-format"><figure>{photo(f["image"],f["caption"])}<figcaption>{e(f["caption"])}</figcaption></figure><div class="cf-format-body"><div class="eyebrow">0{i} / {e(f["tag"])}</div><h3>{e(f["name"])}</h3><p>{e(f["intro"])}</p><p class="tiny muted">{e(f["check"])}</p><a class="btn btn-light btn-sm" href="#calc" data-reception-format="{f["id"]}">이 방식 선택 →</a></div></article>'
 main+='</div></div></section><section class="section sec-line" id="packages"><div class="container">'+head('Made for your event','고르기 어려울 때, 이 메뉴를 참고하세요','테이블 세팅·박스 케이터링의 1인 가격대별 참고 메뉴입니다. 예산과 취향을 알려 주시면 메뉴를 함께 조정합니다.')
 main+=value_package()+'<div class="cf-packages">'
 for co in [c for c in DATA['offerings'] if c['id']!='cf-custom' and c.get('group')!='value']:
  main+=f'<article class="cf-package" id="course-{co["id"]}">{photo(co["image"],co["name"]+" 메뉴 참고 사진")}<div><p class="tiny muted">{e(co["tag"])}</p><h3>{e(co["name"])}</h3><p>{e(co["intro"])}</p><ul class="cf-course-menu">{''.join('<li>'+e(m)+'</li>' for m in co['menus'])}</ul><p class="cf-reference-note">1인 가격대별 참고 메뉴이며 고정 구성은 아닙니다. 계절과 요청에 따라 변경 가능합니다.</p><p class="cf-package-price" data-cf-price="{co["id"]}">1인 {co['price']:,}원 · 부가세 별도</p><a class="btn btn-light btn-sm" href="#calc" data-reception-course="{co["id"]}">이 가격대로 계산 →</a></div></article>'
 main+='</div></div></section><section class="section sec-white sec-line" id="calc"><div class="container">'+head('Plan your catering','우리 행사에 맞게 구성해 보세요','제공 방식·행사 인원·희망 메뉴를 남겨 주세요. 정해지지 않은 부분은 상담에서 함께 결정합니다.')
 fmt=''.join(f'<option value="{f["id"]}">{e(f["name"])}</option>' for f in DATA['formats'])
 courses=''.join(f'<option value="{co["id"]}"'+(' selected' if co['id']=='cf-classic' else '')+'>'+e(co['name'])+'</option>' for co in DATA['offerings'])
 main+=f'''<div id="reception-calc" class="cc-grid cf-calc"><form class="cc-form card" id="cf-form"><div class="cc-step"><label class="cc-step-h" for="reception-format"><span>1</span>제공 방식</label><select class="input" id="reception-format" name="reception_format"><option value="">상담 후 결정</option>{fmt}</select></div><div class="cc-step"><label class="cc-step-h" for="reception-course"><span>2</span><strong id="reception-choice-label">희망 구성 · 참고 코스</strong></label><select class="input" id="reception-course" name="reception_course">{courses}</select><p class="tiny muted mt-2" id="reception-choice-hint">테이블·박스는 참고 코스를, 다과·도시락은 1인 예산을 선택합니다.</p></div><div class="cc-step"><label class="cc-step-h" for="reception-people"><span>3</span>케이터링 인원</label><div class="cc-people"><input class="input" id="reception-people" name="reception_people" type="number" min="1" max="100000" step="1" inputmode="numeric" value="50"><span>명</span></div><div class="pick cc-quick">'''+''.join(f'<button type="button" data-reception-people="{n}" aria-pressed="'+str(n==50).lower()+f'">{n}명</button>' for n in [30,50,80,100,150,200])+'''</div></div><div class="cc-step" id="reception-budget-group"><label class="cc-step-h" for="reception-budget"><span>4</span>희망 1인 예산 <small>선택</small></label><input class="input" id="reception-budget" name="reception_budget" type="number" min="1" max="10000000" step="1" inputmode="numeric" placeholder="예: 30000"><p class="tiny muted mt-2">상담 참고용 예산입니다. 확정 판매가나 결제 금액으로 합산하지 않습니다.</p></div><div class="cc-step"><div class="f"><label for="reception-meal-time">식사 시작 시간 <small class="muted">(필수)</small></label><select class="select" id="reception-meal-time" name="reception_meal_time" required><option value="">시작 시간 선택</option></select></div></div><div class="f mt-2"><label for="reception-note">추가 요청 <small>선택</small></label><textarea class="textarea" id="reception-note" name="reception_note" maxlength="500" placeholder="예: 식사가 필요해요, 알레르기, 희망 세팅 위치"></textarea></div></form><div class="cc-result card" data-reception-result aria-live="polite"><div class="cc-total"><span>선택한 구성</span><b>상담 후 견적</b></div><p>원하는 방식과 인원을 선택해 주세요. 미확정 금액은 합계에 포함하지 않습니다.</p><a class="btn btn-primary cc-go" href="#reception-calc">케이터링 상담하기 →</a></div></div></div></section>'''
 main+='<section class="section sec-line" id="catalog"><div class="container">'+head('Explore the menu','우리 행사에 담고 싶은 메뉴','메뉴를 하나씩 고르지 않아도 됩니다. 참고 메뉴를 둘러보거나, 원하는 메뉴만 선택적으로 희망 목록에 담아 주세요.')+'<p class="reception-note mb-3">'+e(DATA['menuNote'])+' 개별 메뉴와 음료 가격도 부가세 별도이며, 최종 견적에서 출장·세팅비와 함께 확인합니다.</p><div class="cf-filters" role="group" aria-label="메뉴 분류"><button type="button" data-menu-filter="all" aria-pressed="true">전체</button>'+''.join(f'<button type="button" data-menu-filter="{c["id"]}" aria-pressed="false">{e(c["name"])}</button>' for c in DATA['categories'])+'</div><p class="small" data-menu-count aria-live="polite">대표 메뉴 30종</p><div class="reception-catalog cf-catalog">'
 for item in DATA['items']:
  main+=f'<article class="reception-item" data-menu-card="{item["id"]}" data-category="{item["category"]}">{photo(item["image"].split("/")[-1],item["name"]+" 메뉴 참고 사진")}<div><h3>{e(item["name"])}</h3><p>제공량·가격 상담</p><button class="btn btn-light btn-sm" type="button" data-menu-pick="{item["id"]}" aria-pressed="false">희망 메뉴에 담기</button></div></article>'
 main+='</div><div class="cf-catalog-actions"><button class="btn btn-light" type="button" data-menu-more>메뉴 더 보기</button><a class="btn btn-primary" href="#calc">선택한 메뉴로 상담하기 ↑</a></div><p class="tiny muted mt-3">사진: 카페프렌즈 제공 메뉴 참고 이미지. 사진 속 식기·장식·음료는 기본 포함 항목을 뜻하지 않습니다.</p></div></section>'
 main+=event_gallery()
 main+='<section class="section sec-line" id="process"><div class="container">'+head('How it works','문의부터 행사 준비까지')+'<ol class="steps">'+''.join(f'<li class="step"><div class="n">{i}</div><h4>{a}</h4><p>{b}</p></li>' for i,(a,b) in enumerate([('일정·구성 문의','날짜·장소·시간·인원과 희망 방식을 알려 주세요.'),('메뉴·제공량 상담','희망 메뉴·알레르기·예산과 포장을 함께 확인합니다.'),('최종 견적','메뉴 금액·출장·세팅비·부가세와 포함 범위를 안내합니다.'),('주문 확정','최종 수량·준비 일정·변경·취소 조건을 확인합니다.'),('행사 준비','협의한 시간에 준비하며 세팅·철수 시간을 함께 반영합니다.')],1))+'</ol></div></section>'
 faq=[('얼마부터 주문할 수 있나요?','최소 주문 인원·수량과 준비 기간은 메뉴와 제공 방식, 행사 일정에 따라 상담 후 안내합니다. 정해진 가격이 없는 구성은 상담 후 견적이며 무료가 아닙니다.'),('사진 속 메뉴와 세팅이 그대로 제공되나요?','사진은 실제 행사와 협력사의 메뉴·세팅 사례입니다. 실제 메뉴·제공량·포장·꽃·식기·기물·현장 인력과 세팅·철수 범위는 최종 견적에서 확인합니다.'),('메뉴를 바꿀 수 있나요?',DATA['menuNote']+' 알레르기와 식이 제한은 상담 때 미리 알려 주세요.'),('부가세와 출장·세팅비는 어떻게 계산하나요?','코스 1인 판매가 × 인원에 아래 제공 방식별 출장세팅비 또는 배송비를 더한 뒤 부가세 10%를 추가합니다. 테이블 세팅은 30명 이하부터 구간별 적용하며 50명 단위로 증가합니다. 박스·다과·도시락은 인원수와 관계없이 배송 1건 비용을 적용합니다. 공간 대관료는 별도입니다.'),('배송·세팅·수거가 모두 포함되나요?','제공 방식과 장소에 따라 다릅니다. 배송 방식·주차·반입 동선·배치·기물 대여·현장 운영·철수 여부와 비용을 최종 견적에 표시합니다.'),('출장뷔페·칵테일도 함께 문의할 수 있나요?','든든한 식사는 출장뷔페, 현장 제조 음료는 출장 칵테일로 함께 상담할 수 있습니다. 케이터링 음료·주류·집기와 별도 서비스가 중복 주문되지 않도록 최종 구성을 확인합니다.')]
 fee=lambda key,value:'<span data-cf-fee="'+key+'">'+f'{value:,}원'+'</span>'
 table=''.join('<tr><td>'+b['label']+'</td><td class="r">'+fee('fee.cf-table.'+str(b['upto']),b['price'])+'</td></tr>' for b in DATA['feesByFormat']['table'])
 delivery=''.join('<tr><td>'+f['name']+'</td><td class="r">'+fee('fee.cf-'+f['id']+'.300',30000)+'</td></tr>' for f in DATA['formats'] if f['id']!='table')
 main+='<section class="section sec-line" id="fees"><div class="container">'+head('Delivery & setup','배송비와 출장세팅비','아래 금액은 부가세 별도입니다. 세트 메뉴 금액에 제공 방식별 비용을 더해 계산합니다.')+'<div class="grid grid-2"><div class="card"><h3>테이블 출장세팅비</h3><table class="est-lines"><thead><tr><th>케이터링 인원</th><th class="r">1건 비용</th></tr></thead><tbody>'+table+'</tbody></table><p class="small mt-2">300명 초과는 50명 단위마다 '+fee('fee.cf-table.step50',50000)+' 추가 (초과 인원은 다음 구간 적용).</p></div><div class="card"><h3>박스·다과·도시락 배송비</h3><table class="est-lines"><thead><tr><th>제공 방식</th><th class="r">배송 1건</th></tr></thead><tbody>'+delivery+'</tbody></table><p class="small mt-2">인원수와 관계없이 적용합니다. 현장 테이블 세팅 방식은 출장세팅비를 적용하며 배송비를 중복 가산하지 않습니다.</p><p class="small mt-2">최소 주문·준비 기간과 포장·기물·장식·철수 포함 범위는 최종 견적에서 확인합니다.</p></div></div></div></section>'
 main+='<section class="section sec-white sec-line" id="faq"><div class="container">'+head('Before you order','주문 전, 확인해 주세요')+'<div class="faq">'+''.join(f'<details><summary>{a}</summary><div class="body">{e(b)}</div></details>' for a,b in faq)+'</div></div></section>'
 main+='''<section class="section"><div class="container"><div class="reception-cta"><div class="eyebrow">Plan your event</div><h2 class="h-l mt-1">행사에 맞는 케이터링을 상담하세요</h2><p class="mt-2">행사 일정과 원하는 구성을 알려 주세요. 제공 가능 여부와 최종 금액을 함께 안내합니다.</p><div class="row mt-3"><a class="btn btn-primary" href="#calc">우리 행사 구성하기 ↑</a><a class="btn btn-light" href="tel:01085401886">케이터링 전화 상담</a><a class="btn btn-kakao" href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener">카카오톡 문의</a><a class="btn btn-light" href="/assets/docs/megaspot-reception-guide.pdf?v=VERSION" target="_blank" rel="noopener">소개서 PDF ↗</a></div></div><div class="grid grid-2 reception-services mt-3"><a href="/catering/"><b>든든한 식사가 필요하다면 →</b><span class="small muted">출장뷔페 · 바베큐 · 생맥주</span></a><a href="/cocktail/"><b>현장에서 만드는 한 잔 →</b><span class="small muted">출장 칵테일 · 바텐더 서비스</span></a></div></div></section></main>'''
 html=re.sub(r'<main\b[^>]*>[\s\S]*?</main>',lambda m:main.replace('VERSION',V),html,count=1)
 # Use the exact shared header/footer wordmark used on the other site pages.
 html=re.sub(r'<img class="reception-brand-logo"[^>]*>', '<span class="en">MEGA<b>SPOT</b></span><span class="ko">메가스팟</span>',html)
 # Keep current navigation, mobile fixes and contact routing from the existing page.
 html=html.replace('25,000원부터 · 핑거푸드·파티','맞춤 구성 · 식사·다과·핑거푸드')
 html=re.sub(r'(/assets/(?:js/(?:data/reception-quote|reception-calc|pages/reception)|css/reception)\.(?:js|css)\?v=)[^"\s]+',lambda m:m[1]+V,html)
 html=html.replace('/assets/js/pages/reception.js?v='+V,'/assets/js/pages/reception.js?v=20261105cfbudgethistory1')
 html=html.replace('/assets/css/reception.css?v='+V,'/assets/css/reception.css?v=20261212eventmedia')
 p.write_text(html)
if __name__=='__main__':build_web()
