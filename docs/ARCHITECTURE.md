# Coverage Explorer — Architecture

**Document date:** 2026-06-11  
**Status:** Current

Read this document first. It defines the system contract — shared types, API routes, and data sources — that both the backend and frontend depend on. Implementation details live in `BACKEND.md` and `FRONTEND.md`.

---

## 1. Purpose

The Coverage Explorer is an interactive browser-based tool for auditing the completeness of the OHLCV equity price dataset against equity scan history. An upstream data pipeline produces pre-computed parquet files for pre-SymbolEvent and post-SymbolEvent offset windows. This tool reads those files (from directories configured in `server.config.json`) and makes them navigable without re-running any pipeline code.

**Core questions the tool answers:**

- For a given symbol, on which specific dates is price history present or absent within its Symbol Event windows?
- Which symbols are best and worst covered, and how does ranking change with window length?
- Are gaps concentrated in specific months/years or spread uniformly?
- For a strategy requiring N weeks of price history per Symbol Event, how many symbols are reliably usable?

---

## 2. Scope

### In scope

- Ten pre-computed parquet output directories (five pre-SymbolEvent, five post-SymbolEvent):
  - Pre-SymbolEvent: `offset_-1w/`, `offset_-2w/`, `offset_-4w/`, `offset_-12w/`, `offset_-24w/`
  - Post-SymbolEvent: `offset_1d/`, `offset_2d/`, `offset_3d/`, `offset_1w/`, `offset_2w/`
- A _pre-SymbolEvent offset_ covers the lookback window before each Symbol Event date; a _post-SymbolEvent offset_ covers the forward window from each Symbol Event date. Exact interval definitions live with the Python pipeline.
- The user selects a pre-SymbolEvent offset, a post-SymbolEvent offset, or both. When both are selected the two windows are merged into a single coverage metric (summed total_dates and dates_present).
- Four Pipeline 1 tables per offset directory (see Section 4)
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
| Symbol Events (TI events) | 278,338 |
| Symbol Event date range | 2023-01-06 → 2026-05-22 |
| OHLCV date range | 2022-07-22 → 2026-05-22 |

---

## 3. System Overview

```
┌──────────────────────────┐       HTTP/JSON        ┌─────────────────────────────┐
│   Browser (React app)    │  ◄──────────────────►  │   Node.js / Express server  │
│                          │   GET /api/...          │                             │
│  React + TypeScript      │                         │  @duckdb/node-api           │
│  Plotly.js               │                         │  reads parquet files        │
│  Zustand (filter state)  │                         │  from server.config.json paths   │
│  TanStack Query (cache)  │                         │  node-cache (response cache)│
└──────────────────────────┘                         └─────────────────────────────┘
         ▲                                                        ▲
    Vite dev server                                      parquet files on disk
    (port 5173)                                          (server.config.json ohlcvGapOutputDir)
    proxies /api/* →
    Express (port 3001)
```

**Development:** Two processes run concurrently — Vite (frontend) and Express (backend). Vite proxies all `/api/*` requests to Express, eliminating CORS issues.

**Production:** Build the React app with `vite build`, then serve `client/dist/` as static files from Express on a single port.

---

## 4. Data Sources

All parquet files are produced by an upstream data pipeline. The Express server reads them from paths configured in `server.config.json` (at the project root). The relevant config keys are:

| Key | Purpose |
|-----|---------|
| `ohlcvGapOutputDir` | Directory path, array, or parent directory for per-offset parquet tables |
| `categoriesParquet` | Path to the industry/sector classification parquet table |
| `demoDataDir` | (Optional) Demo data directory; defaults to `"demo-data"` |
| `host` | Express listen host (default `"127.0.0.1"`) |
| `port` | Express listen port (default `3001`) |
| `clientDistDir` | Production static build directory (default `"client/dist"`) |

