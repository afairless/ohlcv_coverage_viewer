# Coverage Explorer — Frontend

**Document date:** 2026-06-11

Read `ARCHITECTURE.md` first for shared types, the API contract, and data source schemas.

---

## 1. Dependencies

```json
// client/package.json
{
  "name": "@coverage-explorer/client",
  "private": true,
  "scripts": {
    "dev":   "vite",
    "build": "vite build",
    "preview": "vite preview",
    "test":  "vitest run"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.0.0",
    "buffer":               "^6.0.3",
    "plotly.js":             "^2.35.0",
    "rc-slider":             "^11.1.9",
    "react":                 "^19.0.0",
    "react-dom":             "^19.0.0",
    "react-plotly.js":       "^2.6.0",
    "zustand":               "^5.0.0"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.4.0",
    "@testing-library/react":    "^16.0.0",
    "@testing-library/user-event": "^14.0.0",
    "@types/plotly.js":          "^2.33.0",
    "@types/react":              "^19.0.0",
    "@types/react-dom":          "^19.0.0",
    "@types/react-plotly.js":    "^2.6.0",
    "@vitejs/plugin-react":      "^4.0.0",
    "jsdom":                     "^25.0.0",
    "msw":                       "^2.0.0",
    "tailwindcss":               "^4.0.0",
    "typescript":                "^5.0.0",
    "vite":                      "^6.0.0",
    "vitest":                    "^3.0.0"
  }
}
```

---

## 2. TypeScript Configuration

```json
// client/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "paths": {
      "@shared/*": ["../shared/*"]
    }
  },
  "include": ["src/**/*", "../shared/**/*"],
  "exclude": ["node_modules"]
}
```

---

## 3. Vite Configuration

```typescript
// client/vite.config.ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': resolve(__dirname, '../shared'),
    },
  },
  optimizeDeps: {
    // Pre-bundle Plotly at dev-server startup to avoid slow cold loads
    include: ['plotly.js'],
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
});
```

---

## 4. API Client — `client/src/api/client.ts`

All `fetch` calls are centralized here. Components and hooks never call `fetch` directly.

```typescript
import type {
  WindowConfig, SymbolSummaryRow, GapStatsRow, PresenceRow,
  SymbolEventRow, OutsideWindowRow, YearMonthCoverageRow, SymbolCategory,
  DatasetsResponse,
} from '@shared/types';
import { windowConfigKey } from '@shared/types';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`API ${res.status}: ${path}`);
  return res.json() as Promise<T>;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status}: POST ${path}`);
  return res.json() as Promise<T>;
}

function wq(cfg: WindowConfig) { return windowConfigKey(cfg); }

function datasetParam(d?: string | null): string {
  return d ? `&dataset=${encodeURIComponent(d)}` : "";
}

export const api = {
  datasets:          () => get<DatasetsResponse>('/api/datasets'),

  symbolSummary:     (cfg: WindowConfig, dataset?: string | null) =>
    get<SymbolSummaryRow[]>(`/api/symbol-summary?${wq(cfg)}${datasetParam(dataset)}`),

  gapStats:          (cfg: WindowConfig, dataset?: string | null) =>
    get<GapStatsRow[]>(`/api/gap-stats?${wq(cfg)}${datasetParam(dataset)}`),

  yearMonthCoverage: (cfg: WindowConfig, symbols?: string[], dataset?: string | null) =>
    symbols
      ? postJson<YearMonthCoverageRow[]>(`/api/year-month-coverage?${wq(cfg)}${datasetParam(dataset)}`, { symbols })
      : get<YearMonthCoverageRow[]>(`/api/year-month-coverage?${wq(cfg)}${datasetParam(dataset)}`),

  presence:          (cfg: WindowConfig, symbols: string[], dataset?: string | null) =>
    postJson<PresenceRow[]>(`/api/presence?${wq(cfg)}${datasetParam(dataset)}`, { symbols }),

  symbolEvents:      (cfg: WindowConfig, symbols?: string[], dataset?: string | null) =>
    symbols
      ? postJson<SymbolEventRow[]>(`/api/symbol-events?${wq(cfg)}${datasetParam(dataset)}`, { symbols })
      : get<SymbolEventRow[]>(`/api/symbol-events?${wq(cfg)}${datasetParam(dataset)}`),

  outsideWindow:     (cfg: WindowConfig, symbols?: string[], dataset?: string | null) =>
    symbols
      ? postJson<OutsideWindowRow[]>(`/api/outside-window?${wq(cfg)}${datasetParam(dataset)}`, { symbols })
      : get<OutsideWindowRow[]>(`/api/outside-window?${wq(cfg)}${datasetParam(dataset)}`),

  categories:        () => get<SymbolCategory[]>('/api/categories'),
};
```

**Dataset parameter helper:** `datasetParam(d)` appends `&dataset=<name>` when a dataset is provided, or returns an empty string when omitted (backward compatible).

---

## 5. State Management — `client/src/store/filterStore.ts`

```typescript
import { create } from "zustand";

export type SymbolSortColumn =
 | "symbol"
 | "category"
 | "total_days"
 | "covered_days"
 | "coverage_pct"
 | "missing_days"
 | "symbol_event_count"
 | "symbol_event_count_no_gaps"
 | "symbol_event_no_gaps_pct"
 | "days_gap"
 | "first_date"
 | "last_date";

export interface SymbolSortSpec {
 column: SymbolSortColumn;
 direction: "asc" | "desc";
}

export interface FilterState {
 _initialized: boolean;
 _datasetReady: boolean;
 pre: string | null;
 post: string | null;
 selectedDataset: string | null;
 selectedSymbols: string[];
 selectedCategories: string[];
 coverageRange: [number, number];
 dateRange: [string, string] | null;
 symbolEventCountRange: [number, number];
 gapThreshold1: number;
 gapThreshold2: number;
 topNMode: "highest" | "lowest" | null;
 topN: number;
 symbolSearch: string;
 plotNScope: "filtered" | "selected";
 plotIScope: "filtered" | "selected";
 symbolSort: SymbolSortSpec | null;
 activeSymbol: string | null;

