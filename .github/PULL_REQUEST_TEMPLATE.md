## Summary

- **Slice**: `factory/` | `plugins/hunmar-desktop/` | `src/` | `docs/`
- **Goal**: What observable problem does this PR solve and why is it reversible?
- **Base commit**: `<base-sha>`

## Verification Evidence

- [ ] `python -B -m unittest discover -s tests -v` passed
- [ ] `python -B examples/queue/mutations.py` caught 5/5 regressions
- [ ] If workbench/plugin files changed: `npm run lint`, `npm run build`, and `npx tsx --test src/lib/factoryLogic.test.ts` passed
- [ ] If OpenCode profile changed: `python -B scripts/smoke_opencode.py` verified (or noted why skipped)

## Blind Review & Findings

- Reviewer findings reproduced: none / list with fixes
- Dismissed findings (with non-reproduction evidence): none / list

## Trust & Protected Paths

- [ ] Does not commit run directories, generated patches, `.jsonl` traces, or provider keys
- [ ] Preserves `python -m factory demo` offline with Python stdlib + Git
- [ ] Protected paths (`.factory/`, `.github/workflows/`) untouched unless explicitly approved by the repo owner
- [ ] Human owner reviewed diff and approved merge (no automated landing)
