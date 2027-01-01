"""Project setup, trust boundaries, and Git operations."""

import json
import os
import subprocess
import sys
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

SKILLS = ("design-principles.md", "project-goals.md", "empirical-research.md")


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write(path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    temp.replace(path)


def git_bytes(repo, *args):
    result = subprocess.run(["git", *args],
                            cwd=repo, capture_output=True, timeout=120)
    if result.returncode:
        raise ValueError(f"git {args[0]} failed in {repo}: {result.stderr.decode(errors='replace')}")
    return result.stdout


def git(repo, *args):
    return git_bytes(repo, *args).decode().strip()


def child_env():
    env = os.environ.copy()
    for name in ("GH_TOKEN", "GITHUB_TOKEN", "GIT_ASKPASS", "SSH_AUTH_SOCK"):
        env.pop(name, None)
    return env


def clone(source, path, branch):
    git(source, "clone", "--quiet", "--no-local", "--single-branch", "--no-tags",
        "--branch", branch, "--", str(source), str(path))
    git(path, "remote", "remove", "origin")


def validate(config):
    commands = config.get("checks") if isinstance(config, dict) else None
    if not isinstance(commands, list) or not commands:
        raise ValueError("Set at least one check in .factory/checks.json")
    for args in commands:
        if not isinstance(args, list) or not args or not all(isinstance(s, str) and s for s in args):
            raise ValueError("Checks must be nonempty argument arrays")
    paths = config.get("protected", [])
    if not isinstance(paths, list) or not all(isinstance(p, str) and p for p in paths):
        raise ValueError("protected must be an array of glob patterns")


def init(repo, checks, protected=None):
    config = {"checks": checks, "protected": protected or []}
    validate(config)
    directory = repo / ".factory"
    directory.mkdir()
    for name in SKILLS:
        (directory / name).write_bytes((ROOT / ".factory" / name).read_bytes())
    write(directory / "checks.json", config)
    print(f"Review and commit {directory} before starting.")


def clean_base(repo):
    if Path(git(repo, "rev-parse", "--show-toplevel")).resolve() != repo:
        raise ValueError("Specify the root of a Git checkout")
    if git(repo, "status", "--porcelain", "--untracked-files=all"):
        raise ValueError("Commit or set aside changes first. The target must be clean.")
    return git(repo, "rev-parse", "HEAD"), git(repo, "symbolic-ref", "--short", "HEAD")


def start(repo, task, run):
    if run.is_relative_to(repo):
        raise ValueError("Choose a new run directory outside the target repo.")
    base, branch = clean_base(repo)
    task_text = task.read_text(encoding="utf-8").strip()
    if not task_text.lower().partition("## acceptance criteria")[2].strip():
        raise ValueError("Task needs a ## Acceptance criteria section with observable outcomes.")
    config = checks(repo, base)
    skills = [git(repo, "show", f"{base}:.factory/{name}") for name in SKILLS]
    if not all(skills):
        raise ValueError("Empty decision file")
    run.mkdir(mode=0o700, parents=True)
    brief = "\n\n".join(skills + [task_text,
        "Implement only this task. Leave your changes in this checkout. No pushes or landing. "
        "Keep the acceptance checks intact. The owner runs these commands from the repo root:",
        json.dumps(config["checks"])])
    (run / "brief.md").write_text(brief + "\n", encoding="utf-8")
    for n in (1, 2):
        dest = run / f"builder-{n}"
        clone(repo, dest, branch)
        if git(dest, "rev-parse", "HEAD") != base:
            raise ValueError("Target moved during setup. Use a new run.")
    write(run / "run.json", dict(repo=str(repo), branch=branch, base=base,
                                 title=task_text.splitlines()[0].lstrip("# ")[:100]))
    print(f"Two independent checkouts at {base[:12]} in {run}")


def checks(repo, base):
    config = json.loads(git(repo, "show", base + ":.factory/checks.json"))
    validate(config)
    return config


def execute(config, cwd, log):
    passed = True
    with log.open("wb") as out:
        for command in config["checks"]:
            args = [sys.executable if s == "{python}" else s for s in command]
            out.write((json.dumps(args) + "\n").encode())
            out.flush()
            try:
                result = subprocess.run(args, cwd=cwd, env=child_env(), timeout=600, stdin=subprocess.DEVNULL,
                                        stdout=out, stderr=subprocess.STDOUT)
                passed &= result.returncode == 0
                out.write(f"\nexit {result.returncode}\n".encode())
            except (subprocess.TimeoutExpired, OSError) as exc:
                out.write(f"\n{exc}\n".encode())
                passed = False
    return passed


def active(run):
    for marker in ("aborted", "landed"):
        if (run / f"{marker}.json").exists():
            raise ValueError(f"This run has already been {marker}.")


@contextmanager
def writer(run):
    """Serialize CLI actions, including time spent waiting for the operator."""
    with (run / ".writer.lock").open("a+b") as lock:
        try:
            if os.name == "nt":
                import msvcrt
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise ValueError("Another factory action may be running. Wait and refresh.") from exc
        # Closing the handle releases the OS lock, including after process exit.
        active(run)
        yield
