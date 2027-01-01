"""Use real disposable Git clones and scripted, offline OpenCode replies."""

import io
import json
import shutil
import tempfile
import unittest
from collections import Counter
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from factory import agents, flow, pipeline, project


MODELS = ["mock/first", "mock/second", "mock/boundary", "mock/order"]


class FlowTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(redirect_stdout(io.StringIO()))
        root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        example = project.ROOT / "examples" / "queue"
        self.repo = shutil.copytree(example / "project", root / "project")
        project.git(self.repo, "init", "-b", "main")
        project.init(self.repo, [["{python}", "-B", "-m", "unittest", "-v"]])
        project.git(self.repo, "add", "-A")
        project.git(self.repo, "-c", "user.name=Test", "-c", "user.email=test@localhost",
                    "commit", "--no-gpg-sign", "-m", "Base fixture")
        self.run = root / "run"
        project.start(self.repo, example / "task.md", self.run)
        self.base = project.git(self.repo, "rev-parse", "HEAD")
        self.calls = []
        self.fail_once = set()
        self.bad = set()
        self.enterContext(patch.object(agents, "invoke", side_effect=self.simulate))
        self.enterContext(patch.object(pipeline, "land", side_effect=AssertionError("No automatic landing")))

    def simulate(self, cwd, role, model, prompt, log):
        self.calls.append((role, model, prompt))
        if (role, model) in self.fail_once:
            self.fail_once.remove((role, model))
            raise ValueError("Interrupted agent")
        if role == "builder":
            self.assertIn("Verify resizing first.", prompt)
            source = cwd / "scheduler.py"
            contents = source.read_text(encoding="utf-8")
            bad = model in self.bad
            slots = "3 - running" if bad else "max(0, 3 - running)"
            if bad and "waiting[:3]" not in contents:
                self.assertIn("waiting[:3 - running]", contents)
            source.write_text(contents.replace("waiting[:3]", f"waiting[:{slots}]")
                              .replace("waiting[:3 - running]", f"waiting[:{slots}]"), encoding="utf-8")
            return "Done"
        self.assertFalse(cwd.is_relative_to(self.run))
        if role == "planner":
            self.assertEqual(prompt, (self.run / "brief.md").read_text(encoding="utf-8"))
            return "Verify resizing first."
        self.assertEqual(role, "reviewer")
        self.assertNotIn("builder-", prompt)
        entries = project.read(log.parent / "candidates.json")
        return json.dumps({
            side: dict(sha=entry["sha"], summary="Checked resize behavior.", bugs=[] if entry["passed"] else [
                dict(steps="Resize to three slots", expected="Empty queue", actual="Negative slice")
            ]) for side, entry in entries.items()
        })

    def status(self):
        return project.read(self.run / "flow.json")

    def test_only_failed_builder_retries_then_stops_even_on_another_failure(self):
        self.bad = {MODELS[1]}
        flow.advance(self.run, MODELS)
        self.assertEqual(self.status()["phase"], "gate")
        self.assertEqual(self.status()["round"], 2)
        self.assertFalse((self.run / "feedback-1.md").exists())
        repairs = [prompt for role, model, prompt in self.calls if role == "builder" and model == MODELS[1]]
        self.assertEqual(len(repairs), 2)
        self.assertIn("test_over_capacity_after_resize", repairs[1])
        self.assertIn("Negative slice", repairs[1])
        self.assertEqual(Counter(role for role, _, _ in self.calls), {"planner": 1, "builder": 3, "reviewer": 4})
        for number in (1, 2):
            self.assertTrue((self.run / f"round-{number}" / "proposal.json").is_file())
        flow.advance(self.run)
        self.assertEqual(len(self.calls), 8)
        self.assertEqual(project.git(self.repo, "rev-parse", "HEAD"), self.base)

    def test_no_op_builder_is_retried_on_explicit_advance(self):
        def no_edit(cwd, role, model, prompt, log):
            if role == "builder" and model == MODELS[1]:
                return "I need more context."
            return self.simulate(cwd, role, model, prompt, log)

        with patch.object(agents, "invoke", side_effect=no_edit), self.assertRaisesRegex(ValueError, "No change"):
            flow.advance(self.run, MODELS)
        self.assertEqual(self.status()["phase"], "building")
        self.assertFalse((self.run / "round-1").exists())
        self.calls.clear()
        flow.advance(self.run)
        self.assertEqual([model for role, model, _ in self.calls if role == "builder"], [MODELS[1]])
        self.assertEqual(self.status()["phase"], "gate")

    def test_resume_only_interrupted_workers(self):
        self.fail_once = {("builder", MODELS[1]), ("reviewer", MODELS[2])}
        for phase, supplied in [("building", MODELS), ("reviewing", None)]:
            with self.assertRaisesRegex(ValueError, "Interrupted agent"):
                flow.advance(self.run, supplied)
            self.assertEqual(self.status()["phase"], phase)
            self.assertIn("Interrupted agent", self.status()["error"])
        flow.advance(self.run)
        self.assertIsNone(self.status()["error"])
        self.assertEqual(self.status()["models"], MODELS)
        self.assertEqual(self.status()["phase"], "gate")
        self.assertEqual(Counter((role, model) for role, model, _ in self.calls), {
            ("planner", MODELS[0]): 1, ("builder", MODELS[0]): 1, ("builder", MODELS[1]): 2,
            ("reviewer", MODELS[2]): 2, ("reviewer", MODELS[3]): 1,
        })

    def test_interrupted_verification_consumes_no_round_or_extra_builds(self):
        def dirty_check(config, checkout, log):
            log.write_text("Verifier output", encoding="utf-8")
            (checkout / "scheduler.py").write_text("unexpected edit", encoding="utf-8")
            return True

        with patch.object(pipeline, "execute", side_effect=dirty_check):
            with self.assertRaisesRegex(ValueError, "Checks changed tracked files") as failure:
                flow.advance(self.run, MODELS)
        diagnostic = Path(str(failure.exception).split("Inspect ", 1)[1])
        self.assertEqual(diagnostic.read_text(encoding="utf-8"), "Verifier output")
        self.assertEqual(self.status()["phase"], "checking")
        self.assertFalse((self.run / "round-1").exists())
        flow.advance(self.run)
        self.assertEqual(self.status()["round"], 1)
        self.assertTrue(diagnostic.is_file())
        self.assertEqual(Counter(role for role, _, _ in self.calls), {"planner": 1, "builder": 2, "reviewer": 2})
        (self.run / "round-1" / "reviews.json").unlink()
        with self.assertRaises(FileNotFoundError):
            flow.advance(self.run)
        self.assertEqual(len(self.calls), 5)

    def test_owner_request_uses_original_mapping_and_rejects_stale_sha(self):
        flow.advance(self.run, MODELS)
        folder, entries = pipeline.current(self.run)
        entry = entries["A"]
        request = dict(side="A", sha=self.base, reason="Check the boundary again.")
        project.write(folder / "request.json", request)
        self.calls.clear()
        with self.assertRaisesRegex(ValueError, "Stale"):
            flow.advance(self.run)
        self.assertEqual(self.calls, [])
        project.write(folder / "request.json", dict(request, sha=entry["sha"]))
        (self.run / f"feedback-{entry['builder']}.md").write_text(request["reason"], encoding="utf-8")
        flow.advance(self.run)
        self.assertEqual([m for role, m, _ in self.calls if role == "builder"], [MODELS[entry["builder"] - 1]])
        self.assertIn(request["reason"], self.calls[0][2])
        self.assertEqual(self.status()["round"], 2)

    def test_opt_in_terminal_markers_and_incomplete_round(self):
        with self.assertRaisesRegex(ValueError, "models"):
            flow.advance(self.run)
        with self.assertRaisesRegex(ValueError, "distinct"):
            flow.advance(self.run, MODELS[:3] + [MODELS[2] + "#high"])
        for marker in ("aborted", "landed"):
            path = self.run / f"{marker}.json"
            project.write(path, {})
            with self.assertRaisesRegex(ValueError, marker):
                flow.advance(self.run, MODELS)
            with self.assertRaisesRegex(ValueError, marker):
                agents.build(self.run, MODELS[:2])
            path.unlink()
        (self.run / "round-1").mkdir()
        with self.assertRaisesRegex(ValueError, "Incomplete round"):
            flow.advance(self.run, MODELS)
        self.assertEqual(self.calls, [])
