# Plan: Demo Data Generation Script

**Date:** 2026-06-18
**Status:** Revised (v3 — review fixes applied)

## 1. Motivation

The Coverage Explorer currently requires real upstream pipeline output (`ohlcv_gaps_by_scan/output/`) to function. When a fresh clone or a new machine has no pipeline data, the app is unusable — `discoverWindows()` returns empty arrays and no plots render.

A demo data script will generate synthetic parquet files from scratch, letting the app start up and display all features even when real data is absent. The demo data should be:

- **Small enough** to generate in <1 second
- **Rich enough** to exercise every plot and filter
- **Self-evidently fake** so nobody mistakes it for real data

---

## 2. When Demo Data Kicks In

### 2.1 Auto-fallback (no real data available)

When `ohlcvGapOutputDir` is missing or contains zero offset directories, the server automatically falls back to demo data. The **same applies to `categoriesParquet`** — if the real industry parquet is missing, the server uses the demo categories file at `demo-data/symbol_industry_df.parquet`.

| Scenario | What displays |
|----------|---------------|
| `ohlcvGapOutputDir` missing OR empty | Demo data |
| `ohlcvGapOutputDir` has ≥1 offset directory | Real data by default |

This is an **all-or-nothing** check — partial data (e.g. only one offset directory) still counts as real data and takes priority.

> **⚠️ Config loader must not crash for missing paths:** Both `ohlcvGapOutputDir` AND `categoriesParquet` validation must become **optional** — the server must start even when these paths don't exist. See §6.2.

### 2.2 Startup behavior

The choice between real data and demo data is made **once at server startup** and never changes for the lifetime of the process.

| Scenario | Startup result | API behavior |
|----------|---------------|-------------|
| `ohlcvGapOutputDir` has ≥1 offset directory | Real data selected | Normal operation |
| `ohlcvGapOutputDir` missing/empty, `demo-data/` has offset directories | Demo data selected | Normal operation (demo symbols) |
| Neither has data | No data — log warning, error banner in UI | Empty arrays from all data endpoints |

**"No data" state API contract:**

| Endpoint | Response |
|----------|----------|
| `GET /api/health` | `{ status: "ok" }` (unchanged — server is running) |
| `GET /api/windows` | `{ preOffsets: [], postOffsets: [], defaultPre: null, defaultPost: null }` |
| `GET /api/symbol-summary` | `[]` |
| `GET /api/gap-stats` | `[]` |
| `GET /api/categories` | `[]` |
| `GET /api/presence` | 400 (requires symbols) |
| `GET /api/symbol-events` | `[]` |
| `GET /api/outside-window` | `[]` |
| `GET /api/year-month-coverage` | `[]` |

All other data endpoints (POST variants) follow the same pattern. No 5xx errors — the server returns empty results gracefully.

The server boot flow:

```
┌─ Config loader resolves paths (warns, doesn't crash if missing)
│   ↓
├─ Try discoverWindows(ohlcvGapOutputDir)
│   ├─ [has windows] → dataSource = "real", activeDir = ohlcvGapOutputDir
│   └─ [empty/missing]
│       └─ Try discoverWindows(demoDataDir)
│           ├─ [has windows] → dataSource = "demo", activeDir = demoDataDir
│           └─ [empty/missing] → dataSource = "none", activeDir = null
│
├─ Resolve prePath()/postPath()/categoriesParquetPath() against activeDir
│   (when activeDir is null, these functions fall back gracefully)
│
├─ Server starts listening
```

### 2.3 No runtime toggle

There is no runtime switch between data sources. The server does not expose a `POST /api/data-source` endpoint. There is no toggle control in the UI. The data source is fixed for the server's lifetime, making the architecture simpler and eliminating the need for runtime cache invalidation, type widening, or UI state management around data source changes.

### 2.4 Auto-fallback suppresses the Header's error banner

The existing `Header` component in `client/src/App.tsx` currently shows a red error banner when no windows are found:

```tsx
{windows && windows.preOffsets.length === 0 && windows.postOffsets.length === 0 ? (
  <p style={{ color: "#c33", margin: 0, fontSize: "0.9rem" }}>
    No scan window data found. ...
  </p>
) : (...)}
```

Under auto-fallback, the demo data directories exist, so `windows.preOffsets.length > 0` and the error banner won't show. The banner only appears when **neither** real nor demo data has offset directories. This is correct — no change needed.

---

## 3. Demo Data Specification

### 3.1 Timeframe

| Property | Value |
|----------|-------|
| Total span | 2 years (2024-01-01 → 2025-12-31) |
| Trading days | All weekdays (Mon–Fri) — ~252 per year, ~504 total |
| Offset types | Pre-scan (`-24w`, `-12w`, `-4w`) and Post-scan (`+3d`, `+4w`) — see §4.1 |

The full 2-year span defines the **canonical** presence pattern for each symbol (see §3.6). Each offset window subsamples this pattern based on its own lookback length.

### 3.2 Symbol Names

Use obvious fake tickers, 3–5 characters, all lowercase. Avoid any overlap with real symbols.

| Ticker | Sector | Sub-sector |
|--------|--------|------------|
| `f1` | Finance and Insurance | Securities, Commodity Contracts, and Other Financial Investments... |
| `f2` | Finance and Insurance | Credit Intermediation and Related Activities |
| `f3` | Finance and Insurance | Insurance Carriers and Related Activities |
| `f4` | Finance and Insurance | Funds, Trusts, and Other Financial Vehicles |
| `h1` | Health Care and Social Assistance | Hospitals |
| `h2` | Health Care and Social Assistance | Ambulatory Health Care Services |
| `h3` | Health Care and Social Assistance | Nursing and Residential Care Facilities |
| `h4` | Health Care and Social Assistance | Social Assistance |
| `i1` | Information | Telecommunications |
| `i2` | Information | Data Processing, Hosting and Related Services |
| `i3` | Information | Publishing Industries (except Internet) |
| `i4` | Information | Motion Picture and Sound Recording Industries |
| `i5` | Information | Other Information Services |
| `t1` | Transportation and Warehousing | Air Transportation |
| `t2` | Transportation and Warehousing | Rail Transportation |
| `t3` | Transportation and Warehousing | Truck Transportation |
| `t4` | Transportation and Warehousing | Warehousing and Storage |
| `t5` | Transportation and Warehousing | Support Activities for Transportation |
| `m1` | Manufacturing | Computer and Electronic Product Manufacturing |
| `m2` | Manufacturing | Chemical Manufacturing |
| `m3` | Manufacturing | Food Manufacturing |
| `m4` | Manufacturing | Machinery Manufacturing |
| `m5` | Manufacturing | Transportation Equipment Manufacturing |
| `m6` | Manufacturing | Beverage and Tobacco Product Manufacturing |
| `m7` | Manufacturing | Pharmaceutical and Medicine Manufacturing |

**Rationale for sector selection:**

| Sector | Sub-sectors used | Reason |
|--------|-----------------|--------|
| Finance and Insurance | 4 of 4 | Plenty of symbols, clean 4-way split |
| Health Care and Social Assistance | 4 of 4 | Distinct sub-sector names |
| Information | 5 of 5 | Showcases the most sub-sectors without too many |
| Transportation and Warehousing | 5 of 10 | Good variety, not the largest |
| Manufacturing | 7 of 21 | Largest sector; picks a few distinct sub-sectors |

