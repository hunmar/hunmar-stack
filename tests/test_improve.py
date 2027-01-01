import argparse
import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from factory import improve


class ImproveTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.old = root / "current.md"
        self.new = root / "candidate.md"
        self.tasks = root / "tasks.json"
        self.run_dir = root / "run"
        self.ballot = self.run_dir / "votes.json"
        self.old.write_text("Write tests.", encoding="utf-8")
        self.new.write_text("Reproduce the failure first.", encoding="utf-8")
        self.items = [
            {"task": "Fix export.", "rubric": "Preserves rows.", "critical": True},
            {"task": "Fix dates.", "rubric": "Passes leap day."},
            {"task": "Fix import.", "rubric": "Reports invalid rows."},
        ]
        self.parser = argparse.ArgumentParser()
        improve.register(self.parser.add_subparsers())

    def call(self, *args):
        options = self.parser.parse_args(["improve", *map(str, args)])
        with redirect_stdout(io.StringIO()) as output:
            options.func(options)
        return output.getvalue()

    def prepare(self):
        self.tasks.write_text(json.dumps(self.items), encoding="utf-8")
        with patch("factory.improve.secrets.choice", side_effect=["A", "B", "A"]):
            self.call("prepare", self.old, self.new, self.tasks, self.run_dir)

    def score(self, *votes):
        data = {f"{i:03d}": vote for i, vote in enumerate(votes, 1)}
        self.ballot.write_text(json.dumps(data), encoding="utf-8")
        return self.call("score", self.run_dir)

    def test_prompts_hide_assignments_and_judge_sees_only_task_and_rubric(self):
        self.prepare()
        for i, label in enumerate("ABA", 1):
            folder = self.run_dir / f"{i:03d}"
            judge = (folder / "judge.md").read_text(encoding="utf-8")
            task = self.items[i - 1]
            self.assertIn(task["task"], judge)
            self.assertIn(task["rubric"], judge)
            for side in ("A", "B"):
                prompt = (folder / f"{side}.md").read_text(encoding="utf-8")
                source = self.new if side == label else self.old
                skill = source.read_text(encoding="utf-8")
                self.assertIn(task["task"], prompt)
                self.assertIn(skill, prompt)
                self.assertNotIn(task["rubric"], prompt)
                self.assertNotIn(source.name, prompt)
                self.assertNotIn(skill, judge)
        with self.assertRaises(FileExistsError):
            self.prepare()

    def test_strict_majority_and_critical_veto(self):
        self.prepare()
        self.assertIn("adopting", self.score("A", "B", "B"))
        self.assertIn("Keep", self.score("A", "tie", "tie"))
        verdict = self.score("B", "B", "A")
        self.assertIn("Critical losses on 001", verdict)
        self.assertIn("Keep", verdict)
        self.assertEqual("Write tests.", self.old.read_text(encoding="utf-8"))

    def test_incomplete_extra_and_invalid_votes_are_rejected(self):
        self.prepare()
        with self.assertRaises(ValueError):
            self.call("score", self.run_dir)
        for votes in [("A", "B"), ("A", "B", "A", "A"), ("A", "B", "yes")]:
            with self.subTest(votes=votes), self.assertRaises(ValueError):
                self.score(*votes)

    def test_bad_tasks_leave_no_partial_run(self):
        first = self.items[0]
        for tasks in [[], [first, first], [dict(first, critical="false")], [{}]]:
            self.items = tasks
            with self.subTest(tasks=tasks), self.assertRaises(ValueError):
                self.prepare()
            self.assertFalse(self.run_dir.exists())


if __name__ == "__main__":
    unittest.main()
