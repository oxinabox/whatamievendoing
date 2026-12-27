import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { listOrgs, runSetup, saveSetup, askTeam, withKey } from '../src/setup.js';
import { makePrompt, SetupCancelled } from '../src/prompt.js';
import { readConfig } from '../src/config.js';

// Made-up data only. The key is fake, and the tests check that it never reaches an output.
const KEY = 'lin_api_made_up_0000';
const ORGS = [{ login: 'example-org', name: 'Example Org' }, { login: 'other-org', name: null }];
const ROCK = { key: 'ROCK', name: 'Rocket' };
const OPS = { key: 'OPS', name: 'Operations' };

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
async function setupWith({ answers, teams = [ROCK], checkLinear, current = {} }) {
  const out = [];
  const { ask, asked } = scriptedAsk(answers);
  const result = await runSetup({
    ask,
    say: (line) => out.push(line),
    current,
    getToken: async () => 'made-up-token',
    listOrgs: async () => ORGS,
    checkLinear: checkLinear ?? (async () => teams),
  });
  return { result, out, asked };
}

test('happy path: an organisation by number, a Linear key, one team, and the default short name', async () => {
  const { result, asked } = await setupWith({ answers: ['1', KEY, ''] });
  assert.deepEqual(result, { org: 'example-org', orgName: 'example-org', linearKey: KEY, linearTeam: undefined });
  assert.equal(asked.length, 3, 'the team is not asked for with one team');
  assert.equal(asked[1].secret, true, 'the key is typed without echo');
});

test('an organisation can be typed as its login, for one the list does not show (single sign-on)', async () => {
  const { result } = await setupWith({ answers: ['sso-only-org', '', 'Example'] });
  assert.equal(result.org, 'sso-only-org');
  assert.equal(result.orgName, 'Example');
});

test('a bad choice is asked again, and only a real choice is taken', async () => {
  const { result, out } = await setupWith({ answers: ['9', '', '2', '', ''] });
  assert.equal(result.org, 'other-org');
  assert.ok(out.some((line) => /number from the list|organisation login/.test(line)));
});

test('skipping Linear saves no key, and the team is not asked for', async () => {
  const { result, asked } = await setupWith({ answers: ['1', '', ''] });
  assert.equal(result.linearKey, undefined);
  assert.equal(result.linearTeam, undefined);
  assert.equal(asked.length, 3);
});

test('a wrong key is refused, the person is asked again, and the key is not shown', async () => {
  let tries = 0;
  const checkLinear = async (key) => {
    tries += 1;
    if (key !== KEY) throw new Error('Linear did not accept the API key.');
    return [ROCK];
  };
  const wrong = 'lin_api_wrong_0000';
  const { result, out } = await setupWith({ answers: ['1', wrong, KEY, ''], checkLinear });
  assert.equal(tries, 2);
  assert.equal(result.linearKey, KEY);
  assert.ok(out.some((line) => /did not accept/.test(line)));
  assertNoKey(out, [KEY, wrong]);
});

test('a key with a space is refused before it is checked', async () => {
  let checked = 0;
  const { result } = await setupWith({ answers: ['1', 'lin api with spaces', KEY, ''], checkLinear: async () => { checked += 1; return [ROCK]; } });
  assert.equal(checked, 1);
  assert.equal(result.linearKey, KEY);
});

test('a Linear error that repeats the key shows it with the key taken out', async () => {
  const checkLinear = async () => { throw new Error(`Linear said ${KEY} is bad`); };
  const { out } = await setupWith({ answers: ['1', KEY, ''], checkLinear }).catch((err) => ({ out: [err.message] }));
  assertNoKey(out, [KEY]);
});

test('several teams: the person picks one by number or key, and it is saved as linearTeam', async () => {
  const { result, asked } = await setupWith({ answers: ['1', KEY, 'OPS', ''], teams: [ROCK, OPS] });
  assert.equal(result.linearTeam, 'OPS');
  assert.ok(asked.some((a) => /[Tt]eam/.test(a.question)));
});

test('a team typed that is not one of the teams is asked again', async () => {
  const { result } = await setupWith({ answers: ['1', KEY, 'NOPE', '2', ''], teams: [ROCK, OPS] });
  assert.equal(result.linearTeam, 'OPS');
});

test('the short name defaults to the login, and a typed one is kept', async () => {
  const { result } = await setupWith({ answers: ['1', '', 'Example Short'] });
  assert.equal(result.orgName, 'Example Short');
});