Total: **25 symbols**, spanning 5 sectors and 25 sub-sectors.

### 3.3 Coverage Pattern Dimensions

Each symbol gets a combination of the following dimensions:

#### A. Scan count across the span

| Level | Symbol Events | Description |
|-------|---------------|-------------|
| High | ~12 scans/year (one per month) | Full 2 years → ~24 scans |
| Medium | ~4 scans/year (one per quarter) | Full 2 years → ~8 scans |
| Low | ~1 scan/year | Full 2 years → ~2 scans |

#### B. OHLCV data availability (over the full 2-year canonical span)

| Level | Coverage rate | Description |
|-------|--------------|-------------|
| Complete | 1.0 | Every trading day present |
| High | ~0.90–0.99 | Most days present, occasional gaps |
| Partial | ~0.40–0.70 | Significant missing days |
| Sparse | ~0.05–0.20 | Very few days present |
| None | 0.0 | Zero OHLCV data for this symbol |

#### C. Time span (when scans + OHLCV exist)

| Pattern | Start | End | Description |
|---------|-------|-----|-------------|
| Full span | 2024-01 | 2025-12 | Covers entire 2-year window |
| Late start | 2024-07 | 2025-12 | Appears halfway through |
| Early end | 2024-01 | 2025-03 | Disappears before end |
| Middle only | 2024-07 | 2025-06 | Only in the middle year |
| Start gap | 2024-01 | 2025-12 | Exists full span but with early missing window |
| End gap | 2024-01 | 2025-12 | Exists full span but with late missing window |

### 3.4 Symbol Coverage Matrix

Combine the dimensions to produce a diverse set:

| Symbol | Scans/year | OHLCV coverage | Time span | Notes |
|--------|-----------|---------------|-----------|-------|
| `f1` | 12 | Complete | Full | Gold standard — everything present |
| `f2` | 12 | High (0.95) | Late start (2024-07) | Good coverage, late appearance |
| `f3` | 4 | Partial (0.50) | Full | Few scans, big gaps |
| `f4` | 1 | Sparse (0.10) | Full | Rare scans, almost no OHLCV |
| `h1` | 12 | None (0.0) | Full | Zero OHLCV, many scans |
| `h2` | 12 | High (0.92) | Early end (2025-03) | Good, then cutoff |
| `h3` | 4 | Partial (0.60) | Middle only (2024-07–2025-06) | Short active window |
| `h4` | 1 | Complete | Late start, early end (2024-07–2025-03) | Tiny window, complete within it |
| `i1` | 12 | High (0.98) | Full | Near-perfect |
| `i2` | 12 | Complete | Full | Perfect (second gold standard) |
| `i3` | 4 | Partial (0.40) | Full | Medium scans, big gaps |
| `i4` | 4 | Sparse (0.15) | Late start (2024-07) | Late, sparse |
| `i5` | 1 | None (0.0) | Full | Zero OHLCV, rare scans |
| `t1` | 12 | High (0.93) | Full, start gap (missing Jan–Mar 2024) | Full span, early gap |
| `t2` | 12 | High (0.91) | Full, end gap (missing Oct–Dec 2025) | Full span, late gap |
| `t3` | 4 | Partial (0.45) | Full, start gap + end gap | Both early and late gaps |
| `t4` | 4 | Complete | Middle only (2024-07–2025-06) | Perfect within short window |
| `t5` | 1 | Sparse (0.08) | **Full** (2024-01) | Very sparse — see §4.5 for outside-window handling |
| `m1` | 12 | Complete | Full | Perfect (third gold standard) |
| `m2` | 12 | High (0.94) | Full | Excellent |
| `m3` | 12 | Partial (0.55) | Full | Many scans but big gaps |
| `m4` | 4 | Partial (0.65) | Late start (2024-07) | Medium coverage, late |
| `m5` | 4 | Sparse (0.12) | Full | Rare ohlcv |
| `m6` | 1 | Complete | Full | Only 2 scans, but perfect within them |
| `m7` | 1 | None (0.0) | Full | Zero ohlcv, rare scans |

This yields the following distribution:

| Metric | Count |
|--------|-------|
| Total symbols | 25 |
| Complete coverage | 4 (`f1`, `i2`, `m1`, `m6`) |
| Zero OHLCV | 3 (`h1`, `i5`, `m7`) |
| High coverage (0.90–0.99) | 6 |
| Partial coverage (0.40–0.70) | 7 |
| Sparse (0.05–0.20) | 4 |
| None (0.0) | 3 |
| Full time span | 16 |
| Late start or early end | 7 |
| Middle only | 2 |
| With explicit gaps | 3 (`t1`, `t2`, `t3`) |

> **Change from v1:** `t5` now has a **Full** time span (2024-01 → 2025-12) instead of "Late start (2025-01)". This avoids a logical contradiction: outside-window dates for `t5` need to exist in the canonical timeline but fall outside scan windows. With a late start of 2025-01, there are no canonical OHLCV dates in 2024 to be "outside-window." Full span + sparse coverage gives the same visual effect (almost no data) while allowing outside-window dates at the beginning to be populated correctly. See §4.5.

### 3.5 Sub-sector Mapping (categories parquet)

The categories parquet requires `symbol`, `sector`, `sub-sector`, `industry`, `industry_group`, and `exchange` columns. For demo purposes:

- **`sector`**: One of the 5 selected sectors
- **`sub-sector`**: As mapped in §3.2
- **`industry`**: Same as `sub-sector` (simplification)
- **`industry_group`**: Same as `sector` (simplification)
- **`exchange`**: `"DEMO"` for all demo symbols

### 3.6 Per-offset Coverage Derivation (Critical: Full-span first, then subsample)

The coverage matrix in §3.4 defines each symbol's canonical presence over the **full 2-year span**. Each offset's data is derived by **subsampling** this canonical pattern through that offset's lookback windows. This ensures realistic cross-offset variance.

**Algorithm:**

```
1. Generate canonical timeline (full 2 years, ~504 trading days)
   for each symbol based on §3.4 matrix:
   - Determines which dates the symbol exists (time span)
   - Determines which dates have OHLCV data (coverage level with gap personality)
   - Determines Symbol Event dates (scans/year frequency with jitter)

2. For each offset directory (e.g., offset_-24w):
   a. Compute each Symbol Event's lookback window
      (e.g., 24-week lookback before each Symbol Event end_date)
   b. Collect ALL trading days across ALL lookback windows (deduplicated)
      → these are the "expected" days for this offset
   c. Intersect the expected days with the canonical presence:
      → a day is "present" in this offset iff it is in both
        the expected set AND the canonical OHLCV-present set
   d. Compute per-offset metrics:
      total_dates = |expected days|
      dates_present = |present intersection|
      coverage_rate = dates_present / total_dates
```

**Consequences:**

