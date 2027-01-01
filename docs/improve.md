# Does a skill edit help?

Take one recurring problem and change one instruction. For example, if a bug
keeps coming back, compare “Add tests” with “Reproduce the bug in a failing
test before changing the implementation.” Save the full skill before and
after as `current.md` and `candidate.md`. Remove version labels and dates.

Choose several real tasks before running anything. Include a task where the
change could hurt. In `tasks.json`, describe the work, the evidence a judge
should look for, and any task where a loss should veto the change.

```json
[
  {
    "task": "Fix the export that drops rows with empty comments.",
    "rubric": "Show a failing case on the original code and a passing export with the same row count after the fix.",
    "critical": true
  },
  {
    "task": "Fix the crash on a blank CSV file.",
    "rubric": "A blank file imports zero records. Other parse errors stay visible."
  },
  {
    "task": "Correct the CSV example in the README.",
    "rubric": "The example runs as written and the patch only touches documentation."
  }
]
```

From the factory checkout, choose a fresh run directory outside the project
that the agents will see. Paths are relative to the working directory.

```sh
python -m factory improve prepare ../current.md ../candidate.md ../tasks.json ../trial-01
```

The command randomly assigns A and B **separately for each task**. Keep
`key.json` and the run directory private. The commands prepare and score the
trial. You run the agents and collect their evidence.

1. For each numbered folder, give the contents of `A.md` and `B.md` to two
   fresh sessions. Use the same model, starting commit, tools, and budget.
   Give each an independent checkout with no access to the other prompts.
2. Give a fresh judge the contents of `judge.md` and both results labeled A
   and B. Include patches and check logs. Strip authors, paths revealing the
   assignment, and other identifying details. Keep the judge's rationale.
3. Replace each `null` in `../trial-01/votes.json` with `"A"`, `"B"`, or
   `"tie"`. Collect every vote before looking at the key.

```sh
python -m factory improve score ../trial-01
```

The candidate must win **more than half of all tasks** and lose **no
critical task**. A tie contributes no win. Missing or invalid ballots fail.
For example, two wins and a loss on the export task keep the current skill.

Scoring only prints a recommendation. Review the evidence before applying a
winning edit in a separate change. For a small or noisy trial, repeat on
fresh tasks before generalizing the result.
