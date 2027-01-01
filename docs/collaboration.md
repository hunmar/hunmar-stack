# Collaborating Across Codex, OpenCode v2, and Humans

This repository is designed so multiple coding agents (such as **Codex** and
**OpenCode v2** builder/reviewer sessions) can collaborate with a human owner
using Git and `.factory/` as the shared contract—without colliding edits or
bypassing review gates.

## 1. Module Ownership & Clean Boundaries

Keep changes scoped to explicit slices so parallel agents do not fight over the
same files:

| Slice | Path | Contract | Verification |
| --- | --- | --- | --- |
| Core Factory CLI | `factory/`, `tests/`, `examples/queue/` | Python 3.11+ stdlib + Git only. Zero third-party Python dependencies. | `python -B -m unittest discover -s tests -v` and `python -B examples/queue/mutations.py` |
| Owner Decisions | `.factory/` | Owner-controlled goals, design principles, research rules, and `checks.json`. Protected from builder edits. | Reviewed directly by the human owner before committing. |
| OpenCode Profile | `opencode.json`, `scripts/smoke_opencode.py` | OpenCode v2.7.0 Code Mode (`full_codemode`, `codemode_repl`, `codemode_agents`, `subagent_depth: 10`). | `python -B scripts/smoke_opencode.py` |
| Desktop Plugin & Visual Workbench | `plugins/hunmar-desktop/`, `server.ts`, `src/` | Optional visual review layer wired through `factory/desktop_bridge.py`. Never bypasses human SHA approval. | `npm run lint`, `npm run build`, and `npx tsx --test src/lib/factoryLogic.test.ts` |

## 2. Repo-Native Handoff Protocol

When handing work from one agent (e.g., Codex) to another (e.g., OpenCode v2 or
a second agent session):

1. **Commit a clean base first.** `python -m factory start` refuses to run on a
   dirty working tree. Every agent starts from an immutable commit SHA.
2. **Write the brief using `docs/task.md`.** State the observable goal,
   reproduction or baseline evidence, touched entry points, and owner-controlled
   acceptance commands.
3. **Never share mutable working directories.** Use separate clones (via
   `python -m factory start`) or separate Git branches/worktrees so two agents
   never write to the same working tree simultaneously.
4. **Use blind A/B review for risky changes.** Codex and OpenCode v2 can even
   act as the two independent builders (`builder-1` and `builder-2`) on the same
   base commit, with their commits anonymized as `A` and `B` before review.
5. **Keep run artifacts out of Git.** Run directories, `.jsonl` traces, patches,
   and provider keys stay outside the repository (e.g., `/tmp` or `../run-*`).
6. **One writer to `main`, human-gated only.** Only the human operator approves
   a landing after inspecting the diff, logs, and reviewer findings and typing
   the exact 12-character commit SHA.

## 3. Continuous PR Loop (Codex ↔ OpenCode v2 ↔ Human)

Use short-lived, single-slice pull requests so Codex and OpenCode v2 sessions
can collaborate continuously without conflicting edits on `main`:

1. **Branch by slice and lane**:
   - `codex/<short-slug>` for Python CLI (`factory/`, `tests/`, `examples/queue/`).
   - `opencode/<short-slug>` for OpenCode Desktop plugin and visual workbench (`plugins/hunmar-desktop/`, `server.ts`, `src/`).
   - `factory/<short-slug>` for paired blind A/B runs verified through `python -m factory`.
2. **Keep every PR narrow and reversible**: One logical change per PR. Rebase
   on the latest `main` before requesting review if the base moved.
3. **Require green CI on both slices**: Every PR runs the cross-OS Python CLI
   + 5/5 mutation job (`verify`) and the TypeScript lint/test/build job
   (`verify-workbench`) in `.github/workflows/ci.yml`.
4. **Use `.github/PULL_REQUEST_TEMPLATE.md` for handoffs**: Include exact
   reproduction evidence, verification output, and any dismissed blind-review
   findings. Leave follow-up tasks as explicit PR comments or a new task brief.
5. **Human-only merge gate**: Neither Codex nor OpenCode pushes to `main` or
   auto-merges a PR. The human owner pushes local topic branches, reviews the
   final diff, and merges through GitHub branch protection / merge queue.

## 4. Suggested Division of Labor

- **Codex**: Minimal Python CLI slices, test hardening, Git edge-case audits,
  and keeping `factory/` strictly stdlib + Git.
- **OpenCode v2 (Code Mode + `subagent_depth: 10`)**: Large-input REPL
  investigations, independent paired builds, OpenCode Desktop plugin extensions,
  and visual review tooling.
- **Human Owner**: Owns `.factory/` tradeoffs, approves design changes affecting
  interfaces/auth/data, reproduces or dismisses reviewer findings, and merges
  approved PRs.

