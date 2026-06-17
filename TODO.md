# Plot J — Selective Sector Drill-Down Implementation

> Builds on the working `agent/plot-j-sector-drilldown` branch (155 tests passing). See `docs/research/plot-j-selective-drilldown.md` for the full design doc.

## Step 1 — Trace-building logic: hide non-expanded sectors + memoization

**Files:** `client/src/components/plots/RollingCoverage.tsx`

### Changes

1. **Trace-building loop (the `else` branch):** When `expandedSectors.size > 0` and a sector is **not** in `expandedSectors`, skip it entirely (do NOT push its aggregate trace). When `expandedSectors.size === 0`, push all sector aggregate traces as before (default view unchanged).

2. **Add `useMemo` for `rollingCoverageBySubSectors` dedup:** Pre-compute sub-groups for all expanded sectors into a `Map<string, MonthlyCoverageGroup[]>`. Use `[...expandedSectors].sort().join(",")` as the dependency for value-based comparison. Add `eslint-disable-next-line react-hooks/exhaustive-deps` comment. Use this cache in the trace-building loop instead of calling `rollingCoverageBySubSectors` inline.

3. **Add `useMemo` for `buildNameToSectorMap`:** Wrap the existing `buildNameToSectorMap(cats)` call in `useMemo` keyed on `cats`.

4. **No-sub-sector fallback:** Keep the existing rendering-path fallback (show aggregate trace when `subGroups.length === 0`). No handler-level change needed.

### Tests updated

| Test file | Test | Change |
|---|---|---|
| `RollingCoverage.test.tsx` | `legend click expands a sector (trace count increases)` | After Manufacturing click → 2 traces (Mfg sub-sector + universe). Finance is **hidden**. |
| `RollingCoverage.test.tsx` | `legend click collapses a sub-sector (trace count returns to default)` | After collapse → 3 traces. Unchanged outcome but now tests hide/show behavior. |

## Step 2 — "Show all sectors" button + dynamic subtitle + remaining tests

**Files:** `client/src/components/plots/RollingCoverage.tsx`, `client/tests/components/RollingCoverage.test.tsx`

### Changes in RollingCoverage.tsx

1. **"Show all sectors" button:** Render a `<button>` above the `<Plot>` component inside `data-testid="plot-j"`. Visible only when `expandedSectors.size > 0`. Outer `<div>` gets `display: flex; flex-direction: column;`. Button has `aria-label="Show all sectors"` and 8px bottom margin. Click handler sets `expandedSectors` to empty `Set`.

2. **Subtitle text:** Dynamic based on `expandedSectors.size`:
   - **Default:** `"Click a sector in the legend to expand its sub-sectors; click again to collapse"`
   - **Active:** `"Showing sub-sectors: [sector1], [sector2], [sector3]…"` (truncate to 3 names with "…")

3. **Margin adjustment:** Increase `margin.t` from 70 to **95** to accommodate longer subtitle. Set `title.automargin: true`.

### New tests

| Test | What it verifies |
|---|---|
| `clicking one sector hides other sectors` | Click Manufacturing → only Mfg sub-sector + universe (2 traces). Finance NOT present. |
| `clicking two sectors shows sub-sectors for both` | Click Mfg then Finance → 3 sub-sector + universe = 4 traces. |
| `clicking an active sector removes it` | Activate Mfg+Finance → click Mfg → only Finance sub-sectors + universe. |
| `deselecting last sector returns to default view` | Activate Mfg → click Mfg → all sectors restored (3 traces). |
| `"Show all sectors" button is visible when sectors are active` | Button present after expanding a sector. |
| `"Show all sectors" button is hidden in default view` | Button absent in default view. |
| `"Show all sectors" button is hidden during loading` | Button absent during loading state. |
| `"Show all sectors" button resets to default` | Click button → all sector aggregates restored (3 traces). |
| `"Show all sectors" button hides after reset` | After button click → button disappears. |
| `subtitle shows active sector names when expanded` | Subtitle contains "Showing sub-sectors" + sector name. |
| `subtitle reverts to default hint after button click` | After reset → subtitle contains "click again to collapse". |
| `universe click still no-op when other sectors active` | Universe click → trace count unchanged. |

## Step 3 — Verify everything

- Run `npm run test` (all tests must pass)
- Run TypeScript type-check: `npx tsc --noEmit` in `client/`
- Run linter: `cd client && npx eslint src/ tests/`
- Manual review of `git diff` for correctness
- Browser verification if feasible

## Implementation workflow

Each step follows the per-step loop from `incremental-development` skill:

```
Implement → Test → Verify (lint + type-check) → Review (git status/diff) → Commit
```

Commit messages follow conventional-commit format (`feat:`, `test:`, etc.).
