# Coverage Explorer — Demo Data Implementation Plan

Generate synthetic parquet files so the Coverage Explorer can display all features when real upstream pipeline data is absent. The server automatically falls back to demo data at startup when real data directories are missing/empty.

**Docs:** `docs/research/demo-data-plan.md`, `ARCHITECTURE.md`, `BACKEND.md`, `FRONTEND.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | chore: add demo-data to .gitignore and package.json scripts | Repo setup | `.gitignore` (add `demo-data/`, allowlist `generate-demo-data.mjs`), `package.json` (add `"generate:demo"` script) | — |
| 2 | feat: make config paths optional, add demoDataDir key | Config loader | `server/src/config.ts` — split `PATH_KEYS` into required/optional, warn instead of throw for missing directories; add `demoDataDir?: string` to `ServerConfig`; `server.config.json` — add `"demoDataDir"` key | unit |
| 3 | refactor: remove discoverWindows cache, require explicit baseDir | Window discovery | `server/src/windows.ts` — remove `_runtimeWindows` cache, add required `baseDir` parameter, keep `clearWindowsCache()` as no-op | unit |
| 4 | feat: add startup source selection module | Data source selection | `server/src/startupSource.ts` (new) — module-level `activeSource` and `activeDir` consts evaluated once at import: tries real → demo → "none" | unit |
| 5 | feat: update db.ts for demo data auto-fallback | Parquet path resolution | `server/src/db.ts` — `prePath()`/`postPath()` resolve against `activeDir` with optional `baseDir` param; `categoriesParquetPath` becomes lazy IIFE reading from startup source | unit |
| 6 | fix: guard categories query against empty parquet path | Categories query | `server/src/queries/categories.ts` — return `[]` when `categoriesParquetPath` is empty string ("none" state) | unit |
| 7 | refactor: update route callers for explicit activeDir | Route wiring | `server/src/routes/windows.ts` — import `activeDir` from startupSource, pass to `discoverWindows()` | unit |
| 8 | feat: scan both dirs when generating window types | Window type generation | `scripts/generate-window-types.mjs` — scan both `ohlcvGapOutputDir` and `demoDataDir`, union offsets, generate types from union | manual |
| 9a | feat: add demo data PRNG and canonical presence generator | Demo script (part 1) | `scripts/generate-demo-data.mjs` — ESM boilerplate, `mulberry32` PRNG, trading day generator, canonical presence generator, CLI `--seed` parsing | manual |
| 9b | feat: add demo data offset subsampling and parquet writing | Demo script (part 2) | `scripts/generate-demo-data.mjs` — offset subsampling from canonical presence, `writeParquet()` via DuckDB appender + COPY, write 20 offset parquet files | manual |
| 9c | feat: add demo data outside-window, categories, and CLI polish | Demo script (part 3) | `scripts/generate-demo-data.mjs` — outside-window generation for `t1`/`t5`, categories parquet, light-touch file validation, CLI progress output | manual |
| 10 | test: add server integration tests for autofallback | Integration tests | `server/tests/` — auto-fallback supertest tests, "no data" state tests, verify all endpoints return correct data from demo parquet | integration |
| 11 | docs: document demo data in architecture and agent docs | Documentation | `ARCHITECTURE.md` §4.1, `BACKEND.md` config/DuckDB sections, `FRONTEND.md` §6/§8.4, `AGENTS.md` build commands | — |

## Dependency graph

```
Step 1 (repo setup)          — independent
Step 2 (config)              — independent
Step 3 (windows refactor)    — independent
Step 4 (startupSource)       — depends on 2, 3
Step 5 (db.ts)               — depends on 4
Step 6 (categories guard)    — depends on 5
Step 7 (route callers)       — depends on 3, 4
Step 8 (window types)        — depends on 2
Step 9a → 9b → 9c (script)  — independent chain (runs standalone)
Step 10 (integration tests)  — depends on 2–7, 9a–9c
Step 11 (docs)               — depends on all above
```

## Detailed per-step notes

### Step 2 — Config loader changes

- Split `PATH_KEYS` into `REQUIRED_PATH_KEYS: []` (empty) and `OPTIONAL_PATH_KEYS: ["ohlcvGapOutputDir", "categoriesParquet"]`
- The config-key existence check in parsed JSON is still required for ALL keys (both paths + host + port + optional clientDistDir + new demoDataDir)
- Add a separate loop for optional paths: warn via `console.warn` when `existsSync` fails instead of throwing
- Add `demoDataDir?: string` to `ServerConfig` interface
- Default `demoDataDir` to `"demo-data"` when absent from config
- Export `getDemoDataDir()`: resolves `demoDataDir` against project root and returns absolute path
- Update `server.config.json` to include `"demoDataDir": "demo-data"`
- **Tests (committed with this step):** Add a test fixture config with missing `ohlcvGapOutputDir` (logs warning, no throw); test `getDemoDataDir()` resolves correctly

### Step 3 — discoverWindows refactor

- Remove `_runtimeWindows` cache and all `getServerConfig()`/`getConfigBaseDir()` imports
- Signature: `export function discoverWindows(baseDir: string): { pre: string[]; post: string[] }`
- Return `{ pre: [], post: [] }` when `baseDir` doesn't exist (no throw)
- Keep the sorting logic unchanged
- Keep `clearWindowsCache()` export as a no-op with `@deprecated` JSDoc tag
- **Tests (committed with this step):** Adapt all existing tests — instead of `withWindowsFixture` setting config env, pass `baseDir` directly; remove cache tests; the "clearWindowsCache reset" test becomes a "re-scan with new dirs" test (just call again with same baseDir — no cache to clear)

### Step 4 — startupSource module

New file `server/src/startupSource.ts`:

```typescript
import { discoverWindows } from "./windows";
import { getConfigBaseDir, getServerConfig } from "./config";
import { resolve } from "path";

