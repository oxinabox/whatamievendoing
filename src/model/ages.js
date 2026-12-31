// The two ages of a ticket, from its Linear history: since it was first in a cycle (open), and since its status last changed (waiting).
// The page works out the ages itself, so these are only times. A missing or unreadable time gives null, so a card gets no bolt.

// A time as given, when it reads as a date; null otherwise.
export const readable = (at) => (typeof at === 'string' && !Number.isNaN(Date.parse(at)) ? at : null);

const byTime = (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt);

export function ticketAges(issue) {
  const none = { openSince: null, waitingSince: null };
  // A snapshot saved before the history was kept has neither field.
  if (!issue.history || !issue.createdAt) return none;
  const created = readable(issue.createdAt);
  const changes = [...issue.history.nodes];
  if (created === null || changes.some((c) => readable(c.createdAt) === null)) return none;
  changes.sort(byTime);

  // A change of cycle is one that sets a cycle on either side. The ticket was in a cycle when created if its first change came from one,
  // or if it never changed cycle, since it is in this cycle now.
  const cycles = changes.filter((c) => c.fromCycleId !== null || c.toCycleId !== null);
  let openSince = cycles.length === 0 || cycles[0].fromCycleId !== null ? created : null;
  for (const c of cycles) {
    if (c.toCycleId === null) openSince = null; // no cycle: the age starts again when it is next added
    else if (openSince === null) openSince = c.createdAt;
  }

  const statuses = changes.filter((c) => c.toStateId !== null);
  const waitingSince = statuses.length > 0 ? statuses[statuses.length - 1].createdAt : created;
  return { openSince, waitingSince };
}
