import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIRST_CAP, SECOND_CAP, ageShare, daysSince } from '../../web/age.js';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-27T12:00:00Z');
const ago = (days) => new Date(NOW - days * DAY).toISOString();

test('the first age runs from nothing at 0 to all the way round at its cap of 84 days', () => {
  assert.equal(FIRST_CAP, 84);
  assert.equal(ageShare(FIRST_CAP, 0), 0);
  assert.equal(ageShare(FIRST_CAP, FIRST_CAP), 1);
  assert.equal(ageShare(FIRST_CAP, 500), 1);
});

test('the second age runs from nothing at 0 to full at its cap of 42 days', () => {
  assert.equal(SECOND_CAP, 42);
  assert.equal(ageShare(SECOND_CAP, 0), 0);
  assert.equal(ageShare(SECOND_CAP, SECOND_CAP), 1);
  assert.equal(ageShare(SECOND_CAP, 500), 1);
});

test('a negative age, from clocks that differ, is 0, and a missing one is 0', () => {
  assert.equal(ageShare(FIRST_CAP, -3), 0);
  assert.equal(ageShare(SECOND_CAP, -0.5), 0);
  assert.equal(ageShare(FIRST_CAP, null), 0);
});

test('the curve is the log curve, and it only goes up', () => {
  const expected = (d) => Math.min(1, Math.log(1 + d / 0.8) / Math.log(1 + 84 / 0.8));
  for (const d of [0.01, 0.25, 1, 7, 28, 60]) assert.ok(Math.abs(ageShare(FIRST_CAP, d) - expected(d)) < 1e-12, `day ${d}`);
  let last = -1;
  for (let d = 0; d <= 90; d += 0.5) {
    const share = ageShare(FIRST_CAP, d);
    assert.ok(share >= last, `day ${d}`);
    last = share;
  }
});

test('6 to 12 hours is the same step as 4 to 5 weeks, near enough to see', () => {
  const short = ageShare(FIRST_CAP, 0.5) - ageShare(FIRST_CAP, 0.25);
  const long = ageShare(FIRST_CAP, 35) - ageShare(FIRST_CAP, 28);
  assert.ok(Math.abs(short - long) < 0.005, `${short} vs ${long}`);
});

test('daysSince counts plain clock days, weekends included, and reads a bad time as no age', () => {
  assert.equal(daysSince(ago(3), NOW), 3);
  assert.ok(Math.abs(daysSince(ago(0.25), NOW) - 0.25) < 1e-9);
  assert.equal(daysSince(new Date(NOW + DAY).toISOString(), NOW), -1);
  assert.equal(daysSince(null, NOW), null);
  assert.equal(daysSince('soon', NOW), null);
});
