# Coverage Explorer — Backend

**Document date:** 2026-06-11

Read `ARCHITECTURE.md` first for shared types, the API contract, and data source schemas.

---

## 1. Dependencies

```json
// server/package.json
{
  "name": "@coverage-explorer/server",
  "version": "1.0.0",
  "scripts": {
    "dev":   "tsx watch src/index.ts",
    "build": "tsc",
    "test":  "vitest run"
  },
  "dependencies": {
    "@duckdb/node-api": "^1.5.3-r.1",
    "express":          "^4.19.0",
    "express-rate-limit": "^8.5.2",
    "node-cache":       "^5.1.0"
  },
  "devDependencies": {
    "@types/express":   "^4.17.0",
    "@types/node":      "^22.0.0",
    "@types/supertest": "^6.0.0",
    "supertest":        "^7.0.0",
    "tsx":              "^4.0.0",
    "typescript":       "^5.0.0",
    "vite-tsconfig-paths": "^5.0.0",
    "vitest":           "^3.0.0"
  }
}
```

---

## 2. TypeScript Configuration

The server uses **CommonJS** modules. This keeps `__dirname` available without ESM workarounds, and is fully compatible with `tsx`, `ts-node`, and Node.js native require.

```json
// server/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "node",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "paths": {
      "@shared/*": ["../shared/*"]
    }
  },
  "include": ["src/**/*", "../shared/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

---

## 3. DuckDB Setup — `server/src/db.ts`

### Database singleton

One `DuckDBInstance` is created at startup and reused across all requests. `DuckDBConnection` instances are **per-request** — open, query, close synchronously. This is the safe pattern for concurrent requests; DuckDB supports multiple simultaneous connections to the same in-memory database.

```typescript
import { DuckDBInstance, DuckDBConnection } from '@duckdb/node-api';
import { resolve } from 'path';

let _db: DuckDBInstance | null = null;

export async function getDB(): Promise<DuckDBInstance> {
  if (_db) return _db;
  _db = await DuckDBInstance.create(':memory:');
  return _db;
}

// Generic query helper.
// Opens a fresh connection, runs the query, closes the connection.
// Converts Date → 'YYYY-MM-DD' and BigInt → number before returning.
export async function query<T>(sql: string): Promise<T[]> {
  const db = await getDB();
  const conn: DuckDBConnection = await db.connect();
  try {
    const reader = await conn.runAndReadAll(sql);
    const rows = reader.getRowObjectsJS();
    return rows.map(row =>
      Object.fromEntries(
        Object.entries(row).map(([k, v]) => [k, normalize(v)])
      )
    ) as T[];
  } finally {
    conn.closeSync();
  }
}
```

### Parquet schema introspection

Since the upstream pipeline may or may not include the `download_error` column in `ohlcv_present_by_date_df.parquet`, a private `hasColumn` helper (defined inside `server/src/queries/presenceData.ts`) queries the parquet schema via `DESCRIBE` at runtime. This enables backwards-compatible fallback: if the parquet lacks `download_error`, the server omits the field from the response.

### Parquet path helpers

Parquet paths are no longer hardcoded with `__dirname` arithmetic. They are read from `server.config.json` at the project root via the `server/src/config.ts` module. `db.ts` re-exports the config helpers with the same signatures, so no query or route file needs an import change.

The config schema is:

| Key | Example | Purpose |
|-----|---------|--------|
| `ohlcvGapOutputDir` | `"../../trades_plots_data/OHLCV_gaps/"` | Parent directory (or single/array of scan dirs) for offset parquet tables — auto-discovers immediate children containing `offset_*` |
| `categoriesParquet` | `"../../path/to/symbol_industry_df.parquet"` | Industry classification table |
| `demoDataDir` | `"demo-data"` | (Optional) Demo data directory; defaults to `"demo-data"` |
| `host` | `"127.0.0.1"` | Express listen host |
| `port` | `3001` | Express listen port |
| `clientDistDir` | `"client/dist"` | Production static build directory |

**Multi-dataset support / parent auto-discovery:** `ohlcvGapOutputDir` accepts a single path, an array of paths, or a parent directory. Each entry is auto-detected at startup: a directory directly containing `offset_*` subdirs becomes one dataset; otherwise the entry's immediate children that directly contain `offset_*` each become a dataset (one level only, sorted by name). Base names are the dataset identifiers. Pointing at the shared parent makes new pipeline runs appear on restart without config edits; the old single-path and array forms remain valid.

**Auto-fallback:** All `ohlcvGapOutputDir` entries AND `categoriesParquet` paths are **optional at startup** — if they don't exist on disk, the server logs a warning and continues. At startup, `startupSource.ts` tries each configured dataset first, then falls back to demo data, then sets source to `"none"`. All query functions gracefully handle the `"none"` state by returning empty arrays.

All directory paths in the config are relative to the project root (`ohlcv_missing_viz/`).

```typescript
import { prePath, postPath, categoriesParquetPath } from '../db';

// prePath(pre, table, baseDir?, dataset?) returns:
//   When baseDir is provided (tests):   <baseDir>/offset_-<pre>/<table>.parquet
//   When dataset is provided:           <datasetDir>/offset_-<pre>/<table>.parquet
//   When activeDir is set (runtime):    <activeDir>/offset_-<pre>/<table>.parquet
//   Otherwise (fallback):              <firstDatasetDir>/offset_-<pre>/<table>.parquet
// postPath(post, table, baseDir?, dataset?) follows the same resolution order.
// categoriesParquetPath() resolves to demo-data path when demo is active,
// empty string when source is "none", or the config-based path otherwise.
```

See `server/src/config.ts` for the full loader implementation (marker-file root discovery, `CONFIG_PATH` env var override, JSONC comment stripping, `fs.existsSync` validation).

---

## 4. Response Cache — `server/src/cache.ts`

Window-scoped queries that aggregate across all symbols are cached for the server process lifetime. Parquet data does not change while the server is running.

```typescript
import NodeCache from 'node-cache';

const cache = new NodeCache({ stdTTL: 0 }); // stdTTL: 0 = never expire

