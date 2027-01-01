# Working on hunmar-stack

Read the decision files in `.factory/` before proposing changes. Keep
`python -m factory demo` usable offline with Python's standard library and Git.
For changes to the CLI, run the unit suite and mutation checks in README.md.
For OpenCode changes use the local mock integration test too.

Only the human operator may approve a landing. Never supply the confirmation
on the operator's behalf. Keep provider keys, generated patches, model logs,
and run directories out of Git. Work with disposable fixtures in tests.
