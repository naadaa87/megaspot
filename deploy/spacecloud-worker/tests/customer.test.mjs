import assert from 'node:assert/strict';
import test from 'node:test';
import {packagePeriod} from '../customer.mjs';

test('reads the displayed daytime and overnight package hours', () => {
  assert.deepEqual(packagePeriod('낮 패키지 (10시 ~ 17시)'), [10,17]);
  assert.deepEqual(packagePeriod('올나잇 패키지 (18시 ~ 7시)'), [18,31]);
});

test('also reads package hours without the first hour suffix', () => {
  assert.deepEqual(packagePeriod('낮 패키지 (10~17시)'), [10,17]);
  assert.deepEqual(packagePeriod('올나잇 패키지 (18:00–07:00시)'), [18,31]);
});
