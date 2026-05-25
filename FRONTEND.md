# Coverage Explorer — Frontend
**Document date:** 2026-05-24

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
    "test":  "vitest run"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.0.0",
    "plotly.js":             "^2.35.0",
    "react":                 "^19.0.0",
    "react-dom":             "^19.0.0",
    "react-plotly.js":       "^2.6.0",
    "zustand":               "^5.0.0"
  },
  "devDependencies": {
    "@testing-library/react":    "^16.0.0",
    "@testing-library/user-event": "^14.0.0",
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
  WindowSize, SymbolSummaryRow, GapStatsRow, PresenceRow,
  ScanIntervalRow, OutsideWindowRow, YearMonthCoverageRow, SymbolCategory,
} from '@shared/types';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`API ${res.status}: ${path}`);
  return res.json() as Promise<T>;
}

export const api = {
  symbolSummary:      (w: WindowSize) =>
    get<SymbolSummaryRow[]>(`/api/symbol-summary?window=${w}`),

  gapStats:           (w: WindowSize) =>
    get<GapStatsRow[]>(`/api/gap-stats?window=${w}`),

  yearMonthCoverage:  (w: WindowSize) =>
    get<YearMonthCoverageRow[]>(`/api/year-month-coverage?window=${w}`),

  presence:           (w: WindowSize, symbols: string[]) =>
    get<PresenceRow[]>(`/api/presence?window=${w}&symbols=${symbols.join(',')}`),

  // omit symbols to fetch all (for Plot I full-scatter)
  scanIntervals:      (w: WindowSize, symbols?: string[]) =>
    get<ScanIntervalRow[]>(
      `/api/scan-intervals?window=${w}${symbols ? `&symbols=${symbols.join(',')}` : ''}`
    ),

  outsideWindow:      (w: WindowSize, symbols?: string[]) =>
    get<OutsideWindowRow[]>(
      `/api/outside-window?window=${w}${symbols ? `&symbols=${symbols.join(',')}` : ''}`
    ),

  categories:         () =>
    get<SymbolCategory[]>('/api/categories'),
};
```

---

## 5. State Management — `client/src/store/filterStore.ts`

```typescript
import { create } from 'zustand';
import type { WindowSize } from '@shared/types';

interface FilterState {
  window:             WindowSize;
  selectedSymbols:    string[];
  selectedCategories: string[];
  coverageRange:      [number, number];  // proportion: [0, 1]
  dateRange:          [string, string] | null;  // 'YYYY-MM-DD'
  minScanIntervals:   number;
  gapThreshold1:      number;  // "gap > N days" left cell, default 5
  gapThreshold2:      number;  // "gap > N days" right cell, default 21
  topNMode:           'best' | 'worst' | null;
  topN:               number;
  symbolSearch:       string;  // free-text prefix filter for the sidebar list
  plotNScope:         'filtered' | 'selected';  // Plot N symbol universe toggle

  setWindow:             (w: WindowSize) => void;
  setSelectedSymbols:    (s: string[]) => void;
  toggleSymbol:          (s: string) => void;
  setSelectedCategories: (c: string[]) => void;
  setCoverageRange:      (r: [number, number]) => void;
  setDateRange:          (r: [string, string] | null) => void;
  setMinScanIntervals:   (n: number) => void;
  setGapThreshold1:      (n: number) => void;
  setGapThreshold2:      (n: number) => void;
  setTopNMode:           (m: 'best' | 'worst' | null) => void;
  setTopN:               (n: number) => void;
  setSymbolSearch:       (s: string) => void;
  setPlotNScope:         (s: 'filtered' | 'selected') => void;
  resetAll:              () => void;
}

const DEFAULTS = {
  window:             '24w' as WindowSize,
  selectedSymbols:    [] as string[],
  selectedCategories: [] as string[],
  coverageRange:      [0, 1] as [number, number],
  dateRange:          null as [string, string] | null,
  minScanIntervals:   0,
  gapThreshold1:      5,
  gapThreshold2:      21,
  topNMode:           null as 'best' | 'worst' | null,
  topN:               20,
  symbolSearch:       '',
  plotNScope:         'filtered' as 'filtered' | 'selected',
};

