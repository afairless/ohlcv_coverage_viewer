# Plan: Replace CSV Categories with Parquet Multi-Level Tree

**Date:** 2026-06-10
**Status:** Revised (see footnotes for changes from draft)

---

## 1. Overview

Replace the hardcoded `symbol_categories.csv` (3 categories, 16 symbols) with a **multi-level sector → sub-sector tree** sourced from the parquet table at:

```
/home/tr/Documents/stock_data03/2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet
```

### New data characteristics

| Feature | Old CSV | New parquet |
|---|---|---|
| Unique symbols | 16 | 4,248 |
| Classification levels | 1 (ETF type) | 4 (sector, sub-sector, industry, industry_group) |
| Rows (symbol-class pairs) | 16 | 5,081 |
| Categories after `DISTINCT symbol, sector, COALESCE(sub-sector, sector)` | — | 4,942 |
| Distinct sector values | — | 20 |
| Distinct sub-sector values (raw) | — | 80 |
| Distinct sub-sector values after COALESCE with sector | — | 82 |
| Symbols in multiple sectors | — | 567 |
| Symbols with multiple sub-sectors | — | 572 |
| Symbols with null sub-sector (coalesced to sector name) | — | 466 |

### Why the tree?

The sidebar currently shows a flat checkbox list of categories. With 82 sub-sectors, a flat list would be unwieldy. A collapsible accordion grouping sub-sectors under their 20 sectors provides a clear hierarchy and lets users drill down efficiently.

### Design decisions

1. **Filter logic unchanged** — `selectedCategories` in the Zustand store remains a flat `string[]` of sub-sector names. The tree UI is purely presentational. A symbol's sub-sectors are checked against this list, same as before.

2. **Null sub-sector handling** — 466 symbols have `null` sub-sector. The query uses `COALESCE("sub-sector", sector)` to map these to the sector name so they remain selectable.

3. **Symbol case normalization** — The industry parquet uses **UPPERCASE** symbols (`SPY`, `QQQ`), while all other parquet tables in the pipeline use **lowercase** (`spy`, `qqq`). The query uses `LOWER(symbol)` so returned symbols match the casing of all other endpoints.

4. **Re-read on start-up** — The backend's `cached()` helper computes the categories query once per server lifetime (in-memory cache). A server restart (via `npm run dev`) re-reads the parquet, matching the requirement. No caching changes needed.

5. **API contract** — The `SymbolCategory` interface keeps its name but gains `sector` (string) and `sub_sector` (string, non-nullable via COALESCE) fields, replacing the single `category` field. The `/api/categories` endpoint returns one row per distinct `(symbol, sector, sub_sector)` triple.

---

## 2. Files to Modify

| # | File | Change |
|---|------|--------|
| 1 | `shared/types.ts` | Update `SymbolCategory` — `{ symbol, sector, sub_sector }` (keep name) |
| 2 | `server/src/db.ts` | Add `categoriesParquetPath` constant |
| 3 | `server/src/queries/categories.ts` | Rewrite to query parquet instead of CSV |
| 4 | `server/tests/db.test.ts` | Add assertion for `categoriesParquetPath` |
| 5 | `server/tests/routes/categories.test.ts` | Update fixture expectations to new shape |
| 6 | `client/src/api/client.ts` | Update type import (keep `SymbolCategory` name) |
| 7 | `client/src/hooks/useGlobalStats.ts` | Build catMap from `sub_sector` instead of `category` |
| 8 | `client/src/hooks/useOrderedSelectedSymbols.ts` | Update type; build catMap from `sub_sector` |
| 9 | `client/src/utils/coverageByMonth.ts` | Update input type; extract `sub_sector` as category name |
| 10 | `client/src/utils/coverageByMonth.test.ts` | Update fixture type |
| 11 | `client/src/components/plots/RollingCoverage.tsx` | Update subtitle text |
| 12 | **`client/src/components/layout/Sidebar.tsx`** | Replace flat list with accordion tree **+** update inline catMap and `categoryOptions` |
| 13 | **`client/src/components/tabs/OverviewTab.tsx`** | Update inline catMap to use `sub_sector` |
| 14 | `client/tests/handlers.ts` | Update fixture to new shape |
| 15 | `client/tests/components/Sidebar.test.tsx` | Update category-clearing test; add tree UI tests |
| 16 | `FRONTEND.md` | Update references to `symbol_categories.csv` |
| 17 | `BACKEND.md` | Update `categories.ts` section |
| 18 | `ARCHITECTURE.md` | Update `SymbolCategory` type and API table |
| 19 | `README.md` | Remove `symbol_categories.csv` from tree diagram |
| 20 | `symbol_categories.csv` | Delete |

