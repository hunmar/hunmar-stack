# What to borrow from the software factory

The [five-stage post](https://x.com/virgilxbt/status/2138731339062890928)
combines several ideas from Lauren Tan with a proposed workflow and 15
public projects. Start with one task whose result you can test. Give the
builder an observable goal, keep acceptance checks under the owner's control,
and test the exact change that will land. Add parallel agents when the extra
review catches enough defects to justify its cost.

[Our synthesis](synthesis.md) connects Tan’s playbooks to the decision
between a single change and competing implementations. The [self-hosted
run](proof.md) shows the cost and limits of the paired workflow.

## What the primary sources support

- [Tan's engineering checklist](https://x.com/poteto/status/2130046873268334977)
  puts code structure, static checks and tests ahead of agent judgment.
  When an agent repeats a mistake, make the next occurrence fail a check.
  Use an evaluation for the decisions that still need judgment.
- [Her three skills](https://x.com/poteto/status/2137630422595231887)
  describe how to choose, define success and test an idea. Each project
  needs answers from its owner. Treat starter values as provisional.
- [Her December 22–28 project report](https://x.com/poteto/status/2137749795133354178)
  describes four models, two building and two reviewing, one or two review
  rounds, and a queue testing the same commit on Linux, macOS and Windows.
  It groups up to three changes, tests core changes alone, and splits failed
  batches. It reports 67,223 agent launches over the week, 227 defects
  blocked before merge, 4,654 commits and one revert. The launch count
  says nothing about simultaneous capacity.
- [Her December 23–29 org chart and results](https://x.com/poteto/status/2138126085673914706)
  show a human approving design decisions and one writer to main. The charts
  report 5,386 commits in seven days, three reverts and 188 commits in one
  hour. The reported drop from 22m18s to 2m38s, including a type check from
  250s to 1.1s, covers **repeat runs on unchanged code**. Measure cold builds
  and changed-code runs separately.

The five-stage post combines two overlapping weeks. Dividing its launch
count by its commit count would give a misleading cost estimate. The charts
are self-reports, with no raw logs to audit. They do not establish a defect
rate, spend, or the benefit of running two builders. Treat team size, review
rounds and batch size as settings to evaluate.

## Where each linked project fits

These are adoption choices. The factory does not require all 15 projects.

| Stage | Smallest useful step | When to add tooling |
| --- | --- | --- |
| Decide | Write down one tradeoff and one measurable success criterion. Trace the existing behavior before editing. | [pstack](https://github.com/cursor/plugins/tree/main/pstack) gives examples of skills and model selection. [how](https://github.com/poteto/how) helps explain an unfamiliar code path. |
| Enforce | Check that a known bad change fails, then restore the correct code and require a pass. | On JS/TS projects use [Oxlint from Oxc](https://github.com/oxc-project/oxc) for static rules and [StrykerJS](https://github.com/stryker-mutator/stryker-js) for mutation testing. |
| Enforce complex invariants | Write down the failure being ruled out and the assumptions behind the check. | [Turmoil](https://github.com/tokio-rs/turmoil) simulates failures in Rust distributed systems. [TLA+ tools](https://github.com/tlaplus/tlaplus) explore a model's states. [Lean](https://github.com/leanprover/lean4) checks proofs of formal statements. The model or theorem can still omit a real failure. |
| Split | Give fresh sessions the same base commit and task. Remove authors from review packets. Require a reproducible example to block on a reported bug. | [Noodle](https://github.com/poteto/noodle) orchestrates skills. The [verification example](https://github.com/poteto/verification-skill-example) shows a fictional feature map and omits the driver. Use [Playwright](https://github.com/microsoft/playwright) to replay important browser journeys or [Bombadil](https://github.com/antithesishq/bombadil) to explore UI properties. |
| Land | Check one candidate against the current base. If the base moves, rebuild and retest. | The [Bors design](https://github.com/rust-lang/bors/blob/main/docs/design.md) tests the merge commit and fast-forwards the base. Use [hyperfine](https://github.com/sharkdp/hyperfine) for repeated timing comparisons under comparable cache conditions. |
| Improve | [Compare one skill edit](improve.md) on matched tasks with the labels hidden. Keep a reviewed record of why it won or lost. | [Promptfoo](https://github.com/promptfoo/promptfoo) scales up repeated evaluations. [Brainmaxxing](https://github.com/poteto/brainmaxxing) illustrates persistent memory for Claude Code. Review saved notes for sensitive information and obsolete guidance. |

## First experiment

Replay five recent tasks from their original base commits, including a
regression and a routine change. Run a single builder and then a paired
build with the same acceptance tests. Record time to an acceptable patch,
operator minutes, model cost and unique reproducible issues caught. If the
second builder adds cost without catching an issue or shortening review,
reserve it for higher-risk work. A five-task pilot can reveal an expensive
default. It cannot establish a reliable defect rate.
