import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch

from factory import desktop_bridge, project


class DesktopBridgeTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.runs_root = Path(tmp.name) / "runs"
        self.trials_root = Path(tmp.name) / "trials"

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
                project.write(run / "run.json", state)
                path = run / "round-1" / "candidates.json"
                entries = project.read(path)
                entries["A"]["builder"] = "1/../../project"
                project.write(path, entries)
                with self.assertRaisesRegex(ValueError, "Invalid demo candidate"):
                    desktop_bridge.land_run(run_id, "A", "", [])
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
        self.assertIn("candidates", payload)
        self.assertIn("cliOutput", payload)
        job_dir = desktop_bridge.RUNS_ROOT / payload["id"]
        if job_dir.exists():
            shutil.rmtree(job_dir, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
