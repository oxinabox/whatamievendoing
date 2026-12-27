import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { resolvePaths } from '../src/paths.js';

const HOME = join('/home', 'tester');
const ROOT = join('/opt', 'checkout');
const none = () => false;
// A fake file system: only the listed paths exist.
const only = (...paths) => (p) => paths.includes(p);

test('no variables: settings in ~/.config and data in ~/.local/share', () => {
  const p = resolvePaths({ env: {}, home: HOME, root: ROOT, exists: none });
  assert.equal(p.settingsDir, join(HOME, '.config', 'whatamievendoing'));
  assert.equal(p.dataDir, join(HOME, '.local', 'share', 'whatamievendoing'));
  assert.equal(p.envFile, join(p.settingsDir, '.env'));
  assert.equal(p.configFile, join(p.settingsDir, 'config.json'));
});

test('XDG_CONFIG_HOME and XDG_DATA_HOME move the two folders', () => {
  const env = { XDG_CONFIG_HOME: join('/xdg', 'config'), XDG_DATA_HOME: join('/xdg', 'data') };
  const p = resolvePaths({ env, home: HOME, root: ROOT, exists: none });
  assert.equal(p.settingsDir, join('/xdg', 'config', 'whatamievendoing'));
  assert.equal(p.dataDir, join('/xdg', 'data', 'whatamievendoing'));
});

test('an empty XDG variable counts as unset', () => {
  const env = { XDG_CONFIG_HOME: '', XDG_DATA_HOME: '' };
  const p = resolvePaths({ env, home: HOME, root: ROOT, exists: none });
  assert.equal(p.settingsDir, join(HOME, '.config', 'whatamievendoing'));
  assert.equal(p.dataDir, join(HOME, '.local', 'share', 'whatamievendoing'));
});

test('WHATAMIEVENDOING_HOME holds the settings, and its data folder holds the data', () => {
  const home = join('/srv', 'board');
  const p = resolvePaths({ env: { WHATAMIEVENDOING_HOME: home }, home: HOME, root: ROOT, exists: none });
  assert.equal(p.settingsDir, home);
  assert.equal(p.dataDir, join(home, 'data'));
});

test('WHATAMIEVENDOING_HOME wins over the XDG variables', () => {
  const env = { WHATAMIEVENDOING_HOME: join('/srv', 'board'), XDG_CONFIG_HOME: '/xdg/config', XDG_DATA_HOME: '/xdg/data' };
  const p = resolvePaths({ env, home: HOME, root: ROOT, exists: none });
  assert.equal(p.settingsDir, join('/srv', 'board'));
  assert.equal(p.dataDir, join('/srv', 'board', 'data'));
});

test('a checkout with its files in the repo root uses them when the own folder has none', () => {
  const p = resolvePaths({ env: {}, home: HOME, root: ROOT, exists: only(join(ROOT, '.env'), join(ROOT, 'config.json'), join(ROOT, 'data')) });
  assert.equal(p.envFile, join(ROOT, '.env'));
  assert.equal(p.configFile, join(ROOT, 'config.json'));
  assert.equal(p.dataDir, join(ROOT, 'data'));
});

test('the own folder wins over the repo root, file by file', () => {
  const own = join(HOME, '.config', 'whatamievendoing');
  const ownData = join(HOME, '.local', 'share', 'whatamievendoing');
  const p = resolvePaths({
    env: {},
    home: HOME,
    root: ROOT,
    exists: only(join(own, '.env'), join(ROOT, 'config.json'), join(ROOT, 'data'), ownData),
  });
  assert.equal(p.envFile, join(own, '.env'));
  assert.equal(p.configFile, join(ROOT, 'config.json'));
  assert.equal(p.dataDir, ownData);
});

test('writing always goes to the own folder, even when a repo file is read', () => {
  const p = resolvePaths({ env: {}, home: HOME, root: ROOT, exists: only(join(ROOT, '.env')) });
  assert.equal(p.envFile, join(ROOT, '.env'));
  assert.equal(p.own.envFile, join(HOME, '.config', 'whatamievendoing', '.env'));
  assert.equal(p.own.configFile, join(HOME, '.config', 'whatamievendoing', 'config.json'));
  assert.equal(p.own.dataDir, join(HOME, '.local', 'share', 'whatamievendoing'));
});
