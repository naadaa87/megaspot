import assert from 'node:assert/strict';
import test from 'node:test';
import { SpacecloudUI } from '../host.mjs';

const entry = {
  date: '2026-12-24', start: 17, end: 23, marker: 'MSWEB-0123456789ABCDEF',
  product: 140188, action: 'block',
  host_url: 'https://partner.spacecloud.kr/reservation-calendar?product=140188&space=81999',
  public_url: 'https://www.spacecloud.kr/space/81999',
};

function loggedInPage(selection = ['81999', '140188'], {
  url = entry.host_url, heading = '건대파티룸 190평,200명 대형, 메가스팟 시간단위',
} = {}) {
  const locator = { async waitFor() {}, first() { return this; } };
  return {
    setDefaultTimeout() {},
    on() {},
    async goto(destination) { assert.equal(destination, url); },
    url() { return url; },
    async title() { return heading; },
    getByRole(role, { name }) {
      assert.equal(role, 'heading');
      return {
        async waitFor() {
          const matches = name instanceof RegExp ? name.test(heading) : name === heading;
          if (!matches) throw new Error('calendar heading did not match');
        },
      };
    },
    locator(selector) {
      if (selector === 'select') return { async evaluateAll() { return selection; } };
      assert.equal(selector, '.booking_wrap');
      return locator;
    },
  };
}

test('checks the signed-in tab and exact product without waiting for booking requests', async () => {
  const page = loggedInPage();
  const host = new SpacecloudUI({
    newPage() { assert.fail('login verification must keep the signed-in page'); },
  });
  host.settle = () => assert.fail('login verification does not require calendar requests');
  await host.initialize(page);
  await host.openHost(entry, { accessOnly: true });

  await host.initialize(loggedInPage(['81999', '110429']));
  await assert.rejects(host.openHost(entry, { accessOnly: true }), /host_unavailable/);
});

test('checking a calendar for a booking still requires settled requests', async () => {
  const host = new SpacecloudUI({});
  host.settle = async () => { throw new Error('calendar did not settle'); };
  await host.initialize(loggedInPage());
  await assert.rejects(host.openHost(entry), /calendar did not settle/);
});

test('accepts the previous and updated listing titles for all three Gundae 2 calendars', async () => {
  const products = [
    [110429, '시간단위 대관'],
    [110782, '낮올나잇 대관'],
    [110785, '올데이 전체대관'],
  ];
  const host = new SpacecloudUI({});
  for (const [product, name] of products) {
    const url = `https://partner.spacecloud.kr/reservation-calendar?product=${product}&space=67179`;
    const gundae2 = { ...entry, product, host_url: url, public_url: 'https://www.spacecloud.kr/space/67179' };
    const selected = ['67179', String(product)];
    for (const area of [360, 400]) {
      for (const capacity of [350, 500]) {
        const heading = `건대파티룸 ${area}평,${capacity}명 대형, 건대2호점 ${name}`;
        await host.initialize(loggedInPage(selected, { url, heading }));
        await host.openHost(gundae2, { accessOnly: true });
      }
    }
    const unrelatedHeadings = [
      `건대파티룸 360평,450명 대형, 건대2호점 ${name}`,
      `건대파티룸 360평,500명 대형, 건대2호점 ${name} 별관`,
      `건대파티룸 410평,500명 대형, 건대2호점 ${name}`,
    ];
    for (const heading of unrelatedHeadings) {
      await host.initialize(loggedInPage(selected, { url, heading }));
      await assert.rejects(host.openHost(gundae2, { accessOnly: true }), /calendar heading did not match/);
    }
    const heading = `건대파티룸 360평,500명 대형, 건대2호점 ${name}`;
    await host.initialize(loggedInPage(['81999', '140188'], { url, heading }));
    await assert.rejects(host.openHost(gundae2, { accessOnly: true }), /host_unavailable/);
  }
});

test('rejects products outside the allowlist before opening any calendar', async () => {
  const host = new SpacecloudUI({});
  const page = loggedInPage();
  page.goto = () => assert.fail('unknown product must never navigate');
  await host.initialize(page);
  const unknown = {
    ...entry, product: 110783,
    host_url: 'https://partner.spacecloud.kr/reservation-calendar?product=110783&space=67179',
    public_url: 'https://www.spacecloud.kr/space/67179',
  };
  for (const action of ['block', 'release']) {
    await assert.rejects(host.openHost({ ...unknown, action }), /host_unavailable/);
  }
});
