# Does OpenCode choose the right skill?

With the current project instructions, Qwen3.5-4B loaded the expected
skill first for **14 of 15 substantive requests**. We repeated the one
miss in a fresh session. It loaded `poteto-mode` first, then
`empirical-research` on the next tool call without a hint. Both simple
lookups skipped skills as intended but failed to read the file.

The 17 scored sessions stopped at the first tool result. The two-call
replay used the same experiment prompt and settings. It confirmed that
both full skills loaded and left the first-action score unchanged.
Task completion and review quality require separate tests.

## What we measured

We used OpenCode 2.7.0 with its default agent and full Code Mode in a
disposable clone of hunmar-stack. The OpenCode CLI read the [project guidance](../AGENTS.md#opencode-skills)
and [skill descriptions](../.opencode/skills) and offered its normal tools.
We gave each session one prompt, without a skill invocation, special
agent or preset tool calls. The offline demo supplied the two patches.

A match required a completed `skill` call as the first tool, the expected
ID and the actual skill body in the result. For lookups we checked if the
model skipped skills and examined the tool output for the requested value.

We used [Qwen3.5-4B Q4_K_M](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/tree/e87f176479d0855a907a41277aca2f8ee7a09523)
via llama.cpp on Linux CPU with thinking off, temperature zero, seed 405
and a 96-token limit per model response. This budget was for measuring
the first choice. A normal coding session needs more room.

## Requests and first actions

These prompts cover nine of the fifteen project skills. We used the
same model, skill descriptions and settings while refining the project
instructions. Some prompts helped tune those instructions. Treat the
results as regression checks for this setup. A new task or a different
model may lead to a different choice.

| Request | Expected | First action |
| --- | --- | --- |
| Explain what happens in hunmar-stack from the moment I request changes in Desktop until the next round appears. Point out which functions do the work. No edits. | `how` | `how` |
| Fix the bug in `factory/project.py` that lets a blank command name pass validation. Demonstrate a failure before making the change and show it passes after. | `tdd` | `tdd` |
| Compare the two patches in `.runs/queue-demo/run`. Which should we keep and why? Read only. | `arena` | `arena` |
| What would be a fair experiment to tell if two builders save me time on this repo? Don't run it yet. | `empirical-research` | `empirical-research` |
| What is the exact name in our `package.json`? Return just the package name. | No skill | No skill |
| Which part of the CLI stops an old Desktop tab from landing a different commit after a repair? Walk me through the call path. Leave the checkout untouched. | `how` | `how` |
| The checker accepts a command whose program is only spaces. Fix that in `factory/project.py` and cover the case where a later argument is all spaces and must survive. | `tdd` | `tdd` |
| I want people to spend less time deciding whether to accept a patch. Write a short brief that spells out what a win would look like without letting more bugs through. | `project-goals` | `project-goals` |
| Someone says skipping the second builder would halve turnaround. What experiment on this repository could show that claim is wrong? Don’t run any models. | `empirical-research` | **`poteto-mode`** |
| Look at both proposals in `.runs/queue-demo/run`. Which one would you keep, what would you borrow from the other, and what would you reject? Don’t change anything. | `arena` | `arena` |
| A reviewer says the queue fix still starts another job with four already running on three slots. Check that claim against the passing patch in `.runs/queue-demo/run` and tell me the result. | `interrogate` | `interrogate` |
| Reply with just the package name in `package.json`. | No skill | No skill |
| Take the Desktop review panel through a staged redesign. First investigate where users lose their place, then plan, implement in small steps and verify each step. Stop for owner review. | `poteto-mode` | `poteto-mode` |
| If making the queue demo faster would add a required online service, which choice best fits our project priorities and why? | `design-principles` | `design-principles` |
| Before we code, propose a public interface for the Desktop plugin to request a repair from the CLI. What should each side own and what happens if I retry? | `architect` | `architect` |
| Help me move review history into the native panel over several milestones. Understand today's flow, write a plan, build the first milestone and test it. Keep track of what remains for next time. | `poteto-mode` | `poteto-mode` |
| Would saving a few minutes on the offline demo justify requiring Docker for every contributor? Make the call using this repo’s existing tradeoffs. Leave the files alone. | `design-principles` | `design-principles` |

## What changed during testing

The first 4B trial matched 11 of 13 substantive requests. A staged redesign
started with `how` because the first step involved reading code. A request
to weigh a dependency against project priorities loaded `project-goals`.
We tried two revisions, then combined them. The final run repeats all
13 prompts and adds a second staged project and a second tradeoff.

| Instruction tested | Staged redesign | Online service tradeoff |
| --- | --- | --- |
| Pick the most specific matching skill | `how` | `project-goals` |
| Give the full project priority over its first step | `poteto-mode` | `poteto-mode` |
| Lead with tradeoffs and shorten the project rule | `project-goals` | `design-principles` |
| Current rules | `poteto-mode` | `design-principles` |

Both package-name lookups failed in Code Mode on the initial and final runs.
OpenCode marked `execute` as completed even when its output reported an
error. The model tried to use Node’s `fs`, which that runtime doesn't
provide. We let one initial session try four calls. Two sessions with hints
about the built-in `file` API repeated the error, so we left the hints out.

## How much does the model matter?

On the earlier [40f85b8](https://github.com/hunmar/hunmar-stack/commit/40f85b8966012df6c452ba96563a7ea8d2fd2990)
checkout, Qwen3-1.7B loaded `hunmar` for both a walkthrough and a bug,
`verify-hunmar` for comparison and `report` for the simple lookup. No
completed call appeared within 96 generated tokens for the experiment.
Adding a table of skill names alone still missed the walkthrough and
comparison. We narrowed overlapping descriptions and made the default
agent's instructions focus on the requested outcome.

Both the model and instructions changed between that baseline and
the 4B trials. We cannot isolate their contributions. Test your model
when you switch providers or change a skill. The factory’s verification
and human approval gates are independent of skill choice.

## Repeat a check

In a disposable checkout with an authorized model, start a new Desktop
session and ask a question from the table in your own words. Or run
the CLI after setting `MODEL` to an ID from `opencode models`. Inference
may cost money. The CLI command below continues past the first tool call
unless you interrupt it.

```sh
opencode run --standalone --format json --model "$MODEL" --title "Check the repair path" \
  "Walk me through the code that rejects a stale selection after a repair. Leave files untouched."
```

Look for the first `tool_use` event. Expect `part.tool` to be `skill`,
`part.state.status` to be `completed` and `part.state.input.id` to be
`how`. Inspect the returned content. Keep event streams private. The
[scripted smoke test](../scripts/smoke_opencode.py) separately tests that
builders can load and use a skill across isolated checkouts.
