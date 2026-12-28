import { existsSync } from 'node:fs';
import { chmod, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

// Where one person's settings and data live. An installed package is replaced at every update, so none of it
// goes in the package folder. A checkout still works: its own .env, config.json and data/ are used when the
// person's folder has none. Writing always goes to the person's folder (`own`). An empty variable counts as unset.
// Makes the person's own data folder private before anything is written to it. A checkout's data/ is left alone.
export async function ensureOwnDataDir(paths) {
  if (paths.dataDir !== paths.own.dataDir) return;
  await mkdir(paths.dataDir, { recursive: true, mode: 0o700 });
  await chmod(paths.dataDir, 0o700);
}

export function resolvePaths({ env, home, root, exists = existsSync }) {
  const wh = env.WHATAMIEVENDOING_HOME || '';
  const xdgConfig = env.XDG_CONFIG_HOME || '';
  const xdgData = env.XDG_DATA_HOME || '';
  let settingsDir = join(home, '.config', 'whatamievendoing');
  if (wh) settingsDir = wh;
  else if (xdgConfig) settingsDir = join(xdgConfig, 'whatamievendoing');
  let dataDir = join(home, '.local', 'share', 'whatamievendoing');
  if (wh) dataDir = join(wh, 'data');
  else if (xdgData) dataDir = join(xdgData, 'whatamievendoing');

  const own = {
    settingsDir,
    envFile: join(settingsDir, '.env'),
    configFile: join(settingsDir, 'config.json'),
    dataDir,
  };
  // The person's own file or folder if it exists, else the checkout's copy if that exists, else the own path.
  const pick = (ownPath, repoPath) => (!exists(ownPath) && exists(repoPath) ? repoPath : ownPath);
  return {
    settingsDir,
    envFile: pick(own.envFile, join(root, '.env')),
    configFile: pick(own.configFile, join(root, 'config.json')),
    dataDir: pick(own.dataDir, join(root, 'data')),
    own,
  };
}