// If the key is in cache, return it immediately.
// Otherwise call fn(), store the result, and return it.
// Note: does not coalesce concurrent duplicate calls — first caller wins,
// second caller also runs fn() if the first hasn't resolved yet.
// Acceptable for a single-user local tool; revisit if needed.
export async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== undefined) return hit;
  const result = await fn();
  cache.set(key, result);
  return result;
}
```

---

## 5. SQL Queries — `server/src/queries/`

All query functions accept `config: WindowConfig` and dispatch to single-file or combined SQL depending on which offsets are active. Each function also accepts optional `parquetOverride` path(s) for tests and an optional `dataset?: string` parameter (last param) for dataset-aware parquet resolution.

All query function signatures now follow this pattern:

```typescript
export async function queryXxx(
  config: WindowConfig,
  override?: XxxOverride,
  dataset?: string,       // optional — resolves to a specific dataset's parquet dir
): Promise<XxxRow[]>
```

When `dataset` is provided, `prePath`/`postPath` resolve against that dataset's directory instead of the default (first) dataset.

### `symbolSummary.ts`

Uses `ohlcv_prop_days_present_df` (pre-aggregated) rather than re-aggregating the large date table. Joins with `ohlcv_present_by_scan_df` to obtain per-symbol Symbol Event counts.

Single-file (pre-only or post-only): straightforward SELECT with LEFT JOIN.

Combined (both offsets active): FULL OUTER JOIN on `symbol` to merge the two summary tables, UNION ALL for Symbol Events.

```typescript
import { existsSync } from "fs";
import { query, prePath, postPath } from "../db";
import type { WindowConfig, SymbolSummaryRow } from "@shared/types";

export interface SymbolSummaryOverride {
 preSummary?: string;
 postSummary?: string;
 preSymbolEvents?: string;
 postSymbolEvents?: string;
}

export async function querySymbolSummary(
 config: WindowConfig,
 override?: SymbolSummaryOverride,
 dataset?: string,
): Promise<SymbolSummaryRow[]> {
 const { pre, post } = config;

 if (pre && !post) {
  const summaryFile =
   override?.preSummary ?? prePath(pre, "ohlcv_prop_days_present_df");
  const symbolEventsFile =
   override?.preSymbolEvents ?? prePath(pre, "ohlcv_present_by_scan_df");
  if (!existsSync(summaryFile) || !existsSync(symbolEventsFile)) return [];
  return singleFile(summaryFile, symbolEventsFile);
 }

 if (!pre && post) {
  const summaryFile =
   override?.postSummary ?? postPath(post, "ohlcv_prop_days_present_df");
  const symbolEventsFile =
   override?.postSymbolEvents ?? postPath(post, "ohlcv_present_by_scan_df");
  if (!existsSync(summaryFile) || !existsSync(symbolEventsFile)) return [];
  return singleFile(summaryFile, symbolEventsFile);
 }

 // Both set — combined
 const preSummary =
  override?.preSummary ?? prePath(pre!, "ohlcv_prop_days_present_df");
 const postSummary =
  override?.postSummary ?? postPath(post!, "ohlcv_prop_days_present_df");
 const preSymbolEvents =
  override?.preSymbolEvents ?? prePath(pre!, "ohlcv_present_by_scan_df");
 const postSymbolEvents =
  override?.postSymbolEvents ?? postPath(post!, "ohlcv_present_by_scan_df");

 const preOK = existsSync(preSummary) && existsSync(preSymbolEvents);
 const postOK = existsSync(postSummary) && existsSync(postSymbolEvents);

 if (preOK && postOK)
  return combinedFiles(preSummary, postSummary, preSymbolEvents, postSymbolEvents);
 if (preOK) return singleFile(preSummary, preSymbolEvents);
 if (postOK) return singleFile(postSummary, postSymbolEvents);
 return [];
}

function singleFile(summaryFile: string, symbolEventsFile: string) {
 return query<SymbolSummaryRow>(`
    SELECT p.symbol,
           p.count::int                            AS total_dates,
           p.sum::int                              AS dates_present,
           p.prop                                  AS coverage_rate,
           (p.prop = 1.0)                          AS all_ohlcv_dates_present,
           COALESCE(s.symbol_event_count, 0)::int          AS symbol_event_count,
           COALESCE(s.symbol_event_count_no_gaps, 0)::int  AS symbol_event_count_no_gaps
    FROM read_parquet('${summaryFile}') p
    LEFT JOIN (
      SELECT symbol,
             COUNT(*)                                            AS symbol_event_count,
             COUNT(*) FILTER (WHERE all_ohlcv_dates_present)    AS symbol_event_count_no_gaps
      FROM read_parquet('${symbolEventsFile}')
      GROUP BY symbol
    ) s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `);
}

function combinedFiles(
 preSummary: string,
 postSummary: string,
 preSymbolEvents: string,
 postSymbolEvents: string,
) {
 return query<SymbolSummaryRow>(`
    WITH prop AS (
      SELECT COALESCE(a.symbol, b.symbol) AS symbol,
             (COALESCE(a.count, 0) + COALESCE(b.count, 0))::int AS total_dates,
             (COALESCE(a.sum, 0)   + COALESCE(b.sum, 0))::int   AS dates_present,
             (COALESCE(a.sum, 0) + COALESCE(b.sum, 0))::double /
               NULLIF((COALESCE(a.count, 0) + COALESCE(b.count, 0))::double, 0) AS coverage_rate
      FROM read_parquet('${preSummary}') a
      FULL OUTER JOIN read_parquet('${postSummary}') b ON a.symbol = b.symbol
    ),
    symbol_events AS (
      SELECT symbol,
             COUNT(DISTINCT end_date)                                     AS symbol_event_count,
             COUNT(DISTINCT end_date) FILTER (WHERE all_ohlcv_dates_present) AS symbol_event_count_no_gaps
      FROM (
        SELECT symbol, end_date, all_ohlcv_dates_present FROM read_parquet('${preSymbolEvents}')
        UNION ALL
        SELECT symbol, end_date, all_ohlcv_dates_present FROM read_parquet('${postSymbolEvents}')
      ) x GROUP BY symbol
    )
    SELECT p.symbol,
           p.total_dates,
           p.dates_present,
           p.coverage_rate,
           (p.coverage_rate = 1.0)          AS all_ohlcv_dates_present,
           COALESCE(s.symbol_event_count, 0)::int         AS symbol_event_count,
           COALESCE(s.symbol_event_count_no_gaps, 0)::int AS symbol_event_count_no_gaps
    FROM prop p LEFT JOIN symbol_events s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `);
}
```

### `gapStats.ts`

Gaps-and-islands SQL pattern on `ohlcv_present_by_date_df`. Only symbols with at least one missing day appear in the result. Combined: UNION ALL + GROUP BY MAX(ohlcv_present) to deduplicate dates before running the islands logic. All query paths include `existsSync` guards that return `[]` when parquet files don't exist.

```typescript
import { existsSync } from "fs";
import { query, prePath, postPath } from "../db";
import type { GapStatsRow, WindowConfig } from "@shared/types";

