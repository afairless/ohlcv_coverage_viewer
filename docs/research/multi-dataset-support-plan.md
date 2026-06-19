# Multi-Dataset Support Plan

**Document date:** 2026-06-19  
**Status:** Draft  
**Feature:** Allow `ohlcvGapOutputDir` to accept multiple directory paths, each representing a named data set. A header dropdown lets the user switch between sets at runtime.

---

## 1. Motivation

Currently `ohlcvGapOutputDir` is a single string. The user wants to point it at an **array of directories**, each containing offset_* subdirectories. For example:

```json
{
  "ohlcvGapOutputDir": [
    "../../trades_plots_data/OHLCV_gaps/scans_1781716464",
    "../../trades_plots_data/OHLCV_gaps/scans_1781896705",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781717073",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781897307"
  ]
}
```

A new header dropdown (sorted alphabetically by directory base name) lets the user select which data set to display. Switching datasets causes all plots to re-fetch from the new directory.

The number of directories is unbounded — the user may add more over time.

---

## 2. Design Decisions

### Decision 1: How the dataset is communicated from frontend to backend

**Chosen approach:** Each API request carries a `dataset` query parameter that identifies which dataset's parquet files to query. This keeps the server stateless and avoids session management.

- All windowed endpoints (`/api/symbol-summary`, `/api/gap-stats`, `/api/presence`, `/api/symbol-events`, `/api/outside-window`, `/api/year-month-coverage`) gain an **optional** `dataset` query param.
- When omitted, the server uses the **first** dataset in the configured array (backward compatible with single-string configs).
- The `dataset` value is the **directory base name** (e.g. `scans_1781896705`) — stable, human-readable, URL-safe.
- `GET /api/windows` also accepts an optional `dataset` param. When omitted, it returns windows for the default (first) dataset.
- `GET /api/datasets` (new endpoint) returns the full list of available datasets.

Trade-off: adds ~30 parameter plumbing changes across routes and queries, but keeps the architecture simple and stateless.

### Decision 2: Config format

**Chosen approach:** `ohlcvGapOutputDir` accepts either:

- A **single string** (existing format, backward compatible)
- An **array of strings** (new format)

The loader normalizes to an array internally. If the config has a single string, it becomes `[singleString]`.

### Decision 3: Dataset display names

Derived from the **directory base name** (last path component). The frontend dropdown shows these sorted alphabetically. Example entries from the four directories above:

| Base name | Dropdown label |
|---|---|
| `earnings_1781717073` | earnings_1781717073 |
| `earnings_1781897307` | earnings_1781897307 |
| `scans_1781716464` | scans_1781716464 |
| `scans_1781896705` | scans_1781896705 |

No additional display-name metadata is stored — the directory name is the identifier. Simple, unambiguous, no extra config needed.

### Decision 4: Dataset sticky across page reloads

The selected dataset is stored as a URL query parameter (`?dataset=scans_1781896705`). On page load, the frontend reads it from the URL, validates it against the available datasets, and falls back to the first dataset if invalid or absent. This makes bookmarks work and keeps the dataset selection visible.

---

## 3. Impact Summary

| Layer | Files changed | Nature of change |
|-------|--------------|-----------------|
| Config | `server.config.json`, `server/src/config.ts` | Array support + normalization |
| Server startup | `server/src/startupSource.ts`, `scripts/generate-window-types.mjs` | Scan all datasets, union windows |
| Server API | New: `server/src/routes/datasets.ts` | `GET /api/datasets` endpoint |
| Server routes | `routes/windows.ts`, `routes/coverage.ts`, `routes/gaps.ts`, `routes/presence.ts`, `routes/categories.ts`, `routes/parseWindowConfig.ts` | Accept `dataset` query param |
| Server queries | All 7 query files in `server/src/queries/` | Accept dataset param to resolve correct path |
| Server DB | `server/src/db.ts` | Accept dataset in prePath/postPath |
| Shared types | `shared/types.ts` | Add `DataSet` type |
| Frontend store | `client/src/store/filterStore.ts` | Add `selectedDataset`, setter |
| Frontend API client | `client/src/api/client.ts` | Pass dataset to all API calls |
| Frontend hooks | All 14 hooks in `client/src/hooks/` | Add dataset to query keys and arguments |
| Frontend UI | `client/src/App.tsx` | Dataset selector dropdown in header |
| Frontend URL sync | New util or inline in App | Read/write dataset from URL params |
| Backend tests | `server/tests/` | Test multi-dataset config, dataset endpoint |
| Frontend tests | `client/tests/` | Test dataset selector, store behavior |
| Build scripts | `scripts/generate-window-types.mjs` | Scan all datasets and union their windows |
| E2E tests | `tests/e2e/app.spec.ts` | Test dataset switching |

---

## 4. Detailed Changes

### 4.1 Config: Array support (backward-compatible)

**`server.config.json`** — new format:

