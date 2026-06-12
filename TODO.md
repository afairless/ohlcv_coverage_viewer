# Implementation Plan: Fix exclusion of symbols with exactly 100% coverage

**Plan source:** `docs/research/coverage-100pct-exclusion-fix-plan.md`

## Summary

Several plots use axis ranges `[0, 1]` which clip data points or bar edges whose coverage_rate = 1.0. Fix by extending axis ranges to `[0, 1.05]` (or `[-0.05, 1.05]` where negative pad is used), and fix the CoverageHistogram's `xbins.end` workaround plus its click handler comparison.

## Steps

### Step 0 — Create feature branch
- Create branch `agent/coverage-100pct-exclusion-fix` to isolate the work.

### Step 1 — CoverageHistogram.tsx (3 interdependent fixes)
**File:** `client/src/components/plots/CoverageHistogram.tsx`

Three changes in one atomic edit (they must land together):
- **1a:** xaxis `range: [0, 1]` → `range: [0, 1.05]`
- **1b:** onClick expression `r.coverage_rate < hi` → `r.coverage_rate <= hi`
- **1c:** xbins `end: 1.0001` → `end: 1.05` (not 1.0 — Plotly bins are half-open `[start, end)`, so `end: 1.0` would drop 100% symbols from the histogram entirely)

**Test:** No test asserts these specific values directly. Verify lint + tsc + existing tests pass.

### Step 2 — ScanCoverageScatter.tsx
**File:** `client/src/components/plots/ScanCoverageScatter.tsx` (line 72)

- yaxis `range: [0, 1]` → `range: [0, 1.05]`

### Step 3 — RollingCoverage.tsx
**File:** `client/src/components/plots/RollingCoverage.tsx` (line 41)

- yaxis `range: [0, 1]` → `range: [0, 1.05]`

### Step 4 — YearlyCoverageBar.tsx
**File:** `client/src/components/plots/YearlyCoverageBar.tsx` (line 36)

- yaxis `range: [0, 1]` → `range: [0, 1.05]`

### Step 5 — CoverageVsWindowLine.tsx
**File:** `client/src/components/plots/CoverageVsWindowLine.tsx` (line 55)

- yaxis `range: [0, 1]` → `range: [0, 1.05]`

### Step 6 — ScanIntervalBar.tsx + test update
- **File:** `client/src/components/plots/ScanIntervalBar.tsx` (line 80)
  - yaxis `range: [-0.05, 1]` → `range: [-0.05, 1.05]`
- **File:** `client/tests/components/ScanIntervalBar.test.tsx` (line 140)
  - Assertion `toEqual([-0.05, 1])` → `toEqual([-0.05, 1.05])`

## Per-Step Workflow

For each step above:

1. **Implement** — code change(s) for this step only
2. **Test** — `npm test` (all must pass)
3. **Verify** — lint + type-check (zero warnings/errors)
4. **Review** — `git status`, `git diff`
5. **Commit** — conventional commit message
6. **Stop** — do not start next step until this one is committed

## Commit messages (suggested)

| Step | Type | Subject |
|------|------|---------|
| 1 | `fix` | `Fix(histogram): Extend xaxis range to 1.05, fix xbins.end to 1.05, and update click handler to include 100% coverage` |
| 2 | `fix` | `Fix(scan-scatter): Extend yaxis range to [0, 1.05] for 100% coverage visibility` |
| 3 | `fix` | `Fix(rolling-coverage): Extend yaxis range to [0, 1.05] for 100% coverage visibility` |
| 4 | `fix` | `Fix(yearly-bar): Extend yaxis range to [0, 1.05] for 100% coverage visibility` |
| 5 | `fix` | `Fix(coverage-vs-window): Extend yaxis range to [0, 1.05] for 100% coverage visibility` |
| 6 | `fix` | `Fix(scan-interval-bar): Extend yaxis range to [-0.05, 1.05] and update test` |
