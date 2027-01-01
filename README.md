# hunmar-stack

A personal workflow for **OpenCode v2**. Start with one scoped change,
automated checks and a human decision. When you need to compare designs,
the Factory panel shows two isolated attempts, their diffs, verification
logs and blind reviews. Only the owner can approve a local landing.

[How to choose and synthesize](docs/synthesis.md) · [Self-hosted proof](docs/proof.md) · [OpenCode setup](docs/opencode.md) · [Desktop guide](docs/desktop.md)

## Describe the task

Open this checkout in OpenCode Desktop and ask in plain language.
OpenCode sees the project’s [skills](.opencode/skills) automatically.
The model chooses a skill based on the outcome you ask for.

> Explain what happens in hunmar-stack from the moment I request changes in Desktop until the next round appears. Point out which functions do the work. No edits.

In our [live CLI test](docs/skill-selection.md), this loaded `how`.
After running the demo below, try a comparison in a new session.

> Compare the two patches in `.runs/queue-demo/run`. Which should we keep and why? Read only.

Look for `arena` in the session’s tool activity. A direct lookup should
skip skills. You can still use `@` to override a choice.

[Skill guide and sources](docs/synthesis.md)

## Choose the scope

- **One clear fix.** Use Plan, Build and Review in an isolated topic checkout. Run the
  project's checks on the proposed commit and stop for owner review.
  This is the native workflow. It has no automatic landing.
- **Competing approaches.** Agree on criteria, then use the paired
  workflow below. The CLI enforces a clean base, passing checks,
  SHA-bound reviews and interactive approval.

## OpenCode Desktop

Open this checkout in Desktop v2.7.0. Run
`python -m factory demo .runs/queue-demo` in its Terminal, then open
**+ → Factory** or type `/factory`. Compare the candidates and inspect
each review. **Approve**, **Request changes** and **Abort** open a choice of
how to run the command. You make the final decision in Terminal.

The panel works without Node. For side-by-side practice reviews, settings,
skill trials and team handoffs, start the [optional workbench](docs/opencode-desktop.md)
separately with `npm ci` and `npm run dev`.

[Desktop setup and screenshots](docs/desktop.md) · [Working with Codex and OpenCode](CONTRIBUTING.md)

![Factory panel with the example queue fix](docs/images/factory-changes.png)

## Try it in a minute

From the repository root with Python 3.11+ and Git 2.30+ on PATH, run:

```sh
python -m factory demo ../queue-demo
```

No API key, model download or package install is required for the demo. Pick
a fresh directory each time. The demo creates a disposable Git project and
uses two scripted builders and two fixture reviews. Both changes seem to
fix an overloaded queue. Only one handles a pool that shrank below its
current job count. The **A/B order is random**.

Open `../queue-demo/run/round-1/` and compare the patches, test logs and
`reviews.json`. The demo prints the exact `land` command for the passing
candidate. Run it to see the diff and recheck the commit. Type the displayed
12 characters to advance the demo's local main branch. Press Enter to decline.

## Compare two implementations