```json
{
  "ohlcvGapOutputDir": [
    "../../trades_plots_data/OHLCV_gaps/scans_1781716464",
    "../../trades_plots_data/OHLCV_gaps/scans_1781896705",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781717073",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781897307"
  ],
  "categoriesParquet": "../../2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet",
  "host": "127.0.0.1",
  "port": 3001
}
```

**`server/src/config.ts`** changes:

- `ServerConfig.ohlcvGapOutputDir` type changes from `string` to `string | string[]`
- During config loading, normalize to `string[]`: if the parsed value is a **string**, wrap in `[value]`; if it's an **array**, use as-is (coerce each element to string). **Important:** do not call `String()` on the parsed value directly, as that would produce a comma-joined string instead of preserving the array.
- Validate that each path exists (warning per path); filter out non-existent paths
- Detect duplicate base names: if two paths resolve to the same base name (last path component), log a warning and skip the second occurrence
- If all paths missing or empty array, log warning and treat as "no real data" (existing demo/none fallback still applies)
- Export `getDatasetPaths(): { name: string; path: string }[]` — resolves each against project root, extracts base name
- Export `getDatasetDir(name: string): string | null` — returns the resolved path for a named dataset

**Backward compatibility:** A config with a single string `"ohlcvGapOutputDir": "some/path"` works identically to before — it becomes an array of one element.

### 4.2 New shared utility: `server/src/datasetUtils.ts`

**New file** that both routes and `parseWindowConfig.ts` can import without circular dependencies:

```typescript
import { getDatasetPaths } from "./config";

/**
 * Validates and normalizes a dataset query parameter.
 * Returns the validated dataset name, or null (meaning "use default/first").
 */
export function parseDataset(q: unknown): string | null {
  if (typeof q !== "string" || !q) return null;
  const known = getDatasetPaths().map(d => d.name);
  return known.includes(q) ? q : null;
}
```

### 4.3 New API endpoint: `GET /api/datasets`

**`server/src/routes/datasets.ts`** — new file:

```typescript
import { Router } from "express";
import { getDatasetPaths } from "../config";

export const datasetsRouter = Router();

datasetsRouter.get("/datasets", (_req, res) => {
  const datasets = getDatasetPaths();
  res.json({
    datasets: datasets.map(d => d.name),
    default: datasets[0]?.name ?? null,
  });
});
```

**Response shape** (added to `shared/types.ts`):

```typescript
interface DatasetsResponse {
  datasets: string[];    // sorted alphabetically by name
  default: string | null;
}
```

The datasets are **sorted alphabetically** by name on the server before being returned.

### 4.4 Shared types

Add to `shared/types.ts`:

```typescript
// Returned by GET /api/datasets
export interface DatasetsResponse {
  datasets: string[];
  default: string | null;
}
```

### 4.4 Server routes: dataset parameter

**`parseWindowConfig.ts`** changes:

- Accept an optional `dataset` query param string
- Validate it against the available dataset names (from `getDatasetPaths()`)
- Return the dataset name as part of the parsed config (or null for first/default)
- Import the new config helper to validate dataset names

**Every windowed route** must pass the dataset through to queries. The pattern:

```typescript
// Before: parseWindowConfig(req.query)
// After:
const config = parseWindowConfig(req.query); // now includes dataset
```

**Approach:** Each route extracts the `dataset` param separately. The query functions accept it as an additional parameter. This keeps `WindowConfig` unchanged.

**Route pattern:**

```typescript
coverageRouter.get('/symbol-summary', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) { res.status(400).json({ error: 'invalid window config' }); return; }
    const dataset = parseDataset(req.query.dataset);
    const data = await cached(
      `symbol-summary:${dataset ?? 'default'}.${config.pre ?? 'null'}.${config.post ?? 'null'}`,
      () => querySymbolSummary(config, undefined, dataset),
    );
    res.json(data);
  } catch (err) { next(err); }
});
```

Where `parseDataset(q: unknown): string | null` returns the validated dataset name or null (default/first).

**`GET /api/windows` dataset handling** — the windows route currently discovers windows from `getActiveDir()`:

```typescript
// Before: getActiveDir() only
windowsRouter.get("/windows", (_req, res) => {
  const { pre, post } = getActiveDir()
    ? discoverWindows(getActiveDir()!)
    : { pre: [], post: [] };
  // ...
});
```

With datasets, discover windows from the requested dataset's directory, falling back to the first dataset:

```typescript
windowsRouter.get("/windows", (req, res) => {
  const dataset = parseDataset(req.query.dataset);
  const dir = dataset ? getDatasetDir(dataset) : getActiveDir();
  const { pre, post } = dir
    ? discoverWindows(dir)
    : { pre: [], post: [] };
  res.json({
    preOffsets: pre,
    postOffsets: post,
    defaultPre: pre.length > 0 ? pre[pre.length - 1] : null,
    defaultPost: post.length > 0 ? post[0] : null,
  });
});
```

**`server/src/index.ts`** — register `datasetsRouter`:

```typescript
import { datasetsRouter } from "./routes/datasets";
// ...
app.use("/api", datasetsRouter);
```

