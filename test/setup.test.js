import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers';
import { checkOrg, runSetup, saveSetup, withKey } from '../src/setup.js';
import { makePrompt, SetupCancelled } from '../src/prompt.js';

// Made-up data only. The key is fake, and the tests check that it never reaches an output.
const KEY = 'lin_api_made_up_0000';

// Fake input: each question gets the next answer. An answer of an Error is thrown instead (Ctrl+C, for example).
function scriptedAsk(answers) {
  const asked = [];
  const ask = async (question, options = {}) => {
    asked.push({ question, secret: !!options.secret });
    const next = answers.shift();
    if (next === undefined) throw new Error('the test has no answer left');
    if (next instanceof Error) throw next;
    return next;
  };
  return { ask, asked };
}

// Runs the setup with fake input and fake GitHub and Linear. Everything it says is kept, to check for the key.
async function setupWith({ answers, checkLinear, checkOrg: orgCheck, current = {} }) {
  const out = [];
  const { ask, asked } = scriptedAsk(answers);
  const result = await runSetup({
    ask,
    say: (line) => out.push(line),
    current,
    getToken: async () => 'made-up-token',
    checkOrg: orgCheck ?? (async () => {}),
    cancelled: () => false,
    checkLinear: checkLinear ?? (async () => {}),
  });
  return { result, out, asked };
}

test('happy path: the GitHub login and the organisation are checked, and one Linear key is asked for and kept', async () => {
  const seen = [];
  const { result, asked } = await setupWith({ answers: [KEY], checkOrg: async (token) => seen.push(token) });
  assert.deepEqual(result, { linearKey: KEY });
  assert.deepEqual(seen, ['made-up-token']);
  assert.equal(asked.length, 1, 'the organisation is not asked for, and there is no team or name question');
  assert.equal(asked[0].secret, true, 'the key is typed without echo');
});

test('skipping Linear saves no key, and asks nothing more', async () => {
  const { result, asked } = await setupWith({ answers: [''] });
  assert.equal(result.linearKey, undefined);
  assert.equal(asked.length, 1);
});

test('a login that cannot see the organisation stops the setup before the Linear question', async () => {
  const { ask, asked } = scriptedAsk([KEY]);
  await assert.rejects(runSetup({
    ask,
    say: () => {},
    current: {},
    getToken: async () => 'made-up-token',
    checkOrg: async () => { throw new Error('Could not see the organisation.'); },
    checkLinear: async () => {},
  }), (err) => /Could not see/.test(err.message));
  assert.equal(asked.length, 0);
});

test('a wrong key is refused, the person is asked again, and the key is not shown', async () => {
  let tries = 0;
  const checkLinear = async (key) => {
    tries += 1;
    if (key !== KEY) throw new Error('Linear did not accept the API key.');
  };
  const wrong = 'lin_api_wrong_0000';
  const { result, out } = await setupWith({ answers: [wrong, KEY], checkLinear });
  assert.equal(tries, 2);
  assert.equal(result.linearKey, KEY);
  assert.ok(out.some((line) => /did not accept/.test(line)));
  assertNoKey(out, [KEY, wrong]);
});

test('a key with a space is refused before it is checked', async () => {
  let checked = 0;
  const { result } = await setupWith({ answers: ['lin api with spaces', KEY], checkLinear: async () => { checked += 1; } });
  assert.equal(checked, 1);
  assert.equal(result.linearKey, KEY);
});

test('a Linear error that repeats the key shows it with the key taken out', async () => {
  const checkLinear = async () => { throw new Error(`Linear said ${KEY} is bad`); };
  const { out } = await setupWith({ answers: [KEY, ''], checkLinear });
  assert.ok(out.some((line) => /\[key\] is bad/.test(line)));
  assertNoKey(out, [KEY]);
});

test('a Ctrl+C at the Linear question stops the setup, and nothing is returned to save', async () => {
  const { ask } = scriptedAsk([new SetupCancelled()]);
  await assert.rejects(runSetup({
    ask,
    say: () => {},
    current: {},
    getToken: async () => 'made-up-token',
    checkOrg: async () => {},
    checkLinear: async () => {},
  }), (err) => err instanceof SetupCancelled);
});

