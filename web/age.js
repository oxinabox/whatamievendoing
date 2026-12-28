// The two ages of a card, as a share of the way round: 0 is nothing, 1 is all the way. Both use plain clock days, weekends included.
// Half of all PRs are done within about a day, so the curve is steep early: 6 to 12 hours is the same step as 4 to 5 weeks.

export const FIRST_CAP = 84; // days for the first age (open) to go all the way round
export const SECOND_CAP = 42; // days for the second age (waiting) to reach full colour
const K = 0.8;

// The share for `days` at `cap`. A missing age (null) or one from clocks that differ (negative) is 0.
export function ageShare(cap, days) {
  if (days === null || !(days > 0)) return 0;
  return Math.min(1, Math.log(1 + days / K) / Math.log(1 + cap / K));
}

const DAY_MS = 86_400_000;

// Days from a time to now, as a number. Null when the time is missing or does not read as a date.
export function daysSince(at, now) {
  if (typeof at !== 'string') return null;
  const then = Date.parse(at);
  return Number.isNaN(then) ? null : (now - then) / DAY_MS;
}

// The two ages of a node in days, or null when it has none: a draft, a branch, or a missing time gives no bolt and no words.
export function agesOf(node, now) {
  const open = daysSince(node.openSince, now), waiting = daysSince(node.waitingSince, now);
  return open === null || waiting === null ? null : { open, waiting };
}

// The bolt's shares for a node, or null for no bolt.
export function sharesOf(node, now) {
  const ages = agesOf(node, now);
  return ages && { open: ageShare(FIRST_CAP, ages.open), waiting: ageShare(SECOND_CAP, ages.waiting) };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// A span in words, rounded down: hours under a day, days under two weeks, then weeks.
export function spanText(days) {
  const hours = Math.floor(days * 24);
  if (!(hours >= 1)) return 'less than an hour';
  if (hours < 24) return plural(hours, 'hour');
  const whole = Math.floor(days);
  return whole < 14 ? plural(whole, 'day') : plural(Math.floor(whole / 7), 'week');
}

// The words for both ages, one line each, as the tooltip shows them. Null when the card has no ages.
// A PR: ["Open for 3 weeks,", "waiting for the reviewer for 5 days"]. An approved PR: ["Open for 3 weeks,", "approved 5 days ago"].
// A ticket: ["In cycles for 3 weeks,", "In Progress for 5 days"]. A PR with only its first part has one line.
export function ageLines(node, now) {
  const ages = agesOf(node, now);
  if (!ages) return null;
  if (node.kind === 'ticket') return [`In cycles for ${spanText(ages.open)},`, `${node.status} for ${spanText(ages.waiting)}`];
  if (node.kind !== 'pr') return null;
  const open = `Open for ${spanText(ages.open)}`;
  if (node.approved) return [`${open},`, `approved ${spanText(ages.waiting)} ago`];
  const who = { reviewer: 'the reviewer', author: 'the author' }[node.turn];
  return who ? [`${open},`, `waiting for ${who} for ${spanText(ages.waiting)}`] : [open];
}

// The same words on one line, as a screen reader hears them. Null when the card has no ages.
export function ageLine(node, now) {
  return ageLines(node, now)?.join(' ') ?? null;
}