### 4.5 Server queries: dataset-aware path resolution

**`parseWindowConfig.ts` changes:**

`parseWindowConfig` does NOT handle the dataset itself. Instead, it is called as before with `req.query`. Each route calls `parseDataset()` independently from `datasetUtils.ts`. This keeps `parseWindowConfig`'s interface unchanged and avoids circular dependencies.

The concrete approach (one approach, not two alternatives):

1. Routes call `parseWindowConfig(req.query)` as before to get the base `WindowConfig`
2. Routes separately call `parseDataset(req.query.dataset)` to get the dataset name (or null for default)
3. Routes pass both `config` and `dataset` to query functions

**All 7 query files** need their function signatures extended with an optional `dataset` parameter (added at the **end**, to preserve positional compatibility):

```typescript
export async function querySymbolSummary(
  config: WindowConfig,
  override?: SymbolSummaryOverride,
  dataset?: string,       // last param — does not shift existing callers
): Promise<SymbolSummaryRow[]>
```

**`prePath()` and `postPath()` in `db.ts`** — add `dataset` as the **last** optional parameter (appended, not inserted), so existing callers passing `baseDir` positionally are not affected:

```typescript
// Before (unchanged signature):
export function prePath(pre: string, table: string, baseDir?: string): string

// After — dataset as last param:
export function prePath(pre: string, table: string, baseDir?: string, dataset?: string): string {
  if (baseDir) return resolve(baseDir, `offset_-${pre}`, `${table}.parquet`);
  const dir = dataset ? getDatasetDir(dataset) : getActiveDir();
  if (dir) return resolve(dir, `offset_-${pre}`, `${table}.parquet`);
  return cfgPrePath(pre, table);
}
```

Same for `postPath()`. The `dataset` parameter is only used when `baseDir` is not provided.

**Query functions** pass `dataset` to `prePath`/`postPath` at the call site, e.g.:

```typescript
export async function querySymbolSummary(
  config: WindowConfig,
  override?: SymbolSummaryOverride,
  dataset?: string,
): Promise<SymbolSummaryRow[]> {
  const { pre, post } = config;

  if (pre && !post) {
    const summaryFile = override?.preSummary ?? prePath(pre, "ohlcv_prop_days_present_df", undefined, dataset);
    const symbolEventsFile = override?.preSymbolEvents ?? prePath(pre, "ohlcv_present_by_scan_df", undefined, dataset);
    // ...
  }
  // ...
}
```

**Route pattern (all routes follow this):**

```typescript
import { parseDataset } from "../datasetUtils";

coverageRouter.get('/symbol-summary', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) { res.status(400).json({ error: 'invalid window config' }); return; }
    const dataset = parseDataset(req.query.dataset);
    const data = await cached(
      `symbol-summary:${dataset ?? 'default'}:${config.pre ?? 'null'}:${config.post ?? 'null'}`,
      () => querySymbolSummary(config, undefined, dataset),
    );
    res.json(data);
  } catch (err) { next(err); }
});
```

Cache keys use `:` between segments. No dataset name should contain `:` since they are filesystem base names (alphanumeric with underscores).

**`GET /api/windows` dataset handling** — the windows route looks up the requested dataset's directory:

```typescript
windowsRouter.get("/windows", (req, res) => {
  const dataset = parseDataset(req.query.dataset);
  const dir = dataset ? getDatasetDir(dataset) : getActiveDir();
  const { pre, post } = dir
    ? discoverWindows(dir)
    : { pre: [], post: [] };
  res.json({
    preOffsets: pre,
    postOffsets: post,
    defaultPre: pre.length > 0 ? pre[pre.length - 1] : null,
    defaultPost: post.length > 0 ? post[0] : null,
  });
});
```

### 4.6 Server startup and window discovery

**`startupSource.ts`** changes:

- Instead of choosing a single activeDir at startup, keep the existing fallback logic only for the demo/none case
- When real data exists (any dataset has windows), still sets `_activeSource = "real"` but does NOT set a single `_activeDir`
- `getActiveDir()` becomes a **fallback** — returns the first dataset's resolved path (or null) for backward compatibility with code that doesn't pass a dataset
- New `getDatasetDir(name: string)` replaces `getActiveDir()` for dataset-aware code paths

Actually, to minimize changes to the existing query functions and tests, it's simpler to keep `getActiveDir()` returning the first dataset's path, and add a new function `getDatasetDir(name: string)` that dataset-aware callers use. This way, existing tests that don't pass a dataset still work.

**`generate-window-types.mjs`** changes:

- Read `ohlcvGapOutputDir` as array (or single string → wrap to array)
- For each path in the array, resolve against project root, call `scanWindows()`
- Use the existing `unionWindows()` reducer to merge results from all datasets
- Also scan `demoDataDir` and union those results as before
- Generate the same `windows.generated.ts` with the union of all windows across all datasets
- Support `process.env["CONFIG_PATH"]` override (currently the script reads `server.config.json` directly; add a check for the env var so CI/test environments can control which config is scanned)

