"""OpenCode v2 adapter. Each invocation gets a fresh session and private server."""

import hashlib
import json
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .project import ROOT, active, child_env, git, read, write


def pair(fn, items):
    with ThreadPoolExecutor(max_workers=2) as pool:
        return list(pool.map(fn, items))


def read_reply(events):
    chunks = {}
    for line in events.splitlines():
        event = json.loads(line)
        if event.get("type") == "error":
            raise ValueError("OpenCode reported a session failure. See the event log.")
        if event.get("type") == "text":
            part = event["part"]
            ident = part["id"]
            chunks[ident] = chunks.get(ident, "") + part["text"]
    if not chunks:
        raise ValueError("No OpenCode text response. See the event log.")
    return list(chunks.values())[-1].strip()


def invoke(cwd, role, model, prompt, log):
    profile = json.loads((ROOT / "opencode.json").read_text(encoding="utf-8"))
    # This project-local GUI path has no meaning in the isolated worker directory.
    if isinstance(profile.get("plugins"), list):
        profile["plugins"] = [p for p in profile["plugins"] if p != "./plugins/hunmar-desktop"]
    agent = "factory-" + role
    if role == "builder":
        # Target clones can load the same skills without copying files into their diffs.
        profile.setdefault("skills", []).append(str(ROOT / ".opencode/skills/engineering"))
    if role == "planner":
        # Constrain the built-in Plan agent only in this standalone process.
        agent = "plan"
        profile["agents"][agent] = dict(steps=2, permissions=[dict(action="*", resource="*", effect="deny")])
        prompt = "Return a short plan and boundary test for the builders. Only plan from this brief.\n\n" + prompt
    env = dict(child_env(), OPENCODE_CONFIG_CONTENT=json.dumps(profile))
    argv = ["opencode", "run", "--standalone", "--title", "factory-" + role, "--format", "json",
            "--agent", agent, "--model", model]
    with log.open("wb") as out, log.with_suffix(".stderr").open("wb") as err:
        result = subprocess.run(argv, cwd=cwd, env=env, input=prompt.encode(),
                                stdout=out, stderr=err, timeout=1800)
    if result.returncode:
        raise ValueError(f"OpenCode failed. Inspect {log} and {log.with_suffix('.stderr')}")
    return read_reply(log.read_text(encoding="utf-8"))


def _inputs(model, prompt):
    return {"model": model, "prompt_sha256": hashlib.sha256(prompt.encode()).hexdigest()}


def review_one(folder, entries, n, model, prompt, validate_review):
    # A reviewer can finish while its peer fails. Reuse only a validated reply
    # for the exact same packet, model and round.
    resume = (folder.parent / "flow.json").is_file()
    done = folder / f"judge-{n}.done.json"
    inputs = _inputs(model, prompt)
    cached = read(done) if resume and done.exists() else {}
    if cached.get("inputs") == inputs:
        report = cached["report"]
    else:
        with tempfile.TemporaryDirectory() as tmp:
            result = invoke(Path(tmp), "reviewer", model, prompt, folder / f"judge-{n}.jsonl")
        report = json.loads(result)
    validate_review(report, entries)
    if resume:
        write(done, dict(inputs=inputs, report=report))
    return dict(model=model, report=report)


def build(run, models, *, builders=(1, 2), resume=False):
    active(run)
    if (run / "round-2").exists():
        raise ValueError("Two rounds exhausted. Start a new task.")
    prompt = (run / "brief.md").read_text(encoding="utf-8")
    plan = run / "plan.md"
    if plan.exists():
        prompt += "\n## Implementation plan\n\n" + plan.read_text(encoding="utf-8")
    iteration = 2 if (run / "round-1").exists() else 1

    def worker(item):
        n, model = item
        feedback = run / f"feedback-{n}.md"
        extra = feedback.read_text(encoding="utf-8") if feedback.exists() else ""
        message = prompt + "\n" + extra
        log = run / f"builder-{n}-{iteration}.jsonl"
        done = log.with_suffix(".done.json")
        inputs = _inputs(model, message)
        if resume and done.exists() and read(done) == inputs:
            return
        source = run / f"builder-{n}"
        invoke(source, "builder", model, message, log)
        if resume:
            # A model can return text without editing anything. Only checkpoint
            # a real change, so the next explicit advance can retry that worker.
            git(source, "add", "-A")
            base = read(run / "run.json")["base"]
            if not git(source, "diff", "--cached", "--name-only", base):
                raise ValueError(f"No change from builder {n}. Inspect its reply before resuming.")
            write(done, inputs)

    pair(worker, ((n, model) for n, model in enumerate(models, 1) if n in builders))
    if not resume:
        print("Inspect the builder directories. Run check when ready.")