test('a missing GitHub login stops the setup with the message that says what to run', async () => {
  await assert.rejects(runSetup({
    ask: scriptedAsk([]).ask,
    say: () => {},
    current: {},
    getToken: async () => { throw new Error('No GitHub token. Set GITHUB_TOKEN, or run `gh auth login`.'); },
    checkOrg: async () => {},
    checkLinear: async () => {},
  }), (err) => /gh auth login/.test(err.message));
});

test('checkOrg asks GitHub for the organisation, sends the token only to GitHub, and fails when it is not shown', async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ data: { organization: null } }) };
  };
  await assert.rejects(checkOrg({ token: 'made-up-token', fetch }), (err) => /did not show the cellbauhaus organisation/.test(err.message));
  assert.equal(seen[0].url, 'https://api.github.com/graphql');
  assert.equal(seen[0].auth, 'Bearer made-up-token');
  assert.deepEqual(seen[0].body.variables, { login: 'cellbauhaus' });
});

test('checkOrg passes when GitHub shows the organisation', async () => {
  const fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ data: { organization: { login: 'cellbauhaus', viewerIsAMember: true } } }) });
  await checkOrg({ token: 'made-up-token', fetch });
});

test('checkOrg refuses a login that can see the organisation but is not a member of it', async () => {
  const fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ data: { organization: { login: 'cellbauhaus', viewerIsAMember: false } } }) });
  await assert.rejects(checkOrg({ token: 'made-up-token', fetch }), (err) => /did not show the cellbauhaus organisation/.test(err.message));
});

test('withKey replaces the key line, adds it when missing, and keeps the other lines', () => {
  assert.equal(withKey('', 'LINEAR_API_KEY', 'a'), 'LINEAR_API_KEY=a\n');
  assert.equal(withKey('WHATAMIEVENDOING_ORG=x\nLINEAR_API_KEY=old\n', 'LINEAR_API_KEY', 'new'), 'WHATAMIEVENDOING_ORG=x\nLINEAR_API_KEY=new\n');
});