This ensures type safety: if one dataset has `24w` and another has `48w`, both are in the generated types.

**`generate-demo-data.mjs`** — unchanged (demo is a single directory).

### 4.7 Frontend: filterStore changes

**`client/src/store/filterStore.ts`** — add:

```typescript
// New state fields
selectedDataset: string | null;  // null means "use default"

// New actions
setSelectedDataset: (d: string | null) => void;

// In create():
setSelectedDataset: (d) => set({ selectedDataset: d }),
```

The `resetAll` action **does not** reset `selectedDataset` — it preserves it, just as it preserves `pre` and `post`. Changing the dataset is an explicit user action that should not be undone by filter resets. In the dropdown `onChange` handler, `resetAll()` is called **after** `setSelectedDataset()` so the new dataset is the one preserved, and all other filters (categories, coverage range, gaps, etc.) return to defaults.

### 4.8 Frontend: API client changes

**`client/src/api/client.ts`** — every API function gains a `dataset` parameter:

```typescript
function datasetParam(d?: string | null): string {
  return d ? `dataset=${encodeURIComponent(d)}` : "";
}

export const api = {
  datasets: () =>
    get<DatasetsResponse>('/api/datasets'),

  symbolSummary: (cfg: WindowConfig, dataset?: string | null) =>
    get<SymbolSummaryRow[]>(`/api/symbol-summary?${wq(cfg)}&${datasetParam(dataset)}`),

  gapStats: (cfg: WindowConfig, dataset?: string | null) =>
    get<GapStatsRow[]>(`/api/gap-stats?${wq(cfg)}&${datasetParam(dataset)}`),

  // ... same for all other endpoints
};
```

### 4.9 Frontend: hooks changes

Every hook that makes an API call reads `selectedDataset` from the filter store and passes it:

```typescript
export function useSymbolSummary(configOverride?: WindowConfig) {
  const pre = useFilterStore(s => s.pre);
  const post = useFilterStore(s => s.post);
  const dataset = useFilterStore(s => s.selectedDataset);
  const cfg = configOverride ?? { pre, post };
  return useQuery({
    queryKey: ['symbolSummary', dataset ?? '', cfg.pre ?? 'null', cfg.post ?? 'null'],
    queryFn: () => api.symbolSummary(cfg, dataset),
    staleTime: Infinity,
  });
}
```

Note: the dataset is added to the TanStack Query key so switching datasets invalidates the cache and triggers a refetch.

**`useAvailableWindows.ts`** — also accepts/reads dataset:

```typescript
export function useAvailableWindows(dataset?: string | null) {
  const storeDataset = useFilterStore(s => s.selectedDataset);
  const ds = dataset ?? storeDataset;
  return useQuery({
    queryKey: ["availableWindows", ds ?? ''],
    queryFn: async () => {
      const qs = ds ? `?dataset=${encodeURIComponent(ds)}` : "";
      const res = await fetch(`/api/windows${qs}`);
      if (!res.ok) throw new Error("Failed to fetch available windows");
      return res.json() as Promise<AvailableWindows>;
    },
    staleTime: Infinity,
  });
}
```

**`useInitializeWindows.ts`** — reads dataset from store when initializing:

```typescript
export function useInitializeWindows() {
  const { data: windows } = useAvailableWindows();
  const initializeWindows = useFilterStore((s) => s.initializeWindows);
  const dataset = useFilterStore(s => s.selectedDataset);
  // ... use dataset in initialization
}
```

**`useCategories.ts`** — categories are dataset-agnostic (same `categoriesParquet` regardless of dataset), so no change needed. However, if different datasets might have different symbol universes, categories should still be filtered accordingly. For now, categories are global.

### 4.10 Frontend: URL sync for dataset

**URL parameter approach:** On page load, read `?dataset=...` from the URL. If valid and available, set it in the store. If absent, use the default (first) dataset from `GET /api/datasets`. On dataset change via the dropdown, update the URL without a full page reload.

This can be implemented as a `useUrlSync` hook or inline in `App.tsx`:

```typescript
// App.tsx or Shell component
function DatasetUrlSync() {
  const selectedDataset = useFilterStore(s => s.selectedDataset);
  const setSelectedDataset = useFilterStore(s => s.setSelectedDataset);
  const resetAll = useFilterStore(s => s.resetAll);
  const { data: datasetsResponse } = useDatasets();

  // On mount: read from URL — guard against undefined response
  useEffect(() => {
    if (!datasetsResponse) return; // still loading
    const params = new URLSearchParams(window.location.search);
    const urlDs = params.get("dataset");
    if (urlDs && datasetsResponse.datasets.includes(urlDs)) {
      // Setting dataset before resetAll so resetAll preserves it
      setSelectedDataset(urlDs);
      // Reset all filters (preserves pre, post, and selectedDataset)
      resetAll();
    } else if (datasetsResponse.default) {
      setSelectedDataset(datasetsResponse.default);
    }
  }, [datasetsResponse, setSelectedDataset, resetAll]);

  // On change: update URL
  useEffect(() => {
    if (!selectedDataset) return;
    const url = new URL(window.location.href);
    url.searchParams.set("dataset", selectedDataset);
    window.history.replaceState({}, "", url.toString());
  }, [selectedDataset]);

  return null;
}
```