| Symbol | Canonical (full span) | 24w offset (expected) | 3d offset (expected) |
|--------|----------------------|----------------------|---------------------|
| `f1` (complete) | 1.0 | 1.0 | 1.0 |
| `t1` (start gap) | 0.93 | ~0.88 (gap falls inside many windows) | ~0.95 (gap may miss some windows) |
| `h3` (mid only) | 0.60 (full span denominator) | ~0.60 (similar window scope) | 1.0 (tiny windows may fully contain the middle period) |

This naturally produces the kind of per-symbol, per-offset variance that the cross-window comparison plots (M, N) are designed to visualize.

**Gap personality (§5.7) remains as the mechanism that generates the canonical gap pattern** — the block-based approach described there produces the full-span pattern. Offset subsampling then derives per-offset data.

---

## 4. Generated Parquet Files

The script writes into `demo-data/` (relative to project root). For each offset directory, it creates the same 4 tables the real pipeline produces.

### 4.1 Offset directories

Pick representative offsets that give the cross-window features interesting data without generating all 10 directories:

| Offset dir | Symbolic name |
|------------|---------------|
| `offset_-24w` | Pre-scan, 24-week lookback |
| `offset_-12w` | Pre-scan, 12-week lookback |
| `offset_-4w` | Pre-scan, 4-week lookback |
| `offset_3d` | Post-scan, 3-day forward |
| `offset_4w` | Post-scan, 4-week forward |

With 5 offsets × 4 tables = **20 parquet files** total.

> **Note:** This subset produces 11 window configs (3 pre-only + 3×2 combined + 2 post-only = 11) rather than the real data's 35. The Cross-Window Heatmap (Plot N) will be sparser — 6×11 cells vs 6×35. This is a deliberate trade-off to keep generation fast and file count low. See §9.4 for FRONTEND.md updates needed.

### 4.2 Table: `ohlcv_prop_days_present_df.parquet`

**⚠️ Column names must match the real pipeline's parquet schema, NOT the TypeScript response type.** The actual parquet file uses `count`, `sum`, `prop` — these are aliased to `total_dates`, `dates_present`, `coverage_rate` in the SQL query in `server/src/queries/symbolSummary.ts`. (Note: `ARCHITECTURE.md` §4 currently documents the aliased TypeScript names — this is accurate only for the API response shape, not the parquet schema. The plan here documents the actual parquet column names.)

One row per symbol, per offset.

| Column (parquet) | Type | Example | Maps to TypeScript field |
|---|---|---|---|
| `symbol` | Varchar | `f1` | `symbol` |
| `count` | Int64 | 504 | `total_dates` (aliased in SQL) |
| `sum` | Int64 | 504 | `dates_present` (aliased in SQL) |
| `prop` | Double | 1.0 | `coverage_rate` (aliased in SQL) |
| `all_ohlcv_dates_present` | Boolean | true | `all_ohlcv_dates_present` |

> **Note on `all_ohlcv_dates_present`:** In the real pipeline, this column may or may not be stored in the parquet — the SQL query in `symbolSummary.ts` computes it as `(p.prop = 1.0)`, not by reading a column. For consistency across all four tables and to prevent future schema drift, the demo script **writes** this column; it is **not read** by the current query. This is harmless and keeps the demo structurally aligned with a future pipeline version that might store it.

Compute `count` (total expected trading days) from the offset's scan windows for each symbol. Compute `sum` (dates present) and `prop` = `sum / count` from the subsampled presence data.

### 4.3 Table: `ohlcv_present_by_date_df.parquet`

One row per (symbol, trading day) in the merged scan-history windows. This is the largest table (~2,000–12,000 rows for 25 symbols).

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar |  |
| `date` | Date | Trading day |
| `ohlcv_present` | Boolean | True if OHLCV data exists for this day |
| `download_error` | Boolean | Set to `false` for all demo rows |
| `end_date` | Date | Scan event boundary date (matches real pipeline schema; set to DuckDB `NULL` for demo) |

> **Why `end_date` is included:** The real pipeline's `ohlcv_present_by_date_df.parquet` has an `end_date` column. While no current query uses it, including it prevents future schema mismatches and keeps the demo data structurally consistent with the real data. The value is DuckDB `NULL` (not the string `"NULL"` or an empty string).
>
> **Note on `download_error`:** Since the demo data always includes this column (set to `false`), `hasColumn()` in `presenceData.ts` will always return `true` for demo parquet files. The backwards-compatible code path that omits `download_error` from responses (when the column is missing) is never exercised by demo data. This is fine — that path is covered by the existing `tiny_24w_presence.parquet` fixture which intentionally excludes the column.

### 4.4 Table: `ohlcv_present_by_scan_df.parquet`

**⚠️ Column name differs from what you might expect.** The real pipeline uses `total_dates_ohlcv_present` (not `dates_present`) for the field that is aliased as `dates_present` in the SQL query in `server/src/queries/scanIntervals.ts`.

One row per Symbol Event per symbol.

| Column (parquet) | Type | Notes |
|---|---|---|
| `symbol` | Varchar |  |
| `end_date` | Date | Scan event date |
| `total_dates` | Int64 | Trading days in this interval |
| `total_dates_ohlcv_present` | Int64 | Days with OHLCV in this interval (NOT `dates_present`) |
| `all_ohlcv_dates_present` | Boolean | True iff `total_dates_ohlcv_present = total_dates` |

### 4.5 Table: `ohlcv_with_no_scan_date_match_df.parquet`

OHLCV data that exists for a symbol but falls outside all its scan windows. To exercise the outside-window feature (Plot E gray overlay), **this table should NOT be empty**.

| Symbol | Outside-window dates | Rationale |
|--------|---------------------|-----------|
| `t1` | 2024-01-02 through 2024-01-05 (4 dates) | These fall before `t1`'s first scan (which starts after Jan 2024 due to the start-gap personality) |
| `t5` | 2024-01-02 through 2024-01-09 (6 dates) | `t5` has full time span but almost zero OHLCV, and its sparse scans (1/year) may start later in the year. These early-January dates have OHLCV data (part of the sparse coverage) but fall outside all scan windows |

> **Why this works:** `t5` now has a full 2024–2025 time span (corrected from v1). With full time span + sparse coverage + only ~2 scans total, early dates in January 2024 naturally fall outside those scan windows' lookback ranges. The outside-window generator iterates over the canonical OHLCV-present dates and emits those not covered by any scan window in the current offset.

All other symbols should have zero rows (their scan windows encompass all their OHLCV data).

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar | `t1` or `t5` |
| `date` | Date | Trading day outside all scan windows |

### 4.6 Categories table: `symbol_industry_df.parquet`

| Column | Type | Example |
|--------|------|---------|
| `symbol` | Varchar | `f1` |
| `industry` | Varchar | `Securities, Commodity Contracts, and Other Financial Investments and Related Activities` |
| `exchange` | Varchar | `DEMO` |
| `sector` | Varchar | `Finance and Insurance` |
| `sub-sector` | Varchar | `Securities, Commodity Contracts, and Other Financial Investments and Related Activities` |
| `industry_group` | Varchar | `Finance and Insurance` |

---

## 5. Script Design

### 5.1 File location and runner

```
scripts/generate-demo-data.mjs
```

