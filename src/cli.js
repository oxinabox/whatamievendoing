import { execFile, spawn } from 'node:child_process';
import console from 'node:console';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { createConflictFiles } from './sources/conflict-files.js';
import { createGithubClient } from './sources/github-client.js';
import { fetchGithub } from './sources/github.js';
import { checkLinearKey } from './sources/linear-api.js';
import { installShutdown } from './shutdown.js';
import { linearSource, loadEnv } from './linear-source.js';
import { buildBoard } from './model/board.js';
import { readConfig } from './config.js';
import { browserEnv } from './browser.js';
import { SetupCancelled, makePrompt } from './prompt.js';
import { checkOrg, runSetup, saveSetup } from './setup.js';
import { ORG, settingsFrom } from './settings.js';
import { createStore } from './store.js';
import { startServer } from './server.js';
import { ensureOwnDataDir, resolvePaths } from './paths.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = join(root, 'web');
const refreshMs = 5 * 60 * 1000;
const DEFAULT_PORT = '8787';

const HELP = `whatamievendoing shows your GitHub PRs and Linear tickets as one board, with your own logins.

Usage:
  whatamievendoing          start the board. The first start asks what it needs, then opens the board.
  whatamievendoing setup    ask the setup questions again, then start the board.

Options:
  --port <number>   use another port than ${DEFAULT_PORT}
  --no-open         do not open the browser
  -h, --help        show this help
  -v, --version     show the version

Settings and data are saved in your own folders, not in the install. See the README.`;

// The command line, read without a side effect. Throws with a sentence a person can act on.
export function parseCli(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      strict: true,
      options: {
        port: { type: 'string', default: DEFAULT_PORT },
        'no-open': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (err) {
    throw new Error(`${err.message.split('. To specify')[0]}.`);
  }
  const { values, positionals } = parsed;
  if (positionals.length > 1 || (positionals.length === 1 && positionals[0] !== 'setup')) {
    throw new Error(`Unknown command "${positionals.join(' ')}". Use "setup" or no command.`);
  }
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`--port must be a number from 1 to 65535, not "${values.port}".`);
  }
  return {
    help: values.help,
    version: values.version,
    command: positionals[0] ?? 'start',
    port,
    noOpen: values['no-open'],
  };
}

async function githubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  // gh gets no Linear key: it has no use for one.
  const env = { ...process.env };
  delete env.LINEAR_API_KEY;
  try {
    // A time limit, so a stuck gh cannot hang the start.
    const { stdout } = await promisify(execFile)('gh', ['auth', 'token'], { timeout: 10_000, env });
    if (stdout.trim()) return stdout.trim();
  } catch (err) {
    // gh's own error is not shown, so no token can leak.
    if (err.code === 'ENOENT') {
      throw new Error('The GitHub CLI (gh) is not installed. Install it from cli.github.com, or set GITHUB_TOKEN, then start again.');
    }
  }
  throw new Error('No GitHub token. Set GITHUB_TOKEN, or run `gh auth login` once, then start again.');
}

// git is needed for the clones of the conflict checks. Checked first, with a sentence that says what to do.
async function checkGit() {
  try {
    await promisify(execFile)('git', ['--version'], { timeout: 10_000 });
  } catch {
    throw new Error('git is not installed, or is not on your PATH. Install git from git-scm.com, then start again.');
  }
}

// Opens the board in the browser. Windows has no opener here: the address is printed instead (use WSL there).
function openBrowser(url) {
  if (process.platform === 'win32') {
    console.log(`Open ${url} in your browser.`);
    return;
  }
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [url], { stdio: 'ignore', detached: true, env: browserEnv(process.env) });
  child.on('error', () => console.log(`Open ${url} in your browser.`));
  child.unref();
}

async function readVersion() {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  return pkg.version;
}

