import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { DEFAULT_HIDDEN, nameKey } from './hidden-labels.js';

// config.json: the hidden-label lists, and the settings the setup saves (org, orgName, linearTeam).
const LIST_KEYS = ['hiddenLabels', 'hiddenLabelGroups'];
const ORG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]*$/;
const TEAM_PATTERN = /^[A-Za-z0-9]+$/;
const KNOWN_KEYS = [...LIST_KEYS, 'org', 'orgName', 'linearTeam'];

const fail = (path, what) => {
  throw new Error(`Config file ${path} ${what}`);
};

// Checks every key and returns the values the start uses. Messages name the file and the key, never the value.
function parseConfig(config, path) {
  for (const key of Object.keys(config)) {
    if (!KNOWN_KEYS.includes(key)) fail(path, `has an unknown key "${key}"`);
  }
  const [labels, groups] = LIST_KEYS.map((key) => {
    if (!(key in config)) return null;
    const list = config[key];
    if (!Array.isArray(list) || !list.every((item) => typeof item === 'string')) {
      fail(path, `has a bad "${key}": it must be a list of strings`);
    }
    return new Set(list.map(nameKey));
  });
  // A list left out keeps its default: Triage is hidden, and no labels are.
  const hidden = {
    labels: labels ?? new Set(),
    groups: groups ?? DEFAULT_HIDDEN.groups,
  };
  const text = (key, pattern) => {
    if (!(key in config)) return undefined;
    const value = config[key];
    if (typeof value !== 'string' || value.trim() === '' || (pattern && !pattern.test(value))) {
      fail(path, `has a bad "${key}": ${pattern ? 'use only letters, digits and hyphens' : 'it must be text'}`);
    }
    return value;
  };
  return {
    hidden,
    org: text('org', ORG_PATTERN),
    orgName: text('orgName'),
    linearTeam: text('linearTeam', TEAM_PATTERN),
  };
}

// Reads the file. A missing file is fine and gives the defaults; a broken one stops the start.
// `raw` is what the file holds, so a save can keep the keys it does not change.
export async function readConfig({ path }) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return { raw: {}, ...parseConfig({}, path) };
    throw new Error(`Cannot read config file ${path}: ${err.code ?? 'unknown error'}`);
  }
  let config;
  try {
    config = JSON.parse(text);
  } catch {
    // Not err.message: Node quotes pieces of the file in it.
    fail(path, 'is not valid JSON');
  }
  if (config === null || typeof config !== 'object' || Array.isArray(config)) fail(path, 'must hold one JSON object');
  return { raw: config, ...parseConfig(config, path) };
}

// Writes several files into one folder, made private (700). Each goes to a temporary name first and is renamed
// only when all of them are written, so a failure part way leaves the old files. `mode` is the file mode.
export async function saveFiles({ dir, files }) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temps = files.map((file) => ({ ...file, temp: join(dir, `.${file.name}.${process.pid}.tmp`) }));
  for (const file of temps) {
    await writeFile(file.temp, file.text, { mode: file.mode ?? 0o600 });
  }
  for (const file of temps) {
    await rename(file.temp, join(dir, file.name));
  }
}
