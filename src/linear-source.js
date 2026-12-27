import { existsSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { createLinearLoader } from './sources/linear-api.js';

// Loads the .env file (the variables already set in the environment win), then returns this run's Linear loader.
// A missing .env is fine. Call it before reading any other setting from the environment.
export function linearSource({ paths, fetch = globalThis.fetch }) {
  if (existsSync(paths.envFile)) process.loadEnvFile(paths.envFile);
  return createLinearLoader({
    apiKey: process.env.LINEAR_API_KEY,
    staticPath: join(paths.dataDir, 'linear.json'),
    fetch,
  });
}
