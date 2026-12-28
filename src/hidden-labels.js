// Names of the Linear labels and label groups the board leaves off every ticket. A name matches whole, ignoring
// case and the spaces at its ends. The lists are read from config.json in config.js.
export const nameKey = (name) => name.trim().toLowerCase();

// Hides nothing. The board's own default when it is given no lists.
export const NOTHING_HIDDEN = { labels: new Set(), groups: new Set() };

// What a person with no lists of their own gets: the Triage group is hidden.
export const DEFAULT_HIDDEN = { labels: new Set(), groups: new Set([nameKey('Triage')]) };
