# Plan: Demo Data Generation Script

**Date:** 2026-06-17
**Status:** Revised

## 1. Motivation

The Coverage Explorer currently requires real upstream pipeline output (`ohlcv_gaps_by_scan/output/`) to function. When a fresh clone or a new machine has no pipeline data, the app is unusable — `discoverWindows()` returns empty arrays and no plots render.

A demo data script will generate synthetic parquet files from scratch, letting the app start up and display all features even when real data is absent. The demo data should be:

- **Small enough** to generate in <1 second
- **Rich enough** to exercise every plot and filter
- **Self-evidently fake** so nobody mistakes it for real data

## 2. When Demo Data Kicks In

### 2.1 Auto-fallback (no real data available)

When `ohlcvGapOutputDir` is missing or contains zero offset directories, the server automatically falls back to demo data. The **same applies to `categoriesParquet`** — if the real industry parquet is missing, the server uses the demo categories file at `demo-data/symbol_industry_df.parquet`.

| Scenario | What displays |
|----------|---------------|
| `ohlcvGapOutputDir` missing OR empty | Demo data |
| `ohlcvGapOutputDir` has ≥1 offset directory | Real data by default |

This is an **all-or-nothing** check — partial data (e.g. only one offset directory) still counts as real data and takes priority.

> **⚠️ Config loader must not crash for missing paths:** Both `ohlcvGapOutputDir` AND `categoriesParquet` validation must become **optional** — the server must start even when these paths don't exist. See §7.2.

### 2.2 Manual toggle (real data present)

When real data is **present** and the demo data directory also exists and has offset directories, the user can switch between the two at runtime via a **toggle control** in the **header bar**. No server restart is needed.

| Scenario | Toggle? | Default |
|----------|---------|--------|
| Real data absent → demo auto-fallback | No toggle (no real data to toggle to) | Demo |
| Real data present, demo data absent | Toggle hidden (run `generate-demo-data.mjs` to enable) | Real |
| Real data present, demo data present | **Toggle shown** | Real |

### 2.3 Runtime data-source state

The server maintains a `DataSourceManager` singleton (module-level, set at startup and modifiable via API):

- **Startup**: auto-detected — `"real"` if real data present, `"demo"` if not
- **Runtime**: updated via `POST /api/data-source` with `{ source: "real" | "demo" }`
- **All queries**: use the active data source's directory for path resolution
- **Response cache**: invalidated on switch via `clearCache()` + `clearWindowsCache()`
- **Response header**: `X-Data-Source` reflects the active source on every response

Two new endpoints in a new route file `server/src/routes/dataSource.ts`:

```typescript
// GET /api/data-source — returns current state and available windows
{
  "activeSource": "real",        // "real" | "demo"
  "demoDataAvailable": true,     // does demo data exist on disk?
  "windows": { pre: [...], post: [...] }  // windows for active source
}

// POST /api/data-source — switch between real and demo
// Body: { "source": "demo" }
// Responds with same shape as GET, or 400 if source invalid
```

### 2.4 Frontend initialization after data source switch

The `useInitializeWindows` hook reads `GET /api/windows` response. After a data source switch (POST → query client invalidation → windows refetch):

