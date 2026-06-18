# Implementation Plan: Demo Data Support

**Source:** [docs/research/demo-data-plan.md](docs/research/demo-data-plan.md)
**Status:** In progress

## Overview

Add demo data support to the Coverage Explorer so the app works without real pipeline data. This includes a generation script, a `DataSourceManager` singleton that routes between real and demo directories at runtime, a frontend toggle, and supporting infrastructure changes.

14 steps, ordered by dependency chain (earlier steps are prerequisites for later ones).

---

## Step 1: Write the demo data generation script

**File:** `scripts/generate-demo-data.mjs`

- Constants for all 25 symbols (ticker, sector, sub-sector, coverage matrix per §3.2–3.4)
- Seeded PRNG: mulberry32 with seed default `42`, overridable via `--seed`
- `generateTradingDays()`: all weekdays over 2 years (2024-01-01 → 2025-12-31)
- **Canonical presence generation** (§5.7): per-symbol 2-year Map<date, present> based on time span, coverage rate, gap personality
- **Per-offset subsampling** (§5.7): for each offset dir, collect lookback windows, intersect with canonical presence
- Write 5 offset dirs × 4 tables = **20 parquet files** + 1 categories file = **21 files total**
- Self-verification after each write (read back, check row count + column names)
- CLI progress output (see §11)
- Uses `@duckdb/node-api` (already in server deps)
- Run with `npx tsx scripts/generate-demo-data.mjs`

**See:** §3 (spec), §4 (tables), §5 (script design)

---

## Step 2: Update .gitignore

**File:** `.gitignore`

- Add `demo-data/` (never commit generated parquet)
- Add `!scripts/generate-demo-data.mjs` (commit the script)

**See:** §6

---

## Step 3: Update generate-window-types.mjs to fall back to demo-data/

**File:** `scripts/generate-window-types.mjs`

> **User decision:** Scan `demo-data/` as fallback when real data is absent.

- After scanning the real `ohlcvGapOutputDir`, if both `pre` and `post` offsets are empty, try scanning `demo-data/` (resolve relative to project root)
- This keeps `PRE_OFFSETS`/`POST_OFFSETS` populated (e.g. `["24w","12w","4w"]` / `["3d","4w"]`) even when real data is absent
- The compile-time `PreOffset`/`PostOffset` types remain useful for type hints and dropdown defaults

---

## Step 4: Widen types in filterStore

**File:** `client/src/store/filterStore.ts`

- Change `pre: PreOffset | null` → `pre: string | null`
- Change `post: PostOffset | null` → `post: string | null`
- Remove `PreOffset`/`PostOffset` imports (keep `PRE_OFFSETS`/`POST_OFFSETS` if still used)
- Update `setPre`/`setPost`/`initializeWindows` types accordingly

**See:** §8.1

---

## Step 5: Make config loader accept missing paths

**File:** `server/src/config.ts`

- Split `PATH_KEYS` into `REQUIRED_PATH_KEYS` (empty) and `OPTIONAL_PATH_KEYS` (both path keys)
- The config JSON keys themselves (`ohlcvGapOutputDir`, `categoriesParquet`) are still required — only the `existsSync` disk check becomes optional
- Optional path keys log a warning instead of throwing
- Add `demoDataDir` to the `ServerConfig` interface (optional, defaults to `"demo-data"` later)

```typescript
const REQUIRED_PATH_KEYS: (keyof ServerConfig)[] = [];  // none required on disk
const OPTIONAL_PATH_KEYS: (keyof ServerConfig)[] = ["ohlcvGapOutputDir", "categoriesParquet"];
```

**See:** §7.2

---

## Step 6: Refactor discoverWindows() to accept baseDirOverride

**File:** `server/src/windows.ts`

- Add optional `baseDirOverride` parameter to `discoverWindows(baseDirOverride?)`
- When provided, skip the cache and scan the given directory
- When absent, keep existing behavior (config-based path, cached)
- This enables `DataSourceManager` to scan both real and demo directories

**See:** §7.7 (part), §8 (Step 8)

---

## Step 7: Add DataSourceManager module

**File:** `server/src/dataSource.ts`

- Singleton pattern (`getInstance()`)
- `initialize()`: calls `discoverWindows(primaryDir)` on the configured real dir; if empty, falls back to `discoverWindows(demoDataDir)`; sets `activeSource` accordingly
- `switchTo(source)`: validates target dir has data, switches `activeSource`, flushes `clearCache()` + `clearWindowsCache()`
- `getActiveDir()`: returns resolved base directory for the active source
- `getActiveSource()`: `"real"` or `"demo"`
- `isDemoDataAvailable()`: checks whether demo data dir has offset dirs
- `demoDataDir` defaults to `"demo-data"` (relative to project root) when config key absent

**See:** §7.4–7.5

---

## Step 8: Refactor db.ts path helpers for data-source awareness

**File:** `server/src/db.ts`

