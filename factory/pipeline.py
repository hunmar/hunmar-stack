"""Freeze two candidates, check them, obtain blind opinions and land one."""

import fnmatch
import json
import re
import secrets
import sys
import tempfile
from pathlib import Path

from . import agents
from .project import checks, clean_base, clone, execute, git, git_bytes, read, write

SIDES = ("A", "B")


def snapshot(source, base, title, branch, protected):
    git(source, "add", "-A")
    tree = git(source, "write-tree")
    paths = git_bytes(source, "diff", "--no-renames", "--name-only", "-z", base, tree).decode().split("\0")
    patterns = [".factory", ".factory/*", ".github/workflows/*", *protected]
    if not paths[0]:
        raise ValueError(f"No change in {source}")
    for path in paths[:-1]:
        if any(fnmatch.fnmatchcase(path, p) for p in patterns):
            raise ValueError(f"Protected path in {source}: {path}")
    sha = git(source, "-c", "user.name=Factory", "-c", "user.email=factory@localhost",
              "commit-tree", tree, "-p", base, "-m", title or "Implement task")
    git(source, "update-ref", f"refs/heads/{branch}", sha)
    return sha


def test_commit(source, branch, sha, config, log):
    with tempfile.TemporaryDirectory() as tmp:
        test = Path(tmp) / "check"
        clone(source, test, branch)
        if git(test, "rev-parse", "HEAD") != sha:
            raise ValueError("Candidate branch changed. Cannot verify that commit.")
        passed = execute(config, test, log)
        if git(test, "rev-parse", "HEAD") != sha or git(test, "diff", "--name-only", sha):
            raise ValueError(f"Checks changed tracked files. Inspect {log}")
        return passed


def check(run):
    state = read(run / "run.json")
    base = state["base"]
    config = checks(Path(state["repo"]), base)
    number = 2 if (run / "round-1").exists() else 1
    folder = run / f"round-{number}"
    if folder.exists():
        raise ValueError("Two rounds exhausted. Review the evidence or start a new run.")
    branch = f"factory-{number}"
    order = [1, 2]
    secrets.SystemRandom().shuffle(order)
    entries = {}
    for side, n in zip(SIDES, order):
        source = run / f"builder-{n}"
        sha = snapshot(source, base, state["title"], branch, config.get("protected", []))
        entries[side] = dict(builder=n, sha=sha, branch=branch)
    folder.mkdir()
    packet = [(run / "brief.md").read_text(encoding="utf-8")]
    for side, entry in entries.items():
        source = run / f"builder-{entry['builder']}"
        sha = entry["sha"]
        patch = git_bytes(source, "diff", "--no-ext-diff", "--no-textconv", "--binary", base, sha)
        (folder / f"{side}.patch").write_bytes(patch)
        entry["passed"] = test_commit(source, branch, sha, config, folder / f"{side}.log")
        outcome = "PASS" if entry["passed"] else "FAIL"
        print(f"{side} {outcome} {sha}")
        packet.append(f"## Candidate {side} {sha}\nChecks: {outcome}\n\n{patch.decode(errors='replace')}")
    packet.append(
        "Review BOTH candidate diffs against the task. Do not implement the task. "
        "Respond with one JSON object keyed by A and B. Each value must contain the exact "
        'candidate "sha", a nonempty "summary" of evidence and a "bugs" array. '
        'For each concrete bug supply {"steps":"specific inputs and reproduction",'
        '"expected":"required behavior","actual":"observed or deduced behavior"}. '
        "Use [] for no bugs. Avoid stylistic objections. No Markdown fences."
    )
    (folder / "packet.md").write_text("\n\n".join(packet), encoding="utf-8")
    write(folder / "candidates.json", entries)
    print(f"Give only {folder / 'packet.md'} to each reviewer.")
    return entries


def current(run):
    folder = run / ("round-2" if (run / "round-2").exists() else "round-1")
    return folder, read(folder / "candidates.json")


def validate_review(report, entries):
    if not isinstance(report, dict) or set(report) != set(SIDES):
        raise ValueError("Review must cover both A and B")
    for side in SIDES:
        item = report[side]
        if not isinstance(item, dict) or item.get("sha") != entries[side]["sha"]:
            raise ValueError(f"Stale or incomplete review for {side}")
        if not isinstance(item.get("summary"), str) or not item["summary"].strip():
            raise ValueError("Review requires a summary")
        if not isinstance(item.get("bugs"), list):
            raise ValueError("Review requires a bugs array")
        for bug in item["bugs"]:
            if not isinstance(bug, dict) or not all(
                isinstance(bug.get(k), str) and bug[k].strip() for k in ("steps", "actual", "expected")
            ):
                raise ValueError("A finding requires steps, expected and actual")


