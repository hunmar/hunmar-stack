#!/usr/bin/env python3
"""Check which tests catch five independent regressions in the corrected fixture."""

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


HERE = Path(__file__).resolve().parent
CORRECT = "return waiting[:max(0, 3 - running)]"
MUTATIONS = {
    "ignore running jobs": "return waiting[:3]",
    "allow four slots": "return waiting[:max(0, 4 - running)]",
    "use a negative slice": "return waiting[:3 - running]",
    "sort by name": "return sorted(waiting)[:max(0, 3 - running)]",
    "modify the input": "waiting.sort()\n    " + CORRECT,
}


def check(project):
    return subprocess.run(
        [sys.executable, "-B", "-m", "unittest", "-v"],
        cwd=project, capture_output=True, text=True,
    )


def main():
    caught = 0
    with tempfile.TemporaryDirectory() as tmp:
        baseline = shutil.copytree(HERE / "project", Path(tmp) / "baseline",
                                   ignore=shutil.ignore_patterns("__pycache__"))
        subprocess.run([sys.executable, HERE / "builder.py", "good"], cwd=baseline,
                       stdin=subprocess.DEVNULL, check=True)
        source = (baseline / "scheduler.py").read_text(encoding="utf-8")
        result = check(baseline)
        if result.returncode or source.count(CORRECT) != 1:
            raise SystemExit("Expected a passing corrected baseline.\n" + result.stderr)
        for index, (name, replacement) in enumerate(MUTATIONS.items()):
            project = shutil.copytree(baseline, Path(tmp) / str(index))
            (project / "scheduler.py").write_text(source.replace(CORRECT, replacement),
                                                  encoding="utf-8")
            result = check(project)
            failures = [s.split()[1] for s in result.stderr.splitlines() if s.startswith("FAIL: ")]
            if result.returncode and (not failures or "ERROR:" in result.stderr):
                raise SystemExit(result.stderr)
            caught += bool(failures)
            print(f"{name} -> {', '.join(failures) or 'SURVIVED'}")
    print(f"{caught}/{len(MUTATIONS)} mutations caught")
    return int(caught != len(MUTATIONS))


if __name__ == "__main__":
    sys.exit(main())
