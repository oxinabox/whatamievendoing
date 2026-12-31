import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, FakeEvent } from '../canvas/fake-dom.js';
import { createLightning, LIGHTNING_KEY } from '../../web/lightning.js';

const env = installDom();
const storageOf = (value, { get = true, set = true } = {}) => {
  const map = new Map(value === undefined ? [] : [[LIGHTNING_KEY, value]]);
  return {
    map,
    getItem: (k) => { if (!get) throw new Error('blocked'); return map.get(k) ?? null; },
    setItem: (k, v) => { if (!set) throw new Error('full'); map.set(k, String(v)); },
  };
};
const tick = (box, on) => {
  box.checked = on;
  box.dispatchEvent(new FakeEvent('change', {}));
};
const boxOf = (label) => label.children.find((c) => c.localName === 'input');

test('the switch is off until ticked, when nothing is saved', () => {
  const lightning = createLightning({ doc: env.document, storage: storageOf(), onChange: () => {} });
  assert.equal(lightning.on(), false);
  assert.equal(boxOf(lightning.label).checked, false);
  assert.equal(lightning.label.children[1].textContent, 'Age Lightning');
});

test('ticking it turns it on, tells the page, and saves the choice', () => {
  const storage = storageOf();
  const seen = [];
  const lightning = createLightning({ doc: env.document, storage, onChange: (on) => seen.push(on) });
  tick(boxOf(lightning.label), true);
  assert.equal(lightning.on(), true);
  assert.deepEqual(seen, [true]);
  assert.equal(storage.map.get(LIGHTNING_KEY), '1');
});

test('unticking it turns it off again and saves that', () => {
  const storage = storageOf();
  const seen = [];
  const lightning = createLightning({ doc: env.document, storage, onChange: (on) => seen.push(on) });
  tick(boxOf(lightning.label), true);
  tick(boxOf(lightning.label), false);
  assert.equal(lightning.on(), false);
  assert.deepEqual(seen, [true, false]);
  assert.equal(storage.map.get(LIGHTNING_KEY), '0');
});

test('the saved choice is remembered: a new page starts ticked', () => {
  const storage = storageOf();
  tick(boxOf(createLightning({ doc: env.document, storage, onChange: () => {} }).label), true);
  const again = createLightning({ doc: env.document, storage, onChange: () => {} });
  assert.equal(again.on(), true);
  assert.equal(boxOf(again.label).checked, true);
});

test('a broken or missing saved value counts as off', () => {
  for (const value of ['yes', 'true', '', undefined]) {
    assert.equal(createLightning({ doc: env.document, storage: storageOf(value), onChange: () => {} }).on(), false, String(value));
  }
});

test('storage that cannot be read counts as off', () => {
  const lightning = createLightning({ doc: env.document, storage: storageOf('1', { get: false }), onChange: () => {} });
  assert.equal(lightning.on(), false);
});

test('storage that cannot be saved still works until the page reloads', () => {
  const seen = [];
  const lightning = createLightning({ doc: env.document, storage: storageOf(undefined, { set: false }), onChange: (on) => seen.push(on) });
  tick(boxOf(lightning.label), true);
  assert.equal(lightning.on(), true);
  assert.deepEqual(seen, [true]);
});
