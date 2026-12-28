import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, FakeEvent } from './fake-dom.js';
import { createCanvas } from '../../web/canvas.js';
import { createTip } from '../../web/tip.js';
import { dressCard } from '../../web/cards.js';
import { singles } from './sweep-board.js';

const env = installDom();
const KEY = 'whatamievendoing.canvas.3';
const GROUPS = [{ id: 'g', title: 'Group G' }];
const CARD = { width: 200, height: 110 };
const DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

function renderCard(data) {
  const el = env.document.createElement('a');
  el.className = 'card';
  el.size = { ...CARD };
  el.textContent = data.title;
  return el;
}

// A PR that has both ages, from `days` ago: it left draft that long ago and its turn last changed one day ago.
const aged = (id, extra = {}) => ({
  id, kind: 'pr', title: id, url: `https://example.test/${id}`, group: 'g', subgroup: null, extra: false, avatarUrl: null,
  turn: 'reviewer', approved: false, openSince: ago(21), waitingSince: ago(1), ...extra,
});
const bare = (id) => ({
  id, kind: 'pr', title: id, url: `https://example.test/${id}`, group: 'g', subgroup: null, extra: false, avatarUrl: null,
  turn: 'draft', approved: false, openSince: null, waitingSince: null,
});
const boardOf = (nodes) => ({ builtAt: '2026-12-22T10:00:00Z', sources: {}, groups: GROUPS, bundles: singles(nodes), nodes, links: [] });
const storageOf = (state) => {
  const map = new Map();
  if (state) map.set(KEY, JSON.stringify(state));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
};

function makeCanvas(storage, bolts = true) {
  const root = env.newRoot();
  const canvas = createCanvas({
    root,
    renderCard,
    createLinks: () => ({ update() {} }),
    createBlobs: () => ({ update() {} }),
    storage,
    bolts,
  });
  const world = root.children[0];
  const cards = world.children.find((c) => c.className === 'canvas-bundles');
  return { canvas, root, world, cards };
}

const cardsOf = (cards) => cards.children.map((b) => [b.dataset.bundle, b.style.transform]);
const bundleOf = (cards, id) => cards.children.find((s) => s.dataset.bundle === id);
const cardIn = (bundle) => bundle.children[0].children[0].children[0];
const bolts = (card) => card.children.filter((c) => c.classList.contains('age-under') || c.classList.contains('age-over'));
const boltOf = (card) => card.children.at(-1).children[0];
const pointerDown = (root, card, x, y) => root.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, clientX: x, clientY: y, timeStamp: 0, target: card }));
const pointerMove = (x, y, t = 10) => env.window.dispatchEvent(new FakeEvent('pointermove', { pointerId: 1, clientX: x, clientY: y, timeStamp: t }));
const pointerUp = (x, y) => env.window.dispatchEvent(new FakeEvent('pointerup', { pointerId: 1, clientX: x, clientY: y, timeStamp: 40 }));

test('a card with both ages gets its bolt, its words and its tooltip; a card with none gets none of them', () => {
  const { canvas, cards } = makeCanvas(storageOf(null));
  canvas.show(boardOf([aged('a'), bare('b')]));
  const a = cardIn(bundleOf(cards, 'a')), b = cardIn(bundleOf(cards, 'b'));
  assert.equal(bolts(a).length, 2);
  assert.match(a.attributes['aria-label'], /Open 3 weeks, waiting for the reviewer 1 day\./);
  assert.equal(JSON.parse(a.attributes['data-tip']).length, 1);
  assert.equal(bolts(b).length, 0);
  assert.equal(b.attributes['data-tip'], undefined);
  assert.doesNotMatch(b.attributes['aria-label'], /Open/);
});

test('with the switch off there are no bolts, but the words and the tooltip stay', () => {
  const { canvas, cards } = makeCanvas(storageOf(null), false);
  canvas.show(boardOf([aged('a')]));
  const a = cardIn(bundleOf(cards, 'a'));
  assert.equal(bolts(a).length, 0);
  assert.match(a.attributes['aria-label'], /Open 3 weeks/);
  assert.equal(JSON.parse(a.attributes['data-tip']).length, 1);
});

test('ticking the switch draws every bolt at once with no card moving, and unticking removes them', () => {
  const storage = storageOf({ view: { x: 0, y: 0, k: 1 }, nodes: { a: [0, 450, false, 0], b: [400, 450, false, 0] } });
  const { canvas, cards } = makeCanvas(storage, false);
  canvas.show(boardOf([aged('a'), aged('b')]));
  env.runFrames();
  const before = cardsOf(cards);
  canvas.setBolts(true);
  assert.equal(bolts(cardIn(bundleOf(cards, 'a'))).length, 2);
  assert.equal(bolts(cardIn(bundleOf(cards, 'b'))).length, 2);
  assert.deepEqual(cardsOf(cards), before, 'no card moved');
  canvas.setBolts(false);
  assert.equal(bolts(cardIn(bundleOf(cards, 'a'))).length, 0);
});

