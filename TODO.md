# Rug Plot for Plot F — Implementation Plan

Add a simulated rug trace (scatter markers at y=-0.03) to the ScanIntervalBar
component (Plot F) so that zero-coverage scan dates are visible as tick marks
below the bar chart.

**Spec:** `docs/research/plot-f-rug.md`

**Branch:** `agent/plot-f-rug` (create before starting Step 1)

## Prerequisites

Before starting Step 1, run:

```bash
git checkout -b agent/plot-f-rug
```

## Commits

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `feat(plot-f): Add rug scatter trace to ScanIntervalBar` | Rug trace on bar chart | `client/src/components/plots/ScanIntervalBar.tsx` — add scatter trace at y=-0.03, extend yaxis range to [-0.05, 1] | run existing test suite (regression) |
| 2 | `test(plot-f): Add ScanIntervalBar component tests` | Component test file | `client/tests/components/ScanIntervalBar.test.tsx` — 6 test cases covering rug presence, config, click behavior, empty/loading states | unit |

### Step 1 — Add rug trace

**Files to change:** `client/src/components/plots/ScanIntervalBar.tsx`

Changes:
1. After the bar trace in the `data` array, add a scatter trace:
   - `type: 'scatter'`
   - `mode: 'markers'`
   - `x: rows.map((r) => r.end_date)` — same x values as bars
   - `y: rows.map(() => -0.03)` — constant y slightly below zero
   - `marker: { symbol: 'line-ns', size: 8, color: '#333' }`
   - `hovertemplate: 'Scan ending %{x}<extra></extra>'`
   - `showlegend: false`
2. Extend `yaxis.range` from `[0, 1]` to `[-0.05, 1]`.

**Test:** `npm run test` — all existing tests must pass. No new test file yet.

### Step 2 — Add component tests

**Files to create:** `client/tests/components/ScanIntervalBar.test.tsx`

Uses the approach from `docs/research/plot-f-rug.md` §Testing:
- Override the global `react-plotly.js` mock (from `setup.ts`) in this test file
  to capture `data` and `layout` props from the rendered `<Plot>` component.
- Use a `Wrapper` component with `QueryClientProvider` and `QueryClient` with
  `retry: false`.
- Call `useFilterStore.getState().resetAll()` in `beforeEach`.

**Test scenarios** (6 tests):

| # | Test name | What it asserts |
|---|---|---|
| 1 | `renders rug trace alongside bar trace` | `data` array has 2 elements: bar + scatter |
| 2 | `rug trace has correct configuration` | scatter type, mode, symbol, y=-0.03, showlegend=false |
| 3 | `yaxis range is extended to include rug` | `layout.yaxis.range` is `[-0.05, 1]` |
| 4 | `renders empty state when no active symbol` | Shows "Select a symbol to see scan intervals.", no plot |
| 5 | `renders loading state when data is undefined` | Shows "Loading...", no plot |
| 6 | `click on rug tick sets dateRange` | `setDateRange` is called with the scan's end_date |

**Fixture:** Use the `scanIntervalFixture` from the spec (3 rows: spy with
coverage rates ~98%, 0%, 50%).

**Test:** `npm run test -w client` — all tests pass.

## Per-step workflow (from incremental-development skill)

For each step, execute this loop before moving to the next:

```
┌─────────────────────────────────────────────────────────┐
│  1. Implement  ──  code and tests for this step only    │
│  2. Test       ──  run tests, fix failures, re-run      │
│  3. Verify     ──  lint, type-check, no warnings        │
│  4. Review     ──  git status, git diff                 │
│  5. Commit     ──  conventional message, confirm        │
│  6. ⚠️ STOP    ──  do NOT start next step yet           │
└─────────────────────────────────────────────────────────┘
```