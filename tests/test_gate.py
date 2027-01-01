"""Exercise operator decisions without ever accepting a landing."""

import io
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

from factory import agents, demo, pipeline, project
from factory.__main__ import main


class DecisionTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(redirect_stdout(io.StringIO()))
        self.run = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.folder = self.run / "round-1"
        self.folder.mkdir()
        project.write(self.run / "run.json", dict(base="0" * 40, repo=str(self.run / "project")))
        self.entries = {
            "A": dict(builder=2, sha="a" * 40, passed=True),
            "B": dict(builder=1, sha="b" * 40, passed=True),
        }
        project.write(self.folder / "candidates.json", self.entries)
        self.sha = self.entries["A"]["sha"]

    def changes(self):
        pipeline.request_changes(self.run, "A", expect_round=1, expect_sha=self.sha)

    def test_stale_selection_cannot_request_changes(self):
        with patch("builtins.input") as ask:
            for number, sha in [(2, self.sha), (1, self.entries["B"]["sha"])]:
                with self.assertRaisesRegex(ValueError, "changed"):
                    pipeline.request_changes(self.run, "A", expect_round=number, expect_sha=sha)
            ask.assert_not_called()
        self.assertFalse((self.folder / "request.json").exists())

    def test_non_interactive_and_cancelled_actions_write_nothing(self):
        for action in (self.changes, lambda: pipeline.abort(self.run)):
            with patch("sys.stdin.isatty", return_value=False), self.assertRaisesRegex(ValueError, "interactive"):
                action()
            with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", return_value=" "):
                with self.assertRaisesRegex(ValueError, "cancelled"):
                    action()
        self.assertFalse((self.run / "aborted.json").exists())
        self.assertFalse((self.folder / "request.json").exists())
        self.assertFalse(list(self.run.glob("feedback-*.md")))

    def test_request_routes_private_feedback_and_blocks_both_landings(self):
        reason = "Handle a zero-capacity pool."
        with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", return_value=reason):
            self.changes()
        self.assertEqual((self.run / "feedback-2.md").read_text(encoding="utf-8").strip(), reason)
        self.assertFalse((self.run / "feedback-1.md").exists())
        self.assertEqual(project.read(self.folder / "request.json"), dict(side="A", sha=self.sha, reason=reason))
        with patch.object(pipeline, "confirm") as approve:
            for side, entry in self.entries.items():
                with self.assertRaisesRegex(ValueError, "Changes requested"):
                    pipeline.land(self.run, side, expect_round=1, expect_sha=entry["sha"])
            approve.assert_not_called()

    def test_abort_preserves_evidence_and_stops_cli_build(self):
        with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", return_value="ABORT"):
            pipeline.abort(self.run)
        self.assertEqual(project.read(self.folder / "candidates.json"), self.entries)
        argv = ["factory", "build", str(self.run), "mock/first", "mock/second"]
        with patch("sys.argv", argv), patch.object(agents, "build") as build, redirect_stderr(io.StringIO()) as err:
            with self.assertRaises(SystemExit):
                main()
            self.assertIn("aborted", err.getvalue())
            build.assert_not_called()

    def test_writer_rejects_a_second_handle_and_releases_after_exit(self):
        with project.writer(self.run):
            with self.assertRaisesRegex(ValueError, "Another factory action"):
                with project.writer(self.run):
                    self.fail("Concurrent writer acquired the same run")
        with project.writer(self.run):
            self.assertTrue((self.run / ".writer.lock").is_file())


class EvidenceTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(redirect_stdout(io.StringIO()))
        root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve() / "job"
        self.winner = demo.demo(root)
        self.run = root / "run"
        self.folder, self.entries = pipeline.current(self.run)

    def test_diff_check_rejects_whitespace_even_with_passing_owner_tests(self):
        builder = self.entries[self.winner]["builder"]
        source = self.run / f"builder-{builder}" / "scheduler.py"
        with source.open("a", encoding="utf-8") as stream:
            stream.write("# Extra spaces at end of file   \n")
        entries = pipeline.check(self.run)
        side = next(s for s, entry in entries.items() if entry["builder"] == builder)
        self.assertFalse(entries[side]["passed"])
        log = (self.run / "round-2" / f"{side}.log").read_text(encoding="utf-8", errors="replace")
        owner, whitespace = log.split('"--check"')
        self.assertIn("exit 0", owner)
        self.assertRegex(whitespace, r"exit [1-9]")

    def test_changed_feedback_target_cannot_be_saved(self):
        def change_target(_):
            entry = self.entries[self.winner]
            entry["builder"] = 3 - entry["builder"]
            project.write(self.folder / "candidates.json", self.entries)
            return "Reproduce the boundary"

        with patch("sys.stdin.isatty", return_value=True), patch("builtins.input", side_effect=change_target):
            with self.assertRaisesRegex(ValueError, "changed during feedback"):
                pipeline.request_changes(self.run, self.winner, expect_round=1,
                                         expect_sha=self.entries[self.winner]["sha"])
        self.assertFalse((self.folder / "request.json").exists())
        self.assertFalse(list(self.run.glob("feedback-*.md")))

    def test_managed_landing_requires_current_proposal_and_unchanged_reviews(self):
        project.write(self.run / "flow.json", dict(round=1, phase="gate", error=None))
        path = self.folder / "proposal.json"
        proposal = project.read(path)
        proposal["candidates"][self.winner]["files"] += 1
        project.write(path, proposal)
        with self.assertRaisesRegex(ValueError, "Stale proposal"):
            pipeline.land(self.run, self.winner)
        pipeline.propose(self.run)

        def change_reviews(*args):
            project.write(self.folder / "reviews.json", [])
            return []

        with patch.object(pipeline, "confirm", side_effect=change_reviews):
            with self.assertRaisesRegex(ValueError, "Evidence changed"):
                pipeline.land(self.run, self.winner)
        self.assertFalse((self.run / "landed.json").exists())

    def test_proposal_matches_reviewed_diff_and_rejects_changed_patch(self):
        proposal = pipeline.propose(self.run)
        self.assertEqual(proposal, project.read(self.folder / "proposal.json"))
        for side, item in proposal["candidates"].items():
            self.assertEqual(item["sha"], self.entries[side]["sha"])
            self.assertEqual((item["files"], item["additions"], item["deletions"]), (1, 1, 1))
            self.assertIn("Removed lines", item["risks"])
            self.assertEqual(item["findings"], 0 if side == self.winner else 2)
            self.assertNotIn("builder", item)
        (self.folder / f"{self.winner}.patch").write_bytes(b"changed after review")
        with self.assertRaisesRegex(ValueError, "patch changed"):
            pipeline.propose(self.run)
        with patch.object(pipeline, "confirm") as approve:
            with self.assertRaisesRegex(ValueError, "patch changed"):
                pipeline.land(self.run, self.winner)
            approve.assert_not_called()


if __name__ == "__main__":
    unittest.main()
