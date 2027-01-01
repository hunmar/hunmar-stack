import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

from factory import agents, demo, pipeline, project
from factory.__main__ import main


def land_error(run, side, *flags):
    argv = ["factory", "land", str(run), side, *flags]
    with patch("sys.argv", argv), redirect_stderr(io.StringIO()) as err:
        try:
            main()
        except SystemExit as exc:
            if exc.code:
                return err.getvalue()
    raise AssertionError("Expected the landing command to fail")


class FactoryTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        output = redirect_stdout(io.StringIO())
        output.__enter__()
        self.addCleanup(output.__exit__, None, None, None)
        self.root = Path(tmp.name).resolve() / "job"
        self.run_dir = self.root / "run"
        self.repo = self.root / "project"
        self.side = demo.demo(self.root)
        self.folder, self.entries = pipeline.current(self.run_dir)
        self.sha = self.entries[self.side]["sha"]
        self.base = project.git(self.repo, "rev-parse", "HEAD")

    def test_human_approves_tested_commit_only(self):
        self.assertNotEqual(self.sha, self.base)
        for n in (1, 2):
            self.assertFalse(project.git(self.run_dir / f"builder-{n}", "remote"))
        with patch("sys.stdin.isatty", return_value=False):
            with self.assertRaisesRegex(ValueError, "interactive"):
                pipeline.land(self.run_dir, self.side)
        with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", return_value="yes"):
            with self.assertRaisesRegex(ValueError, "declined"):
                pipeline.land(self.run_dir, self.side)
        self.assertEqual(project.git(self.repo, "rev-parse", "HEAD"), self.base)
        with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", return_value=self.sha[:12]):
            pipeline.land(self.run_dir, self.side)
        self.assertEqual(project.git(self.repo, "rev-parse", "HEAD"), self.sha)
        self.assertEqual(project.read(self.run_dir / "landed.json")["sha"], self.sha)
        self.assertEqual(project.git(self.repo, "status", "--porcelain"), "")

    def test_matching_land_flags_still_require_a_human(self):
        with patch("sys.stdin.isatty", return_value=False):
            error = land_error(self.run_dir, self.side, "--expect-round", "1", "--expect-sha", self.sha)
        self.assertIn("interactive terminal", error)
        self.assertEqual(project.git(self.repo, "rev-parse", "HEAD"), self.base)
        self.assertFalse((self.run_dir / "landed.json").exists())

    def test_fail_closed(self):
        other = "B" if self.side == "A" else "A"
        with self.assertRaisesRegex(ValueError, "Failed checks"):
            pipeline.land(self.run_dir, other)
        reviews = self.folder / "reviews.json"
        data = project.read(reviews)
        data[0]["report"][self.side]["sha"] = self.base
        project.write(reviews, data)
        with self.assertRaisesRegex(ValueError, "Stale"):
            pipeline.land(self.run_dir, self.side)
        reviews.unlink()
        with self.assertRaises(FileNotFoundError):
            pipeline.land(self.run_dir, self.side)
        self.assertEqual(project.git(self.repo, "rev-parse", "HEAD"), self.base)

    def test_moving_base_and_dirty_checkout_block_landing(self):
        file = self.repo / "local"
        file.write_text("untouched")
        with self.assertRaisesRegex(ValueError, "clean"):
            pipeline.land(self.run_dir, self.side)
        self.assertEqual(file.read_text(), "untouched")
        project.git(self.repo, "add", "local")
        project.git(self.repo, "-c", "user.name=Test", "-c", "user.email=test@example.com",
                    "commit", "-m", "move the base")
        with self.assertRaisesRegex(ValueError, "base changed"):
            pipeline.land(self.run_dir, self.side)

    def test_two_round_limit_and_protected_checks(self):
        protected = self.run_dir / "builder-1" / ".factory" / "checks.json"
        contents = protected.read_bytes()
        protected.write_text("{}")
        with self.assertRaisesRegex(ValueError, "Protected"):
            pipeline.check(self.run_dir)
        protected.write_bytes(contents)
        pipeline.check(self.run_dir)
        folder, _ = pipeline.current(self.run_dir)
        self.assertFalse((folder / "reviews.json").exists())
        with self.assertRaisesRegex(ValueError, "Two rounds"):
            pipeline.check(self.run_dir)

    def test_blind_packets_and_distinct_reviewers(self):
        packet = (self.folder / "packet.md").read_text()
        self.assertNotIn("builder-1", packet)
        self.assertNotIn(str(self.repo), packet)
        with self.assertRaisesRegex(ValueError, "distinct"):
            pipeline.review(self.run_dir, ["local/model#low", "local/model#high"])
        review = project.read(self.folder / "reviews.json")[0]["report"]
        with patch("factory.agents.invoke", return_value=json.dumps(review)) as invoke:
            pipeline.review(self.run_dir, ["local/first", "local/second"])
        self.assertEqual(invoke.call_count, 2)
        self.assertTrue(all(call.args[3] == packet for call in invoke.call_args_list))
        self.assertEqual(pipeline.opinions(self.folder, self.entries, self.side), [])

    def test_unresolved_finding_stops_approval(self):
        with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", return_value=""):
            with self.assertRaisesRegex(ValueError, "unresolved"):
                pipeline.confirm(self.sha, [{"steps": "replay"}])