Use `.mjs` (ESM) with the **same boilerplate and runner** as the existing `scripts/generate-window-types.mjs`:

- Import `__dirname` via `fileURLToPath(import.meta.url)` (ESM polyfill, used by marker-file discovery)
- Run with **`node`** (not `npx tsx`), matching the existing `package.json` convention:

  ```bash
  node scripts/generate-demo-data.mjs
  ```

This ensures:

- No unnecessary `tsx` dependency for a plain JS script
- Consistent runner across both generation scripts
- `package.json` can add the script as `"generate:demo": "node scripts/generate-demo-data.mjs"`

### 5.2 Dependencies

Relies on `@duckdb/node-api` which is already a dependency of the `server/` workspace (hoisted to root `node_modules/` by npm workspaces):

```bash
node scripts/generate-demo-data.mjs
```

A seeded PRNG is needed. To avoid adding external dependencies, implement a simple **mulberry32** PRNG inline in the script. The seed defaults to `42` and is overridable via `--seed` CLI argument.

```javascript
// Mulberry32 — fast, 32-bit, deterministic
function mulberry32(seed) {
  return function() {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
```

No additional npm dependencies needed.

### 5.3 Script structure

```
generate-demo-data.mjs
├── fileURLToPath + dirname boilerplate (matches generate-window-types.mjs)
├── findProjectRoot() (copied from generate-window-types.mjs)
├── loadConfig() (reads server.config.json via project root)
├── Constants (symbol definitions, timeframe, coverage matrix, OFFSETS list)
├── Seeded PRNG: mulberry32(seed) → () → number
├── Helper: generateTradingDays(start, end) → Date[]
├── Helper: generateScans(symbol, scansPerYear, timeSpan, rng) → intervals[]
│     → each interval: { end_date, total_dates, total_dates_ohlcv_present, all_ohlcv_dates_present }
├── Helper: generateCanonicalPresence(symbol, timeSpan, coverageLevel, gapPersonality, rng)
│     → Map<date, ohlcv_present>  ← THE CANONICAL 2-YEAR PATTERN
├── Helper: computeOffsetSubsample(symbol, canonicalPresence, scanIntervals, offsetWeeks)
│     → For the given offset, collect all lookback windows, intersect
│       with canonical presence, return { presence_by_date[], scan_rows[], summary_row }
├── Helper: writeParquet(path, columns, rows) → void (writes via @duckdb/node-api)
│     Implementation sketch:
│     ```javascript
│     async function writeParquet(path, schema, rows) {
│       const conn = await db.connect();
│       try {
│         // Create temp table with typed columns
│         const colDefs = schema.map(([name, type]) => `"${name}" ${type}`).join(", ");
│         await conn.run(`CREATE OR REPLACE TABLE tmp (${colDefs})`);
│         // Insert rows into temp table
│         const appender = conn.createAppender("tmp");
│         for (const row of rows) {
│           const values = schema.map(([name]) => row[name]);
│           appender.appendRow(values);
│         }
│         appender.close();
│         // Export to parquet
│         await conn.run(`COPY tmp TO '${path}' (FORMAT PARQUET)`);
│         await conn.run("DROP TABLE tmp");
│       } finally {
│         conn.closeSync();
│       }
│     }
│     ```
│     Schema is an array of `[name, type]` pairs (e.g., `[["symbol", "VARCHAR"], ["count", "INTEGER"]]`).
│     All 21 tables share the same DuckDB instance for efficiency.
├── Helper: validateFile(path, expectedRowHint) → void (checks exists + non-zero size; no readback)
├── Main:
│   ├── Parse --seed from argv
│   ├── Create demo-data/ + offset subdirectories
│   ├── STEP 1: Generate canonical presence for ALL symbols
│   │     (one Map<symbol, Map<date, present>> across the full 2-year span)
│   ├── STEP 2: For each offset:
│   │   ├── Compute subsampled presence per symbol via offset lookback windows
│   │   ├── Compute summary (count/sum/prop) per symbol
│   │   ├── Compute Symbol Events per symbol
│   │   ├── Compute outside-window dates (t1, t5 only)
│   │   ├── Write all 4 parquet files
│   │   ├── Validate each written parquet (file exists, non-zero size)
│   ├── Write categories parquet
│   ├── Print summary
└── Error handling (exit on first failure)
```

### 5.4 Output directory

```
demo-data/                 (relative to project root)
├── offset_-24w/
│   ├── ohlcv_prop_days_present_df.parquet
│   ├── ohlcv_present_by_date_df.parquet
│   ├── ohlcv_present_by_scan_df.parquet
│   └── ohlcv_with_no_scan_date_match_df.parquet
├── offset_-12w/
│   ├── ohlcv_prop_days_present_df.parquet
│   ├── ohlcv_present_by_date_df.parquet
│   ├── ohlcv_present_by_scan_df.parquet
│   └── ohlcv_with_no_scan_date_match_df.parquet
├── offset_-4w/
│   ├── ohlcv_prop_days_present_df.parquet
│   ├── ohlcv_present_by_date_df.parquet
│   ├── ohlcv_present_by_scan_df.parquet
│   └── ohlcv_with_no_scan_date_match_df.parquet
├── offset_3d/
│   ├── ohlcv_prop_days_present_df.parquet
│   ├── ohlcv_present_by_date_df.parquet
│   ├── ohlcv_present_by_scan_df.parquet
│   └── ohlcv_with_no_scan_date_match_df.parquet
├── offset_4w/
│   ├── ohlcv_prop_days_present_df.parquet
│   ├── ohlcv_present_by_date_df.parquet
│   ├── ohlcv_present_by_scan_df.parquet
│   └── ohlcv_with_no_scan_date_match_df.parquet
└── symbol_industry_df.parquet
```

### 5.5 Determinism vs Randomness

The generator uses a **seeded PRNG** (mulberry32) so that output is reproducible across runs. The PRNG seed defaults to `42` and can be overridden via `--seed` CLI argument for testing different data shapes.

| Property | Deterministic? | Rationale |
|----------|---------------|-----------|
| Symbol list, sectors, sub-sectors | Yes | Hardcoded in §3.2 — must not change between runs |
| Coverage rate targets per symbol | Yes | Hardcoded in §3.4 — defines the diversity of the demo |
| **Exact Symbol Event dates** | **No** — jittered | Scan end_dates are jittered by ±1–5 trading days around the regular frequency interval, so symbols with the same scans/year value (e.g. `f1`, `h1`, `i1`) have different actual scan calendars |
| **Gap positions (canonical timeline)** | **No** — random | Which consecutive-day blocks are marked missing is chosen at random (within the constraints of the target coverage rate). Two symbols with the same coverage rate get gaps in different months |
| **Gap lengths (canonical timeline)** | **No** — random | Gap sizes are drawn from a per-symbol distribution (some symbols get many small gaps, others get a few large gaps) |
| **Exact coverage rate achieved** | **No** — jittered | The script targets the rate from §3.4 but samples days randomly, so actual rate may differ by ±0.01–0.02 |
| **Per-offset coverage rates** | **Derived** | Computed from canonical presence via subsampling — varies naturally between offsets |
| **Trading day calendar** | Yes | All weekdays in [start, end] — same list every run |