When a URL references a dataset that no longer exists (e.g., server restarted with fewer datasets), the effect silently falls back to default without crashing. A future enhancement could show a toast notification.

### 4.11 Frontend: header UI

**`client/src/App.tsx`** — add dataset selector to the `<Header>` component, positioned before the window selectors. When the dataset changes, reset all filters (except the dataset itself) since different datasets have different symbol universes, coverage ranges, and window offsets:

```typescript
function Header() {
  const selectedDataset = useFilterStore(s => s.selectedDataset);
  const setSelectedDataset = useFilterStore(s => s.setSelectedDataset);
  const resetAll = useFilterStore(s => s.resetAll);
  const { data: datasetsResponse } = useDatasets();
  const datasets = datasetsResponse?.datasets ?? [];

  return (
    <header style={{ ... }}>
      <h1>Coverage Explorer</h1>
      <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
        {datasets.length > 1 && (
          <label>
            Dataset:{" "}
            <select
              value={selectedDataset ?? datasets[0] ?? ""}
              onChange={e => {
                setSelectedDataset(e.target.value || null);
                // Reset all filters when dataset changes (different symbol
                // universes, coverage ranges, window offsets)
                // resetAll preserves pre, post, AND selectedDataset — but
                // we call it AFTER setSelectedDataset so the new dataset
                // is the one preserved.
                resetAll();
              }}
            >
              {datasets.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
        )}
        {/* existing window selectors ... */}
      </div>
    </header>
  );
}
```

When there's only one dataset (existing single-dir config), the dropdown is hidden — no UI change for single-dataset users.

### 4.12 Frontend: new `useDatasets` hook

**`client/src/hooks/useDatasets.ts`** — new file:

```typescript
import { useQuery } from "@tanstack/react-query";
import type { DatasetsResponse } from "@shared/types";

export function useDatasets() {
  return useQuery({
    queryKey: ["datasets"],
    queryFn: async () => {
      const res = await fetch("/api/datasets");
      if (!res.ok) throw new Error("Failed to fetch datasets");
      return res.json() as Promise<DatasetsResponse>;
    },
    staleTime: Infinity,
  });
}
```

### 4.13 Startup prefetch changes

**`StartupPrefetch`** in `App.tsx` must prefetch data for all datasets, or at minimum the current one. Simplest approach: prefetch for the current dataset only. When the user switches datasets, the first access will cold-load. Since caching is per-dataset (query key includes dataset), subsequent switches back are instant.

Alternatively, prefetch all datasets in the background. For N=4 datasets × ~35 window configs each, that's ~140 queries. Acceptable for a local tool but adds startup latency. **Recommendation**: prefetch only the current dataset. Accept ~1-2s cold load on first switch.

**Initialization dependency chain:** On page load, the dataset is unknown until `GET /api/datasets` returns. `useAvailableWindows()` must be dataset-aware, but on mount it can default to the first dataset (backward compatible). The order is:

1. `useDatasets()` fetches available datasets and default → populates store's `selectedDataset`
2. `useAvailableWindows(dataset)` fetches windows for that dataset → populates pre/post selectors
3. `useInitializeWindows()` sets default pre/post from the dataset-specific windows

If `useAvailableWindows` is called without a dataset arg, it defaults to the first dataset's windows.

### 4.14 Categories handling

The `categoriesParquet` config path stays as-is — it's dataset-independent. However, the server may want to validate that the categories file is compatible with the active dataset's symbol universe. For now, no change — the symbol summary query already handles missing symbols via LEFT JOIN. If a dataset has symbols not in the categories parquet, they show as "Uncategorized".

### 4.15 Demo data and "none" fallback

- Demo data remains a single directory (`demo-data/`) — it counts as its own dataset named `"demo-data"`.
- When no real datasets are configured/found and demo data is available, `GET /api/datasets` returns `["demo-data"]`.
- When nothing is available, returns `{ datasets: [], default: null }`.
- **Naming collision:** If a real dataset directory has the base name `"demo-data"` (unlikely but possible), skip the synthetic demo dataset to avoid ambiguity. A collision warning is logged at startup: `Dataset name "demo-data" conflicts with synthetic demo dataset`.

---

## 5. Implementation Plan

### Step 1a: Config type change + helpers

- Change `ServerConfig.ohlcvGapOutputDir` type to `string | string[]`
- Normalize to `string[]` during loading (handle both string and array; do NOT call `String()` on array)
- Validate each path via `existsSync`, filter out missing paths with warnings
- Detect duplicate base names, skip with warning
- Add `getDatasetPaths(): { name: string; path: string }[]`
- Add `getDatasetDir(name: string): string | null`
- Add `parseDataset(q: unknown): string | null` to new `server/src/datasetUtils.ts`

