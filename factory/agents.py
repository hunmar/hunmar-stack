"""OpenCode v2 adapter. Each invocation gets a fresh session and private server."""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor

from .project import ROOT, child_env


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
    env = dict(child_env(), OPENCODE_CONFIG_CONTENT=json.dumps(profile))
    argv = ["opencode", "run", "--standalone", "--title", "factory-" + role, "--format", "json",
            "--agent", "factory-" + role, "--model", model]
    with log.open("wb") as out, log.with_suffix(".stderr").open("wb") as err:
        result = subprocess.run(argv, cwd=cwd, env=env, input=prompt.encode(),
                                stdout=out, stderr=err, timeout=1800)
    if result.returncode:
        raise ValueError(f"OpenCode failed. Inspect {log} and {log.with_suffix('.stderr')}")
    return read_reply(log.read_text(encoding="utf-8"))


def build(run, models):
    if (run / "round-2").exists():
        raise ValueError("Two rounds exhausted. Start a new task.")
    prompt = (run / "brief.md").read_text(encoding="utf-8")
    iteration = 2 if (run / "round-1").exists() else 1

    def worker(item):
        n, model = item
        feedback = run / f"feedback-{n}.md"
        extra = feedback.read_text(encoding="utf-8") if feedback.exists() else ""
        log = run / f"builder-{n}-{iteration}.jsonl"
        invoke(run / f"builder-{n}", "builder", model, prompt + "\n" + extra, log)

    pair(worker, enumerate(models, 1))
    print("Inspect the builder directories. Run check when ready.")
