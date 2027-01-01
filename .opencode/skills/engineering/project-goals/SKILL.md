---
name: project-goals
description: "Write a task brief or define what success means with a measurable outcome, acceptance criteria and guardrails."
---

Read the target's `.factory/project-goals.md` or its copy in the brief.
Start with the person affected, what they need to do and the current
observable result. Tie the affected subsystem to one project outcome.

- Name the baseline, target, measurement method, observation window and
  one behavior that must stay intact. Flag unknown values. Keep a proposed
  target distinct from an owner commitment.
- For a task brief, write a title, a small scope and a literal
  `## Acceptance criteria` section with a normal example, a boundary and a
  counterexample. Give the exact existing command or user action for each.
- For a progress review, show observed results, sample size, missing data
  and the decision the evidence supports. Count skipped checks separately.

For example, after a pool shrinks to three slots with four jobs running,
dispatch zero jobs and preserve FIFO order when a slot next opens. An
implementation detail such as adding a clamp would preselect the solution.
Keep the owner’s goals and checks unchanged.