**Tests:** Config tests for array format, single-string backward compatibility, missing paths filtered; `datasetUtils` tests for `parseDataset`.

### Step 1b: db.ts path helpers

- Add optional `dataset` parameter as the **last** param to `prePath()` and `postPath()` in `db.ts` (after `baseDir`), preserving positional API
- Existing callers passing `baseDir` remain unchanged

**Tests:** db tests verifying dataset-aware path resolution (use a known dataset dir, verify produced path).

### Step 1c: startupSource.ts multi-dataset awareness

- Keep `getActiveDir()` returning the first dataset's path for backward compatibility
- Add `getDatasetDir(name)` lookup that routes dataset-aware callers use
- Fallback to demo only when ALL datasets are missing

**Tests:** `getDatasetDir()` returns correct path for valid name, null for invalid name. Property-based round-trip: `getDatasetDir(getDatasetPaths()[i].name) === getDatasetPaths()[i].path`.

### Step 2: New datasets route

- Create `server/src/routes/datasets.ts` with `GET /api/datasets`
- Register in `index.ts`
- Add `DatasetsResponse` type to `shared/types.ts`

**Tests:** Route test: GET /api/datasets returns sorted array and default.

### Step 3: Update server routes and queries

- Routes call `parseDataset()` from `datasetUtils.ts` to extract dataset from `req.query.dataset`
- Update all 7 query files to accept optional `dataset` parameter (as last param, preserves positional API)
- Update all 6 route files (coverage, gaps, presence, windows, categories, parseWindowConfig) to extract and pass dataset
- Update `windows.ts` route to accept `?dataset=` param for dataset-specific window discovery
- Update cache keys to include dataset name (use `:` separator only, e.g. `symbol-summary:scans_1781896705:24w:null`)
- Server cache pruning: on first request for a new dataset, clear all existing cache entries from the previous dataset to prevent unbounded memory growth

**Tests:**

- Update existing route tests to pass dataset param (or verify no-dataset default works)
- Add multi-dataset config tests (two fixture directories)
- Negative test: invalid dataset name returns 400
- Verify each endpoint works with explicit dataset param
- Verify windows endpoint returns correct offsets for each dataset
- Stale cache cross-contamination test: query dataset A, then dataset B, verify no A entries leak into B

### Step 4: Update window type generation

- Update `scripts/generate-window-types.mjs` to read `process.env["CONFIG_PATH"]` if set
- Handle `ohlcvGapOutputDir` as array (or single string, wrap to array)
- For each path in the array: resolve, scan, collect offsets
- Use `unionWindows()` reducer to merge all datasets' offsets
- Generate `windows.generated.ts` as before (union of all datasets)

### Step 5: Frontend store changes

- Add `selectedDataset: string | null` and `setSelectedDataset`
- Export default dataset helpers if needed

**Tests:** Update filterStore tests.

### Step 6: Frontend API client changes

- Add `datasets()` endpoint to client
- Add `datasetParam()` helper
- Add `dataset` arg to all API methods

**Tests:** Update client tests.

### Step 7: Frontend hooks changes

- Create `useDatasets.ts` hook
- Update all 14 existing hooks to read `selectedDataset` and pass to API
- Add dataset to all TanStack Query keys
- Update `useAvailableWindows` and `useInitializeWindows`

**Tests:** Update hook tests with dataset in mock handlers.

### Step 8: Frontend UI changes

- Add dataset selector to `Header` component in `App.tsx`
- Add `DatasetUrlSync` component for URL persistence
- Add `useInitializeWindows` dataset awareness
- Update `StartupPrefetch` to use current dataset

**Tests:** Component tests for dataset selector rendering/hiding, store integration.

### Step 9: E2E test

- Add a test that switches datasets and verifies the data changes (e.g., expected days differ)

### Step 10: Documentation updates

- Update `ARCHITECTURE.md` §4 (data sources — arrays, dataset endpoint)
- Update `BACKEND.md` §5–6 (query/route signatures, dataset param)
- Update `FRONTEND.md` §5–7 (store, hooks, header UI)
- Update `AGENTS.md` if needed
- Update `docs/research/demo-data-plan.md` if demo dataset naming changes

---

## 6. Testing Strategy

### Layer 1: SQL Query Tests (server/tests/queries/)

Goal: verify query functions work with dataset param.

- Create a second fixture directory (subset of the first, different symbol set or different data)
- Pass `dataset` to query functions and verify they read from the correct directory
- Verify default (no dataset) works with single-fixture-dir config

### Layer 2: HTTP Route Tests (server/tests/routes/)

Goal: verify dataset param flows through routes to queries.

- Use `useFixtureConfig()` with multi-directory config pointing at two fixture directories
- Test `GET /api/datasets` returns both
- Test each endpoint with explicit `dataset` param
- Test that omitting `dataset` uses the default (first) dataset
- Test invalid dataset name returns 400

### Layer 3: Component/Hook Tests (client/tests/)

Goal: verify store, hooks, and UI work together.