- Update `prePath()` and `postPath()` to check `DataSourceManager.getActiveSource()`. When demo is active, resolve against `mgr.getActiveDir()` (e.g., `demo-data/offset_-24w/...`). Otherwise fall through to config-based path helpers.
- Add `getCategoriesParquetPathDynamic()`: returns demo categories path when demo is active, config-based path otherwise
- Keep `categoriesParquetPath` const for backward compat with test imports

**File:** `server/src/queries/categories.ts`

- Update `queryCategories()` to use `getCategoriesParquetPathDynamic()` instead of the static const

**See:** §7.3, §7.6

---

## Step 9: Update parseWindowConfig to use active source

**File:** `server/src/routes/parseWindowConfig.ts`

> **User decision:** Validate against the active source's windows.

- Instead of calling the no-arg `discoverWindows()` directly, use `DataSourceManager.getActiveDir()` → `discoverWindows(activeDir)` to validate against the active source's offset set
- After a switch to demo, only demo offsets (`-24w`, `-12w`, `-4w`, `+3d`, `+4w`) are valid

**See:** §7.7, §8.2

---

## Step 10: Add data-source routes + X-Data-Source middleware

**File:** `server/src/routes/dataSource.ts` (new)

```
GET  /api/data-source  → { activeSource, demoDataAvailable, windows: { pre, post } }
POST /api/data-source  → body: { source: "real" | "demo" }, switches source, returns updated state
    Returns 400 if source invalid/unavailable
    Invalidates both response cache and windows cache on switch
```

**File:** `server/src/index.ts`

- Register `X-Data-Source` middleware on `/api` path **before** the rate limiter
- Wire `dataSourceRouter` alongside other routes

**See:** §7.7–7.8

---

## Step 11: Add frontend toggle + update useInitializeWindows

### 11a: DataSourceToggle component

**File:** `client/src/components/controls/DataSourceToggle.tsx` (new)

- Fetches `GET /api/data-source` on mount
- Renders in the header bar (alongside pre/post selectors)
- On toggle, calls `POST /api/data-source { source }`, then `queryClient.invalidateQueries()`
- Visible only when `demoDataAvailable === true` AND real data is present
- When auto-fallback is active (no real data), shows info banner instead
- Hidden entirely when demo data hasn't been generated

### 11b: Header integration

**File:** `client/src/App.tsx`

- Add `DataSourceToggle` to the header bar (next to window selectors)
- The existing error banner only shows when **neither** source has windows (correct behavior per plan)

### 11c: Update useInitializeWindows

**File:** `client/src/hooks/useInitializeWindows.ts`

- After a data source switch, preserve `pre`/`post` if they still exist in the new source's window set; fall back to defaults if not
- Keep `_initialized = true` across switches (don't reset to false)

**See:** §2.4, §7.9

---

## Step 12: Run the script and verify

```bash
npx tsx scripts/generate-demo-data.mjs
npm run dev   # with empty/disconnected ohlcvGapOutputDir
```

- Verify all plots render with demo data
- Verify toggle works when pointing config back at real data
- Verify auto-fallback banner appears when no real data
- Verify `X-Data-Source` header on all API responses

**See:** §11

---

## Step 13: Write tests

| Test | Level | What to verify |
|------|-------|----------------|
| `DataSourceManager` | Server unit | Init with both sources, switch, active dir changes, cache cleared |
| `GET /api/data-source` | Route (supertest) | Correct initial state; correct after POST switch |
| `POST /api/data-source` | Route (supertest) | 400 for invalid/missing source; triggers cache clear |
| `X-Data-Source` header | Route (supertest) | Present on all `/api/*` responses including 429 |
| `prePath`/`postPath` with demo | Server unit | Resolves to `demo-data/` when active source is demo |
| `discoverWindows()` with override | Server unit | Returns correct windows from fixture dir |
| Config loader: missing paths | Server unit | Logs warning, doesn't throw |
| Categories path dynamic | Server unit | Returns demo path when demo is active |
| Toggle edge cases | Server + Client | (a) Invalid pre/post in target → fallback; (b) rapid double-toggle; (c) toggle back and forth |
| Auto-fallback integration | Route (supertest) | Both real dirs missing — all 7 query endpoints return valid demo data |
| Query execution vs demo parquet | Route (supertest) | Demo symbols returned for all endpoints |
| Categories query with demo | Route (supertest) | Demo symbols (f1, h1, etc.) returned |
| Cache isolation after switch | Route (supertest) | Real → demo: refetched data uses demo symbols, not cached real data |
| Neither source has data | Route (supertest) | Both dirs empty → `/api/windows` empty, `/api/health` OK |
| DataSourceToggle component | Frontend comp | Renders/hides correctly; calls POST; invalidates queries |
| useInitializeWindows preserves pre/post | Frontend hook | Valid values preserved, invalid ones fall back to defaults |

**See:** §8 (Step 12)

---

## Step 14: Update documentation

- **ARCHITECTURE.md**: Add §4.1 Demo Data section (see §10.1)
- **BACKEND.md**: Update Config section + DuckDB Setup for `demoDataDir`, fallback logic, `DataSourceManager`
- **AGENTS.md**: Add demo data instructions to Build & dev commands section (see §10.3)

**See:** §10