export const useFilterStore = create<FilterState>((set) => ({
  ...DEFAULTS,
  setWindow:             (w) => set({ window: w }),
  setSelectedSymbols:    (s) => set({ selectedSymbols: s }),
  toggleSymbol:          (s) => set((st) => ({
    selectedSymbols: st.selectedSymbols.includes(s)
      ? st.selectedSymbols.filter(x => x !== s)
      : [...st.selectedSymbols, s],
  })),
  setSelectedCategories: (c) => set({ selectedCategories: c }),
  setCoverageRange:      (r) => set({ coverageRange: r }),
  setDateRange:          (r) => set({ dateRange: r }),
  setMinScanIntervals:   (n) => set({ minScanIntervals: n }),
  setGapThreshold1:      (n) => set({ gapThreshold1: n }),
  setGapThreshold2:      (n) => set({ gapThreshold2: n }),
  setTopNMode:           (m) => set({ topNMode: m }),
  setTopN:               (n) => set({ topN: n }),
  setSymbolSearch:       (s) => set({ symbolSearch: s }),
  setPlotNScope:         (s) => set({ plotNScope: s }),
  resetAll:              ()  => set({ ...DEFAULTS }),
}));
```

### Filter composition rules

All active filters compose with AND. Applied in this order when building the visible symbol list:

1. **Category filter** — if `selectedCategories` is non-empty, symbol must have at least one matching category
2. **Coverage range** — `coverage_rate >= coverageRange[0] && coverage_rate <= coverageRange[1]`
3. **Min scan intervals** — `scan_count >= minScanIntervals`
4. **Symbol search** — symbol starts with `symbolSearch` (case-insensitive prefix match)
5. **Top-N mode** — if `topNMode` is non-null, replace the full list with the top/bottom `topN` symbols sorted by `coverage_rate` (after all other filters above are applied)

Quick-filter buttons are shortcuts: they call `setCoverageRange` with preset values (`[0,0]` for Zero, `[1,1]` for Full, `(0, 0.5)` for Partial, `[0.75, 1]` for High).

`selectedSymbols` is independent of the visible list — it persists across filter changes. A symbol can be selected even if it's filtered out of the sidebar list.

`useGlobalStats` applies filters 1–3 only (text search and top-N are sidebar UI controls, not semantic data filters). The GlobalStats panel always shows the category/coverage/scan-count filtered universe.

---

## 6. Data Fetching Hooks

All hooks use TanStack Query with `staleTime: Infinity`. Data does not change while the server is running.

### `useSymbolSummary.ts`
```typescript
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';

export function useSymbolSummary() {
  const window = useFilterStore(s => s.window);
  return useQuery({
    queryKey: ['symbolSummary', window],
    queryFn:  () => api.symbolSummary(window),
    staleTime: Infinity,
  });
}
```

### `useGapStats.ts`

Accepts an optional `windowOverride` so the Window Comparison tab can request data for specific windows independent of the active window.

```typescript
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { useFilterStore } from '../store/filterStore';
import type { WindowSize } from '@shared/types';