- `filterStore.test.ts`: verify `selectedDataset` state, `setSelectedDataset`, and that `resetAll` preserves `selectedDataset`
- `useDatasets.test.tsx`: verify hook fetches and returns datasets
- `useSymbolSummary.test.tsx`: verify dataset is in query key and passed to API
- `DatasetUrlSync` test (new or inline in App.test): verify URL→store sync on mount (valid dataset sets store, invalid dataset falls back to default, missing `datasetsResponse` guard prevents premature sync)
- `App.test.tsx` (new or extended): verify dataset selector renders with multiple datasets, hides with one; verify switching dataset calls `resetAll` (filters return to defaults)
- Filter-reset integration test: set coverage range and a gap threshold, switch dataset, verify they reset to defaults
- MSW handlers: update to include `/api/datasets` and dataset-aware handlers

### Layer 4: E2E Tests (tests/e2e/)

Goal: verify cross-layer integration.

- New test: navigate to app, switch dataset, verify data updates
- (This requires two dataset directories with distinguishable data)

---

## 7. Files Changed (Complete List)

### Modified files

| File | Change |
|------|--------|
| `server.config.json` | Array format example (optional, user edits) |
| `server/src/config.ts` | Array type, normalization, `getDatasetPaths()`, `getDatasetDir()` |
| `server/src/db.ts` | `prePath()`, `postPath()` accept optional `dataset` |
| `server/src/startupSource.ts` | `getDatasetDir()` lookup, keep `getActiveDir()` as first-dataset fallback |
| `server/src/routes/windows.ts` | Accept `dataset` param |
| `server/src/routes/coverage.ts` | Pass dataset through to queries |
| `server/src/routes/gaps.ts` | Pass dataset through to queries |
| `server/src/routes/presence.ts` | Pass dataset through to queries |
| `server/src/routes/categories.ts` | No change (categories are dataset-independent) |
| `server/src/datasetUtils.ts` | **NEW** — `parseDataset()` helper (shared by routes and parseWindowConfig) |
| `server/src/routes/parseWindowConfig.ts` | No change needed (dataset is handled externally by routes) |
| `server/src/index.ts` | Register datasets router |
| `server/src/cache.ts` | No change needed (callers include dataset in cache keys) |
| `server/src/queries/symbolSummary.ts` | Accept optional `dataset` param |
| `server/src/queries/gapStats.ts` | Accept optional `dataset` param |
| `server/src/queries/presenceData.ts` | Accept optional `dataset` param |
| `server/src/queries/symbolEvents.ts` | Accept optional `dataset` param |
| `server/src/queries/outsideWindow.ts` | Accept optional `dataset` param |
| `server/src/queries/yearMonthCoverage.ts` | Accept optional `dataset` param |
| `server/src/queries/categories.ts` | No change |
| `scripts/generate-window-types.mjs` | Scan array of directories |
| `shared/types.ts` | Add `DatasetsResponse` type |
| `shared/windows.generated.ts` | Regenerated (union of all datasets) |
| `client/src/store/filterStore.ts` | Add `selectedDataset`, `setSelectedDataset` |
| `client/src/api/client.ts` | Add `datasets()`, `datasetParam()`, dataset args |
| `client/src/App.tsx` | Dataset selector in Header, DatasetUrlSync, updated StartupPrefetch |
| `client/src/hooks/useSymbolSummary.ts` | Add dataset to query key and API call |
| `client/src/hooks/useGapStats.ts` | Same |
| `client/src/hooks/usePresenceData.ts` | Same |
| `client/src/hooks/useSymbolEvents.ts` | Same |
| `client/src/hooks/useOutsideWindow.ts` | Same |
| `client/src/hooks/useYearMonthCoverage.ts` | Same |
| `client/src/hooks/useCategories.ts` | No change |
| `client/src/hooks/useGlobalStats.ts` | Same (passes through) |
| `client/src/hooks/useAvailableWindows.ts` | Accept dataset, pass to API |
| `client/src/hooks/useInitializeWindows.ts` | Use dataset from store |
| `client/src/hooks/useActiveSymbol.ts` | No change |
| `client/src/hooks/useOrderedSelectedSymbols.ts` | No change |
| `client/src/hooks/useSymbolTabDateRange.ts` | No change |

### New files

| File | Purpose |
|------|---------|
| `server/src/datasetUtils.ts` | `parseDataset()` shared utility |
| `server/src/routes/datasets.ts` | `GET /api/datasets` handler |
| `client/src/hooks/useDatasets.ts` | TanStack Query hook for datasets |
| `docs/research/multi-dataset-support-plan.md` | This document |

### Test files

