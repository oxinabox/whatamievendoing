// The GitHub organisation the board watches. WHATAMIEVENDOING_ORG overrides it, for tests.
export const ORG = 'cellbauhaus';

// The values the start uses: the environment first, then the built-in organisation and config.json.
export function settingsFrom({ env, config }) {
  return { org: env.WHATAMIEVENDOING_ORG || ORG, hidden: config.hidden };
}
