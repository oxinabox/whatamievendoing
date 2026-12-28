import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { saveFiles } from './config.js';
import { createGithubClient } from './sources/github-client.js';
import { ORG } from './settings.js';
import { SetupCancelled } from './prompt.js';

// Asks whether this login can see the organisation. Throws when it cannot; the message says what to do.
export async function checkOrg({ token, fetch = globalThis.fetch }) {
  const { graphql } = createGithubClient({ token, fetch });
  const data = await graphql('query Org($login: String!) { organization(login: $login) { login viewerIsAMember } }', { login: ORG });
  // Being a member is what lets the search see the organisation's private PRs, so a non-member is refused too.
  if (!data?.organization?.viewerIsAMember) throw new Error(`GitHub did not show the ${ORG} organisation.`);
}

// The first-run questions: the GitHub login, and the Linear key, which can be skipped. The organisation is fixed.
// Each answer is kept in memory; saveSetup runs at the end, so a Ctrl+C part way saves nothing.
// `ask(question, { secret })` gives one answer, and throws SetupCancelled when the person stops.
// `say(line)` prints a line. A key is never passed to `say` or put in an error: the output cannot show it.
// `cancelled()` says whether Ctrl+C came during a check that no question was waiting for: then no key is returned.
export async function runSetup({ ask, say, current, getToken, checkOrg, checkLinear, cancelled }) {
  // 1. GitHub. getToken throws with the message that says what to run.
  const token = await getToken();
  // 2. The organisation. checkOrg throws with what to do when this login cannot see it.
  await checkOrg(token);

  // 3. Linear key, which can be skipped. It is checked with one small query before it is kept.
  let linearKey;
  say("Linear is optional. To connect it, make a read-only personal API key in Linear's account settings.");
  for (;;) {
    const question = current.hasLinearKey ? 'Linear key (Enter keeps the saved one): ' : 'Linear key (Enter to skip): ';
    const answer = (await ask(question, { secret: true })).trim();
    if (answer === '') break;
    if (/\s/.test(answer)) {
      say('A key has no spaces. Paste it again, or press Enter to skip.');
      continue;
    }
    try {
      await checkLinear(answer);
      linearKey = answer;
      break;
    } catch (err) {
      // The key is taken out of the message, in case a source repeats it.
      say(String(err.message).replaceAll(answer, '[key]'));
      say('Paste it again, or press Enter to skip.');
    }
  }
  if (cancelled()) throw new SetupCancelled();
  return { linearKey };
}

// The .env text with LINEAR_API_KEY set to `value`: the old key line is replaced, the other lines are kept.
export function withKey(text, name, value) {
  const lines = text.split('\n').filter((line) => line.trim() !== '' && !line.startsWith(`${name}=`));
  lines.push(`${name}=${value}`);
  return `${lines.join('\n')}\n`;
}

// Saves the key into the person's own .env (mode 600). It starts from the .env in use, so a checkout's other
// settings (its GitHub token, say) are copied over, and the checkout's file is left as it is. The file is written
// even without a key, so a skipped setup is not asked again: the file's presence marks the setup as done.
export async function saveSetup({ paths, linearKey }) {
  const old = existsSync(paths.envFile) ? await readFile(paths.envFile, 'utf8') : '';
  const text = linearKey ? withKey(old, 'LINEAR_API_KEY', linearKey) : old;
  await saveFiles({ dir: paths.own.settingsDir, files: [{ name: '.env', text, mode: 0o600 }] });
}