**Why not purely deterministic?** If every symbol with `scans/year = 12` had scans on the same day-of-month, and every symbol with `coverage = 0.95` had the same gap pattern, the demo would look artificial and wouldn't properly exercise the UI's sorting, filtering, and selection features. Randomness ensures that symbols in the same bucket still look different from each other.

### 5.6 Trading day generation

For simplicity, use all weekdays (Mon–Fri) as trading days, skipping US holidays. The real pipeline uses a more sophisticated calendar, but for demo purposes weekdays-only is close enough and much simpler.

```javascript
function generateTradingDays(start, end) {
  const days = [];
  const d = new Date(start);
  while (d <= end) {
    if (d.getDay() !== 0 && d.getDay() !== 6) days.push(new Date(d));
    d.setDate(d.getDate() + 1);
  }
  return days;
}
```

### 5.7 Coverage pattern implementation

#### Step 1: Generate the canonical 2-year presence pattern

For each symbol:

1. Determine the symbol's **time span** (start date, end date from §3.4)
2. Generate **Symbol Event end_dates** across the time span:
   - Compute the ideal interval: `tradingDaysInSpan / max(1, scansInSpan)`
   - For each scan, pick a random offset between ±20% of the ideal interval (seeded PRNG)
   - This ensures symbols with the same scans/year value don't have scans on the same dates
3. Build the **canonical presence map** (date → present/absent) for ALL trading days in the symbol's time span:
   - For `coverage_rate = 1.0`: all days present — no randomness
   - For `coverage_rate = 0.0`: no days present — no randomness
   - For intermediate rates: select missing-day **blocks** (2–10 consecutive trading days) rather than individual missing days, using random placement. Continue adding blocks until the target coverage rate is approximately met
   - The block-based approach produces realistic-looking gaps (missing weeks, not scattered single days)
4. Gap block sizes are drawn from a per-symbol distribution:
   - High-coverage symbols (0.90–0.99): mostly 1–3 day gaps, occasional 5-day gap
   - Partial-coverage symbols (0.40–0.70): mix of 3–10 day gaps
   - Sparse symbols (0.05–0.20): one or two large blocks (10–30 days), rest single days

#### Per-symbol gap personality

Even symbols with the same target coverage rate get different gap "personalities" to ensure no two look alike:

| Target rate | Symbol A | Symbol B |
|------------|----------|----------|
| 0.95 | `f2`: many 1–2 day gaps spread across the full timeline | `t1`: a single 3-week block at the start, then near-perfect |
| 0.92 | `h2`: small gaps scattered in the second half | `t2`: a single large block at the end |
| 0.55 | `m3`: a few large 10-day blocks spread across the full span | `i3`: many smaller 3–5 day blocks concentrated in first year |
| 0.10 | `f4`: one 45-day block, then sparse random days | `m5`: two 30-day blocks, nothing else |

#### Step 2: Subsample per offset

For each (symbol, offset) pair:

1. Determine which Symbol Events fall within the symbol's time span
2. For each Symbol Event, compute the offset lookback window:
   - Pre-scan offsets (`-24w`, `-12w`, `-4w`): `[end_date - N weeks, end_date]` for each scan
   - Post-scan offsets (`+3d`, `+4w`): `[end_date, end_date + N days/weeks]` for each scan
3. Collect all trading days across all lookback windows (deduplicated) — these are the **expected days** for this offset
4. Intersect with the canonical presence map: a day is "present" in this offset iff it exists in the canonical map AND is marked `ohlcv_present = true`
5. For each Symbol Event, compute:
   - `total_dates`: trading days in that interval
   - `total_dates_ohlcv_present`: of those, how many are present in the canonical map
   - `all_ohlcv_dates_present`: `total_dates === total_dates_ohlcv_present`
6. Compute the summary row for the offset:
   - `count`: total expected days for the symbol in this offset
   - `sum`: present days in this offset
   - `prop`: `sum / count`

#### Step 3: Compute outside-window dates

For each (symbol, offset) pair for `t1` and `t5`:

1. Collect all canonical OHLCV-present dates for the symbol (from Step 1)
2. Collect all expected dates (from Step 2)
3. The outside-window dates are: `canonical_present_dates \ expected_dates`
4. Write these to `ohlcv_with_no_scan_date_match_df.parquet`
5. For all other symbols, the set is empty (their scan windows encompass all their OHLCV data)

This naturally handles the fact that outside-window dates differ per offset, because expected dates differ per offset.

### 5.8 Validation after generation (lightweight)

After writing each parquet file, the script performs a **lightweight validation** — no DuckDB readback:

1. Check the file exists via `fs.existsSync()`
2. Check the file size is greater than zero via `fs.statSync().size > 0`
3. Log file path and size

The heavier verification (row counts, column names, coverage rate accuracy) is handled by the **test suite** (Step 9 tests, which import the demo parquet files through the regular query functions). This keeps the generation script fast and simple.

---

## 6. Config & Server Changes

### 6.1 server.config.json

Add optional `demoDataDir` key:

```json
{
  "ohlcvGapOutputDir": "../../trades_plots_data/OHLCV_gaps/scans_1781716464",
  "categoriesParquet": "../../2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet",
  "demoDataDir": "demo-data",
  "host": "127.0.0.1",
  "port": 3001,
  "clientDistDir": "client/dist"
}
```

The `demoDataDir` key is optional. When absent, the server defaults to `"demo-data"` (resolved against the project root, same as all other paths in the config). The `demoDataDir` path is read from config, not from environment variables. Resolution logic:

```
resolve(project_root, demoDataDir)          // when demoDataDir is set in config
resolve(project_root, "demo-data")          // when demoDataDir is absent from config
```

### 6.2 Config loader: BOTH ohlcvGapOutputDir AND categoriesParquet must be optional at startup

The current `config.ts` throws if any `PATH_KEYS` path doesn't exist on disk. For auto-fallback to work, the server must start even when `ohlcvGapOutputDir` is missing OR `categoriesParquet` is missing (or both).

Required changes to `server/src/config.ts`:

1. Split `PATH_KEYS` into `REQUIRED_PATH_KEYS` (empty) and `OPTIONAL_PATH_KEYS` (both path keys)
2. The `existsSync` check for Optional paths should log a warning instead of throwing
3. The config file KEYS themselves (e.g., that `"ohlcvGapOutputDir"` exists in parsed JSON) are still required — it's only the FILE existence check that becomes optional

```typescript
// Revised approach: split into REQUIRED_PATH_KEYS and OPTIONAL_PATH_KEYS
const REQUIRED_PATH_KEYS: (keyof ServerConfig)[] = [];  // none required to exist on disk
const OPTIONAL_PATH_KEYS: (keyof ServerConfig)[] = ["ohlcvGapOutputDir", "categoriesParquet"];

// In the validation loop (for each key, still check config key exists in parsed JSON):
for (const key of PATH_KEYS) {
  if (parsed[key] === undefined || parsed[key] === null || parsed[key] === '') {
    throw new Error(`Config file is missing required key "${key}"`);
  }
}

// Separate loop for disk existence (OPTIONAL only):
for (const key of OPTIONAL_PATH_KEYS) {
  const resolvedPath = resolve(root, String(parsed[key]));
  if (!existsSync(resolvedPath)) {
    console.warn(`Config path "${key}" resolved to "${resolvedPath}" — not found. Will fall back to demo data if available.`);
  }
}
```

