"""JSON bridge exposing hunmar-stack runs, verification, and human-gated landings
to OpenCode Desktop plugins and the local visual workbench.

Uses Python standard library and Git only. All transient runs and skill trials
stay outside the repository under the system temp directory.
"""

import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from contextlib import redirect_stdout
from functools import wraps
from pathlib import Path

from . import demo, improve, pipeline, project

RUNS_ROOT = Path(tempfile.gettempdir()) / "hunmar-workbench-runs"
TRIALS_ROOT = Path(tempfile.gettempdir()) / "hunmar-workbench-trials"

ALLOWED_DECISION_FILES = {
    "project-goals.md",
    "design-principles.md",
    "empirical-research.md",
    "checks.json",
}

PLUGIN_FILES = (
    "plugins/hunmar-desktop/package.json",
    "plugins/hunmar-desktop/gui/plugin.toml",
    "plugins/hunmar-desktop/gui/init.js",
    "plugins/hunmar-desktop/gui/data.js",
    "plugins/hunmar-desktop/gui/view.js",
)

DOC_FILES = (
    "AGENTS.md",
    "README.md",
    "docs/research.md",
    "docs/opencode.md",
    "docs/opencode-desktop.md",
    "docs/collaboration.md",
    "docs/improve.md",
    "docs/task.md",
    ".github/PULL_REQUEST_TEMPLATE.md",
    ".github/CODEOWNERS",
    ".github/workflows/ci.yml",
)


def _safe_id(raw: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "", raw or "")
    if not cleaned or cleaned != raw or len(cleaned) > 64:
        raise ValueError("Invalid identifier")
    return cleaned


def _private_root(path: Path) -> Path:
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    stat = path.stat()
    if path.is_symlink() or (
        os.name == "posix" and (stat.st_uid != os.getuid() or stat.st_mode & 0o077)
    ):
        raise ValueError("Workbench storage must be a private directory")
    return path.resolve()


def _local(path: Path) -> Path:
    if path.resolve() != path:
        raise ValueError("Workbench paths must not use links")
    return path


def _write_json(path: Path, data) -> None:
    _local(path.with_suffix(".tmp"))
    project.write(_local(path), data)


def _demo_run(run_id: str) -> Path:
    return _private_root(RUNS_ROOT) / _safe_id(run_id) / "run"


def _web_action(action):
    """Share the CLI lock. Leave managed demos and pending decisions to the CLI."""
    @wraps(action)
    def locked(run_id, *args, **kwargs):
        run = _demo_run(run_id)
        _local(run / ".writer.lock")
        with project.writer(run):
            markers = ("flow.json", "round-1/request.json", "round-2/request.json")
            if any(_local(run / marker).exists() for marker in markers):
                raise ValueError("This demo is managed by the CLI. Continue there.")
            return action(run_id, *args, **kwargs)
    return locked


