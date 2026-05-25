# Coverage Explorer — Architecture
**Document date:** 2026-05-24  
**Status:** Ready for implementation

Read this document first. It defines the system contract — shared types, API routes, and data sources — that both the backend and frontend depend on. Implementation details live in `BACKEND.md` and `FRONTEND.md`.

---

## 1. Purpose

The Coverage Explorer is an interactive browser-based tool for auditing the completeness of the OHLCV equity price dataset against equity scan history. The upstream pipeline (`manual_gaps/src/check_bad_dates_TI_data.py`) produces pre-computed parquet files for five lookback windows (1w, 2w, 4w, 12w, 24w). This tool reads those files and makes them navigable without re-running any pipeline code.

**Core questions the tool answers:**
- For a given symbol, on which specific dates is price history present or absent within its scan windows?
- Which symbols are best and worst covered, and how does ranking change with window length?
- Are gaps concentrated in specific months/years or spread uniformly?
- For a strategy requiring N weeks of price history per scan, how many symbols are reliably usable?

---

## 2. Scope

### In scope
- Five pre-computed parquet output directories: `manual_gaps/output/{1w,2w,4w,12w,24w}/`
- Four Pipeline 1 tables per window (see Section 4)
- Interactive filtering, selection, and cross-window comparison
- Plot image export via Plotly's built-in toolbar

### Out of scope
- Pipeline 2 outputs (`ohlcv_coverage_by_sym_ym_df`, `ohlcv_coverage_summary_df`)
- Re-running upstream pipelines
- Live data fetching or OHLCV API calls
- Multi-user deployment or authentication
- CSV data export (v1)

### Dataset dimensions (current pipeline run)

| Item | Value |
|------|-------|
| Symbols total | 7,167 |
| Symbols with any OHLCV data | 4,745 |
| Symbols with zero OHLCV data | 2,422 |
| Scan intervals (TI events) | 278,338 |
| Scan date range | 2023-01-06 → 2026-05-22 |
| OHLCV date range | 2022-07-22 → 2026-05-22 |

---

## 3. System Overview

```
┌──────────────────────────┐       HTTP/JSON        ┌─────────────────────────────┐
│   Browser (React app)    │  ◄──────────────────►  │   Node.js / Express server  │
│                          │   GET /api/...          │                             │
│  React + TypeScript      │                         │  @duckdb/node-api           │
│  Plotly.js               │                         │  reads parquet files        │
│  Zustand (filter state)  │                         │  from manual_gaps/output/   │
│  TanStack Query (cache)  │                         │  node-cache (response cache)│
└──────────────────────────┘                         └─────────────────────────────┘
         ▲                                                        ▲
    Vite dev server                                      parquet files on disk
    (port 5173)                                          (manual_gaps/output/)
    proxies /api/* →
    Express (port 3001)
```

**Development:** Two processes run concurrently — Vite (frontend) and Express (backend). Vite proxies all `/api/*` requests to Express, eliminating CORS issues.

**Production:** Build the React app with `vite build`, then serve `client/dist/` as static files from Express on a single port.

---

## 4. Data Sources

All parquet files are written by `manual_gaps/src/check_bad_dates_TI_data.py`. The Express server reads them from `../manual_gaps/output/` relative to the `coverage_explorer/` directory root.

### Per-window tables (five copies, one per window)

**`ohlcv_prop_days_present_df.parquet`** — pre-aggregated coverage summary, one row per symbol.

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | Lowercase ticker |
| `total_dates` | Int64 | Expected trading days across all scan windows |
| `dates_present` | Int64 | Days with OHLCV data |
| `coverage_rate` | Float64 | `dates_present / total_dates` |
| `all_ohlcv_dates_present` | Boolean | True only when coverage = 1.0 |

Row count: 7,167 per window. **Used by `/api/symbol-summary` — do not use the larger date table for this.**

**`ohlcv_present_by_date_df.parquet`** — one row per (symbol, trading day) in the merged scan-history windows.

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | |
| `date` | Date | Trading day |
| `ohlcv_present` | Boolean | True if OHLCV data exists for this day |
| `end_date` | Date | Scan event boundary date |

Row counts: 775K (1w) → 3.8M (24w). Used by `/api/presence`, `/api/gap-stats`, `/api/year-month-coverage`.

**`ohlcv_present_by_scan_df.parquet`** — one row per TI scan interval per symbol.

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | |
| `end_date` | Date | Scan event date |
| `total_dates` | Int64 | Trading days in this interval |
| `dates_present` | Int64 | Days with OHLCV in this interval |
| `all_ohlcv_dates_present` | Boolean | |

Row count: ~278K per window. Used by `/api/scan-intervals` and to compute `scan_count` in `/api/symbol-summary`.

**`ohlcv_with_no_scan_date_match_df.parquet`** — OHLCV data that exists for a symbol but falls outside all its scan windows.

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | |
| `date` | Date | |

Used for the gray outside-window overlay in the timeline (Plot E). Used by `/api/outside-window`.

---