export interface GapStatsOverride {
 preFile?: string;
 postFile?: string;
}

export async function queryGapStats(
 config: WindowConfig,
 override?: GapStatsOverride,
 dataset?: string,
): Promise<GapStatsRow[]> {
 const { pre, post } = config;

 if (pre && !post) {
  const file = override?.preFile ?? prePath(pre, "ohlcv_present_by_date_df");
  if (!existsSync(file)) return [];
  return singleFile(file);
 }
 // ... post-only and combined branches follow same pattern
}

function singleFile(file: string) {
 return query<GapStatsRow>(`
    WITH labeled AS (
      SELECT symbol, date, ohlcv_present,
             ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY date) -
             ROW_NUMBER() OVER (PARTITION BY symbol, ohlcv_present ORDER BY date)
               AS island_id
      FROM read_parquet('${file}')
    ),
    absent_runs AS (
      SELECT symbol, COUNT(*) AS run_trade_days
      FROM labeled
      WHERE NOT ohlcv_present
      GROUP BY symbol, island_id
    )
    SELECT symbol,
           MAX(run_trade_days)::int    AS longest_gap,
           COUNT(*)::int               AS n_gaps,
           AVG(run_trade_days)::double AS mean_gap_length
    FROM absent_runs
    GROUP BY symbol
    ORDER BY symbol
  `);
}
```

### `presenceData.ts`

Presence data queries include a **runtime schema check** for the `download_error` column via a private `hasColumn()` function (defined within the same module). If the parquet lacks `download_error`, the field is omitted from the response — providing backwards compatibility. All query paths include `existsSync` guards that return `[]` when parquet files don't exist.

```typescript
import { existsSync } from "fs";
import { query, prePath, postPath } from "../db";
import type { PresenceRow, WindowConfig } from "@shared/types";

export interface PresenceDataOverride {
 preFile?: string;
 postFile?: string;
}

/** Check whether a parquet file has a given column via DESCRIBE. */
async function hasColumn(file: string, column: string): Promise<boolean> {
 const rows = await query<{ column_name: string }>(`
    SELECT column_name
    FROM (DESCRIBE SELECT * FROM read_parquet('${file}'))
    WHERE column_name = '${column}'
  `);
 return rows.length > 0;
}

export async function queryPresenceData(
 config: WindowConfig,
 symbols: string[],
 override?: PresenceDataOverride,
): Promise<PresenceRow[]> {
 const { pre, post } = config;
 const inList = symbols.map((s) => `'${s}'`).join(", ");

 // ... dispatches to singleFile or combinedFiles with existsSync guards
}

async function singleFile(file: string, inList: string): Promise<PresenceRow[]> {
 const hasDownloadError = await hasColumn(file, "download_error");
 if (hasDownloadError) {
  return query<PresenceRow>(`
      SELECT symbol, date::varchar AS date, ohlcv_present,
             COALESCE(download_error, false) AND NOT ohlcv_present AS download_error
      FROM read_parquet('${file}')
      WHERE symbol IN (${inList})
      ORDER BY symbol, date
    `);
 }
 return query<PresenceRow>(`
    SELECT symbol, date::varchar AS date, ohlcv_present
    FROM read_parquet('${file}')
    WHERE symbol IN (${inList})
    ORDER BY symbol, date
  `);
}

async function combinedFiles(preFile: string, postFile: string, inList: string): Promise<PresenceRow[]> {
 const preHasCol = await hasColumn(preFile, "download_error");
 const postHasCol = await hasColumn(postFile, "download_error");
 if (preHasCol && postHasCol) {
  return query<PresenceRow>(`
      SELECT symbol, date::varchar AS date,
             MAX(ohlcv_present::int)::boolean AS ohlcv_present,
             BOOL_OR(COALESCE(download_error, false))
               AND NOT MAX(ohlcv_present::int)::boolean AS download_error
      FROM (
        SELECT symbol, date, ohlcv_present, download_error
        FROM read_parquet('${preFile}') WHERE symbol IN (${inList})
        UNION ALL
        SELECT symbol, date, ohlcv_present, download_error
        FROM read_parquet('${postFile}') WHERE symbol IN (${inList})
      ) x GROUP BY symbol, date
      ORDER BY symbol, date
    `);
 }
 return query<PresenceRow>(`
    SELECT symbol, date::varchar AS date,
           MAX(ohlcv_present::int)::boolean AS ohlcv_present
    FROM (
      SELECT symbol, date, ohlcv_present FROM read_parquet('${preFile}')
      WHERE symbol IN (${inList})
      UNION ALL
      SELECT symbol, date, ohlcv_present FROM read_parquet('${postFile}')
      WHERE symbol IN (${inList})
    ) x GROUP BY symbol, date
    ORDER BY symbol, date
  `);
}
```

`queryPresenceData` dispatches to `singleFile` or `combinedFiles` based on the `WindowConfig`, just like other query functions.

### `symbolEvents.ts`, `outsideWindow.ts`, `yearMonthCoverage.ts`

Follow the same UNION ALL pattern for combined configs and include `existsSync` guards. Each function accepts an optional override object (`SymbolEventsOverride`, `OutsideWindowOverride`, `YearMonthCoverageOverride`) with `preFile?`/`postFile?` fields. `symbolEvents` passes `symbols = null` to fetch all (Plot I full scatter). `yearMonthCoverage` aggregates by year_month after deduplication.

### `categories.ts`

Reads the industry parquet table to build a sector → sub-sector tree.
`LOWER(symbol)` normalizes UPPERCASE symbols from the industry parquet to lowercase matching all other pipeline tables. `COALESCE("sub-sector", sector)` handles 466 symbols with null sub-sector by falling back to the sector name.

```typescript
import { query, categoriesParquetPath } from '../db';
import type { SymbolCategory } from '@shared/types';

