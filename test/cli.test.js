import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import process from 'node:process';
import { mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { URL, fileURLToPath } from 'node:url';
import { parseCli, setupDue } from '../src/cli.js';

const BIN = fileURLToPath(new URL('../bin/whatamievendoing.js', import.meta.url));
const run = promisify(execFile);

// Runs the real command with an empty home and no terminal, so nothing of the person's own is read or written.
async function runBin(args, { env = {} } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'cli-home-'));
  try {
    return await run(process.execPath, [BIN, ...args], {
      env: { PATH: process.env.PATH, HOME: home, WHATAMIEVENDOING_HOME: join(home, 'settings'), ...env },
      timeout: 20_000,
    }).then(
      (out) => ({ code: 0, stdout: out.stdout, stderr: out.stderr }),
      (err) => ({ code: err.code, stdout: err.stdout, stderr: err.stderr }),
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

test('no command starts the board, on port 8787, and opens the browser', () => {
  assert.deepEqual(parseCli([]), { help: false, version: false, command: 'start', port: 8787, noOpen: false });
});

test('setup is its own command, and the port and the browser flag are read', () => {
  assert.equal(parseCli(['setup']).command, 'setup');
  assert.deepEqual(parseCli(['--port', '9000', '--no-open']), { help: false, version: false, command: 'start', port: 9000, noOpen: true });
});

test('the setup runs on setup, and on the first start only when there is a terminal', () => {
  assert.equal(setupDue({ command: 'setup', firstRun: false, interactive: false }), true);
  assert.equal(setupDue({ command: 'start', firstRun: true, interactive: true }), true);
  assert.equal(setupDue({ command: 'start', firstRun: true, interactive: false }), false);
  assert.equal(setupDue({ command: 'start', firstRun: false, interactive: true }), false);
});

test('-h and -v ask for the help and the version', () => {
  assert.equal(parseCli(['-h']).help, true);
  assert.equal(parseCli(['--help']).help, true);
  assert.equal(parseCli(['-v']).version, true);
  assert.equal(parseCli(['--version']).version, true);
});

test('a port that is not a number from 1 to 65535 is refused, with the port named', () => {
  for (const port of ['0', '65536', 'abc', '1.5']) {
    assert.throws(() => parseCli(['--port', port]), (err) => err.message.includes(`"${port}"`) && err.message.includes('--port'));
  }
});

test('an unknown option gives one readable sentence, not a stack', () => {
  assert.throws(() => parseCli(['--nope']), (err) => err.message.includes('--nope') && !err.message.includes('\n    at '));
});

test('an unknown command is refused and named', () => {
  assert.throws(() => parseCli(['frobnicate']), (err) => err.message.includes('frobnicate'));
  assert.throws(() => parseCli(['setup', 'extra']), (err) => err.message.includes('Unknown command'));
});

test('the real command prints its version, the one in package.json', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const { code, stdout } = await runBin(['--version']);
  assert.equal(code, 0);
  assert.equal(stdout.trim(), pkg.version);
});

test('the real command prints its help, with the two commands', async () => {
  const { code, stdout } = await runBin(['--help']);
  assert.equal(code, 0);
  assert.match(stdout, /whatamievendoing setup/);
  assert.match(stdout, /--no-open/);
});

test('a start with no terminal and no GitHub login says what to run, and stops without a prompt', async () => {
  // Only git is on the PATH, so gh cannot give a token whatever the machine has.
  const bin = await mkdtemp(join(tmpdir(), 'cli-bin-'));
  try {
    const { stdout: gitPath } = await run('which', ['git']);
    await symlink(gitPath.trim(), join(bin, 'git'));
    const { code, stderr } = await runBin([], { env: { PATH: bin, GITHUB_TOKEN: '' } });
    assert.equal(code, 1);
    assert.match(stderr, /cli\.github\.com/);
    assert.match(stderr, /GITHUB_TOKEN/);
    assert.doesNotMatch(stderr, /Organisation|organisation \(/);
  } finally {
    await rm(bin, { recursive: true, force: true });
  }
});

test('setup with no terminal says it needs one, and stops', async () => {
  const { code, stderr } = await runBin(['setup']);
  assert.equal(code, 1);
  assert.match(stderr, /needs a terminal/);
});

test('without git on the PATH the start says to install git, and stops before anything else', async () => {
  const { code, stderr } = await runBin([], { env: { PATH: '/nonexistent-folder-for-test' } });
  assert.equal(code, 1);
  assert.match(stderr, /git is not installed/);
  assert.doesNotMatch(stderr, /GITHUB_TOKEN/);
});

test('a bad port is refused at once, with one sentence', async () => {
  const { code, stderr } = await runBin(['--port', '0']);
  assert.equal(code, 1);
  assert.match(stderr, /--port must be a number/);
  assert.doesNotMatch(stderr, /\n\s+at /);
});