---

## 3. Detailed Changes

### 3.1 `shared/types.ts` — Updated type

Keep the existing interface name; change fields:

```typescript
// Old
export interface SymbolCategory {
  symbol: string;
  category: string;
}

// New (name unchanged)
export interface SymbolCategory {
  symbol: string;    // lowercase to match all other endpoints
  sector: string;
  sub_sector: string; // non-null — COALESCE guarantees a value
}
```

All clients that import `SymbolCategory` must be updated to the new shape.
The name stays the same so imports need only field-usage changes, not import-path changes.
Search for all references:

```bash
grep -rn 'SymbolCategory' shared/ server/ client/
```

### 3.2 `server/src/db.ts` — New parquet path

Add alongside the existing `categoriesPath`:

```typescript
// __dirname = ohlcv_missing_viz/server/src/
// 1 up → server/  |  2 up → ohlcv_missing_viz/  |  3 up → analysis_pipeline/  |  4 up → stock_data03/
export const categoriesParquetPath = resolve(
  __dirname,
  '../../../..',  // → stock_data03/
  '2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet',
);
```

Keep `categoriesPath` until all references are migrated, then remove.

### 3.3 `server/src/queries/categories.ts` — Rewrite

```typescript
import { query, categoriesParquetPath } from '../db';
import type { SymbolCategory } from '@shared/types';

export async function queryCategories(
  pathOverride?: string,
): Promise<SymbolCategory[]> {
  const file = pathOverride ?? categoriesParquetPath;
  // Use LOWER(symbol) to match lowercase casing of all other parquet tables.
  // Use COALESCE to handle null sub-sector: fall back to sector name.
  return query<SymbolCategory>(
    `SELECT DISTINCT LOWER(symbol) AS symbol, sector, COALESCE("sub-sector", sector) AS sub_sector FROM '${file}' ORDER BY symbol`,
  );
}
```