export async function queryCategories(): Promise<SymbolCategory[]> {
  return query<SymbolCategory>(
    `SELECT DISTINCT LOWER(symbol) AS symbol, sector, COALESCE("sub-sector", sector) AS sub_sector FROM '${categoriesParquetPath}' ORDER BY symbol`
  );
}
```

---

## 6. Routes — `server/src/routes/`

All windowed routes share a common validation helper `parseWindowConfig` defined in `parseWindowConfig.ts`. The `parseSymbols` helper is defined once in `presence.ts` and imported where needed.

### `parseWindowConfig.ts`

Validates against **runtime-discovered windows** (from disk via `resolveWindows()`), not compile-time constants. This ensures the validation stays in sync with whatever data source (real or demo) is active. When a `dataset` is provided, validates against that dataset's specific windows; otherwise falls back to the default (first) dataset.

```typescript
import type { ParsedQs } from "qs";
import { resolveWindows } from "../resolveWindows";
import type { WindowConfig } from "@shared/types";

// Parses ?pre=X&post=Y from a route's req.query.
// Returns null (→ 400) when:
//   - both are absent or "null"
//   - either has an unrecognised value (not in runtime-discovered windows)
//
// When `dataset` is provided, validates against that dataset's windows;
// otherwise falls back to getActiveDir() (the first dataset).
export function parseWindowConfig(
 q: ParsedQs,
 dataset?: string,
): WindowConfig | null {
 const { pre: preOffsets, post: postOffsets } = resolveWindows(dataset);
 if (preOffsets.length === 0 && postOffsets.length === 0) return null;

 const preRaw = typeof q.pre === "string" ? q.pre : null;
 const postRaw = typeof q.post === "string" ? q.post : null;

 const pre: string | null = preRaw && preRaw !== "null" ? preRaw : null;
 const post: string | null = postRaw && postRaw !== "null" ? postRaw : null;

 if (pre !== null && !preOffsets.includes(pre)) return null;
 if (post !== null && !postOffsets.includes(post)) return null;
 if (pre === null && post === null) return null;

 return { pre, post };
}
```

Now update the Express entry point and the remaining sections. Let me update the middleware stack list first.

### `gaps.ts`

```typescript
import { Router } from "express";
import { cached } from "../cache";
import { queryGapStats } from "../queries/gapStats";
import { windowConfigKey } from "@shared/types";
import { parseConfigMiddleware } from "../middleware/parseConfigMiddleware";

export const gapsRouter = Router();

gapsRouter.get("/gap-stats", parseConfigMiddleware, async (req, res, next) => {
 try {
  const { parsedDataset: dataset, windowConfig: config } = req;
  const data = await cached(
   `gap-stats:${dataset ?? "default"}:${windowConfigKey(config!)}`,
   () => queryGapStats(config!, undefined, dataset),
  );
  res.json(data);
 } catch (err) {
  next(err);
 }
});
```

### `presence.ts`

```typescript
import { Router } from 'express';
import { queryPresenceData } from '../queries/presenceData';
import { querySymbolEvents } from '../queries/symbolEvents';
import { queryOutsideWindow } from '../queries/outsideWindow';
import { parseConfigMiddleware } from '../middleware/parseConfigMiddleware';
import { parseSymbols, bodySymbols } from '../parseSymbols';

export const presenceRouter = Router();

presenceRouter.get('/presence', parseConfigMiddleware, async (req, res, next) => {
  try {
    const { parsedDataset: dataset, windowConfig: config } = req;
    const syms = parseSymbols(req.query.symbols);
    if (!syms?.length) { res.status(400).json({ error: 'symbols required' }); return; }
    res.json(await queryPresenceData(config!, syms, undefined, dataset));
  } catch (err) { next(err); }
});

presenceRouter.post('/presence', parseConfigMiddleware, async (req, res, next) => {
  try {
    const { parsedDataset: dataset, windowConfig: config } = req;
    const syms = bodySymbols(req.body);
    if (!syms?.length) { res.status(400).json({ error: 'symbols required' }); return; }
    res.json(await queryPresenceData(config!, syms, undefined, dataset));
  } catch (err) { next(err); }
});

presenceRouter.get('/symbol-events', parseConfigMiddleware, async (req, res, next) => {
  try {
    const { parsedDataset: dataset, windowConfig: config } = req;
    const { symbols } = req.query;
    const syms = symbols !== undefined ? parseSymbols(symbols) : null;
    if (symbols !== undefined && !syms?.length) { res.status(400).json({ error: 'invalid symbols' }); return; }
    res.json(await querySymbolEvents(config!, syms, undefined, dataset));
  } catch (err) { next(err); }
});

presenceRouter.post('/symbol-events', parseConfigMiddleware, async (req, res, next) => {
  try {
    const { parsedDataset: dataset, windowConfig: config } = req;
    const syms = bodySymbols(req.body);
    if (!syms?.length) { res.status(400).json({ error: 'symbols required' }); return; }
    res.json(await querySymbolEvents(config!, syms, undefined, dataset));
  } catch (err) { next(err); }
});

presenceRouter.get('/outside-window', parseConfigMiddleware, async (req, res, next) => {
  try {
    const { parsedDataset: dataset, windowConfig: config } = req;
    const { symbols } = req.query;
    const syms = symbols !== undefined ? parseSymbols(symbols) : null;
    if (symbols !== undefined && !syms?.length) { res.status(400).json({ error: 'invalid symbols' }); return; }
    res.json(await queryOutsideWindow(config!, syms, undefined, dataset));
  } catch (err) { next(err); }
});

presenceRouter.post('/outside-window', parseConfigMiddleware, async (req, res, next) => {
  try {
    const { parsedDataset: dataset, windowConfig: config } = req;
    const syms = bodySymbols(req.body);
    if (!syms?.length) { res.status(400).json({ error: 'symbols required' }); return; }
    res.json(await queryOutsideWindow(config!, syms, undefined, dataset));
  } catch (err) { next(err); }
});
```

### `categories.ts`

```typescript
import { Router } from 'express';
import { cached } from '../cache';
import { queryCategories } from '../queries/categories';