def _demo_context(run_id: str):
    # Only the disposable queue project beside this run can be a web target.
    # Never use an arbitrary checkout supplied by run.json or a linked worktree.
    run = _demo_run(run_id)
    repo = run.parent / "project"
    state = project.read(_local(run / "run.json"))
    if (Path(state["repo"]) != repo or state["branch"] != "main"
            or not _local(repo / ".git").is_dir()):
        raise ValueError("Web review is restricted to the disposable demo project")
    if not _local(run / "round-1").is_dir():
        raise ValueError("Missing first demo round")
    number = 2 if _local(run / "round-2").exists() else 1
    folder = run / f"round-{number}"
    entries = project.read(_local(folder / "candidates.json"))
    if set(entries) != set(pipeline.SIDES) or {e["builder"] for e in entries.values()} != {1, 2}:
        raise ValueError("Invalid demo candidate mapping")
    for side in pipeline.SIDES:
        entry = entries[side]
        if (type(entry["builder"]) is not int or entry["branch"] != f"factory-{number}"
                or not re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", entry["sha"])):
            raise ValueError("Invalid demo candidate")
        if not _local(run / f"builder-{entry['builder']}" / ".git").is_dir():
            raise ValueError("Expected a disposable demo builder")
    for path in (folder / "reviews.json", folder / "final.log", run / "landed.json", run / "brief.md"):
        _local(path)
    return run, repo, state, folder, entries


def _read_text_if_exists(path: Path) -> str:
    _local(path)
    if not path.exists():
        return ""
    return path.read_text(encoding="utf-8", errors="replace")


def _git_environment_status(root: Path) -> dict:
    """Inspect local Git/remote/gh readiness without mutating repository state."""
    is_git = False
    branch = ""
    head = ""
    has_origin = False
    try:
        is_git = project.git(root, "rev-parse", "--is-inside-work-tree") == "true"
    except ValueError:
        is_git = False

    if is_git:
        try:
            branch = project.git(root, "symbolic-ref", "--short", "HEAD")
        except ValueError:
            branch = ""
        try:
            head = project.git(root, "rev-parse", "--short=12", "HEAD")
        except ValueError:
            head = ""
        try:
            # Only the presence of origin is needed. Its URL may contain credentials.
            has_origin = "origin" in project.git(root, "remote").splitlines()
        except ValueError:
            has_origin = False

    return {
        "isGitRepo": is_git,
        "branch": branch,
        "head": head,
        "hasRemote": has_origin,
        "ghInstalled": shutil.which("gh") is not None,
    }


def overview() -> dict:
    root = project.ROOT
    decisions = {}
    for name in sorted(ALLOWED_DECISION_FILES):
        decisions[name] = _read_text_if_exists(root / ".factory" / name)
    opencode_raw = _read_text_if_exists(root / "opencode.json")
    opencode_cfg = json.loads(opencode_raw) if opencode_raw else {}
    plugins = {rel: _read_text_if_exists(root / rel) for rel in PLUGIN_FILES}
    docs = {rel: _read_text_if_exists(root / rel) for rel in DOC_FILES}
    return {
        "repoRoot": str(root),
        "decisions": decisions,
        "checksConfig": json.loads(decisions["checks.json"]) if decisions["checks.json"] else {},
        "opencode": opencode_cfg,
        "plugins": plugins,
        "docs": docs,
        "runsRoot": str(RUNS_ROOT),
        "gitStatus": _git_environment_status(root),
    }


def _snapshot_run(run_id: str) -> dict:
    run_dir, repo, state, folder, entries = _demo_context(run_id)
    round_num = 2 if folder.name == "round-2" else 1
    brief = _read_text_if_exists(run_dir / "brief.md")
    reviews_path = folder / "reviews.json"
    reviews = project.read(reviews_path) if reviews_path.exists() else []
    landed_path = run_dir / "landed.json"
    landed = project.read(landed_path) if landed_path.exists() else None
    final_log = _read_text_if_exists(folder / "final.log")

    current_head = ""
    current_branch = state.get("branch", "")
    repo_clean = False
    if repo.exists():
        try:
            current_head = project.git(repo, "rev-parse", "HEAD")
            current_branch = project.git(repo, "symbolic-ref", "--short", "HEAD")
            repo_clean = not bool(project.git(repo, "status", "--porcelain", "--untracked-files=all"))
        except ValueError:
            pass

    candidates = {}
    for side in pipeline.SIDES:
        entry = entries[side]
        side_reviews = []
        side_bugs = []
        for rev in reviews:
            item = rev.get("report", {}).get(side, {})
            bugs = item.get("bugs", [])
            side_reviews.append({
                "model": rev.get("model", "unknown"),
                "sha": item.get("sha", ""),
                "summary": item.get("summary", ""),
                "bugs": bugs,
            })
            side_bugs.extend(bugs)
        cand = {
            "side": side,
            "sha": entry["sha"],
            "shortSha": entry["sha"][:12],
            "passed": entry["passed"] is True,
            "patch": _read_text_if_exists(folder / f"{side}.patch"),
            "log": _read_text_if_exists(folder / f"{side}.log"),
            "reviews": side_reviews,
            "bugs": side_bugs,
        }
        # Only reveal builder index after the human has landed a candidate.
        if landed is not None:
            cand["builder"] = entry["builder"]
        candidates[side] = cand

    trace_path = _local(folder / "codemode-trace.json")
    code_mode_trace = project.read(trace_path) if trace_path.exists() else _default_codemode_trace(round_num, candidates)

    return {
        "id": run_id,
        "title": state.get("title", "Factory task"),
        "branch": state.get("branch", "main"),
        "base": state["base"],
        "shortBase": state["base"][:12],
        "currentHead": current_head,
        "currentBranch": current_branch,
        "repoClean": repo_clean,
        "round": round_num,
        "availableRounds": list(range(1, round_num + 1)),
        "brief": brief,
        "candidates": candidates,
        "reviewerCount": len(reviews),
        "landed": landed,
        "finalLog": final_log,
        "codeModeTrace": code_mode_trace,
        "createdAt": int(run_dir.parent.stat().st_mtime * 1000),
    }


def _default_codemode_trace(round_num: int, candidates: dict) -> list[dict]:
    """Structured Code Mode + RLM depth trace for offline demo runs.
    Live OpenCode runs record raw .jsonl traces in the run directory; demo runs
    expose an equivalent inspectable trace without leaking builder identities.
    """
    a_pass = candidates["A"]["passed"]
    b_pass = candidates["B"]["passed"]
    return [
        {
            "id": f"r{round_num}-1",
            "step": 1,
            "depth": 0,
            "kind": "codemode_repl",
            "title": "Read task brief and protected .factory/ constraints in REPL",
            "snippet": 'const brief = await file("scheduler.py").text(); const tests = await file("test_scheduler.py").text();',
            "outcome": "Loaded 2 workspace files; .factory/* write guard active",
        },
        {
            "id": f"r{round_num}-2",
            "step": 2,
            "depth": 1,
            "kind": "subagent_call",
            "title": "Delegate boundary case analysis via agent() (depth 1 / 10)",
            "snippet": 'const edge = await agent("Check resize edge case when running > 3 in next_batch");',
            "outcome": "Identified negative slice risk when 3 - running < 0",
        },
        {
            "id": f"r{round_num}-3",
            "step": 3,
            "depth": 0,
            "kind": "codemode_edit",
            "title": f"Freeze round-{round_num} commits and run owner checks in fresh clones",
            "snippet": "python -B -m unittest -v  # executed in isolated clone per candidate",
            "outcome": f"Candidate A: {'PASS' if a_pass else 'FAIL'} · Candidate B: {'PASS' if b_pass else 'FAIL'}",
        },
        {
            "id": f"r{round_num}-4",
            "step": 4,
            "depth": 0,
            "kind": "blind_review",
            "title": "Dispatch tool-free blind review packet to two distinct models",
            "snippet": "permissions: [{ action: '*', resource: '*', effect: 'deny' }]",
            "outcome": "2 blind reviews validated against exact candidate commit SHAs",
        },
    ]


def list_runs() -> list[dict]:
    items = []
    for child in _private_root(RUNS_ROOT).iterdir():
        if not child.is_symlink() and child.is_dir():
            try:
                snap = _snapshot_run(child.name)
                items.append({
                    "id": snap["id"],
                    "title": snap["title"],
                    "branch": snap["branch"],
                    "shortBase": snap["shortBase"],
                    "round": snap["round"],
                    "passingCount": sum(1 for c in snap["candidates"].values() if c["passed"]),
                    "landed": snap["landed"],
                    "createdAt": snap["createdAt"],
                })
            except Exception:
                continue
    return sorted(items, key=lambda item: item["createdAt"], reverse=True)


def _capture_os_stdout(fn):
    sys.stdout.flush()
    saved_fd = os.dup(1)
    with tempfile.TemporaryFile(mode="w+b") as tmp:
        try:
            os.dup2(tmp.fileno(), 1)
            fn()
            sys.stdout.flush()
        finally:
            os.dup2(saved_fd, 1)
            os.close(saved_fd)
        tmp.seek(0)
        return tmp.read().decode("utf-8", errors="replace")


def create_demo_run(label: str | None = None) -> dict:
    stamp = time.strftime("%Y%m%d-%H%M%S")
    suffix = os.urandom(3).hex()
    prefix = re.sub(r"[^a-zA-Z0-9_-]", "", label or "queue")[:20] or "queue"
    run_id = f"{prefix}-{stamp}-{suffix}"
    target = _private_root(RUNS_ROOT) / run_id
    cli_output = _capture_os_stdout(lambda: demo.demo(target))
    snapshot = _snapshot_run(run_id)
    snapshot["cliOutput"] = cli_output
    return snapshot


@_web_action
def land_run(run_id: str, side: str, confirm_sha: str, dismissed_reasons: list[str],
             expected_round: int = 1) -> dict:
    if side not in pipeline.SIDES:
        raise ValueError("Candidate side must be A or B")
    run_dir, repo, state, folder, entries = _demo_context(run_id)
    if type(expected_round) is not int or folder.name != f"round-{expected_round}":
        raise ValueError("Approval requires the current round. Refresh the run and review it again.")
    base = state["base"]
    entry = entries[side]
    sha = entry["sha"]
    source = run_dir / f"builder-{entry['builder']}"
    if entry["passed"] is not True:
        raise ValueError("Failed checks. Landing blocked.")
    if project.clean_base(repo) != (base, state["branch"]):
        raise ValueError("Target branch or base changed. Start a fresh run.")
    if project.git(source, "show", "-s", "--format=%P", sha) != base:
        raise ValueError("Expected a direct child of the approved base")
    patch = project.git_bytes(source, "diff", "--no-ext-diff", "--no-textconv", "--binary", base, sha)
    if _local(folder / f"{side}.patch").read_bytes() != patch:
        raise ValueError("Review patch changed")

    buf = io.StringIO()
    with redirect_stdout(buf):
        bugs = pipeline.opinions(folder, entries, side)

    dismissed = []
    for idx, bug in enumerate(bugs):
        reason = dismissed_reasons[idx].strip() if idx < len(dismissed_reasons) and isinstance(dismissed_reasons[idx], str) else ""
        if not reason:
            raise ValueError("Finding unresolved. Provide why it failed to reproduce or send back to builder.")
        dismissed.append({"bug": bug, "reason": reason})

    if (confirm_sha or "").strip() != sha[:12]:
        raise ValueError(f"Approval declined. Type the exact 12-character commit SHA ({sha[:12]}).")

    if not pipeline.test_commit(source, entry["branch"], sha, project.checks(repo, base), folder / "final.log"):
        raise ValueError("Final recheck failed. No landing.")

    project.git(repo, "fetch", "--no-tags", "--no-write-fetch-head", str(source), sha)
    if project.clean_base(repo) != (base, state["branch"]) or pipeline.current(run_dir) != (folder, entries):
        raise ValueError("Target or round changed during approval")
    project.git(repo, "merge", "--ff-only", "--no-squash", "--no-overwrite-ignore", sha)
    if project.git(repo, "rev-parse", "HEAD") != sha:
        raise ValueError("Unexpected HEAD after fast-forward. Inspect the checkout.")
    _write_json(run_dir / "landed.json", dict(base=base, sha=sha, side=side, dismissed=dismissed))
    return _snapshot_run(run_id)


@_web_action
def repair_round2(run_id: str, side: str, feedback: str) -> dict:
    """Record operator feedback for a candidate and run a deterministic Round 2
    repair + fresh-clone recheck + blind review on a disposable demo run.
    """
    if side not in pipeline.SIDES:
        raise ValueError("Candidate side must be A or B")
    note = (feedback or "").strip()
    if not note:
        raise ValueError("Provide concrete reproduction feedback before requesting Round 2.")
    run_dir, repo, state, folder, entries = _demo_context(run_id)
    if folder.name == "round-2":
        raise ValueError("Two rounds exhausted. Review the evidence or start a new run.")
    if project.clean_base(repo) != (state["base"], state["branch"]):
        raise ValueError("Target branch or base changed. Start a fresh run.")

    # Side labels are shuffled again during check(). Route the note using round 1.
    builder_num = entries[side]["builder"]
    sched = _local(run_dir / f"builder-{builder_num}" / "scheduler.py")
    source = sched.read_text(encoding="utf-8")
    _local(run_dir / f"feedback-{builder_num}.md").write_text(
        f"# Round 2 operator feedback\n\n{note}\n", encoding="utf-8"
    )
    if "waiting[:3 - running]" in source:
        sched.write_text(
            source.replace("waiting[:3 - running]", "waiting[:max(0, 3 - running)]"),
            encoding="utf-8",
        )

    _capture_os_stdout(lambda: pipeline.check(run_dir))
    _, _, _, folder, r2_entries = _demo_context(run_id)
    reviews = []
    for model, summary in (
        ("fixture/boundary", "Round 2 verified clamping for pool resize and empty queue."),
        ("fixture/order", "Round 2 preserves FIFO order and leaves waiting list untouched."),
    ):
        report = {}
        for s, entry in r2_entries.items():
            passed = entry["passed"]
            report[s] = dict(
                sha=entry["sha"],
                summary=summary if passed else "Negative slice still present",
                bugs=[] if passed else [dict(steps="next_batch([1, 2], 4)", expected="[]", actual="[1]")],
            )
        pipeline.validate_review(report, r2_entries)
        reviews.append(dict(model=model, report=report))
    _write_json(folder / "reviews.json", reviews)
    return _snapshot_run(run_id)


def verify_factory() -> dict:
    root = project.ROOT
    t0 = time.monotonic()
    unit_proc = subprocess.run(
        [sys.executable, "-B", "-m", "unittest", "discover", "-s", "tests", "-v"],
        cwd=root,
        capture_output=True,
        text=True,
        timeout=120,
    )
    unit_ms = int((time.monotonic() - t0) * 1000)

    t1 = time.monotonic()
    mut_proc = subprocess.run(
        [sys.executable, "-B", "examples/queue/mutations.py"],
        cwd=root,
        capture_output=True,
        text=True,
        timeout=120,
    )
    mut_ms = int((time.monotonic() - t1) * 1000)

    unit_tests = []
    for line in unit_proc.stderr.splitlines():
        m = re.match(r"^(test_\S+)\s+\(([^)]+)\)\s+\.\.\.\s+(\w+)", line.strip())
        if m:
            unit_tests.append({
                "name": m.group(1),
                "suite": m.group(2),
                "status": m.group(3),
            })

    mutations = []
    for line in mut_proc.stdout.splitlines():
        if " -> " in line:
            name, caught_by = line.split(" -> ", 1)
            mutations.append({
                "name": name.strip(),
                "caughtBy": [] if caught_by.strip() == "SURVIVED" else [s.strip() for s in caught_by.split(",") if s.strip()],
                "caught": caught_by.strip() != "SURVIVED",
            })

    return {
        "unit": {
            "passed": unit_proc.returncode == 0 and bool(unit_tests),
            "durationMs": unit_ms,
            "count": len(unit_tests),
            "tests": unit_tests,
            "output": (unit_proc.stdout + "\n" + unit_proc.stderr).strip(),
        },
        "mutations": {
            "passed": mut_proc.returncode == 0 and bool(mutations) and all(m["caught"] for m in mutations),
            "durationMs": mut_ms,
            "caught": sum(1 for m in mutations if m["caught"]),
            "total": len(mutations),
            "items": mutations,
            "output": (mut_proc.stdout + "\n" + mut_proc.stderr).strip(),
        },
        "ranAt": int(time.time() * 1000),
    }


def save_decision(filename: str, content: str) -> dict:
    if filename not in ALLOWED_DECISION_FILES:
        raise ValueError(f"Unsupported decision file: {filename}")
    if not isinstance(content, str) or not content.strip():
        raise ValueError("Decision file cannot be empty")
    if filename == "checks.json":
        parsed = json.loads(content)
        project.validate(parsed)
        _write_json(project.ROOT / ".factory" / filename, parsed)
    else:
        target = _local(project.ROOT / ".factory" / filename)
        target.write_text(content.rstrip() + "\n", encoding="utf-8")
    return overview()


def save_opencode(config: dict) -> dict:
    if not isinstance(config, dict):
        raise ValueError("opencode.json must be a JSON object")
    exp = config.get("experimental")
    if not isinstance(exp, dict):
        raise ValueError("opencode.json requires an experimental object")
    depth = exp.get("subagent_depth")
    if not isinstance(depth, int) or isinstance(depth, bool) or depth < 1 or depth > 20:
        raise ValueError("experimental.subagent_depth must be an integer between 1 and 20")
    agents_cfg = config.get("agents")
    if not isinstance(agents_cfg, dict) or "factory-builder" not in agents_cfg or "factory-reviewer" not in agents_cfg:
        raise ValueError("opencode.json must keep factory-builder and factory-reviewer profiles")
    _write_json(project.ROOT / "opencode.json", config)
    return overview()


def prepare_trial(current_skill: str, candidate_skill: str, tasks: list[dict]) -> dict:
    trial_id = f"trial-{time.strftime('%Y%m%d-%H%M%S')}-{os.urandom(3).hex()}"
    trial_dir = _private_root(TRIALS_ROOT) / trial_id
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        curr_path = tmp_path / "current.md"
        cand_path = tmp_path / "candidate.md"
        tasks_path = tmp_path / "tasks.json"
        curr_path.write_text(current_skill, encoding="utf-8")
        cand_path.write_text(candidate_skill, encoding="utf-8")
        tasks_path.write_text(json.dumps(tasks, indent=2), encoding="utf-8")
        ns = argparse.Namespace(current=curr_path, candidate=cand_path, tasks=tasks_path, run=trial_dir)
        buf = io.StringIO()
        with redirect_stdout(buf):
            improve._prepare(ns)

    items = []
    votes = project.read(trial_dir / "votes.json")
    for idx, ident in enumerate(sorted(votes.keys())):
        folder = trial_dir / ident
        task_meta = tasks[idx] if idx < len(tasks) else {}
        items.append({
            "id": ident,
            "task": task_meta.get("task", ""),
            "rubric": task_meta.get("rubric", ""),
            "critical": bool(task_meta.get("critical", False)),
            "promptA": _read_text_if_exists(folder / "A.md"),
            "promptB": _read_text_if_exists(folder / "B.md"),
            "judgePrompt": _read_text_if_exists(folder / "judge.md"),
        })
    return {
        "id": trial_id,
        "items": items,
        "votes": votes,
        "scored": None,
    }


def score_trial(trial_id: str, votes: dict) -> dict:
    trial_dir = _private_root(TRIALS_ROOT) / _safe_id(trial_id)
    if not _local(trial_dir / "key.json").exists():
        raise FileNotFoundError(f"Trial {trial_id} not found")
    _write_json(trial_dir / "votes.json", votes)
    ns = argparse.Namespace(run=trial_dir)
    buf = io.StringIO()
    with redirect_stdout(buf):
        improve._score(ns)
    output = buf.getvalue().strip()
    key = project.read(trial_dir / "key.json")
    pairs = key["pairs"]
    wins = losses = ties = 0
    critical_losses = []
    breakdown = []
    for ident in sorted(pairs.keys()):
        pair = pairs[ident]
        vote = votes[ident]
        if vote == pair["candidate"]:
            outcome = "candidate_win"
            wins += 1
        elif vote == "tie":
            outcome = "tie"
            ties += 1
        else:
            outcome = "current_win"
            losses += 1
            if pair["critical"]:
                critical_losses.append(ident)
        breakdown.append({
            "id": ident,
            "vote": vote,
            "candidateSide": pair["candidate"],
            "critical": pair["critical"],
            "outcome": outcome,
        })
    recommend_adopt = wins * 2 > len(pairs) and not critical_losses
    return {
        "id": trial_id,
        "wins": wins,
        "losses": losses,
        "ties": ties,
        "total": len(pairs),
        "criticalLosses": critical_losses,
        "recommendAdopt": recommend_adopt,
        "summary": output,
        "breakdown": breakdown,
    }


def main():
    parser = argparse.ArgumentParser(prog="python -m factory.desktop_bridge")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("overview")
    sub.add_parser("list-runs")
    cd = sub.add_parser("create-demo")
    cd.add_argument("--label", default="queue")
    ir = sub.add_parser("inspect-run")
    ir.add_argument("run_id")
    lr = sub.add_parser("land-run")
    lr.add_argument("run_id")
    lr.add_argument("side")
    rr = sub.add_parser("repair-round2")
    rr.add_argument("run_id")
    rr.add_argument("side")
    sub.add_parser("verify-factory")
    sd = sub.add_parser("save-decision")
    sd.add_argument("filename")
    sub.add_parser("save-opencode")
    sub.add_parser("prepare-trial")
    st = sub.add_parser("score-trial")
    st.add_argument("trial_id")

    args = parser.parse_args()
    try:
        if args.cmd == "overview":
            result = overview()
        elif args.cmd == "list-runs":
            result = {"runs": list_runs()}
        elif args.cmd == "create-demo":
            result = create_demo_run(args.label)
        elif args.cmd == "inspect-run":
            result = _snapshot_run(args.run_id)
        elif args.cmd == "land-run":
            payload = json.loads(sys.stdin.read() or "{}")
            result = land_run(
                args.run_id,
                args.side,
                payload.get("confirmSha", ""),
                payload.get("dismissedReasons", []),
                expected_round=payload.get("expectedRound"),
            )
        elif args.cmd == "repair-round2":
            payload = json.loads(sys.stdin.read() or "{}")
            result = repair_round2(args.run_id, args.side, payload.get("feedback", ""))
        elif args.cmd == "verify-factory":
            result = verify_factory()
        elif args.cmd == "save-decision":
            payload = json.loads(sys.stdin.read() or "{}")
            result = save_decision(args.filename, payload.get("content", ""))
        elif args.cmd == "save-opencode":
            payload = json.loads(sys.stdin.read() or "{}")
            result = save_opencode(payload)
        elif args.cmd == "prepare-trial":
            payload = json.loads(sys.stdin.read() or "{}")
            result = prepare_trial(
                payload.get("current", ""),
                payload.get("candidate", ""),
                payload.get("tasks", []),
            )
        elif args.cmd == "score-trial":
            payload = json.loads(sys.stdin.read() or "{}")
            result = score_trial(args.trial_id, payload.get("votes", {}))
        else:
            raise ValueError(f"Unknown command: {args.cmd}")
        sys.stdout.write(json.dumps(result) + "\n")
    except Exception as exc:
        sys.stderr.write(json.dumps({"error": str(exc)}) + "\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