test('saveSetup writes the key into .env in the own folder, with the file and folder modes, and no config.json', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'setup-save-'));
  try {
    const paths = { own: { settingsDir: join(dir, 'home'), envFile: join(dir, 'home', '.env') }, envFile: join(dir, 'home', '.env') };
    await saveSetup({ paths, linearKey: KEY });
    assert.equal(await readFile(paths.own.envFile, 'utf8'), `LINEAR_API_KEY=${KEY}\n`);
    assert.equal((await stat(paths.own.envFile)).mode & 0o777, 0o600);
    assert.equal((await stat(paths.own.settingsDir)).mode & 0o777, 0o700);
    assert.equal(existsSync(join(paths.own.settingsDir, 'config.json')), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('saveSetup keeps the other lines of an existing .env, and replaces only the key', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'setup-keep-'));
  try {
    const paths = { own: { settingsDir: dir, envFile: join(dir, '.env') }, envFile: join(dir, '.env') };
    await writeFile(paths.own.envFile, 'OTHER=keep\nLINEAR_API_KEY=old\n');
    await saveSetup({ paths, linearKey: KEY });
    assert.equal(await readFile(paths.own.envFile, 'utf8'), `OTHER=keep\nLINEAR_API_KEY=${KEY}\n`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a checkout .env is copied into the own file when the key is kept or replaced, and the checkout file is unchanged', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'setup-checkout-'));
  try {
    const checkout = join(dir, 'checkout.env');
    const text = 'GITHUB_TOKEN=made-up-gh\nLINEAR_API_KEY=made-up-old\n';
    await writeFile(checkout, text);
    // Enter keeps the saved key: the own file gets the checkout's settings, the checkout is not touched.
    const kept = { own: { settingsDir: join(dir, 'kept'), envFile: join(dir, 'kept', '.env') }, envFile: checkout };
    await saveSetup({ paths: kept, linearKey: undefined });
    assert.equal(await readFile(kept.own.envFile, 'utf8'), text);
    // A new key: the GitHub token stays, and the key is replaced once.
    const replaced = { own: { settingsDir: join(dir, 'new'), envFile: join(dir, 'new', '.env') }, envFile: checkout };
    await saveSetup({ paths: replaced, linearKey: KEY });
    assert.equal(await readFile(replaced.own.envFile, 'utf8'), `GITHUB_TOKEN=made-up-gh\nLINEAR_API_KEY=${KEY}\n`);
    assert.equal(await readFile(checkout, 'utf8'), text);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a skipped setup still writes an empty .env, so the next start does not ask again', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'setup-skip-'));
  try {
    const paths = { own: { settingsDir: dir, envFile: join(dir, '.env') }, envFile: join(dir, '.env') };
    await saveSetup({ paths, linearKey: undefined });
    assert.equal(await readFile(paths.own.envFile, 'utf8'), '');
    assert.equal((await stat(paths.own.envFile)).mode & 0o777, 0o600);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the prompt reads answers from input, and an end of input cancels the question in progress', async () => {
  const input = new PassThrough();
  const output = [];
  const prompt = makePrompt({ input, output: { write: (text) => output.push(text) } });
  const first = prompt.ask('Name: ');
  input.write('Ada\n');
  assert.equal(await first, 'Ada');
  const second = prompt.ask('Again: ');
  input.end();
  await assert.rejects(second, (err) => err instanceof SetupCancelled);
  assert.match(output.join(''), /Name: /);
});

test('a typed key is not on the screen, even after Enter and an Up arrow (history)', async () => {
  // A fake terminal: input says it is a TTY, so readline edits lines and keeps history as it does for a real one.
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => {};
  const shown = [];
  const prompt = makePrompt({ input, output: { write: (text) => shown.push(text) } });
  const answer = prompt.ask('Key: ', { secret: true });
  input.write(`${KEY}\r`);
  assert.equal(await answer, KEY);
  // Typed again before the next question: still muted, so it is not echoed.
  input.write(KEY);
  input.write('\x1b[A');
  await new Promise((resolve) => setImmediate(resolve));
  const next = prompt.ask('Name: ');
  input.write('\x1b[A\r');
  await next;
  prompt.close();
  assertNoKey(shown, [KEY]);
});

test('Ctrl+C during the key check (no question waiting): runSetup throws, so no key is returned to save', async () => {
  const { ask } = scriptedAsk([KEY]);
  const base = { ask, say: () => {}, current: {}, getToken: async () => 'made-up-token', checkOrg: async () => {} };
  // Ctrl+C lands during the key check: the flag is set by the check itself, so the cancel check must come after it.
  let cancelled = false;
  const checkLinear = async () => { cancelled = true; };
  await assert.rejects(runSetup({ ...base, checkLinear, cancelled: () => cancelled }), (err) => err instanceof SetupCancelled);
  const kept = await runSetup({ ...base, ask: scriptedAsk([KEY]).ask, checkLinear: async () => {}, cancelled: () => false });
  assert.equal(kept.linearKey, KEY);
});

test('a key pasted before the first question is not shown, and its text is not kept for the question', async () => {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => {};
  const shown = [];
  const prompt = makePrompt({ input, output: { write: (text) => shown.push(text) } });
  // Arrives while the GitHub check runs, before any question.
  input.write(KEY);
  await new Promise((resolve) => setImmediate(resolve));
  const answer = prompt.ask('Key: ', { secret: true });
  input.write('\r');
  // The typed-ahead text was cleared, so the empty Enter gives an empty answer.
  assert.equal(await answer, '');
  prompt.close();
  assertNoKey(shown, [KEY]);
});

test('the Linear question has no readline "> " prompt in front of it', async () => {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => {};
  const shown = [];
  const prompt = makePrompt({ input, output: { write: (text) => shown.push(text) } });
  const answer = prompt.ask('Linear key: ', { secret: true });
  input.write('\r');
  await answer;
  prompt.close();
  assert.equal(shown.join('').includes('> '), false);
});

test('the prompt cancel (Ctrl+C) rejects the question in progress', async () => {
  const input = new PassThrough();
  const prompt = makePrompt({ input, output: { write: () => {} } });
  const pending = prompt.ask('Key: ', { secret: true });
  prompt.cancel();
  await assert.rejects(pending, (err) => err instanceof SetupCancelled);
  prompt.close();
});

function assertNoKey(out, keys) {
  // Joined with nothing: a key echoed one character per write must still be found.
  const text = out.join('');
  for (const key of keys) assert.equal(text.includes(key), false, 'a key was printed');
}
