# Coverage Explorer — Backend
**Document date:** 2026-05-26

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
    "@duckdb/node-api": "^1.1.0",
    "express":          "^4.19.0",
    "node-cache":       "^5.1.0"
  },
  "devDependencies": {
    "@types/express":   "^4.17.0",
    "@types/node":      "^22.0.0",
    "@types/supertest": "^6.0.0",
    "supertest":        "^7.0.0",
    "tsx":              "^4.0.0",
    "typescript":       "^5.0.0",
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

One `Database` instance is created at startup and reused across all requests. `Connection` instances are **per-request** — open, query, close. This is the safe pattern for concurrent requests; DuckDB supports multiple simultaneous connections to the same in-memory database.

```typescript
import { Database } from '@duckdb/node-api';
import { resolve } from 'path';

let _db: Database | null = null;

export async function getDB(): Promise<Database> {
  if (_db) return _db;
  _db = await Database.create(':memory:');
  return _db;
}

// Generic query helper.
// Opens a fresh connection, runs the query, closes the connection.
// Converts Date → 'YYYY-MM-DD' and BigInt → number before returning.
export async function query<T>(sql: string): Promise<T[]> {
  const db = await getDB();
  const conn = await db.connect();
  try {
    const rows = await conn.all(sql);
    return rows.map(row =>
      Object.fromEntries(
        Object.entries(row).map(([k, v]) => {
          if (v instanceof Date) return [k, v.toISOString().slice(0, 10)];
          if (typeof v === 'bigint') return [k, Number(v)];
          return [k, v];
        })
      )
    ) as T[];
  } finally {
    await conn.close();
  }
}
```

### Parquet path helpers

```typescript
import type { PreOffset, PostOffset } from '@shared/types';

// Resolves to: analysis_pipeline/ohlcv_gaps_by_scan/output/offset_-<pre>/<table>.parquet
// __dirname = coverage_explorer/server/src/
// 1 up → server/  |  2 up → coverage_explorer/  |  3 up → analysis_pipeline/
export function prePath(pre: PreOffset, table: string): string {
  return resolve(__dirname, '../../..', 'ohlcv_gaps_by_scan', 'output',
    `offset_-${pre}`, `${table}.parquet`);
}

// Resolves to: analysis_pipeline/ohlcv_gaps_by_scan/output/offset_<post>/<table>.parquet
export function postPath(post: PostOffset, table: string): string {
  return resolve(__dirname, '../../..', 'ohlcv_gaps_by_scan', 'output',
    `offset_${post}`, `${table}.parquet`);
}

// Path to the user-editable categories file at the coverage_explorer/ root.
// 1 up → server/  |  2 up → coverage_explorer/
export const categoriesPath = resolve(__dirname, '../..', 'symbol_categories.csv');
```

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

All query functions accept `config: WindowConfig` and dispatch to single-file or combined SQL depending on which offsets are active. Each function also accepts optional `parquetOverride` path(s) for tests.

### `symbolSummary.ts`

Uses `ohlcv_prop_days_present_df` (pre-aggregated) rather than re-aggregating the large date table. Joins with `ohlcv_present_by_scan_df` to obtain per-symbol scan interval counts.

Single-file (pre-only or post-only): straightforward SELECT with LEFT JOIN.

Combined (both offsets active): FULL OUTER JOIN on `symbol` to merge the two summary tables, UNION ALL for scan intervals.

```typescript
import { query, prePath, postPath } from '../db';
import type { WindowConfig, SymbolSummaryRow } from '@shared/types';

export async function querySymbolSummary(
  config: WindowConfig,
  parquetOverride?: { preSummary?: string; postSummary?: string;
                      preScans?: string; postScans?: string }
): Promise<SymbolSummaryRow[]> {
  const { pre, post } = config;

  if (pre && !post) {
    // Pre-only — single file
    const summaryFile = parquetOverride?.preSummary ?? prePath(pre, 'ohlcv_prop_days_present_df');
    const scansFile   = parquetOverride?.preScans   ?? prePath(pre, 'ohlcv_present_by_scan_df');
    return query<SymbolSummaryRow>(`
      SELECT p.symbol, p.count::int AS total_dates, p.sum::int AS dates_present,
             p.prop AS coverage_rate, (p.prop = 1.0) AS all_ohlcv_dates_present,
             COALESCE(s.scan_count, 0)::int         AS scan_count,
             COALESCE(s.scan_count_no_gaps, 0)::int AS scan_count_no_gaps
      FROM read_parquet('${summaryFile}') p
      LEFT JOIN (
        SELECT symbol,
               COUNT(*) FILTER (WHERE all_ohlcv_dates_present) AS scan_count_no_gaps,
               COUNT(*)                                         AS scan_count
        FROM read_parquet('${scansFile}') GROUP BY symbol
      ) s ON p.symbol = s.symbol
      ORDER BY p.symbol
    `);
  }

  if (!pre && post) {
    // Post-only — same query against postPath
    const summaryFile = parquetOverride?.postSummary ?? postPath(post, 'ohlcv_prop_days_present_df');
    const scansFile   = parquetOverride?.postScans   ?? postPath(post, 'ohlcv_present_by_scan_df');
    // ... identical SQL substituting postPath files
  }

  // Combined — FULL OUTER JOIN on symbol for summary, UNION ALL for scans
  const preSummary  = parquetOverride?.preSummary  ?? prePath(pre!, 'ohlcv_prop_days_present_df');
  const postSummary = parquetOverride?.postSummary ?? postPath(post!, 'ohlcv_prop_days_present_df');
  const preScans    = parquetOverride?.preScans    ?? prePath(pre!, 'ohlcv_present_by_scan_df');
  const postScans   = parquetOverride?.postScans   ?? postPath(post!, 'ohlcv_present_by_scan_df');
  return query<SymbolSummaryRow>(`
    WITH prop AS (
      SELECT COALESCE(a.symbol, b.symbol) AS symbol,
             (COALESCE(a.count,0) + COALESCE(b.count,0))::int AS total_dates,
             (COALESCE(a.sum,0)   + COALESCE(b.sum,0))::int   AS dates_present,
             (COALESCE(a.sum,0)+COALESCE(b.sum,0))::double /
               NULLIF((COALESCE(a.count,0)+COALESCE(b.count,0))::double,0) AS coverage_rate
      FROM read_parquet('${preSummary}') a
      FULL OUTER JOIN read_parquet('${postSummary}') b ON a.symbol = b.symbol
    ),
    scans AS (
      SELECT symbol,
             COUNT(DISTINCT end_date)                                    AS scan_count,
             COUNT(DISTINCT end_date) FILTER (WHERE all_ohlcv_dates_present) AS scan_count_no_gaps
      FROM (
        SELECT symbol, end_date, all_ohlcv_dates_present FROM read_parquet('${preScans}')
        UNION ALL
        SELECT symbol, end_date, all_ohlcv_dates_present FROM read_parquet('${postScans}')
      ) x GROUP BY symbol
    )
    SELECT p.symbol, p.total_dates, p.dates_present, p.coverage_rate,
           (p.coverage_rate = 1.0)          AS all_ohlcv_dates_present,
           COALESCE(s.scan_count,0)::int         AS scan_count,
           COALESCE(s.scan_count_no_gaps,0)::int AS scan_count_no_gaps
    FROM prop p LEFT JOIN scans s ON p.symbol = s.symbol ORDER BY p.symbol
  `);
}
```

### `gapStats.ts`

Gaps-and-islands SQL pattern on `ohlcv_present_by_date_df`. Only symbols with at least one missing day appear in the result. Combined: UNION ALL + GROUP BY MAX(ohlcv_present) to deduplicate dates before running the islands logic.

```typescript
import { query, prePath, postPath } from '../db';
import type { WindowConfig, GapStatsRow } from '@shared/types';

export async function queryGapStats(
  config: WindowConfig,
  parquetOverride?: { pre?: string; post?: string }
): Promise<GapStatsRow[]> {
  // Build a source CTE: single file or UNION ALL + deduplicate
  const sourceSQL = buildDateSourceSQL(config, parquetOverride, 'ohlcv_present_by_date_df');
  return query<GapStatsRow>(`
    WITH src AS (${sourceSQL}),
    gaps AS (
      SELECT symbol,
             ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY date) -
             ROW_NUMBER() OVER (PARTITION BY symbol, ohlcv_present ORDER BY date) AS island_id
      FROM src WHERE NOT ohlcv_present
    ),
    run_lengths AS (
      SELECT symbol, COUNT(*) AS run_length FROM gaps GROUP BY symbol, island_id
    )
    SELECT symbol,
           MAX(run_length)::int    AS longest_gap,
           COUNT(*)::int           AS n_gaps,
           AVG(run_length)::double AS mean_gap_length
    FROM run_lengths GROUP BY symbol ORDER BY symbol
  `);
}
```