 setPre: (p: string | null) => void;
 setPost: (p: string | null) => void;
 setSelectedSymbols: (s: string[]) => void;
 toggleSymbol: (s: string) => void;
 setSelectedCategories: (c: string[]) => void;
 setCoverageRange: (r: [number, number]) => void;
 setDateRange: (r: [string, string] | null) => void;
 setSymbolEventCountRange: (r: [number, number]) => void;
 setGapThreshold1: (n: number) => void;
 setGapThreshold2: (n: number) => void;
 setTopNMode: (m: "highest" | "lowest" | null) => void;
 setTopN: (n: number) => void;
 setSymbolSearch: (s: string) => void;
 setPlotNScope: (s: "filtered" | "selected") => void;
 setPlotIScope: (s: "filtered" | "selected") => void;
 setSymbolSort: (s: SymbolSortSpec | null) => void;
 toggleSymbolSort: (column: SymbolSortColumn) => void;
 setSelectedDataset: (d: string | null) => void;
 setActiveSymbol: (s: string | null) => void;
 initializeWindows: (
  defaultPre: string | null,
  defaultPost: string | null,
 ) => void;
 resetAll: () => void;
}

export const DEFAULTS = {
 selectedDataset: null as string | null,
 selectedSymbols: [] as string[],
 selectedCategories: [] as string[],
 coverageRange: [0, 1] as [number, number],
 dateRange: null as [string, string] | null,
 symbolEventCountRange: [0, Number.POSITIVE_INFINITY] as [number, number],
 gapThreshold1: 5,
 gapThreshold2: 21,
 topNMode: null as "highest" | "lowest" | null,
 topN: 20,
 symbolSearch: "",
 plotNScope: "filtered" as "filtered" | "selected",
 plotIScope: "filtered" as "filtered" | "selected",
 symbolSort: null as SymbolSortSpec | null,
 activeSymbol: null as string | null,
};

export const useFilterStore = create<FilterState>((set) => ({
 _initialized: false,
 _datasetReady: false,
 pre: null,
 post: null,
 ...DEFAULTS,
 setPre: (p) =>
  set((st) => ({
   pre:
    p === null && st.post === null && st._initialized
     ? st.pre
     : p,
  })),
 setPost: (p) =>
  set((st) => ({
   post:
    p === null && st.pre === null && st._initialized
     ? st.post
     : p,
  })),
 setSelectedSymbols: (s) => set({ selectedSymbols: s }),
 toggleSymbol: (s) =>
  set((st) => ({
   selectedSymbols: st.selectedSymbols.includes(s)
    ? st.selectedSymbols.filter((x) => x !== s)
    : [...st.selectedSymbols, s],
  })),
 setSelectedCategories: (c) => set({ selectedCategories: c }),
 setCoverageRange: (r) => set({ coverageRange: r }),
 setDateRange: (r) => set({ dateRange: r }),
 setSymbolEventCountRange: (r) => set({ symbolEventCountRange: r }),
 setGapThreshold1: (n) => set({ gapThreshold1: n }),
 setGapThreshold2: (n) => set({ gapThreshold2: n }),
 setTopNMode: (m) => set({ topNMode: m }),
 setTopN: (n) => set({ topN: n }),
 setSymbolSearch: (s) => set({ symbolSearch: s }),
 setPlotNScope: (s) => set({ plotNScope: s }),
 setPlotIScope: (s) => set({ plotIScope: s }),
 setSymbolSort: (s) => set({ symbolSort: s }),
 toggleSymbolSort: (column) =>
  set((st) => {
   const current = st.symbolSort;
   if (!current || current.column !== column) {
    return { symbolSort: { column, direction: "asc" } };
   }
   if (current.direction === "asc") {
    return { symbolSort: { column, direction: "desc" } };
   }
   return { symbolSort: null };
  }),
 setSelectedDataset: (d) =>
  set((st) => ({
   selectedDataset: d,
   _datasetReady: st.selectedDataset !== d ? false : st._datasetReady,
  })),
 setActiveSymbol: (s) => set({ activeSymbol: s }),
 initializeWindows: (defaultPre, defaultPost) =>
  set({
   pre: defaultPre,
   post: defaultPost,
   _initialized: true,
   _datasetReady: true,
  }),
 resetAll: () =>
  set((st) => ({
   ...DEFAULTS,
   pre: st.pre,
   post: st.post,
   selectedDataset: st.selectedDataset,
   _initialized: true,
   _datasetReady: st._datasetReady,
  })),
}));
```

### Filter composition rules

All active filters compose with AND. Applied in this order when building the visible symbol list:

1. **Category filter** — if `selectedCategories` is non-empty, symbol must have at least one matching category
2. **Coverage range** — `coverage_rate >= coverageRange[0] && coverage_rate <= coverageRange[1]`
3. **Symbol Event count range** — `symbol_event_count >= symbolEventCountRange[0] && symbol_event_count <= symbolEventCountRange[1]`
4. **Symbol search** — symbol starts with `symbolSearch` (case-insensitive prefix match)
5. **Top-N mode** — if `topNMode` is non-null, replace the full list with the top/bottom `topN` symbols sorted by `coverage_rate` (after all other filters above are applied)

Quick-filter buttons are shortcuts that call `setCoverageRange` with preset values:

| Button | Range | Selects |
|--------|-------|---------|
| Zero | `[0, 0]` | exactly 0% coverage |
| Non-Zero | `[0.0001, 1]` | any coverage > 0% |
| Full | `[1, 1]` | exactly 100% coverage |
| Non-Full | `[0, 0.9999]` | any coverage < 100% |
| Low, Partial | `[0.0001, 0.2499]` | > 0% and < 25% |
| Middle | `[0.25, 0.7499]` | ≥ 25% and < 75% |
| High, Partial | `[0.75, 0.9999]` | ≥ 75% and < 100% |

`selectedSymbols` is independent of the visible list — it persists across filter changes. A symbol can be selected even if it's filtered out of the sidebar list.

`useGlobalStats` applies filters 1–3 only (text search and top-N are sidebar UI controls, not semantic data filters). The GlobalStats panel always shows the category/coverage/scan-count filtered universe.

---

## 6. Data Fetching Hooks

All hooks use TanStack Query with `staleTime: Infinity`. Data does not change while the server is running. Cache keys are tuples using `pre ?? 'null'` and `post ?? 'null'` strings to distinguish all 35 configs unambiguously.

### `useDatasets.ts`

Fetches the list of available datasets from `GET /api/datasets`. Used by the header dropdown and URL sync.

```typescript
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";

export function useDatasets() {
  return useQuery({
    queryKey: ["datasets"],
    queryFn: () => api.datasets(),
    staleTime: Infinity,
  });
}
```

### `useSymbolSummary.ts`

Now reads `selectedDataset` from store and includes it in query keys for automatic cache invalidation on dataset switch.

```typescript
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';
import type { WindowConfig } from '@shared/types';