**Multi-dataset support / parent auto-discovery:** `ohlcvGapOutputDir` accepts a single path, an **array of paths**, or a **parent directory**. Each entry is auto-detected: a directory that directly contains `offset_*` subdirectories is a scan directory and becomes a single dataset (existing behavior); any other directory is treated as a parent whose immediate children that directly contain `offset_*` subdirectories each become a dataset (one level only, sorted by name for determinism). The directory base name becomes the dataset identifier, shown in a header dropdown on the frontend. Pointing at the shared parent means new pipeline runs appear as new datasets on the next server restart, with no config edits. Example (parent form — current `server.config.json`):

```json
{
  "ohlcvGapOutputDir": "../../trades_plots_data/OHLCV_gaps/"
}
```

Backward compatible: the old single-scan-dir and explicit array forms keep working unchanged (each entry auto-detects as one dataset).

All paths in the config file are relative to the project root (`ohlcv_missing_viz/`). The `prePath()` and `postPath()` helpers in `server/src/db.ts` resolve against the active dataset's directory; `categoriesParquetPath` resolves against `categoriesParquet`. See `server/src/config.ts` for the loader implementation.

### Dataset helpers

- `getDatasetPaths()` — returns `{ name: string; path: string }[]` of validated, deduplicated datasets.
- `getDatasetDir(name)` — returns the resolved path for a named dataset, or `null`.
- `parseDataset(q)` — validates a query param against known dataset names.

See `server/src/config.ts` and `server/src/datasetUtils.ts`.

### Per-offset tables (ten directories, four tables each)

**`ohlcv_prop_days_present_df.parquet`** — pre-aggregated coverage summary, one row per symbol.

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | Lowercase ticker |
| `count` | UInteger | Expected trading days across all Symbol Event windows |
| `sum` | UInteger | Days with OHLCV data |
| `prop` | Double | `sum / count` (coverage rate) |

> The API renames these columns: `count` → `total_dates`, `sum` → `dates_present`, `prop` → `coverage_rate`. The `all_ohlcv_dates_present` flag is computed in SQL (`prop = 1.0`), not stored in the parquet.

Row count: 7,167 per window. **Used by `/api/symbol-summary` — do not use the larger date table for this.**

**`ohlcv_present_by_date_df.parquet`** — one row per (symbol, trading day) in the merged Symbol Event history windows.

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | |
| `date` | Date | Trading day |
| `ohlcv_present` | Boolean | True if OHLCV data exists for this day |
| `month` | Date | Truncated month for monthly aggregation |
| `download_error` | Boolean | Optional; true when OHLCV fetch failed, present only in pipeline runs that track this |

Row counts: 775K (1w) → 3.8M (24w). Used by `/api/presence`, `/api/gap-stats`, `/api/year-month-coverage`.

**`ohlcv_present_by_scan_df.parquet`** — one row per TI Symbol Event per symbol.

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | |
| `end_date` | Date | Symbol Event date |
| `total_dates` | UInteger | Trading days in this interval |
| `total_dates_ohlcv_present` | UInteger | Days with OHLCV in this interval |
| `all_ohlcv_dates_present` | Boolean | |

Row count: ~278K per window. Used by `/api/symbol-events` and to compute `symbol_event_count` in `/api/symbol-summary`.

**`ohlcv_with_no_scan_date_match_df.parquet`** — OHLCV data that exists for a symbol but falls outside all its scan windows.

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | |
| `date` | Date | |
| `ohlcv_present` | Boolean | True if OHLCV data exists for this day |

Used for the gray outside-window overlay in the timeline (Plot E). Used by `/api/outside-window`.

### 4.1 Demo Data Auto-Fallback

When all directories in `ohlcvGapOutputDir` are missing or empty, the server **automatically falls back** to synthetic demo data. This allows the app to start up and display all features even when real data is absent.

| Scenario | What displays |
|----------|---------------|
| Any entry in `ohlcvGapOutputDir` array has ≥1 offset directory | Real data (first available dataset) |
| All entries missing/empty, `demo-data/` has offsets | Demo data |
| Neither has data | No data — empty arrays from all endpoints |

The choice is made **once at server startup** via `server/src/startupSource.ts` and never changes for the lifetime of the process. There is no runtime toggle.

**Dataset collision detection:** If a real dataset has the base name `"demo-data"` (unlikely but possible), the synthetic demo dataset is skipped to avoid ambiguity.