For a [prepared project](#run-a-real-task), configure the four model IDs in
[OpenCode setup](docs/opencode.md) and use Desktop's Terminal.

```sh
python -m factory start ../app ../task.md .runs/resize
python -m factory advance .runs/resize
```

Or choose **Advance run** in the Factory panel after starting. The managed
workflow executes generated code and may incur model charges. Use a trusted
project in a disposable environment. It saves a plan, builds twice in isolated
clones, runs owner checks and Git diff checks, then obtains two blind reviews.
Failed candidates get one repair attempt. A second round needs fresh checks
and reviews. Every run stops before landing.

Refresh the panel to inspect the proposal. A round-one request revokes both
landing choices until you advance and review the next round. Abort keeps the
evidence. [How to resume and decide](docs/factory.md#decide-in-desktop).

## Run a real task

1. **Decide.** In a trusted project, choose the goal, tradeoffs and minimum
   evidence you will accept. From this factory checkout initialize the target
   once. This example assumes an existing Python project with a test suite.
   Substitute your project's actual commands and protected paths.

   ```sh
   python -m factory init ../app --check '["{python}","-m","unittest","discover","-s","tests","-v"]' --protect 'tests/acceptance/*'
   ```

   Review the three Markdown files and `checks.json` in `../app/.factory/`.
   Customize the starter assumptions. Commit those files in the target. Put
   your brief outside the checkout using [this template](docs/task.md).

2. **Enforce.** Run your check on a known bad and a known good input. Confirm
   it finds tests. A zero exit status is the entire check contract. Every
   command is an argument array, executed without a shell in a fresh clone.
   Repeat `--check` for setup or linting. For example, a Node project might
   use `--check '["npm","ci"]' --check '["npm","test"]'` on Linux.
   Use `--protect` for owner-managed checks. The factory always protects
   `.factory/` and `.github/workflows/` in addition to these path globs.

3. **Split.** [Configure OpenCode](docs/opencode.md) and set the four shell
   variables below to model IDs from your providers. Use a clean, named
   branch. Its current commit becomes the base. Choose a new run directory
   outside the target. To inspect generated code before running checks, use
   the manual stages below in place of `advance`.

   ```sh
   python -m factory start ../app ../task.md ../run-01
   python -m factory build ../run-01 "$BUILDER_1" "$BUILDER_2"
   git -C ../run-01/builder-1 status --short
   git -C ../run-01/builder-2 status --short
   python -m factory check ../run-01
   python -m factory review ../run-01 "$REVIEWER_1" "$REVIEWER_2"
   ```

   `check` snapshots **all non-ignored changes**, including new files, into
   one commit per builder. It runs the owner checks plus
   `git diff --check` and prints PASS or FAIL for each candidate. Both
   must supply a change. Reviewers see the same task, diffs, commit IDs and
   check outcomes. The CLI omits builder messages, model names and Git authors.
   Reviewers have no tools. Treat their findings as hypotheses to reproduce.
   See `round-1/{A,B}.patch`, `{A,B}.log` and `reviews.json`.

   For a repair, use the private `candidates.json` mapping to give each
   builder just its findings in `../run-01/feedback-1.md` or `feedback-2.md`.
   Repeat build, check and review once. Each check creates a new round and
   invalidates earlier reviews. Inspect a failed model invocation's
   `.jsonl` and `.stderr` before retrying. After two rounds, revisit the brief.

4. **Land.** Choose A or B from the latest round. For example:

   ```sh
   python -m factory land ../run-01 A
   ```

   The command requires passing checks and both reviews for those exact
   commits. It retests the selected commit in a new checkout. A reproduced
   bug should stop the landing. For a false positive, record why the report
   failed to reproduce. Approve interactively to fast-forward the original
   **local branch**. If the branch or base moved, start again. The run keeps
   `landed.json` with the commit IDs and any dismissed findings.

5. **Improve.** Turn one repeated frustration into a skill edit. Use
   [matched tasks and blind scoring](docs/improve.md) before adopting it.

## Scope and trust

Use trusted repositories on disposable workers with limited credentials.
Clones separate Git history and working files. They share the host, user
account, environment and potentially OpenCode session storage. Agents and
checks can run code. Removing the Git remote, filtering selected Git credentials
and using a terminal prompt do **not** enforce OS isolation or remote branch
protection. Keep production secrets away and treat run directories as private.
Inspect project configuration, plugins, dependencies and ignored files first.

This version serializes work **one change at a time** by checking the base.
Use one operator per run. It does not batch unrelated changes or bisect a queue.
Local checks run on your current OS. The included Actions workflow tests
this factory on Linux, macOS and Windows. For a shared target, use a topic
branch, push it separately, and require owner review and the target's CI on
the exact merge candidate through GitHub rules and a merge queue.

## Verify the factory

```sh
python -B -m unittest discover -s tests -v
python -B examples/queue/mutations.py
python -B scripts/smoke_opencode.py
```

The first two commands use only Python and Git. The third is an optional
OpenCode integration test with a local simulated model. The five seeded
regressions exercise the queue example. They say nothing about coverage of
your own application.

## Further reading

[Source investigation](docs/research.md) · [Decisions and tradeoffs](docs/factory.md) · [Long-running goal](docs/goal.md) · [Skill experiments](docs/improve.md) · [Repository workflow](docs/collaboration.md)