### 6.3 Startup source selection module

A small utility module `server/src/startupSource.ts` that determines the active data source once at startup:

```typescript
// Resolved once at startup, never changes
export const activeSource: "real" | "demo" | "none" = (() => {
  // ... discover windows in ohlcvGapOutputDir; if found, return "real"
  // ... otherwise discover windows in demoDataDir; if found, return "demo"
  // ... otherwise return "none"
})();

export const activeDir: string | null = (() => {
  // Return the resolved base directory for the active source, or null
})();
```

No singleton, no instance methods, no switchTo. Simple module-level constants evaluated once at import time. All other modules import `activeDir` directly.

> **Note on discoverWindows():** This module calls `discoverWindows()` with explicit `baseDir` arguments — first the real config path, then the demo path as fallback. Both calls resolve independently because `discoverWindows()` has no state (cache removed — see §6.6) and accepts a required `baseDir` parameter.

### 6.4 prePath/postPath in db.ts (with test override support)

Update `prePath()` and `postPath()` in `server/src/db.ts` to resolve against `activeDir` from the startup source module. Add an optional `baseDir` parameter for tests.

```typescript
// In db.ts — updated:
import { activeDir } from "./startupSource";
import { prePath as cfgPrePath, postPath as cfgPostPath } from "./config";
import { resolve } from "path";

/**
 * Resolve a pre-SymbolEvent parquet path.
 * When `baseDir` is provided (for tests), resolve against that directory.
 * Otherwise resolve against `activeDir` from startupSource.
 * Falls back to config-based resolution when activeDir is null.
 */
export function prePath(pre: string, table: string, baseDir?: string): string {
  const dir = baseDir ?? activeDir;
  if (dir) return resolve(dir, `offset_-${pre}`, `${table}.parquet`);
  return cfgPrePath(pre, table); // no-data fallback
}

export function postPath(post: string, table: string, baseDir?: string): string {
  const dir = baseDir ?? activeDir;
  if (dir) return resolve(dir, `offset_${post}`, `${table}.parquet`);
  return cfgPostPath(post, table); // no-data fallback
}
```

The `baseDir` parameter is only used in tests. Production code never passes it.

### 6.5 categoriesParquetPath resolved at startup (lazy const, not a function)

Keep `categoriesParquetPath` as a `const` (not a function) to preserve the `pathOverride ?? categoriesParquetPath` call-site pattern in `queries/categories.ts`. Use a lazy IIFE that reads from `activeDir` at module init time:

```typescript
// In db.ts — updated:
import { activeDir, activeSource } from "./startupSource";
import { getCategoriesParquetPath } from "./config";
import { resolve } from "path";

// Lazily resolved at import time — keeps const semantics for call sites.
// The server uses CommonJS modules, where top-level `import` statements are
// transpiled to `require()` calls. Module evaluation order is handled by
// Node's loader — both db.ts and startupSource.ts are imported in index.ts
// before any route handles a request.
export const categoriesParquetPath: string = (() => {
  if (activeSource === "demo" && activeDir) {
    return resolve(activeDir, "symbol_industry_df.parquet");
  }
  if (activeSource === "none") {
    // No data source available — return empty string.
    // queries/categories.ts must null-guard this and return an empty array.
    return "";
  }
  return getCategoriesParquetPath();
})();
```

> **Why `import` is fine in CommonJS:** The server uses CommonJS modules (`"module": "CommonJS"` in `server/tsconfig.json`). Top-level `import` statements in `.ts` files are transpiled by `tsc` to `require()` calls. Node.js handles circular requires by returning whatever exports have been set so far — in practice, both `db.ts` and `startupSource.ts` are imported from `index.ts` before any request handler runs, so the module evaluation order is well-defined. No `require()` trickery is needed.

> **"none" state:** When `activeSource === "none"`, `categoriesParquetPath` returns an empty string. The `queries/categories.ts` module must add a null-guard:
>
> ```typescript
> export async function queryCategories(): Promise<SymbolCategory[]> {
>   if (!categoriesParquetPath) return [];
>   return query<SymbolCategory>(`SELECT DISTINCT ... FROM '${categoriesParquetPath}' ...`);
> }
> ```
>
> This prevents a DuckDB error when no data source is available.

### 6.6 discoverWindows() — remove internal cache, require explicit baseDir

In `server/src/windows.ts`, remove the module-level `_runtimeWindows` cache. `discoverWindows()` becomes a pure directory lister with no state and **no default directory** — callers must always pass an explicit `baseDir`:

```typescript
// In windows.ts — updated:
import { readdirSync, existsSync } from "fs";

/**
 * Scans the given directory for offset_* subdirectories and returns sorted
 * arrays of pre-SymbolEvent and post-SymbolEvent offset names.
 *
 * No caching — the startupSource module provides module-level constants
 * that are evaluated once and never change, and the directory listing is
 * cheap (~20 entries max).
 *
 * No default directory — callers must always pass an explicit baseDir.
 * This prevents a circular import with startupSource.ts (which itself
 * calls discoverWindows during source selection).
 */
export function discoverWindows(baseDir: string): {
  pre: string[];
  post: string[];
} {
  const pre: string[] = [];
  const post: string[] = [];

  if (!existsSync(baseDir)) return { pre, post };

  for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const name = entry.name;
    if (name.startsWith("offset_-")) {
      pre.push(name.slice("offset_-".length));
    } else if (name.startsWith("offset_")) {
      post.push(name.slice("offset_".length));
    }
  }

  // Sort by unit suffix first, then by numeric prefix.
  const sortByUnitThenNum = (a: string, b: string) => {
    const unitA = a.match(/[a-z]+$/i)?.[0] ?? "";
    const unitB = b.match(/[a-z]+$/i)?.[0] ?? "";
    if (unitA !== unitB) return unitA.localeCompare(unitB);
    const numA = parseInt(a.match(/^\d+/)?.[0] ?? "0", 10);
    const numB = parseInt(b.match(/^\d+/)?.[0] ?? "0", 10);
    return numA - numB;
  };

  pre.sort(sortByUnitThenNum);
  post.sort(sortByUnitThenNum);

  return { pre, post };
}
```

The `clearWindowsCache()` export is kept as a no-op for backward compatibility (tests that call it will still work):

```typescript
/** @deprecated No caching anymore — kept for backward compatibility. */
export function clearWindowsCache(): void { /* no-op */ }
```

