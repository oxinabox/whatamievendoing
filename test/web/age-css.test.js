/* global URL */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const cards = readFileSync(new URL('../../web/css/cards.css', import.meta.url), 'utf8');
const bolt = readFileSync(new URL('../../web/bolt.js', import.meta.url), 'utf8');
const rule = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return cards.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? null;
};

test('both bolt layers take no pointer, so the bolt never covers the words or catches the mouse', () => {
  assert.match(rule('.age-under, .age-over'), /pointer-events: none/);
});

test('the glow sits under the words and the bolt over the card edge: the card is its own stacking context', () => {
  assert.match(cards, /\.age-under \{ z-index: -1; \}/);
  assert.match(cards, /\.age-over \{ z-index: 1; \}/);
  assert.match(cards, /\.age-lightning \.card \{ isolation: isolate; \}/, 'only while the switch is on');
});

test('the view buttons and Age Lightning each take their own row, so they stay put whatever the status text is', () => {
  const status = readFileSync(new URL('../../web/css/status.css', import.meta.url), 'utf8');
  assert.match(status, /\.board-chrome \.view-switch \{[^}]*flex: none[^}]*\}/);
  assert.match(status, /\.board-chrome \.view-switch \{[^}]*flex-basis: 100%/);
  assert.match(status, /\.board-chrome \.age-switch \{ flex: none; \}/, 'as wide as its words, not a whole row');
});

test('the Age Lightning switch shows a focus ring when its box has keyboard focus', () => {
  const status = readFileSync(new URL('../../web/css/status.css', import.meta.url), 'utf8');
  assert.match(status, /\.board-chrome \.age-switch:has\(input:focus-visible\) \{\s*outline: 3px solid var\(--focus\)/);
});

test('the bolt and glow take their colours from theme tokens, never from a hex in the code', () => {
  assert.match(rule('.age-bolt'), /stroke: var\(--outline\)/);
  assert.match(rule('.age-glow'), /stroke: var\(--age-glow\)/);
  assert.match(bolt, /var\(--age-white\) \$\{heat\}%, var\(--age-purple\)/);
  assert.doesNotMatch(cards.slice(cards.indexOf('The age bolt')), /#[0-9a-f]{3,6}\b/i);
});
