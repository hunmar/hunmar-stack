import tempfile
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

    def test_round2_repair_creates_round2_and_respects_limit(self):
        with patch.object(desktop_bridge, "RUNS_ROOT", self.runs_root):
            snap = desktop_bridge.create_demo_run("repair-test")
            failing = next(s for s, c in snap["candidates"].items() if not c["passed"])
            with self.assertRaisesRegex(ValueError, "concrete reproduction feedback"):
                desktop_bridge.repair_round2(snap["id"], failing, "   ")

            r2 = desktop_bridge.repair_round2(
                snap["id"],
                failing,
                "Clamp free slots with max(0, 3 - running) so running=4 returns [].",
            )
            self.assertEqual(r2["round"], 2)
            self.assertEqual(r2["availableRounds"], [1, 2])
            self.assertTrue(all(c["passed"] for c in r2["candidates"].values()))
            self.assertTrue(len(r2["codeModeTrace"]) >= 4)

            with self.assertRaisesRegex(ValueError, "Two rounds exhausted"):
                desktop_bridge.repair_round2(snap["id"], "A", "Try round 3")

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


if __name__ == "__main__":
    unittest.main()