export function useSymbolSummary(configOverride?: WindowConfig) {
  const pre     = useFilterStore(s => s.pre);
  const post    = useFilterStore(s => s.post);
  const dataset = useFilterStore(s => s.selectedDataset);
  const cfg     = configOverride ?? { pre, post };
  return useQuery({
    queryKey: ['symbolSummary', dataset ?? '', cfg.pre ?? 'null', cfg.post ?? 'null'],
    queryFn:  () => api.symbolSummary(cfg, dataset),
    staleTime: Infinity,
  });
}
```

### `useGapStats.ts`

Same dataset-aware pattern.

```typescript
export function useGapStats(configOverride?: WindowConfig) {
  const pre     = useFilterStore(s => s.pre);
  const post    = useFilterStore(s => s.post);
  const dataset = useFilterStore(s => s.selectedDataset);
  const cfg     = configOverride ?? { pre, post };
  return useQuery({
    queryKey: ['gapStats', dataset ?? '', cfg.pre ?? 'null', cfg.post ?? 'null'],
    queryFn:  () => api.gapStats(cfg, dataset),
    staleTime: Infinity,
  });
}
```

### `usePresenceData.ts`

Only fires when at least one symbol is selected. Dataset-aware.

```typescript
export function usePresenceData() {
  const pre     = useFilterStore(s => s.pre);
  const post    = useFilterStore(s => s.post);
  const dataset = useFilterStore(s => s.selectedDataset);
  const symbols = useFilterStore(s => s.selectedSymbols);
  return useQuery({
    queryKey: ['presence', dataset ?? '', pre ?? 'null', post ?? 'null', [...symbols].sort()],
    queryFn:  () => api.presence({ pre, post }, symbols, dataset),
    staleTime: Infinity,
    enabled: symbols.length > 0,
  });
}
```

### `useSymbolEvents.ts`

Pass `symbols` to fetch a filtered subset (Symbol Timelines tab). Omit `symbols` to fetch all (Plot I). Dataset-aware.

```typescript
export function useSymbolEvents(symbols?: string[]) {
  const pre     = useFilterStore(s => s.pre);
  const post    = useFilterStore(s => s.post);
  const dataset = useFilterStore(s => s.selectedDataset);
  return useQuery({
    queryKey: ['symbolEvents', dataset ?? '', pre ?? 'null', post ?? 'null', symbols ?? 'all'],
    queryFn:  () => api.symbolEvents({ pre, post }, symbols, dataset),
    staleTime: Infinity,
  });
}
```

### `useOutsideWindow.ts`, `useYearMonthCoverage.ts`, `useCategories.ts`

Follow the same dataset-aware pattern: read `dataset` from the store, include `dataset ?? ''` as the first element of the query key, and pass `dataset` to the API call. `useCategories` takes no dataset argument (categories are dataset-independent).

Note: Unlike GET variants where symbols are optional (omit to fetch all), POST variants for symbol-events and outside-window **require** `symbols` in the request body (returns 400 if absent).

### `useGlobalStats.ts`

Derives all GlobalStats panel values from already-cached query results. Returns `null` while either dataset is loading. Applies category, coverage-range, and symbol-events-range filters.

Returns `daysCoverageRate` (`daysPresent / expectedDays`, 0–1 ratio) alongside `daysPresent` and `expectedDays`; displayed as "Coverage" in the Days column.

```typescript
export function useGlobalStats(): GlobalStats | null {
  const pre                = useFilterStore(s => s.pre);
  const post               = useFilterStore(s => s.post);
  const selectedCategories = useFilterStore(s => s.selectedCategories);
  const coverageRange      = useFilterStore(s => s.coverageRange);
  const symbolEventCountRange = useFilterStore(s => s.symbolEventCountRange);
  const gapThreshold1      = useFilterStore(s => s.gapThreshold1);
  const gapThreshold2      = useFilterStore(s => s.gapThreshold2);

  const { data: allSymbols } = useSymbolSummary();
  const { data: gapStats }   = useGapStats();
  const { data: categories } = useCategories();

  return useMemo(() => {
    if (!allSymbols || !gapStats) return null;
    // ... (filter + aggregate logic unchanged) ...
    return {
      config: { pre, post },
      symbolsShown: filtered.length, symbolsTotal: allSymbols.length,
      // ... remaining fields unchanged
    };
  }, [allSymbols, gapStats, categories, pre, post,
      selectedCategories, coverageRange, symbolEventCountRange, gapThreshold1, gapThreshold2]);
}
```

### `useAvailableWindows.ts`

Fetches `GET /api/windows` once at startup (`staleTime: Infinity`). Accepts an optional `dataset` parameter to fetch windows for a specific dataset. When omitted, reads dataset from the filter store.

```typescript
import { useQuery } from "@tanstack/react-query";
import { useFilterStore } from "../store/filterStore";
import type { AvailableWindows } from "@shared/types";

