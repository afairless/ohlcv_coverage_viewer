# Documentation Update Plan

This plan brings `ARCHITECTURE.md`, `BACKEND.md`, `FRONTEND.md`, and `AGENTS.md` into alignment with the actual codebase as of 2026-06-11.

## Commit 1 — ARCHITECTURE.md: repo layout, API contract, types

**Files:** `ARCHITECTURE.md`

Changes:

1. **§7 Repo layout** — Add missing files and directories:
   - `client/src/components/Plot.tsx` (react-plotly.js re-export wrapper)
   - Rename `CoverageBandDonut.tsx` → `CoverageBandTreemap.tsx`
   - `server/tests/cache.test.ts`, `db.test.ts`, `smoke.test.ts`
   - `client/tests/smoke.test.tsx`
   - `client/tests/utils/` (6 files: gaps, timeline, heatmap, coverageByMonth, coverageGradient, windowConfig)
   - `client/tests/store/filterStore.test.ts`
   - `client/tests/api/client.test.ts`
   - `client/tests/components/ScanIntervalBar.test.tsx`
   - `client/tests/hooks/useActiveSymbol.test.ts`

2. **§6 API Contract table** — Add missing route variants:
   - `GET /api/presence` (symbols as query param, required)
   - `GET /api/scan-intervals` (symbols as optional query param)
   - `GET /api/outside-window` (symbols as optional query param)
   - `POST /api/year-month-coverage` (symbols in JSON body, optional)

   Document that POST variants accept symbols in JSON body, GET variants accept them as query param; POST is preferred when the symbol list may exceed URL header limits.

3. **§5 shared types** — Verify `SymbolCategory` has `sector`/`sub_sector` fields (not `category`). Verify `scan_count_no_gaps` is documented on `SymbolSummaryRow`. No changes needed — already correct.

---

## Commit 2 — BACKEND.md: missing routes, query signatures, test files

**Files:** `BACKEND.md`

Changes:

1. **§6 Routes — presence.ts** — Add documented examples for GET variants:
   - `GET /api/presence?pre=24w&post=null&symbols=spy,qqq`
   - `GET /api/scan-intervals?pre=24w&post=null` (all symbols)
   - `GET /api/outside-window?pre=24w&post=null&symbols=spy`

2. **§6 Routes — coverage.ts** — Add `POST /api/year-month-coverage` route documentation (symbol-filtered, not cached).

3. **§5 Query functions** — Normalize parameter names:
   - `querySymbolSummary`: change `parquetOverride` → `override?: SymbolSummaryOverride` in code samples.
   - `queryGapStats`: same change.
   - `queryPresenceData`: change signature to `queryPresenceData(config, symbols[], override?)`.

4. **§8 Testing** — Add missing test files:
   - `server/tests/cache.test.ts` (cached() key independence, cache-hit)
   - `server/tests/db.test.ts` (query, prePath, postPath, categoriesParquetPath)
   - `server/tests/smoke.test.ts` (health endpoint)

---

## Commit 3 — FRONTEND.md: dependencies, filterStore, sidebar, plots, api client

**Files:** `FRONTEND.md`

Changes:

1. **§1 Dependencies** — Add `rc-slider`, `buffer`, `@testing-library/jest-dom`, `@types/plotly.js`, `preview` script.

2. **§5 filterStore.ts** — Add:
   - `SymbolSortColumn` type (12 column names)
   - `SymbolSortSpec` interface (`{ column, direction }`)
   - `toggleSymbolSort: (column: SymbolSortColumn) => void` action
   - Export `DEFAULTS` from the store module
   - Note that `scanIntervalsRange` default is `[0, Number.POSITIVE_INFINITY]`

3. **§7 Application Layout** — Rewrite sidebar diagram/description to match actual implementation:
   - `rc-slider` range sliders (not native `<input type="range">`)
   - Sector tree: expandable sector headers with sub-sector checkboxes, "Select all" checkbox, "Clear" button
   - "Select Random" button with N input (1–50)
   - Coverage range slider, scan intervals range slider
   - Remove outdated native-range-slider description

4. **§8.1 Plot B** — Replace `CoverageBandDonut` with `CoverageBandTreemap`:
   - `type: 'treemap'` (not `type: 'pie'`)
   - Labels + values + percentage text in cells
   - `onClick` sets `coverageRange` from clicked cell's band
   - Color by `gradientColor()` from `coverageGradient.ts` (red→yellow→green)

5. **§8.4 Comparison Table** — Update to match actual `WindowTab.tsx`:
   - Remove longest-gap mode toggle (was planned, not implemented)
   - Remove color-scale per-cell backgrounds
   - Document the actual table: coverage % top row, `dates_present / total_dates` sub-row per cell
   - Keep the symbol column + 5 pre-window columns

6. **§4 api/client.ts** — Add `yearMonthCoverage` POST signature to the doc code samples (already accepts optional `symbols`).

7. **§11 Testing** — Update MSW handler fixtures and add missing test files.

---

## Commit 4 — AGENTS.md: minor cache caveat

**Files:** `AGENTS.md`

Changes:

1. In the **Caching** section, add a note: `POST /api/year-month-coverage` (symbol-filtered) is **explicitly not cached** per-request (TanStack Query memoizes by query key on the client).

---

## Commit 5 — ARCHITECTURE.md: document date bump

**Files:** `ARCHITECTURE.md`, `BACKEND.md`, `FRONTEND.md`

Update the "Document date:" header in each file from `2026-06-04` to `2026-06-11`.
