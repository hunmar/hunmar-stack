# Running the factory on itself

The task was to reject a blank executable early in `factory.project.validate`.
The target was an independent, remote-free checkout of this repository at
[`b984479`](https://github.com/hunmar/hunmar-stack/commit/b984479cb9e8ddd8e7ece9e90db39029a37d8b1a).
A local setup commit added two protected tests and required the workbench
checks in that checkout only. The factory ran against that base on Linux.
The public branch contains the workflow and evidence summary. The proposed
fix, full logs and approval state remain private to the run.

## What the checks caught

| Command array | Expected | Baseline |
| --- | --- | --- |
| `["   ", "ok"]` | Reject | Accepted |
| `["\t"]` | Reject | Accepted |
| `["\n \t", "arg"]` | Reject | Accepted |
| `["echo", "   "]` | Preserve | Preserved |
| `["echo", ""]` | Reject | Rejected |

A program name can contain spaces. A later argument can consist entirely
of spaces. Rejecting every blank argument would break that distinction.

## Recommendation for the owner

**Round two, candidate A, `23a42815171185716f67458be9d568731a48ef8d`**
is eligible for review. The local target is still at
`5c33ceeb84a50a32227c13e2d670ef6d9ba8cc76`. Nothing landed.

| Round | A | B |
| --- | --- | --- |
| 1 | Failed when a later argument masked the blank executable | Failed to parse |
| 2 | All seven check commands passed | Failed on a nonexistent string method |

The decision criteria were early rejection, preserving later arguments
and keeping type validation intact. A changes a single conditional and
meets all three. Its extra scan across arguments is redundant. B checks
for a leading space, which would reject valid names. **Keep A unchanged**
if the redundant scan is acceptable. No part of B merits transplanting.
A simpler condition would need a new task and fresh review.

One reviewer claimed A fails the whitespace test. The second reported
no bug in A. The full suite passed twice on the frozen commit, including
all 39 Python tests, five mutation cases and 31 Node tests on this proof
base. Both runs also passed the offline dependency install, TypeScript
check, production build and Git whitespace check. An additional local
comparison against a separate predicate covered 3,616 argument arrays
of lengths zero through three, with no discrepancies. The review finding
is still open for the owner to assess.

Reopening the gate with the model servers off reused the same evidence.
The pinned landing command reran all seven checks, refused noninteractive
input and preserved the target HEAD. The test supplied no approval.
The operator can decline or abort. Only a human may dismiss a finding or
confirm the commit.

![Round two with one passing candidate and a disputed finding](images/self-host.png)

*OpenCode Desktop 2.7.0 on Linux. The right panel reads the actual
self-hosted run. The conversation on the left is a scripted walkthrough.*

## How the run worked

OpenCode v2.7.0 used full Code Mode with persistent REPL variables. A
tool-free planner proposed the change. Two fresh sessions each chose the
source file and function, read numbered lines through Code Mode, and
edited a separate clone. Two tool-free review sessions received the same
shuffled patch packet per round.

Two local CPU models ran through llama.cpp, Qwen2.5-Coder-1.5B-Instruct
and Qwen3-1.7B, both Q4_K_M. The same pair served as builders and reviewers
in separate sessions. This limits independence. No paid API calls were
needed. The run did not measure deep delegation or test ten nested calls.

These small models needed a local provider adapter for the experiment.
It constrained JSON shapes, translated the chosen read and one-line edit
into Code Mode calls, and attached commit IDs to the review results.
The models supplied the code and findings. A truncated response and an
unchanged line stopped the second builder before verification. After the
editor format was narrowed, `advance` resumed only that worker. The stored
plan and first builder event stream had identical checksums before and
after both retries. For repair, the local adapter condensed long logs
to errors, showed the original and failed lines, and suggested a built-in
string predicate on the first argument. The two models chose the expressions.
Across both rounds, including retries, llama.cpp reported 22 generations,
16,013 input tokens including cached context and 1,797 output tokens.

The live run used a dedicated tool-free planner profile. The simpler
implementation now uses OpenCode's built-in Plan in an isolated process.
The real CLI smoke test verified that change with a scripted provider.
The terminal launch API was tested with a mock Desktop host. The Linux
renderer exercised the panel and copy dialog. Live interactive terminal
launch remains a manual Desktop check.

The [normal workflow](factory.md) uses the operator's configured OpenCode
models. This experiment used additional guidance for a single Python
condition. Its result says little about autonomous work on larger tasks.
The [smoke test](../scripts/smoke_opencode.py) separately checks the real
CLI and Code Mode against a scripted provider without real inference.
