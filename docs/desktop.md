# Review a run in OpenCode Desktop

OpenCode Desktop hosts the Factory panel alongside its built-in Terminal
and file viewer. It reads evidence directly from the open checkout. No
additional service, package manager, model key or global plugin install
is needed to review the demo.

![A passing patch in the Factory tab in dark mode](images/factory-changes.png)

*OpenCode Desktop 2.7.0 on Linux, with a scripted example conversation
and the offline queue demo. Candidate letters are randomized at each check.*

## First run

1. Install [OpenCode Desktop v2.7.0](https://github.com/anomalyco/opencode/releases/tag/v2.7.0)
   for your platform. The GUI plugin API is experimental. Use a checkout
   containing [the plugin](../plugins/hunmar-desktop/gui).
2. Open the **hunmar-stack root** as a local project. Start a session.
   If Desktop asks to trust the plugin, review the files before enabling
   **Hunmar Stack Factory**. The project lists it in [opencode.json](../opencode.json).
   The plugin requests the **terminal** capability so it can start a fresh
   CLI process after you select **Open terminal**. It never sends keystrokes
   or answers a prompt. Use only in a trusted checkout with Python on PATH.
3. Open the built-in Terminal at the checkout root and run the following
   command with Python 3.11+ and Git. Choose a fresh name if it already exists.

   ```sh
   python -m factory demo .runs/queue-demo
   ```

4. Open **+ → Factory** in the session's side pane. Alternatively, run
   **Open Factory** from the command palette, use `/factory`, or press
   **Ctrl+Alt+Shift+J**. Press Refresh after the CLI finishes. The menu
   next to Refresh switches runs.
5. Select either candidate and inspect **Changes**, **Checks** and
   **Reviews**. The open-file icon opens the full patch, log or review
   file. Use the full files before approving a change. The panel previews
   patches with Desktop's native split diff viewer, the last 6,000 log characters
   and excerpts from each review. Use the full file for binary changes and
   any preview the host cannot render. A file over 1 MiB disables the landing shortcut.
6. **Approve A** or **Approve B** opens a dialog for the selected passing
   commit. Inspect the pinned command. In a writable local session, choose
   **Open terminal**. **Copy command** also works when the native terminal
   is unavailable. Paste it into a terminal in the same trusted checkout.
   The CLI displays the actual patch and rechecks the commit before asking
   for your decision. Press Enter to decline. Only the demo branch can advance
   in this example. Refresh to see the result.
7. **Request changes** prompts for feedback for just that builder. It closes
   round one for landing. In a live run, use **Advance run** to spend the
   final round on a repair. **Abort** asks you to confirm in Terminal before
   permanently closing the run. Both preserve the reviewed files. Advancing
   even a demo can start configured models and execute generated code.

![Copying a command in a session without terminal access](images/factory-command.png)

*This scripted Desktop session cannot start a terminal. On a writable
local server, the same action offers either opening Terminal or copying
the command. Copying alone leaves the target and the run unchanged.*

![Reproduction steps for the failed candidate in light mode](images/factory-findings.png)

## Compare a repair

After a second check, refresh the panel. The two round cards show how many
candidates passed and how many findings the reviewers reported. Two reviewers
can describe the same bug, so the count includes each report. **A and B are
reshuffled on every check.** Comparing A with A does not identify a builder.

![Current results and the two rounds of a queue repair](images/rounds.png)

Select **Round 1** to reopen the earlier patch, logs and reproduction steps.
This view is read-only. Use **Return to round 2** to inspect the current
commits. If both candidates have the same full commit ID, the panel shows
**Same commit**. Reviewers still need to cover both sides.

![Read-only review of the earlier failure](images/history.png)

*These examples use a scripted conversation and a disposable, repaired
queue demo in Desktop 2.7.0 on Linux. The demo branch has not advanced.*

Both the approval and feedback commands include `--expect-round` and `--expect-sha` with the full
commit ID. These options travel together. A command copied before a repair
stops if the round changes, even if a commit ID stays the same. A changed
commit within a round also stops the command. Refresh and inspect the latest
files before copying a new command. Existing CLI commands without these
options still target the latest round and require interactive confirmation.

## Real projects

Follow [the CLI setup](../README.md#run-a-real-task), keeping the target
project outside the factory checkout. Use a fresh directory under `.runs`
in place of the sibling run directory throughout. For example, with
[OpenCode configured](opencode.md), run these from the factory terminal.

```sh
python -m factory start ../app ../task.md .runs/resize
python -m factory advance .runs/resize
```

After `start`, the **Advance run** button can run the second command.
The terminal needs your four model IDs for the first advance. A Desktop
started outside your shell may have a different environment. In that case
supply `--models` once in Terminal. Use a disposable environment for this
[automatic workflow](factory.md). Refresh to see the last saved stage.
After a crash, use **Resume run** or rerun the same `advance` command.
The displayed phase is the last checkpoint. An OS lock prevents a second
writer while the original command is running. Interrupted checks leave
their logs in the run’s `.checking-*` folder without consuming a round.

![A live first-round build and its saved plan in the Factory panel](images/factory-progress.png)

*OpenCode Desktop 2.7.0 on Linux. The plan and active stage on the right
come from a local run on this repository. The conversation on the left
is a scripted walkthrough. The preview displays up to 560 characters
of the plan while work is in progress.*

The panel reads `.runs/NAME/run.json` or `.runs/NAME/run/run.json` plus
the saved workflow, proposals, available rounds and decision records. Names must begin with a letter or
digit and use only ASCII letters, digits, dots, dashes and underscores.
Existing runs outside the workspace remain CLI-only. Never commit a run,
including one used for a cross-agent review. Each contributor should use a
separate checkout and share the PR and tested Git commit, not the run folder.

## If the panel is missing

- Open a session in the correct local workspace. Confirm that
  `plugins/hunmar-desktop/gui/plugin.toml` exists in your branch.
  Reopen Desktop after switching branches and check Settings → Plugins.
- Confirm the CLI and Desktop use compatible v2 releases. The [native
  contract](https://github.com/anomalyco/opencode/tree/v2.7.0/packages/desktop/plugins)
  used here is 1.23. Version 1 plugins use a different API.
- If the panel opens with no runs, check the terminal's working directory,
  then Refresh. A partial new round never falls back to an older pass.
  Finish the current check and review or inspect the CLI error.

## Contributor checks

Run `node --test plugins/hunmar-desktop/tests/desktop-data.test.cjs` with Node 22+ for the evidence
reader. The native plugin itself does not require Node. In Desktop, verify
the demo in both themes, switch candidates and confirm that only the passing
candidate offers approval. Verify that copying alone does not change Git.