export function useGapStats(windowOverride?: WindowSize) {
  const storeWindow = useFilterStore(s => s.window);
  const window = windowOverride ?? storeWindow;
  return useQuery({
    queryKey: ['gapStats', window],
    queryFn:  () => api.gapStats(window),
    staleTime: Infinity,
  });
}
```

### `usePresenceData.ts`

Only fires when at least one symbol is selected.

```typescript
export function usePresenceData() {
  const window  = useFilterStore(s => s.window);
  const symbols = useFilterStore(s => s.selectedSymbols);
  return useQuery({
    queryKey: ['presence', window, symbols],
    queryFn:  () => api.presence(window, symbols),
    staleTime: Infinity,
    enabled: symbols.length > 0,
  });
}
```

### `useScanIntervals.ts`

Pass `symbols` to fetch a filtered subset (Symbol Explorer tab). Omit `symbols` to fetch all (Scan tab, Plot I).

```typescript
export function useScanIntervals(symbols?: string[]) {
  const window = useFilterStore(s => s.window);
  return useQuery({
    queryKey: ['scanIntervals', window, symbols ?? 'all'],
    queryFn:  () => api.scanIntervals(window, symbols),
    staleTime: Infinity,
  });
}
```

### `useOutsideWindow.ts`, `useYearMonthCoverage.ts`, `useCategories.ts`

Follow the same pattern: `useOutsideWindow` accepts optional `symbols`; `useYearMonthCoverage` and `useCategories` take no arguments beyond window.

### `useGlobalStats.ts`

Derives all GlobalStats panel values from already-cached query results. Returns `null` while either dataset is loading. Applies category, coverage-range, and min-scan-interval filters.

```typescript
import { useMemo } from 'react';
import { useFilterStore } from '../store/filterStore';
import { useSymbolSummary } from './useSymbolSummary';
import { useGapStats } from './useGapStats';
import { useCategories } from './useCategories';
import type { GlobalStats } from '@shared/types';

