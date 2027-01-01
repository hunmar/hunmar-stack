# Goal for Codex and OpenCode

Use the text below as a long-running goal. Start from the current repository
and resume from verified work after each interruption.

---

Make hunmar-stack usable for my next five changes in trusted local projects.
I want to open OpenCode Desktop, describe a task, see evidence for two
independent solutions, request one repair if needed, and personally approve
the exact commit. Optimize for reliable changes and low review effort.
Keep the CLI as the source of truth and the offline demo working.

In OpenCode, use `@poteto-mode` for the next concrete task. Load
`project-goals` to resolve an unclear outcome, `design-principles` for
tradeoffs and `empirical-research` for questions a probe can settle.
Use `verify-hunmar` on the changed surface. For a saved pair use
`arena` on the current round. Leave the decision to me.

## Start with the current state

Read AGENTS.md, CONTRIBUTING.md and .factory/. Fetch origin, inspect open PRs
and reproduce the current workflow. Record the biggest gaps with a failing
example or measured baseline. Reuse tested work. Check the installed
OpenCode version and plugin API before designing around an experimental flag.

## Deliver in small, testable steps

1. **First run.** From a clean clone, help me find missing prerequisites,
   choose a project and verify its base and acceptance checks. Make an
   offline example inspectable in under five minutes. Time it and report
   the environment. Make simulated evidence unmistakable.
2. **Run a real task.** Guide me from an observable brief to two isolated
   builders with the same base. Use OpenCode v2 with Code Mode, REPL and
   bounded delegation. Depth 10 is a ceiling. Use existing authorized
   providers and budgets only. When unavailable, exercise the adapter with
   the local mock and clearly record what remains unverified.
3. **Make review easy.** Show current progress, changed files, failed
   checks, full logs and two independent reviews in the native panel.
   Let me see what changed after a repair without exposing builder identity.
   Reassign A/B each round. Provide keyboard access, light and dark themes
   and clear next actions for empty, loading, failed and interrupted runs.
4. **Recover safely.** Test interrupted builds, partial rounds, duplicate
   requests, unavailable providers and a moved Git base. Preserve evidence
   and resume only from verified state. A stale approval must never apply
   to a new round or a different commit. Recheck in a fresh clone before
   asking me to approve. Keep the browser demo isolated from real targets.
5. **Prove it.** Exercise a small fix, a failing boundary case, a requested
   repair, an interrupted run and a stale approval in disposable checkouts.
   Record actual outcomes, review time, retries and available cost data.
   Separate fixture results from live project results. Turn each reproduced
   failure into a regression check. Leave a simple scorecard for the first
   five owner-approved changes and their seven-day follow-up.

## Work independently between owner decisions

Use separate branches and worktrees. Keep one reversible change per PR.
Use GitHub PRs as the shared work list. Check for overlapping changes before
editing and before handoff. Keep prompts, credentials and private evidence
out of Git. Publish only authorized work. Never approve a landing, merge,
push to main, change protection or start paid runs without explicit approval
for that action. If a decision blocks one task, keep working on independent
checks or improvements.

For each milestone, run the relevant Python tests, five seeded regressions,
Desktop reader tests, workbench type checks and build, and the OpenCode
smoke test. Inspect the actual interface and capture fixture screenshots.
Report the tested SHA, what passed, what failed, what remains untested and
the next reproducible step. Check CI on the exact proposed commit.

Finish when a fresh checkout can complete the five scenarios, the real
integration is verified to the extent authorized, and each remaining owner
decision is documented with evidence. Leave a short setup guide, reviewable
PRs and a checkpoint another session can resume. Do not wait for five real
landings or count simulations as production results.