export function useAvailableWindows(dataset?: string | null) {
  const storeDataset = useFilterStore(s => s.selectedDataset);
  const ds = dataset ?? storeDataset;
  return useQuery({
    queryKey: ["availableWindows", ds ?? ""],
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

### `useInitializeWindows.ts`

One-shot effect that runs at app startup. Reads `GET /api/windows` (via `useAvailableWindows(dataset)`) and calls `initializeWindows()` on the filter store to set `pre`/`post`/`_initialized` from the server's defaults. Now reads `selectedDataset` from the store and passes it to `useAvailableWindows` so windows are fetched for the correct dataset.

```typescript
import { useEffect } from "react";
import { useAvailableWindows } from "./useAvailableWindows";
import { useFilterStore } from "../store/filterStore";

export function useInitializeWindows() {
 const dataset = useFilterStore((s) => s.selectedDataset);
 const { data: windows } = useAvailableWindows(dataset);
 const initializeWindows = useFilterStore((s) => s.initializeWindows);

 useEffect(() => {
  if (!windows) return;
  if (windows.preOffsets.length === 0 && windows.postOffsets.length === 0)
   return;
  initializeWindows(windows.defaultPre, windows.defaultPost);
 }, [windows, initializeWindows]);
}
```

### Startup prefetch

In `App.tsx`, prefetch at startup so the Across Windows tab is populated without user interaction. Query keys and API calls now include the dataset for dataset-aware caching.

```typescript
import { useQueryClient } from '@tanstack/react-query';
import { buildAllWindowConfigs } from '@shared/types';
import { useAvailableWindows } from './hooks/useAvailableWindows';
import { useFilterStore } from './store/filterStore';
import { api } from './api/client';

function StartupPrefetch() {
  const qc = useQueryClient();
  const { data: windows } = useAvailableWindows();
  const dataset = useFilterStore((s) => s.selectedDataset);
  useEffect(() => {
    if (!windows) return;
    const allConfigs = buildAllWindowConfigs(windows);
    for (const cfg of allConfigs) {
      qc.prefetchQuery({
        queryKey: ['symbolSummary', dataset ?? '', cfg.pre ?? 'null', cfg.post ?? 'null'],
        queryFn:  () => api.symbolSummary(cfg, dataset),
        staleTime: Infinity,
      });
    }
    for (const pre of windows.preOffsets) {
      qc.prefetchQuery({
        queryKey: ['gapStats', dataset ?? '', pre, 'null'],
        queryFn:  () => api.gapStats({ pre, post: null }, dataset),
        staleTime: Infinity,
      });
    }
  }, [qc, windows, dataset]);
  return null;
}
```

---

## 7. Application Layout

```
┌─────────────────────────────────────────────────────────────────┐
│  Coverage Explorer   Pre-SymbolEvent: [24w ▼]  Post-SymbolEvent: [off ▼]     │
├───────────────┬─────────────────────────────────────────────────┤
│  SIDEBAR      │  [Overview] [Symbol Timelines] [Broad Trends]   │
│               │  [Across windows]                               │
│               │─────────────────────────────────────────────────│
│  [symbol      │  Overview tab only:                             │
│   search]     │  ┌── GlobalStats panel ──────────────────────┐  │
│  Symbol list  │  │  Pre: 24w  Post: off  Symbols: 847 / 7,167 │  │
│  (checkboxes) │  │  Mean: 42.1%  Zero: 2,422  Full: 0        │  │
│  with coverage│  │  Gap > [5] days: 61%                      │  │
│  % label      │  └───────────────────────────────────────────┘  │
│  ───────────  │                                                  │
│  Sector       │  Tab content (see Section 8)                    │
│  [▸ Sector ▼] │                                                  │
│    ☐ Select   │                                                  │
│      all      │                                                  │
│    ☐ sub-sec  │                                                  │
│    ☐ sub-sec  │                                                  │
│  [▸ Sector ▼] │                                                  │
│    [Clear]    │                                                  │
│  ───────────  │                                                  │
│  Coverage     │                                                  │
│  [0%═════100%]│                                                  │
│  (rc-slider)  │                                                  │
│  ───────────  │                                                  │
│  Scan inter-  │                                                  │
│  vals [0═N]   │                                                  │
│  (rc-slider)  │                                                  │
│  ───────────  │                                                  │
│  Quick filter │                                                  │
│  [Zero] [Non- │                                                  │
│  Zero] [Full] │                                                  │
│  [Non-Full]   │                                                  │
│  [Low,Part]   │                                                  │
│  [Middle]     │                                                  │
│  [High,Part]  │                                                  │
│  ───────────  │                                                  │
│  Top-N        │                                                  │
│  [highest▼] N │                                                  │
│  ───────────  │                                                  │
│  Select Random│                                                  │
│  [Button] [N] │                                                  │
│  ───────────  │                                                  │
│  [Reset all]  │                                                  │
└───────────────┴─────────────────────────────────────────────────┘
```

Two window selectors (`Pre-SymbolEvent [24w ▼]` and `Post-SymbolEvent [off ▼]`) live in the header only — there are no duplicates in the sidebar. At least one must be non-off at all times; the "off" option is disabled in each dropdown when the other is already off. All sidebar filters and the header selectors write to the same Zustand store (`pre`, `post`) and affect all tabs.

The sidebar uses [`rc-slider`](https://github.com/schrodinger/rc-slider) for the Coverage range and Symbol Event count range sliders (not native HTML `<input type="range">`). Categories are displayed as an expandable sector tree: each sector header can be clicked to expand/collapse its list of sub-sectors; the checkbox on each sector header controls all its sub-sectors (tri-state: checked, indeterminate, unchecked). A "Select all" checkbox at the top toggles every sub-sector on/off at once, and a "Clear" button deselects all. The "Select Random" button picks `N` unselected symbols from the currently visible list using Fisher-Yates shuffle.

`data-testid` attributes required on: `global-stats`, `expected-days`, `days-coverage-rate`, `pre-select`, `post-select`, `dataset-select`, `symbol-search`, `tab-overview`, `tab-symbol`, `tab-trends`, `tab-compare`, `symbol-list`, `category-list`, `clear-categories`, `select-random-button`, `select-random-n`, `gap-threshold-1`, `gap-threshold-2`, `pct-above-threshold-1`, `pct-above-threshold-2`. Keep these stable across refactors. Note that the visible tab labels ("Symbol Timelines", "Broad Trends", "Across windows") differ from the testId slugs — this is intentional.

---

## 8. Plots

### 8.1 Overview Tab — A, B, C, D, O

**Plot A — Coverage Distribution Histogram**  
Source: `useSymbolSummary` filtered client-side to visible symbols. `type: 'histogram'`, `x: coverage_rate[]`, `xbins.size: 0.05`. Color the zero-coverage bin distinctly. `onClick` handler: set `selectedSymbols` to the symbols in the clicked bin.

**Plot B — Coverage Band Treemap**  
Source: same. `type: 'treemap'`, six bands: 0%, 1–25%, 25–50%, 50–75%, 75–<100%, 100%. Cell area = symbol count, colour = gradientColor(t) from `coverageGradient.ts` (red → yellow → green). Each cell shows label, count, and percentage of total. `onClick`: call `setCoverageRange` with the clicked band's bounds.

**Plot C — Year-Month Coverage Heatmap**  
Source: `useYearMonthCoverage`. Use `buildYearMonthMatrix()` (Section 10) to pivot flat rows into a 2D grid. `type: 'heatmap'`, x = month labels (1–12), y = year labels, z = coverage rates (null for missing months). `onClick`: call `setDateRange` with the first and last day of the clicked month.

**Plot D — Top-N / Bottom-N Symbol Bar Chart**  
Source: `useSymbolSummary` joined client-side with `useGapStats` (`Map<symbol, GapStatsRow>`). Horizontal bars, N adjustable (5–50). Toggle button switches the sort key between `coverage_rate` and `longest_gap`. Sort the N rows by the active key descending (best) or ascending (worst). `onClick`: add symbol to `selectedSymbols`.

**Plot O — Gap Length Distribution Histogram (overview, aggregate)**  
Source: `useGapStats` filtered to visible symbols. `type: 'histogram'`, `x: longest_gap[]`, `xbins.size: 1`. Add reference lines (shapes) at x=5, x=21, x=63. `onClick`: add matching symbols to `selectedSymbols`.

---

### 8.2 Symbol Timelines Tab — E, F, I, H

Plots E, F, and H require at least one selected symbol. Plot I is always visible regardless of selection (it has its own scope toggle).

**Plot E — Presence/Absence Timeline**  
Source: `usePresenceData` + `useOutsideWindow`. Core plot — see `buildTimelineMatrix()` in Section 10.  

Colorscale with three sentinel zones (zmin: -2, zmax: 1):

| Value | Meaning | Color |
|-------|---------|-------|
| -2 | Download error (OHLCV fetch failed, daily res. only) | Black |
| -1 | Date outside all Symbol Event windows | Gray |
| 0 | In Symbol Event window, OHLCV absent | Red |
| 0–1 | Coverage ratio in bucket (present / total) | Red → Yellow → Green |
| null | Date exists in neither dataset for this symbol | Blank |

This replaces the old discrete Z={0,1,2} scheme with a continuous [0,1] coverage ratio per bucket. The gray sentinel at z=-1 and black sentinel at z=-2 are clamped via `zmin: -2, zmax: 1` with hard stops in the colorscale.

Per-plot controls: resolution dropdown (Day / Week / Month / 30-day); "Clear date range" button when `dateRange` is set. Outside-window overlay is always on.

When `dateRange` is non-null, a semi-transparent Plotly shape overlay (vrect) spans the two dates. The full timeline remains visible — the overlay is purely visual.

For > ~30 symbols the heatmap becomes unreadable — show a warning.

**Plot F — Symbol Event Coverage Bar Chart**  
Source: `useSymbolEvents(selectedSymbols)`. One bar per interval for the active symbol. `type: 'bar'`, `x: end_date`, `y: dates_present / total_dates`. Color: `gradientColor(coverage_rate)` from `client/src/utils/coverageGradient.ts` — red (0%) → yellow (50%) → green (100%). `xRange` prop pins the x-axis to the same date extent as Plots E and I. `onClick`: set `dateRange` to the scan-end date, which draws an overlay on Plot E highlighting that interval.

**Plot I — Symbol Event Coverage Scatter**  
Source: `useSymbolEvents()` (no `symbols` arg → all 278K rows). `type: 'scattergl'` (WebGL required at this scale). `x: end_date`, `y: dates_present / total_dates`. Color: `gradientColor(coverage_rate)` — same red→yellow→green ramp as Plots E and F. `xRange` prop aligns the x-axis with Plots E and F. Plotly's `onSelected` callback (lasso/box): update `selectedSymbols` to the symbols in the selection.

A **Scope toggle** above the plot reads `plotIScope` from the filter store: "All filtered" (default) shows all scan rows; "Selected only" filters to rows where `symbol` is in `selectedSymbols`. Empty-state shown when "Selected only" is active but no symbols are selected. **Plot I renders even when no symbols are selected** — the scope toggle lets users see the full scan history before making a selection.

> **Performance note:** 278K rows × ~125 bytes/row ≈ 35 MB JSON on initial load. This is acceptable for a local tool on loopback (typically 1–3 s). TanStack Query caches the response; subsequent tab switches are instant. Do not set `staleTime` shorter than `Infinity` for this endpoint.

**Plot H — Gap Length Distribution (per symbol)**  
Source: `usePresenceData` for one symbol — run `computeGapRuns()` (Section 10) client-side. `type: 'histogram'`, x = run lengths. Shows the tail distribution for the selected symbol.

**Symbol Statistics Card** (one per selected symbol):

```
┌─── spy ─────────────────────────────────┐
│  Category:    Broad Market ETF          │
│  Coverage:    98.0%  (944 / 963 days)   │
│  Missing:     19 days                   │
│  Longest gap: 3 consecutive days        │
│  Scan intervals: 278                    │
│  Fully covered: 94.1% of intervals      │
│  First OHLCV:   2023-01-09             │
│  Last OHLCV:    2026-05-22             │
└─────────────────────────────────────────┘
```

Coverage and interval stats come from `useSymbolSummary`. Longest gap from `useGapStats`. First/last OHLCV from `usePresenceData` (min/max `date` where `ohlcv_present = true`). Category: join `selectedSymbols` with `useCategories` data; show all categories if multiple; "Uncategorized" if absent. Side-by-side for ≤4 symbols, scroll vertically for more.

---

### 8.3 Broad Trends Tab — J, K (tab label: "Broad Trends", component: `TrendsTab`, testId: `tab-trends`)

**Plot J — Monthly Coverage by Category**  
Source: same scan interval data aggregated monthly. Title: "Plot J — Monthly coverage: Categories". One line per sub-sector in `symbol_industry_df.parquet` plus one aggregate "all symbols" line (black, width 3). Symbols in multiple sub-sectors appear in each.

**Plot K — Fully-Covered Interval Rate by Year**  
Source: scan interval data grouped by `end_date.slice(0,4)`. One `type: 'bar'` per year. `xaxis: { type: 'category' }` is required to prevent Plotly from treating year strings as numbers and adding decimal tick marks (e.g. 2023.5). This plot appears only in the Scan tab; the Across windows tab has its own per-window variants (Plot M, N).

---

### 8.4 Across Windows Tab — M, N

The available window configs are **dynamic** — determined at runtime by `buildAllWindowConfigs()` from the offsets returned by `GET /api/windows`. With real pipeline data (5 pre × 5 post = 11 configs: 5 pre-only, 25 combined, 5 post-only = 35 total). With demo data (3 pre × 2 post) this drops to 11 configs: `3 pre-only + 3×2 combined + 2 post-only = 11`. All code uses `buildAllWindowConfigs()` and `PRE_OFFSETS.length`/`POST_OFFSETS.length` rather than hard-coded values.

All configs' symbol summaries are available from the startup prefetch. Gap stats are prefetched only for the pre-SymbolEvent-only configs. Use `queryClient.getQueryData(['symbolSummary', cfg.pre ?? 'null', cfg.post ?? 'null'])` for each config, or call `useSymbolSummary(cfg)` with override in a loop.

Rendering order: Plot N → Plot M → Comparison Table.

**Plot N — Cross-Window Band Heatmap**  
Grid dimensions depend on the number of window configs. With real data: 6×35. With demo data: 6×11. x = all window configs via `buildAllWindowConfigs(windows).map(windowConfigLabel)`, y = coverage bands (0%, 1–25%, 25–50%, 50–75%, 75–<100%, 100%). Cell color = symbol count. x-axis label "Window", y-axis label "Coverage band". `yaxis: { automargin: true }` prevents tick-label/title overlap.

Divider lines separate groups: pre-only | combined (pre × post sub-groups) | post-only. Positions are computed from array lengths — no hard-coded values:

```typescript
const nPre  = PRE_OFFSETS.length;
const nPost = POST_OFFSETS.length;
const dividerXs: number[] = [
  nPre - 0.5,                                              // after pre-only group
  ...Array.from({ length: nPre }, (_, i) =>
    nPre + (i + 1) * nPost - 0.5),                        // after each combined sub-group
];
// shapes in Plotly layout:
shapes: dividerXs.map((x) => ({
  type: 'line', xref: 'x', yref: 'paper',
  x0: x, x1: x, y0: 0, y1: 1,
  line: { color: 'black', width: 2 },
})),
```

A toggle above the plot controls the symbol universe: **"All filtered"** (default) counts the same filtered universe as GlobalStats across all configs; **"Selected only"** counts only `selectedSymbols`. Read `plotNScope` from the filter store and use the appropriate list. When `plotNScope === 'selected'` and `selectedSymbols` is empty, show a "No symbols selected" empty state rather than rendering an all-zero chart.

**Plot M — Coverage Rate vs Window Length Line Chart**  
Compares the pre-SymbolEvent-only configs (e.g., 3 for demo, 5 for real data). X = window length in weeks (numeric). Y = `coverage_rate`. One line per selected symbol plus one aggregate "all symbols (mean)" line styled black, width 3. x-axis label "Window (weeks)", y-axis label "Coverage (proportion)".

**Window Comparison Table**  
Compares the pre-SymbolEvent-only configs. Reads cached `symbolSummary` data from `queryClient.getQueryData()`; each cell shows the coverage percentage with a sub-row of `dates_present / total_dates`. No color-scale or mode toggle.

---

## 9. Symbol Categories File

Category data is sourced from `stock_data03/2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet`, loaded once per server lifetime. The SQL query normalizes symbol case (`LOWER`) and handles null sub-sectors via `COALESCE`. The frontend receives `{ symbol, sector, sub_sector }` rows. Any symbol absent from the parquet shows "Uncategorized" in the stats card.

The Sidebar's category filter populates an expandable sector tree from `useCategories()` data, grouping symbols by `sector` then `sub_sector`. Each sector header shows a tri-state checkbox (checked/unchecked/indeterminate) and a symbol count. Clicking a sector header collapses/expands its sub-sector list. A "Select all" checkbox at the top of the tree toggles every sub-sector; a "Clear" button deselects all.

---

## 10. Key Algorithms and Implementation Notes

### `sectorPalette` — `client/src/utils/sectorPalette.ts`

20-color qualitative palette (Tableau-20-inspired) for sector-level traces, plus helpers for sub-sector shading and readable text-on-background colors.

```typescript
export const SECTOR_COLORS: string[] = [
 "#4e79a7", "#59a14f", "#f28e2b", "#e15759", "#b07aa1",
 "#76b7b2", "#ff9da7", "#9c755f", "#bab0ac", "#edc948",
 "#af7aa1", "#86b7d9", "#f08e2b", "#c75a5a", "#9e755f",
 "#babbac", "#edc938", "#4979a7", "#59a13f", "#e25749",
];

// Generate a shade of a base colour by varying lightness (HSL interpolation)
export function shadeOfColor(
 hex: string, index: number, total: number, alpha: number = 1,
): string { /* ... */ }

// Get a readable (light or dark) text colour for a given background hex
export function textColorForBackground(hex: string): string { /* ... */ }
```

### `computeGapRuns` — `client/src/utils/gaps.ts`

Used by Plot H. Pure function, fully unit-testable.

```typescript
import type { PresenceRow } from '@shared/types';

export function computeGapRuns(rows: PresenceRow[]): number[] {
  const runs: number[] = [];
  let count = 0;
  for (const row of rows) {
    if (!row.ohlcv_present) {
      count++;
    } else if (count > 0) {
      runs.push(count);
      count = 0;
    }
  }
  if (count > 0) runs.push(count);
  return runs;
}
```

### `buildTimelineMatrix` — `client/src/utils/timeline.ts`

Used by Plot E. Builds the Z matrix for `type: 'heatmap'`. Supports multiple temporal resolutions (day, week, month, 30-day) and two sentinel values for special cell states.

**Sentinel constants:**

```typescript
export const OUTSIDE_WINDOW_Z = -1;   // Gray cells: dates outside all Symbol Event windows
export const DOWNLOAD_ERROR_Z = -2;   // Black cells: OHLCV fetch failed (daily only)
```

**Resolution types:**

```typescript
export type TimelineResolution = 'day' | 'week' | 'month' | '30day';
```

- `day` — one bucket per calendar day. Download errors are tracked via `absentWithError`; a cell with any download_error row outputs `DOWNLOAD_ERROR_Z`.
- `week` / `month` — ISO week or calendar-month buckets. Coverage = present / total. Download errors merge into the coverage ratio.
- `30day` — fixed-size 30-day buckets anchored at the earliest date in the dataset.

**Bucket utility functions:**

```typescript
export function bucketDate(date: string, resolution: TimelineResolution, anchor?: string): string;
export function bucketStartDate(key: string, resolution: TimelineResolution): string;
```

`bucketDate` maps a date to its bucket key. `bucketStartDate` reverses the mapping so the x-axis can use continuous date typing and align with Plot F.

**`buildTimelineMatrix` adds a `resolution` parameter and uses coverage ratios instead of discrete Z values:**

```typescript
export function buildTimelineMatrix(
  presenceRows: PresenceRow[],
  outsideRows: OutsideWindowRow[],
  symbols: string[],
  showOutsideWindow: boolean,
  resolution: TimelineResolution = 'day'
): TimelineMatrix {
  // Group by (symbol, bucket), tracking present count, total count,
  // and whether any day in the bucket has download_error=true
  const inScanCounts = new Map<
    string, { present: number; total: number; absentWithError: boolean }
  >();

  for (const r of presenceRows) {
    const b = bucketDate(r.date, resolution, anchor);
    const cur = inScanCounts.get(`${r.symbol}|${b}`)
      ?? { present: 0, total: 0, absentWithError: false };
    cur.total++;
    if (r.ohlcv_present) cur.present++;
    if (resolution === 'day' && r.download_error) cur.absentWithError = true;
    inScanCounts.set(`${r.symbol}|${b}`, cur);
  }

  // Build Z: coverage ratio (0–1), DOWNLOAD_ERROR_Z, OUTSIDE_WINDOW_Z, or null
  const z = symbols.map(sym => x.map(b => {
    const inScan = inScanCounts.get(`${sym}|${b}`);
    if (inScan && inScan.absentWithError) return DOWNLOAD_ERROR_Z;
    if (inScan && inScan.total > 0) return inScan.present / inScan.total;
    if (showOutsideWindow && outsideOnly.has(key)) return OUTSIDE_WINDOW_Z;
    return null;
  }));

  return { x, y: symbols, z };
}
```

### `buildYearMonthMatrix` — `client/src/utils/heatmap.ts`

Used by Plot C.

```typescript
import type { YearMonthCoverageRow } from '@shared/types';

export interface YearMonthMatrix {
  years:  number[];
  months: string[];      // ['Jan','Feb',...,'Dec']
  z:      (number | null)[][];  // [yearIndex][monthIndex]
}

export function buildYearMonthMatrix(rows: YearMonthCoverageRow[]): YearMonthMatrix {
  const yearSet = new Set(rows.map(r => parseInt(r.year_month.slice(0, 4))));
  const years   = Array.from(yearSet).sort();
  const months  = ['Jan','Feb','Mar','Apr','May','Jun',
                   'Jul','Aug','Sep','Oct','Nov','Dec'];

  const lookup = new Map(rows.map(r => [r.year_month, r.coverage_rate]));

  const z = years.map(year =>
    Array.from({ length: 12 }, (_, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`;
      return lookup.get(key) ?? null;
    })
  );

  return { years, months, z };
}
```

### Zero-coverage symbols in gap mode

`GapStatsRow` is absent for fully-covered symbols (they have no missing days). It is present for zero-coverage symbols, which produce a single run equal to their `total_dates`. Before displaying gap values in the Window Comparison Table, join `GapStatsRow` with `SymbolSummaryRow`:

```typescript
function gapCellValue(sym: string, summaryMap: Map<string, SymbolSummaryRow>,
                      gapMap: Map<string, GapStatsRow>): string {
  const s = summaryMap.get(sym);
  if (!s || s.dates_present === 0) return '—';        // zero coverage
  const g = gapMap.get(sym);
  if (!g) return '0';                                  // fully covered, no gaps
  return String(g.longest_gap);
}
```

### Timeline performance

For > ~30 symbols or date ranges > 2 years, the heatmap matrix can exceed 1M cells. The day/week/month aggregation toggle in Plot E mitigates this: at weekly aggregation, group `PresenceRow` by (symbol, ISO week), set Z=2 if any day present, Z=0 if all absent. At monthly, same logic. At month-level the matrix is always small regardless of symbol count.

### `react-plotly.js` bundle size

The full Plotly bundle is ~3 MB gzipped — acceptable for a local tool. The `optimizeDeps.include` in `vite.config.ts` pre-bundles it at startup so it doesn't cause slow HMR during development.

---

## 11. Testing

### Vitest configuration

```typescript
// client/vitest.config.ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    globals: true,
  },
  resolve: {
    alias: { '@shared': resolve(__dirname, '../shared') },
  },
});
```

### MSW server files

```typescript
// client/tests/mswServer.ts
import { setupServer } from 'msw/node';
import { handlers } from './handlers';
export const server = setupServer(...handlers);
```

```typescript
// client/tests/setup.ts
import { beforeAll, afterAll, afterEach } from 'vitest';
import { server } from './mswServer';

