# Plot F Rug — Fix Invisible `line-ns` Markers

Fix the rug trace's `line-ns` markers in `ScanIntervalBar` (Plot F) by adding
`marker.line` config so the vertical stroke markers are visible below the bar
chart.

**Root cause:** `symbol: 'line-ns'` is a 1D SVG path with no fillable area.
`marker.color` sets SVG `fill` (inert on a line), but `marker.line.color` sets
SVG `stroke` — which was missing. `marker.line.width` was also absent, defaulting
to `0`, so no stroke was applied at all. See `docs/research/plot-f-rug-fix.md`
for full analysis.

**Docs:** `docs/research/plot-f-rug-fix.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `fix(plot-f): Add marker.line config to make rug ticks visible` | Rug marker fix | `client/src/components/plots/ScanIntervalBar.tsx` — add `line: { color: '#333', width: 1.5 }` to rug trace marker; `client/tests/components/ScanIntervalBar.test.tsx` — add `marker.line.color` and `marker.line.width` assertions | unit |

## Step 1 — Add `marker.line` to rug trace and update tests

**Files to change:**

| File | Change |
|------|--------|
| `client/src/components/plots/ScanIntervalBar.tsx` | Expand single-line `marker` object to multi-line with `line: { color: '#333', width: 1.5 }` as a sibling of `symbol`, `size`, `color`. |
| `client/tests/components/ScanIntervalBar.test.tsx` | Insert two assertions after the existing `expect(marker.color).toBe("#333")`: `expect(markerLine.color).toBe("#333")` and `expect(markerLine.width).toBe(1.5)`, before the `yValues` assertions. |

**No other files need changes.** The fix is purely additive config — all existing
edge cases (empty rows, single row, null activeSymbol, undefined data) remain
safe.

## Per-step workflow (from incremental-development skill)

Execute this loop for the step, then stop:

```
┌─────────────────────────────────────────────────────────┐
│  1. Implement  ──  code changes for this step only      │
│  2. Test       ──  `npx vitest run client/tests/components/ScanIntervalBar.test.tsx`  │
│  3. Verify     ──  lint, type-check, no warnings        │
│  4. Review     ──  git status, git diff                 │
│  5. Commit     ──  conventional message, confirm        │
│  6. ⚠️ STOP    ──  do NOT start next step               │
└─────────────────────────────────────────────────────────┘
```
