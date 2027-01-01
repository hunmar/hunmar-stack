# OpenCode Desktop & Visual Workbench

`hunmar-stack` pairs its terminal-only Python CLI with an optional visual layer
for **OpenCode Desktop (v2.2+ / v2.7.0)** so the human operator can review
anonymous patches, inspect test logs, audit blind reviewer findings, and confirm
local landings without reading raw diffs in a tiny terminal.

## Architecture

1. **Core Factory CLI (`factory/`)** — Python 3.11+ stdlib + Git. Remains 100%
   usable offline with zero Node dependencies.
2. **Bridge (`factory/desktop_bridge.py`)** — Stdlib JSON interface over the
   exact same `demo`, `pipeline`, `project`, and `improve` primitives.
   Transient demo runs and skill trials live outside Git in the OS temp folder.
3. **Visual Workbench (`server.ts` + `src/`)** — Local web UI on port `3000`
   that renders side-by-side anonymous A/B diffs, check logs, reviewer findings,
   the SHA-gated landing workflow, `.factory/` decision docs, OpenCode v2 Code
   Mode / `subagent_depth` configuration, and blind skill trials.
4. **OpenCode Desktop Plugin (`plugins/hunmar-desktop/`)** — Uses OpenCode
   Desktop's `./gui-experimental` package export and `gui/plugin.toml` manifest
   to embed the Review Gate and Code Mode inspector directly inside OpenCode
   Desktop panels.

## Installing the Desktop Plugin

Start the local workbench alongside OpenCode Desktop:

```sh
npm install
npm run dev
```

Reference the local plugin package in your user or workspace OpenCode Desktop
configuration (outside protected builder sessions):

```jsonc
{
  "plugins": ["./plugins/hunmar-desktop"]
}
```

Then enable **Hunmar Stack Factory** inside OpenCode Desktop under
**Settings › Extensions › Plugins**.

## Human-Gated Invariant

Neither the OpenCode Desktop plugin nor the visual workbench can auto-approve a
landing. Every landing still requires:

- Both passing owner checks in fresh clones and two distinct reviewer models.
- An explicit written explanation for any reported finding that failed to
  reproduce (or sending the candidate back to the builder).
- Manual entry of the exact 12-character commit SHA (`sha[:12]`) by the human
  operator, followed by a local `--ff-only` merge with zero remote pushes.