beforeAll(()  => server.listen({ onUnhandledRequest: 'error' }));
afterEach(()  => server.resetHandlers());
afterAll(()   => server.close());
```

```typescript
// client/tests/handlers.ts
import { http, HttpResponse } from "msw";
import type {
 SymbolSummaryRow,
 GapStatsRow,
 SymbolCategory,
} from "@shared/types";

// Fixtures are exported so individual tests can reference them
export const symbolSummaryFixture: SymbolSummaryRow[] = [
 {
  symbol: "spy", total_dates: 963, dates_present: 944,
  coverage_rate: 0.98, all_ohlcv_dates_present: false,
  symbol_event_count: 278, symbol_event_count_no_gaps: 261,
 },
 {
  symbol: "qqq", total_dates: 963, dates_present: 944,
  coverage_rate: 0.98, all_ohlcv_dates_present: false,
  symbol_event_count: 278, symbol_event_count_no_gaps: 270,
 },
 {
  symbol: "nugt", total_dates: 800, dates_present: 0,
  coverage_rate: 0, all_ohlcv_dates_present: false,
  symbol_event_count: 316, symbol_event_count_no_gaps: 0,
 },
];

export const gapStatsFixture: GapStatsRow[] = [
 { symbol: "spy", longest_gap: 3, n_gaps: 2, mean_gap_length: 1.5 },
 { symbol: "qqq", longest_gap: 2, n_gaps: 3, mean_gap_length: 1.2 },
 { symbol: "nugt", longest_gap: 800, n_gaps: 1, mean_gap_length: 800 },
];

