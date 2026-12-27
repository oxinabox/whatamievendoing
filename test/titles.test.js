import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBoard } from '../src/model/board.js';

const NOW = '2026-12-24T10:00:00.000Z';
const empty = { github: null, linear: null, errors: { github: null, linear: null }, now: NOW };

test('the two PR groups take the short name: My Other <orgName> PRs and Other <orgName> PRs', () => {
  const { views } = buildBoard({ ...empty, orgName: 'Example' });
  assert.equal(views.me.groups.find((g) => g.id === 'my-other-prs').title, 'My Other Example PRs');
  assert.equal(views.team.groups.find((g) => g.id === 'team-other-prs').title, 'Other Example PRs');
});

test('the other group titles do not change with the name', () => {
  const { views } = buildBoard({ ...empty, orgName: 'Example' });
  assert.deepEqual(views.team.groups.map((g) => g.title), ['In Progress/TODO', 'In Review', 'Sprint backlog', 'Other Example PRs', 'Done']);
});

test('the board needs a short name, so a title is never left with a blank', () => {
  assert.throws(() => buildBoard({ ...empty }), (err) => /orgName/.test(err.message));
  assert.throws(() => buildBoard({ ...empty, orgName: '' }), (err) => /orgName/.test(err.message));
});
