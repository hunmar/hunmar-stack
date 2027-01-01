"""Run a local, human-gated software factory."""

import argparse
import json
import subprocess
from pathlib import Path

from . import agents, demo, improve, pipeline, project


def path(value):
    return Path(value).expanduser().resolve()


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

    for name, help_text, fn in (
        ("build", "Run two OpenCode builders", agents.build),
        ("review", "Run two blind OpenCode reviewers", pipeline.review),
    ):
        command = commands.add_parser(name, help=help_text)
        command.add_argument("run", type=path)
        command.add_argument("models", nargs=2, metavar="PROVIDER/MODEL")
        command.set_defaults(func=lambda a, fn=fn: fn(a.run, a.models))

    check = commands.add_parser("check", help="Freeze diffs and verify both commits in fresh clones")
    check.add_argument("run", type=path)
    check.set_defaults(func=lambda a: pipeline.check(a.run))
    land = commands.add_parser("land", help="Recheck, prompt for approval and fast-forward locally")
    land.add_argument("run", type=path)
    land.add_argument("side", choices=pipeline.SIDES)
    land.add_argument("--expect-round", type=int, choices=(1, 2),
                      help="Require this review round (use with --expect-sha)")
    land.add_argument("--expect-sha", metavar="SHA",
                      help="Require the full reviewed commit ID (use with --expect-round)")
    land.set_defaults(func=lambda a: pipeline.land(
        a.run, a.side, expect_round=a.expect_round, expect_sha=a.expect_sha
    ))
    sample = commands.add_parser("demo", help="Run a deterministic offline example in a new directory")
    sample.add_argument("directory", type=path)
    sample.set_defaults(func=lambda a: demo.demo(a.directory))
    improve.register(commands)
    args = parser.parse_args()
    try:
        args.func(args)
    except (OSError, ValueError, KeyError, TypeError, EOFError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"factory: {exc}\n")


if __name__ == "__main__":
    main()