## 5. Shared TypeScript Types

All interfaces live in `shared/types.ts`. Both `server/` and `client/` import from this file. Use the `@shared` path alias (configured in each `tsconfig.json` and `vite.config.ts`) — do not use raw relative paths.

```typescript
// shared/types.ts

export type WindowSize = '1w' | '2w' | '4w' | '12w' | '24w';
export const WINDOWS: WindowSize[] = ['1w', '2w', '4w', '12w', '24w'];

// Returned by /api/symbol-summary
// Derived from ohlcv_prop_days_present_df JOIN ohlcv_present_by_scan_df
export interface SymbolSummaryRow {
  symbol: string;
  total_dates: number;
  dates_present: number;
  coverage_rate: number;
  all_ohlcv_dates_present: boolean;
  scan_count: number;        // number of TI scan intervals for this symbol
}

// Returned by /api/gap-stats
// Derived from ohlcv_present_by_date_df via gaps-and-islands SQL
// Only symbols with at least one missing day appear in this table.
// Symbols with dates_present === 0 will have a single large gap equal to total_dates.
// Join with SymbolSummaryRow on symbol to distinguish "all missing" from "partial gap".
export interface GapStatsRow {
  symbol: string;
  longest_gap: number;       // max consecutive missing trading days
  n_gaps: number;            // number of distinct missing-day runs
  mean_gap_length: number;
}

// Returned by /api/presence
export interface PresenceRow {
  symbol: string;
  date: string;              // 'YYYY-MM-DD'
  ohlcv_present: boolean;
  end_date: string;          // 'YYYY-MM-DD' — scan window boundary
}

// Returned by /api/scan-intervals
export interface ScanIntervalRow {
  symbol: string;
  end_date: string;          // 'YYYY-MM-DD'
  total_dates: number;
  dates_present: number;
  all_ohlcv_dates_present: boolean;
}

// Returned by /api/outside-window
export interface OutsideWindowRow {
  symbol: string;
  date: string;              // 'YYYY-MM-DD'
}

// Returned by /api/year-month-coverage
export interface YearMonthCoverageRow {
  year_month: string;        // 'YYYY-MM'
  coverage_rate: number;     // aggregate across all symbols
}

// Returned by /api/categories
export interface SymbolCategory {
  symbol: string;
  category: string;
}

// Derived client-side by useGlobalStats; never sent over the API
export interface GlobalStats {
  window: WindowSize;
  symbolsShown: number;
  symbolsTotal: number;
  meanCoverage: number;
  medianCoverage: number;
  zeroCount: number;
  fullCount: number;
  expectedDays: number;
  daysPresent: number;
  meanLongestGap: number;
  medianLongestGap: number;
  pctSymbolsAboveGapThreshold1: number;  // threshold from filterStore.gapThreshold1
  pctSymbolsAboveGapThreshold2: number;  // threshold from filterStore.gapThreshold2
}
```

---

## 6. API Contract

All endpoints are served under `/api`. The frontend proxy routes `/api/*` from Vite port 5173 to Express port 3001.

| Method | Route | Query params | Response type | Cached |
|--------|-------|-------------|---------------|--------|
| GET | `/api/symbol-summary` | `window` | `SymbolSummaryRow[]` | Yes |
| GET | `/api/gap-stats` | `window` | `GapStatsRow[]` | Yes |
| GET | `/api/year-month-coverage` | `window` | `YearMonthCoverageRow[]` | Yes |
| GET | `/api/presence` | `window`, `symbols` (CSV, required) | `PresenceRow[]` | No |
| GET | `/api/scan-intervals` | `window`, `symbols` (CSV, optional) | `ScanIntervalRow[]` | No |
| GET | `/api/outside-window` | `window`, `symbols` (CSV, optional) | `OutsideWindowRow[]` | No |
| GET | `/api/categories` | — | `SymbolCategory[]` | Yes |

**Parameter rules:**
- `window` is required on all windowed endpoints; valid values are `'1w' | '2w' | '4w' | '12w' | '24w'`; returns 400 if missing or invalid.
- `symbols` is a comma-separated lowercase ticker list. When **required**, an empty or absent value returns 400. When **optional** (scan-intervals, outside-window), omitting it returns data for all symbols in the window.
- All dates in responses are serialized as `'YYYY-MM-DD'` strings.
- Cached endpoints are computed once per server lifetime (TTL = 0 in node-cache).

---

## 7. Repository Layout