### `presenceData.ts`

Combined: UNION ALL the two date tables then GROUP BY MAX(ohlcv_present) so a date present in either window counts as present.

```typescript
export async function queryPresenceData(
  config: WindowConfig,
  symbols: string[],
  parquetOverride?: { pre?: string; post?: string }
): Promise<PresenceRow[]> {
  const inList = symbols.map(s => `'${s}'`).join(', ');
  const sourceSQL = buildDateSourceSQL(config, parquetOverride, 'ohlcv_present_by_date_df',
    `symbol IN (${inList})`);
  return query<PresenceRow>(`
    WITH src AS (${sourceSQL})
    SELECT symbol, date::varchar AS date, ohlcv_present
    FROM src ORDER BY symbol, date
  `);
}
```

### `scanIntervals.ts`, `outsideWindow.ts`, `yearMonthCoverage.ts`

Follow the same UNION ALL pattern for combined configs. `scanIntervals` passes `symbols = null` to fetch all (Plot I full scatter). `yearMonthCoverage` aggregates by year_month after deduplication.

### `categories.ts`

Unchanged — reads `symbol_categories.csv`, not a parquet file.

```typescript
import { query, categoriesPath } from '../db';
import type { SymbolCategory } from '@shared/types';

export async function queryCategories(): Promise<SymbolCategory[]> {
  return query<SymbolCategory>(
    `SELECT symbol, category FROM read_csv('${categoriesPath}', header=true)`
  );
}
```

