/* global getComputedStyle */
// The sticker bolt (the person's pick): one flat, fat zigzag round a card's edge, with a navy outline. Its length is the open
// age, its colour the waiting age, and a violet glow grows behind it. Everything is in px of the card's border box, starting
// at the top left corner and running clockwise, so the card's size and zoom never change it.
const SVG_NS = 'http://www.w3.org/2000/svg';
const f = (n) => n.toFixed(2);

// The zigzag round the whole border, as [x, y] corners. `inset` is how far its middle line lies inside the card's outer edge,
// `pad` adds to it on each side (top, right, bottom, left; see touchPads), `amp` how far it swings, `step` about how far apart
// the jags are, `jog` how much each jag cuts back (0 to .5).
export function zigzag({ W, H, inset = 4.5, amp = 3.5, step = 44, jog = 0.12, pad = [0, 0, 0, 0] }) {
  const [t, r, b, l] = pad.map((v) => inset + v);
  const w = W - l - r, h = H - t - b;
  const sides = [[l, t, 1, 0, w], [W - r, t, 0, 1, h], [W - r, H - b, -1, 0, w], [l, H - b, 0, -1, h]];
  const pts = [];
  for (const [x, y, dx, dy, len] of sides) {
    const n = Math.max(2, Math.round(len / step)), s = len / n;
    const at = (d, out) => [x + dx * d + dy * out, y + dy * d - dx * out]; // out > 0 is away from the card's middle
    pts.push(at(0, 0));
    for (let i = 1; i < n; i += 1) pts.push(at(i * s + jog * s, amp), at(i * s - jog * s, -amp));
  }
  pts.push(pts[0]);
  return pts;
}

// How far each side of a card steps back (top, right, bottom, left) where another card touches it, so two bolts never share a
// seam. `boxes` maps a card id to its place in the board's units, which the canvas already has: nothing is measured here.
// Cards count as touching within `near` units. Work it out once per layout, not per frame.
export function touchPads(boxes, back = 2.5, near = 6) {
  const pads = new Map();
  for (const [id, a] of boxes) {
    const pad = [0, 0, 0, 0];
    for (const [other, b] of boxes) {
      if (other === id) continue;
      const across = b.x < a.x + a.width - near && b.x + b.width > a.x + near;
      const along = b.y < a.y + a.height - near && b.y + b.height > a.y + near;
      if (across && Math.abs(b.y + b.height - a.y) < near) pad[0] = back;
      if (along && Math.abs(b.x - (a.x + a.width)) < near) pad[1] = back;
      if (across && Math.abs(b.y - (a.y + a.height)) < near) pad[2] = back;
      if (along && Math.abs(b.x + b.width - a.x) < near) pad[3] = back;
    }
    pads.set(id, pad);
  }
  return pads;
}

const lengths = (pts) => pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));

// The first `share` (0 to 1) of a line of points.
export function first(pts, share) {
  const ls = lengths(pts);
  let left = Math.min(1, Math.max(0, share)) * ls.reduce((a, b) => a + b, 0);
  if (left <= 0) return [];
  const out = [pts[0]];
  for (let i = 0; i < ls.length; i += 1) {
    if (left < ls[i]) {
      const t = left / ls[i];
      out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]);
      return out;
    }
    out.push(pts[i + 1]);
    left -= ls[i];
  }
  return out;
}

