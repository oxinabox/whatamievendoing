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
