import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { saveFiles } from './config.js';
import { createGithubClient } from './sources/github-client.js';

// The organisations this login can see, as { login, name }.
export async function listOrgs({ token, fetch = globalThis.fetch }) {
  const { graphql } = createGithubClient({ token, fetch });
  const data = await graphql('query { viewer { organizations(first: 100) { nodes { login name } } } }');
  const nodes = data?.viewer?.organizations?.nodes;
  if (!Array.isArray(nodes)) throw new Error('GitHub answer has the wrong shape: the organisations are missing');
  return nodes.map(({ login, name }) => ({ login, name: name || null }));
}

// The first-run questions. Each answer is kept in memory; the caller saves them all at the end, so a Ctrl+C part way
// saves nothing. `ask(question, { secret })` gives one answer, and throws SetupCancelled when the person stops.
// `say(line)` prints a line. A key is never passed to `say` or put in an error: the output cannot show it.

const LOGIN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

// A number from the list, or (when `typed` is allowed) any text. Asks again until the answer is one of those.
async function askChoice(ask, say, { question, options, typed }) {
  for (;;) {
    const answer = (await ask(question)).trim();
    if (/^\d+$/.test(answer)) {
      const picked = options[Number(answer) - 1];
      if (picked !== undefined) return picked;
    } else if (typed && LOGIN_PATTERN.test(answer)) {
      return answer;
    } else if (!typed && options.includes(answer)) {
      return answer;
    }
    say(typed ? 'Type a number from the list, or an organisation login.' : 'Type a number from the list, or one of the keys.');
  }
}

// The team step, when several teams are open. Returns the team key the person picks.
export async function askTeam({ ask, say, teams }) {
  say('Your Linear teams:');
  teams.forEach((team, i) => say(`  ${i + 1}. ${team.key} (${team.name})`));
  return askChoice(ask, say, { question: 'Team (number or key): ', options: teams.map((team) => team.key), typed: false });
}

export async function runSetup({ ask, say, current, getToken, listOrgs, checkLinear }) {
  // 1. GitHub. getToken throws with the message that says what to run.
  const token = await getToken();

  // 2. Organisation.
  const orgs = await listOrgs(token);
  say('Organisations this login can see:');
  orgs.forEach((org, i) => say(`  ${i + 1}. ${org.login}${org.name ? ` (${org.name})` : ''}`));
  say('An organisation with single sign-on needs this login authorised for it. If it is not listed, type its login.');
  const org = await askChoice(ask, say, {
    question: 'Organisation (number or login): ',
    options: orgs.map((o) => o.login),
    typed: true,
  });

  // 3. Linear key, which can be skipped. It is checked with one small query before it is kept.
  let linearKey;
  let teams = null;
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
      teams = await checkLinear(answer);
      linearKey = answer;
      break;
    } catch (err) {
      // The key is taken out of the message, in case a source repeats it.
      say(String(err.message).replaceAll(answer, '[key]'));
      say('Paste it again, or press Enter to skip.');
    }
  }

  // 4. Linear team, only when the key has several.
  let linearTeam;
  if (teams && teams.length > 1) linearTeam = await askTeam({ ask, say, teams });

  // 5. Short name for the group titles, with the default offered.
  const fallback = current.orgName || org;
  const typedName = (await ask(`Short name for the organisation in the group titles [${fallback}]: `)).trim();
  return { org, orgName: typedName || fallback, linearKey, linearTeam };
}

// The .env text with LINEAR_API_KEY set to `value`: the old key line is replaced, the other lines are kept.
export function withKey(text, name, value) {
  const lines = text.split('\n').filter((line) => line.trim() !== '' && !line.startsWith(`${name}=`));
  lines.push(`${name}=${value}`);
  return `${lines.join('\n')}\n`;
}

// Saves the answers into the person's own folder. `raw` is the config file's content, so keys the setup does not
// change are kept. Nothing is written when the setup gave no key.
export async function saveSetup({ paths, raw, result }) {
  const config = { ...raw, org: result.org, orgName: result.orgName };
  if (result.linearTeam) config.linearTeam = result.linearTeam;
  const files = [{ name: 'config.json', text: `${JSON.stringify(config, null, 2)}\n` }];
  if (result.linearKey) {
    const old = existsSync(paths.own.envFile) ? await readFile(paths.own.envFile, 'utf8') : '';
    files.push({ name: '.env', text: withKey(old, 'LINEAR_API_KEY', result.linearKey), mode: 0o600 });
  }
  await saveFiles({ dir: paths.own.settingsDir, files });
}
