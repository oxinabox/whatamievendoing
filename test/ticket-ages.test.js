import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticketAges } from '../src/model/ages.js';

// Invented times and ids. Minutes only, so the order of changes is easy to read.
const t = (minute) => `2026-01-01T10:${String(minute).padStart(2, '0')}:00Z`;
const CREATED = t(0);
const CYCLE_A = 'cyc_a';
const CYCLE_B = 'cyc_b';
const STARTED = { name: 'In Progress', type: 'started' };
const DONE = { name: 'Done', type: 'completed' };

// A change to the ticket, with only the fields that changed set. Cycle and status are separate changes, as Linear gives them.
const change = (minute, over = {}) => ({
  createdAt: t(minute), fromCycleId: null, toCycleId: null, fromStateId: null, toStateId: null, fromState: null, toState: null, ...over,
});
const intoCycle = (minute, cycle = CYCLE_A) => change(minute, { toCycleId: cycle });
const outOfCycle = (minute, from = CYCLE_A) => change(minute, { fromCycleId: from });
const moveCycle = (minute, from, to) => change(minute, { fromCycleId: from, toCycleId: to });
const toStatus = (minute, state = STARTED, from = null) => change(minute, { toStateId: `st_${state.name}`, toState: state, fromState: from });

// A ticket as the Linear snapshot has it, with the two fields the ages need.
const ticket = (history, over = {}) => ({ createdAt: CREATED, history: { nodes: history }, ...over });

test('a ticket with no change is in its cycle and in its status since it was created', () => {
  assert.deepEqual(ticketAges(ticket([])), { openSince: CREATED, waitingSince: CREATED });
});

test('a ticket created in a cycle is in cycles since createdAt, and waiting since its last status change', () => {
  const history = [toStatus(5), toStatus(9, DONE, STARTED)];
  assert.deepEqual(ticketAges(ticket(history)), { openSince: CREATED, waitingSince: t(9) });
});

test('moving from one cycle to another does not restart the cycle age', () => {
  const history = [moveCycle(4, CYCLE_A, CYCLE_B)];
  assert.equal(ticketAges(ticket(history)).openSince, CREATED);
});

test('moving to no cycle restarts the cycle age: it starts again when next added', () => {
  const history = [outOfCycle(3), intoCycle(7)];
  assert.equal(ticketAges(ticket(history)).openSince, t(7));
});

test('a ticket that was not in a cycle when created starts its cycle age when it is first added', () => {
  const history = [intoCycle(6)];
  assert.deepEqual(ticketAges(ticket(history, { createdAt: t(1) })), { openSince: t(6), waitingSince: t(1) });
});

test('moving to no cycle and back to a cycle counts from the last time it was added', () => {
  const history = [outOfCycle(2), intoCycle(4), outOfCycle(6), intoCycle(8, CYCLE_B)];
  assert.equal(ticketAges(ticket(history)).openSince, t(8));
});

test('the status age is the last status change, whatever order the history comes in', () => {
  const history = [toStatus(9, DONE, STARTED), toStatus(5), toStatus(7, DONE, STARTED)];
  assert.equal(ticketAges(ticket(history)).waitingSince, t(9));
});

test('a cycle change alone does not restart the status age', () => {
  const history = [moveCycle(4, CYCLE_A, CYCLE_B), outOfCycle(6, CYCLE_B)];
  assert.equal(ticketAges(ticket(history, { createdAt: t(1) })).waitingSince, t(1));
});

test('a ticket saved before the ages existed has no ages, so no bolt', () => {
  assert.deepEqual(ticketAges({ createdAt: CREATED }), { openSince: null, waitingSince: null });
  assert.deepEqual(ticketAges({ history: { nodes: [] } }), { openSince: null, waitingSince: null });
});

test('an unreadable time gives no ages, never a wrong one', () => {
  assert.deepEqual(ticketAges(ticket([], { createdAt: 'soon' })), { openSince: null, waitingSince: null });
  assert.deepEqual(ticketAges(ticket([{ ...toStatus(5), createdAt: 'later' }])), { openSince: null, waitingSince: null });
});
