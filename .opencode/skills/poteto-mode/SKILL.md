---
name: poteto-mode
description: "Coordinate a long, multi-phase engineering task with Lauren Tan’s pstack playbooks. Use a focused skill directly for one clear task."
---

Restate the outcome and the smallest change that could achieve it.
Check the target's decisions and the owner's approval boundary first.
Use the native skill tool to load the next matching skill by ID. Skip
steps whose evidence is already in the conversation. Keep ordinary
changes in one isolated Plan and Build session.

| Task | First move | Evidence to finish |
| --- | --- | --- |
| Understand a path | Load `how`. Trace one caller and an alternate path. | Source pointers and an observable result. Stay read-only. |
| Fix a defect | Reproduce it on the reported surface. Load `tdd` for a cheap local check. | Same input fails before and passes after. |
| Change behavior | Use `project-goals` if the outcome is vague. Use `architect` when the change crosses an interface. | A concrete call, one state owner, a happy path and a boundary case. |
| Refactor | Load `principle-subtract-before-you-add`. Remove one redundant path. | Replay the old contract through its public API. |
| Resolve uncertainty | Use `design-principles` for a value tradeoff or `empirical-research` for a measurable question. | The smallest observation or owner decision that settles it. |
| Compare or challenge | Use `arena` to synthesize alternatives or `interrogate` to test a claim. | A recommendation with counterevidence or a reproduced defect. |

If two attempts fail on a shared assumption, use
`principle-attack-the-premise` before proposing another attempt. Respect
the two-round limit. A factory builder owns only its assigned checkout.

For longer work, keep OpenCode's todo list in independently testable
steps. After each, record the SHA, result, open risk and next check in
the session. On resume, check the branch and saved evidence before
repeating work. Use `reflect` on request to improve the next run.

Verify the actual artifact with `verify-hunmar` for this factory or
`principle-prove-it-works` elsewhere. Report observed results and gaps.
Never assume permission for paid runs, external writes or landing. Stop
for owner review. No agent may supply an approval.