**Demo data** consists of synthetic parquet files generated by `scripts/generate-demo-data.mjs`:

- **25 fake symbols** (`f1`–`f7`, `h1`–`h4`, `i1`–`i5`, `t1`–`t5`, `m1`–`m7`) across 5 sectors
- **3 pre-SymbolEvent offsets** (`-24w`, `-12w`, `-4w`) and **2 post-SymbolEvent offsets** (`+3d`, `+4w`) producing 20 parquet files + 1 categories parquet
- **2-year timespan** (2024-01-01 → 2025-12-31), weekdays-only calendar
- **Seeded PRNG** (mulberry32, default seed 42) for reproducible output

The demo data lives in `demo-data/` (relative to project root) and is gitignored. Regenerate it with:

```bash
node scripts/generate-demo-data.mjs
```

See `docs/research/demo-data-plan.md` for the full specification.

---

## 5. Shared TypeScript Types

All interfaces live in `shared/types.ts`. Both `server/` and `client/` import from this file. Use the `@shared` path alias (configured in each `tsconfig.json` and `vite.config.ts`) — do not use raw relative paths.

### Dynamic window discovery

Offset types (`PreOffset`, `PostOffset`) are **build-time generated** from disk via `scripts/generate-window-types.mjs`. The script scans **all** directories in `ohlcvGapOutputDir` (now supporting arrays) plus `demoDataDir`, unions the results, sorts by numeric prefix then alphabetically, and emits `shared/windows.generated.ts`. This ensures compile-time types cover offsets from all datasets:

```typescript
// shared/windows.generated.ts — auto-generated, do not edit by hand

export const PRE_OFFSETS = ["1w","2w","4w","12w","24w"] as const;
export const POST_OFFSETS = ["1d","1w","2d","2w","3d","4w"] as const;

export type PreOffset = (typeof PRE_OFFSETS)[number];
export type PostOffset = (typeof POST_OFFSETS)[number];
```

`shared/types.ts` re-exports from the generated file and widens `WindowConfig` to `string | null` to accept any runtime-discovered value:

```typescript
// shared/types.ts — re-exports from generated file

export { PRE_OFFSETS, POST_OFFSETS, type PreOffset, type PostOffset } from "./windows.generated";

// Active window selection. At least one of pre/post must be non-null.
export interface WindowConfig {
  pre: string | null;
  post: string | null;
}

// Stable string for cache keys and URL params: "pre=24w&post=null"
export function windowConfigKey(cfg: WindowConfig): string {
  return `pre=${cfg.pre ?? 'null'}&post=${cfg.post ?? 'null'}`;
}

// Maps an offset to its output directory name (e.g. '1w' → 'offset_-1w')
export function preDir(pre: string): string { return `offset_-${pre}`; }
// Maps an offset to its output directory name (e.g. '1d' → 'offset_1d')
export function postDir(post: string): string { return `offset_${post}`; }

// Display label with explicit direction sigils:
//   pre-only  {pre:'24w', post:null}  → '-24w'
//   combined  {pre:'1w',  post:'1d'}  → '-1w,+1d'
//   post-only {pre:null,  post:'1w'}  → '+1w'
export function windowConfigLabel(cfg: WindowConfig): string {
  if (cfg.pre && cfg.post) return `-${cfg.pre},+${cfg.post}`;
  if (cfg.pre) return `-${cfg.pre}`;
  return `+${cfg.post!}`;
}

// Response shape from GET /api/windows
export interface AvailableWindows {
  preOffsets: string[];
  postOffsets: string[];
  defaultPre: string | null;
  defaultPost: string | null;
}

// Builds all window config permutations (pre-only, combined, post-only)
// in Plot N order from discovered windows.
export function buildAllWindowConfigs(w: AvailableWindows): WindowConfig[] {
  const preOnly = w.preOffsets.map((pre) => ({ pre, post: null }));
  const combined = w.preOffsets.flatMap((pre) =>
    w.postOffsets.map((post) => ({ pre, post })),
  );
  const postOnly = w.postOffsets.map((post) => ({ pre: null, post }));
  return [...preOnly, ...combined, ...postOnly];
}

// (The compile-time ALL_WINDOW_CONFIGS and PRE_WINDOW_CONFIGS constants
//  have been removed. Use buildAllWindowConfigs() at runtime instead.)

// Returned by /api/symbol-summary
// Derived from ohlcv_prop_days_present_df JOIN ohlcv_present_by_scan_df
export interface SymbolSummaryRow {
  symbol: string;
  total_dates: number;
  dates_present: number;
  coverage_rate: number;
  all_ohlcv_dates_present: boolean;
  symbol_event_count: number;        // number of TI Symbol Events for this symbol
  symbol_event_count_no_gaps: number; // Symbol Events fully covered (all_ohlcv_dates_present)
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
  download_error?: boolean;  // optional; true when OHLCV fetch failed; present only when parquet has the column
}

// Returned by /api/symbol-events
export interface SymbolEventRow {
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
  symbol: string;     // lowercase (LOWER(symbol) in SQL)
  sector: string;
  sub_sector: string;  // non-null (COALESCE guarantees a value)
}

// Derived client-side by useGlobalStats; never sent over the API
export interface GlobalStats {
  config: WindowConfig;
  symbolsShown: number;
  symbolsTotal: number;
  meanCoverage: number;
  medianCoverage: number;
  zeroCount: number;
  fullCount: number;
  expectedDays: number;
  daysPresent: number;
  daysCoverageRate: number;   // daysPresent / expectedDays (0–1 ratio); displayed as "Coverage"
  meanLongestGap: number;
  medianLongestGap: number;
  pctSymbolsAboveGapThreshold1: number;  // threshold from filterStore.gapThreshold1
  pctSymbolsAboveGapThreshold2: number;  // threshold from filterStore.gapThreshold2
}
```

