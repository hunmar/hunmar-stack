"""Freeze two candidates, check them, obtain blind opinions and land one."""

import fnmatch
import json
import re
import secrets
import sys
import tempfile
from pathlib import Path

from . import agents
from .project import active, checks, clean_base, clone, execute, git, git_bytes, read, write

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
        # Always verify the exact diff, even for a project with a single check.
        commands = [*config["checks"], ["git", "diff", "--check", "HEAD^", "HEAD"]]
        passed = execute({"checks": commands}, test, log)
        if git(test, "rev-parse", "HEAD") != sha or git(test, "diff", "--name-only", sha):
            raise ValueError(f"Checks changed tracked files. Inspect {log}")
        return passed


def check(run):
    active(run)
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
    # An interrupted verifier must never consume a round or expose half a packet.
    with tempfile.TemporaryDirectory(dir=run, prefix=".checking-") as temp:
        staging = Path(temp) / "results"
        staging.mkdir()
        _verify(run, staging, base, entries, config)
        staging.rename(folder)
    print(f"Give only {folder / 'packet.md'} to each reviewer.")
    return entries


def _verify(run, folder, base, entries, config):
    packet = [(run / "brief.md").read_text(encoding="utf-8")]
    for side, entry in entries.items():
        source = run / f"builder-{entry['builder']}"
        sha = entry["sha"]
        patch = git_bytes(source, "diff", "--no-ext-diff", "--no-textconv", "--binary", base, sha)
        (folder / f"{side}.patch").write_bytes(patch)
        entry["passed"] = test_commit(source, entry["branch"], sha, config, folder / f"{side}.log")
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
    active(run)
    folder, entries = current(run)
    prompt = (folder / "packet.md").read_text(encoding="utf-8")
    if len(models) != 2 or len({reviewer_id(m) for m in models}) != 2:
        raise ValueError("Use two distinct reviewer models")

    def judge(item):
        n, model = item
        return agents.review_one(folder, entries, n, model, prompt, validate_review)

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


def _diff_summary(source, base, sha):
    raw = git_bytes(source, "diff", "--no-ext-diff", "--no-textconv", "--no-renames",
                    "--numstat", "-z", base, sha)
    files = additions = deletions = 0
    risks = set()
    for line in raw.rstrip(b"\0").split(b"\0"):
        added, removed, path = line.decode(errors="replace").split("\t", 2)
        files += 1
        if added == "-":
            risks.add("Binary change")
        else:
            additions += int(added)
            deletions += int(removed)
        if Path(path).name in {"package.json", "package-lock.json", "pyproject.toml",
                              "requirements.txt", "go.mod", "Cargo.toml", "Cargo.lock"}:
            risks.add("Dependency manifest")
        if path.startswith(".github/") or path.endswith((".yaml", ".yml", ".toml", ".json")):
            risks.add("Configuration change")
    if deletions:
        risks.add("Removed lines")
    if additions + deletions > 200:
        risks.add("Over 200 changed lines")
    return dict(files=files, additions=additions, deletions=deletions, risks=sorted(risks))


def _verified_patch(folder, side, source, base, sha):
    if git(source, "show", "-s", "--format=%P", sha) != base:
        raise ValueError("Expected a direct child of the approved base")
    patch = git_bytes(source, "diff", "--no-ext-diff", "--no-textconv", "--binary", base, sha)
    if (folder / f"{side}.patch").read_bytes() != patch:
        raise ValueError("Review patch changed")
    return patch


def propose(run):
    active(run)
    base = read(run / "run.json")["base"]
    folder, entries = current(run)
    candidates = {}
    for side in SIDES:
        entry = entries[side]
        sha = entry["sha"]
        source = run / f"builder-{entry['builder']}"
        _verified_patch(folder, side, source, base, sha)
        bugs = opinions(folder, entries, side)
        candidates[side] = dict(sha=sha, findings=len(bugs), **_diff_summary(source, base, sha))
    proposal = dict(round=int(folder.name[-1]), base=base, candidates=candidates)
    write(folder / "proposal.json", proposal)
    return proposal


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


def _selection(run, side, expect_round, expect_sha):
    active(run)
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
    _gate(run, folder)
    return folder, entries