test('a Ctrl+C part way through the setup stops it, and nothing is returned to save', async () => {
  const answers = ['1'];
  // The Linear question is the one the person presses Ctrl+C on.
  const ask = async (question) => {
    if (question.startsWith('Linear')) throw new SetupCancelled();
    return answers.shift();
  };
  await assert.rejects(runSetup({
    ask,
    say: () => {},
    current: {},
    getToken: async () => 'made-up-token',
    listOrgs: async () => ORGS,
    checkLinear: async () => [ROCK],
  }), (err) => err instanceof SetupCancelled);
});

test('a missing GitHub login stops the setup with the message that says what to run', async () => {
  await assert.rejects(runSetup({
    ask: scriptedAsk([]).ask,
    say: () => {},
    current: {},
    getToken: async () => { throw new Error('No GitHub token. Set GITHUB_TOKEN, or run `gh auth login`.'); },
    listOrgs: async () => ORGS,
    checkLinear: async () => [ROCK],
  }), (err) => /gh auth login/.test(err.message));
});

test('askTeam alone asks for the team among several, and returns its key', async () => {
  const out = [];
  const { ask } = scriptedAsk(['ROCK']);
  assert.equal(await askTeam({ ask, say: (l) => out.push(l), teams: [ROCK, OPS] }), 'ROCK');
  assert.ok(out.some((line) => line.includes('ROCK (Rocket)')) && out.some((line) => line.includes('OPS (Operations)')));
});

test('withKey replaces the key line, adds it when missing, and keeps the other lines', () => {
  assert.equal(withKey('', 'LINEAR_API_KEY', 'a'), 'LINEAR_API_KEY=a\n');
  assert.equal(withKey('WHATAMIEVENDOING_ORG=x\nLINEAR_API_KEY=old\n', 'LINEAR_API_KEY', 'new'), 'WHATAMIEVENDOING_ORG=x\nLINEAR_API_KEY=new\n');
});

test('saveSetup writes config.json and .env into the own folder, with the file and folder modes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'setup-save-'));
  try {
    const paths = { own: { settingsDir: join(dir, 'home'), envFile: join(dir, 'home', '.env'), configFile: join(dir, 'home', 'config.json') } };
    await saveSetup({ paths, raw: { hiddenLabels: ['bug'] }, result: { org: 'example-org', orgName: 'Example', linearKey: KEY, linearTeam: 'OPS' } });
    const config = await readConfig({ path: paths.own.configFile });
    assert.equal(config.org, 'example-org');
    assert.equal(config.orgName, 'Example');
    assert.equal(config.linearTeam, 'OPS');
    assert.deepEqual([...config.hidden.labels], ['bug'], 'the lists already in the file are kept');
    assert.equal(await readFile(paths.own.envFile, 'utf8'), `LINEAR_API_KEY=${KEY}\n`);
    assert.equal((await stat(paths.own.envFile)).mode & 0o777, 0o600);
    assert.equal((await stat(paths.own.settingsDir)).mode & 0o777, 0o700);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('saveSetup with no key writes no .env at all', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'setup-nokey-'));
  try {
    const paths = { own: { settingsDir: dir, envFile: join(dir, '.env'), configFile: join(dir, 'config.json') } };
    await saveSetup({ paths, raw: {}, result: { org: 'example-org', orgName: 'example-org' } });
    await assert.rejects(stat(paths.own.envFile), (err) => err.code === 'ENOENT');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('listOrgs reads the organisations the login can see, and sends the token only to GitHub', async () => {
  const seen = [];
  const fetch = async (url, init) => {
    seen.push({ url, auth: init.headers.Authorization });
    const body = { data: { viewer: { organizations: { nodes: [{ login: 'example-org', name: null }, { login: 'other-org', name: 'Other' }] } } } };
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(body) };
  };
  assert.deepEqual(await listOrgs({ token: 'made-up-token', fetch }), [{ login: 'example-org', name: null }, { login: 'other-org', name: 'Other' }]);
  assert.equal(seen[0].url, 'https://api.github.com/graphql');
  assert.equal(seen[0].auth, 'Bearer made-up-token');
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

test('the prompt cancel (Ctrl+C) rejects the question in progress', async () => {
  const input = new PassThrough();
  const prompt = makePrompt({ input, output: { write: () => {} } });
  const pending = prompt.ask('Key: ', { secret: true });
  prompt.cancel();
  await assert.rejects(pending, (err) => err instanceof SetupCancelled);
  prompt.close();
});

function assertNoKey(out, keys) {
  const text = out.join('\n');
  for (const key of keys) assert.equal(text.includes(key), false, 'a key was printed');
}
