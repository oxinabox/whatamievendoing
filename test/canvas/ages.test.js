import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom, FakeEvent } from './fake-dom.js';
import { createCanvas } from '../../web/canvas.js';
import { createTip } from '../../web/tip.js';
import { dressCard } from '../../web/cards.js';
import { singles } from './sweep-board.js';

const env = installDom();
const KEY = 'whatamievendoing.canvas.4';
const GROUPS = [{ id: 'g', title: 'Group G' }];
const CARD = { width: 200, height: 110 };
const DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();

// Each card's size is read through this counter. Bolt work reads it first, so a count of 0 means no bolt work was done.
const reads = { size: 0 };
function renderCard(data) {
  const el = env.document.createElement('a');
  el.className = 'card';
  el.size = { ...CARD };
  Object.defineProperty(el, 'offsetWidth', { get() { reads.size += 1; return CARD.width; } });
  Object.defineProperty(el, 'offsetHeight', { get() { reads.size += 1; return CARD.height; } });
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
  assert.match(a.attributes['aria-label'], /Open for 3 weeks, waiting for the reviewer for 1 day\./);
  assert.deepEqual(JSON.parse(a.attributes['data-tip']), ['Open for 3 weeks,', 'waiting for the reviewer for 1 day']);
  assert.equal(bolts(b).length, 0);
  assert.equal(b.attributes['data-tip'], undefined);
  assert.doesNotMatch(b.attributes['aria-label'], /Open/);
});

test('with the switch off there are no bolts, but the words and the tooltip stay', () => {
  const { canvas, cards } = makeCanvas(storageOf(null), false);
  canvas.show(boardOf([aged('a')]));
  const a = cardIn(bundleOf(cards, 'a'));
  assert.equal(bolts(a).length, 0);
  assert.match(a.attributes['aria-label'], /Open for 3 weeks/);
  assert.equal(JSON.parse(a.attributes['data-tip'])[0], 'Open for 3 weeks,');
});