| File | Change |
|------|--------|
| `server/tests/config.test.ts` | Add array config tests, property-based round-trip invariant |
| `server/tests/routes/datasets.test.ts` | NEW — test dataset endpoint |
| `server/tests/routes/windows.test.ts` | Add dataset param tests |
| `server/tests/routes/coverage.test.ts` | Add dataset param tests |
| `server/tests/routes/gaps.test.ts` | Add dataset param tests |
| `server/tests/routes/presence.test.ts` | Add dataset param tests |
| `server/tests/datasetUtils.test.ts` | **NEW** — `parseDataset` returns null for invalid, name for valid |
| `client/tests/store/filterStore.test.ts` | Add dataset state tests, resetAll preserves dataset |
| `client/tests/api/client.test.ts` | Add dataset param tests |
| `client/tests/handlers.ts` | Add datasets handler |
| `client/tests/hooks/useSymbolSummary.test.tsx` | Add dataset key tests |
| `client/tests/hooks/useGapStats.test.tsx` | Same |
| `client/tests/hooks/useAvailableWindows.test.tsx` | Add dataset tests |
| `client/tests/hooks/useInitializeWindows.test.tsx` | Add dataset tests |
| `client/tests/components/DatasetUrlSync.test.tsx` | NEW — URL sync on mount, guard when datasets undefined, invalid dataset fallback |
| `client/tests/components/Header.test.tsx` | NEW — dataset selector renders/hides, filter reset on switch |
| `client/tests/hooks/useDatasets.test.tsx` | NEW — hook returns dataset list, handles error |
| `tests/e2e/app.spec.ts` | Add dataset switching test |

---

## 8. Open Questions

1. **Should the categories parquet also be dataset-specific?** Currently it's a single global file. If different datasets have different symbol universes, the categories may not cover all symbols. This is acceptable — missing symbols show as "Uncategorized". If this becomes a problem, we can add `categoriesParquet` as an array parallel to `ohlcvGapOutputDir` in a future PR.

2. **What happens when the user switches datasets and the new dataset has different window offsets?** The window selectors must refresh. This means `useAvailableWindows(dataset)` must be called with the new dataset, and the dropdown options update. If the currently selected pre/post offset doesn't exist in the new dataset, it falls back to the new dataset's defaults.

3. **Should switching a dataset reset all filters?** Yes — different datasets have different symbol universes, coverage ranges, etc. Resetting filters prevents stale/invalid filter values. The implementation resets filters both on dropdown change and on URL-sync mount (see §4.10–4.11).

4. **What about demo data as a dataset?** Demo data is a single directory; it should appear in the datasets dropdown when no real datasets are found. When real datasets exist, demos are not shown (unless the user explicitly adds `demo-data/` to the array, which they could).

5. **Could frequent dataset switching exhaust the server rate limiter?** The server rate-limits to 100 requests per 15 minutes. Each dataset switch invalidates the TanStack Query cache and triggers a cascade of fresh queries (~5–10 requests depending on the current tab). Rapid switching could hit the limit. **Resolution:** The rate limit is suitable for normal interactive use (≤1 switch per minute). If it becomes an issue in practice, increase the rate limit or relax it for local development.

6. **Does the global categories parquet align with each dataset's symbol universe?** When a dataset has symbols not in the global categories file, those symbols show as "Uncategorized" and the category filter offers options for non-existent symbols. **Resolution:** For now, accept this as a known UX limitation. A future PR could filter categories per-dataset by LEFT JOINing the categories parquet with the current dataset's summary table.

7. **Does cache memory grow unbounded with many datasets?** Cache TTL=0 means entries never expire. With N datasets × ~35 window configs × several endpoints, each with ~7200-row responses, memory usage grows linearly with dataset count. **Resolution:** Acceptable for local development (server lifetime is typically hours). If memory becomes a concern, implement LRU eviction or per-dataset cache pruning on dataset switch.

---

## 9. Commit Plan

For the incremental-development workflow, here's the commit order:

| # | Subject | Scope |
|---|---------|-------|
| 1a | Config: array type, helpers, normalization | config.ts, datasetUtils.ts, config tests |
| 1b | db.ts: dataset-aware path resolution | db.ts, db tests |
| 1c | startupSource: multi-dataset fallback | startupSource.ts, startupSource tests |
| 2 | Add GET /api/datasets endpoint + shared type | datasets route, shared/types.ts, route tests |
| 3 | Thread dataset param through all server routes and queries | All routes, all query files, cache pruning |
| 4 | Regenerate window types from union of all datasets | generate-window-types.mjs |
| 5 | Frontend: add dataset to store, API client, hooks | filterStore, api/client, all hooks |
| 6 | Frontend: dataset selector UI and URL sync | App.tsx, useDatasets hook |
| 7 | Update tests for dataset-aware behavior | All test files |
| 8 | Update documentation | ARCHITECTURE.md, BACKEND.md, FRONTEND.md |
| 9 | E2E test for dataset switching | app.spec.ts |

---

## 10. Migration Path

Existing single-dataset configurations require **zero changes**. The config loader normalizes a single string into a one-element array. The server's `GET /api/datasets` returns one dataset. The frontend hides the selector. All existing API calls work without the `dataset` param (defaults to first dataset).

Users who want multiple datasets edit `server.config.json` to change `ohlcvGapOutputDir` from a string to an array, then restart the server.