function median(sorted: number[]): number {
  if (!sorted.length) return 0;
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

export function useGlobalStats(): GlobalStats | null {
  const window             = useFilterStore(s => s.window);
  const selectedCategories = useFilterStore(s => s.selectedCategories);
  const coverageRange      = useFilterStore(s => s.coverageRange);
  const minScanIntervals   = useFilterStore(s => s.minScanIntervals);
  const gapThreshold1      = useFilterStore(s => s.gapThreshold1);
  const gapThreshold2      = useFilterStore(s => s.gapThreshold2);

  const { data: allSymbols } = useSymbolSummary();
  const { data: gapStats }   = useGapStats();
  const { data: categories } = useCategories();

  return useMemo(() => {
    if (!allSymbols || !gapStats) return null;

    // Build symbol → Set<category> lookup
    const catMap = new Map<string, Set<string>>();
    categories?.forEach(({ symbol, category }) => {
      if (!catMap.has(symbol)) catMap.set(symbol, new Set());
      catMap.get(symbol)!.add(category);
    });

    // Apply filters
    const filtered = allSymbols.filter(row => {
      if (row.coverage_rate < coverageRange[0] ||
          row.coverage_rate > coverageRange[1]) return false;
      if (selectedCategories.length > 0) {
        const cats = catMap.get(row.symbol);
        if (!cats || !selectedCategories.some(c => cats.has(c))) return false;
      }
      if (row.scan_count < minScanIntervals) return false;
      return true;
    });

    // Coverage aggregates
    const rates = filtered.map(r => r.coverage_rate).sort((a, b) => a - b);
    const meanCoverage   = rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : 0;
    const medianCoverage = median(rates);
    const zeroCount = filtered.filter(r => r.dates_present === 0).length;
    const fullCount  = filtered.filter(r => r.all_ohlcv_dates_present).length;
    const expectedDays = filtered.reduce((s, r) => s + r.total_dates, 0);
    const daysPresent  = filtered.reduce((s, r) => s + r.dates_present, 0);

    // Gap aggregates — restrict to symbols with partial data
    // (zero-coverage symbols have a single large gap equal to total_dates;
    //  they're excluded so they don't distort the gap stats)
    const filteredSymSet = new Set(
      filtered.filter(r => r.dates_present > 0 && !r.all_ohlcv_dates_present)
              .map(r => r.symbol)
    );
    const relevantGaps = gapStats.filter(g => filteredSymSet.has(g.symbol));
    const longestGaps  = relevantGaps.map(g => g.longest_gap).sort((a, b) => a - b);
    const meanLongestGap   = longestGaps.length
      ? longestGaps.reduce((a, b) => a + b, 0) / longestGaps.length : 0;
    const medianLongestGap = median(longestGaps);

    const pct1 = filteredSymSet.size
      ? relevantGaps.filter(g => g.longest_gap > gapThreshold1).length / filteredSymSet.size : 0;
    const pct2 = filteredSymSet.size
      ? relevantGaps.filter(g => g.longest_gap > gapThreshold2).length / filteredSymSet.size : 0;

    return {
      window, symbolsShown: filtered.length, symbolsTotal: allSymbols.length,
      meanCoverage, medianCoverage, zeroCount, fullCount, expectedDays, daysPresent,
      meanLongestGap, medianLongestGap,
      pctSymbolsAboveGapThreshold1: pct1,
      pctSymbolsAboveGapThreshold2: pct2,
    };
  }, [allSymbols, gapStats, categories, window,
      selectedCategories, coverageRange, minScanIntervals, gapThreshold1, gapThreshold2]);
}
```

### Startup prefetch

In `App.tsx`, prefetch symbol summary and gap stats for all five windows so the GlobalStats panel and Window Comparison tab are populated without user interaction.

```typescript
import { useQueryClient } from '@tanstack/react-query';
import { WINDOWS } from '@shared/types';
import { api } from './api/client';

// Inside App component:
const queryClient = useQueryClient();
useEffect(() => {
  WINDOWS.forEach(w => {
    queryClient.prefetchQuery({
      queryKey: ['symbolSummary', w],
      queryFn:  () => api.symbolSummary(w),
      staleTime: Infinity,
    });
    queryClient.prefetchQuery({
      queryKey: ['gapStats', w],
      queryFn:  () => api.gapStats(w),
      staleTime: Infinity,
    });
  });
}, [queryClient]);
```

---

## 7. Application Layout

```
┌─────────────────────────────────────────────────────────────────┐
│  Coverage Explorer                              [window: 24w ▼] │
├──────────────────────────────────────────────────────────────────│
│  ┌── GlobalStats panel (always visible) ────────────────────┐   │
│  │  Window: 24w   Symbols shown: 847 / 7,167                │   │
│  │  COVERAGE                    GAPS                         │   │
│  │  Mean: 42.1%  Med: 37.3%    Mean longest:  18.4 days     │   │
│  │  Zero: 2,422  Full: 0       Med longest:    9.0 days     │   │
│  │  Expected: 3,819,597        Gap > [5] days:  61%         │   │
│  │  Present:  1,555,748        Gap > [21] days: 34%         │   │
│  └───────────────────────────────────────────────────────────┘   │
├───────────────┬─────────────────────────────────────────────────┤
│  SIDEBAR      │  [Overview] [Symbol Explorer] [Scan] [Compare]   │
│               │─────────────────────────────────────────────────│
│  [search]     │                                                  │
│  [symbol      │  Tab content (see Section 8)                    │
│   list]       │                                                  │
│  Category     │                                                  │
│  [filter]     │                                                  │
│  Coverage     │                                                  │
│  [0%──100%]   │                                                  │
│  Date range   │                                                  │
│  [slider]     │                                                  │
│  Min scans    │                                                  │
│  [input]      │                                                  │
│  [Zero|Full|  │                                                  │
│  Partial|High]│                                                  │
│  [Reset all]  │                                                  │
└───────────────┴─────────────────────────────────────────────────┘
```

The window selector (`[window: 24w ▼]`) lives in the header only — there is no duplicate in the sidebar. All sidebar filters and the header window selector write to the same Zustand store and affect all tabs.

`data-testid` attributes required on: `global-stats`, `expected-days`, `window-select`, `symbol-search`, `tab-overview`, `tab-symbol`, `tab-scan`, `tab-compare`. Keep these stable across refactors.

---

## 8. Plots

### 8.1 Overview Tab — A, B, C, D, O

**Plot A — Coverage Distribution Histogram**  
Source: `useSymbolSummary` filtered client-side to visible symbols. `type: 'histogram'`, `x: coverage_rate[]`, `xbins.size: 0.05`. Color the zero-coverage bin distinctly. `onClick` handler: set `selectedSymbols` to the symbols in the clicked bin.

**Plot B — Coverage Band Donut**  
Source: same. `type: 'pie'`, six slices: 0%, 1–25%, 25–50%, 50–75%, 75–<100%, 100%. `onClick`: call `setCoverageRange` with the clicked band's bounds.

**Plot C — Year-Month Coverage Heatmap**  
Source: `useYearMonthCoverage`. Use `buildYearMonthMatrix()` (Section 10) to pivot flat rows into a 2D grid. `type: 'heatmap'`, x = month labels (1–12), y = year labels, z = coverage rates (null for missing months). `onClick`: call `setDateRange` with the first and last day of the clicked month.

**Plot D — Top-N / Bottom-N Symbol Bar Chart**  
Source: `useSymbolSummary` joined client-side with `useGapStats` (`Map<symbol, GapStatsRow>`). Horizontal bars, N adjustable (5–50). Toggle button switches the sort key between `coverage_rate` and `longest_gap`. Sort the N rows by the active key descending (best) or ascending (worst). `onClick`: add symbol to `selectedSymbols`.

**Plot O — Gap Length Distribution Histogram (overview, aggregate)**  
Source: `useGapStats` filtered to visible symbols. `type: 'histogram'`, `x: longest_gap[]`, `xbins.size: 1`. Add reference lines (shapes) at x=5, x=21, x=63. `onClick`: add matching symbols to `selectedSymbols`.

---

### 8.2 Symbol Explorer Tab — E, F, G, H

Activates when `selectedSymbols.length > 0`.

**Plot E — Presence/Absence Timeline**  
Source: `usePresenceData` + `useOutsideWindow`. Core plot — see `buildTimelineMatrix()` in Section 10.  
`type: 'heatmap'`, `colorscale: [[0,'red'],[0.5,'#cccccc'],[1,'green']]`, `showscale: false`, `zmin: 0`, `zmax: 2`.  
- Z=2: date in scan window, OHLCV present (green)  
- Z=0: date in scan window, OHLCV absent (red)  
- Z=1: date outside all scan windows (gray, default on)  
- Z=null: rendered as blank (date exists in neither dataset for this symbol)

Per-plot controls: scan boundary markers toggle (vertical lines at each unique `end_date`); outside-window gray toggle (default on); day/week/month aggregation toggle.

When `dateRange` is non-null, draw a semi-transparent Plotly shape overlay (vrect) spanning the two dates. The full timeline remains visible — the overlay is purely visual. Clicking anywhere on the plot outside the heatmap cells, or clicking a "Clear date range" button that appears when `dateRange` is set, calls `setDateRange(null)` to remove the overlay.

For > ~30 symbols the heatmap becomes unreadable — show a warning and suggest switching to Plot G.

**Plot F — Scan Interval Coverage Bar Chart**  
Source: `useScanIntervals(selectedSymbols)`. One bar per interval per symbol. `type: 'bar'`, `x: end_date`, `y: dates_present / total_dates`. Color: green if `all_ohlcv_dates_present`, orange if partial, red if zero. `onClick`: set `dateRange` to `[interval.start_date, interval.end_date]`, which draws an overlay on Plot E highlighting that scan window.

**Plot G — Multi-Symbol Coverage Heatmap**  
Shown automatically when `selectedSymbols.length > 5`.  
Source: aggregate `usePresenceData` client-side by month per symbol. `type: 'heatmap'`, y = symbols, x = year-month strings, z = monthly coverage rate. Missing months (no scan overlap) = null (rendered as mid-gray via `colorscale` neutral midpoint).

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

### 8.3 Scan Interval View Tab — I, J, K

**Plot I — Scan Coverage Scatter (all symbols)**  
Source: `useScanIntervals()` (no `symbols` arg → all 278K rows). `type: 'scattergl'` (WebGL required at this scale). `x: end_date`, `y: dates_present / total_dates`. Color by `all_ohlcv_dates_present`. Plotly's `onSelected` callback (lasso/box): update `selectedSymbols` to the symbols in the selection.

> **Performance note:** 278K rows × ~125 bytes/row ≈ 35 MB JSON on initial load. This is acceptable for a local tool on loopback (typically 1–3 s), but the first render of the Scan tab will be noticeably slower than other tabs. TanStack Query caches the response; subsequent tab switches are instant. Do not add a `staleTime` shorter than `Infinity` for this endpoint.

**Plot J — Interval Coverage Rolling Average**  
Source: same scan interval data aggregated monthly. One aggregate trace always shown; one additional trace per selected symbol. Rolling window = 4 weeks.

**Plot K — Fully-Covered Interval Rate by Year**  
Source: scan interval data grouped by `end_date.slice(0,4)`. One `type: 'bar'` per year. This plot appears only in the Scan tab; the Window Comparison tab has its own per-window variants (Plot L, M, N).

---

### 8.4 Window Comparison Tab — L, M, N

All five windows' symbol summaries and gap stats are available from the startup prefetch. Use `queryClient.getQueryData(['symbolSummary', w])` for each window or call `useGapStats(w)` with override in a loop.

**Plot L — Window Comparison Bar Chart**  
Grouped bars; one group per selected symbol, five bars per group (one per window), Y = `coverage_rate`.

**Plot M — Coverage Rate vs Window Length Line Chart**  
X = window length in weeks [1, 2, 4, 12, 24] (numeric). Y = `coverage_rate`. One line per selected symbol plus one aggregate "all filtered symbols" line.

**Plot N — Cross-Window Transition Heatmap**  
5×6 grid (rows = windows, cols = coverage bands: 0%, 1–25%, 25–50%, 50–75%, 75–<100%, 100%). Cell color = symbol count.

A toggle above the plot controls the symbol universe: **"All filtered"** (default) counts the same filtered universe as GlobalStats across all five windows; **"Selected only"** counts only `selectedSymbols`. Read `plotNScope` from the filter store and use the appropriate list. When `plotNScope === 'selected'` and `selectedSymbols` is empty, show a "No symbols selected" empty state rather than rendering an all-zero chart.

**Window Comparison Table**  
Two modes toggled above the table:

*Coverage mode:* color scale green ≥ 90%, yellow 50–90%, red < 50%.

| Symbol | 1w | 2w | 4w | 12w | 24w |
|--------|----|----|-----|-----|-----|
| spy    | 100.0% | 100.0% | 99.9% | 98.9% | 98.0% |

*Longest-gap mode:* `—` for zero-coverage symbols (`dates_present === 0`); color green = 0, yellow = 1–5, red > 5.

| Symbol | 1w | 2w | 4w | 12w | 24w |
|--------|----|----|-----|-----|-----|
| spy    | 0  | 0  | 1  | 3   | 3   |
| nugt   | —  | —  | —  | —   | —   |

---

## 9. Symbol Categories File

`symbol_categories.csv` lives at the `coverage_explorer/` project root. Format: `symbol,category`, one row per pair; symbols may appear multiple times (once per category). Any symbol absent from the file shows "Uncategorized" in the stats card. Changes take effect on next server restart.

The Sidebar's category multi-select is populated from `[...new Set(categories.map(c => c.category))]` on the `useCategories()` result.

**Initial content:**
```csv
symbol,category
nugt,Leveraged ETF
fas,Leveraged ETF
jnug,Leveraged ETF
gush,Leveraged ETF
nail,Leveraged ETF
erx,Leveraged ETF
udow,Leveraged ETF
tecl,Leveraged ETF
nvdu,Leveraged ETF
nvdy,Leveraged ETF
sil,Sector ETF
urnm,Sector ETF
cper,Sector ETF
copx,Sector ETF
spy,Broad Market ETF
qqq,Broad Market ETF
```

---

## 10. Key Algorithms and Implementation Notes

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

Used by Plot E. Builds the Z matrix for `type: 'heatmap'`.

```typescript
import type { PresenceRow, OutsideWindowRow } from '@shared/types';

export interface TimelineMatrix {
  x: string[];           // sorted date strings 'YYYY-MM-DD'
  y: string[];           // symbol list (Y axis)
  z: (number | null)[][];// [symbolIndex][dateIndex] — 0/1/2/null
}

export function buildTimelineMatrix(
  presenceRows: PresenceRow[],
  outsideRows: OutsideWindowRow[],
  symbols: string[],
  showOutsideWindow: boolean
): TimelineMatrix {
  // Collect all dates from both sources
  const dateSet = new Set<string>(presenceRows.map(r => r.date));
  if (showOutsideWindow) outsideRows.forEach(r => dateSet.add(r.date));
  const x = Array.from(dateSet).sort();

  // Build lookup maps
  // presenceMap: "symbol|date" → 0 (absent) or 2 (present)
  const presenceMap = new Map<string, number>();
  presenceRows.forEach(r =>
    presenceMap.set(`${r.symbol}|${r.date}`, r.ohlcv_present ? 2 : 0)
  );
  // outsideSet: "symbol|date" — dates outside all scan windows
  const outsideSet = new Set<string>(
    outsideRows.map(r => `${r.symbol}|${r.date}`)
  );

  const z = symbols.map(sym =>
    x.map(date => {
      const key = `${sym}|${date}`;
      if (presenceMap.has(key)) return presenceMap.get(key)!;
      if (showOutsideWindow && outsideSet.has(key)) return 1;
      return null; // date exists for another symbol but not this one
    })
  );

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
import { http, HttpResponse } from 'msw';
import type { SymbolSummaryRow, GapStatsRow, SymbolCategory } from '@shared/types';

const symbolSummaryFixture: SymbolSummaryRow[] = [
  { symbol: 'spy', total_dates: 963, dates_present: 944, coverage_rate: 0.98,
    all_ohlcv_dates_present: false, scan_count: 278 },
  { symbol: 'nugt', total_dates: 800, dates_present: 0, coverage_rate: 0,
    all_ohlcv_dates_present: false, scan_count: 316 },
];

const gapStatsFixture: GapStatsRow[] = [
  { symbol: 'spy',  longest_gap: 3,   n_gaps: 2, mean_gap_length: 1.5 },
  { symbol: 'nugt', longest_gap: 800, n_gaps: 1, mean_gap_length: 800 },
];

const categoriesFixture: SymbolCategory[] = [
  { symbol: 'nugt', category: 'Leveraged ETF' },
  { symbol: 'spy',  category: 'Broad Market ETF' },
];

export const handlers = [
  http.get('/api/symbol-summary', ({ request }) => {
    const w = new URL(request.url).searchParams.get('window');
    if (!['1w','2w','4w','12w','24w'].includes(w ?? ''))
      return HttpResponse.json({ error: 'invalid window' }, { status: 400 });
    return HttpResponse.json(symbolSummaryFixture);
  }),
  http.get('/api/gap-stats', () => HttpResponse.json(gapStatsFixture)),
  http.get('/api/categories', () => HttpResponse.json(categoriesFixture)),
  http.get('/api/presence', () => HttpResponse.json([])),
  http.get('/api/scan-intervals', () => HttpResponse.json([])),
  http.get('/api/outside-window', () => HttpResponse.json([])),
  http.get('/api/year-month-coverage', () => HttpResponse.json([])),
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

**What to test per component/hook:**
- `GlobalStats`: loading state; correct mean/median from mocked data; gap threshold inputs update displayed percentages without network calls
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
  await page.waitForSelector('[data-testid="global-stats"]');
  const before = await page.textContent('[data-testid="expected-days"]');

  await page.selectOption('[data-testid="window-select"]', '1w');
  await page.waitForFunction(
    (prev) => document.querySelector('[data-testid="expected-days"]')?.textContent !== prev,
    before
  );
  expect(await page.textContent('[data-testid="expected-days"]')).not.toBe(before);
});

test('clicking a symbol in Plot D adds it to the timeline', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('[data-testid="tab-overview"]');
  await page.click('[data-testid="tab-overview"]');
  // Click the first bar in Plot D (rank bar chart)
  await page.click('[data-testid="plot-d"] .bars .point:first-child');
  await page.click('[data-testid="tab-symbol"]');
  // Timeline should now be visible
  await expect(page.locator('[data-testid="plot-e"]')).toBeVisible();
});
```

E2E tests are intentionally few and broad — they verify cross-layer integration, not individual calculations (covered by Layers 1–3).