export const activeSource: "real" | "demo" | "none" = (() => {
  const root = getConfigBaseDir();
  const cfg = getServerConfig();
  const realDir = resolve(root, cfg.ohlcvGapOutputDir);
  const windows = discoverWindows(realDir);
  if (windows.pre.length > 0 || windows.post.length > 0) return "real";

  const demoDir = resolve(root, cfg.demoDataDir ?? "demo-data");
  const demoWindows = discoverWindows(demoDir);
  if (demoWindows.pre.length > 0 || demoWindows.post.length > 0) return "demo";

  return "none";
})();

export const activeDir: string | null = (() => {
  const root = getConfigBaseDir();
  const cfg = getServerConfig();
  if (activeSource === "real") return resolve(root, cfg.ohlcvGapOutputDir);
  if (activeSource === "demo") return resolve(root, cfg.demoDataDir ?? "demo-data");
  return null;
})();
```

- No singleton, no instance, no methods — just resolved values
- **Tests (committed with this step):** Create fixture directories; test all three states (real present, demo fallback, neither present)

### Step 5 — db.ts changes

- Import `activeDir`, `activeSource` from `./startupSource`
- Import `getCategoriesParquetPath` from `./config`
- `prePath(pre, table, baseDir?)`:
  - `baseDir` provided → resolve against `baseDir`
  - `activeDir` not null → resolve against `activeDir`
  - Otherwise → fall back to config-based `cfgPrePath(pre, table)`
- `postPath(post, table, baseDir?)`: same logic
- `categoriesParquetPath`: lazy IIFE
  - `activeSource === "demo" && activeDir` → `resolve(activeDir, "symbol_industry_df.parquet")`
  - `activeSource === "none"` → `""`
  - Otherwise → `getCategoriesParquetPath()` (config-based)
- Keep `hasColumn()` and `query()` unchanged
- **Tests (committed with this step):** Test `prePath` with explicit `baseDir` param; test fallback path; test `categoriesParquetPath` resolution for all three states

### Step 6 — categories query guard

- In `queryCategories()`, add early return: `if (!categoriesParquetPath) return [];` before the SQL query
- **Tests (committed with this step):** New test: `queryCategories()` returns `[]` when `categoriesParquetPath` is empty string, without throwing a DuckDB error

### Step 7 — route callers update

- In `routes/windows.ts`: import `activeDir` from `../startupSource`, pass to `discoverWindows()` with null guard:

  ```typescript
  const { pre, post } = activeDir ? discoverWindows(activeDir) : { pre: [], post: [] };
  ```

- **Tests (committed with this step):** Existing `routes/windows.test.ts` should still pass with the updated import path (tests use a config fixture pointing at real data, so `activeDir` resolves correctly)

### Step 8 — generate-window-types.mjs update

- In `main()`: load config, resolve both `realDir` (from `ohlcvGapOutputDir`) and `demoDir` (from `demoDataDir`, default `"demo-data"`)
- Call `scanWindows()` on both directories
- Union the results (deduplicate, sort)
- Generate types from union
- **Why:** Ensures compile-time `PRE_OFFSETS`/`POST_OFFSETS` include all offsets from both sources, so `parseWindowConfig` validation passes for demo offsets

### Step 9a — PRNG and canonical presence generator

First sub-commit of the demo script. Creates `scripts/generate-demo-data.mjs` with:

1. ESM boilerplate (`fileURLToPath`, `findProjectRoot`, `loadConfig`)
2. Constants: 25 symbols with sector/sub-sector/coverage matrix (from plan §3.2–3.4), 5 offsets (from plan §4.1), 2-year timeframe
3. `mulberry32(seed)` PRNG — inline, no external deps
4. `generateTradingDays(start, end)` → `Date[]` — all weekdays in range
5. `generateCanonicalPresence(symbol, timeSpan, coverageLevel, gapPersonality, rng)` → `Map<date, present>` — the 2-year block-based presence pattern per symbol
6. `generateScans(symbol, scansPerYear, timeSpan, allTradingDays, rng)` → intervals array
7. `parseArgs()` — parse `--seed` from `process.argv`, default `42`
8. Main: parse args, generate canonical presence for all 25 symbols, **print summary and exit** (no parquet writing yet)

**Verification:** Run `node scripts/generate-demo-data.mjs` and verify the printed canonical presence stats match the expected coverage matrix.

### Step 9b — Offset subsampling and parquet writing

Second sub-commit. Adds to `scripts/generate-demo-data.mjs`:

1. `computeOffsetSubsample(symbol, canonicalPresence, scans, offsetWeeks, allTradingDays)` → `{ presence_by_date[], scan_rows[], summary_row }`
2. `writeParquet(path, schema, rows)` — via DuckDB appender + COPY (plan §5.3)
3. Update main: for each offset, subsample all symbols, write all 4 parquet files (20 files total)
4. Categories parquet placeholder (stub, or defer to 9c)

**Verification:** Run the script, verify 20 parquet files exist and are non-zero size in `demo-data/`.

### Step 9c — Outside-window, categories, and CLI polish

Third sub-commit. Adds to `scripts/generate-demo-data.mjs`:

1. `computeOutsideWindow(canonicalPresence, subsampledExpectedDates)` — for `t1` and `t5` only
2. `writeCategoriesParquet()` — writes `demo-data/symbol_industry_df.parquet` with 25 rows (plan §4.6)
3. `validateFile(path)` — `existsSync` + `statSync().size > 0`, log path and size
4. CLI progress output: print a summary line for each offset directory, final count

**Verification:** Run `node scripts/generate-demo-data.mjs --seed 42`, verify all 21 files exist and match the expected output format from plan §10.

### Step 10 — Integration tests

Cross-cutting tests that verify the full server behavior with demo data. New/modified files:

- `server/tests/routes/autofallback.test.ts` — set `CONFIG_PATH` to a fixture config with empty `ohlcvGapOutputDir` but valid `demoDataDir` pointing at generated demo data; supertest against `app`; verify ALL 7 query endpoints return correct demo data with demo symbols
- `server/tests/routes/autofallback.test.ts` — "no data" variant: both directories empty/missing; verify `/api/windows` returns empty arrays, all data endpoints return `[]`, `/api/health` still 200
- Pre-existing unit tests for steps 2–7 should all still pass

### Step 11 — Documentation changes

- **ARCHITECTURE.md:** Add §4.1 "Demo Data" between §4 and §5
- **BACKEND.md:** Update Config section, DuckDB Setup section, add demo data info
- **FRONTEND.md:** Update Startup Prefetch (§6) and Across Windows Tab (§8.4) to note dynamic config count (11 vs 35)
- **AGENTS.md:** Add demo data section under Build & dev commands