test('with the switch off the bolt is never worked on: switching off removes the layers once, and a refresh leaves the cards alone', () => {
  const { canvas, cards } = makeCanvas(storageOf(null), true);
  canvas.show(boardOf([aged('a')]));
  const a = cardIn(bundleOf(cards, 'a'));
  assert.equal(bolts(a).length, 2);
  canvas.setBolts(false);
  assert.equal(bolts(a).length, 0);
  canvas.show(boardOf([aged('a')]));
  const again = cardIn(bundleOf(cards, 'a'));
  assert.equal(again.ageKey, undefined, 'dressBolt is not called while the switch is off');
  canvas.setBolts(true);
  assert.equal(bolts(cardIn(bundleOf(cards, 'a'))).length, 2, 'ticking again draws it, even though the ages did not change');
});

test('the card is its own stacking context only while the switch is on', () => {
  const { canvas, root } = makeCanvas(storageOf(null), false);
  canvas.show(boardOf([aged('a')]));
  assert.equal(root.classList.contains('age-lightning'), false);
  canvas.setBolts(true);
  assert.equal(root.classList.contains('age-lightning'), true);
  canvas.setBolts(false);
  assert.equal(root.classList.contains('age-lightning'), false);
});

test('a refresh with the switch on draws the bolts of the new board, and with it off draws none', () => {
  const { canvas, cards } = makeCanvas(storageOf(null), false);
  canvas.show(boardOf([aged('a')]));
  canvas.setBolts(true);
  canvas.show(boardOf([aged('a')]));
  assert.equal(bolts(cardIn(bundleOf(cards, 'a'))).length, 2);
  canvas.setBolts(false);
  canvas.show(boardOf([aged('a')]));
  assert.equal(bolts(cardIn(bundleOf(cards, 'a'))).length, 0);
});

test('a refresh draws every bolt again, so the ages move on while the page is open', () => {
  const { canvas, cards } = makeCanvas(storageOf(null));
  canvas.show(boardOf([aged('a')]));
  env.runFrames();
  const before = boltOf(cardIn(bundleOf(cards, 'a')));
  canvas.show(boardOf([aged('a')]));
  env.runFrames();
  assert.notEqual(boltOf(cardIn(bundleOf(cards, 'a'))), before);
});

test('a zoom does not draw any bolt again', () => {
  const { canvas, root, cards } = makeCanvas(storageOf({ view: { x: 0, y: 0, k: 1 }, nodes: {} }));
  canvas.show(boardOf([aged('a'), aged('b')]));
  env.runFrames();
  const before = [boltOf(cardIn(bundleOf(cards, 'a'))), boltOf(cardIn(bundleOf(cards, 'b')))];
  root.dispatchEvent(new FakeEvent('wheel', { deltaX: 0, deltaY: -40, deltaMode: 0, ctrlKey: true, clientX: 10, clientY: 10 }));
  env.flush(16);
  env.runFrames();
  assert.deepEqual([boltOf(cardIn(bundleOf(cards, 'a'))), boltOf(cardIn(bundleOf(cards, 'b')))], before);
});

test('hovering a card with ages opens its words in the tooltip, and a card with none opens nothing', () => {
  const root = env.newRoot();
  const tip = createTip(root);
  const aCard = renderCard(aged('a')), bCard = renderCard(bare('b'));
  dressCard(aCard, aged('a'), Date.now(), [0, 0, 0, 0]);
  dressCard(bCard, bare('b'), Date.now(), [0, 0, 0, 0]);
  tip.enter(aCard, { clientX: 5, clientY: 5, buttons: 0 });
  assert.equal(tip.el.classList.contains('open'), true);
  assert.equal(tip.el.children[0].textContent, 'Open 3 weeks, waiting for the reviewer 1 day');
  tip.hide();
  tip.enter(bCard, { clientX: 9, clientY: 9, buttons: 0 });
  assert.equal(tip.el.classList.contains('open'), false);
});

test('a drag does not draw any bolt again, and the drop draws them at rest', () => {
  const storage = storageOf({ view: { x: 0, y: 0, k: 1 }, nodes: { a: [0, 450, false, 0], b: [400, 450, false, 0] } });
  const { canvas, root, cards } = makeCanvas(storage);
  canvas.show(boardOf([aged('a'), aged('b')]));
  env.runFrames();
  const a = cardIn(bundleOf(cards, 'a'));
  const during = boltOf(a);
  pointerDown(root, a, 0, 450);
  pointerMove(90, 450);
  env.runFrames();
  pointerMove(120, 450, 20);
  env.runFrames();
  assert.equal(boltOf(a), during, 'no bolt is drawn while the card is held');
  pointerUp(120, 450);
  env.runFrames();
  assert.equal(bolts(cardIn(bundleOf(cards, 'a'))).length, 2, 'the bolts are still there when the drop settles');
});