> **Why require explicit baseDir:** The function must NOT import `activeDir` from `startupSource.ts`, because `startupSource.ts` itself calls `discoverWindows()` during its module-level source evaluation. Importing `activeDir` from `startupSource.ts` in `windows.ts` would create a circular dependency:
>
> ```
> windows.ts  ← imports  activeDir from startupSource.ts
>      ↑  (circular!)  ↓
> startupSource.ts  →  calls discoverWindows() from windows.ts
> ```
>
> By making `baseDir` a required parameter, there is no import from `startupSource.ts` in `windows.ts`, breaking the cycle completely.
>
> Callers that previously relied on the default directory must now import `activeDir` themselves and pass it:
>
> ```typescript
> // In routes/windows.ts — updated:
> import { discoverWindows } from "../windows";
> import { activeDir } from "../startupSource";
>
> windowsRouter.get("/windows", (_req, res) => {
>   const { pre, post } = discoverWindows(activeDir!);
>   // ...
> });
> ```
>
> **Why remove the cache:** Caching is unnecessary because:
>
> 1. `startupSource.ts` resolves `activeDir` once and stores it as a const — that IS the cache
> 2. Routes call `discoverWindows()` per-request, but the directory listing is cheap (~20 entries max)
> 3. The existing cache prevented startupSource.ts from scanning both directories sequentially

---

## 7. .gitignore Changes

The `demo-data/` output directory must be gitignored. The new script must be committed.

Current `.gitignore`:

```
scripts/
!scripts/generate-window-types.mjs
```

Changes needed:

```
scripts/
!scripts/generate-window-types.mjs
!scripts/generate-demo-data.mjs        ← NEW: commit the demo script
demo-data/                              ← NEW: never commit generated parquet files
```

---

## 8. Steps to Implement

### Step 1: Update `scripts/generate-window-types.mjs`

Modify the existing type generation script to scan BOTH `ohlcvGapOutputDir` AND `demoDataDir`, unioning the results.

> **Edge case note:** The union approach means `PRE_OFFSETS`/`POST_OFFSETS` (compile-time types) become a superset of offsets from both sources. `parseWindowConfig.ts` validates against these types, so a crafted request could pass an offset that exists in one source but not the active one, causing a DuckDB error at query time. In normal use, the frontend dropdowns are populated from `GET /api/windows` (runtime, active-directory only), so users cannot trigger this. This is an acceptable edge case — a malformed request producing a 500 is consistent with the existing error pattern.

```javascript
function main() {
  const root = findProjectRoot(__dirname);
  const config = loadConfig(root);
  const realDir = resolve(root, config.ohlcvGapOutputDir);
  const demoDir = config.demoDataDir
    ? resolve(root, config.demoDataDir)
    : resolve(root, "demo-data");

  const realWindows = scanWindows(realDir);
  const demoWindows = scanWindows(demoDir);

  // Union: combine pre/post from both sources, deduplicate, sort
  const pre = [...new Set([...realWindows.pre, ...demoWindows.pre])].sort(...);
  const post = [...new Set([...realWindows.post, ...demoWindows.post])].sort(...);

  // Proceed with type generation using the union
  const content = generateTypes({ pre, post });
  const outPath = resolve(root, "shared", "windows.generated.ts");
  writeFileSync(outPath, content, "utf-8");
}
```

This ensures:

- When real data exists and demo data exists → types include the union (all offsets)
- When only real data exists → types include only real offsets
- When only demo data exists → types include only demo offsets
- When neither exists → empty arrays (same as current behavior)

### Step 2: Write the generation script

File: `scripts/generate-demo-data.mjs`

- Constants for all 25 symbols with their sector/sub-sector/coverage matrix
- Seeded PRNG (mulberry32)
- Trading day generator (weekdays, 2-year span)
- Canonical presence generator (Step 1 in §5.7)
- Per-offset subsampler (Step 2 in §5.7)
- Outside-window computation (Step 3 in §5.7)
- Write 20 parquet files + 1 categories parquet
- Lightweight validation: exists + non-zero size (no DuckDB readback)
- CLI progress output

> **Step size note:** This is the largest step (~300+ lines). If following strict incremental development, consider decomposing into sub-steps: (2a) PRNG + trading days + canonical presence, (2b) offset subsampling + parquet writing, (2c) outside-window + categories + validation + CLI polish. Each sub-step includes its own mini-test (run the partial script, inspect output).

### Step 3: Update `package.json`

Add the demo data script to root `package.json` scripts:

```json
{
  "scripts": {
    "generate:windows": "node scripts/generate-window-types.mjs",
    "generate:demo":    "node scripts/generate-demo-data.mjs",
    "dev":  "npm run generate:windows && concurrently ...",
    ...
  }
}
```

### Step 4: Update .gitignore

Add `demo-data/` and `!scripts/generate-demo-data.mjs`.

### Step 5: Make config paths optional

In `server/src/config.ts`:

- Split `PATH_KEYS` into empty `REQUIRED_PATH_KEYS` and `OPTIONAL_PATH_KEYS`
- Log a warning instead of throwing for missing directories
- Add `demoDataDir?: string` to `ServerConfig` interface (optional key)

### Step 6: Add startup source selection module

New file `server/src/startupSource.ts`:

- Module-level constants `activeSource` and `activeDir`, evaluated once at import
- No singleton, no instance, no methods — just resolved values
- Tries real data first, falls back to demo data, then `"none"`
- Both `activeSource` and `activeDir` are exported

### Step 7: Update prePath/postPath in db.ts

In `server/src/db.ts`:

- Update `prePath()` and `postPath()` to resolve against `activeDir` from the startup source module
- Add optional `baseDir` parameter for test overrides
- Keep backward compatibility: default (no baseDir) uses `activeDir`

### Step 8: Update categoriesParquetPath in db.ts

Replace the eager const with a lazy IIFE that reads from `activeDir`/`activeSource` at module init time. Keep it as a `const` — not a function — to preserve the `pathOverride ?? categoriesParquetPath` pattern in `queries/categories.ts`.

### Step 9: Update discoverWindows() in windows.ts

- Remove internal `_runtimeWindows` cache
- Make `baseDir` a required parameter (no default — prevents circular import with `startupSource.ts`)
- Remove the import of `activeDir` from `startupSource.ts`
- Keep `clearWindowsCache()` as no-op for backward compat
- Update route callers (`windowsRouter`) to import and pass `activeDir` explicitly

### Step 10: Update parseWindowConfig.ts if needed

No changes needed. `parseWindowConfig.ts` validates against the compile-time `PRE_OFFSETS`/`POST_OFFSETS` constants (from `shared/windows.generated.ts`). Step 1 ensures these types include all demo offsets, so validation passes. The runtime `GET /api/windows` endpoint discovers offsets from the active directory and populates frontend dropdowns — any offset shown in the UI is guaranteed valid. See Step 1 edge case note for the crafted-request scenario.

### Step 11: Run the script and verify

```bash
node scripts/generate-demo-data.mjs
npm run dev  # with empty/disconnected ohlcvGapOutputDir
# Verify plots render with demo data
# Then point config back at real data + verify it uses real data
```

### Step 12: Write tests