Key points:
- **`LOWER(symbol)`** — Industry parquet uses UPPERCASE symbols; all other tables use lowercase. This normalizes casing.
- **`COALESCE("sub-sector", sector)`** — Maps the 466 null-sub-sector rows to their sector name so they remain selectable.
- **`DISTINCT symbol, sector, sub_sector`** — Handles the 572 multi-sub-sector symbols correctly.
- The column alias `sub_sector` matches the TypeScript field name (hyphens aren't valid in JS identifiers).
- The `pathOverride` parameter is kept for test compatibility.

### 3.4 `server/tests/db.test.ts` — Add path assertion

```typescript
it('categoriesParquetPath points to the industry parquet file', () => {
  expect(categoriesParquetPath).toBe(
    resolve(__dirname, '../../../../2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet'),
  );
});
```

Keep the existing `categoriesPath` test until that constant is removed.

### 3.5 `server/tests/routes/categories.test.ts` — Update assertions

```typescript
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/index';

describe('GET /api/categories', () => {
  it('returns an array of {symbol, sector, sub_sector} rows with lowercase symbols', async () => {
    const res = await request(app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    for (const row of res.body) {
      expect(typeof row.symbol).toBe('string');
      expect(row.symbol).toBe(row.symbol.toLowerCase()); // must be lowercase
      expect(typeof row.sector).toBe('string');
      expect(typeof row.sub_sector).toBe('string');
    }
  });

  it('includes spy with Finance and Insurance sector', async () => {
    const res = await request(app).get('/api/categories');
    const spy = (res.body as { symbol: string; sector: string; sub_sector: string }[]).find(
      (r) => r.symbol === 'spy',
    );
    expect(spy).toBeDefined();
    expect(spy!.sector).toBe('Finance and Insurance');
  });
});
```

Notes:
- The old CSV used lowercase `spy`; the parquet uses uppercase `SPY` — but the query uses `LOWER(symbol)`, so the API returns lowercase `spy`, matching all other endpoints.
- This is a Layer 2 test (HTTP route) that reads real parquet. It will fail if the parquet file is moved or deleted.

### 3.6 Frontend data layer — Type and catMap updates

**`client/src/api/client.ts`:**
No change to imports (type name stayed the same), but verify the return type uses the new field shape:
```typescript
import type { /* ..., */ SymbolCategory } from '@shared/types';

// ...
categories: () => get<SymbolCategory[]>('/api/categories'),
```

**`client/src/hooks/useGlobalStats.ts`:**
- Change destructuring from `{ symbol, category }` → `{ symbol, sub_sector }`:
```typescript
categories?.forEach(({ symbol, sub_sector }) => {
  if (!catMap.has(symbol)) catMap.set(symbol, new Set());
  catMap.get(symbol)!.add(sub_sector);
});
```

**`client/src/hooks/useOrderedSelectedSymbols.ts`:**
- Change destructuring from `{ symbol, category }` → `{ symbol, sub_sector }` in `buildIndex`:
```typescript
for (const { symbol, sub_sector } of cats ?? []) {
  const arr = catMap.get(symbol) ?? [];
  arr.push(sub_sector);
  catMap.set(symbol, arr);
}
```

**`client/src/utils/coverageByMonth.ts`:**
- Change destructuring from `{ symbol, category }` → `{ symbol, sub_sector }`:
```typescript
for (const { symbol, sub_sector } of categories) {
  const arr = symbolToCategories.get(symbol) ?? [];
  if (!arr.includes(sub_sector)) arr.push(sub_sector);
  symbolToCategories.set(symbol, arr);
}
```

### 3.7 `client/src/components/tabs/OverviewTab.tsx` — Update inline catMap (NEW)

This file has its own inline catMap that also destructures `category`.
Change lines 23–27:
```typescript
// Old
const catMap = new Map<string, Set<string>>();
(cats ?? []).forEach(({ symbol, category }) => {
  if (!catMap.has(symbol)) catMap.set(symbol, new Set());
  catMap.get(symbol)!.add(category);
});

// New
const catMap = new Map<string, Set<string>>();
(cats ?? []).forEach(({ symbol, sub_sector }) => {
  if (!catMap.has(symbol)) catMap.set(symbol, new Set());
  catMap.get(symbol)!.add(sub_sector);
});
```

### 3.8 `client/src/components/plots/RollingCoverage.tsx` — Subtitle

```typescript
// Old
'one line per category in symbol_categories.csv; symbols in ' +
'multiple categories count in each' +

// New
'one line per sub-sector in symbol_industry_df.parquet; symbols in ' +
'multiple sub-sectors count in each' +
```

### 3.9 `Sidebar.tsx` — Category tree (most complex change) + catMap fix

This section covers **two** changes in the same file:

#### A. Replace inline `categoryOptions` and `catMap` at the top

Currently the sidebar has:
```typescript
const categoryOptions = useMemo(
  () => [...new Set((cats ?? []).map((c) => c.category))].sort(),
  [cats],
);

const catMap = useMemo(() => {
  const m = new Map<string, Set<string>>();
  (cats ?? []).forEach(({ symbol, category }) => {
    if (!m.has(symbol)) m.set(symbol, new Set());
    m.get(symbol)!.add(category);
  });
  return m;
}, [cats]);
```

Update both to use `sub_sector` instead of `category`:
```typescript
const categoryOptions = useMemo(
  () => [...new Set((cats ?? []).map((c) => c.sub_sector))].sort(),
  [cats],
);

const catMap = useMemo(() => {
  const m = new Map<string, Set<string>>();
  (cats ?? []).forEach(({ symbol, sub_sector }) => {
    if (!m.has(symbol)) m.set(symbol, new Set());
    m.get(symbol)!.add(sub_sector);
  });
  return m;
}, [cats]);
```

> `categoryOptions` will no longer be used for the flat checkbox list (the tree replaces that), but it's still referenced by the `catMap` lookup in `visibleSymbols` filter. Keep it for the catMap; the tree uses a different mechanism.

#### B. Replace the flat `<div data-testid="category-list">` with an accordion tree

**Data structure built from `cats`:**

```typescript
// { sector → { subSectorNames: string[], symbols: string[] } }
const sectorTree = useMemo(() => {
  const map = new Map<string, { subSectorNames: string[]; symbols: string[] }>();
  (cats ?? []).forEach(({ symbol, sector, sub_sector }) => {
    let entry = map.get(sector);
    if (!entry) {
      entry = { subSectorNames: [], symbols: [] };
      map.set(sector, entry);
    }
    if (!entry.subSectorNames.includes(sub_sector)) {
      entry.subSectorNames.push(sub_sector);
    }
    if (!entry.symbols.includes(symbol)) {
      entry.symbols.push(symbol);
    }
  });
  // Sort sectors alphabetically, sub-sectors within each alphabetically
  for (const entry of map.values()) {
    entry.subSectorNames.sort();
  }
  return new Map([...map.entries()].sort());
}, [cats]);
```

**Local state for accordion:**
```typescript
const [expandedSectors, setExpandedSectors] = useState<Set<string>>(new Set());

function toggleSector(sector: string) {
  setExpandedSectors((prev) => {
    const next = new Set(prev);
    if (next.has(sector)) next.delete(sector);
    else next.add(sector);
    return next;
  });
}
```

**Sector-level toggle (select/deselect all sub-sectors):**
```typescript
function toggleSectorSelection(sector: string, subSectorNames: string[]) {
  const allSelected = subSectorNames.every((sub) => selectedCategories.includes(sub));
  if (allSelected) {
    setSelectedCategories(selectedCategories.filter((c) => !subSectorNames.includes(c)));
  } else {
    const current = new Set(selectedCategories);
    for (const sub of subSectorNames) current.add(sub);
    setSelectedCategories([...current]);
  }
}
```

**Determining sector checkbox visual state:**
```typescript
function sectorCheckState(sector: string, subSectorNames: string[]): 'checked' | 'unchecked' | 'indeterminate' {
  const selectedCount = subSectorNames.filter((sub) => selectedCategories.includes(sub)).length;
  if (selectedCount === 0) return 'unchecked';
  if (selectedCount === subSectorNames.length) return 'checked';
  return 'indeterminate';
}
```

**Rendered JSX (replaces the flat `<div data-testid="category-list">`):**

```tsx
<div
  data-testid="category-list"
  style={{
    border: '1px solid #eee',
    borderRadius: 3,
    padding: '0.25rem 0',
    maxHeight: '12rem',
    overflowY: 'auto',
  }}
>
  {sectorTree.size === 0 && (
    <div style={{ color: '#888', padding: '0.25rem 0.4rem' }}>None loaded</div>
  )}
  {[...sectorTree.entries()].map(([sector, { subSectorNames, symbols }]) => {
    const expanded = expandedSectors.has(sector);
    const checkState = sectorCheckState(sector, subSectorNames);
    return (
      <div key={sector}>
        {/* Sector header row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '0.15rem 0.4rem',
            cursor: 'pointer',
            userSelect: 'none',
            fontWeight: 600,
            fontSize: '0.8rem',
          }}
          onClick={() => toggleSector(sector)}
        >
          <span style={{ marginRight: '0.3rem', width: '1em' }}>
            {expanded ? '▼' : '▶'}
          </span>
          <label
            onClick={(e) => { e.stopPropagation(); toggleSectorSelection(sector, subSectorNames); }}
            style={{ flex: 1, cursor: 'pointer' }}
          >
            <input
              type="checkbox"
              checked={checkState === 'checked'}
              ref={(el) => { if (el) el.indeterminate = checkState === 'indeterminate'; }}
              onChange={() => toggleSectorSelection(sector, subSectorNames)}
            />{' '}
            {sector}
          </label>
          <span style={{ color: '#888', fontSize: '0.75rem' }}>
            {symbols.length}
          </span>
        </div>

        {/* Sub-sector list (collapsible) */}
        {expanded && (
          <div style={{ paddingLeft: '1.5rem' }}>
            {subSectorNames.map((sub) => (
              <label key={sub} style={{ display: 'block', fontSize: '0.78rem' }}>
                <input
                  type="checkbox"
                  checked={selectedCategories.includes(sub)}
                  onChange={() => toggleCategory(sub)}
                />{' '}
                {sub}
              </label>
            ))}
          </div>
        )}
      </div>
    );
  })}
</div>
```

The expanded height is increased from `6rem` to `12rem` to accommodate the tree.

### 3.10 Test fixture updates

**`client/tests/handlers.ts`:**

```typescript
import type { /* ..., */ SymbolCategory } from '@shared/types';

// Old
export const categoriesFixture: SymbolCategory[] = [
  { symbol: 'nugt', category: 'Leveraged ETF' },
  { symbol: 'spy', category: 'Broad Market ETF' },
  { symbol: 'qqq', category: 'Broad Market ETF' },
];

// New — use real sub-sector values from the actual parquet data
export const categoriesFixture: SymbolCategory[] = [
  { symbol: 'nugt', sector: 'Manufacturing', sub_sector: 'Chemical Manufacturing' },
  { symbol: 'spy', sector: 'Finance and Insurance', sub_sector: 'Funds, Trusts, and Other Financial Vehicles' },
  { symbol: 'qqq', sector: 'Finance and Insurance', sub_sector: 'Funds, Trusts, and Other Financial Vehicles' },
];
```

Note: All symbols are lowercase (matching `LOWER(symbol)` in the SQL).

**`client/tests/components/Sidebar.test.tsx`:**

- The "Clear button empties selectedCategories" test currently uses `"Broad Market ETF"`. Change to `"Funds, Trusts, and Other Financial Vehicles"`.
- The sidebar's symbol search test checks `r.symbol.startsWith(lower)` — symbols are now lowercase, so `"spy".startsWith("sp")` still works. No test changes needed for that.
- Add new tests:
  - `"Category list renders sectors as collapsible headers"`
  - `"Clicking sector header expands sub-sector list"`
  - `"Sector-level checkbox toggles all its sub-sectors"`
  - `"Partial sub-sector selection shows indeterminate sector checkbox"`

**`client/tests/utils/coverageByMonth.test.ts`:**

```typescript
import type { ScanIntervalRow, SymbolCategory } from '@shared/types';

// Old
const cat = (symbol: string, category: string): SymbolCategory => ({
  symbol,
  category,
});

// New
const cat = (symbol: string, sub_sector: string): SymbolCategory => ({
  symbol,
  sector: 'Test Sector',
  sub_sector,
});
```

---

## 4. Implementation Order

| Step | Files | Notes |
|------|-------|-------|
| **Step 1** | `shared/types.ts` | Update `SymbolCategory` fields (keep name) |
| **Step 2** | `server/src/db.ts` | Add `categoriesParquetPath` (4 levels up) |
| **Step 3** | `server/src/queries/categories.ts` | Rewrite with `LOWER(symbol)`, `COALESCE`, parquet path |
| **Step 4** | `server/tests/db.test.ts`, `server/tests/routes/categories.test.ts` | Update tests, then run `npm run test -w server` to verify |
| **Step 5** | `client/src/api/client.ts`, `client/src/hooks/useGlobalStats.ts`, `client/src/hooks/useOrderedSelectedSymbols.ts`, `client/src/utils/coverageByMonth.ts` | Update all frontend type imports and `{ symbol, category }` → `{ symbol, sub_sector }` destructuring |
| **Step 6** | `client/src/components/tabs/OverviewTab.tsx` | Update inline catMap destructuring |
| **Step 7** | `client/tests/handlers.ts`, `client/tests/utils/coverageByMonth.test.ts` | Update frontend test fixtures to use `sub_sector` |
| **Step 8** | `client/src/components/plots/RollingCoverage.tsx` | Subtitle text |
| **Step 9** | **`client/src/components/layout/Sidebar.tsx`** | (A) Update `categoryOptions` and inline `catMap` destructuring; (B) replace flat category list with accordion tree |
| **Step 10** | `client/tests/components/Sidebar.test.tsx` | Update category-clearing fixture value; add tree UI tests, then run `npm run test -w client` to verify |
| **Step 11** | `FRONTEND.md`, `BACKEND.md`, `ARCHITECTURE.md`, `README.md` | Documentation updates |
| **Step 12** | `symbol_categories.csv` | Delete |
| **Step 13** | `server/src/db.ts` | Remove the now-unused `categoriesPath` constant (only after confirming all CSV references are gone) |

---

## 5. Risks and Considerations

- **Symbol case normalization (`LOWER`)** — The industry parquet uses UPPERCASE symbols, all other tables use lowercase. `LOWER(symbol)` in the query ensures the API returns lowercase symbols matching all other endpoints. Without this, all category-based filtering would silently break (catMap lookups vs summary-table symbols would never match).

- **Parquet path is cross-directory** — The path `../../../..` from `server/src/` reaches `stock_data03/`, which is a sibling of `analysis_pipeline/` (not inside it). This is necessary because the industry parquet is produced by a different pipeline (`TI_scan_eda`). If that file is moved, the route test and server will fail at startup.

- **Route test requires real parquet** — The categories route test uses `supertest` against the real Express app, which reads the actual parquet file. This is consistent with Layer 2 testing rules (see `AGENTS.md`). The test will fail if the parquet file is moved or deleted.

- **Response size increase** — The current CSV response is ~300 bytes (16 rows). The parquet returns ~4,942 rows after `DISTINCT`, roughly **500–600 KB** JSON. This is still small (comparable to a medium image), but is a ~300× increase. The `cached()` wrapper prevents re-fetching on every request. TanStack Query's `staleTime: Infinity` prevents re-fetching on client-side navigation. If latency is a concern, consider server-side gzip (Express handles this automatically via `compression` if configured).

- **RollingCoverage line count** — With 82 sub-sectors, Plot J could show up to 83 lines (universe + sub-sectors). This is many more than the current 4 lines. If performance is a concern, consider limiting to top-N sub-sectors by symbol count, but this is out of scope for this plan.

- **Empty category list edge case** — The `None loaded` state remains when `cats` is empty or the parquet query returns zero rows.

- **Category search is not in scope** — The current sidebar has a symbol-search field but no category search. Adding one would be a future enhancement.

- **Old CSV removal timing** — Delete `symbol_categories.csv` only after confirming all references have been migrated. The `categoriesPath` constant in `db.ts` can be removed at the same time (Step 13).

---

## Appendix: Changes from Draft to Revised

| Change | Reason | Location |
|--------|--------|----------|
| `LOWER(symbol)` added to SQL query | Industry parquet uses UPPERCASE, all other tables lowercase (verified against real data) | §3.3 |
| Path fixed to `../../../..` (4 levels) | Original `../../..` reached `analysis_pipeline/`, but target is under `stock_data03/` (sibling) | §3.2 |
| Type name kept as `SymbolCategory` | No rename needed; reduces diff churn | §3.1 |
| `sub_sector` type changed to `string` (non-null) | COALESCE guarantees a value; `null` would be misleading | §3.1 |
| `OverviewTab.tsx` added to file list | Had own inline catMap using `{ symbol, category }` — would silently break | §3.7 |
| Sidebar changes split into (A) catMap fix + (B) tree UI | The inline catMap and `categoryOptions` at top of file also destructure `category` | §3.9 |
| Sub-sector counts updated (80 raw, 82 coalesced) | Verified against actual parquet data | §1 |
| Test fixture values updated to match real data | "Open-End Investment Funds" doesn't exist in actual parquet | §3.10 |
| Response size risk added | ~300× increase from 16 rows to ~4,942 rows | §5 |