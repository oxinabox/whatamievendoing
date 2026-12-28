import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { URL } from 'node:url';

test('package.json is private ES module package for Node 22+', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.engines.node, '>=22');
});

test('the packed files hold the program, the web page and the licence, and nothing private or for tests', async () => {
  // What npm would really pack, not the manifest: a wide "files" entry would otherwise pass unnoticed.
  const { stdout } = await promisify(execFile)('npm', ['pack', '--dry-run', '--json'], {
    cwd: new URL('..', import.meta.url),
    maxBuffer: 16 * 1024 * 1024,
  });
  const paths = JSON.parse(stdout)[0].files.map((file) => file.path);
  for (const name of ['bin/whatamievendoing.js', 'src/cli.js', 'web/index.html', 'package.json']) {
    assert.ok(paths.includes(name), name);
  }
  assert.ok(paths.some((p) => p.startsWith('licenses/')), 'licenses');
  // .env and .env.* at any depth (src/.env, web/.env.local), and the old root config.json.
  const bad = paths.filter((p) => /(^|\/)\.env(\.|$)/.test(p) || p === 'config.json'
    || /^(data|test|docs|\.village|\.claude|\.git|node_modules)\//.test(p) || /\.(log|tgz)$/.test(p));
  assert.deepEqual(bad, []);
});
