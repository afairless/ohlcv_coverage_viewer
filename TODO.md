# Implementation Plan: Multi-Dataset Support

Source: `docs/research/multi-dataset-support-plan.md`

## Summary

Allow `ohlcvGapOutputDir` to accept an array of directory paths. A header dropdown lets the user switch between named datasets at runtime. Each API request carries an optional `dataset` query param. Backward compatible — existing single-string configs continue to work unchanged.

## Steps

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1a | `feat: support array ohlcvGapOutputDir in config, add dataset helpers` | Config type + helpers | `server/src/config.ts`, `server/src/datasetUtils.ts` | unit (config array, single-string compat, missing paths, duplicate names, `parseDataset`) |
| 1b | `feat: add dataset-aware path resolution to db.ts` | DB path helpers | `server/src/db.ts` | unit (dataset-aware prePath/postPath) |
| 1c | `feat: multi-dataset awareness in startupSource` | Startup source | `server/src/startupSource.ts` | unit (`getDatasetDir` valid/invalid, property-based round-trip) |
| 2 | `feat: add GET /api/datasets endpoint and DatasetsResponse type` | Datasets route | `server/src/routes/datasets.ts`, `shared/types.ts`, `server/src/index.ts` | integration (route tests: response shape, sorted, default) |
| 3 | `feat: thread dataset param through all server routes and queries` | Route/query dataset param | `server/src/routes/coverage.ts`, `routes/gaps.ts`, `routes/presence.ts`, `routes/windows.ts`, `routes/categories.ts`, `routes/parseWindowConfig.ts`, `queries/symbolSummary.ts`, `queries/gapStats.ts`, `queries/presenceData.ts`, `queries/symbolEvents.ts`, `queries/outsideWindow.ts`, `queries/yearMonthCoverage.ts`, `server/src/cache.ts` | integration (each endpoint with dataset param, invalid dataset 400, cache key change, cross-contamination test) |
| 4 | `chore: regenerate window types from union of all datasets` | Window type generation | `scripts/generate-window-types.mjs`, `shared/windows.generated.ts` | — (regenerated artifact) |
| 5 | `feat: add selectedDataset to filterStore` | Frontend store | `client/src/store/filterStore.ts` | unit (selectedDataset state, setter, resetAll preserves dataset) |
| 6 | `feat: add dataset param to frontend API client` | API client | `client/src/api/client.ts` | unit (datasetParam helper, dataset arg in all methods) |
| 7 | `feat: add dataset awareness to all frontend hooks` | Frontend hooks | `client/src/hooks/useDatasets.ts`, `useSymbolSummary.ts`, `useGapStats.ts`, `usePresenceData.ts`, `useSymbolEvents.ts`, `useOutsideWindow.ts`, `useYearMonthCoverage.ts`, `useGlobalStats.ts`, `useAvailableWindows.ts`, `useInitializeWindows.ts` | unit (dataset in query key, API call, MSW handlers) |
| 8 | `feat: dataset selector dropdown and URL sync` | Frontend UI | `client/src/App.tsx`, `client/src/hooks/useDatasets.ts` (already in step 7) | unit (dropdown renders/hides, URL sync, filter reset on switch) |
| 9 | `test: add E2E test for dataset switching` | E2E test | `tests/e2e/app.spec.ts` | integration (Playwright, switch dataset, verify data change) |
| 10 | `docs: update documentation for multi-dataset support` | Documentation | `docs/ARCHITECTURE.md`, `docs/BACKEND.md`, `docs/FRONTEND.md`, `AGENTS.md`, `docs/research/demo-data-plan.md` | — |

## Detailed per-step notes

### Step 1a — Config type change + helpers

- `server/src/config.ts`:
  - Change `ServerConfig.ohlcvGapOutputDir` type from `string` to `string | string[]`
  - Normalize to `string[]` during loading: if parsed value is a string, wrap in `[value]`; if array, use as-is (do NOT call `String()` on array)
  - Validate each path via `existsSync`, filter out missing paths with per-path warnings
  - Detect duplicate base names (last path component), skip second occurrence with warning
  - If all paths missing or empty array, log warning and let existing demo/none fallback apply
  - Export `getDatasetPaths(): { name: string; path: string }[]`
  - Export `getDatasetDir(name: string): string | null`

- `server/src/datasetUtils.ts` (NEW):
  - Export `parseDataset(q: unknown): string | null`
  - Validates against known dataset names from `getDatasetPaths()`
  - Returns null for missing/invalid (caller uses default/first dataset)

**Tests:** `server/tests/config.test.ts`, `server/tests/datasetUtils.test.ts`

### Step 1b — db.ts dataset-aware path helpers

- `server/src/db.ts`:
  - Add optional `dataset` param as **last** param to both `prePath()` and `postPath()` (after `baseDir`)
  - Existing callers passing `baseDir` remain unaffected
  - When `dataset` is provided (and no `baseDir`), resolve via `getDatasetDir(dataset)`

**Tests:** `server/tests/db.test.ts` (new or extended)

### Step 1c — startupSource multi-dataset awareness

- `server/src/startupSource.ts`:
  - Keep `getActiveDir()` returning **first** dataset's path for backward compatibility
  - Add `getDatasetDir(name: string)` lookup for dataset-aware code paths
  - Iterate all dataset paths; fallback to demo only when ALL datasets are missing
  - Collision detection: if a real dataset has base name `"demo-data"`, skip the synthetic demo dataset and log a warning

