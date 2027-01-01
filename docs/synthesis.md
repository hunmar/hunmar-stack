# When a second implementation earns its cost

Use one OpenCode session for a narrow change with a clear test. Compare
designs when there is a decision to make. Build alternatives only when a
prototype can settle it. The owner approves every landing.

This is our reading of Lauren Tan's work. Her [engineering checklist](https://x.com/poteto/status/2130046873268334977)
starts with code structure, deterministic checks and short feedback loops.
Her [project report](https://x.com/poteto/status/2137749795133354178)
describes a successful team configuration. It doesn't isolate the benefit
of four models per task. The [earlier investigation](research.md) separates
those observations from the five-stage thread.

## Choose the smallest useful experiment

| Question | What we took from the source | What to do here |
| --- | --- | --- |
| Can a test settle this? | [How](https://github.com/poteto/how/blob/main/skills/how/SKILL.md) scales investigation to the scope of the question. [Tan's three skills](https://x.com/poteto/status/2137630422595231887) put decisions, outcomes and disconfirming evidence first. | Trace the failing path. Write down the counterexample and the smallest safe edit. For a routine fix use native Plan, Build and Review in an isolated checkout. |
| Would another design change the decision? | The [pstack feature playbook](https://github.com/poteto/plugins/blob/74dd2291e8e37b12fd6dc49b2acbd655c6bdaf12/pstack/skills/poteto-mode/playbooks/feature.md) keeps coupled implementation together and explores alternatives for real design choices. | Compare plans first. Use the [paired run](factory.md) for competing implementations, high uncertainty or an expensive reversal. It still launches two builders and two reviewers. |
| What is worth keeping? | [Arena](https://github.com/poteto/plugins/blob/74dd2291e8e37b12fd6dc49b2acbd655c6bdaf12/pstack/skills/arena/SKILL.md) selects a base and adapts useful ideas from other attempts. Rejections are part of the record. | Pick a passing commit. State one reason to prefer it and one reason to hesitate. Any edit creates a new candidate and invalidates earlier approvals. |
| Did the user-visible result hold? | The [verification example](https://github.com/poteto/verification-skill-example#how-an-agent-uses-it) traces actions to observable results, including cancellation, errors and persistence. | In Desktop, inspect an actual patch, decline or request changes and reopen. Check the branch and the saved decision. A mock terminal can verify launch arguments only. |
| What should become permanent? | [Brainmaxxing](https://github.com/poteto/brainmaxxing/blob/main/brain/principles/encode-lessons-in-structure.md) favors encoding repeated lessons in code. The [evaluation playbook](https://github.com/poteto/plugins/blob/74dd2291e8e37b12fd6dc49b2acbd655c6bdaf12/pstack/skills/poteto-mode/playbooks/eval.md) compares variants on realistic tasks without revealing the experiment. | Turn reproducible failures into tests. For judgment calls, [compare one change](improve.md) on the same inputs. Remove instructions that add cost without improving outcomes. |

[Noodle](https://github.com/poteto/noodle/blob/main/INSTALL.md) separates
scheduling and isolated execution. A personal project can start with the
owner choosing the next task. We defer a second scheduler, persistent agent
memory, automatic merging and a service for tracking decisions.

## Synthesize in OpenCode Desktop

Open the factory checkout and ask OpenCode to use the **hunmar** project
skill. For example, “Use hunmar to compare the current round in
`.runs/resize`. Explain the strongest alternative and propose a decision.
Leave the files and Git untouched.” The [skill](../.opencode/skills/hunmar/SKILL.md)
is ordinary project Markdown. It adds no new model service or coordinator.

1. Before building, choose three to six criteria that would change the
   outcome. Include an edge case, an existing behavior to preserve and a
   cost such as dependencies, migration risk or rollback.
2. Read both diffs before relying on opinions. Reject failed commits.
   Reproduce findings against the same SHA. If both pass, prefer the
   smallest reversible solution consistent with the criteria.
3. Name the chosen base, useful ideas, rejections and evidence. Converging
   answers may need no additional work. If the proposals solve different
   problems, clarify the brief.
4. If a useful idea needs code, describe it in **Request changes**. Advance
   for one new verification and review round, with shuffled labels. When
   both rounds have been used, start a fresh task. Never modify a reviewed
   commit in place or auto-merge generated patches.

See [a real decision](proof.md) from running this repository through the
paired flow. For the next five tasks, record time to a passing patch,
operator minutes, model cost, unique confirmed defects caught by a second
attempt and reverts within seven days. Keep the comparison workflow only
where the observed benefit justifies the extra work.