---

## 6. API Contract

All endpoints are served under `/api`. The frontend proxy routes `/api/*` from Vite port 5173 to Express port 3001.

| Method | Route | Query params / Body | Response type | Cached |
|--------|-------|---------------------|---------------|--------|
| GET | `/api/datasets` | — | `DatasetsResponse` | No |
| GET | `/api/windows` | `dataset` (query, optional) | `AvailableWindows` | No |
| GET | `/api/symbol-summary` | `pre`, `post`, `dataset` (query, optional) | `SymbolSummaryRow[]` | Yes |
| GET | `/api/gap-stats` | `pre`, `post`, `dataset` (query, optional) | `GapStatsRow[]` | Yes |
| GET | `/api/year-month-coverage` | `pre`, `post`, `dataset` (query, optional) | `YearMonthCoverageRow[]` | Yes |
| POST | `/api/year-month-coverage` | `pre`, `post`, `dataset` (query, optional); `symbols` (JSON body, optional) | `YearMonthCoverageRow[]` | No |
| GET | `/api/presence` | `pre`, `post`, `dataset` (query, optional); `symbols` (query, required) | `PresenceRow[]` | No |
| POST | `/api/presence` | `pre`, `post`, `dataset` (query, optional); `symbols` (JSON body, required) | `PresenceRow[]` | No |
| GET | `/api/symbol-events` | `pre`, `post`, `dataset` (query, optional); `symbols` (query, optional) | `SymbolEventRow[]` | No |
| POST | `/api/symbol-events` | `pre`, `post`, `dataset` (query, optional); `symbols` (JSON body, **required**) | `SymbolEventRow[]` | No |
| GET | `/api/outside-window` | `pre`, `post`, `dataset` (query, optional); `symbols` (query, optional) | `OutsideWindowRow[]` | No |
| POST | `/api/outside-window` | `pre`, `post`, `dataset` (query, optional); `symbols` (JSON body, **required**) | `OutsideWindowRow[]` | No |
| GET | `/api/categories` | — | `SymbolCategory[]` | Yes (but dataset-independent)

- `GET /api/datasets` returns the available dataset names and their default. Datasets are sorted alphabetically.
- `GET /api/windows` returns the set of discovered pre-SymbolEvent and post-SymbolEvent offsets from disk. Accepts optional `?dataset=` param to discover windows for a specific dataset. This endpoint has no caching. All other endpoints validate their `pre`/`post` params against this set.
- All windowed endpoints accept an optional `?dataset=` query param. When omitted, the default (first) dataset is used. An invalid dataset name returns 400. The `GET /api/categories` endpoint is dataset-independent (categories parquet is shared across datasets).

