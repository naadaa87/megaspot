import assert from 'node:assert/strict';
import test from 'node:test';
import { expectedSendTimes } from '../functions/api/_sales_outreach.js';

const window = { start: 9, end: 18, weekends: false, holidays: ['2026-12-25'] };
const kst = (iso) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(5, 16).replace('T', ' ');
const jobs = (count, scheduledAt, accountId = 'a') => Array.from({ length: count }, (_, i) => ({ id: `${accountId}${i}`, accountId, status: 'scheduled', scheduledAt }));

test('mail held back by the daily limit and the weekend shows when it will really go', () => {
  // 12/18 (Fri) batch: 46 left after that day's 100, sent again from Monday 9:00; 27 out by 11:20.
  const result = expectedSendTimes(jobs(46, '2026-12-18T04:24:00.000Z'), [{ id: 'a', usedToday: 27 }], window, 100, Date.parse('2026-12-21T02:23:09Z'));
  assert.equal(kst(result[0].expectedAt), '12-21 11:25');
  assert.equal(kst(result[45].expectedAt), '12-21 15:25', 'the limit is spread evenly over the send hours');
  assert.equal(result[0].accountId, undefined, 'the account is used for the estimate only');
});

test('a large batch fills the day at four mails a run, then waits past holidays and the weekend', () => {
  const result = expectedSendTimes(jobs(150, '2026-12-24T06:00:00.000Z'), [{ id: 'a', usedToday: 0 }], window, 100, Date.parse('2026-12-24T06:00:00Z'));
  const days = {};
  for (const item of result) days[kst(item.expectedAt).slice(0, 5)] = (days[kst(item.expectedAt).slice(0, 5)] || 0) + 1;
  assert.deepEqual(days, { '12-24': 100, '12-28': 50 }, 'Christmas (12/25) and the weekend are skipped');
  assert.deepEqual(result.slice(0, 5).map(item => kst(item.expectedAt)), ['12-24 15:00', '12-24 15:00', '12-24 15:00', '12-24 15:00', '12-24 15:05']);
  assert.equal(kst(result[99].expectedAt), '12-24 17:50');
  assert.ok(result.every((item, i) => !i || item.expectedAt >= result[i - 1].expectedAt), 'in sending order');
});

test('each account has its own limit, and a mail being sent shows now', () => {
  const now = Date.parse('2026-12-21T01:00:00Z');
  const list = [{ id: 's', accountId: 'a', status: 'sending', scheduledAt: '2026-12-21T00:00:00Z' }, ...jobs(2, '2026-12-21T00:00:00Z', 'a'), ...jobs(2, '2026-12-21T00:00:00Z', 'b')];
  const result = expectedSendTimes(list, [{ id: 'a', usedToday: 20 }, { id: 'b', usedToday: 0 }], window, 20, now);
  assert.equal(result[0].expectedAt, new Date(now).toISOString());
  assert.deepEqual(result.slice(1).map(item => kst(item.expectedAt)), ['12-22 09:00', '12-22 09:25', '12-21 10:00', '12-21 10:00'],
    'account a used up today; account b goes now');
});
