# Account for busy workers when dispatching jobs

Our pool has three slots. With two running jobs, the dispatcher still starts
three more. Fix `next_batch(waiting, running)` in `scheduler.py`.

## Acceptance criteria

- Fill only the free slots, taking jobs in arrival order. Leave the input list intact.
- Start no jobs when all slots are busy. After a resize, even four or more jobs
  may still be running.
- Keep the existing API. Assume a nonnegative running count.

Run `python -B -m unittest -v` to verify the change.