**Parameter rules:**

- `pre` and `post` are query params on all windowed endpoints. Valid values are the runtime-discovered offsets from `GET /api/windows`. Pass `"null"` (the string) to omit a side. At least one must be non-null; returns 400 if both are null or either has an invalid value.
- `dataset` is an optional query param on all windowed endpoints and on `GET /api/windows`. Valid values are the dataset names returned by `GET /api/datasets`. When omitted, the default (first) dataset is used. Invalid names return 400.
- Endpoints accept symbols in one of two ways:
  - **GET variants** — `symbols` as a comma-separated query parameter string (e.g. `?symbols=spy,qqq`). Suitable for small symbol lists.
  - **POST variants** — `symbols` in the JSON request body as a string array. Required when the symbol list may exceed URL header limits (e.g. bin-click or lasso selections with hundreds of tickers).
  - When **required** (presence), an empty or absent value returns 400. When **optional** (symbol-events GET, outside-window GET, year-month-coverage POST), omitting it returns data for all symbols. POST variants for symbol-events and outside-window **require** symbols (returns 400 if absent).
- All dates in responses are serialized as `'YYYY-MM-DD'` strings.
- Cached endpoints are keyed by `windowConfigKey(config)` **and dataset name** and computed once per server lifetime (TTL = 0 in node-cache). The `POST /api/year-month-coverage` variant is **not cached** (TanStack Query memoizes by key on the client). The cache also **coalesces concurrent duplicate calls** — if two requests arrive for the same key before the first resolves, they share a single execution (see `server/src/cache.ts`).

---

## 7. Repository Layout