### `categories.ts`

```typescript
import { query, categoriesPath } from '../db';
import type { SymbolCategory } from '@shared/types';

export async function queryCategories(): Promise<SymbolCategory[]> {
  return query<SymbolCategory>(
    `SELECT symbol, category FROM read_csv('${categoriesPath}', header=true)`
  );
}
```

---

## 6. Routes — `server/src/routes/`

All windowed routes share a common validation helper `parseWindowConfig` defined in `parseWindowConfig.ts`. The `parseSymbols` helper is defined once in `presence.ts` and imported where needed.

### `parseWindowConfig.ts`

```typescript
import type { ParsedQs } from 'qs';
import { PRE_OFFSETS, POST_OFFSETS, type WindowConfig, type PreOffset, type PostOffset } from '@shared/types';

export function parseWindowConfig(q: ParsedQs): WindowConfig | null {
  const preRaw  = typeof q.pre  === 'string' ? q.pre  : null;
  const postRaw = typeof q.post === 'string' ? q.post : null;
  const pre  = preRaw  && preRaw  !== 'null' ? preRaw  as PreOffset  : null;
  const post = postRaw && postRaw !== 'null' ? postRaw as PostOffset : null;
  if (pre  !== null && !PRE_OFFSETS.includes(pre))   return null;
  if (post !== null && !POST_OFFSETS.includes(post)) return null;
  if (pre === null && post === null) return null;  // at-least-one required
  return { pre, post };
}
```

### `coverage.ts`

```typescript
import { Router } from 'express';
import { cached } from '../cache';
import { querySymbolSummary } from '../queries/symbolSummary';
import { queryYearMonthCoverage } from '../queries/yearMonthCoverage';
import { windowConfigKey } from '@shared/types';
import { parseWindowConfig } from './parseWindowConfig';

export const coverageRouter = Router();

coverageRouter.get('/symbol-summary', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) { res.status(400).json({ error: 'invalid window config' }); return; }
    const data = await cached(`symbol-summary:${windowConfigKey(config)}`,
      () => querySymbolSummary(config));
    res.json(data);
  } catch (err) { next(err); }
});

coverageRouter.get('/year-month-coverage', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) { res.status(400).json({ error: 'invalid window config' }); return; }
    const data = await cached(`ym-coverage:${windowConfigKey(config)}`,
      () => queryYearMonthCoverage(config));
    res.json(data);
  } catch (err) { next(err); }
});
```

### `gaps.ts`

