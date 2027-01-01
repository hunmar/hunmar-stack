"""Offline walkthrough with no provider credentials or automatic landing."""

import shutil
import subprocess
import sys

from .pipeline import check, current, propose
from .project import ROOT, git, init, start, write


def demo(path):
    path.mkdir(mode=0o700, parents=True)
    example = ROOT / "examples" / "queue"
    repo, run = path / "project", path / "run"
    shutil.copytree(example / "project", repo, ignore=shutil.ignore_patterns("__pycache__"))
    git(repo, "init", "-b", "main")
    init(repo, [["{python}", "-B", "-m", "unittest", "-v"]], ["test_scheduler.py"])
    git(repo, "add", "-A")
    git(repo, "-c", "user.name=Demo", "-c", "user.email=demo@localhost",
        "commit", "--no-gpg-sign", "-m", "Reproduce oversubscribed queue")
    start(repo, example / "task.md", run)
    for n, variant in enumerate(("good", "bug"), 1):
        subprocess.run([sys.executable, example / "builder.py", variant],
                       input=(run / "brief.md").read_bytes(), cwd=run / f"builder-{n}", check=True)
    entries = check(run)
    folder, _ = current(run)
    if [e["passed"] for e in sorted(entries.values(), key=lambda e: e["builder"])] != [True, False]:
        raise ValueError("Unexpected result from the demo builders")
    reviews = []
    for model, summary in (("fixture/boundary", "Clamping covers resize."),
                           ("fixture/order", "Slicing preserves order and input.")):
        report = {}
        for side, entry in entries.items():
            passed = entry["passed"]
            report[side] = dict(sha=entry["sha"], summary=summary if passed else "Negative slice",
                                bugs=[] if passed else [dict(steps="next_batch([1, 2], 4)",
                                                              expected="[]", actual="[1]")])
        reviews.append(dict(model=model, report=report))
    write(folder / "reviews.json", reviews)
    propose(run)
    winner = next(side for side in entries if entries[side]["passed"])
    print("Demo uses simulated agents. Main still contains the bug.")
    print(f'Inspect the diff and approve interactively: python -m factory land "{run}" {winner}')
    return winner
