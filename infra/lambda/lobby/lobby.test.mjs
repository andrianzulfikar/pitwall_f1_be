import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeFinishedAt, sanitizeLaps } from './sanitize.mjs';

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

test('sanitizeFinishedAt: tidak di masa depan, input rusak = belum finis', () => {
  const now = 1_800_000_000_000;
  assert.equal(sanitizeFinishedAt(now - 500, now), now - 500);
  assert.equal(sanitizeFinishedAt(now + 9000, now), now);
  assert.equal(sanitizeFinishedAt(0, now), 0);
  assert.equal(sanitizeFinishedAt('x', now), 0);
  assert.equal(sanitizeFinishedAt(undefined, now), 0);
});
