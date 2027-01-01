---
name: verify-hunmar
description: "Exercise hunmar-stack behavior on the CLI or in Desktop. Use for verification, cancellation, repair, restart or stale approval checks."
---

Choose the smallest relevant journey below. Work from the factory root
in a disposable checkout. Check the Git revision, Python 3.11+ and Git.
For Desktop use OpenCode 2.7.0. Keep private runs untouched. Never
approve a landing, answer a confirmation or launch a paid worker.

| Change | Drive the behavior | What could fool you |
| --- | --- | --- |
| Dispatch or checks | Run `python -B -m factory demo .runs/probe` with a fresh path. Inspect `run/round-1/` there. Run `python -B examples/queue/mutations.py`. | The winner changes letters. Check that exactly one log fails on an over-capacity pool and all five mutations are caught. |
| Desktop | Open `/factory`, refresh, select the new demo, inspect both full diffs and logs, then cancel the passing side's dialog. Reopen the panel. | A dialog alone cannot prove cancellation. Confirm the demo project's HEAD still equals the base in `run/run.json` and no landing receipt exists. |
| Recovery or gate | Run the focused tests in `test_flow.py` and `test_gate.py`. Inspect one failure and retry in a disposable fixture when changing the workflow. | A saved stage can outlive a process. Confirm completed work is reused, a second writer is refused and stale round or SHA choices cannot land. |
| Skills or adapter | Run `python -B scripts/smoke_opencode.py` with the real CLI and its scripted provider on Linux or macOS. In Desktop, type `@` and select the changed skill. | Discovery alone leaves the body untested. Inspect the returned skill text and observe the next operation. |
| Panel controls | Run `npm test` with dependencies installed. Inspect cancel, read-only fallback and a changed session. | A mock host verifies arguments only. Label any real terminal or visual check you did not perform. |

Run focused Python suites with
`python -B -m unittest discover -s tests -p test_flow.py -v`, substituting
the relevant filename. Report revision, command or action, observed result,
evidence location and untested surfaces. Update this map when an entry
point or expected behavior changes.