def _gate(run, folder):
    active(run)
    if (folder / "request.json").exists():
        raise ValueError("Changes requested. Review the next round before landing.")
    if (run / "flow.json").exists():
        flow = read(run / "flow.json")
        if flow["phase"] != "gate" or flow.get("error") or folder.name != f"round-{flow['round']}":
            raise ValueError("Run is incomplete. Resume with advance before deciding.")


def request_changes(run, side, *, expect_round, expect_sha):
    folder, entries = _selection(run, side, expect_round, expect_sha)
    if folder.name != "round-1":
        raise ValueError("Two rounds exhausted. Start a new run.")
    if not sys.stdin.isatty():
        raise ValueError("Feedback requires a human at an interactive terminal")
    entry = entries[side]
    reason = input(f"Request changes for {side} {entry['sha'][:12]} (blank cancels): ").strip()
    if not reason:
        raise ValueError("Request cancelled")
    _gate(run, folder)
    if current(run) != (folder, entries):
        raise ValueError("Candidates changed during feedback. Refresh the review.")
    feedback = run / f"feedback-{entry['builder']}.md"
    temp = feedback.with_suffix(".tmp")
    temp.write_text(reason + "\n", encoding="utf-8")
    temp.replace(feedback)
    write(folder / "request.json", dict(side=side, sha=entry["sha"], reason=reason))
    print("Request saved. Advance the run to build and verify the final round.")


def abort(run):
    active(run)
    state = read(run / "run.json")
    if not sys.stdin.isatty():
        raise ValueError("Aborting requires a human at an interactive terminal")
    print(f"Stop {run} and keep all evidence. Target: {state['repo']}")
    if input("Type ABORT to close this run: ").strip() != "ABORT":
        raise ValueError("Abort cancelled")
    active(run)
    write(run / "aborted.json", dict(base=state["base"]))
    print("Run aborted. The target was untouched.")


def land(run, side, *, expect_round=None, expect_sha=None):
    folder, entries = _selection(run, side, expect_round, expect_sha)
    entry = entries[side]
    sha = entry["sha"]
    state = read(run / "run.json")
    repo, base = Path(state["repo"]), state["base"]
    source = run / f"builder-{entry['builder']}"
    if entry["passed"] is not True:
        raise ValueError("Failed checks. Landing blocked.")
    if clean_base(repo) != (base, state["branch"]):
        raise ValueError("Target branch or base changed. Start a fresh run.")
    patch = _verified_patch(folder, side, source, base, sha)
    print(f"Target: {repo} on {state['branch']}\n{base} -> {sha}")
    print(patch.decode(errors="replace").replace("\x1b", r"\x1b").replace("\r", r"\r"))
    reviews = (folder / "reviews.json").read_bytes()
    bugs = opinions(folder, entries, side)
    proposal = folder / "proposal.json"
    if (run / "flow.json").exists():
        saved = read(proposal)
        expected = dict(sha=sha, findings=len(bugs), **_diff_summary(source, base, sha))
        if (saved["base"] != base or folder.name != f"round-{saved['round']}"
                or saved["candidates"][side] != expected):
            raise ValueError("Stale proposal. Advance and review the latest evidence.")
    else:
        saved = None
    if not test_commit(source, entry["branch"], sha, checks(repo, base), folder / "final.log"):
        raise ValueError("Final recheck failed. No landing.")
    stat = git(source, "diff", "--no-ext-diff", "--shortstat", base, sha)
    if stat:
        print(f"Diff summary: {stat}")
    dismissed = confirm(sha, bugs)
    if (read(run / "run.json") != state or (folder / "reviews.json").read_bytes() != reviews
            or (folder / f"{side}.patch").read_bytes() != patch
            or (saved is not None and read(proposal) != saved)):
        raise ValueError("Evidence changed during approval. Refresh and review again.")
    git(repo, "fetch", "--no-tags", "--no-write-fetch-head", str(source), sha)
    if clean_base(repo) != (base, state["branch"]) or current(run) != (folder, entries):
        raise ValueError("Target or round changed during approval")
    _gate(run, folder)
    git(repo, "merge", "--ff-only", "--no-squash", "--no-overwrite-ignore", sha)
    if git(repo, "rev-parse", "HEAD") != sha:
        raise ValueError("Unexpected HEAD after fast-forward. Inspect the checkout.")
    write(run / "landed.json", dict(base=base, sha=sha, side=side, dismissed=dismissed))
    print(f"Landed {sha} locally. No push performed.")