```
ohlcv_missing_viz/
├── ARCHITECTURE.md             ← this document — types, API, data sources
├── BACKEND.md                  ← Express, DuckDB, SQL, backend tests
├── FRONTEND.md                 ← React, Plotly, hooks, frontend tests
├── package.json                ← npm workspace root
├── playwright.config.ts        ← E2E test config
├── shared/
│   ├── types.ts                ← Section 5 above
│   └── windows.generated.ts    ← auto-generated offset types
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   ├── src/
│   │   ├── index.ts
│   │   ├── db.ts
│   │   ├── cache.ts
│   │   ├── config.ts
│   │   ├── windows.ts                     ← window discovery (discoverWindows)
│   │   ├── startupSource.ts               ← data source selection (real/demo/none)
│   │   ├── logger.ts                      ← minimal console logger
│   │   ├── datasetUtils.ts                ← parseDataset helper
│   │   ├── parseSymbols.ts                ← ticker validation (parseSymbols, bodySymbols)
│   │   ├── resolveWindows.ts              ← window resolution per dataset
│   │   ├── types/
│   │   │   └── express.d.ts              ← Request augmentation (parsedDataset, windowConfig)
│   │   ├── middleware/
│   │   │   ├── parseConfigMiddleware.ts    ← dataset+window config parsing middleware
│   │   │   └── requestLogger.ts           ← per-request duration/status logging
│   │   ├── routes/
│   │   │   ├── datasets.ts                ← GET /api/datasets
│   │   │   ├── windows.ts                 ← GET /api/windows
│   │   │   ├── coverage.ts
│   │   │   ├── gaps.ts
│   │   │   ├── presence.ts
│   │   │   ├── categories.ts
│   │   │   └── parseWindowConfig.ts
│   │   └── queries/
│   │       ├── symbolSummary.ts
│   │       ├── gapStats.ts
│   │       ├── presenceData.ts
│   │       ├── symbolEvents.ts
│   │       ├── outsideWindow.ts
│   │       ├── yearMonthCoverage.ts
│   │       └── categories.ts
│   └── tests/
│       ├── fixtures/
│       │   ├── generate.ts
│       │   ├── test-config.json
│       │   ├── offset_-1w/*.parquet
│       │   ├── offset_1d/*.parquet
│       │   ├── tiny_24w_presence.parquet
│       │   ├── tiny_24w_presence_with_error.parquet
│       │   ├── tiny_24w_scans.parquet
│       │   └── tiny_24w_summary.parquet
│       ├── helpers/
│       │   ├── useFixtureConfig.ts
│       │   └── useMultiDatasetConfig.ts
│       ├── cache.test.ts
│       ├── db.test.ts
│       ├── smoke.test.ts
│       ├── config.test.ts
│       ├── windows.test.ts
│       ├── logger.test.ts
│       ├── datasetUtils.test.ts
│       ├── middleware/
│       │   └── requestLogger.test.ts
│       ├── queries/
│       │   ├── symbolSummary.test.ts
│       │   ├── gapStats.test.ts
│       │   ├── presenceData.test.ts
│       │   └── yearMonthCoverage.test.ts
│       └── routes/
│           ├── coverage.test.ts
│           ├── gaps.test.ts
│           ├── categories.test.ts
│           ├── windows.test.ts
│           ├── datasets.test.ts
│           ├── cross-dataset.test.ts
│           └── autofallback.test.ts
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
│   │   ├── utils/
│   │   │   ├── gaps.ts
│   │   │   ├── timeline.ts
│   │   │   ├── heatmap.ts
│   │   │   ├── coverageGradient.ts
│   │   │   ├── coverageByMonth.ts
│   │   │   └── sectorPalette.ts
│   │   ├── hooks/
│   │   │   ├── useDatasets.ts
│   │   │   ├── useSymbolSummary.ts
│   │   │   ├── useGapStats.ts
│   │   │   ├── usePresenceData.ts
│   │   │   ├── useSymbolEvents.ts
│   │   │   ├── useOutsideWindow.ts
│   │   │   ├── useYearMonthCoverage.ts
│   │   │   ├── useCategories.ts
│   │   │   ├── useGlobalStats.ts
│   │   │   ├── useAvailableWindows.ts
│   │   │   ├── useInitializeWindows.ts
│   │   │   ├── useActiveSymbol.ts
│   │   │   ├── useOrderedSelectedSymbols.ts
│   │   │   └── useSymbolTabDateRange.ts
│   │   ├── Plot.tsx                   ← react-plotly.js re-export
│   │   ├── hooks/__tests__/
│   │   │   └── symbolSummaryQueryKey.test.ts
│   │   └── components/
│   │       ├── layout/
│   │       │   ├── Sidebar.tsx
│   │       │   ├── GlobalStats.tsx
│   │       │   └── TabLayout.tsx
│   │       ├── tabs/
│   │       │   ├── OverviewTab.tsx
│   │       │   ├── SymbolTab.tsx
│   │       │   ├── TrendsTab.tsx
│   │       │   └── WindowTab.tsx
│   │       └── plots/
│   │           ├── CoverageHistogram.tsx     ← Plot A
│   │           ├── CoverageBandTreemap.tsx   ← Plot B
│   │           ├── YearMonthHeatmap.tsx      ← Plot C
│   │           ├── SymbolRankBar.tsx         ← Plot D
│   │           ├── GapHistogram.tsx          ← Plot O / H
│   │           ├── PresenceTimeline.tsx      ← Plot E
│   │           ├── SymbolEventIntervalBar.tsx       ← Plot F
│   │           ├── SymbolEventCoverageScatter.tsx   ← Plot I
│   │           ├── RollingCoverage.tsx       ← Plot J
│   │           ├── YearlyCoverageBar.tsx     ← Plot K
│   │           ├── CoverageVsWindowLine.tsx  ← Plot M
│   │           └── CrossWindowHeatmap.tsx    ← Plot N
│   └── tests/
│       ├── setup.ts
│       ├── mswServer.ts
│       ├── handlers.ts
│       ├── smoke.test.tsx
│       ├── api/
│       │   └── client.test.ts
│       ├── store/
│       │   └── filterStore.test.ts
│       ├── utils/
│       │   ├── gaps.test.ts
│       │   ├── timeline.test.ts
│       │   ├── heatmap.test.ts
│       │   ├── coverageByMonth.test.ts
│       │   ├── coverageGradient.test.ts
│       │   ├── windowConfig.test.ts
│       │   └── sectorPalette.test.ts
│       ├── components/
│       │   ├── GlobalStats.test.tsx
│       │   ├── PresenceTimeline.test.tsx
│       │   ├── SymbolEventIntervalBar.test.tsx
│       │   ├── Sidebar.test.tsx
│       │   ├── OverviewTab.test.tsx
│       │   └── RollingCoverage.test.tsx
│       └── hooks/
│           ├── useActiveSymbol.test.ts
│           ├── useGapStats.test.tsx
│           ├── useSymbolSummary.test.tsx
│           ├── useAvailableWindows.test.tsx
│           └── useInitializeWindows.test.tsx
├── tests/
│   └── e2e/
│       └── app.spec.ts
├── reports/
│   └── month_end_gaps.txt
├── scripts/
│   ├── generate-demo-data.mjs            ← demo parquet generator
│   ├── generate-window-types.mjs         ← window offset type generator
│   └── month_end_gaps.py
└── docs/
    └── research/
        ├── architecture-review.md
        ├── browser-only-vs-nodejs-backend-testing.md
        ├── config-file-plan.md
        ├── coverage-100pct-exclusion-fix-plan.md
        ├── dataset-switch-validation-leak.md
        ├── days-coverage-percentage-plan.md
        ├── demo-data-plan.md
        ├── download-error-timeline-plan.md
        ├── fix-rate-limit-and-transitional-queries.md
        ├── flexible-windows-plan.md
        ├── hardcoded-default-window-offset-plan.md
        ├── logging-system-plan.md
        ├── multi-dataset-support-plan.md
        ├── parquet-category-tree-plan.md
        ├── plot-f-rug-fix.md
        ├── plot-f-rug.md
        ├── plot-j-sector-drilldown-fix-plan.md
        ├── plot-j-sector-drilldown-plan.md
        ├── plot-j-selective-drilldown.md
        ├── query-key-single-source-of-truth.md
        ├── rate-limit-dataset-switch-bug.md
        ├── scan-to-symbol-event-rename-plan.md
        ├── security-evaluation.md
        ├── select-all-sectors-plan.md
        ├── select-random-button.md
        └── windows-design-decisions.md
```

