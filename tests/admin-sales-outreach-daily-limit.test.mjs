import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyLimit } from '../functions/api/_sales_outreach.js';

test('the daily send limit per Gmail account comes from SALES_OUTREACH_DAILY_LIMIT within a safe range', () => {
  assert.equal(dailyLimit({}), 20, 'default');
  assert.equal(dailyLimit({ SALES_OUTREACH_DAILY_LIMIT: '80' }), 80);
  assert.equal(dailyLimit({ SALES_OUTREACH_DAILY_LIMIT: '5000' }), 300, 'capped below the consumer Gmail limit');
  for (const value of ['0', '-3', '12.5', 'many', '']) assert.equal(dailyLimit({ SALES_OUTREACH_DAILY_LIMIT: value }), 20, value);
});
