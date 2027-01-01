# OpenCode v2 for hunmar-stack

The reference version is [OpenCode 2.7.0](https://github.com/anomalyco/opencode/releases/tag/v2.7.0).
Use its release binary or the v2 npm package. Verify the version before
starting. Experimental configuration can change between releases.

```sh
npm install -g @opencode/cli@2.7.0
opencode --version
opencode debug config --standalone
python -B scripts/smoke_opencode.py
```

Run these from the factory root. On a new machine, let
`opencode debug config --standalone` finish once before starting parallel
workers. This initializes OpenCode's local database. Two simultaneous
first starts can otherwise try to create the same SQLite tables.

The optional smoke test targets Linux and macOS. It starts a loopback
server with a dummy key and a temporary home. Each test worker uses an
in-memory database. This setting is confined to the simulated provider
test. Live runs keep your OpenCode storage and account configuration.
The built-in Plan agent supplies a tool-free plan for both workers.
Two real OpenCode sessions load the native `tdd` skill. In each clone
Code Mode runs the failing resize test before editing. The factory runs
the full suite against each proposed commit. Two tool-free reviewers
return fixture judgments. This tests integration. It cannot measure how
well a live model chooses a skill or reasons about a failure.

For live work, connect your provider with `opencode auth login`, then use
`opencode models` to select available IDs. The factory does not provision
an account or choose a paid model. Configure providers outside the target
project so reviewers in temporary directories can use them too.

```sh
# Replace the example IDs with the IDs shown by opencode models.
export BUILDER_1='provider/model-one'
export BUILDER_2='provider/model-two'
export REVIEWER_1='provider/model-three'
export REVIEWER_2='provider/model-four'
```

For the closest match to the source workflow use four different models.
Reviewers must use different provider/model strings. Two reasoning variants
of one model count as the same. Aliases across providers cannot be detected.
Builders can share a model in separate sessions.

After `start`, run `python -m factory advance RUN` with these environment
variables or pass all four IDs after `--models`. The factory calls the built-in
`--agent plan` with the first builder model. A two-step limit and a tool
denial apply only to that standalone process. The operator keeps the usual
interactive Plan mode in Desktop. See
[the managed workflow](factory.md) for repairs, restarts and approval.

## Where skills come from

Desktop discovers the [project skills](../.opencode/skills) in this
checkout. Describe your task normally. [AGENTS.md](../AGENTS.md) guides
the first tool choice. OpenCode sends descriptions to the model, which
can call `skill` to load a full procedure. Inspect the tool activity for
the chosen ID. [Live selection tests](skill-selection.md) cover this path.
The `@` picker is an optional override. The `/factory` command opens the
review panel independently of chat.

In another project's builder clones the adapter adds the absolute path to
[engineering](../.opencode/skills/engineering) to the worker's native
`skills` array. The builder sees descriptions and is instructed to load
the matching skill before editing. The model decides which tool calls
to make. Inspect the `skill` events in the private builder log to audit
that choice. The profile adds no files to the target. Names matter because
[OpenCode 2.7.0](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/config/plugin/skill.ts)
indexes by directory name and a later source can replace an earlier ID.

The adapter adds no operator skills to external projects. OpenCode can
still discover a project's own skills. Planner and reviewer profiles deny
all tools. They receive the committed decisions in the brief or packet.
Skills guide behavior. The CLI enforces checks and approval independently.

## What runs

The adapter passes [opencode.json](../opencode.json) via `OPENCODE_CONFIG_CONTENT`
for each `opencode run --standalone` process. It removes the relative
`./plugins/hunmar-desktop` entry because separate worker directories lack
the factory's GUI package. This replaces the environment variable for that
invocation. OpenCode can still load user, project and
managed settings. We send the prompt on stdin, set a fixed title to avoid
a separate title generation call, and capture JSON events and stderr.
The adapter never passes `--auto`. A permission prompt in a noninteractive
run may be rejected. Inspect the log before granting any additional access.

| Setting | Why it is here |
| --- | --- |
| `full_codemode` | Exposes the Code Mode runtime and file API to the builder. |
| `codemode_repl` | Keeps intermediate variables across calls within the session. |
| `codemode_agents` | Makes `agent()` and `llm()` available for smaller questions. |
| `experimental.subagent_depth: 10` | Limits nested subagent generations, including Code Mode agent calls. |
| `todo`, `artifacts`, `side_threads` | Enables work tracking, artifact support and side threads where the client supports them. |

The recursive approach is to keep large inputs in the REPL, narrow them
with code, hand a smaller question to a child when useful, and check
the result against the source. For example, group test failures by module,
give a child one distinct failure and its stack trace, then rerun the
minimal reproduction. Stop splitting when the child would see the same
problem as the parent.

**Depth 10 is a ceiling.** OpenCode v2.7.0 has no separate `rlm_depth`
option. The default is two. The limit does not force recursion or cap total
model calls, sibling count, tokens or spend. A builder gets 60 steps and
the adapter waits up to 30 minutes per process. Set spend limits with the
provider. Start with a small task and inspect usage before trying deep
delegation. The reviewer profile denies tools and judges only the packet.
Session sharing is disabled. This profile does not enable global home
memory or cross-session indexing.

Upstream references for this version:
[flag registry](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/schema/src/config/flag.ts),
[experimental schema](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/schema/src/config/experimental.ts),
[depth check](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/subagent-depth.ts),
[Code Mode agent calls](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/tool/plugin/codemode-agents.ts).