1. The `useEffect` re-fires because the `windows` data object is a new reference
2. It calls `initializeWindows(defaultPre, defaultPost)` with the new window set
3. **Critical:** This must NOT blindly overwrite the user's current `pre`/`post` selection. If the user was viewing `pre=24w` and the new source also has `24w`, the value should be preserved. If the user's selection is invalid in the new source (e.g. `24w` doesn't exist in demo), it should fall back to `defaultPre`.
4. The `_initialized` flag must remain `true` across the switch — don't reset to `false`, because that would disable all queries.

Implementation:

```typescript
// In useInitializeWindows, after data source switch:
initializeWindows(windows.defaultPre, windows.defaultPost);
// And in initializeWindows in the store:
initializeWindows: (defaultPre, defaultPost) =>
  set((st) => {
    // Validity check: does the current pre/post exist in the new window set?
    // (windows object is passed in from the caller, not stored in zustand,
    //  so we need a different approach. See note below.)
    const newPre = (defaultPre !== null && st.pre !== null
      && windows.preOffsets.includes(st.pre))
      ? st.pre : defaultPre;
    const newPost = (defaultPost !== null && st.post !== null
      && windows.postOffsets.includes(st.post))
      ? st.post : defaultPost;
    return { pre: newPre, post: newPost, _initialized: true };
  }),
```

> **Note:** The validity check above requires access to the new `windows` object inside the zustand setter. Since zustand `set` uses a plain callback, the caller must close over the windows object. See the actual implementation in `useInitializeWindows.ts`.

### 2.5 Auto-fallback suppresses the Header's error banner

The existing `Header` component in `client/src/App.tsx` currently shows a red error banner when no windows are found:

```tsx
{windows && windows.preOffsets.length === 0 && windows.postOffsets.length === 0 ? (
  <p style={{ color: "#c33", margin: 0, fontSize: "0.9rem" }}>
    No scan window data found. ...
  </p>
) : (...)}
```

Under auto-fallback, the demo data directories exist, so `windows.preOffsets.length > 0` and the error banner won't show. The banner only appears when **neither** real nor demo data has offset directories. This is correct — no change needed.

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

| Level | Scan intervals | Description |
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
| `t5` | 1 | Sparse (0.08) | Late start (2025-01) | Very late, very sparse |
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
   - Determines scan interval dates (scans/year frequency with jitter)

2. For each offset directory (e.g., offset_-24w):
   a. Compute each scan interval's lookback window
      (e.g., 24-week lookback before each scan interval end_date)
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

> **Note:** This subset produces 11 window configs (3 pre-only + 3×2 combined + 2 post-only = 11) rather than the real data's 35. The Cross-Window Heatmap (Plot N) will be sparser — 6×11 cells vs 6×35. This is a deliberate trade-off to keep generation fast and file count low.

### 4.2 Table: `ohlcv_prop_days_present_df.parquet`

**⚠️ Column names must match the real pipeline's parquet schema, NOT the TypeScript response type.** The actual parquet file uses `count`, `sum`, `prop` — these are aliased to `total_dates`, `dates_present`, `coverage_rate` in the SQL query in `server/src/queries/symbolSummary.ts`.

One row per symbol, per offset.

| Column (parquet) | Type | Example | Maps to TypeScript field |
|---|---|---|---|
| `symbol` | Varchar | `f1` | `symbol` |
| `count` | Int64 | 504 | `total_dates` (aliased in SQL) |
| `sum` | Int64 | 504 | `dates_present` (aliased in SQL) |
| `prop` | Double | 1.0 | `coverage_rate` (aliased in SQL) |
| `all_ohlcv_dates_present` | Boolean | true | `all_ohlcv_dates_present` |

Compute `count` (total expected trading days) from the offset's scan windows for each symbol. Compute `sum` (dates present) and `prop` = `sum / count` from the subsampled presence data.

### 4.3 Table: `ohlcv_present_by_date_df.parquet`

One row per (symbol, trading day) in the merged scan-history windows. This is the largest table (~2,000–12,000 rows for 25 symbols).

| Column | Type | Notes |
|--------|------|-------|
| `symbol` | Varchar |  |
| `date` | Date | Trading day |
| `ohlcv_present` | Boolean | True if OHLCV data exists for this day |
| `download_error` | Boolean | Set to `false` for all demo rows |

### 4.4 Table: `ohlcv_present_by_scan_df.parquet`

**⚠️ Column name differs from what you might expect.** The real pipeline uses `total_dates_ohlcv_present` (not `dates_present`) for the field that is aliased as `dates_present` in the SQL query in `server/src/queries/scanIntervals.ts`.

One row per scan interval per symbol.

| Column (parquet) | Type | Notes |
|---|---|---|
| `symbol` | Varchar |  |
| `end_date` | Date | Scan event date |
| `total_dates` | Int64 | Trading days in this interval |
| `total_dates_ohlcv_present` | Int64 | Days with OHLCV in this interval (NOT `dates_present`) |
| `all_ohlcv_dates_present` | Boolean | True iff `total_dates_ohlcv_present = total_dates` |

### 4.5 Table: `ohlcv_with_no_scan_date_match_df.parquet`

OHLCV data that exists for a symbol but falls outside all its scan windows. To exercise the outside-window feature (Plot E gray overlay), **this table should NOT be empty**. Generate a few outside-window dates for specific symbols:

| Symbol | Outside-window dates |
|--------|---------------------|
| `t1` | 2024-01-02 through 2024-01-05 (4 extra dates before the first scan for this symbol — in real data, outside-window dates can also come after the last scan) |
| `t5` | 2024-11-25 through 2024-11-29 (a few pre-first-scan dates for this very-late-start symbol) |

These generate rows to exercise the `/api/outside-window` endpoint and Plot E's gray overlay. All other symbols should have zero rows (their scan windows encompass all their OHLCV data, matching the default behavior described in the plan).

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

## 5. Script Design

### 5.1 File location

```
scripts/generate-demo-data.mjs
```

Use `.mjs` (ESM) to match the existing `generate-window-types.mjs`. Run with `npx tsx` for consistency with the existing script (the project convention uses `tsx` even for `.mjs` files).

### 5.2 Dependencies

Relies on `@duckdb/node-api` which is already a dependency of the `server/` workspace (hoisted to root `node_modules/` by npm workspaces):

```bash
npx tsx scripts/generate-demo-data.mjs
```

A seeded PRNG is needed. To avoid adding external dependencies, implement a simple **mulberry32** or **xoshiro128** PRNG inline in the script. The seed defaults to `42` and is overridable via `--seed` CLI argument.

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
├── Helper: generateSummary(symbol, presenceDates) → {symbol, count, sum, prop, all_ohlcv_dates_present}
├── Helper: writeParquet(path, columns, rows) → void (writes via @duckdb/node-api)
├── Helper: verifyParquet(path, tableName, expectedRowCount) → void (reads back + asserts)
├── Main:
│   ├── Parse --seed from argv
│   ├── Create demo-data/ + offset subdirectories
│   ├── STEP 1: Generate canonical presence for ALL symbols
│   │     (one Map<symbol, Map<date, present>> across the full 2-year span)
│   ├── STEP 2: For each offset:
│   │   ├── Compute subsampled presence per symbol via offset lookback windows
│   │   ├── Compute summary (count/sum/prop) per symbol
│   │   ├── Compute scan intervals per symbol
│   │   ├── Compute outside-window dates (t1, t5 only)
│   │   ├── Write all 4 parquet files
│   │   ├── Verify each written parquet (read back, check row count)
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
| **Exact scan dates** | **No** — jittered | Scan end_dates are jittered by ±1–5 trading days around the regular frequency interval, so symbols with the same scans/year value (e.g. `f1`, `h1`, `i1`) have different actual scan calendars |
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
2. Generate **scan interval end_dates** across the time span:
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

1. Determine which scan intervals fall within the symbol's time span
2. For each scan interval, compute the offset lookback window:
   - Pre-scan offsets (`-24w`, `-12w`, `-4w`): `[end_date - N weeks, end_date]` for each scan
   - Post-scan offsets (`+3d`, `+4w`): `[end_date, end_date + N days/weeks]` for each scan
3. Collect all trading days across all lookback windows (deduplicated) — these are the **expected days** for this offset
4. Intersect with the canonical presence map: a day is "present" in this offset iff it exists in the canonical map AND is marked `ohlcv_present = true`
5. For each scan interval, compute:
   - `total_dates`: trading days in that interval
   - `total_dates_ohlcv_present`: of those, how many are present in the canonical map
   - `all_ohlcv_dates_present`: `total_dates === total_dates_ohlcv_present`
6. Compute the summary row for the offset:
   - `count`: total expected days for the symbol in this offset
   - `sum`: present days in this offset
   - `prop`: `sum / count`

### 5.8 Self-verification after generation

After writing each parquet file, the script should read it back and verify:

- Row count matches expectations (e.g. 25 rows × 5 offsets = 125 for the summary table)
- Column names match the required schema (e.g. `count`, `sum`, `prop` — not `total_dates`, etc.)
- Coverage rates for known symbols match within tolerance (e.g. `f1` has `prop = 1.0`)
- Scan counts are nonzero for high-frequency symbols, zero for none-coverage symbols
- The categories file has exactly 25 rows
- For at least one symbol known to have complete coverage (`f1`, `i2`, `m1`), verify `all_ohlcv_dates_present = true` across ALL offsets

This catches parquet write errors before the server tries to read them.

## 6. .gitignore Changes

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

## 7. Config Changes

### 7.1 server.config.json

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

The `demoDataDir` key is optional. When absent, the `DataSourceManager` defaults to `"demo-data"` (relative to project root).

### 7.2 Config loader: BOTH ohlcvGapOutputDir AND categoriesParquet must be optional at startup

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

### 7.3 `categoriesParquetPath` must become a function, not a const

In `server/src/db.ts`:

```typescript
// BEFORE: const — can't change at runtime
export const categoriesParquetPath: string = getCategoriesParquetPath();

// AFTER: function — resolves based on active data source
export function getCategoriesParquetPathDynamic(): string {
  const mgr = DataSourceManager.getInstance();
  if (mgr.getActiveSource() === "demo") {
    return resolve(mgr.getActiveDir(), "symbol_industry_df.parquet");
  }
  return getCategoriesParquetPath();  // original config-based path
}
```

**Impact on the category query function:**

```typescript
// server/src/queries/categories.ts — updated
import { query, getCategoriesParquetPathDynamic } from "../db";
import type { SymbolCategory } from "@shared/types";

export async function queryCategories(
  pathOverride?: string,
): Promise<SymbolCategory[]> {
  const file = pathOverride ?? getCategoriesParquetPathDynamic();
  return query<SymbolCategory>(
    `SELECT DISTINCT LOWER(symbol) AS symbol, sector, COALESCE("sub-sector", sector) AS sub_sector FROM '${file}' ORDER BY symbol`,
  );
}
```

The `const categoriesParquetPath` export can remain in `db.ts` for backward compatibility with test code that imports it directly. The query function switches to the dynamic version.

### 7.4 Server bootstrap logic

In the server startup, add a `DataSourceManager.initialize()` call. The flow:

```
┌─ config.ts resolves paths
│   ↓
├─ DataSourceManager.initialize()
│   │
│   ├─ Call discoverWindows(primaryDir) ← uses configured ohlcvGapOutputDir
│   │   │
│   │   ├─ [pre.length > 0 || post.length > 0] → set activeSource = "real"
│   │   └─ [empty]
│   │       ├─ Call discoverWindows(demoDataDir) ← uses configured demoDataDir
│   │       │                                          (or default "demo-data")
│   │       │   │
│   │       │   ├─ [pre.length > 0 || post.length > 0] → set activeSource = "demo"
│   │       │   └─ [also empty] → log warning, no data at all
│   │
│   └─ setActiveDir() based on activeSource
│
├─ Server starts listening
```

The `discoverWindows()` call must go through `DataSourceManager` (not the raw function from `windows.ts`) because `DataSourceManager.initialize()` both discovers and sets the active source.

### 7.5 Windows cache invalidation on data source switch

`discoverWindows()` in `server/src/windows.ts` caches results in `_runtimeWindows`. When the data source switches, this cache becomes stale. The `switchTo()` method in `DataSourceManager` must call `clearWindowsCache()`:

```typescript
// In DataSourceManager.switchTo():
switchTo(source: "real" | "demo"): void {
  // Validate source has data
  const dir = source === "real" ? this.primaryDir : this.demoDir;
  if (!dir || !existsSync(dir)) {
    throw new Error(`Source "${source}" not available`);
  }
  this.activeSource = source;
  this.activeDir = dir;
  clearCache();        // flush response cache (node-cache)
  clearWindowsCache(); // flush discoverWindows() cache
}
```

### 7.6 `prePath()/postPath()` refactoring approach

The path helpers must resolve against `DataSourceManager.getActiveDir()`. The cleanest approach:

1. **Keep `config.ts`'s `prePath`/`postPath` unchanged** — they always resolve against the configured `ohlcvGapOutputDir`. They're still useful for tests that bypass `DataSourceManager`.
2. In **`db.ts`**, implement data-source-aware versions:

```typescript
// In db.ts:
import { DataSourceManager } from "./dataSource";
import { prePath as configPrePath, postPath as configPostPath } from "./config";

export function prePath(pre: string, table: string): string {
  const mgr = DataSourceManager.getInstance();
  if (mgr.getActiveSource() === "demo") {
    return resolve(mgr.getActiveDir(), `offset_-${pre}`, `${table}.parquet`);
  }
  return configPrePath(pre, table);
}

export function postPath(post: string, table: string): string {
  const mgr = DataSourceManager.getInstance();
  if (mgr.getActiveSource() === "demo") {
    return resolve(mgr.getActiveDir(), `offset_${post}`, `${table}.parquet`);
  }
  return configPostPath(post, table);
}
```

This preserves backward compatibility for tests that import `prePath` from `config.ts` directly, while making runtime resolution dynamic.

### 7.7 Data-source routes

New route file `server/src/routes/dataSource.ts`:

```typescript
// GET /api/data-source
// Returns current active source, whether demo data is available, and the
// available windows for the active source.
//
// Response:
{
  "activeSource": "real",      // "real" | "demo"
  "demoDataAvailable": true,   // does demo-data/ exist with offsets?
  "windows": { pre: [...], post: [...] }
}

// POST /api/data-source
// Body: { "source": "demo" }  or  { "source": "real" }
// Switches the active data source at runtime.
// Invalidates both the response cache AND the windows cache.
// Returns 400 if source is invalid or unavailable.
// Response: same shape as GET with updated values.
```

Wire into `server/src/index.ts` alongside the other route imports.

### 7.8 Middleware for X-Data-Source header

An Express middleware that adds the `X-Data-Source` response header to every `/api/*` response:

```typescript
import { DataSourceManager } from "./dataSource";

// Must be registered BEFORE the rate limiter on /api to appear
// on all responses including 429 Too Many Requests.
app.use('/api', (_req, res, next) => {
  res.setHeader("X-Data-Source", DataSourceManager.getInstance().getActiveSource());
  next();
});
```

This is added to the `/api` path only (not the root app), so it doesn't affect static file responses in production. The middleware stack in `server/src/index.ts` becomes:

```typescript
app.use((_req, res, next) => { /* security headers */ next(); });

// NEW: X-Data-Source on /api/* BEFORE rate limiter
app.use('/api', (_req, res, next) => {
  res.setHeader('X-Data-Source', DataSourceManager.getInstance().getActiveSource());
  next();
});

app.use('/api', rateLimit({...}));  // existing rate limiter
```

### 7.9 Frontend toggle control

A toggle component in the **header bar** (alongside the pre/post window selectors, not in the sidebar). The header is always visible regardless of tab, while the sidebar can scroll, making it the correct persistent location:

```jsx
function DataSourceToggle() {
  // Reads initial state from GET /api/data-source on mount
  // POSTs to /api/data-source on toggle
  // Invalidates all TanStack Query caches on successful switch
  // Hidden when demoDataAvailable === false
  // Disabled and labeled "Auto-fallback" when no real data
}
```

**Toggle UX rules:**

| State | Display |
|-------|---------|
| Real data present, demo data available | Toggle shown: "Real data" / "Demo data" |
| Real data present, demo data absent | Toggle hidden. Subtle hint: "Run `npx tsx scripts/generate-demo-data.mjs` to compare with demo data" |
| Real data absent → auto-fallback | Toggle hidden. Info banner: "🔬 Viewing demo data — real pipeline data not found" |

When the user toggles, the frontend:

1. Calls `POST /api/data-source { source: "demo" }` (or `"real"`)
2. On success, calls `queryClient.invalidateQueries()` to refetch all data
3. The new `X-Data-Source` header on refetched responses confirms

## 8. Compile-Time Type System Changes

### 8.1 Widen `pre`/`post` types to `string | null`

The `PreOffset`/`PostOffset` union types in `shared/windows.generated.ts` are generated from the real data directory and may not match demo data offsets. To avoid type mismatches after a data source switch, the `pre` and `post` fields are widened to `string | null`.

In `shared/types.ts`:

```typescript
// BEFORE:
export interface WindowConfig {
  pre: string | null;   // ← this is already widened (see ARCHITECTURE.md)
  post: string | null;
}

// These are NOT changing — the WindowConfig already uses string | null.
// But the filterStore imports need updating (see below).
```

The `shared/types.ts` `WindowConfig` interface already uses `string | null` (not the union type), so **no change is needed in types.ts**. The issue is in `client/src/store/filterStore.ts`:

```typescript
// filterStore.ts — BEFORE:
import type { PreOffset, PostOffset } from '@shared/types';
pre: PreOffset | null;
post: PostOffset | null;

// filterStore.ts — AFTER:
pre: string | null;
post: string | null;
```

The `setPre`, `setPost`, `initializeWindows` signatures also get the widened type. All hooks that read `pre`/`post` from the store continue to work (they already pass `string | null` to the API client).

The `PRE_OFFSETS`/`POST_OFFSETS` constants remain in `windows.generated.ts` for their original purpose: populating the header dropdown options and providing startup defaults. They are no longer used for type enforcement.

### 8.2 `parseWindowConfig.ts` validation

No change needed — it already validates against runtime-discovered windows:

```typescript
const { pre: preOffsets, post: postOffsets } = discoverWindows();
// ... validation against preOffsets/postOffsets ...
```

After refactoring `discoverWindows()` to use `DataSourceManager.getActiveDir()`, this automatically validates against the active source's window set.

## 9. Steps to Implement

### Step 1: Write the generation script

File: `scripts/generate-demo-data.mjs`

- Constants for all 25 symbols with their sector/sub-sector/coverage matrix
- Seeded PRNG (mulberry32)
- Trading day generator (weekdays, 2-year span)
- Canonical presence generator (Step 1 in §5.7)
- Per-offset subsampler (Step 2 in §5.7)
- Write 20 parquet files + 1 categories parquet
- Self-verification: read back each file and validate row count + column names
- CLI progress output

### Step 2: Update .gitignore

Add `demo-data/` and `!scripts/generate-demo-data.mjs`.

### Step 3: Widen types in filterStore

In `client/src/store/filterStore.ts`:

- Change `pre: PreOffset | null` → `pre: string | null`
- Change `post: PostOffset | null` → `post: string | null`
- Remove `PreOffset`/`PostOffset` imports (keep `PRE_OFFSETS`/`POST_OFFSETS` if used for UI)
- Update `setPre`/`setPost`/`initializeWindows` types accordingly

### Step 4: Make categoriesParquet optional in config loader

In `server/src/config.ts`:

- Remove both path keys from `REQUIRED_KEYS` (the config key itself is still required to exist in parsed JSON — only the `existsSync` check becomes optional)
- Split `PATH_KEYS` into empty `REQUIRED_PATH_KEYS` and `OPTIONAL_PATH_KEYS`
- Add `demoDataDir: string` to `ServerConfig` interface (optional)

### Step 5: Make `categoriesParquetPath` dynamic

In `server/src/db.ts`:

- Add `getCategoriesParquetPathDynamic()` function that checks `DataSourceManager.getActiveSource()`
- Keep `categoriesParquetPath` const for backward compat
- Update `server/src/queries/categories.ts` to use the dynamic version

### Step 6: Add `DataSourceManager` module

New file `server/src/dataSource.ts`:

- Singleton pattern (`getInstance()`)
- `initialize()`: runs `discoverWindows()` on primary dir; if empty, falls back to demo dir; sets `activeSource` accordingly
- `switchTo(source)`: validates the target directory has data, switches `activeSource`, flushes `clearCache()` + `clearWindowsCache()`
- `getActiveDir()`: returns the resolved base directory for the active source
- `getActiveSource()`: returns current source name (`"real"` or `"demo"`)
- `isDemoDataAvailable()`: checks whether demo data directory exists and has offset dirs
- `demoDataDir` defaults to `"demo-data"` (relative to project root) when config key is absent

### Step 7: Refactor `prePath()/postPath()` to use active dir

In `server/src/db.ts`, update the path helpers to check `DataSourceManager.getActiveSource()`. If active source is `"demo"`, resolve against `mgr.getActiveDir()`. Otherwise, fall through to `config.ts`'s original `prePath`/`postPath`.

### Step 8: Refactor `discoverWindows()` for optional base dir

In `server/src/windows.ts`, add optional `baseDirOverride` parameter. When provided, skip the cache and scan the given directory. This is used by `DataSourceManager.initialize()`.

Keep the existing no-arg `discoverWindows()` signature working; after boot, it should delegate to `DataSourceManager.getActiveDir()` rather than reading from config.

### Step 9: Add data-source routes + X-Data-Source middleware

New file `server/src/routes/dataSource.ts`:

- `GET /api/data-source` — returns state from `DataSourceManager`
- `POST /api/data-source` — body: `{ source: "real" | "demo" }`, switches source, returns updated state
- Wire into `server/src/index.ts`

Add `X-Data-Source` middleware in `server/src/index.ts`, registered on `/api` path **before** the rate limiter.

### Step 10: Add frontend toggle + fix initialization

New component `client/src/components/controls/DataSourceToggle.tsx`:

- Calls `GET /api/data-source` on mount to read initial state
- Renders in the header (alongside pre/post selectors)
- On toggle, calls `POST /api/data-source`, then `queryClient.invalidateQueries()`
- Shows status banner when auto-fallback is active
- Hidden when not applicable

Update `useInitializeWindows` to preserve `pre`/`post` across data source switches instead of blindly overwriting (see §2.4).

### Step 11: Run the script and verify

```bash
npx tsx scripts/generate-demo-data.mjs
npm run dev  # with empty/disconnected ohlcvGapOutputDir
# Verify plots render with demo data
# Then point config back at real data + verify toggle works
```

### Step 12: Write tests

| What to test | Type | Details |
|---|---|---|
| **Demo data generation script** | Unit (manual run) | — |
| **`DataSourceManager`** | Server unit | Initialize with both sources, switch, verify active dir changes, verify cache cleared |
| **`GET /api/data-source`** | Server route (supertest) | Returns correct initial state; returns correct state after POST switch |
| **`POST /api/data-source`** | Server route (supertest) | 400 for invalid source; switch real→demo triggers cache clear; 400 for missing body; 400 for empty body; 400 for invalid source string |
| **`X-Data-Source` header** | Server route (supertest) | All `/api/*` responses include the correct header value; 429 rate-limit responses also include it |
| **`prePath`/`postPath` with demo** | Server unit | Resolves to `demo-data/` when active source is demo |
| **`discoverWindows()` with override** | Server unit | Returns correct windows from a fixture directory |
| **Config loader: missing `ohlcvGapOutputDir` AND `categoriesParquet`** | Server unit | Logs warning, doesn't throw (auto-fallback path) |
| **`categoriesParquetPath` dynamic** | Server unit | Returns correct path based on active source; returns demo path when demo is active and real categories file is missing |
| **Toggle edge cases** | Server + Client | **(a)** Toggle when current `pre`/`post` don't exist in target source — verify fallback to defaults. **(b)** Rapid double-toggle — verify no crash. **(c)** Toggle when `selectedSymbols` reference symbols only in one source — verify graceful handling. **(d)** Toggle back and forth — verify correct `X-Data-Source` header on each response |
| **Auto-fallback integration** | Server (supertest) | Both real data dirs missing, verify ALL 7 query endpoints return valid demo data |
| **Query execution against demo parquet** | Server (supertest) | With demo data active, verify `symbolSummary`, `gapStats`, `presence`, `scanIntervals`, `outsideWindow`, `yearMonthCoverage`, `categories` all return correct data with demo symbols |
| **Categories query with demo data** | Server (supertest) | `GET /api/categories` returns demo symbols (f1, h1, etc.) when demo is active |
| **Cache isolation after source switch** | Server (supertest) | Fetch data with real source; switch to demo; verify refetched data uses demo symbols, not cached real data |
| **Neither source has data** | Server (supertest) | Both directories empty/hardware error — verify `/api/windows` returns empty arrays, `/api/health` still responds, error banner renders |
| **`DataSourceToggle` component** | Frontend component | Renders/hides based on `demoDataAvailable`; calls POST on toggle; invokes `invalidateQueries` on success |
| **`useInitializeWindows` preserves pre/post** | Frontend hook | After data source switch, valid pre/post values are preserved, invalid ones fall back to defaults |

### Step 13: Document in AGENTS.md, BACKEND.md, and ARCHITECTURE.md

Update docs to describe:

- `demoDataDir` config key
- Auto-fallback behavior
- Manual toggle
- How to generate demo data
- `DataSourceManager` module
- `X-Data-Source` header

## 10. Documentation Changes

### 10.1 ARCHITECTURE.md

Add a new section **§4.1 Demo Data** between §4 (Data Sources) and §5 (Shared TypeScript Types):

> ### 4.1 Demo Data
>
> The Coverage Explorer supports a synthetic demo data set for evaluation and
> development when real pipeline data is unavailable. Demo data is generated by
> `scripts/generate-demo-data.mjs` and stored in `demo-data/` (configurable via
> the `demoDataDir` key in `server.config.json`).
>
> **Auto-fallback:** When `ohlcvGapOutputDir` and/or `categoriesParquet` contain
> zero offset directories, the server automatically uses demo data. A subtle
> banner in the UI indicates this mode.
>
> **Manual toggle:** When real data is present and demo data has been generated,
> a toggle in the header lets the user switch between real and demo data at
> runtime via `POST /api/data-source`. No server restart is needed.
>
> Demo data consists of 25 synthetic symbols spanning 5 sectors and 25 sub-sectors
> over a 2-year timeframe. The response header `X-Data-Source` is set to `"real"`
> or `"demo"` on every response.
>
> | Aspect | Detail |
> |--------|--------|
> | Symbol count | 25 |
> | Sectors | Finance and Insurance, Health Care, Information, Transportation, Manufacturing |
> | Time span | 2024-01-01 → 2025-12-31 |
> | Offsets | `-24w`, `-12w`, `-4w` (pre), `+3d`, `+4w` (post) |
> | Coverage variety | Complete, high, partial, sparse, zero; full span, late start, early end, middle only |

### 10.2 BACKEND.md

Update the **Config section** and **DuckDB Setup** to document the `demoDataDir` key, the fallback logic, and the `DataSourceManager` module. Note that `categoriesParquetPath` is now a runtime-resolved function for demo data compatibility.

### 10.3 AGENTS.md

Update the **Build & dev commands** section:

```markdown
### Demo data

If the configured data directory has no pipeline output, the app falls back to
demo data. Generate it once:

```bash
npx tsx scripts/generate-demo-data.mjs
```

When real data is available, a toggle in the header lets you switch between
real and demo data at runtime — no server restart needed.
`` `

## 11. Running the Script

```bash
# From the project root:
npx tsx scripts/generate-demo-data.mjs

# Expected output:
# Generating demo data for 25 symbols over 2024-01-01 → 2025-12-31
#   Building canonical presence: 25 symbols across 504 trading days
#   offset_-24w: subsampled 4 tables, verified 4 OK
#   offset_-12w: subsampled 4 tables, verified 4 OK
#   offset_-4w: subsampled 4 tables, verified 4 OK
#   offset_3d: subsampled 4 tables, verified 4 OK
#   offset_4w: subsampled 4 tables, verified 4 OK
#   categories: generated 1 table, verified OK
# Done. 21 parquet files written to demo-data/
```

## 12. Size Estimates

| Table | Approx rows | Approx file size |
|-------|-------------|------------------|
| `ohlcv_prop_days_present_df` | 25 × 5 offsets = 125 | ~5 KB |
| `ohlcv_present_by_date_df` | ~25 × 500 avg × 5 offsets = 62,500 | ~750 KB |
| `ohlcv_present_by_scan_df` | ~25 × 12 avg × 5 offsets = 1,500 | ~75 KB |
| `ohlcv_with_no_scan_date_match_df` | ~9 rows × 5 offsets = 45 | ~5 KB |
| `symbol_industry_df` | 25 | ~5 KB |
| **Total** | **~64,195** | **~840 KB** |

Small enough to generate in <1 second on any machine.

## 13. Future Considerations

- **Adding more offsets**: The script can be extended to generate additional offset directories — just add to the `OFFSETS` constant. The canonical presence is generated once; each new offset just runs the subsample step.
- **Dynamic window types**: The script should NOT run `generate-window-types.mjs` — window types are discovered at runtime from the actual directory listing, so demo data directories are automatically discovered.
- **Regeneration**: If the demo data schema changes (e.g. a new column is added upstream), the script should be updated and re-run. The old `demo-data/` directory can be deleted first.
- **Type safety with widened strings**: Since `pre`/`post` are now `string | null`, the `PRE_OFFSETS`/`POST_OFFSETS` compile-time constants in `windows.generated.ts` serve only as UI defaults and dropdown options. Runtime validation via `parseWindowConfig.ts` is the sole enforcement mechanism.