---

## 8. npm Workspace Setup

```json
// package.json (root)
{
  "name": "coverage-explorer",
  "private": true,
  "version": "1.0.0",
  "workspaces": ["server", "client"],
  "scripts": {
    "generate:windows":     "node scripts/generate-window-types.mjs",
    "generate:demo":        "node scripts/generate-demo-data.mjs",
    "test:check-generated": "node scripts/generate-window-types.mjs && git diff --exit-code shared/windows.generated.ts",
    "dev": "npm run generate:windows && concurrently \"npm run dev -w server\" \"npm run dev -w client\"",
    "test": "npm run test:check-generated && npm run test -w server && npm run test -w client",
    "test:e2e": "npm run generate:windows && playwright test",
    "build": "npm run generate:windows && npm run build -w client"
  },
  "devDependencies": {
    "@playwright/test": "^1.45.0",
    "concurrently": "^8.0.0"
  }
}
```

`shared/` is not a workspace package — it is a plain directory imported via the `@shared` path alias defined in each `tsconfig.json`. Both workspace `tsconfig.json` files must include `"../shared/**/*"` in their `include` array.

> **Note:** The `test` script uses `test:check-generated` (instead of `generate:windows`) to verify that the committed `windows.generated.ts` matches the current disk layout without regenerating it. This prevents test runs from modifying tracked files. The `dev`, `build`, and `test:e2e` scripts regenerate unconditionally.

```bash
npm install                      # installs all workspace dependencies
npm run dev                      # generates window types → starts Express :3001 and Vite :5173
npm run test                     # checks generated types match disk → backend then frontend unit tests
npm run test:e2e                 # generates window types → Playwright (requires both servers running)
npm run build                    # generates window types → vite build
npm run generate:windows         # regenerate shared/windows.generated.ts from disk
npm run generate:demo            # regenerate demo-data/ parquet files
npm run test:check-generated     # verify window types are up to date (CI use)
```

