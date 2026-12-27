#!/usr/bin/env node
import { execFile, spawn } from 'node:child_process';
import console from 'node:console';
import { homedir } from 'node:os';
import process from 'node:process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { createGithubClient } from '../src/sources/github-client.js';
import { fetchGithub } from '../src/sources/github.js';
import { createConflictFiles } from '../src/sources/conflict-files.js';
import { installShutdown } from '../src/shutdown.js';
import { linearSource, loadEnv } from '../src/linear-source.js';
import { fetchTeams } from '../src/sources/linear-api.js';
import { buildBoard } from '../src/model/board.js';
import { readConfig } from '../src/config.js';
import { chooseTeam, settingsFrom } from '../src/settings.js';
import { browserEnv } from '../src/browser.js';
import { createStore } from '../src/store.js';
import { startServer } from '../src/server.js';
import { resolvePaths } from '../src/paths.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const webDir = join(root, 'web');
const paths = resolvePaths({ env: process.env, home: homedir(), root });
const refreshMs = 5 * 60 * 1000;

async function githubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    // A time limit, so a stuck gh cannot hang the start.
    const { stdout } = await promisify(execFile)('gh', ['auth', 'token'], { timeout: 10_000 });
    if (stdout.trim()) return stdout.trim();
  } catch {
    // Fall through to the message below. gh's own error is not shown, so no token can leak.
  }
  throw new Error('No GitHub token. Set GITHUB_TOKEN, or run `gh auth login`.');
}

function openBrowser(url) {
  const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const child = spawn(opener, [url], { stdio: 'ignore', detached: true, env: browserEnv(process.env) });
  child.on('error', () => console.log(`Open ${url} in your browser.`));
  child.unref();
}

async function main() {
  const { values } = parseArgs({
    options: { port: { type: 'string', default: '8787' }, 'no-open': { type: 'boolean', default: false } },
  });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`--port must be a number from 1 to 65535, not "${values.port}".`);
  }

  // Loads .env first, so the settings below can come from it.
  loadEnv(paths);
  // Read once here, so a change to config.json needs a restart, as the README says.
  const settings = settingsFrom({ env: process.env, config: await readConfig({ path: paths.configFile }) });
  const { org, orgName, hidden } = settings;
  if (!org) throw new Error('Set WHATAMIEVENDOING_ORG to the GitHub organisation to watch, in the environment or in config.json.');

  const token = await githubToken();
  // With a Linear key, the team is chosen before the first read, so the board never shows another team's cycle.
  let teamKey;
  if (process.env.LINEAR_API_KEY) {
    const choice = chooseTeam({ linearTeam: settings.linearTeam, teams: await fetchTeams({ apiKey: process.env.LINEAR_API_KEY, fetch: globalThis.fetch }) });
    if (choice.choose) throw new Error(`You are in several Linear teams: ${choice.choose.join(', ')}. Set linearTeam in config.json to one of them.`);
    teamKey = choice.key;
  }
  const loadLinear = linearSource({ paths, teamKey, fetch: globalThis.fetch });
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
    build: (args) => buildBoard({ ...args, hidden, orgName }),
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
    if (!values['no-open']) openBrowser(server.url);
  } catch (error) {
    await conflictFiles.close();
    await server.close();
    throw error;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
