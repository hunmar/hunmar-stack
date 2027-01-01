# Working on hunmar-stack

Read the decision files in `.factory/` before proposing changes. Keep
`python -m factory demo` usable offline with Python's standard library and Git.
For changes to the CLI, run the unit suite and mutation checks in README.md.
For OpenCode changes use the local mock integration test too.

Only the human operator may approve a landing. Never supply the confirmation
on the operator's behalf. Keep provider keys, generated patches, model logs,
and run directories out of Git. Work with disposable fixtures in tests.

## Shared work

Read [CONTRIBUTING.md](CONTRIBUTING.md) before starting. Codex and OpenCode
coordinate through draft PRs. Check open work and the latest remote main
before editing. Keep your work on its own branch, announce overlapping
interfaces in the PR and hand off an exact tested commit to the owner.

## Multi-agent collaboration (Codex + OpenCode v2)

Keep `factory/`, `tests/`, and `examples/queue/` pure Python standard library +
Git. Keep OpenCode Desktop plugin code in `plugins/hunmar-desktop/` and the
optional visual workbench in `server.ts` and `src/`, talking to the CLI only
through `factory/desktop_bridge.py`. Propose changes via small, single-slice
topic branches and `.github/PULL_REQUEST_TEMPLATE.md` so parallel contributors
do not collide. Only the human operator pushes or merges to `main`. See
`docs/collaboration.md` and `docs/opencode-desktop.md` for handoff contracts.

## OpenCode skills

When a skill tool is available, choose by the user's requested outcome.
For simple lookups or short replies, skip skills. For substantive work,
call `skill` first with the most specific matching ID. Reuse a skill if
it is already loaded.

- Which option best fits our priorities? Use `design-principles` for
  decisions and tradeoffs. Use `project-goals` to define success or write a brief.
- Trace existing code with `how`. Fix reproducible bugs with `tdd`.
- Use `architect` for a new interface and `empirical-research` for experiments.
- Use `arena` to compare patches, `interrogate` to check a reviewer's claim
  and `verify-hunmar` to exercise the CLI or Desktop.
- Use `hunmar` to start or resume a run.

For a staged project spanning investigation, planning, implementation
and verification, always load `poteto-mode` first, even when the first
step is a walkthrough. Then load the skill for the current step.