// Starts the board: the store, the server, and the first read. Returns once the board is up.
async function serve({ paths, settings, port, noOpen, token, loadLinear }) {
  const { org, hidden } = settings;
  const { graphql, rest } = createGithubClient({ token, fetch: globalThis.fetch });
  // The clones and saved file lists live in the data folder, which git ignores.
  const conflictFiles = createConflictFiles({ dataDir: paths.dataDir, token });
  // Installed before the first refresh, which may start git: Ctrl+C then stops that git too.
  let server = null;
  installShutdown({
    target: process,
    stop: async () => {
      await conflictFiles.close();
      if (server) await server.close();
      process.exit(0);
    },
  });
  const store = createStore({
    loadGithub: () => fetchGithub({ org, graphql, rest, conflictFiles }),
    loadLinear,
    build: (args) => buildBoard({ ...args, hidden }),
    intervalMs: refreshMs,
  });

  server = await startServer({ port, store, webDir }).catch((error) => {
    if (error.code !== 'EADDRINUSE') throw error;
    throw new Error(`Port ${port} is already in use. Pass --port with another number.`);
  });
  try {
    console.log(`Loading the board for ${org}...`);
    await store.refresh().catch((error) => {
      throw new Error(`The first board could not be built (${error?.name ?? 'unknown error'}).`);
    });
    console.log(`Board at ${server.url}. It refreshes every 5 minutes. Press Ctrl+C to stop.`);
    if (!noOpen) openBrowser(server.url);
  } catch (error) {
    await conflictFiles.close();
    await server.close();
    throw error;
  }
}

// The setup runs on `setup`, and on the first start when there is a terminal to ask in.
export function setupDue({ command, firstRun, interactive }) {
  return command === 'setup' || (firstRun && interactive);
}

async function start({ command, port, noOpen }) {
  await checkGit();
  const paths = resolvePaths({ env: process.env, home: homedir(), root });
  // Before anything writes to the data folder: the clones and the saved tickets.
  await ensureOwnDataDir(paths);
  // No .env anywhere means the first start: the setup asks for the Linear key, when there is a terminal to ask in.
  const firstRun = !existsSync(paths.envFile);
  // Loads .env first, so the settings below can come from it.
  loadEnv(paths);
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  if (command === 'setup' && !interactive) {
    throw new Error('whatamievendoing setup asks questions, so it needs a terminal. Run it in a terminal window.');
  }
  // Read once here, so a change to config.json needs a restart, as the README says.
  const settings = settingsFrom({ env: process.env, config: await readConfig({ path: paths.configFile }) });

  // One GitHub token for the whole start, the one the setup checks.
  const token = await githubToken();
  if (setupDue({ command, firstRun, interactive })) {
    const prompt = makePrompt({ input: process.stdin, output: process.stdout });
    try {
      const { linearKey } = await runSetup({
        ask: prompt.ask,
        say: console.log,
        current: { hasLinearKey: Boolean(process.env.LINEAR_API_KEY) },
        getToken: async () => token,
        checkOrg: (t) => checkOrg({ token: t, fetch: globalThis.fetch }).catch((err) => {
          throw new Error(`Could not see the ${ORG} organisation on GitHub (${err.message}). If it uses single sign-on, authorise this login for it on GitHub. Check the login with \`gh auth status\`, or set a working GITHUB_TOKEN.`);
        }),
        checkLinear: (apiKey) => checkLinearKey({ apiKey, fetch: globalThis.fetch }),
      });
      // Ctrl+C during the key check: nothing is saved, and the start stops.
      if (prompt.isCancelled()) throw new SetupCancelled();
      await saveSetup({ paths, linearKey });
      if (linearKey) process.env.LINEAR_API_KEY = linearKey;
      console.log(`Saved your settings in ${paths.own.settingsDir}.`);
      if (!process.env.LINEAR_API_KEY) console.log('Linear is skipped, so the board shows GitHub only. Run whatamievendoing setup to add a key.');
    } finally {
      // Closed before the board starts, so Ctrl+C later goes to the board's own shutdown.
      prompt.close();
    }
  }

  const loadLinear = linearSource({ paths, fetch: globalThis.fetch });
  await serve({ paths, settings, port, noOpen, token, loadLinear });
}

// Runs the command line. Returns the exit code. Every message is one readable sentence, never a stack.
export async function main(args) {
  let cli;
  try {
    cli = parseCli(args);
  } catch (err) {
    console.error(err.message);
    return 1;
  }
  if (cli.help) {
    console.log(HELP);
    return 0;
  }
  if (cli.version) {
    console.log(await readVersion());
    return 0;
  }
  try {
    await start(cli);
    return 0;
  } catch (err) {
    // A cancelled setup says that nothing was saved, so its message is already the right sentence.
    console.error(err.message);
    return 1;
  }
}