export const categoriesFixture: SymbolCategory[] = [
 { symbol: "nugt", sector: "Manufacturing", sub_sector: "Chemical Manufacturing" },
 { symbol: "spy", sector: "Finance and Insurance", sub_sector: "Funds, Trusts, and Other Financial Vehicles" },
 { symbol: "qqq", sector: "Finance and Insurance", sub_sector: "Securities and Commodity Exchanges" },
];

// Fixtures also provide window data for the useAvailableWindows / useInitializeWindows hooks
export const windowsFixture = {
 preOffsets: ["1w", "2w", "4w", "12w", "24w"],
 postOffsets: ["1d", "2d", "3d", "1w", "2w"],
 defaultPre: "24w",
 defaultPost: "1d",
};

export const narrowWindowsFixture = {
 preOffsets: ["1w", "2w", "4w"],
 postOffsets: ["1d", "2d", "3d", "1w", "2w"],
 defaultPre: "4w",
 defaultPost: "1d",
};

const PRE_VALUES = ["1w", "2w", "4w", "12w", "24w"];
const POST_VALUES = ["1d", "2d", "3d", "1w", "2w"];

function validConfig(url: string): boolean {
 const p = new URL(url).searchParams;
 const pre = p.get("pre");
 const post = p.get("post");
 const validPre = pre && pre !== "null" && PRE_VALUES.includes(pre);
 const validPost = post && post !== "null" && POST_VALUES.includes(post);
 return !!(validPre || validPost);
}