export const categoriesRouter = Router();

categoriesRouter.get('/categories', async (_req, res) => {
  res.json(await cached('categories', queryCategories));
});
```

### `datasets.ts` — datasets route

Returns the available dataset names sorted alphabetically and the default (first) dataset.

```typescript
import { Router } from 'express';
import { getDatasetPaths } from '../config';

export const datasetsRouter = Router();

datasetsRouter.get('/datasets', (_req, res) => {
  const datasets = getDatasetPaths();
  const names = datasets.map(d => d.name).sort();
  res.json({ datasets: names, default: names[0] ?? null });
});
```

Response type (`DatasetsResponse` in `shared/types.ts`):

```typescript
export interface DatasetsResponse {
  datasets: string[];    // sorted alphabetically by name
  default: string | null;
}
```

### `windows.ts` — window discovery utility

A stateless scanner that lists `offset_*` subdirectories from a given base directory, classifies them as pre-SymbolEvent (`offset_-{name}`) or post-SymbolEvent (`offset_{name}`), and returns sorted arrays. No caching — directory listing is cheap (~20 entries max).

```typescript
// server/src/windows.ts
import { readdirSync, existsSync } from "fs";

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

 // Sort by unit suffix first, then by numeric prefix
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

### `startupSource.ts` — data source selection

Evaluated once at import time. Iterates all configured datasets, tries each for windows, then falls back to demo data → "none". Exposes reactive functions for test config reloads.

```typescript
// server/src/startupSource.ts
import { discoverWindows } from "./windows";
import { getConfigBaseDir, getServerConfig, getDatasetPaths } from "./config";
import { resolve } from "path";

let _activeSource: "real" | "demo" | "none" = "none";
let _activeDir: string | null = null;

export function getActiveSource(): "real" | "demo" | "none" { return _activeSource; }
export function getActiveDir(): string | null { return _activeDir; }
export function reloadStartupSource(): void { /* re-evaluates */ }

// getActiveDir() returns the first dataset's path (backward compatible).
// Dataset-aware callers use getDatasetDir(name) from config.ts directly.
```

**Multi-dataset collision detection:** If a real dataset has the base name `"demo-data"`, the synthetic demo dataset is skipped to avoid ambiguity.

### `windows.ts` route — `server/src/routes/windows.ts`

