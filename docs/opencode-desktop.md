# Desktop and the local workbench

Use the [native Factory panel](desktop.md) for project reviews. OpenCode
Desktop 2.7.0 loads the project plugin from `opencode.json`. Its
[`./gui-experimental` export](../plugins/hunmar-desktop/package.json)
points to the contract 1.23 manifest. The panel reads the open workspace
through OpenCode and copies commands for you to inspect in Terminal. It
doesn't install a server hook or run Git.

## Start the optional workbench

Use a trusted local checkout with Python 3.11+, Git and Node 22+. In a
second terminal at the repository root, run the following.

```sh
npm ci
npm run dev
```

Use **Workbench** in the Factory panel, type `/workbench` in the session,
or open [127.0.0.1:3000](http://127.0.0.1:3000). The Desktop shortcut
opens that address in a browser. Stop the server with Ctrl+C when done.
Set `PYTHON_BIN` to your Python executable if necessary.

![Two anonymous demo patches compared side by side](images/workbench.png)

*The workbench creates its own demo. The passing letter may differ from
the Desktop example because each run assigns A and B at random.*

| Where | What changes |
| --- | --- |
| Factory panel in Desktop | Reads the latest round in `.runs/`. For a project landing, inspect the full files, then run the copied command and confirm the exact 12-character commit prefix in Terminal. |
| Review & Land in the browser | Compares anonymous queue fixes side by side. The first visit creates a disposable demo in the OS temp directory. Approving it advances only that demo's local branch. |
| Decide & Enforce and OpenCode v2 | Saving **edits this checkout's** `.factory/` files or `opencode.json`. Review the Git diff before committing. |
| Desktop Plugin and Collaboration | Inspect plugin source and draft a handoff to paste into a PR. No messages are sent. |
| Skill Trials | Prepare paired prompts and score blind choices. Trial files live in the OS temp directory. See [the trial protocol](improve.md). |

The workbench binds to loopback and uses the [Python bridge](../factory/desktop_bridge.py).
Keep it on a trusted single-user machine. Local processes can access the API.
Do not forward the port, publish the server or put provider keys in project
settings. Web demos and trials are temporary. Keep real project runs private.

A landing requires passing checks for the chosen commit and two current
reviews. Reproduce any findings. Send a confirmed bug back to the builder.
If a report fails to reproduce, record why before confirming the commit.
The factory rechecks the change in a fresh clone and fast-forwards locally.
The owner handles any push or PR merge separately.
