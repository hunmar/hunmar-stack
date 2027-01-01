---
name: empirical-research
description: "Design or run a fair experiment to test a claim. Compare against a baseline and identify what would disprove it."
---

Use the target's `.factory/empirical-research.md` or the brief. Read the
relevant goal and design constraint. Write the claim and the observation
that would reverse your recommendation **before** collecting results.

1. Reproduce the baseline. Record the revision, command or action, inputs,
   environment and expected difference. Check that the probe can fail.
2. Change one variable in an isolated checkout. Replay identical inputs.
   Include a case where the change might hurt. For timings report the
   sample count and spread, separating cold, unchanged and edited runs.
3. Report baseline and candidate observations side by side, including
   failures and skipped cases. Explain any confounder and the cheapest
   next observation that would distinguish remaining explanations.

Recommend keeping, changing or deferring. Leave an inconclusive result
open. For prompt experiments in hunmar-stack, use the blind paired trial
in `docs/improve.md` with held-out tasks. Keep the key away from judges.
