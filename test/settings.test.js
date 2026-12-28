import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORG, settingsFrom } from '../src/settings.js';

test('the organisation is cellbauhaus when nothing sets it', () => {
  assert.equal(ORG, 'cellbauhaus');
  assert.equal(settingsFrom({ env: {}, config: { hidden: null } }).org, 'cellbauhaus');
});

test('the environment sets the organisation before the built-in one does', () => {
  assert.equal(settingsFrom({ env: { WHATAMIEVENDOING_ORG: 'env-org' }, config: {} }).org, 'env-org');
});

test('an empty environment variable does not replace the built-in organisation', () => {
  assert.equal(settingsFrom({ env: { WHATAMIEVENDOING_ORG: '' }, config: {} }).org, 'cellbauhaus');
});

test('the hidden labels come from config.json', () => {
  const hidden = { labels: new Set(['bug']), groups: new Set() };
  assert.equal(settingsFrom({ env: {}, config: { hidden } }).hidden, hidden);
});
