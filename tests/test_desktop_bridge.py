import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch

from factory import desktop_bridge, pipeline, project


class DesktopBridgeTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()  # macOS /private aliases and Windows short paths
        self.runs_root = root / "runs"
        self.trials_root = root / "trials"

    def test_workbench_reports_origin_without_its_url(self):
        root = self.runs_root
        root.mkdir()
        project.git(root, "init", "-b", "main")
        project.git(root, "remote", "add", "upstream", "https://example.invalid/source")
        status = desktop_bridge._git_environment_status
        self.assertFalse(status(root)["hasRemote"])
        project.git(root, "remote", "add", "origin", "https://example.invalid/private-path")
        report = status(root)
        self.assertTrue(report["hasRemote"])
        self.assertNotIn("remoteUrl", report)
        self.assertNotIn("private-path", str(report))

    def test_overview_exposes_native_desktop_sources(self):
        plugins = desktop_bridge.overview()["plugins"]
        root = "plugins/hunmar-desktop/gui/"
        manifest = tomllib.loads(plugins[root + "plugin.toml"])
        self.assertEqual(manifest["id"], "hunmar-stack-desktop")
        self.assertEqual(manifest["entry"], "init.js")
        self.assertEqual(manifest["contract"], "1.23")
        self.assertFalse({"commands", "panels"} & manifest.keys())
        entry = plugins[root + manifest["entry"]]
        self.assertIn("ctx.AddCommand(", entry)
        self.assertIn("ctx.AddPanel(", entry)
        self.assertTrue(all(plugins.values()))

    def test_demo_rejects_redirected_target_and_untrusted_builder_before_git(self):
        with patch.object(desktop_bridge, "RUNS_ROOT", self.runs_root):
            run_id = desktop_bridge.create_demo_run()["id"]
            run = self.runs_root / run_id / "run"
            state = project.read(run / "run.json")
            with patch.object(project, "git") as git:
                project.write(run / "run.json", dict(state, repo=str(self.trials_root)))
                self.assertEqual(desktop_bridge.list_runs(), [])
                with self.assertRaisesRegex(ValueError, "disposable demo"):
                    desktop_bridge.land_run(run_id, "A", "", [])
                with self.assertRaisesRegex(ValueError, "disposable demo"):
                    desktop_bridge.repair_round2(run_id, "A", "Recheck")
                project.write(run / "run.json", state)
                path = run / "round-1" / "candidates.json"
                entries = project.read(path)
                entries["A"]["builder"] = "1/../../project"
                project.write(path, entries)
                with self.assertRaisesRegex(ValueError, "Invalid demo candidate"):
                    desktop_bridge.land_run(run_id, "A", "", [])
                with self.assertRaisesRegex(ValueError, "Invalid demo candidate"):
                    desktop_bridge.repair_round2(run_id, "A", "Recheck")
                git.assert_not_called()

    def test_workbench_refuses_linked_storage(self):
        self.trials_root.mkdir(mode=0o700)
        try:
            self.runs_root.symlink_to(self.trials_root, target_is_directory=True)
        except OSError as exc:
            self.skipTest(f"Directory symlinks unavailable: {exc}")
        with patch.object(desktop_bridge, "RUNS_ROOT", self.runs_root):
            with self.assertRaisesRegex(ValueError, "private directory"):
                desktop_bridge.create_demo_run()
        self.assertEqual(list(self.trials_root.iterdir()), [])

    def test_web_actions_cannot_take_over_cli_work_or_reopen_an_aborted_run(self):
        with patch.object(desktop_bridge, "RUNS_ROOT", self.runs_root):
            snap = desktop_bridge.create_demo_run()
            run_id = snap["id"]
            run = self.runs_root / run_id / "run"
            folder, entries = pipeline.current(run)
            winner = next(side for side, entry in entries.items() if entry["passed"])
            loser = "B" if winner == "A" else "A"

            def blocked(message):
                with self.assertRaisesRegex(ValueError, message):
                    desktop_bridge.land_run(run_id, winner, "", [])
                with self.assertRaisesRegex(ValueError, message):
                    desktop_bridge.repair_round2(run_id, loser, "Web repair")

            with project.writer(run):
                blocked("Another factory action")
            project.write(run / "flow.json", dict(phase="gate", round=1, error=None))
            blocked("CLI")
            (run / "flow.json").unlink()
            with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", return_value="CLI feedback"):
                pipeline.request_changes(run, loser, expect_round=1, expect_sha=entries[loser]["sha"])
            blocked("CLI")
            with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", return_value="ABORT"):
                pipeline.abort(run)
            blocked("aborted")
            feedback = run / f"feedback-{entries[loser]['builder']}.md"
            self.assertEqual(feedback.read_text(encoding="utf-8").strip(), "CLI feedback")
            self.assertTrue((folder / "request.json").is_file())
            self.assertFalse((run / "round-2").exists())
            self.assertFalse((run / "landed.json").exists())
            self.assertEqual(desktop_bridge._snapshot_run(run_id)["currentHead"], snap["base"])

    def test_reviewer_spacing_and_variants_cannot_supply_a_second_review(self):
        with patch.object(desktop_bridge, "RUNS_ROOT", self.runs_root):
            snap = desktop_bridge.create_demo_run()
            run = self.runs_root / snap["id"] / "run"
            with patch("factory.agents.invoke") as invoke, self.assertRaisesRegex(ValueError, "distinct"):
                pipeline.review(run, ["local/model#fast", " local/model #slow "])
            invoke.assert_not_called()

            # The bridge must revalidate stored reviews even if a browser skips its own gate.
            path = run / "round-1" / "reviews.json"
            reports = project.read(path)
            side = next(k for k, entry in snap["candidates"].items() if entry["passed"])
            for alias in ["  fixture/boundary  ", "fixture/boundary #fast", " #only-variant"]:
                reports[1]["model"] = alias
                project.write(path, reports)
                with self.subTest(alias=alias), self.assertRaisesRegex(ValueError, "reviewer model"):
                    desktop_bridge.land_run(snap["id"], side, snap["candidates"][side]["shortSha"], [])
            self.assertEqual(desktop_bridge._snapshot_run(snap["id"])["currentHead"], snap["base"])

    def test_demo_stays_blind_and_enforces_human_sha_gate(self):
        with patch.object(desktop_bridge, "RUNS_ROOT", self.runs_root):
            snap = desktop_bridge.create_demo_run("bridge-test")
            self.assertIsNone(snap["landed"])
            # Builder index must stay hidden until landed
            for side in ("A", "B"):
                self.assertNotIn("builder", snap["candidates"][side])

            winner = next(s for s, c in snap["candidates"].items() if c["passed"])
            loser = "B" if winner == "A" else "A"

            with self.assertRaisesRegex(ValueError, "Failed checks"):
                desktop_bridge.land_run(snap["id"], loser, snap["candidates"][loser]["shortSha"], ["irrelevant"])

            with self.assertRaisesRegex(ValueError, "Approval declined"):
                desktop_bridge.land_run(snap["id"], winner, "000000000000", [])

            landed_snap = desktop_bridge.land_run(
                snap["id"],
                winner,
                snap["candidates"][winner]["shortSha"],
                [],
            )
            self.assertIsNotNone(landed_snap["landed"])
            self.assertEqual(landed_snap["landed"]["side"], winner)
            self.assertEqual(landed_snap["currentHead"], landed_snap["candidates"][winner]["sha"])
            self.assertIn("builder", landed_snap["candidates"][winner])
            with self.assertRaisesRegex(ValueError, "already been landed"):
                desktop_bridge.repair_round2(snap["id"], loser, "Recheck")

            # Second landing attempt must fail closed
            with self.assertRaisesRegex(ValueError, "already been landed"):
                desktop_bridge.land_run(
                    snap["id"],
                    winner,
                    snap["candidates"][winner]["shortSha"],
                    [],
                )

    def test_blind_trial_prepare_and_score_bridge(self):
        with patch.object(desktop_bridge, "TRIALS_ROOT", self.trials_root):
            tasks = [
                {"task": "Handle empty rows.", "rubric": "Zero rows returned.", "critical": True},
                {"task": "Clamp buffer size.", "rubric": "Never negative.", "critical": False},
            ]
            prepared = desktop_bridge.prepare_trial("Write tests.", "Write failing test first.", tasks)
            self.assertEqual(len(prepared["items"]), 2)
            # Confirm blind preparation returns prompts without revealing key
            self.assertNotIn("pairs", prepared)

            key = project.read(self.trials_root / prepared["id"] / "key.json")
            winning_votes = {ident: pair["candidate"] for ident, pair in key["pairs"].items()}
            scored = desktop_bridge.score_trial(prepared["id"], winning_votes)
            self.assertTrue(scored["recommendAdopt"])
            self.assertEqual(scored["wins"], 2)
            self.assertEqual(scored["criticalLosses"], [])

    def test_cli_create_demo_outputs_pure_json(self):
        import json
        import shutil
        import subprocess
        import sys

        proc = subprocess.run(
            [sys.executable, "-B", "-m", "factory.desktop_bridge", "create-demo", "--label", "subproc"],
            cwd=project.ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
        payload = json.loads(proc.stdout)
        job_dir = desktop_bridge.RUNS_ROOT.resolve() / payload["id"]
        self.addCleanup(shutil.rmtree, job_dir, ignore_errors=True)
        self.assertIn("candidates", payload)
        self.assertIn("cliOutput", payload)
        winner = next(c for c in payload["candidates"].values() if c["passed"])
        missing_round = subprocess.run(
            [sys.executable, "-B", "-m", "factory.desktop_bridge", "land-run", payload["id"], winner["side"]],
            cwd=project.ROOT,
            input=json.dumps({"confirmSha": winner["shortSha"]}),
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(missing_round.returncode, 0)
        self.assertIn("current round", json.loads(missing_round.stderr)["error"])

    def test_round2_repair_creates_round2_and_respects_limit(self):
        with patch.object(desktop_bridge, "RUNS_ROOT", self.runs_root):
            snap = desktop_bridge.create_demo_run("repair-test")
            self.assertEqual(snap["availableRounds"], [1])
            failing = next(s for s, c in snap["candidates"].items() if not c["passed"])
            run = self.runs_root / snap["id"] / "run"
            first = project.read(run / "round-1" / "candidates.json")
            builder = first[failing]["builder"]
            with self.assertRaisesRegex(ValueError, "concrete reproduction feedback"):
                desktop_bridge.repair_round2(snap["id"], failing, "   ")

            note = "Clamp free slots with max(0, 3 - running) so running=4 returns []."
            r2 = desktop_bridge.repair_round2(snap["id"], failing, note)
            self.assertIn(note, (run / f"feedback-{builder}.md").read_text(encoding="utf-8"))
            self.assertFalse((run / f"feedback-{3 - builder}.md").exists())
            self.assertEqual(r2["round"], 2)
            self.assertEqual(r2["availableRounds"], [1, 2])
            self.assertTrue(all(c["passed"] for c in r2["candidates"].values()))
            self.assertTrue(len(r2["codeModeTrace"]) >= 4)
            for candidate in r2["candidates"].values():
                self.assertNotIn("builder", candidate)
                self.assertEqual(len({r["model"] for r in candidate["reviews"]}), 2)
                for review in candidate["reviews"]:
                    self.assertEqual(review["sha"], candidate["sha"])
                    self.assertIn("Round 2", review["summary"])
            sha = r2["candidates"]["A"]["shortSha"]
            with self.assertRaisesRegex(ValueError, "current round"):
                desktop_bridge.land_run(snap["id"], "A", sha, [], expected_round=1)
            self.assertEqual(desktop_bridge._snapshot_run(snap["id"])["currentHead"], snap["base"])

            with self.assertRaisesRegex(ValueError, "Two rounds exhausted"):
                desktop_bridge.repair_round2(snap["id"], "A", "Try round 3")
            stale = project.read(run / "round-1" / "reviews.json")
            project.write(run / "round-2" / "reviews.json", stale)
            with self.assertRaisesRegex(ValueError, "Stale"):
                desktop_bridge.land_run(snap["id"], "A", sha, [], expected_round=2)

    def test_overview_exposes_github_pr_configs(self):
        ov = desktop_bridge.overview()
        docs = ov["docs"]
        for rel in (
            ".github/PULL_REQUEST_TEMPLATE.md",
            ".github/CODEOWNERS",
            ".github/workflows/ci.yml",
        ):
            self.assertIn(rel, docs)
            self.assertTrue(docs[rel].strip(), f"Expected non-empty content for {rel}")
        git_status = ov.get("gitStatus")
        self.assertIsInstance(git_status, dict)
        for key in ("isGitRepo", "hasRemote", "ghInstalled"):
            self.assertIsInstance(git_status[key], bool)


if __name__ == "__main__":
    unittest.main()
