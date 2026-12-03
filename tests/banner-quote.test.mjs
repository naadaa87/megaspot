import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteUi } from './helpers/admin-quote-fixture.mjs';
import { publicQuoteUi } from './helpers/public-quote-fixture.mjs';

const bannerLines = {
  'megaspot-gundae': [
    '복도 가로 7,450mm × 높이 2,370mm',
    '실내 벽면 가로 5,300mm × 높이 1,700mm',
    '실내 창문 한 짝 가로 1,720mm × 높이 2,180mm',
  ],
  'megaspot-gundae-2': [
    '우측 대형창문 가로 8,020mm × 높이 2,800~2,850mm',
    '좌측 대형창문 가로 3,630mm',
  ],
};

for (const space of Object.keys(bannerLines)) {
  const otherSpace = Object.keys(bannerLines).find(id => id !== space);
  for (const banner of [false, true]) {
    test(`${space} banner=${banner}: 안내문·견적서 선택 규격`, () => {
      const fixture = quoteUi();
      Object.assign(fixture.ctx.Q, { space, date: '2026-12-17', start: 17, end: 22, people: 65, customer: '검증 고객' });
      fixture.ctx.Q.opts.banner = banner;
      fixture.ctx.Q.opts.xbanner = true;
      const documents = fixture.documents();
      for (const content of [documents.text, documents.html]) {
        for (const line of bannerLines[space]) assert.equal(content.includes(line), banner);
        for (const line of bannerLines[otherSpace]) assert.ok(!content.includes(line));
        assert.doesNotMatch(content, /5,000mm|6,000mm|2,400mm|3,630mm\s*×/);
      }

      fixture.ctx.Q.opts.banner = false;
      assert.ok(!fixture.documents().text.includes(bannerLines[space][0]));
    });
  }

  test(`${space}: 공개 예상 견적도 현수막 선택 기준이 동일하다`, () => {
    const fixture = publicQuoteUi();
    const ui = fixture.ctx.window.MEGASPOT.pricing.forSpace(space);
    for (const banner of [false, true]) {
      const quote = ui.E.quote({ date: '2026-12-17', start: 17, end: 22, people: 65, options: { banner } });
      ui.renderQuoteSheet(quote, '행사');
      const html = fixture.ctx.document.getElementById().innerHTML;
      for (const line of bannerLines[space]) assert.equal(html.includes(line), banner);
    }
  });
}