```typescript
import { Router } from 'express';
import { cached } from '../cache';
import { queryGapStats } from '../queries/gapStats';
import { windowConfigKey } from '@shared/types';
import { parseWindowConfig } from './parseWindowConfig';

export const gapsRouter = Router();

gapsRouter.get('/gap-stats', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) { res.status(400).json({ error: 'invalid window config' }); return; }
    const data = await cached(`gap-stats:${windowConfigKey(config)}`,
      () => queryGapStats(config));
    res.json(data);
  } catch (err) { next(err); }
});
```

### `presence.ts`

```typescript
import { Router } from 'express';
import { queryPresenceData } from '../queries/presenceData';
import { queryScanIntervals } from '../queries/scanIntervals';
import { queryOutsideWindow } from '../queries/outsideWindow';
import { parseWindowConfig } from './parseWindowConfig';

export const presenceRouter = Router();

// Allowlist guards against SQL injection: only letters, digits, hyphen, dot (covers BRK.B etc.)
const TICKER_RE = /^[a-z0-9.\-]+$/;
export function parseSymbols(raw: unknown): string[] | null {
  if (!Array.isArray(raw) && typeof raw !== 'string') return null;
  const candidates = (Array.isArray(raw) ? raw.join(',') : raw)
    .split(',').map((s: string) => s.trim().toLowerCase()).filter(Boolean);
  const valid = candidates.filter((s: string) => TICKER_RE.test(s));
  return valid.length ? valid : null;
}

presenceRouter.post('/presence', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) { res.status(400).json({ error: 'invalid window config' }); return; }
    const syms = parseSymbols((req.body as { symbols?: unknown }).symbols);
    if (!syms?.length) { res.status(400).json({ error: 'symbols required' }); return; }
    res.json(await queryPresenceData(config, syms));
  } catch (err) { next(err); }
});

presenceRouter.post('/scan-intervals', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) { res.status(400).json({ error: 'invalid window config' }); return; }
    const body = req.body as { symbols?: unknown };
    const syms = body.symbols !== undefined ? parseSymbols(body.symbols) : null;
    if (body.symbols !== undefined && !syms?.length)
      { res.status(400).json({ error: 'invalid symbols' }); return; }
    res.json(await queryScanIntervals(config, syms));
  } catch (err) { next(err); }
});

presenceRouter.post('/outside-window', async (req, res, next) => {
  try {
    const config = parseWindowConfig(req.query);
    if (!config) { res.status(400).json({ error: 'invalid window config' }); return; }
    const body = req.body as { symbols?: unknown };
    const syms = body.symbols !== undefined ? parseSymbols(body.symbols) : null;
    if (body.symbols !== undefined && !syms?.length)
      { res.status(400).json({ error: 'invalid symbols' }); return; }
    res.json(await queryOutsideWindow(config, syms));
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

---

## 7. Express Entry Point — `server/src/index.ts`

`app` is exported separately from `listen()` so supertest tests can import the app without binding a port.

```typescript
import express from 'express';
import { resolve } from 'path';
import { coverageRouter } from './routes/coverage';
import { gapsRouter } from './routes/gaps';
import { presenceRouter } from './routes/presence';
import { categoriesRouter } from './routes/categories';

export const app = express();

app.use('/api', coverageRouter);
app.use('/api', gapsRouter);
app.use('/api', presenceRouter);
app.use('/api', categoriesRouter);

// Global JSON error handler — ensures all 5xx responses are JSON, not HTML
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: err.message ?? 'internal server error' });
});