export const handlers = [
 http.get("/api/windows", () => HttpResponse.json(windowsFixture)),
 http.get("/api/symbol-summary", ({ request }) => {
  if (!validConfig(request.url))
   return HttpResponse.json({ error: "invalid window config" }, { status: 400 });
  return HttpResponse.json(symbolSummaryFixture);
 }),
 http.get("/api/gap-stats", ({ request }) => {
  if (!validConfig(request.url))
   return HttpResponse.json({ error: "invalid window config" }, { status: 400 });
  return HttpResponse.json(gapStatsFixture);
 }),
 http.get("/api/categories", () => HttpResponse.json(categoriesFixture)),
 http.get("/api/presence", () => HttpResponse.json([])),
 http.post("/api/presence", () => HttpResponse.json([])),
 http.get("/api/symbol-events", () => HttpResponse.json([])),
 http.post("/api/symbol-events", () => HttpResponse.json([])),
 http.get("/api/outside-window", () => HttpResponse.json([])),
 http.post("/api/outside-window", () => HttpResponse.json([])),
 http.get("/api/year-month-coverage", () => HttpResponse.json([])),
 http.post("/api/year-month-coverage", () => HttpResponse.json([])),
];
```

### Layer 3 — Component and hook tests

```typescript
// client/tests/components/GlobalStats.test.tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GlobalStats } from '../../src/components/layout/GlobalStats';

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      {children}
    </QueryClientProvider>
  );
}