class AdapterTest(unittest.TestCase):
    def test_land_rejects_incomplete_or_stale_flags_before_any_git_operation(self):
        sha = "a" * 40
        with tempfile.TemporaryDirectory() as tmp:
            run = Path(tmp)
            for number in (1, 2):
                folder = run / f"round-{number}"
                folder.mkdir()
                project.write(folder / "candidates.json", {"A": {"sha": sha}})
            for flags, reason in [
                (["--expect-round", "2"], "together"),
                (["--expect-sha", sha], "together"),
                (["--expect-round", "1", "--expect-sha", sha], "round changed"),
                (["--expect-round", "2", "--expect-sha", sha[:-1] + "b"], "commit changed"),
                (["--expect-round", "2", "--expect-sha", sha[:12]], "full"),
            ]:
                with (
                    self.subTest(flags=flags),
                    patch("subprocess.run") as command,
                    patch.object(pipeline, "confirm") as confirm,
                ):
                    self.assertIn(reason, land_error(run, "A", *flags))
                    command.assert_not_called()
                    confirm.assert_not_called()

    def test_builder_gets_portable_skills_and_keeps_configured_sources(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(agents, "ROOT", Path(tmp)):
            root = Path(tmp)
            profile = {"plugins": ["./plugins/hunmar-desktop", "example"], "skills": ["local"],
                       "experimental": {"subagent_depth": 10}}
            project.write(root / "opencode.json", profile)
            with patch.object(agents.subprocess, "run") as run, patch.object(agents, "read_reply"):
                run.return_value.returncode = 0
                agents.invoke(root, "builder", "mock/worker", "task", root / "events.jsonl")
            worker = json.loads(run.call_args.kwargs["env"]["OPENCODE_CONFIG_CONTENT"])
            self.assertEqual(worker, dict(profile, plugins=["example"],
                                          skills=["local", str(root / ".opencode/skills/engineering")]))
            self.assertEqual(project.read(root / "opencode.json"), profile)

    def test_review_and_plan_do_not_import_builder_skills(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(agents.subprocess, "run") as run, \
                patch.object(agents, "read_reply"):
            run.return_value.returncode = 0
            for role in ("planner", "reviewer"):
                agents.invoke(Path(tmp), role, "mock/one", "task", Path(tmp) / "events.jsonl")
                profile = json.loads(run.call_args.kwargs["env"]["OPENCODE_CONFIG_CONTENT"])
                self.assertNotIn("skills", profile)
                agent = "plan" if role == "planner" else "factory-reviewer"
                self.assertEqual(profile["agents"][agent]["permissions"],
                                 [{"action": "*", "resource": "*", "effect": "deny"}])

    def test_native_plan_is_restricted_only_inside_the_worker(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(agents.subprocess, "run") as run, \
                patch.object(agents, "read_reply"):
            run.return_value.returncode = 0
            agents.invoke(Path(tmp), "planner", "mock/one", "task", Path(tmp) / "plan.jsonl")
        argv = run.call_args.args[0]
        self.assertEqual(argv[argv.index("--agent") + 1], "plan")
        worker = json.loads(run.call_args.kwargs["env"]["OPENCODE_CONFIG_CONTENT"])
        self.assertEqual(worker["agents"]["plan"]["steps"], 2)
        self.assertNotIn("plan", project.read(project.ROOT / "opencode.json")["agents"])

    def test_opencode_text_stream(self):
        lines = [dict(type="step_start"), dict(type="text", part=dict(id="1", text="Earlier")),
                 dict(type="text", part=dict(id="2", text="Fi")),
                 dict(type="text", part=dict(id="2", text="nal")),
                 dict(type="step_finish", part=dict(reason="stop"))]
        self.assertEqual(agents.read_reply("\n".join(map(json.dumps, lines))), "Final")
        with self.assertRaises(ValueError):
            agents.read_reply('{"type":"error"}')

    def test_no_empty_checks(self):
        for checks in [[], None, [""], [[]], ["pytest"], [[123]]]:
            with self.assertRaises(ValueError):
                project.validate(dict(checks=checks))
