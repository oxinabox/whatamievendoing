/* global document */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installDom } from '../canvas/fake-dom.js';
import { dressBolt, first, measureBolt, ribbon, touchPads, zigzag } from '../../web/bolt.js';
import { ageShare, FIRST_CAP, SECOND_CAP } from '../../web/age.js';

const W = 240, H = 150;
const length = (pts) => pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
const box = (x, y, width = 100, height = 50) => ({ x, y, width, height });

test('the zigzag runs round the card from the top left corner and closes on itself, inside the card', () => {
  const pts = zigzag({ W, H });
  assert.deepEqual(pts[0], [4.5, 4.5]);
  assert.deepEqual(pts.at(-1), pts[0]);
  for (const [x, y] of pts) {
    assert.ok(x >= 0 && x <= W && y >= 0 && y <= H, `${x},${y} is inside the card`);
  }
});

test('the zigzag leaves room for touching sides: a padded side sits further in', () => {
  const plain = zigzag({ W, H });
  const padded = zigzag({ W, H, pad: [2.5, 0, 0, 0] });
  assert.ok(Math.min(...padded.map((p) => p[1])) > Math.min(...plain.map((p) => p[1])) + 2);
});

test('first() takes the share of the line: nothing at 0, all of it at 1, half the length at one half', () => {
  const line = zigzag({ W, H });
  assert.deepEqual(first(line, 0), []);
  assert.ok(Math.abs(length(first(line, 1)) - length(line)) < 1e-9);
  assert.ok(Math.abs(length(first(line, 0.5)) - length(line) / 2) < 1e-6);
});

test('the ribbon is a closed path of the bolt, sharp at its tip', () => {
  const d = ribbon(first(zigzag({ W, H }), 0.5), 6);
  assert.match(d, /^M[\d.\s-]+(L[\d.\s-]+)*Z$/);
  assert.equal(ribbon([], 6), '');
});

test('touching sides: two cards less than 6 apart step their facing sides back by 2.5, and nothing else', () => {
  const pads = touchPads(new Map([
    ['a', box(0, 0)],
    ['b', box(104, 0)], // 4 to the right of a
    ['c', box(300, 0)], // far away
    ['d', box(0, 54)], // 4 below a
    ['e', box(106, 60)], // 6 to the right of a, which is not touching
  ]));
  assert.deepEqual(pads.get('a'), [0, 2.5, 2.5, 0]);
  assert.deepEqual(pads.get('b'), [0, 0, 0, 2.5]);
  assert.deepEqual(pads.get('c'), [0, 0, 0, 0]);
  assert.deepEqual(pads.get('d'), [2.5, 0, 0, 0]);
  assert.deepEqual(pads.get('e'), [0, 0, 0, 0]);
});

test('a card that touches none of the others keeps all four sides, and a card with no neighbours has no pad at all', () => {
  const pads = touchPads(new Map([['only', box(0, 0)]]));
  assert.deepEqual(pads.get('only'), [0, 0, 0, 0]);
});

test('a bolt is two layers, one under the words and one over the edge, and the bolt is replaced, not added to', () => {
  installDom();
  globalThis.getComputedStyle = () => ({ borderLeftWidth: '3px', borderTopWidth: '3px' });
  const card = document.createElement('a');
  card.className = 'card';
  card.size = { width: W, height: H };
  card.append(document.createElement('span'));

  const box = { W, H, left: -3, top: -3 };
  dressBolt(card, { open: 0.5, waiting: 0.25 }, undefined, box);
  dressBolt(card, { open: 0.5, waiting: 0.25 }, undefined, box);
  const layers = card.children.filter((c) => c.classList.contains('age-under') || c.classList.contains('age-over'));
  assert.equal(layers.length, 2);
  assert.ok(card.children[0].classList.contains('age-under'));
  assert.ok(card.children.at(-1).classList.contains('age-over'));
  const bolt = card.children.at(-1).children[0].children.find((e) => e.attributes.class === 'age-bolt');
  assert.match(bolt.attributes.style, /fill: color-mix\(in srgb, var\(--age-white\) 25%, var\(--age-purple\)\)/);
  assert.equal(card.children.at(-1).children[0].attributes['aria-hidden'], 'true');
});

test('a card with no bolt, or a first age of 0, has no layers at all', () => {
  installDom();
  globalThis.getComputedStyle = () => ({ borderLeftWidth: '3px', borderTopWidth: '3px' });
  const card = document.createElement('a');
  card.size = { width: W, height: H };
  const box = { W, H, left: -3, top: -3 };
  dressBolt(card, { open: 0.5, waiting: 0.5 }, undefined, box);
  dressBolt(card, null, undefined, box);
  assert.equal(card.children.length, 0);
  dressBolt(card, { open: 0, waiting: 0.5 }, undefined, box);
  assert.equal(card.children.length, 0);
});

test('a card that is only a second old draws its bolt without crashing, and so do a minute and an hour', () => {
  installDom();
  const box = { W, H, left: -3, top: -3 };
  for (const seconds of [1, 60, 3600]) {
    const card = document.createElement('a');
    const shares = { open: ageShare(FIRST_CAP, seconds / 86_400), waiting: ageShare(SECOND_CAP, seconds / 86_400) };
    assert.doesNotThrow(() => dressBolt(card, shares, undefined, box), `${seconds} seconds`);
  }
});

test('a ribbon with one point left after the duplicates go has no path, rather than a crash', () => {
  assert.equal(ribbon([[5, 5], [5, 5]], 6), '');
  assert.equal(ribbon([[5, 5]], 6), '');
});

test('with the switch off there is no box, so no bolt is drawn whatever the ages are', () => {
  installDom();
  const card = document.createElement('a');
  dressBolt(card, { open: 0.5, waiting: 0.5 }, undefined, null);
  assert.equal(card.children.length, 0);
});

test('a card whose ages, touching sides and size have not changed is not drawn again', () => {
  installDom();
  const card = document.createElement('a');
  const box = { W, H, left: -3, top: -3 };
  dressBolt(card, { open: 0.5, waiting: 0.25 }, [2.5, 0, 0, 0], box);
  const drawn = card.children[1];
  dressBolt(card, { open: 0.5004, waiting: 0.2501 }, [2.5, 0, 0, 0], box);
  assert.equal(card.children[1], drawn, 'the same layer is kept: the change is under a thousandth of a share');
  dressBolt(card, { open: 0.5, waiting: 0.25 }, [0, 0, 0, 0], box);
  assert.notEqual(card.children[1], drawn, 'a change of touching side is drawn');
});

test('measureBolt reads the size and the border of a card in one place', () => {
  installDom();
  globalThis.getComputedStyle = () => ({ borderLeftWidth: '2px', borderTopWidth: '1px' });
  const card = { offsetWidth: 200, offsetHeight: 110 };
  assert.deepEqual(measureBolt(card), { W: 200, H: 110, left: -2, top: -1 });
});
