# Village routing

These rules win over the village models preset and its review protocol.

```mermaid
flowchart TD
  accTitle: A task's route: models, Codex review, merge and the review after it
  accDescr: A task starts on haiku and moves up a model after two strikes, to sonnet and then opus. After opus fails twice the task stops. A finished task goes to a fresh Codex review, which resumes until approved, then merges. A fresh Codex session reviews the merged result, and findings go back to the implementers until it is clean.
  start(["Task starts on haiku"]) --> try["Attempt on the current model"]
  try --> pass{"Attempt passes?"}
  pass -->|no| strike{"Second strike on this model?"}
  strike -->|no| try
  strike -->|"yes, haiku or sonnet"| up["Move up one model:<br/>haiku, then sonnet, then opus"]
  up --> try
  strike -->|"yes, opus"| stop(["Stop the task and tell the person"])
  pass -->|yes| cx["Fresh Codex session for this task:<br/>whole diff"]
  cx --> appr{"Approved?"}
  appr -->|no| resp["Implementer responds"]
  resp --> resume["Resume the same Codex session:<br/>only what changed since its last review"]
  resume --> appr
  appr -->|yes| merge(["Merge"])
  merge --> fin["Fresh Codex session: final review of the merged result"]
  fin --> clean{"Clean?"}
  clean -->|no| fix["Send each finding to the agent that wrote the code;<br/>implementers stay alive"]
  fix --> chk["The same final-review session checks the fixes"]
  chk --> clean
  clean -->|yes| done(["Done. Merging the fixes does not start another fresh review"])
```

## Models

- All work starts on haiku: implementing, scouting, docs, cleanup and design.
- Two strikes on a task move it up one model: haiku, then sonnet, then opus. Each model gets two attempts.
- When opus has failed twice, stop the task and tell the person.

## Reviews

- Codex does every review.
- Each task under review gets its own fresh Codex session. Never reuse a session for a different task.
- Keep that same session alive until the task is approved. After the implementer responds, resume the session so the same Codex checks the response.
- The first review covers the task's whole diff. Every later review covers only what changed since that session's last review, including whether its findings were addressed. Give it the commit it last reviewed and the new one.
- There is no fresh final pass before a merge. It happens after the merge instead, as below.

## After every merge step

- After any merge, into main or any other branch, a fresh Codex session does a final review of the merged result. Merging several branches together in one go counts as one merge step.
- Send each finding back to the agent that wrote the code. When a finding comes from how two agents' work fits together, send it to both and name which one makes the fix.
- Keep implementers alive until the final review of the merge holding their work is clean, even if the batch is otherwise done. If one is already gone, respawn it under the same name with a brief on its task and the finding.
- The Codex session that did the final review stays alive to check the fixes, looking only at what changed since its last review.
- Merging those fixes does not start another fresh review. The same session checks them.
