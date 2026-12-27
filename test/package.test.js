import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';

test('package.json is private ES module package for Node 22+', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.engines.node, '>=22');
});

test('the package ships the program, the web page, the licence and the defaults, and nothing private or for tests', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  for (const name of ['bin', 'src', 'web', 'licenses', 'config.json']) assert.ok(pkg.files.includes(name), name);
  for (const name of ['test', 'data', '.env', 'docs', 'node_modules']) assert.equal(pkg.files.includes(name), false, name);
});