test('ticking the switch draws every bolt at once with no card moving, and unticking removes them', () => {
  const storage = storageOf({ view: { x: 0, y: 0, k: 1 }, nodes: { a: [0, 450, false, 'g/', 200, 110], b: [400, 450, false, 'g/', 200, 110] } });
  const { canvas, cards } = makeCanvas(storage, false);
  canvas.show(boardOf([aged('a'), aged('b')]));
  env.runFrames();
  assert.deepEqual(JSON.parse(storage.map.get(KEY)).nodes.b.slice(0, 2), [400, 450], 'the saved places are kept, so they are the ones drawn');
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

// Length of a polyline's points attribute: the bolt's glow, which runs along the bolt's share of the card's edge.
const lengthOf = (points) => {
  const pts = points.split(' ').map((p) => p.split(',').map(Number));
  return pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
};
const fillOf = (card) => bolts(card).find((c) => c.classList.contains('age-over')).children[0].children.find((e) => e.attributes.class === 'age-bolt').attributes.style;

test('a card the refresh did not change gets a longer bolt, a new colour and new words once the clock moves on, on the same board', () => {
  const realNow = Date.now;
  let clock = Date.parse('2026-12-27T12:00:00Z');
  Date.now = () => clock;
  try {
    const { canvas, cards } = makeCanvas(storageOf(null), true);
    const board = boardOf([aged('a')]); // the same board object, shown twice
    canvas.show(board);
    const before = cardIn(bundleOf(cards, 'a'));
    const glowOf = (card) => card.children[0].children[0].children[0].attributes.points; // under layer, its svg, the polyline
    const [len1, fill1, words1] = [lengthOf(glowOf(before)), fillOf(before), before.attributes['aria-label']];
    clock += 10 * DAY;
    canvas.show(board);
    const after = cardIn(bundleOf(cards, 'a'));
    const [len2, fill2, words2] = [lengthOf(glowOf(after)), fillOf(after), after.attributes['aria-label']];
    assert.ok(len2 > len1, `the bolt grew: ${len1} to ${len2}`);
    assert.notEqual(fill2, fill1, 'the colour moved on');
    assert.notEqual(words2, words1, 'the words moved on');
    assert.match(words2, /Open for 4 weeks, waiting for the reviewer for 11 days\./);
  } finally {
    Date.now = realNow;
  }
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
  assert.deepEqual(tip.el.children.map((line) => line.textContent), ['Open for 3 weeks,', 'waiting for the reviewer for 1 day']);
  tip.hide();
  tip.enter(bCard, { clientX: 9, clientY: 9, buttons: 0 });
  assert.equal(tip.el.classList.contains('open'), false);
});

test('no bolt work at all during a drag or a zoom: no card size is read', () => {
  const storage = storageOf({ view: { x: 0, y: 0, k: 1 }, nodes: { a: [0, 450, false, 'g/', 200, 110], b: [400, 450, false, 'g/', 200, 110] } });
  const { canvas, root, cards } = makeCanvas(storage);
  canvas.show(boardOf([aged('a'), aged('b')]));
  env.runFrames();
  reads.size = 0;
  const a = cardIn(bundleOf(cards, 'a'));
  pointerDown(root, a, 0, 450);
  pointerMove(90, 450);
  env.runFrames();
  pointerMove(150, 450, 20);
  env.runFrames();
  assert.equal(reads.size, 0, 'the drag read no size');
  pointerUp(150, 450); // the release is when the bolts are drawn again, so the count starts over after it
  env.runFrames();
  reads.size = 0;
  root.dispatchEvent(new FakeEvent('wheel', { deltaX: 0, deltaY: -40, deltaMode: 0, ctrlKey: true, clientX: 10, clientY: 10 }));
  env.flush(16);
  env.runFrames();
  assert.equal(reads.size, 0, 'the zoom read no size');
});

test('the switch flipped during a drag draws nothing until the release', () => {
  const storage = storageOf({ view: { x: 0, y: 0, k: 1 }, nodes: { a: [0, 450, false, 'g/', 200, 110], b: [400, 450, false, 'g/', 200, 110] } });
  const { canvas, root, cards } = makeCanvas(storage, false);
  canvas.show(boardOf([aged('a'), aged('b')]));
  env.runFrames();
  const a = cardIn(bundleOf(cards, 'a'));
  assert.equal(bolts(a).length, 0);
  pointerDown(root, a, 0, 450);
  pointerMove(90, 450);
  env.runFrames();
  reads.size = 0;
  canvas.setBolts(true);
  assert.equal(reads.size, 0, 'the switch read no size mid-drag');
  assert.equal(bolts(a).length, 0, 'no bolt is drawn mid-drag');
  pointerUp(90, 450);
  env.runFrames();
  assert.equal(bolts(cardIn(bundleOf(cards, 'a'))).length, 2, 'the bolts are drawn at the release');
});

test('a board that changes during a drag is drawn at the release: a PR that turned into a draft loses its bolt and its ages', () => {
  const storage = storageOf({ view: { x: 0, y: 0, k: 1 }, nodes: { a: [0, 450, false, 'g/', 200, 110], b: [400, 450, false, 'g/', 200, 110] } });
  const { canvas, root, cards } = makeCanvas(storage);
  canvas.show(boardOf([aged('a'), aged('b')]));
  env.runFrames();
  const a = cardIn(bundleOf(cards, 'a'));
  assert.equal(bolts(a).length, 2);
  pointerDown(root, a, 0, 450);
  pointerMove(90, 450);
  env.runFrames();
  reads.size = 0;
  canvas.show(boardOf([bare('a'), aged('b')])); // a refresh arrives mid-drag: a is a draft now
  assert.equal(reads.size, 0, 'the refresh mid-drag read no size: the bolts wait for the release');
  pointerMove(120, 450, 20);
  env.runFrames();
  pointerUp(120, 450);
  env.runFrames();
  const after = cardIn(bundleOf(cards, 'a'));
  assert.equal(bolts(after).length, 0, 'no bolt on the draft');
  assert.doesNotMatch(after.attributes['aria-label'], /Open/, 'no age words on the draft');
  assert.equal(after.attributes['data-tip'], undefined, 'no age tooltip on the draft');
});

test('a drop that pushes the card next to it off the seam takes the touching side off at once, not at the next redraw', () => {
  const storage = storageOf(null);
  const { canvas, root, cards } = makeCanvas(storage);
  canvas.show(boardOf([aged('a'), aged('b')]));
  env.runFrames();
  const { view, nodes: at } = JSON.parse(storage.map.get(KEY));
  // Drop a so its right edge lands exactly on b's left edge: b is then pushed 10 units away, so nothing touches at rest.
  const sx = at.a[0] + 100 + view.x, sy = at.a[1] + 55 + view.y;
  const tx = sx + (at.b[0] - 200 - at.a[0]);
  const a = cardIn(bundleOf(cards, 'a'));
  pointerDown(root, a, sx, sy);
  pointerMove(tx, sy);
  pointerMove(tx, sy, 20);
  pointerUp(tx, sy);
  const saved = JSON.parse(storage.map.get(KEY)).nodes;
  assert.ok(saved.b[0] > at.b[0] + 5, `b was pushed away: ${at.b[0]} to ${saved.b[0]}`);
  const padOf = (card) => JSON.parse(card.ageKey)[1];
  assert.deepEqual(padOf(a), [0, 0, 0, 0], 'a has no touching side once the drop lands');
  assert.deepEqual(padOf(cardIn(bundleOf(cards, 'b'))), [0, 0, 0, 0], 'b has no touching side once the drop lands');
});

test('a drag does not draw any bolt again, and the drop draws them at rest', () => {
  const storage = storageOf({ view: { x: 0, y: 0, k: 1 }, nodes: { a: [0, 450, false, 'g/', 200, 110], b: [400, 450, false, 'g/', 200, 110] } });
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
