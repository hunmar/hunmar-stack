# Poteto skills in OpenCode Desktop

Use one OpenCode session for a narrow change with a clear test. Compare
designs when there is a decision to make. Build alternatives only when a
prototype can settle it. The owner approves every landing.

## Try the workflow

Describe what you want in a fresh OpenCode Desktop session in this
checkout. Look for the matching skill in the tool activity. Each row
below is a request you can send as written. The left column is the
expected choice. [See how we tested selection](skill-selection.md).

To override a choice, type `@` and select a skill with **Tab**.
The skill appears as a chip in the composer.

![Selecting poteto-mode in the OpenCode Desktop composer](images/skills.png)

*OpenCode Desktop 2.7.0 on Linux with a scripted conversation and a
fixture that shows earlier versions of the skill descriptions.*

| Expected skill | Try this prompt |
| --- | --- |
| `how` | Trace the repair flow from the Desktop dialog through to the CLI. |
| `tdd` | Fix the queue resize bug. Reproduce it with an existing test before changing code. |
| `poteto-mode` | Plan a multi-phase migration of the panel, then implement and verify one step at a time. |
| `project-goals` | Turn “make reviews faster” into a measurable outcome and a guardrail against missed defects. Identify missing baseline data. |
| `design-principles` | Should this fix use one session or two independent builds? Apply our decision files and name what could reverse the choice. |
| `empirical-research` | Design a five-task comparison. Measure owner minutes and unique confirmed defects. Do no paid work. |
| `verify-hunmar` | Exercise the offline demo in a fresh directory. Verify the failure after a resize and that the target did not move. |
| `interrogate` | Check the reported failure against the exact round and SHA. Separate contradictions from untested claims. |
| `reflect` | Find one recurring correction in this session. Suggest a test or one skill edit. Keep it a proposal. |

## What came from Lauren Tan

The [project skills](../.opencode/skills) include a small selection from
[Tan’s pstack in cursor/plugins](https://github.com/cursor/plugins/tree/6806285baa693aa11896f68bdb1b9d12d54ff779/pstack/skills)
with its [MIT notice](../.opencode/skills/LICENSE). No install or runtime
fetch from Cursor is required.

- **Upstream text.** `principle-subtract-before-you-add`,
  `principle-attack-the-premise` and `principle-prove-it-works` keep the
  original bodies. These and `tdd` allow OpenCode to offer them to the
  model. The TDD port keeps owner-supplied checks intact.
- **Local adaptations.** `poteto-mode`, `how`, `architect`, `arena`,
  `interrogate` and `reflect` use OpenCode tools and the existing review
  process. The factory owner controls spending, scope and landing.
- **New project skills.** The [three skills Tan described](https://x.com/poteto/status/2137630422595231887)
  are local implementations tied to the target’s existing `.factory/`
  decisions. `verify-hunmar` applies the feature map idea to actual factory
  commands and Desktop actions. `hunmar` connects these to saved runs.

[How the builder profiles load skills](opencode.md#where-skills-come-from)
explains which files follow a task into another project.

## When a second implementation earns its cost

This is our reading of Lauren Tan's work. Her [engineering checklist](https://x.com/poteto/status/2130046873268334977)
starts with code structure, deterministic checks and short feedback loops.
Her [project report](https://x.com/poteto/status/2137749795133354178)
describes a successful team configuration. It doesn't isolate the benefit
of four models per task. The [earlier investigation](research.md) separates
those observations from the five-stage thread.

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

After the [offline demo](desktop.md#first-run), ask “Compare
`.runs/queue-demo/run`. Show the deciding case and the strongest
objection. Leave the files and Git untouched.” The decisive input is
four jobs running on three slots. Only the passing side dispatches zero
jobs. The candidate letter changes between runs.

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
