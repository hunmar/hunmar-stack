"""Exercise the real OpenCode CLI with a scripted local model on Linux or macOS."""

import json
import os
import re
import shlex
import shutil
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from factory import flow, pipeline, project

PLAN = "Clamp free slots and test a resize to fewer slots than active jobs."

TEST = shlex.join([sys.executable, "-B", "-m", "unittest",
                   "test_scheduler.BatchTests.test_over_capacity_after_resize"])
EDIT = f"""
const before = await tools.shell({{ command: {json.dumps(TEST)} }})
if (before.exitCode !== 1 || !before.output.includes("AssertionError")) throw Error(JSON.stringify(before))
const path = file("scheduler.py")
const source = await path.text()
await path.write(source.replace("waiting[:3]", "waiting[:max(0, 3 - running)]"))
"""


def tool_call(name, **args):
    fn = dict(name=name, arguments=json.dumps(args))
    call = dict(index=0, id="call_" + name, type="function", function=fn)
    return {"tool_calls": [call]}, "tool_calls"


def reply(request):
    if request["model"].startswith("judge"):
        if request.get("tools"):
            raise ValueError("Reviewer has tools")
        packet = request["messages"][-1]["content"]
        labels = re.findall(r"## Candidate ([AB]) ([0-9a-f]{40}(?:[0-9a-f]{24})?)", packet)
        report = {side: dict(sha=sha, summary="Mock review", bugs=[]) for side, sha in labels}
        return {"content": json.dumps(report)}, "stop"
    if request["messages"][-1]["role"] == "user":
        if PLAN not in request["messages"][-1]["content"]:
            if request["model"] != "builder1" or request.get("tools"):
                raise ValueError("Expected a tool-free planner and both builders to receive its plan")
            return {"content": PLAN}, "stop"
        context = json.dumps(request["messages"])
        if "<id>tdd</id>" not in context or "<id>empirical-research</id>" not in context:
            raise ValueError("Missing native builder skills")
        if "<id>arena</id>" in context:
            raise ValueError("Factory operator skills leaked into the external project")
        return tool_call("skill", id="tdd")
    last = request["messages"][-1]
    if last.get("tool_call_id") == "call_skill":
        if "<skill_content" not in last["content"] or "# TDD Bug Fix" not in last["content"]:
            raise ValueError("OpenCode did not return the TDD skill body")
        return tool_call("execute", code=EDIT)
    return {"content": "Done"}, "stop"


class Provider(BaseHTTPRequestHandler):
    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        try:
            delta, reason = reply(request)
        except ValueError as exc:
            self.send_error(400, str(exc))
            return
        payload = ""
        for chunk in ({"role": "assistant", "content": ""}, delta, {}):
            choice = dict(index=0, delta=chunk, finish_reason=None if chunk else reason)
            data = dict(id="chatcmpl-test", object="chat.completion.chunk", created=1700000000,
                        model=request["model"], choices=[choice])
            payload += "data: " + json.dumps(data) + "\n\n"
        payload += "data: [DONE]\n\n"
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload.encode())


def exercise(tmp, url):
    models = ["builder1", "builder2", "judge1", "judge2"]
    config = dict(update="disable", providers={"mock": {
        "name": "Local mock", "env": ["MOCK_API_KEY"],
        "package": "@opencode/ai/providers/openai-compatible",
        "settings": {"baseURL": url + "/v1", "apiKey": "dummy"},
        "models": {name: {"name": name} for name in models},
    }})
    config_dir = tmp / "home/.config/opencode"
    config_dir.mkdir(parents=True)
    project.write(config_dir / "opencode.json", config)
    path = os.environ["PATH"]
    os.environ.clear()
    # Two simultaneous first starts can both try to migrate the same empty SQLite
    # file. Each standalone fixture needs only its own session and mock provider.
    os.environ.update(HOME=str(tmp / "home"), PATH=path, MOCK_API_KEY="dummy",
                      OPENCODE_DB=":memory:",
                      OPENCODE_DISABLE_AUTOUPDATE="1", OPENCODE_DISABLE_MODELS_FETCH="1",
                      OPENCODE_MODELS_URL=url + "/models.json", OPENCODE_DISABLE_FFF="1",
                      OPENCODE_DISABLE_CLAUDE_CODE="1")
    example = project.ROOT / "examples/queue"
    repo = shutil.copytree(example / "project", tmp / "project")
    project.git(repo, "init", "-b", "main")
    project.init(repo, [["{python}", "-B", "-m", "unittest", "-v"]], ["test_scheduler.py"])
    project.git(repo, "add", "-A")
    project.git(repo, "-c", "user.name=Mock", "-c", "user.email=mock@localhost",
                "commit", "-m", "Base fixture")
    run = tmp / "run"
    project.start(repo, example / "task.md", run)
    base = project.clean_base(repo)
    with project.writer(run):
        proposal = flow.advance(run, ["mock/" + name for name in models])
    folder, entries = pipeline.current(run)
    for entry in entries.values():
        source = run / f"builder-{entry['builder']}"
        if project.git(source, "diff", "--name-only", base[0], entry["sha"]) != "scheduler.py":
            raise ValueError("Expected only the fixture edit in the proposed commit")
    if not all(entry["passed"] for entry in entries.values()):
        raise ValueError("Expected Code Mode to fix both checkouts")
    if (proposal != project.read(folder / "proposal.json") or proposal["round"] != 1
            or project.read(run / "flow.json")["phase"] != "gate"
            or (run / "landed.json").exists() or project.clean_base(repo) != base):
        raise ValueError("Expected the first proposal to stop for human review without landing")
    print("PASS: tool-free plan, both builders loaded tdd and reproduced the bug, fixes passed, blind reviews, no landing")


if __name__ == "__main__":
    if not shutil.which("opencode"):
        sys.exit("Put OpenCode 2.7.0 on PATH first")
    with tempfile.TemporaryDirectory() as directory, ThreadingHTTPServer(("127.0.0.1", 0), Provider) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            exercise(Path(directory).resolve(), f"http://127.0.0.1:{server.server_port}")
        finally:
            server.shutdown()