---

## 9. Testing Overview

| Layer | Location | Runner | Key libraries |
|-------|----------|--------|--------------|
| SQL query tests | `server/tests/queries/` | Vitest (Node.js) | `@duckdb/node-api`, fixture parquets |
| HTTP route tests | `server/tests/routes/` | Vitest (Node.js) | `supertest` |
| Module/utility tests | `server/tests/` | Vitest (Node.js) | config, window discovery, cache |
| Component/hook tests | `client/tests/` | Vitest (jsdom) | `@testing-library/react`, `msw` |
| E2E tests | `tests/e2e/` | Playwright | `@playwright/test` |

See `BACKEND.md` for Layers 1–2. See `FRONTEND.md` for Layers 3–4.

---

## 10. File Logging

The server writes all log output to both the console and a daily-rotated file. This provides a persistent audit trail for debugging and monitoring, especially in CI or production-like environments where the console may not be captured.

### 10.1 Module: `server/src/fileLogger.ts`

A minimal, synchronous file writer with daily rotation. API:

```typescript
initFileLogger(logDir: string): string
writeLogLine(line: string): void
closeFileLogger(): void
```

- **`initFileLogger`** creates the log directory (with `{ recursive: true }`) and writes a rotation header line to the file. It can be safely called multiple times — the second call closes the previous handle and reopens.
- **`writeLogLine`** appends a single line to today's file using `appendFileSync`. Before writing, it checks whether the date has changed and rotates if needed. Callable before `initFileLogger` — emits a `console.warn` but does not crash (fail-open).
- **`closeFileLogger`** nulls the internal state. Idempotent — safe to call multiple times.

File path: `<logDir>/server-YYYY-MM-DD.log`

### 10.2 Integration: `server/src/logger.ts`

The existing `log()` function (used by all server code) automatically writes to the log file via `writeLogLine`. Every line is prefixed with an ISO 8601 UTC timestamp without milliseconds (e.g. `2026-06-24T14:30:01Z`).

Console vs file output are controlled independently:

| Env var | Purpose | Default |
|---------|---------|--------|
| `LOG_LEVEL` | Console log threshold | `"debug"` (show all) |
| `LOG_FILE_LEVEL` | File log threshold | `"debug"` (show all) |

Setting `LOG_FILE_LEVEL=error` suppresses file output for `info`, `debug`, and `warn` messages while still displaying them on the console (subject to `LOG_LEVEL`).

### 10.3 Startup wiring

In `server/src/index.ts`, inside the `require.main === module` guard:

```typescript
const logDir = initFileLogger(getLogDir());

process.on("SIGTERM", () => { closeFileLogger(); process.exit(0); });
process.on("SIGINT",  () => { closeFileLogger(); process.exit(0); });

app.listen(cfg.port, cfg.host, () => {
  log("info", "startup", { host: cfg.host, port: cfg.port, logDir });
});
```

This initialization happens before `app.listen()`, so all subsequent request logging, query timing, and error handling is captured in the file. Signal handlers ensure logs are flushed before exit.

### 10.4 Log directory resolution

The log directory is determined by `getLogDir()` in `server/src/config.ts`:

1. If `server.config.json` has a `logDir` field, use it (resolved relative to the config file's directory).
2. Otherwise, use `$XDG_STATE_HOME/coverage-explorer/logs` (Linux) or `~/.local/share/coverage-explorer/logs` (fallback).

At startup, the resolved absolute path is logged in the startup message.

### 10.5 Example log file

```
2026-06-24T19:51:00Z [info] file-logger rotation new-file=server-2026-06-24.log
2026-06-24T19:51:01Z [info] startup host=127.0.0.1 port=3001 logDir=/home/user/.local/share/coverage-explorer/logs
2026-06-24T19:51:02Z [info] request method=GET path=/api/windows status=200 duration=34ms
2026-06-24T19:51:03Z [warn] file-logger write-before-init: call initFileLogger first
```

The first line is the rotation header written by `initFileLogger`. The `write-before-init` warning appears only during tests or when the server is used as a library (imported `app` without calling `initFileLogger`).
