# Working across Codex, Gemini and OpenCode

Use [the PR workflow](../CONTRIBUTING.md) for repository work. Each
contributor uses a separate branch and worktree. The PR description records
the scope, interfaces, tested commit, evidence and next review. OpenCode
builder sessions use separate clones for the task they are given.

## Shared interfaces

| Area | Contract | Verify from the repository root |
| --- | --- | --- |
| Factory CLI and Python bridge | Keep `factory/`, `tests/` and `examples/queue/` on Python 3.11+ stdlib and Git. | `python -B -m unittest discover -s tests -v` and `python -B examples/queue/mutations.py` |
| Owner decisions | The owner controls `.factory/`, including acceptance commands. Builders cannot change them in a candidate. | Review the decisions and run checks against known good and bad inputs. |
| OpenCode workers | Keep the Code Mode flags and subagent ceiling in `opencode.json`. Omit the Desktop plugin path in isolated worker profiles. | `python -B scripts/smoke_opencode.py` with OpenCode 2.7.0 |
| Native panel | `plugins/hunmar-desktop/gui/` reads `.runs/` via the workspace API. Changes to evidence formats need coordinated reader and writer tests. | `node --test plugins/hunmar-desktop/tests/desktop-data.test.cjs` and the [Desktop demo](desktop.md) |
| Optional web app | `src/` calls `server.ts`, which invokes `factory/desktop_bridge.py`. Only disposable demo targets are supported in the browser. | `npm ci`, `npm run lint`, `npm test`, `npm run build` |

## Keep PRs focused

Use a short-lived branch for one reversible change. Suggested names include
`codex/queue-check`, `gemini/repair-ui`, `opencode/desktop-panel` and
`factory/paired-run`. Keep a single [PR template](../.github/PULL_REQUEST_TEMPLATE.md)
for GitHub and the workbench. Record the exact base, tested commit and any
overlap with another PR. When the base moves, integrate it on the topic
branch and rerun both `verify` and `verify-workbench`. The owner decides
what to merge. A proposed PR or green CI result never enables auto-merge.

## Hand off a review

1. Fetch the latest base. Identify any overlapping PRs. Agree on the input
   and expected result before changing a shared interface.
2. Use [the brief](task.md) to describe the behavior, baseline and owner
   checks. For independent implementations, start both from the same clean
   commit with `python -m factory start`.
3. Give the next contributor the tested SHA and steps to reproduce the
   result using a fixture. For example, ask them to start a second round
   without reviews and verify that the first round's shortcut disappears.
4. Share evidence in the PR without posting private runs, patches, provider
   logs or prompts. Use ignored `.runs/` for native review or a directory
   outside the checkout for CLI work. In either case keep the run outside
   the target project.
5. Update the handoff after any new commit. The owner approves each landing
   and decides whether to merge the PR.
