import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageLine, ageLines, sharesOf, spanText } from '../../web/age.js';

const DAY = 86_400_000;
const NOW = Date.parse('2026-12-27T12:00:00Z');
const ago = (days) => new Date(NOW - days * DAY).toISOString();

const pr = (over = {}) => ({
  kind: 'pr', turn: 'reviewer', approved: false, openSince: ago(21), waitingSince: ago(5), ...over,
});
const ticket = (over = {}) => ({
  kind: 'ticket', status: 'In Progress', openSince: ago(21), waitingSince: ago(5), ...over,
});

test('spans read in hours, days, then weeks, always rounded down', () => {
  assert.equal(spanText(0), 'less than an hour');
  assert.equal(spanText(-2), 'less than an hour');
  assert.equal(spanText(1 / 24), '1 hour');
  assert.equal(spanText(0.5), '12 hours');
  assert.equal(spanText(1), '1 day');
  assert.equal(spanText(5.9), '5 days');
  assert.equal(spanText(13.9), '13 days');
  assert.equal(spanText(14), '2 weeks');
  assert.equal(spanText(21.5), '3 weeks');
  assert.equal(spanText(7 * 12), '12 weeks');
});

test('a PR says both ages in words: open, and what it waits for', () => {
  assert.equal(ageLine(pr(), NOW), 'Open for 3 weeks, waiting for the reviewer for 5 days');
  assert.equal(ageLine(pr({ turn: 'author' }), NOW), 'Open for 3 weeks, waiting for the author for 5 days');
});

test('an approved PR says it was approved, however its CI or conflict turn reads', () => {
  for (const turn of ['ready', 'ci-pending', 'ci-failing', 'author']) {
    assert.equal(ageLine(pr({ turn, approved: true }), NOW), 'Open for 3 weeks, approved 5 days ago', turn);
  }
});

test('a ticket says how long it was in cycles, and how long in its status', () => {
  assert.equal(ageLine(ticket(), NOW), 'In cycles for 3 weeks, In Progress for 5 days');
});

test('the tooltip breaks the words after the comma, one line each; the screen reader text stays on one line', () => {
  assert.deepEqual(ageLines(pr(), NOW), ['Open for 3 weeks,', 'waiting for the reviewer for 5 days']);
  assert.deepEqual(ageLines(pr({ turn: 'author' }), NOW), ['Open for 3 weeks,', 'waiting for the author for 5 days']);
  assert.deepEqual(ageLines(pr({ turn: 'author', approved: true }), NOW), ['Open for 3 weeks,', 'approved 5 days ago']);
  assert.deepEqual(ageLines(ticket(), NOW), ['In cycles for 3 weeks,', 'In Progress for 5 days']);
  assert.deepEqual(ageLines(pr({ turn: 'ci-failing' }), NOW), ['Open for 3 weeks']);
  assert.equal(ageLine(ticket(), NOW), 'In cycles for 3 weeks, In Progress for 5 days');
});

test('a draft, a branch, or a card with a missing age says nothing, and has no bolt', () => {
  assert.equal(ageLine(pr({ openSince: null, waitingSince: null, turn: 'draft' }), NOW), null);
  assert.equal(ageLine({ kind: 'branch', openSince: null, waitingSince: null }, NOW), null);
  assert.equal(ageLine(ticket({ waitingSince: null }), NOW), null);
  assert.equal(sharesOf(ticket({ openSince: 'soon' }), NOW), null);
});

test('the shares are the curve at each age: the first at 84 days, the second at 42', () => {
  const shares = sharesOf(pr({ openSince: ago(84), waitingSince: ago(42) }), NOW);
  assert.ok(Math.abs(shares.open - 1) < 1e-9, `open ${shares.open}`);
  assert.ok(Math.abs(shares.waiting - 1) < 1e-9, `waiting ${shares.waiting}`);
  const fresh = sharesOf(pr({ openSince: ago(0), waitingSince: ago(0) }), NOW);
  assert.deepEqual(fresh, { open: 0, waiting: 0 });
});

test('an age from clocks that differ, a time in the future, is no age', () => {
  const shares = sharesOf(pr({ openSince: new Date(NOW + DAY).toISOString(), waitingSince: ago(5) }), NOW);
  assert.equal(shares.open, 0);
  assert.equal(ageLine(pr({ openSince: new Date(NOW + DAY).toISOString() }), NOW), 'Open for less than an hour, waiting for the reviewer for 5 days');
});
