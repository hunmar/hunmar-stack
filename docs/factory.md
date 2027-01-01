# A human approves every landing

The [five-stage proposal](https://x.com/virgilxbt/status/2138731339062890928)
starts with explicit decisions and ends with evaluating the factory itself.
Our [source review](research.md) separates the published measurements from
the workflow we can test here. We value a reproducible, reversible change
more than throughput. The first pilot tracks unapproved landings, regressions,
operator time and model spend in the [project goals](../.factory/project-goals.md).

| Decision | Implementation | Cost or limit |
| --- | --- | --- |
| Define success first | Keep principles, goals, evidence and acceptance commands in the target's committed `.factory/`. | Each project needs a human to choose checks. A passing command can still miss a bug. |
| Try two implementations | One brief and a short, tool-free plan go to separate OpenCode sessions in two remote-free Git clones of the same base. | The shared plan can bias both builders. Two implementations cost more. |
| Verify and challenge | Snapshot each result as a direct child of the base. Run owner checks and `git diff --check` in clean clones. Two distinct reviewer models see both anonymous patches and their outcomes. | Review findings need reproduction. Model aliases can hide shared weights. |
| Make one repair | Return each failed check log and findings to that builder once. Check and review both commits again. If round one passes, the owner can use the second round for feedback. | Two rounds total. A remaining failure blocks that candidate. A fresh task is required for further changes. |
| Keep one human decision | Desktop presents the commit, diff, risk indicators and evidence. The CLI rechecks it and requires a person to type its short ID. | Only a local fast-forward is possible. A moved base requires a new run. We defer batch queues, automatic pushes and unattended merges. |
| Learn deliberately | Try a change to one decision file on [matched tasks](improve.md). | Five examples can reveal a poor default. They cannot establish a defect rate. |

## Run the loop

Use Python 3.11+, Git and [OpenCode v2.7.0](opencode.md). Configure the
four model IDs there and [prepare the project and brief](../README.md#run-a-real-task).
Use a disposable, isolated environment for generated code. The automatic
path runs the configured commands without pausing to inspect generated code.
Git clones isolate files and history. They give code the privileges of your
current account. Keep secrets and unrelated projects out of that environment.

```sh
python -m factory start ../app ../task.md .runs/resize
python -m factory advance .runs/resize
```

On first use, `advance` accepts `--models B1 B2 R1 R2` or reads
`BUILDER_1`, `BUILDER_2`, `REVIEWER_1` and `REVIEWER_2`. The first builder
model also plans. A full two-round run can involve nine OpenCode sessions
before nested calls or resumed attempts. The [verified settings](opencode.md)
enable full Code Mode, REPL state and agent calls. OpenCode's
`subagent_depth` of 10 limits nesting. There is no separate RLM dial or total
spending limit. Deep trees can increase cost and latency.

Keep the run private. Inspect `flow.json` for progress, `plan.md` for the plan
and `round-N/` for checks, patches, reviews and `proposal.json`. Counts come
from Git. Risk indicators flag size, removed lines, binary changes, dependency
manifests and configuration. Inspect the full diff even if the list is empty.
To recover, correct the cause of an error and repeat `advance` with the same
run. Completed workers and verified rounds are reused. An interrupted worker
can run again and incur cost. Only one CLI action may write a run at a time.
Keep the manual workflow for tasks requiring inspection before checks.

## Decide in Desktop

[Open the Factory panel](desktop.md) in the local checkout. Desktop's native
GUI plugin API 1.23 can render panels and open a terminal. The panel never
writes a response to that terminal. Inspect the target path, base, round,
full SHA, findings and check output before making a decision.

- **Approve** reruns the checks. Reproduce each finding or explain why it
  does not apply. Only type the displayed ID if the diff is the one you want.
  Press Enter to decline. This can only advance the local target branch.
- **Request changes** prompts for feedback and revokes both choices for that
  round. Advance again to send it only to the selected builder. A and B are
  randomized again. The first round stays readable.
- **Abort** prompts for `ABORT`, keeps the evidence and closes the run.
  It cannot undo an existing landing or interrupt a running verifier.

The corresponding CLI actions are `land RUN SIDE` and `changes RUN SIDE`
with `--expect-round N --expect-sha FULL_ID`, and `abort RUN`. A terminal
prompt protects against accidental approvals. It cannot prove human identity
against a process controlling the account or its terminal.
