import unittest

from scheduler import next_batch


class BatchTests(unittest.TestCase):
    def test_cap_at_three(self):
        self.assertEqual(next_batch(["A", "B", "C", "D"], 0), ["A", "B", "C"])

    def test_reserve_busy_slots(self):
        self.assertEqual(next_batch(["A", "B", "C"], 2), ["A"])

    def test_full_pool(self):
        self.assertEqual(next_batch(["A"], 3), [])

    def test_over_capacity_after_resize(self):
        self.assertEqual(next_batch(["A", "B"], 4), [])

    def test_fifo(self):
        self.assertEqual(next_batch(["Z", "A"], 1), ["Z", "A"])

    def test_leave_queue_untouched(self):
        waiting = ["Z", "A", "B", "C"]
        next_batch(waiting, 0)
        self.assertEqual(waiting, ["Z", "A", "B", "C"])