def reviewer_id(model):
    # Match Desktop and the workbench. A reasoning variant is not another reviewer.
    identity = model.partition("#")[0].strip() if isinstance(model, str) else ""
    if not identity:
        raise ValueError("Missing reviewer model")
    return identity


def review(run, models):
    folder, entries = current(run)
    prompt = (folder / "packet.md").read_text(encoding="utf-8")
    if len(models) != 2 or len({reviewer_id(m) for m in models}) != 2:
        raise ValueError("Use two distinct reviewer models")

    def judge(item):
        n, model = item
        with tempfile.TemporaryDirectory() as tmp:
            result = agents.invoke(Path(tmp), "reviewer", model, prompt, folder / f"judge-{n}.jsonl")
        report = json.loads(result)
        validate_review(report, entries)
        return dict(model=model, report=report)

    reports = agents.pair(judge, enumerate(models, 1))
    write(folder / "reviews.json", reports)
    print(f"Inspect {folder / 'reviews.json'} before choosing a candidate.")


def opinions(folder, entries, side):
    reports = read(folder / "reviews.json")
    if not isinstance(reports, list) or len(reports) != 2:
        raise ValueError("Two reviews required")
    models = set()
    bugs = []
    for item in reports:
        model = item["model"]
        models.add(reviewer_id(model))
        validate_review(item["report"], entries)
        result = item["report"][side]
        print(json.dumps([model, result["summary"]]))
        bugs.extend(result["bugs"])
    if len(models) != 2:
        raise ValueError("Need two different reviewer models")
    return bugs


def confirm(sha, bugs):
    if not sys.stdin.isatty():
        raise ValueError("Landing requires a human at an interactive terminal")
    dismissed = []
    for bug in bugs:
        print(json.dumps(bug))
        reason = input("If you could NOT reproduce this, explain why. Otherwise press Enter to stop: ")
        if not reason.strip():
            raise ValueError("Finding unresolved. Send it back to the builder.")
        dismissed.append(dict(bug=bug, reason=reason))
    if input(f"Type {sha[:12]} to approve this exact commit: ").strip() != sha[:12]:
        raise ValueError("Approval declined")
    return dismissed


def land(run, side, *, expect_round=None, expect_sha=None):
    if (expect_round is None) != (expect_sha is None):
        raise ValueError("Use --expect-round and --expect-sha together")
    if expect_sha is not None and not re.fullmatch(r"[0-9a-f]{40}(?:[0-9a-f]{24})?", expect_sha):
        raise ValueError("--expect-sha requires a full Git commit ID")
    folder, entries = current(run)
    if expect_round is not None and folder.name != f"round-{expect_round}":
        raise ValueError("Review round changed. Refresh and inspect the latest candidates.")
    entry = entries[side]
    sha = entry["sha"]
    if expect_sha is not None and sha != expect_sha:
        raise ValueError("Candidate commit changed. Refresh and inspect the latest candidates.")
    state = read(run / "run.json")
    repo, base = Path(state["repo"]), state["base"]
    source = run / f"builder-{entry['builder']}"
    if entry["passed"] is not True:
        raise ValueError("Failed checks. Landing blocked.")
    if clean_base(repo) != (base, state["branch"]):
        raise ValueError("Target branch or base changed. Start a fresh run.")
    if git(source, "show", "-s", "--format=%P", sha) != base:
        raise ValueError("Expected a direct child of the approved base")
    print(f"Target: {repo} on {state['branch']}\n{base} -> {sha}")
    patch = git_bytes(source, "diff", "--no-ext-diff", "--no-textconv", "--binary", base, sha)
    if (folder / f"{side}.patch").read_bytes() != patch:
        raise ValueError("Review patch changed")
    print(patch.decode(errors="replace").replace("\x1b", r"\x1b").replace("\r", r"\r"))
    bugs = opinions(folder, entries, side)
    if not test_commit(source, entry["branch"], sha, checks(repo, base), folder / "final.log"):
        raise ValueError("Final recheck failed. No landing.")
    stat = git(source, "diff", "--no-ext-diff", "--shortstat", base, sha)
    if stat:
        print(f"Diff summary: {stat}")
    dismissed = confirm(sha, bugs)
    git(repo, "fetch", "--no-tags", "--no-write-fetch-head", str(source), sha)
    if clean_base(repo) != (base, state["branch"]) or current(run) != (folder, entries):
        raise ValueError("Target or round changed during approval")
    git(repo, "merge", "--ff-only", "--no-squash", "--no-overwrite-ignore", sha)
    if git(repo, "rev-parse", "HEAD") != sha:
        raise ValueError("Unexpected HEAD after fast-forward. Inspect the checkout.")
    write(run / "landed.json", dict(base=base, sha=sha, side=side, dismissed=dismissed))
    print(f"Landed {sha} locally. No push performed.")
