import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeLaps } from './sanitize.mjs';

test('sanitizeLaps: default 5, dibatasi 1..30, input rusak = default', () => {
  assert.equal(sanitizeLaps(undefined), 5);
  assert.equal(sanitizeLaps('abc'), 5);
  assert.equal(sanitizeLaps(0), 5);
  assert.equal(sanitizeLaps(-3), 5);
  assert.equal(sanitizeLaps(10), 10);
  assert.equal(sanitizeLaps('15'), 15);
  assert.equal(sanitizeLaps(9999), 30);
  assert.equal(sanitizeLaps(4.6), 5);
});
