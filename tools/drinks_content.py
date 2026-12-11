"""Shared, statically rendered drinks summary for catering service pages."""
from pathlib import Path
from html import escape as esc
import json
import re

ROOT = Path(__file__).resolve().parents[1]
STAMP = '20261102-bottle'
PDF_STAMP = '20261211-buffet-drinks'
PDF_URL = f'/assets/docs/megaspot-drinks-guide.pdf?v={PDF_STAMP}'
CSS = f'<link rel="stylesheet" href="/assets/css/drinks.css?v={STAMP}">'
CUSTOM_REQUEST = '와인·위스키·전통주 등 가격표에 없는 주류도 상담을 통해 준비해 드립니다.'
CONDITIONS = '희망 제품명·수량·행사일을 알려 주시면 수급 가능 여부와 최종 가격을 안내합니다.'

def products():
    return json.loads((ROOT / 'assets/data/drinks.json').read_text())['products']

def drinks_section(buffet=False):
    by_id = {p['id']:p for p in products()}
    groups = [
        ('바틀 칵테일·저도수 와인','750ml 한 병 기준','sangria',['sangria','villam','bellini']),
        ('한 사람씩 즐기는 병 칵테일','275ml 한 병 기준','bernini',['kgb','bernini']),
        ('무알콜·논알콜 스파클링','750ml 한 병 기준','etoile',['etoile','bottega']),
    ]
    cards=[]
    for title,unit,image_id,ids in groups:
        p=by_id[image_id]
        rows=''.join(f'<li><span>{esc(by_id[k]["name"])}</span><b>{by_id[k]["price"]:,}원</b></li>' for k in ids)
        cards.append(f'''<article class="drinks-card"><div class="drinks-card-image"><img src="{p['image']}" alt="{esc(p['name'])} 제품 이미지" width="600" height="600" loading="lazy"></div><div class="drinks-card-body"><h3>{title}</h3><p class="small muted">{unit}</p><ul class="drinks-price-list">{rows}</ul></div></article>''')
    lead = ('소주와 캔맥주부터 병 칵테일, 와인, 무알콜·논알콜 음료까지 준비할 수 있습니다.' if buffet
            else '가벼운 병 칵테일부터 달콤한 와인, 무알콜·논알콜까지. 행사 분위기에 맞춰 선택할 수 있습니다.')
    buffet_prices = '''
    <section class="card mb-3" aria-labelledby="buffet-drinks-heading">
      <h3 id="buffet-drinks-heading" class="h-s">소주·캔맥주</h3>
      <table class="est-lines mt-2">
        <thead><tr><th scope="col">품목</th><th scope="col" class="r">부가세 별도</th><th scope="col" class="r">부가세 포함</th></tr></thead>
        <tbody>
          <tr><th scope="row">소주 · 1병</th><td class="r"><data data-catering-price="soju" value="3000">3,000</data>원</td><td class="r"><data data-catering-price="soju.gross" value="3300">3,300</data>원</td></tr>
          <tr><th scope="row">캔맥주 355ml · 1캔</th><td class="r"><data data-catering-price="cannedBeer" value="4000">4,000</data>원</td><td class="r"><data data-catering-price="cannedBeer.gross" value="4400">4,400</data>원</td></tr>
        </tbody>
      </table>
      <div class="mt-2"><a class="btn btn-light btn-sm" href="#calc">출장뷔페 견적에 추가하기 →</a></div>
    </section>''' if buffet else ''
    return f'''<!-- drinks-summary:start -->
<section class="section sec-white sec-line drinks-section" id="drinks" aria-labelledby="drinks-heading">
  <div class="container">
    <div class="section-head split"><div><div class="eyebrow">Drinks for your event</div><h2 class="h-l" id="drinks-heading">식사와 함께, 주류도 준비하세요</h2></div><p class="lead">{lead}</p></div>{buffet_prices}
    <div class="drinks-grid">{''.join(cards)}</div>
    <p class="small muted mt-2">위 병 칵테일·와인·무알콜·논알콜 제품은 한 병씩 판매하며, 표시 가격에 부가세가 포함되어 있습니다. 주류는 식사 코스·대관료와 별도입니다. 제품 사진과 전체 가격은 PDF에서 확인할 수 있습니다. 보테가 제로는 알코올 0.5% 미만입니다.</p>
    <div class="drinks-request mt-3"><div><h3 class="h-s">원하시는 주류가 따로 있나요?</h3><p class="mt-1">{CUSTOM_REQUEST}</p><p class="small muted mt-1">{CONDITIONS} 현장 제공 조건도 함께 안내합니다.</p></div><div class="drinks-actions"><a class="btn btn-primary" href="{PDF_URL}" target="_blank" rel="noopener">제품 사진·전체 가격표 PDF ↗</a><a class="btn btn-light" href="{PDF_URL}" download="메가스팟_주류_음료_안내.pdf">PDF 다운로드 ↓</a><a class="btn btn-kakao" href="https://pf.kakao.com/_LnxbmX/chat" target="_blank" rel="noopener" data-kakao>희망 주류 문의</a></div></div>
  </div>
</section>
<!-- drinks-summary:end -->
'''

def update_pages():
    for name in ['catering','reception']:
        dest=ROOT/name/'index.html'
        page=dest.read_text()
        if name=='reception' and '<!-- drinks-summary:start -->' not in page:
            continue
        page=re.sub(r'<!-- drinks-summary:start -->.*?<!-- drinks-summary:end -->\s*','',page,flags=re.S)
        if '/assets/css/drinks.css' not in page: page=page.replace('</head>',CSS+'\n</head>')
        else: page=re.sub(r'<link rel="stylesheet" href="/assets/css/drinks\.css[^\"]*">',CSS,page)
        marker='<!-- ===== 06 사진·영상 ===== -->' if name=='catering' else '<section class="section sec-white sec-line" id="process">'
        assert marker in page, f'Missing drinks insertion target: {name}'
        page=page.replace(marker,drinks_section(buffet=name=='catering')+'\n'+marker,1)
        if name=='catering' and 'href="#drinks"' not in page:
            page=page.replace('<a class="btn btn-ghost btn-lg" href="/inquiry/?catering=1#estimate">','<a class="btn btn-light btn-lg" href="#drinks">주류·논알콜 안내 ↓</a>\n          <a class="btn btn-ghost btn-lg" href="/inquiry/?catering=1#estimate">',1)
        if name=='reception' and 'href="#drinks"' not in page:
            page=page.replace('<a href="#process">진행 안내</a>','<a href="#drinks">주류·논알콜</a><a href="#process">진행 안내</a>',1)
        if name=='catering':
            page=page.replace('표시 금액은 부가세 별도입니다. 결제할 때 10%가 더해집니다.','뷔페·바베큐·생맥주·소주·캔맥주 금액은 부가세 별도이며 결제할 때 10%가 더해집니다. 병 칵테일·와인·무알콜·논알콜 제품의 표시 가격에는 부가세가 포함되어 있습니다.',1)
            page=page.replace('아래 병·잔 주류 안내가는','아래 바틀 주류 안내가는')
        dest.write_text(page)

if __name__=='__main__':
    update_pages()