// In production: serve the built React app from this same process
if (process.env.NODE_ENV === 'production') {
  const distPath = resolve(__dirname, '../../client/dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => res.sendFile(resolve(distPath, 'index.html')));
}

// Only bind the port when run directly (not imported by tests)
if (require.main === module) {
  app.listen(3001, () => console.log('Coverage Explorer backend on :3001'));
}
```

---

## 8. Testing

### Vitest configuration

```typescript
// server/vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
```

### Layer 1 — SQL query tests (`server/tests/queries/`)

Each test file imports the query function and passes a `parquetOverride` pointing to a committed fixture file. No network, no running server.

```typescript
// server/tests/queries/gapStats.test.ts
import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { queryGapStats } from '../../src/queries/gapStats';

const FIXTURE = resolve(__dirname, '../fixtures/tiny_24w_presence.parquet');

describe('queryGapStats', () => {
  it('returns no row for a fully-covered symbol', async () => {
    const rows = await queryGapStats('24w', FIXTURE);
    // spy has 100% coverage in the fixture → not in gap-stats output
    expect(rows.find(r => r.symbol === 'spy')).toBeUndefined();
  });

  it('computes a known two-run gap sequence correctly', async () => {
    // fixture contains 'tst' with a 5-day gap then a 2-day gap
    const rows = await queryGapStats('24w', FIXTURE);
    const tst = rows.find(r => r.symbol === 'tst')!;
    expect(tst.longest_gap).toBe(5);
    expect(tst.n_gaps).toBe(2);
    expect(tst.mean_gap_length).toBeCloseTo(3.5);
  });

  it('correctly identifies zero-coverage symbol as one large gap', async () => {
    // nugt has dates_present = 0 in the fixture
    const rows = await queryGapStats('24w', FIXTURE);
    const nugt = rows.find(r => r.symbol === 'nugt')!;
    expect(nugt.n_gaps).toBe(1);
    expect(nugt.longest_gap).toBeGreaterThan(0);
  });
});
```

**What to test per query file:**
- `symbolSummary`: `coverage_rate` equals `dates_present / total_dates`; `scan_count` matches the count of intervals for that symbol; symbols with zero coverage appear with `dates_present = 0`
- `gapStats`: fully-covered symbols absent; consecutive missing days form one run not N; zero-coverage symbols appear as a single large run
- `presenceData`: symbol filter works; result ordered by symbol then date; `date` and `end_date` are strings, not Date objects
- `yearMonthCoverage`: months with no data are absent from the result; `coverage_rate` is between 0 and 1

### Fixture generation — `server/tests/fixtures/generate.ts`

Run once to create committed test fixtures. Regenerate only when the parquet schema changes.

```typescript
// npx tsx server/tests/fixtures/generate.ts
import { Database } from '@duckdb/node-api';
import { resolve } from 'path';

const OUTPUT_DIR = resolve(__dirname, '.');
const REAL_DIR   = resolve(__dirname, '../../../../ohlcv_gaps_by_scan/output/24w');

async function main() {
  const db = await Database.create(':memory:');
  const conn = await db.connect();

  // Real symbols: spy (full), qqq (near-full), nugt (zero), osg (gap in middle)
  // Plus a synthetic 'tst' row sequence with a known 5-day and 2-day gap
  // for deterministic gap-stats assertions.
  const symbols = `('spy','qqq','nugt','osg','arct')`;

  await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${REAL_DIR}/ohlcv_present_by_date_df.parquet')
      WHERE symbol IN ${symbols}
    ) TO '${OUTPUT_DIR}/tiny_24w_presence.parquet' (FORMAT PARQUET)
  `);

  await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${REAL_DIR}/ohlcv_prop_days_present_df.parquet')
      WHERE symbol IN ${symbols}
    ) TO '${OUTPUT_DIR}/tiny_24w_summary.parquet' (FORMAT PARQUET)
  `);

  await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${REAL_DIR}/ohlcv_present_by_scan_df.parquet')
      WHERE symbol IN ${symbols}
    ) TO '${OUTPUT_DIR}/tiny_24w_scans.parquet' (FORMAT PARQUET)
  `);

  await conn.close();
  console.log('Fixtures written to', OUTPUT_DIR);
}

main();
```

Commit the `.parquet` files. The `generate.ts` script is for maintenance, not for CI.

### Layer 2 — HTTP route tests (`server/tests/routes/`)

Import `app` from `index.ts` and use `supertest`. These tests use the **real parquet files** in `ohlcv_gaps_by_scan/output/` — they are integration tests, not unit tests.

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
    expect(typeof row.scan_count).toBe('number');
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

describe('POST /api/scan-intervals', () => {
  it('returns data for all symbols when symbols param is omitted', async () => {
    const res = await request(app)
      .post('/api/scan-intervals?pre=1w&post=null')
      .send({});
    expect(res.status).toBe(200);
    const syms = new Set((res.body as any[]).map(r => r.symbol));
    expect(syms.size).toBeGreaterThan(100);
  });
});
```

**CI note:** Route tests require `ohlcv_gaps_by_scan/output/` to be present (specifically `offset_-1w/` and `offset_1d/` for combined tests). If running in a CI environment without the real data, substitute a test-only Express app that overrides `prePath`/`postPath` to return fixture paths from `server/tests/fixtures/`.