it('shows loading state before data arrives', () => {
  render(<GlobalStats />, { wrapper: Providers });
  expect(screen.getByText(/loading/i)).toBeInTheDocument();
});

it('shows coverage stats from mocked API data', async () => {
  render(<GlobalStats />, { wrapper: Providers });
  // spy at 98%, nugt at 0% → mean = 49%
  await waitFor(() =>
    expect(screen.getByText(/49\.0%/)).toBeInTheDocument()
  );
});

it('updates gap percentage when threshold input changes', async () => {
  const user = userEvent.setup();
  render(<GlobalStats />, { wrapper: Providers });
  await waitFor(() => screen.getByTestId('gap-threshold-1'));
  const input = screen.getByTestId('gap-threshold-1');
  await user.clear(input);
  await user.type(input, '10');
  // nugt's longest_gap = 800, spy's = 3.
  // With threshold 10: only nugt > 10. 1 of 2 symbols with gaps = 50%.
  // (spy is excluded from gap denominator because all_ohlcv_dates_present=false
  //  but it has dates_present > 0, so it IS in the denominator.)
  await waitFor(() =>
    expect(screen.getByTestId('pct-above-threshold-1').textContent).toMatch(/50\.0%/)
  );
});
```

### Complete test file inventory

| Folder | Files |
|--------|-------|
| `client/tests/utils/` | `gaps.test.ts`, `timeline.test.ts`, `heatmap.test.ts`, `coverageByMonth.test.ts`, `coverageGradient.test.ts`, `windowConfig.test.ts`, `sectorPalette.test.ts` |
| `client/tests/store/` | `filterStore.test.ts` |
| `client/tests/api/` | `client.test.ts` |
| `client/tests/components/` | `GlobalStats.test.tsx`, `PresenceTimeline.test.tsx`, `SymbolEventIntervalBar.test.tsx`, `Sidebar.test.tsx`, `OverviewTab.test.tsx`, `RollingCoverage.test.tsx` |
| `client/tests/hooks/` | `useActiveSymbol.test.ts`, `useGapStats.test.tsx`, `useSymbolSummary.test.tsx`, `useAvailableWindows.test.tsx`, `useInitializeWindows.test.tsx` |
| `client/src/hooks/__tests__/` | `symbolSummaryQueryKey.test.ts` |
| `client/tests/` | `smoke.test.tsx`, `setup.ts`, `mswServer.ts`, `handlers.ts` |

**What to test per component/hook:**

- `GlobalStats`: loading state; correct mean/median from mocked data; days coverage rate from mocked data; zero-state coverage rate when all filtered out; gap threshold inputs update displayed percentages without network calls
- `Sidebar`: category filter restricts visible symbol list; "Reset all" restores defaults; quick-filter buttons set coverageRange; symbolSearch filters the list by prefix
- `useGlobalStats`: filters compose correctly; null returned when data not yet loaded; zero-coverage symbols excluded from gap denominators
- `PresenceTimeline`: renders when symbols are selected; empty state when none selected; outside-window toggle adds/removes gray cells; `buildTimelineMatrix` unit-tested separately in `utils/timeline.test.ts`

### Layer 4 — E2E tests (Playwright)

```typescript
// playwright.config.ts (root)
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL: 'http://localhost:5173' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'npm run dev -w server', port: 3001,
      reuseExistingServer: !process.env.CI },
    { command: 'npm run dev -w client', port: 5173,
      reuseExistingServer: !process.env.CI },
  ],
});
```

```typescript
// tests/e2e/app.spec.ts
import { test, expect } from '@playwright/test';

test('switching window updates GlobalStats expected days', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('[data-testid="expected-days"]');
  const before = await page.textContent('[data-testid="expected-days"]');

  await page.selectOption('[data-testid="window-select"]', '1w');
  await page.waitForFunction(
    (prev) =>
      document.querySelector('[data-testid="expected-days"]')?.textContent !== prev,
    before,
  );
  expect(await page.textContent('[data-testid="expected-days"]')).not.toBe(before);
});

test('tabs are reachable and the Compare tab renders', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('[data-testid="tab-overview"]');
  await page.click('[data-testid="tab-compare"]');
  await expect(page.locator('[data-testid="plot-l"]')).toBeVisible();
});
```

E2E tests are intentionally few and broad — they verify cross-layer integration, not individual calculations (covered by Layers 1–3).
