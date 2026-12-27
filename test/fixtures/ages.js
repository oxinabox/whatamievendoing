// Made-up snapshots that cover every age case: fresh, middling, full on both, old but just turned, a draft, a blocker
// outside the cycle, and a bundle of cards that touch. Nothing here is a real ticket, repository or person. Built from the
// templates in github.json and linear.json, so the shapes are the ones the board reads.
/* global URL */
import { readFileSync } from 'node:fs';

const DAY = 86_400_000;
const github = JSON.parse(readFileSync(new URL('./github.json', import.meta.url), 'utf8'));
const linear = JSON.parse(readFileSync(new URL('./linear.json', import.meta.url), 'utf8'));

export const NOW = Date.parse('2026-12-27T12:00:00Z');
const at = (days) => new Date(NOW - days * DAY).toISOString();
const copy = (value) => JSON.parse(JSON.stringify(value));

const PR_T = github.prs[0];
const ISSUE_T = linear.data.issues.nodes[0];

// A PR made from the template: `days` old, a ready-for-review or review request at the given days ago, and the rest.
function pr(number, { created, draft = false, timeline = [], ci = 'SUCCESS', approvedAt = null }) {
  const p = copy(PR_T);
  Object.assign(p, {
    number,
    title: `Made-up change ${number}`,
    url: `https://github.com/acme/rocket/pull/${number}`,
    isDraft: draft,
    createdAt: at(created),
    updatedAt: at(0.1),
    ci,
    pushes: [],
    timelineItems: { nodes: timeline.filter(([, kind]) => kind !== 'changes').map(([days, kind]) => ({ __typename: kind, createdAt: at(days) })) },
  });
  if (approvedAt !== null) p.timelineItems.nodes.push({ __typename: 'PullRequestReview', submittedAt: at(approvedAt), state: 'APPROVED', author: { __typename: 'User', login: 'alex', avatarUrl: null } });
  // The turn starts with the reviewer, so a request is only a change after the author has had it: a requested change first.
  for (const [days, kind] of timeline) if (kind === 'changes') p.timelineItems.nodes.push({ __typename: 'PullRequestReview', submittedAt: at(days), state: 'CHANGES_REQUESTED', author: { __typename: 'User', login: 'alex', avatarUrl: null } });
  return p;
}

// A ticket made from the template, in the cycle. `history` is [days ago, { cycle?, status? }] in time order.
function issue(n, { created, history = [], assignee = 'Me' }) {
  const i = copy(ISSUE_T);
  const id = `ROCK-${200 + n}`;
  Object.assign(i, {
    id: `lin_fx${n}`,
    identifier: id,
    title: `Made-up ticket ${n}`,
    url: `https://linear.app/acme/issue/${id}`,
    createdAt: at(created),
    history: { nodes: history.map(([days, change]) => ({ createdAt: at(days), fromCycleId: null, toCycleId: change.cycle ?? null, fromStateId: null, toStateId: change.status ? 'st-fx' : null, fromState: null, toState: change.status ? { name: change.status, type: 'started' } : null })) },
    attachments: { nodes: [] },
    inverseRelations: { nodes: [] },
    relations: { nodes: [] },
    assignee: { id: 'usr_me', name: assignee, displayName: assignee, avatarUrl: null },
  });
  return i;
}

const PRS = [
  pr(301, { created: 0.5 }), // fresh: opened today
  pr(302, { created: 25, timeline: [[25, 'changes'], [4, 'ReviewRequestedEvent']] }), // middling: opened 25 days ago, waiting 4 days
  pr(303, { created: 130, timeline: [[70, 'ReviewRequestedEvent']], approvedAt: 60 }), // full on both: approved 60 days ago
  pr(304, { created: 200, timeline: [[200, 'changes'], [0.05, 'ReviewRequestedEvent']] }), // old but just turned: asked an hour ago
  pr(305, { created: 40, draft: true }), // a draft: no ages at all
];

const ISSUES = [
  issue(1, { created: 0.5, history: [[0.5, { cycle: 'cy-now' }]] }), // fresh
  issue(2, { created: 40, history: [[20, { cycle: 'cy-now' }], [3, { status: 'In Review' }]] }), // middling
  issue(3, { created: 200, history: [[150, { cycle: 'cy-now' }], [50, { status: 'In Review' }]] }), // full on both
  issue(4, { created: 210, history: [[200, { cycle: 'cy-now' }], [0.1, { status: 'In Review' }]] }), // old but just turned
  issue(5, { created: 30, history: [[25, { cycle: 'cy-now' }]], assignee: 'Alex' }), // a ticket of someone else
];

// The bundle: ticket 6 with three PRs whose cards touch on the board. Its ages are fresh, middling and full.
const BUNDLE_PRS = [pr(306, { created: 1 }), pr(307, { created: 10 }), pr(308, { created: 60 })];
const BUNDLE_ISSUE = issue(6, { created: 2, history: [[2, { cycle: 'cy-now' }]] });
BUNDLE_ISSUE.attachments.nodes = BUNDLE_PRS.map((p) => ({ sourceType: 'github', title: `acme/rocket#${p.number}`, url: p.url }));

// A blocker outside the cycle: the ticket is blocked by one that is not in any cycle, so it has no ages of its own.
ISSUES[0].inverseRelations.nodes.push({ type: 'blocks', issue: { id: 'lin_fxout', identifier: 'ROCK-999', title: 'Made-up blocker', url: 'https://linear.app/acme/issue/ROCK-999', state: { name: 'In Progress', type: 'started' } } });

export function agesSnapshots() {
  const github2 = { ...copy(github), fetchedAt: at(0), prs: [...PRS, ...BUNDLE_PRS], branches: [] };
  const linear2 = copy(linear);
  linear2.fetchedAt = at(0);
  linear2.data.issues.nodes = [...ISSUES, BUNDLE_ISSUE];
  return { github: github2, linear: linear2 };
}
