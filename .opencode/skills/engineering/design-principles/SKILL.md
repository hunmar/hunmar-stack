---
name: design-principles
description: "Decide a project tradeoff using the owner's priorities, or draft a missing principle from a concrete conflict."
---

Use the target project's committed `.factory/design-principles.md` or
the copy in the task brief. Keep the factory's own defaults separate from
the target's decisions. If the target has no policy, label assumptions.

1. Name two choices and the real tension between them. Include keeping
   the current behavior when that could solve the problem.
2. Cite the principle that changes the choice. Show who benefits, who pays
   the cost, the rollback path and when the other choice would win.
3. Test a factual disagreement with the smallest reversible probe. Escalate
   a value judgment to the owner if the policy leaves it open or requires
   a decision. Keep working on independent checks.

Return a short decision and a counterexample. For a recurring gap, propose
one conditional rule with an example for owner review. Leave policy files
untouched. An existing decision takes precedence over a proposed rule.
