# Working together

The owner decides what lands. Codex, OpenCode and human contributors share
the same workflow. Use GitHub's open PR list as the current work list so
that a fresh session can pick up where the last one stopped.

## Before editing

1. Fetch `origin`. Read `AGENTS.md`, open issues and draft PRs. Check
   overlapping paths and contracts as well as titles. Unpushed work in
   another checkout is invisible.
2. Branch from the latest `origin/main` in a separate checkout or worktree.
   Use a descriptive branch such as `codex/queue-tests`. Never switch the
   branch under another running agent or reset someone else's changes.
3. When authorized to publish, open a draft PR with the first small commit.
   Identify the driver, files in scope and any interface being changed.
   For parallel work, agree on the interface in the PR before editing shared
   files. Avoid claiming a whole directory when only one file needs work.

## Handoff

Update the PR description as work changes. Point the other contributor to
the exact commit, the smallest way to reproduce a failure, and any decision
needed. Record the review against that SHA. New commits need fresh review.
Keep private prompts, logs and run directories out of public discussions.

For example, one contributor can own the Desktop panel and another can
test the CLI that produces its input. If a field in `candidates.json` must
change, document a sample and compatibility plan before changing its writer
or reader. Use disposable fixtures and check both sides.

## Before landing

- Check the latest base, resolve conflicts on your own branch and rerun the
  relevant checks in `AGENTS.md`. Include the exact commands, results and
  untested cases in the PR.
- For an independent review, report a concrete failing input, expected
  result and actual result. Mark preferences as suggestions.
- Leave the final approval and merge to the owner. A passing workflow,
  agent review or generated recommendation cannot substitute for approval.
  Branch protection is a separate GitHub setting.