| What to test | Type | Details |
|---|---|---|
| **Demo data generation script** | Unit (manual run) | — |
| **`startupSource` module** | Server unit | Test with fixtures: real data present, demo fallback, no data at all |
| **`prePath`/`postPath` with demo override** | Server unit | Pass a fixture directory as `baseDir` param, verify path resolution |
| **`prePath`/`postPath` in "none" state** | Server unit | When `activeDir` is null and no `baseDir` is passed, falls back to config-based resolution (existing behavior) |
| **`discoverWindows()` with explicit baseDir** | Server unit | Returns correct windows from a fixture directory; rejects missing directories gracefully (empty arrays) |
| **Config loader: missing `ohlcvGapOutputDir` AND `categoriesParquet`** | Server unit | Logs warning, doesn't throw (auto-fallback path) |
| **`categoriesParquetPath` resolved** | Server unit | Returns correct path based on startup source; returns demo path when demo is active; returns empty string when source is "none" |
| **`categoriesParquetPath` — empty string guard in query** | Server unit | `queryCategories()` returns `[]` (not a DuckDB error) when `categoriesParquetPath` is empty |
| **Auto-fallback integration** | Server (supertest) | Both real data dirs missing, verify ALL 7 query endpoints return valid demo data |
| **Query execution against demo parquet** | Server (supertest) | With demo data active, verify `symbolSummary`, `gapStats`, `presence`, `scanIntervals`, `outsideWindow`, `yearMonthCoverage`, `categories` all return correct data with demo symbols |
| **Categories query with demo data** | Server (supertest) | `GET /api/categories` returns demo symbols (f1, h1, etc.) when demo is active |
| **Neither source has data** | Server (supertest) | Both directories empty — verify `/api/windows` returns `{preOffsets: [], postOffsets: [], defaultPre: null, defaultPost: null}`, all data endpoints return `[]`, `/api/health` still responds with 200 |
| **Existing prePath/postPath tests still pass** | Server unit | The existing `db.test.ts` assertions against `prePath('24w', 'ohlcv_present_by_date_df')` use the config-based fallback path. These tests need a real config with `ohlcvGapOutputDir` pointing at a valid directory, OR the tests should pass an explicit `baseDir` parameter. Update the test accordingly |

> **Note on `reloadConfig()`:** The existing `config.ts` exports `reloadConfig()` for tests that switch config fixtures. After these changes, `startupSource.ts` evaluates its module-level constants once at import time. If a test calls `reloadConfig()` after the module is already imported, `startupSource` will NOT re-evaluate. Tests that need a different config must set `CONFIG_PATH` before importing the server module (already the pattern for existing route tests). No change needed — document this in the test file.

### Step 13: Document in AGENTS.md, BACKEND.md, ARCHITECTURE.md, and FRONTEND.md

See §9 for full documentation changes.

---

## 9. Documentation Changes

### 9.1 ARCHITECTURE.md

Add a new section **§4.1 Demo Data** between §4 (Data Sources) and §5 (Shared TypeScript Types):

> ### 4.1 Demo Data
>
> The Coverage Explorer supports a synthetic demo data set for evaluation and
> development when real pipeline data is unavailable. Demo data is generated by
> `scripts/generate-demo-data.mjs` and stored in `demo-data/` (configurable via
> the `demoDataDir` key in `server.config.json`).
>
> **Auto-fallback:** When `ohlcvGapOutputDir` contains zero offset directories,
> the server automatically uses demo data. A subtle banner in the UI indicates
> this mode. The data source is chosen once at startup and never changes.
>
> Demo data consists of 25 synthetic symbols spanning 5 sectors and 25 sub-sectors
> over a 2-year timeframe.
>
> | Aspect | Detail |
> |--------|--------|
> | Symbol count | 25 |
> | Sectors | Finance and Insurance, Health Care, Information, Transportation, Manufacturing |
> | Time span | 2024-01-01 → 2025-12-31 |
> | Offsets | `-24w`, `-12w`, `-4w` (pre), `+3d`, `+4w` (post) |
> | Coverage variety | Complete, high, partial, sparse, zero; full span, late start, early end, middle only |

### 9.2 BACKEND.md

Update the **Config section** and **DuckDB Setup** to document the `demoDataDir` key and the startup source selection logic. Note that `prePath`/`postPath`/`categoriesParquetPath` resolve against the startup-chosen active directory. Document the optional `baseDir` parameter on `prePath`/`postPath` for test use.

### 9.3 AGENTS.md

Update the **Build & dev commands** section:

```markdown
### Demo data

If the configured data directory has no pipeline output, the app falls back to
demo data automatically at startup. Generate it once:

```bash
node scripts/generate-demo-data.mjs
```

No runtime toggle is available — the data source is fixed for the server's
lifetime.

```
```

### 9.4 FRONTEND.md (NEW — previously omitted)

Update the following sections:

**Startup Prefetch (§6):** The `buildAllWindowConfigs()` loop will produce 11 configs instead of 35 when demo data is active. This is handled automatically at runtime — no code change needed, but documentation should note that the prefetch count varies.

**Across Windows Tab (§8.4):** Replace hard references to "35 configs" with language like "all runtime-discovered configs (35 with real data, 11 with demo data)". The `buildAllWindowConfigs()` call handles this dynamically.

**Plot N description:** Replace "6×35 grid" with "6×N grid where N = number of runtime-discovered window configs" to avoid implying a hard-coded count.

---

## 10. Running the Script

```bash
# From the project root:
node scripts/generate-demo-data.mjs

# Expected output:
# Generating demo data for 25 symbols over 2024-01-01 → 2025-12-31
#   Building canonical presence: 25 symbols across 504 trading days
#   offset_-24w: subsampled 4 tables, 4 OK
#   offset_-12w: subsampled 4 tables, 4 OK
#   offset_-4w: subsampled 4 tables, 4 OK
#   offset_3d: subsampled 4 tables, 4 OK
#   offset_4w: subsampled 4 tables, 4 OK
#   categories: generated 1 table, OK
# Done. 21 parquet files written to demo-data/
```

> **Runner note:** The script uses `node` (not `npx tsx`) to match the existing `generate-window-types.mjs` convention. The `.mjs` extension gives native ESM support.

---

## 11. Size Estimates

| Table | Approx rows | Approx file size |
|-------|-------------|------------------|
| `ohlcv_prop_days_present_df` | 25 × 5 offsets = 125 | ~5 KB |
| `ohlcv_present_by_date_df` | ~25 × 500 avg × 5 offsets = 62,500 | ~750 KB |
| `ohlcv_present_by_scan_df` | ~25 × 12 avg × 5 offsets = 1,500 | ~75 KB |
| `ohlcv_with_no_scan_date_match_df` | ~9 rows × 5 offsets = 45 | ~5 KB |
| `symbol_industry_df` | 25 | ~5 KB |
| **Total** | **~64,195** | **~840 KB** |

Small enough to generate in <1 second on any machine.

---

## 12. Future Considerations

- **Adding more offsets**: The script can be extended to generate additional offset directories — just add to the `OFFSETS` constant. The canonical presence is generated once; each new offset just runs the subsample step.
- **Dynamic window types**: The script should NOT run `generate-window-types.mjs` — window types are discovered at runtime from the actual directory listing, so demo data directories are automatically discovered. However, `generate-window-types.mjs` created in Step 1 will scan both directories, so regeneration picks up any new demo offsets.
- **Regeneration**: If the demo data schema changes (e.g. a new column is added upstream), the script should be updated and re-run. The old `demo-data/` directory can be deleted first.