Returns the runtime-discovered offsets from the active data source (or a specific dataset's directory if `?dataset=` is provided). Used by the frontend to populate the window selectors.

```typescript
import { Router } from "express";
import { discoverWindows } from "../windows";
import { getActiveDir } from "../startupSource";
import { parseDataset } from "../datasetUtils";
import { getDatasetDir } from "../config";

export const windowsRouter = Router();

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

### `/api/health` (inline in index.ts)

A simple health-check endpoint returns `{ status: 'ok' }`. It is registered directly in `index.ts` before the route imports.

```typescript
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
```

---

## 7. Express Entry Point — `server/src/index.ts`

`app` is exported separately from `listen()` so supertest tests can import the app without binding a port.

### Middleware stack (in order)

1. **Security headers** — global middleware sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `X-XSS-Protection: 1; mode=block` on all responses.
2. **Rate limiting** — `/api/*` routes are limited to **1000 requests per 15-minute window** (`express-rate-limit`). Standard headers are enabled; legacy headers are disabled.
3. **JSON body parser** — `express.json({ limit: '1mb' })` for POST endpoints that accept large symbol lists.
4. **Request logger** — `requestLogger` middleware logs every API request (method, path, status, duration, window config, dataset, symbol count) to stdout at info/warn/error level based on status code.
5. **Health check** — `GET /api/health` returns `{ status: 'ok' }`, registered before route imports.
6. **Route imports** — `coverageRouter`, `gapsRouter`, `presenceRouter`, `categoriesRouter`, `windowsRouter`, `datasetsRouter` mounted under `/api`.
7. **Global error handler** — logs the error as structured key=value pairs (method, path, window config, dataset, error message) plus the raw stack trace to stderr, returns 500 JSON. In production (`NODE_ENV = production`), the error message is suppressed to `'internal server error'` to avoid leaking internals.
8. **Production static serving** — serves the client build directory configured in `server.config.json` (via `getServerConfig().clientDistDir`) on all non-API routes.

### Binding

When run directly (`require.main === module`), the server binds to the host and port from `server.config.json` (via `getServerConfig()`) — defaults to **`127.0.0.1:3001`** (not `0.0.0.0`) to prevent LAN exposure.

```typescript
import express from "express";
import { resolve } from "path";
import rateLimit from "express-rate-limit";
import { coverageRouter } from "./routes/coverage";
import { gapsRouter } from "./routes/gaps";
import { presenceRouter } from "./routes/presence";
import { categoriesRouter } from "./routes/categories";
import { windowsRouter } from "./routes/windows";
import { datasetsRouter } from "./routes/datasets";
import { getServerConfig, getConfigBaseDir, getDatasetPaths } from "./config";
import { requestLogger } from "./middleware/requestLogger";
import { log } from "./logger";

export const app = express();

app.use((_req, res, next) => {
 res.setHeader("X-Content-Type-Options", "nosniff");
 res.setHeader("X-Frame-Options", "DENY");
 res.setHeader("X-XSS-Protection", "1; mode=block");
 next();
});

app.use(
 "/api",
 rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
 }),
);

app.use(express.json({ limit: "1mb" }));

app.use(requestLogger);

app.get("/api/health", (_req, res) => {
 res.json({ status: "ok" });
});

app.use("/api", coverageRouter);
app.use("/api", gapsRouter);
app.use("/api", presenceRouter);
app.use("/api", categoriesRouter);
app.use("/api", windowsRouter);
app.use("/api", datasetsRouter);

app.use((
 err: Error,
 req: express.Request,
 res: express.Response,
 _next: express.NextFunction,
) => {
 const kv: Record<string, unknown> = {
  method: req.method,
  path: req.path,
  err: err.message ?? String(err),
 };
 const windowConfig = (req as unknown as Record<string, unknown>).windowConfig as
  | { pre?: string; post?: string }
  | undefined;
 if (windowConfig) {
  kv.pre = windowConfig.pre ?? "null";
  kv.post = windowConfig.post ?? "null";
 }
 const dataset = (req as unknown as Record<string, unknown>).parsedDataset as
  | string
  | undefined;
 if (dataset) kv.dataset = dataset;

 log("error", "unhandled", kv);
 if (err.stack) console.error(err.stack);

 const msg =
  process.env.NODE_ENV === "production"
   ? "internal server error"
   : (err.message ?? "internal server error");
 res.status(500).json({ error: msg });
});

if (process.env.NODE_ENV === "production") {
 const cfg = getServerConfig();
 const distPath = resolve(
  getConfigBaseDir(),
  cfg.clientDistDir ?? "client/dist",
 );
 app.use(express.static(distPath));
 app.get("*", (_req, res) => res.sendFile(resolve(distPath, "index.html")));
}

if (require.main === module) {
 const cfg = getServerConfig();
 app.listen(cfg.port, cfg.host, () => {
  log("info", "startup", { host: cfg.host, port: cfg.port });
  const datasets = getDatasetPaths();
  if (datasets.length > 0) {
   log("info", "startup", {
    n_datasets: datasets.length,
    names: datasets.map((d) => d.name).join(","),
   });
  }
 });
}
```

### Production build note

`sourcemap: false` is set in `client/vite.config.ts` to prevent source maps from being served in production.

---

## 8. Testing

### Vitest configuration

```typescript
// server/vitest.config.ts
import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      '@shared': resolve(__dirname, '../shared'),
    },
  },
});
```

### Layer 0 — Unit tests (`server/tests/`)

```typescript
// server/tests/smoke.test.ts
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';

describe('smoke: server boots', () => {
  it('responds 200 on /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

// server/tests/cache.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { cached, clearCache } from '../src/cache';

describe('cached()', () => {
  beforeEach(() => clearCache());

  it('returns the same value on a second call without re-invoking the loader', async () => {
    let calls = 0;
    const load = async () => { calls++; return { n: 42 }; };
    const a = await cached('key1', load);
    const b = await cached('key1', load);
    expect(a).toEqual({ n: 42 });
    expect(b).toEqual({ n: 42 });
    expect(calls).toBe(1);
  });

  it('keys are independent', async () => {
    let calls = 0;
    const load = async () => ++calls;
    await cached('a', load);
    await cached('b', load);
    expect(calls).toBe(2);
  });
});

// server/tests/db.test.ts
import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { query, prePath, postPath, categoriesParquetPath } from '../src/db';

describe('db helpers', () => {
  it('returns rows from an inline SELECT', async () => {
    const rows = await query<{ a: number; b: string }>(
      `SELECT 1::int AS a, 'x' AS b UNION ALL SELECT 2, 'y'`,
    );
    expect(rows).toEqual([
      { a: 1, b: 'x' },
      { a: 2, b: 'y' },
    ]);
  });

  it('converts Date to YYYY-MM-DD string and BigInt to number', async () => {
    const rows = await query<{ d: string; n: number }>(
      `SELECT DATE '2024-02-29' AS d, 12345::bigint AS n`,
    );
    expect(rows[0].d).toBe('2024-02-29');
    expect(typeof rows[0].n).toBe('number');
    expect(rows[0].n).toBe(12345);
  });

  it('prePath resolves with offset_- prefix and table name', () => {
    const p = prePath('24w', 'ohlcv_present_by_date_df');
    expect(p.endsWith('offset_-24w/ohlcv_present_by_date_df.parquet')).toBe(true);
  });

  it('postPath resolves without negative sign prefix', () => {
    const p = postPath('1d', 'ohlcv_present_by_date_df');
    expect(p.endsWith('offset_1d/ohlcv_present_by_date_df.parquet')).toBe(true);
  });

  it('categoriesParquetPath points to the industry parquet file', () => {
    expect(categoriesParquetPath).toBe(resolve(__dirname, '../../../../2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet'));
  });
});
```

### Layer 1 — SQL query tests (`server/tests/queries/`)

Each test file imports the query function and passes an override object pointing to a committed fixture file. No network, no running server.

```typescript
// server/tests/queries/gapStats.test.ts
import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { queryGapStats } from '../../src/queries/gapStats';

const FIXTURE = resolve(__dirname, '../fixtures/tiny_24w_presence.parquet');

describe('queryGapStats', () => {
  it('returns no row for a fully-covered symbol', async () => {
    const rows = await queryGapStats(
      { pre: '24w', post: null },
      { preFile: FIXTURE },
    );
    // spy has 100% coverage in the fixture → not in gap-stats output
    expect(rows.find(r => r.symbol === 'spy')).toBeUndefined();
  });

  it('computes a known two-run gap sequence correctly', async () => {
    const rows = await queryGapStats(
      { pre: '24w', post: null },
      { preFile: FIXTURE },
    );
    const tst = rows.find(r => r.symbol === 'tst')!;
    expect(tst.longest_gap).toBe(5);
    expect(tst.n_gaps).toBe(2);
    expect(tst.mean_gap_length).toBeCloseTo(3.5);
  });

  it('correctly identifies zero-coverage symbol as one large gap', async () => {
    const rows = await queryGapStats(
      { pre: '24w', post: null },
      { preFile: FIXTURE },
    );
    const nugt = rows.find(r => r.symbol === 'nugt')!;
    expect(nugt.n_gaps).toBe(1);
    expect(nugt.longest_gap).toBeGreaterThan(0);
  });
});
```

**What to test per query file:**

- `symbolSummary`: `coverage_rate` equals `dates_present / total_dates`; `symbol_event_count` matches the count of intervals for that symbol; symbols with zero coverage appear with `dates_present = 0`
- `gapStats`: fully-covered symbols absent; consecutive missing days form one run not N; zero-coverage symbols appear as a single large run
- `presenceData`: symbol filter works; result ordered by symbol then date; `date` is a `YYYY-MM-DD` string, not a Date; **download-error column present → `download_error` field is a boolean; missing column (backwards compat) → field is undefined**
- `yearMonthCoverage`: months with no data are absent from the result; `coverage_rate` is between 0 and 1

### Fixture generation — `server/tests/fixtures/generate.ts`

Run once to create committed test fixtures. Regenerate only when the parquet schema changes.

```typescript
// npx tsx server/tests/fixtures/generate.ts
import { DuckDBInstance } from '@duckdb/node-api';
import { resolve } from 'path';
import { mkdirSync } from 'fs';

const FIXTURE_DIR = resolve(__dirname, '.');
const REAL_BASE = resolve(__dirname, '../../path/to/real/parquet/data');

const SYMBOLS = `('spy','qqq','nugt','ashr','gern')`;

async function copySubset(conn, srcDir, destDir) {
  mkdirSync(destDir, { recursive: true });
  for (const table of ['ohlcv_present_by_date_df', 'ohlcv_prop_days_present_df',
                       'ohlcv_present_by_scan_df', 'ohlcv_with_no_scan_date_match_df']) {
    await conn.run(`COPY (
      SELECT * FROM read_parquet('${srcDir}/${table}.parquet')
      WHERE symbol IN ${SYMBOLS}
    ) TO '${destDir}/${table}.parquet' (FORMAT PARQUET)`);
  }
}

async function main() {
  const db = await DuckDBInstance.create(':memory:');
  const conn = await db.connect();

  const pre24wDir = `${REAL_BASE}/offset_-24w`;

  // Legacy: explicitly exclude download_error for backwards-compat test
  await conn.run(`COPY (
    SELECT symbol, date, ohlcv_present, month
    FROM read_parquet('${pre24wDir}/ohlcv_present_by_date_df.parquet')
    WHERE symbol IN ${SYMBOLS}
  ) TO '${FIXTURE_DIR}/tiny_24w_presence.parquet' (FORMAT PARQUET)`);

  // Other legacy fixtures
  await conn.run(`COPY (
    SELECT * FROM read_parquet('${pre24wDir}/ohlcv_prop_days_present_df.parquet')
    WHERE symbol IN ${SYMBOLS}
  ) TO '${FIXTURE_DIR}/tiny_24w_summary.parquet' (FORMAT PARQUET)`);

  await conn.run(`COPY (
    SELECT * FROM read_parquet('${pre24wDir}/ohlcv_present_by_scan_df.parquet')
    WHERE symbol IN ${SYMBOLS}
  ) TO '${FIXTURE_DIR}/tiny_24w_scans.parquet' (FORMAT PARQUET)`);

  // Fixture WITH download_error column (real data includes it)
  await conn.run(`COPY (
    SELECT * FROM read_parquet('${pre24wDir}/ohlcv_present_by_date_df.parquet')
    WHERE symbol IN ${SYMBOLS}
  ) TO '${FIXTURE_DIR}/tiny_24w_presence_with_error.parquet' (FORMAT PARQUET)`);

  // WindowConfig-aware structured fixtures
  await copySubset(conn, `${REAL_BASE}/offset_-1w`, `${FIXTURE_DIR}/offset_-1w`);
  await copySubset(conn, `${REAL_BASE}/offset_1d`, `${FIXTURE_DIR}/offset_1d`);

  conn.closeSync();
  console.log('Fixtures written to', FIXTURE_DIR);
}

main();
```

Commit the `.parquet` files. The `generate.ts` script is for maintenance, not for CI.

### Layer 2 — HTTP route tests (`server/tests/routes/`)

Import `app` from `index.ts` and use `supertest`. These tests use the **real parquet files** (from the paths configured in `server.config.json`) — they are integration tests, not unit tests.

```typescript
// server/tests/routes/coverage.test.ts
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/index';

describe('GET /api/symbol-summary', () => {
  it('returns 400 when both pre and post are null', async () => {
    const res = await request(app).get('/api/symbol-summary?pre=null&post=null');
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 400 for an unknown pre offset', async () => {
    const res = await request(app).get('/api/symbol-summary?pre=99w&post=null');
    expect(res.status).toBe(400);
  });

  it('returns a valid SymbolSummaryRow array (pre-only)', async () => {
    const res = await request(app).get('/api/symbol-summary?pre=1w&post=null');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    const row = res.body[0] as Record<string, unknown>;
    expect(typeof row.symbol).toBe('string');
    expect(typeof row.coverage_rate).toBe('number');
    expect(row.coverage_rate).toBeGreaterThanOrEqual(0);
    expect(row.coverage_rate).toBeLessThanOrEqual(1);
    expect(typeof row.symbol_event_count).toBe('number');
  });

  it('serves the same data on a second call (cache hit)', async () => {
    const r1 = await request(app).get('/api/symbol-summary?pre=1w&post=null');
    const r2 = await request(app).get('/api/symbol-summary?pre=1w&post=null');
    expect(r1.body).toEqual(r2.body);
  });

  it('returns 200 for post-only config', async () => {
    const res = await request(app).get('/api/symbol-summary?pre=null&post=1d');
    expect(res.status).toBe(200);
  });

  it('returns 200 for combined config', async () => {
    const res = await request(app).get('/api/symbol-summary?pre=1w&post=1d');
    expect(res.status).toBe(200);
  });
});

describe('POST /api/presence', () => {
  it('returns 400 when symbols is missing', async () => {
    const res = await request(app)
      .post('/api/presence?pre=1w&post=null')
      .send({});
    expect(res.status).toBe(400);
  });

  it('returns only the requested symbols', async () => {
    const res = await request(app)
      .post('/api/presence?pre=1w&post=null')
      .send({ symbols: ['spy', 'qqq'] });
    expect(res.status).toBe(200);
    const syms = [...new Set((res.body as any[]).map(r => r.symbol))].sort();
    expect(syms).toEqual(['qqq', 'spy']);
  });
});

describe('POST /api/symbol-events', () => {
  it('returns 400 when symbols param is omitted (POST requires symbols)', async () => {
    const res = await request(app)
      .post('/api/symbol-events?pre=1w&post=null')
      .send({});
    expect(res.status).toBe(400);
  });

  it('returns data for requested symbols on POST', async () => {
    const res = await request(app)
      .post('/api/symbol-events?pre=1w&post=null')
      .send({ symbols: ['spy', 'qqq'] });
    expect(res.status).toBe(200);
    const syms = new Set((res.body as any[]).map(r => r.symbol));
    expect(syms.size).toBeGreaterThan(0);
  });
});
```

**CI note:** Route tests use `useFixtureConfig()` (`server/tests/helpers/useFixtureConfig.ts`) which sets `ohlcvGapOutputDir` to `server/tests/fixtures/` by writing a temporary config file and calling `reloadConfig()` + `reloadStartupSource()`. The `test-config.json` fixture config is also available for manual runs. When neither real data nor demo data is available, `server/tests/routes/autofallback.test.ts` verifies the server returns `[]` gracefully for all endpoints without crashing.

**Cross-dataset tests** (`server/tests/routes/cross-dataset.test.ts`) use `useMultiDatasetConfig()` (`server/tests/helpers/useMultiDatasetConfig.ts`) which creates two temporary fixture directories with different window offsets, verifying that queries validate offsets against the correct dataset.

Additional test files:

| Test file | Purpose |
|-----------|---------|
| `server/tests/routes/windows.test.ts` | Window discovery route integration tests |
| `server/tests/routes/datasets.test.ts` | Datasets API endpoint tests |
| `server/tests/windows.test.ts` | Window discovery unit tests (`server/src/windows.ts`) |
| `server/tests/config.test.ts` | Config loader tests (`server/src/config.ts`) |
| `server/tests/datasetUtils.test.ts` | `parseDataset` helper unit tests |
| `server/tests/logger.test.ts` | Logger format and level unit tests |
| `server/tests/middleware/requestLogger.test.ts` | Request logger middleware tests |

Run `node scripts/generate-demo-data.mjs` before CI if demo fixtures are needed.

---

## 9. Logging — `server/src/logger.ts`

The server uses a minimal console-based logging system with no external dependencies. Log lines are single-line key=value format for easy `grep`-ability.

### Log format

```
[level] component key1=val1 key2=val2
```

Levels: `debug`, `info`, `warn`, `error`. The default (`LOG_LEVEL=debug`) shows everything. Set `LOG_LEVEL=warn` to suppress info/debug output.

### Components

| Component | Description | Level | Example |
|-----------|-------------|-------|---------|
| `startup` | Data source and server info | info | `[info] startup source=real dataset=scans_2025 dir=/path/to/data` |
| `request` | Per-API-request logging (method, path, status, duration) | info/warn/error | `[info] request method=GET path=/windows status=200 duration=2ms` |
| `query` | DuckDB query timing (label, rows, duration) | info | `[info] query label=symbolSummary.singleFile rows=7167 duration=340ms` |
| `cache` | Cache hit/miss/stored/coalesce events | debug | `[debug] cache key=symbol-summary:... event=miss` |
| `parquet` | Missing parquet file notifications | debug | `[debug] parquet file=/path/to/file status=missing fn=queryGapStats` |
| `unhandled` | Global error handler with request context | error | `[error] unhandled method=GET path=/api/symbol-summary err="Binder Error:..."` |

### Connecting the pieces

- `server/src/logger.ts` — `log()` and `logTimer()` functions
- `server/src/middleware/requestLogger.ts` — captures every API request
- `server/src/db.ts` — `timedQuery()` wraps `query()` with duration logging
- `server/src/cache.ts` — `cached()` logs cache events at debug level
- Every `server/src/queries/*.ts` — `existsSync` guards log missing parquet files at debug level
- `server/src/index.ts` — global error handler attaches request context
- `server/src/startupSource.ts` — logs which data source was selected
- `client/src/api/client.ts` — logs API errors to browser devtools console

### Test considerations

The request logger middleware fires for every route test. To prevent log noise in tests that don't assert log output, either set `LOG_LEVEL=error` in the test's `beforeEach` or use `vi.spyOn(console, 'log').mockImplementation(() => {})` in the server test setup. Tests that do assert log output (e.g., `server/tests/middleware/requestLogger.test.ts`, `server/tests/logger.test.ts`) set up spies locally and restore them in `afterEach`.

### Example output (real usage)

```
[info] startup source=real dataset=scans_2025 dir=/home/.../scans_1781716464
[info] startup host=127.0.0.1 port=3001
[info] startup n_datasets=2 names=earnings_1781717073,scans_1781716464
[info] request method=GET path=/windows status=200 duration=1ms
[info] request method=POST path=/api/symbol-summary status=200 duration=342ms pre=24w post=null dataset=scans_2025
[info] query label=symbolSummary.singleFile rows=7167 duration=340ms
[debug] cache key=symbol-summary:scans_2025:pre=24w&post=null event=miss
[debug] cache key=symbol-summary:scans_2025:pre=24w&post=null event=stored
[warn] request method=GET path=/api/gap-stats status=400 duration=2ms pre=bogus post=null
[debug] parquet file=/.../offset_-1w/ohlcv_present_by_date_df.parquet status=missing fn=queryGapStats
[error] unhandled method=GET path=/api/symbol-events pre=24w post=null err="Binder Error: ..."

### File logging

In addition to console output, every logged line is written to a **daily-rotated file** via `server/src/fileLogger.ts`. The file path is `<logDir>/server-YYYY-MM-DD.log`.

**Log directory resolution** (in order):

1. `logDir` field in `server.config.json` (resolved relative to the config file)
2. `$XDG_STATE_HOME/coverage-explorer/logs`
3. `~/.local/share/coverage-explorer/logs` (fallback)

**Log line format (file):**

```

2026-06-24T19:51:01Z [info] startup host=127.0.0.1 port=3001 logDir=/home/user/.local/share/coverage-explorer/logs

```

Lines are identical to console output but with an ISO 8601 UTC timestamp prepended (without milliseconds). The first line of each day's file is a rotation header:

```

2026-06-24T19:51:00Z [info] file-logger rotation new-file=server-2026-06-24.log

```

**Threshold control:** `LOG_FILE_LEVEL` env var (default `"debug"`, independent of console `LOG_LEVEL`). Setting `LOG_FILE_LEVEL=error` suppresses file output for info/debug/warn messages while still showing them on the console.

**Startup wiring:** `initFileLogger(getLogDir())` is called in the `require.main === module` guard of `server/src/index.ts`, before `app.listen()`. Signal handlers (`SIGTERM`/`SIGINT`) call `closeFileLogger()` to flush logs before exit. When the server is imported as a library (e.g. in tests), `writeLogLine` emits a `console.warn` instead of crashing.
```
