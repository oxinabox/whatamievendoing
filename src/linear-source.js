import { existsSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { createLinearLoader } from './sources/linear-api.js';

// Loads the .env file. Variables already set in the environment win. A missing .env is fine.
export function loadEnv(paths) {
  if (existsSync(paths.envFile)) process.loadEnvFile(paths.envFile);
}

// This run's Linear loader, for the key in the environment and the team the start chose.
export function linearSource({ paths, teamKey, fetch = globalThis.fetch }) {
  return createLinearLoader({
    apiKey: process.env.LINEAR_API_KEY,
    teamKey,
    staticPath: join(paths.dataDir, 'linear.json'),
    fetch,
  });
}