**Tests:** `server/tests/startupSource.test.ts` (new or extended)

### Step 2 — Datasets route

- `server/src/routes/datasets.ts` (NEW):
  - `GET /api/datasets` returns `{ datasets: string[], default: string | null }`
  - Datasets sorted alphabetically by name
- `shared/types.ts`: Add `DatasetsResponse` interface
- `server/src/index.ts`: Register `datasetsRouter` on `/api`

**Tests:** `server/tests/routes/datasets.test.ts`

### Step 3 — Thread dataset through all routes and queries

**Route changes** (add `parseDataset` call in each):

- `server/src/routes/coverage.ts`: Extract dataset from `req.query.dataset`, pass to `querySymbolSummary`, `queryYearMonthCoverage`; update cache keys with `:` separator
- `server/src/routes/gaps.ts`: Extract dataset, pass to `queryGapStats`; update cache keys
- `server/src/routes/presence.ts`: Extract dataset, pass to `queryPresenceData`, `querySymbolEvents`, `queryOutsideWindow`; update cache keys
- `server/src/routes/windows.ts`: Accept `?dataset=` param, discover windows from dataset-specific directory
- `server/src/routes/parseWindowConfig.ts`: No change needed (dataset handled externally)
- `server/src/routes/categories.ts`: No change (categories are dataset-independent)

**Query changes** (add optional `dataset` as last param):

- `server/src/queries/symbolSummary.ts`
- `server/src/queries/gapStats.ts`
- `server/src/queries/presenceData.ts`
- `server/src/queries/symbolEvents.ts`
- `server/src/queries/outsideWindow.ts`
- `server/src/queries/yearMonthCoverage.ts`
- `server/src/queries/categories.ts` — no change

Each query passes `dataset` to `prePath()`/`postPath()` at the call site.

**Cache pruning:** On first request for a new dataset, clear all existing cache entries from the previous dataset to prevent unbounded memory growth.

**Tests:** Update existing route tests with dataset param; add negative test for invalid dataset name (400).

### Step 4 — Window type generation

- `scripts/generate-window-types.mjs`:
  - Support `process.env["CONFIG_PATH"]` override
  - Handle `ohlcvGapOutputDir` as array (or single string, wrap to array)
  - For each path: resolve, scan, collect offsets
  - Use `unionWindows()` reducer to merge all datasets' offsets
  - Generate `windows.generated.ts` with union of all datasets
- Regenerate `shared/windows.generated.ts`

### Step 5 — Frontend store

- `client/src/store/filterStore.ts`:
  - Add `selectedDataset: string | null` (null = use default)
  - Add `setSelectedDataset: (d: string | null) => void`
  - `resetAll` does NOT reset `selectedDataset` (preserved across filter resets)

**Tests:** `client/tests/store/filterStore.test.ts`

### Step 6 — Frontend API client

- `client/src/api/client.ts`:
  - Add `datasetParam(d?: string | null): string` helper
  - Add `datasets()` method calling `GET /api/datasets`
  - Add optional `dataset` arg to: `symbolSummary`, `gapStats`, `presence`, `symbolEvents`, `outsideWindow`, `yearMonthCoverage`

**Tests:** `client/tests/api/client.test.ts`

### Step 7 — Frontend hooks

- `client/src/hooks/useDatasets.ts` (NEW): TanStack Query hook for `GET /api/datasets`
- Update existing hooks to read `selectedDataset` from store and pass to API:
  - `useSymbolSummary`, `useGapStats`, `usePresenceData`, `useSymbolEvents`, `useOutsideWindow`, `useYearMonthCoverage`, `useGlobalStats`
  - `useAvailableWindows`: Accept dataset, pass to API via `?dataset=` param
  - `useInitializeWindows`: Read dataset from store
- Add dataset to all TanStack Query keys (so switching dataset invalidates cache)
- No changes to: `useActiveSymbol`, `useOrderedSelectedSymbols`, `useSymbolTabDateRange`, `useCategories`

**Tests:** Update all hook tests with dataset in mock handlers and query keys.

### Step 8 — Frontend UI

- `client/src/App.tsx`:
  - Dataset selector `<select>` in `Header` component (when >1 dataset)
  - On dataset change: update store, reset other filters (resetAll preserves dataset), update URL
  - Hide dropdown when only one dataset (backward compatible, no UI change)
  - `DatasetUrlSync` component to read/write `?dataset=` from URL
  - `useInitializeWindows` dataset awareness
  - `StartupPrefetch` uses current dataset

**Tests:** `client/tests/components/DatasetUrlSync.test.tsx`, `client/tests/components/Header.test.tsx` (new)

### Step 9 — E2E test

- `tests/e2e/app.spec.ts`: Add test for dataset switching
  - Requires two dataset directories with distinguishable data
  - Verify data changes when switching datasets

### Step 10 — Documentation

- `docs/ARCHITECTURE.md`: Update §4 (data sources — arrays, dataset endpoint)
- `docs/BACKEND.md`: Update §5–6 (query/route signatures, dataset param)
- `docs/FRONTEND.md`: Update §5–7 (store, hooks, header UI)
- `AGENTS.md`: Update if needed
- `docs/research/demo-data-plan.md`: Update if demo dataset naming changes
