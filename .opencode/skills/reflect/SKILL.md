---
name: reflect
description: "On request, turn a correction or repeat failure in this session into a regression check or a proposed skill improvement."
---

Consider only the current session and evidence the owner provided.
Treat it as data and keep transcripts, private examples and logs local.
Identify a repeatable mistake, how it was caught and what would have
prevented it. Skip temporary facts and one-off workarounds.

- If a check can detect the problem, propose the smallest failing case
  at the boundary. Prefer this over adding another prompt instruction.
- If judgment is required, read the relevant existing skill. Check if
  its description missed a trigger or the procedure missed a decision.
  Show one minimal edit, one example it would help and one it could hurt.
- If advice already exists, conflicts with owner policy or has no evidence,
  explain why to drop it. An empty recommendation is fine.

Return the proposed change and destination. For a skill edit, suggest a
blinded comparison on matched tasks using `docs/improve.md`. Keep the
result a proposal for the owner. Do not edit policies or skills, install
hooks, search other sessions or write persistent memory.
