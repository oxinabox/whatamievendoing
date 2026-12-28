import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_HIDDEN, nameKey } from './hidden-labels.js';

// config.json: the two hidden-label lists. Nothing else is set there.
const LIST_KEYS = ['hiddenLabels', 'hiddenLabelGroups'];

const fail = (path, what) => {
  throw new Error(`Config file ${path} ${what}`);
};

// Checks every key and returns the values the start uses. Messages name the file and the key, never the value.
function parseConfig(config, path) {
  for (const key of Object.keys(config)) {
    if (!LIST_KEYS.includes(key)) fail(path, `has an unknown key "${key}"`);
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
  return {
    hidden: {
      labels: labels ?? new Set(),
      groups: groups ?? DEFAULT_HIDDEN.groups,
    },
  };
}

// Reads the file. A missing file is fine and gives the defaults; a broken one stops the start.
export async function readConfig({ path }) {
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return parseConfig({}, path);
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
  return parseConfig(config, path);
}

// Writes several files into one folder, made private (700, also when it already existed). Each goes to a random
// temporary name, created exclusively, and is renamed only when all of them are written, so a failure part way
// leaves the old files and no temporary file. `mode` is the file mode.
export async function saveFiles({ dir, files }) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const tag = randomBytes(12).toString('hex');
  const temps = files.map((file) => ({ ...file, temp: join(dir, `.${file.name}.${tag}.tmp`) }));
  try {
    for (const file of temps) {
      await writeFile(file.temp, file.text, { mode: file.mode ?? 0o600, flag: 'wx' });
    }
    for (const file of temps) {
      await rename(file.temp, join(dir, file.name));
    }
  } catch (err) {
    await Promise.all(temps.map((file) => rm(file.temp, { force: true })));
    throw err;
  }
}
