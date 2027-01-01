"""Run a local, human-gated software factory."""

import argparse
import json
import os
import subprocess
from pathlib import Path

from . import agents, demo, flow, improve, pipeline, project


def path(value):
    return Path(value).expanduser().resolve()


def advance(args):
    models = args.models
    if models is None and not (args.run / "flow.json").exists():
        models = [os.environ.get(key) for key in ("BUILDER_1", "BUILDER_2", "REVIEWER_1", "REVIEWER_2")]
    proposal = flow.advance(args.run, models)
    folder, entries = pipeline.current(args.run)
    for side, details in proposal["candidates"].items():
        status = "PASS" if entries[side]["passed"] else "FAIL"
        print(f"{side} {status} {details['sha']}  +{details['additions']} -{details['deletions']}  "
              f"{details['findings']} findings")
    print(f"Stopped for human review. Inspect {folder}. No landing performed.")


def main():
    parser = argparse.ArgumentParser(prog="python -m factory", description=__doc__)
    commands = parser.add_subparsers(required=True)
    init = commands.add_parser("init", help="Add decision files and checks to a project")
    init.add_argument("repo", type=path)
    init.add_argument("--check", action="append", type=json.loads, required=True,
                      help="JSON argument array, repeat for additional checks")
    init.add_argument("--protect", action="append", help="Glob for owner-controlled files")
    init.set_defaults(func=lambda a: project.init(a.repo, a.check, a.protect))

    start = commands.add_parser("start", help="Start two independent copies of a clean checkout")
    start.add_argument("repo", type=path)
    start.add_argument("task", type=path)
    start.add_argument("run", type=path)
    start.set_defaults(func=lambda a: project.start(a.repo, a.task, a.run))

    advance_run = commands.add_parser("advance", help="Plan, build, verify and review. Stop before landing")
    advance_run.add_argument("run", type=path)
    advance_run.add_argument("--models", nargs=4, metavar=("BUILDER_1", "BUILDER_2", "REVIEWER_1", "REVIEWER_2"))
    advance_run.set_defaults(func=advance, locked=True)

    for name, help_text, fn in (
        ("build", "Run two OpenCode builders", agents.build),
        ("review", "Run two blind OpenCode reviewers", pipeline.review),
    ):
        command = commands.add_parser(name, help=help_text)
        command.add_argument("run", type=path)
        command.add_argument("models", nargs=2, metavar="PROVIDER/MODEL")
        command.set_defaults(func=lambda a, fn=fn: fn(a.run, a.models), locked=True, manual=name)

    check = commands.add_parser("check", help="Freeze diffs and verify both commits in fresh clones")
    check.add_argument("run", type=path)
    check.set_defaults(func=lambda a: pipeline.check(a.run), locked=True, manual="check")

    for name, help_text, fn in (
        ("land", "Recheck, prompt for approval and fast-forward locally", pipeline.land),
        ("changes", "Request one more round for a reviewed commit", pipeline.request_changes),
    ):
        decision = commands.add_parser(name, help=help_text)
        decision.add_argument("run", type=path)
        decision.add_argument("side", choices=pipeline.SIDES)
        decision.add_argument("--expect-round", type=int, choices=(1, 2), required=name == "changes",
                              help="Require this review round (use with --expect-sha)")
        decision.add_argument("--expect-sha", metavar="SHA", required=name == "changes",
                              help="Require the full reviewed commit ID (use with --expect-round)")
        decision.set_defaults(locked=True, func=lambda a, fn=fn: fn(
            a.run, a.side, expect_round=a.expect_round, expect_sha=a.expect_sha
        ))
    abort = commands.add_parser("abort", help="Close a run interactively and preserve its evidence")
    abort.add_argument("run", type=path)
    abort.set_defaults(func=lambda a: pipeline.abort(a.run), locked=True)

    sample = commands.add_parser("demo", help="Run a deterministic offline example in a new directory")
    sample.add_argument("directory", type=path)
    sample.set_defaults(func=lambda a: demo.demo(a.directory))
    improve.register(commands)
    args = parser.parse_args()
    try:
        if not getattr(args, "locked", False):
            return args.func(args)
        with project.writer(args.run):
            manual = getattr(args, "manual", None)
            if manual and (args.run / "flow.json").exists():
                raise ValueError("Managed run. Resume with advance instead of running individual stages.")
            args.func(args)
            if manual == "review":
                pipeline.propose(args.run)
    except (OSError, ValueError, KeyError, TypeError, EOFError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"factory: {exc}\n")


if __name__ == "__main__":
    main()
