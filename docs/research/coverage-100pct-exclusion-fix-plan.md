# Plan: Fix exclusion of symbols with exactly 100% coverage (coverage_rate = 1.0)

**Date:** 2026-06-12  
**Author:** AI agent  
**Status:** Proposed (not yet implemented)

---

## Problem

Several plots in the Coverage Explorer visually clip symbols whose `coverage_rate` is exactly `1.0` (100% coverage) because their axis ranges stop at exactly `1.0`, cutting off data points or bar edges flush against the boundary. The most noticeable case is **Plot A** (CoverageHistogram), where the x-axis range stops at `1.0` — this truncates the right edge of the last histogram bin.

---

## Root causes

1. **Plotly axis ranges set to exactly `[0, 1]`** — data points at `y=1.0` or bars whose right edge extends to the axis boundary are partially clipped.
2. **Strict inequality `< hi` in the histogram click handler** — the handler on line 36 uses `r.coverage_rate < hi`. Currently `xbins.end = 1.0001` (line 14) creates a 21st bin `[1.0, 1.0001)` whose `hi = 1.05`, so the `< hi` check actually *includes* 100% symbols for that bin. **However**, the `1.0001` value is a workaround compensating for the clipped axis — once the axis range is extended, `xbins.end` should be cleaned up to `1.0`, and *then* the `< hi` check on the last 20th bin (`[0.95, 1.0)`, `hi = 1.0`) would correctly exclude 100% symbols without the workaround.

---

## Affected locations

### Bug 1: Plot A (CoverageHistogram.tsx) — three fixes (two required, one companion)

| # | File | Line(s) | Issue | Fix |
|---|------|---------|-------|-----|
| 1a | `client/src/components/plots/CoverageHistogram.tsx` | 23 | xaxis `range: [0, 1]` clips last histogram bar (xbins end at 1.0001 but axis stops at 1.0) | Extend range to `[0, 1.05]` |
| 1b | `client/src/components/plots/CoverageHistogram.tsx` | 36 | onClick handler: `r.coverage_rate < hi` — currently harmless because `xbins.end = 1.0001` makes the last bin's `hi = 1.05`, but after Fix 1c (reverting `xbins.end` to `1.0`) the last bin's `hi` becomes `1.0`, which would exclude 100% symbols | Change `< hi` to `<= hi` |
| 1c | `client/src/components/plots/CoverageHistogram.tsx` | 14 | `xbins.end = 1.0001` — a workaround that created an extra 21st bin `[1.0, 1.0001)` to compensate for the clipped axis. The `1.0001` end means coverage_rate = 1.0 is captured in the 21st bin. With the axis extended to `1.05` (Fix 1a), clean this up to `1.05` so the bins are evenly sized: `xbins: { start: 0, end: 1.05, size: 0.05 }`. The 21st bin becomes `[1.0, 1.05)`, still catching 100% symbols, and visually matches the axis range. | Set `xbins.end` to `1.05` instead of `1.0` (reverting to `1.0` would drop 100% symbols — Plotly bins are half-open `[start, end)` so `1.0` falls in no bin) |

> **Why all three must ship together?** Extending the axis (1a) provides visual breathing room. Cleaning up `1.0001` to `1.05` (1c) creates evenly sized bins where the last bin `[1.0, 1.05)` captures 100% symbols and the axis pad matches it. The click handler computes `hi = 1.05` for that bin, and `<= hi` (Fix 1b) ensures `r.coverage_rate = 1.0` is selected. All three are interdependent.

### Bug 2: Visual clipping on plots with yaxis range [0, 1]

| # | File | Line | Axis | Fix |
|---|------|------|------|-----|
| 2 | `client/src/components/plots/SymbolEventCoverageScatter.tsx` | 72 | yaxis `[0, 1]` | Change to `[0, 1.05]` |
| 3 | `client/src/components/plots/RollingCoverage.tsx` | 41 | yaxis `[0, 1]` | Change to `[0, 1.05]` |
| 4 | `client/src/components/plots/YearlyCoverageBar.tsx` | 36 | yaxis `[0, 1]` | Change to `[0, 1.05]` |
| 5 | `client/src/components/plots/CoverageVsWindowLine.tsx` | 55 | yaxis `[0, 1]` | Change to `[0, 1.05]` |

### Bug 3: Plot F upper bound

| # | File | Line | Axis | Fix |
|---|------|------|------|-----|
| 6 | `client/src/components/plots/SymbolEventIntervalBar.tsx` | 80 | yaxis `[-0.05, 1]` | Change to `[-0.05, 1.05]` |

---

## Not affected (already correct)

| Location | Why it's fine |
|----------|---------------|
| Sidebar filter: `r.coverage_rate > coverageRange[1]` | Strict `>` means `1 > 1` is `false` — not excluded. Default `coverageRange[1] = 1`. |
| `useGlobalStats.ts` filter | Same strict `>`, same logic. |
| `OverviewTab.tsx` filter | Same strict `>`, same logic. |
| CoverageBandTreemap (Plot B) bands | `75–<100%` band has upper bound `0.9999`; `100%` band is `[1, 1]`. Correct. |
| CrossWindowHeatmap (Plot N) bands | Same band definitions as treemap. Correct. |
| Sidebar quick-filter buttons | Buttons use bounds like `0.9999` for "Non-Full" / "High, Partial" — these intentionally exclude 1.0. "Non-Zero" uses `[0.0001, 1]` which includes 1.0. Correct. |
| CoverageBandTreemap `inBand()` | Uses `<= hi` comparison, so `0.9999` is inclusive and doesn't include 1.0. Correct. |
| YearMonthHeatmap (Plot C) | Uses `zmax: 1` on colorscale — inclusive. No axis range to pad. |
| PresenceTimeline (Plot E) | Uses `zmax: 1` on heatmap colorscale — inclusive. |

---

## Test changes required

After applying the fixes, update any test assertions that reference the old axis ranges:

| Test file | Current assertion | New assertion |
|-----------|-------------------|---------------|
| `client/tests/components/SymbolEventIntervalBar.test.tsx:140` | `expect(yaxis.range).toEqual([-0.05, 1])` | `expect(yaxis.range).toEqual([-0.05, 1.05])` |

No other test assertions depend on these specific `range` values (the remaining plots under test don't assert their axis ranges explicitly).

---

## Implementation order

1. **CoverageHistogram.tsx** — Fix 1a (xaxis range) + Fix 1c (xbins.end → 1.05) + Fix 1b (onClick `<= hi`)
2. **SymbolEventCoverageScatter.tsx** — Fix 2
3. **RollingCoverage.tsx** — Fix 3
4. **YearlyCoverageBar.tsx** — Fix 4
5. **CoverageVsWindowLine.tsx** — Fix 5
6. **SymbolEventIntervalBar.tsx** — Fix 6 + update test assertion

Step 1 combines three tightly coupled edits in one file (they must be applied atomically — `end: 1.0` would drop 100% symbols entirely since Plotly bins are half-open). Steps 2–6 are independent and can be done in any order.