// The `d` of a solid bolt along the points: `width` thick, running out to a sharp point over its last `tip` px.
export function ribbon(pts, width, tip = 26) {
  if (pts.length < 2) return '';
  const total = lengths(pts).reduce((a, b) => a + b, 0);
  const body = first(pts, Math.max(0, 1 - tip / total));
  const line = body.length ? [...body, ...pts.slice(body.length - 1)] : pts;
  const p = line.filter((q, i) => i === 0 || Math.hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) > 0.01);
  if (p.length < 2) return ''; // a very fresh card's bolt is a dot: nothing to draw, and no direction to read
  let s = 0;
  const left = [], right = [];
  const dir = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  p.forEach((q, i) => {
    if (i) s += Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]);
    const half = (width / 2) * (tip > 0 ? Math.min(1, (total - s) / tip) : 1);
    const d0 = i ? dir(p[i - 1], q) : dir(q, p[1]), d1 = i < p.length - 1 ? dir(q, p[i + 1]) : d0;
    const n = [-(d0[1] + d1[1]), d0[0] + d1[0]], l = Math.hypot(...n) || 1;
    const m = Math.min(1.9, 2 / l); // sharp corners stay sharp, but never run off into a spike
    const o = [(n[0] / l) * half * m, (n[1] / l) * half * m];
    left.push([q[0] + o[0], q[1] + o[1]]);
    right.push([q[0] - o[0], q[1] - o[1]]);
  });
  return `M${[...left, ...right.reverse()].map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
}

// A card's size and border, read in one go. Read every card's before drawing any: a read after a write makes the browser
// lay the page out again, once per card.
export function measureBolt(card) {
  const cs = getComputedStyle(card);
  return { W: card.offsetWidth, H: card.offsetHeight, left: -parseFloat(cs.borderLeftWidth) || 0, top: -parseFloat(cs.borderTopWidth) || 0 };
}

// An svg over the card's border box, as wide and high as the card itself. Append it to `layer`.
export function sheet(layer, box, cls) {
  const { W, H } = box;
  const svg = layer.ownerDocument.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ class: cls, width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  Object.assign(svg.style, { position: 'absolute', overflow: 'visible', left: `${box.left}px`, top: `${box.top}px` });
  layer.append(svg);
  const add = (tag, attrs) => {
    const e = layer.ownerDocument.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    svg.append(e);
    return e;
  };
  return { svg, add, W, H };
}

const removeLayers = (card) => {
  for (const layer of [...card.children].filter((c) => c.classList.contains('age-under') || c.classList.contains('age-over'))) layer.remove();
};

// Takes a card's bolt off, for the switch going off. The next drawing starts again, whatever it was.
export function clearBolt(card) {
  removeLayers(card);
  card.ageKey = undefined;
}

// Draws the bolt over a card, replacing what was drawn before. `shares` is { open, waiting } as sharesOf gives it, or null for
// no bolt; `pad` is the card's touching sides; `box` is measureBolt's reading, or null when the switch is off. Both layers
// take no pointer, and the glow sits under the words. A card whose inputs did not change since last time is left alone.
export function dressBolt(card, shares, pad = [0, 0, 0, 0], box = null) {
  const key = JSON.stringify([shares && [Math.round(shares.open * 1000), Math.round(shares.waiting * 1000)], pad, box]);
  if (card.ageKey === key) return;
  card.ageKey = key;
  removeLayers(card);
  if (!box || !shares || !(shares.open > 0)) return;
  const under = card.ownerDocument.createElement('span');
  under.className = 'age-under';
  const over = card.ownerDocument.createElement('span');
  over.className = 'age-over';
  card.prepend(under);
  card.append(over);
  const { add, W, H } = sheet(over, box, 'age-sheet');
  const line = first(zigzag({ W, H, pad }), shares.open);
  const w = shares.waiting;
  sheet(under, box, 'age-sheet').add('polyline', {
    class: 'age-glow',
    points: line.map((p) => p.join()).join(' '),
    'stroke-width': 8 + 8 * w,
    'stroke-opacity': 0.25 + 0.65 * w,
    style: `filter: blur(${(2 + 3 * w).toFixed(2)}px)`,
  });
  // Purple when fresh, white when old: a colour mix of two theme tokens, so both schemes follow the theme.
  const heat = Math.round(w * 100);
  add('path', { class: 'age-bolt', d: ribbon(line, 6), style: `fill: color-mix(in srgb, var(--age-white) ${heat}%, var(--age-purple))` });
}