```
coverage_explorer/
├── ARCHITECTURE.md             ← this document — types, API, data sources
├── BACKEND.md                  ← Express, DuckDB, SQL, backend tests
├── FRONTEND.md                 ← React, Plotly, hooks, frontend tests
├── package.json                ← npm workspace root
├── playwright.config.ts        ← E2E test config
├── shared/
│   └── types.ts                ← Section 5 above
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── src/
│   │   ├── index.ts
│   │   ├── db.ts
│   │   ├── cache.ts
│   │   ├── routes/
│   │   │   ├── coverage.ts
│   │   │   ├── gaps.ts
│   │   │   ├── presence.ts
│   │   │   └── categories.ts
│   │   └── queries/
│   │       ├── symbolSummary.ts
│   │       ├── gapStats.ts
│   │       ├── presenceData.ts
│   │       ├── scanIntervals.ts
│   │       ├── outsideWindow.ts
│   │       ├── yearMonthCoverage.ts
│   │       └── categories.ts
│   └── tests/
│       ├── fixtures/
│       │   ├── generate.ts
│       │   └── *.parquet
│       ├── queries/
│       │   ├── symbolSummary.test.ts
│       │   ├── gapStats.test.ts
│       │   ├── presenceData.test.ts
│       │   └── yearMonthCoverage.test.ts
│       └── routes/
│           ├── coverage.test.ts
│           ├── gaps.test.ts
│           └── categories.test.ts
├── client/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── vite.config.ts
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── api/
│   │   │   └── client.ts
│   │   ├── store/
│   │   │   └── filterStore.ts
│   │   ├── hooks/
│   │   │   ├── useSymbolSummary.ts
│   │   │   ├── useGapStats.ts
│   │   │   ├── usePresenceData.ts
│   │   │   ├── useScanIntervals.ts
│   │   │   ├── useOutsideWindow.ts
│   │   │   ├── useYearMonthCoverage.ts
│   │   │   ├── useCategories.ts
│   │   │   └── useGlobalStats.ts
│   │   └── components/
│   │       ├── layout/
│   │       │   ├── Sidebar.tsx
│   │       │   ├── GlobalStats.tsx
│   │       │   └── TabLayout.tsx
│   │       ├── tabs/
│   │       │   ├── OverviewTab.tsx
│   │       │   ├── SymbolTab.tsx
│   │       │   ├── ScanTab.tsx
│   │       │   └── WindowTab.tsx
│   │       └── plots/
│   │           ├── CoverageHistogram.tsx     ← Plot A
│   │           ├── CoverageBandDonut.tsx     ← Plot B
│   │           ├── YearMonthHeatmap.tsx      ← Plot C
│   │           ├── SymbolRankBar.tsx         ← Plot D
│   │           ├── GapHistogram.tsx          ← Plot O / H
│   │           ├── PresenceTimeline.tsx      ← Plot E
│   │           ├── ScanIntervalBar.tsx       ← Plot F
│   │           ├── MultiSymbolHeatmap.tsx    ← Plot G
│   │           ├── ScanCoverageScatter.tsx   ← Plot I
│   │           ├── RollingCoverage.tsx       ← Plot J
│   │           ├── YearlyCoverageBar.tsx     ← Plot K
│   │           ├── WindowComparisonBar.tsx   ← Plot L
│   │           ├── CoverageVsWindowLine.tsx  ← Plot M
│   │           └── CrossWindowHeatmap.tsx    ← Plot N
│   └── tests/
│       ├── setup.ts
│       ├── mswServer.ts
│       ├── handlers.ts
│       ├── components/
│       │   ├── GlobalStats.test.tsx
│       │   ├── PresenceTimeline.test.tsx
│       │   └── Sidebar.test.tsx
│       └── hooks/
│           ├── useSymbolSummary.test.ts
│           └── useGapStats.test.ts
├── tests/
│   └── e2e/
│       └── app.spec.ts
├── symbol_categories.csv
└── docs/
    └── research/
        └── browser-only-vs-nodejs-backend-testing.md
```

---

## 8. npm Workspace Setup

```json
// package.json (root)
{
  "name": "coverage-explorer",
  "private": true,
  "workspaces": ["server", "client"],
  "scripts": {
    "dev":      "concurrently \"npm run dev -w server\" \"npm run dev -w client\"",
    "test":     "npm run test -w server && npm run test -w client",
    "test:e2e": "playwright test",
    "build":    "npm run build -w client"
  },
  "devDependencies": {
    "@playwright/test": "^1.45.0",
    "concurrently": "^8.0.0"
  }
}
```

`shared/` is not a workspace package — it is a plain directory imported via the `@shared` path alias defined in each `tsconfig.json`. Both workspace `tsconfig.json` files must include `"../shared/**/*"` in their `include` array.

```bash
npm install       # installs all workspace dependencies
npm run dev       # starts Express :3001 and Vite :5173
npm run test      # backend then frontend unit tests
npm run test:e2e  # Playwright (requires both servers running)
```

---

## 9. Testing Overview

| Layer | Location | Runner | Key libraries |
|-------|----------|--------|--------------|
| SQL query tests | `server/tests/queries/` | Vitest (Node.js) | `@duckdb/node-api`, fixture parquets |
| HTTP route tests | `server/tests/routes/` | Vitest (Node.js) | `supertest` |
| Component/hook tests | `client/tests/` | Vitest (jsdom) | `@testing-library/react`, `msw` |
| E2E tests | `tests/e2e/` | Playwright | `@playwright/test` |

See `BACKEND.md` for Layers 1–2. See `FRONTEND.md` for Layers 3–4.
