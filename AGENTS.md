# Working on hunmar-stack

Read the decision files in `.factory/` before proposing changes. Keep
`python -m factory demo` usable offline with Python's standard library and Git.
For changes to the CLI, run the unit suite and mutation checks in README.md.
For OpenCode changes use the local mock integration test too.

Only the human operator may approve a landing. Never supply the confirmation
on the operator's behalf. Keep provider keys, generated patches, model logs,
and run directories out of Git. Work with disposable fixtures in tests.

## Shared work

Read [CONTRIBUTING.md](CONTRIBUTING.md) before starting. Codex and Gemini
coordinate through draft PRs. Check open work and the latest remote main
before editing. Keep your work on its own branch, announce overlapping
interfaces in the PR and hand off an exact tested commit to the owner.
