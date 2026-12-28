import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard } from '../src/model/board.js';
import { agesSnapshots, NOW } from './fixtures/ages.js';

const DAY = 86_400_000;
const daysAgo = (d) => new Date(NOW - d * DAY).toISOString();
const built = buildBoard({ ...agesSnapshots(), errors: { github: null, linear: null }, now: new Date(NOW).toISOString() });
const node = (view, id) => {
  const found = built.views[view].nodes.find((n) => n.id === id);
  assert.ok(found, `${id} is on the ${view} view`);
  return found;
};

test('a fresh PR is open since today and waiting since then too', () => {
  const n = node('me', 'pr:acme/rocket#301');
  assert.deepEqual([n.openSince, n.waitingSince], [daysAgo(0.5), daysAgo(0.5)]);
});

test('a middling PR is open 25 days and waiting 4 days, since the reviewer was asked', () => {
  const n = node('me', 'pr:acme/rocket#302');
  assert.deepEqual([n.openSince, n.waitingSince], [daysAgo(25), daysAgo(4)]);
});

test('a PR full on both ages is open 130 days and waiting since its approval, 60 days ago', () => {
  const n = node('me', 'pr:acme/rocket#303');
  assert.deepEqual([n.openSince, n.waitingSince], [daysAgo(130), daysAgo(60)]);
});

test('an old PR whose reviewer was asked an hour ago is open 200 days and waiting an hour', () => {
  const n = node('me', 'pr:acme/rocket#304');
  assert.deepEqual([n.openSince, n.waitingSince], [daysAgo(200), daysAgo(0.05)]);
});

test('a draft PR has no ages at all', () => {
  const draft = built.views.me.nodes.find((n) => n.id === 'pr:acme/rocket#305');
  assert.ok(draft === undefined || (draft.openSince === null && draft.waitingSince === null));
});

test('a fresh ticket is in its cycle since today, and in its status since it was created', () => {
  const n = node('me', 'ticket:ROCK-201');
  assert.deepEqual([n.openSince, n.waitingSince], [daysAgo(0.5), daysAgo(0.5)]);
});

test('a middling ticket is in cycles 20 days and in its status 3 days', () => {
  const n = node('me', 'ticket:ROCK-202');
  assert.deepEqual([n.openSince, n.waitingSince], [daysAgo(20), daysAgo(3)]);
});

test('a ticket full on both ages is in cycles 150 days and in its status 50 days', () => {
  const n = node('me', 'ticket:ROCK-203');
  assert.deepEqual([n.openSince, n.waitingSince], [daysAgo(150), daysAgo(50)]);
});

test('an old ticket whose status just turned is in cycles 200 days and in its status 2 hours', () => {
  const n = node('me', 'ticket:ROCK-204');
  assert.deepEqual([n.openSince, n.waitingSince], [daysAgo(200), daysAgo(0.1)]);
});

test('a ticket of someone else is on the team view with the same ages as on the me view', () => {
  const team = node('team', 'ticket:ROCK-205');
  assert.deepEqual([team.openSince, team.waitingSince], [daysAgo(25), daysAgo(30)]);
});

test('a blocker outside the cycle has no ages', () => {
  const blocker = built.views.me.nodes.find((n) => n.id === 'ticket:ROCK-999');
  assert.ok(blocker, 'the blocker is on the board');
  assert.deepEqual([blocker.openSince, blocker.waitingSince], [null, null]);
});

test('the bundle of three PRs and their ticket each have their own ages, as the cards that touch', () => {
  const bundle = [node('me', 'pr:acme/rocket#306'), node('me', 'pr:acme/rocket#307'), node('me', 'pr:acme/rocket#308')];
  assert.deepEqual(bundle.map((n) => n.openSince), [daysAgo(1), daysAgo(10), daysAgo(60)]);
  const ticket = node('me', 'ticket:ROCK-206');
  assert.deepEqual([ticket.openSince, ticket.waitingSince], [daysAgo(2), daysAgo(2)]);
});
