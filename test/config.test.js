import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { readConfig } from '../src/config.js';
import { DEFAULT_HIDDEN } from '../src/hidden-labels.js';

const tempDir = await mkdtemp(join(tmpdir(), 'config-'));
const writeTemp = async (name, text) => {
  const path = join(tempDir, name);
  await writeFile(path, text);
  return path;
};

test('no file hides only the Triage group, and sets no organisation', async () => {
  const config = await readConfig({ path: join(tempDir, 'missing.json') });
  assert.deepEqual(config.hidden, DEFAULT_HIDDEN);
  assert.deepEqual([...config.hidden.groups], ['triage']);
  assert.equal(config.hidden.labels.size, 0);
  assert.equal(config.org, undefined);
  assert.equal(config.orgName, undefined);
  assert.equal(config.linearTeam, undefined);
});

test('the names are kept lower case, with the spaces at the ends taken off', async () => {
  const path = await writeTemp('names.json', JSON.stringify({ hiddenLabels: ['  Ready For Work ', 'bug'], hiddenLabelGroups: ['Triage'] }));
  const { hidden } = await readConfig({ path });
  assert.deepEqual([...hidden.labels], ['ready for work', 'bug']);
  assert.deepEqual([...hidden.groups], ['triage']);
});

test('a group list left out of the file keeps the Triage group hidden', async () => {
  const path = await writeTemp('only-labels.json', JSON.stringify({ hiddenLabels: ['bug'] }));
  const { hidden } = await readConfig({ path });
  assert.deepEqual([...hidden.labels], ['bug']);
  assert.deepEqual([...hidden.groups], ['triage']);
});

test('an empty group list shows the Triage group', async () => {
  const path = await writeTemp('empty-groups.json', JSON.stringify({ hiddenLabelGroups: [] }));
  const { hidden } = await readConfig({ path });
  assert.equal(hidden.groups.size, 0);
});

test('bad JSON throws an Error that names the file and not the text', async () => {
  const path = await writeTemp('bad.json', '{ "hiddenLabels": SECRETWORD');
  await assert.rejects(readConfig({ path }), (err) => err instanceof Error
    && err.message.includes(path) && /JSON/.test(err.message) && !err.message.includes('SECRETWORD'));
});

test('a file that is not an object throws an Error that names the file', async () => {
  const path = await writeTemp('list.json', '["Triage"]');
  await assert.rejects(readConfig({ path }), (err) => err instanceof Error && err.message.includes(path));
});

test('a list that is not an array of strings throws an Error that names the file and the list', async () => {
  const cases = [{ hiddenLabels: 'Triage' }, { hiddenLabelGroups: [1] }, { hiddenLabels: null }, { hiddenLabelGroups: [['Triage']] }];
  for (const [i, body] of cases.entries()) {
    const path = await writeTemp(`wrong-${i}.json`, JSON.stringify(body));
    await assert.rejects(readConfig({ path }), (err) => err instanceof Error
      && err.message.includes(path) && /hidden(Labels|LabelGroups)/.test(err.message));
  }
});

test('an unknown key throws an Error that names the file and the key', async () => {
  const path = await writeTemp('unknown.json', JSON.stringify({ hiddenLabelGroup: ['Triage'] }));
  await assert.rejects(readConfig({ path }), (err) => err instanceof Error
    && err.message.includes(path) && err.message.includes('hiddenLabelGroup'));
});

test('org, orgName and linearTeam are read when they are text', async () => {
  const path = await writeTemp('settings.json', JSON.stringify({ org: 'example-org', orgName: 'Example', linearTeam: 'ROCK' }));
  const config = await readConfig({ path });
  assert.equal(config.org, 'example-org');
  assert.equal(config.orgName, 'Example');
  assert.equal(config.linearTeam, 'ROCK');
});

test('a bad org, orgName or linearTeam throws an Error that names the file and the key', async () => {
  const cases = [{ org: 'two/parts' }, { org: '' }, { org: 3 }, { linearTeam: 'RO CK' }, { linearTeam: ['ROCK'] }, { orgName: '' }];
  for (const [i, body] of cases.entries()) {
    const path = await writeTemp(`bad-setting-${i}.json`, JSON.stringify(body));
    const key = Object.keys(body)[0];
    await assert.rejects(readConfig({ path }), (err) => err instanceof Error
      && err.message.includes(path) && err.message.includes(key));
  }
});

test('the committed config.json is valid and hides the Triage group', async () => {
  const path = fileURLToPath(new URL('../config.json', import.meta.url));
  const text = await readFile(path, 'utf8');
  assert.deepEqual(JSON.parse(text), { hiddenLabels: [], hiddenLabelGroups: ['Triage'] });
  const { hidden } = await readConfig({ path });
  assert.deepEqual([...hidden.groups], ['triage']);
  assert.equal(hidden.labels.size, 0);
});
