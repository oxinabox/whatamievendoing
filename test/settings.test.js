import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settingsFrom, chooseTeam } from '../src/settings.js';

const ROCK = { key: 'ROCK', name: 'Rocket' };
const OPS = { key: 'OPS', name: 'Operations' };

test('the environment sets the organisation before config.json does', () => {
  const s = settingsFrom({ env: { WHATAMIEVENDOING_ORG: 'env-org' }, config: { org: 'file-org' } });
  assert.equal(s.org, 'env-org');
});

test('config.json sets the organisation when the environment does not', () => {
  assert.equal(settingsFrom({ env: {}, config: { org: 'file-org' } }).org, 'file-org');
  assert.equal(settingsFrom({ env: {}, config: {} }).org, undefined);
});

test('the short name is orgName when set, and the organisation login when not', () => {
  assert.equal(settingsFrom({ env: {}, config: { org: 'example-org', orgName: 'Example' } }).orgName, 'Example');
  assert.equal(settingsFrom({ env: {}, config: { org: 'example-org' } }).orgName, 'example-org');
});

test('the team comes from config.json, and is undefined when unset', () => {
  assert.equal(settingsFrom({ env: {}, config: { linearTeam: 'ROCK' } }).linearTeam, 'ROCK');
  assert.equal(settingsFrom({ env: {}, config: {} }).linearTeam, undefined);
});

test('no teams: the start stops, since there is no cycle to show', () => {
  assert.throws(() => chooseTeam({ linearTeam: undefined, teams: [] }), (err) => /no Linear team/.test(err.message));
});

test('one team and no setting: that team is used', () => {
  assert.deepEqual(chooseTeam({ linearTeam: undefined, teams: [ROCK] }), { key: 'ROCK' });
});

test('several teams and no setting: the choice is left to the setup', () => {
  assert.deepEqual(chooseTeam({ linearTeam: undefined, teams: [ROCK, OPS] }), { key: null, choose: ['ROCK', 'OPS'] });
});

test('several teams with a setting: the setting is used', () => {
  assert.deepEqual(chooseTeam({ linearTeam: 'OPS', teams: [ROCK, OPS] }), { key: 'OPS' });
});

test('a setting that is not one of the teams stops the start, and lists the keys', () => {
  assert.throws(() => chooseTeam({ linearTeam: 'NOPE', teams: [ROCK, OPS] }), (err) => err.message.includes('NOPE')
    && err.message.includes('ROCK') && err.message.includes('OPS'));
});

test('a setting with one team that does not match stops the start too', () => {
  assert.throws(() => chooseTeam({ linearTeam: 'OPS', teams: [ROCK] }), (err) => err.message.includes('OPS') && err.message.includes('ROCK'));
});
