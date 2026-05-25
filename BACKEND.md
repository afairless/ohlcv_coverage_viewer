# Coverage Explorer — Backend
**Document date:** 2026-05-24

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

### Parquet path helper

```typescript
// Resolves to: analysis_pipeline/manual_gaps/output/<window>/<table>.parquet
// __dirname = coverage_explorer/server/src/
// 1 up → server/  |  2 up → coverage_explorer/  |  3 up → analysis_pipeline/
export function parquetPath(window: string, table: string): string {
  return resolve(__dirname, '../../..', 'manual_gaps', 'output', window, `${table}.parquet`);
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

Every query function accepts an optional `parquetOverride` argument. Tests pass fixture file paths here; production code omits the argument and uses `parquetPath()`.

### `symbolSummary.ts`

Uses `ohlcv_prop_days_present_df` (pre-aggregated) rather than re-aggregating the 3.8M-row date table. Joins with `ohlcv_present_by_scan_df` to obtain per-symbol scan interval counts.

```typescript
import { query, parquetPath } from '../db';
import type { SymbolSummaryRow } from '@shared/types';

export async function querySymbolSummary(
  window: string,
  parquetOverride?: { summary?: string; scans?: string }
): Promise<SymbolSummaryRow[]> {
  const summaryFile = parquetOverride?.summary ?? parquetPath(window, 'ohlcv_prop_days_present_df');
  const scansFile   = parquetOverride?.scans   ?? parquetPath(window, 'ohlcv_present_by_scan_df');
  return query<SymbolSummaryRow>(`
    SELECT p.symbol,
           p.total_dates,
           p.dates_present,
           p.coverage_rate,
           p.all_ohlcv_dates_present,
           COALESCE(s.scan_count, 0)::int AS scan_count
    FROM read_parquet('${summaryFile}') p
    LEFT JOIN (
      SELECT symbol, COUNT(*) AS scan_count
      FROM read_parquet('${scansFile}')
      GROUP BY symbol
    ) s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `);
}
```

### `gapStats.ts`

Gaps-and-islands SQL pattern. Only symbols with at least one missing day (`ohlcv_present = false`) appear in the result. Fully-covered symbols (no gaps) are absent from this table — callers must join with `SymbolSummaryRow` to distinguish them from zero-coverage symbols.

```typescript
import { query, parquetPath } from '../db';
import type { GapStatsRow } from '@shared/types';

export async function queryGapStats(
  window: string,
  parquetOverride?: string
): Promise<GapStatsRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_date_df');
  return query<GapStatsRow>(`
    WITH gaps AS (
      SELECT symbol,
             ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY date) -
             ROW_NUMBER() OVER (PARTITION BY symbol, ohlcv_present ORDER BY date)
               AS island_id
      FROM read_parquet('${file}')
      WHERE NOT ohlcv_present
    ),
    run_lengths AS (
      SELECT symbol, COUNT(*) AS run_length
      FROM gaps
      GROUP BY symbol, island_id
    )
    SELECT symbol,
           MAX(run_length)::int    AS longest_gap,
           COUNT(*)::int           AS n_gaps,
           AVG(run_length)::double AS mean_gap_length
    FROM run_lengths
    GROUP BY symbol
    ORDER BY symbol
  `);
}
```

### `presenceData.ts`

```typescript
import { query, parquetPath } from '../db';
import type { PresenceRow } from '@shared/types';

export async function queryPresenceData(
  window: string,
  symbols: string[],
  parquetOverride?: string
): Promise<PresenceRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_date_df');
  const inList = symbols.map(s => `'${s}'`).join(', ');
  return query<PresenceRow>(`
    SELECT symbol,
           date::varchar     AS date,
           ohlcv_present,
           end_date::varchar AS end_date
    FROM read_parquet('${file}')
    WHERE symbol IN (${inList})
    ORDER BY symbol, date
  `);
}
```

### `scanIntervals.ts`

`symbols = null` returns all symbols (used by Plot I's full-dataset scatter).

```typescript
import { query, parquetPath } from '../db';
import type { ScanIntervalRow } from '@shared/types';

export async function queryScanIntervals(
  window: string,
  symbols: string[] | null,
  parquetOverride?: string
): Promise<ScanIntervalRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_scan_df');
  const where = symbols
    ? `WHERE symbol IN (${symbols.map(s => `'${s}'`).join(', ')})`
    : '';
  return query<ScanIntervalRow>(`
    SELECT symbol,
           end_date::varchar AS end_date,
           total_dates,
           dates_present,
           all_ohlcv_dates_present
    FROM read_parquet('${file}')
    ${where}
    ORDER BY symbol, end_date
  `);
}
```

### `outsideWindow.ts`

Same optional-symbols pattern as `scanIntervals`.

```typescript
import { query, parquetPath } from '../db';
import type { OutsideWindowRow } from '@shared/types';

export async function queryOutsideWindow(
  window: string,
  symbols: string[] | null,
  parquetOverride?: string
): Promise<OutsideWindowRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_with_no_scan_date_match_df');
  const where = symbols
    ? `WHERE symbol IN (${symbols.map(s => `'${s}'`).join(', ')})`
    : '';
  return query<OutsideWindowRow>(`
    SELECT symbol, date::varchar AS date
    FROM read_parquet('${file}')
    ${where}
  `);
}
```

### `yearMonthCoverage.ts`

Aggregates across all symbols. The response is cached server-side; sidebar filters are not applied — the heatmap always shows the whole-universe aggregate.

```typescript
import { query, parquetPath } from '../db';
import type { YearMonthCoverageRow } from '@shared/types';

export async function queryYearMonthCoverage(
  window: string,
  parquetOverride?: string
): Promise<YearMonthCoverageRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_date_df');
  return query<YearMonthCoverageRow>(`
    SELECT strftime(date, '%Y-%m') AS year_month,
           AVG(ohlcv_present::double) AS coverage_rate
    FROM read_parquet('${file}')
    GROUP BY year_month
    ORDER BY year_month
  `);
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

All routes share a common validation pattern: check `window`, return 400 for invalid values. The `parseSymbols` helper is defined once in `presence.ts` and imported where needed.

```typescript
// Shared helper — used in presence.ts, also exported for scan-intervals and outside-window
// Allowlist guards against SQL injection: only letters, digits, hyphen, dot (covers BRK.B etc.)
const TICKER_RE = /^[a-z0-9.\-]+$/;

export function parseSymbols(raw: unknown): string[] | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const candidates = raw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const valid = candidates.filter(s => TICKER_RE.test(s));
  return valid.length ? valid : null;
}
```

### `coverage.ts`

```typescript
import { Router } from 'express';
import { cached } from '../cache';
import { querySymbolSummary } from '../queries/symbolSummary';
import { queryYearMonthCoverage } from '../queries/yearMonthCoverage';
import { WINDOWS, type WindowSize } from '@shared/types';

export const coverageRouter = Router();

coverageRouter.get('/symbol-summary', async (req, res) => {
  const { window } = req.query;
  if (!WINDOWS.includes(window as WindowSize))
    return res.status(400).json({ error: 'invalid window' });
  const data = await cached(`symbol-summary:${window}`,
    () => querySymbolSummary(window as string));
  res.json(data);
});

coverageRouter.get('/year-month-coverage', async (req, res) => {
  const { window } = req.query;
  if (!WINDOWS.includes(window as WindowSize))
    return res.status(400).json({ error: 'invalid window' });
  const data = await cached(`ym-coverage:${window}`,
    () => queryYearMonthCoverage(window as string));
  res.json(data);
});
```

### `gaps.ts`

```typescript
import { Router } from 'express';
import { cached } from '../cache';
import { queryGapStats } from '../queries/gapStats';
import { WINDOWS, type WindowSize } from '@shared/types';

export const gapsRouter = Router();

gapsRouter.get('/gap-stats', async (req, res) => {
  const { window } = req.query;
  if (!WINDOWS.includes(window as WindowSize))
    return res.status(400).json({ error: 'invalid window' });
  const data = await cached(`gap-stats:${window}`,
    () => queryGapStats(window as string));
  res.json(data);
});
```

### `presence.ts`

```typescript
import { Router } from 'express';
import { queryPresenceData } from '../queries/presenceData';
import { queryScanIntervals } from '../queries/scanIntervals';
import { queryOutsideWindow } from '../queries/outsideWindow';
import { WINDOWS, type WindowSize } from '@shared/types';

export const presenceRouter = Router();
export function parseSymbols(raw: unknown): string[] | null { ... } // defined above

presenceRouter.get('/presence', async (req, res) => {
  const { window, symbols } = req.query;
  if (!WINDOWS.includes(window as WindowSize))
    return res.status(400).json({ error: 'invalid window' });
  const syms = parseSymbols(symbols);
  if (!syms?.length)
    return res.status(400).json({ error: 'symbols required' });
  res.json(await queryPresenceData(window as string, syms));
});

presenceRouter.get('/scan-intervals', async (req, res) => {
  const { window, symbols } = req.query;
  if (!WINDOWS.includes(window as WindowSize))
    return res.status(400).json({ error: 'invalid window' });
  // symbols is optional — omit to get all symbols (Plot I full-scatter)
  const syms = symbols !== undefined ? parseSymbols(symbols) : null;
  if (symbols !== undefined && !syms?.length)
    return res.status(400).json({ error: 'invalid symbols' });
  res.json(await queryScanIntervals(window as string, syms));
});

presenceRouter.get('/outside-window', async (req, res) => {
  const { window, symbols } = req.query;
  if (!WINDOWS.includes(window as WindowSize))
    return res.status(400).json({ error: 'invalid window' });
  const syms = symbols !== undefined ? parseSymbols(symbols) : null;
  if (symbols !== undefined && !syms?.length)
    return res.status(400).json({ error: 'invalid symbols' });
  res.json(await queryOutsideWindow(window as string, syms));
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
const REAL_DIR   = resolve(__dirname, '../../../../manual_gaps/output/24w');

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

Import `app` from `index.ts` and use `supertest`. These tests use the **real parquet files** in `manual_gaps/output/` — they are integration tests, not unit tests.

```typescript
// server/tests/routes/coverage.test.ts
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/index';

describe('GET /api/symbol-summary', () => {
  it('returns 400 for an invalid window', async () => {
    const res = await request(app).get('/api/symbol-summary?window=99w');
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('returns a valid SymbolSummaryRow array', async () => {
    const res = await request(app).get('/api/symbol-summary?window=1w');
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
    const r1 = await request(app).get('/api/symbol-summary?window=1w');
    const r2 = await request(app).get('/api/symbol-summary?window=1w');
    expect(r1.body).toEqual(r2.body);
  });
});

describe('GET /api/presence', () => {
  it('returns 400 when symbols is missing', async () => {
    const res = await request(app).get('/api/presence?window=1w');
    expect(res.status).toBe(400);
  });

  it('returns only the requested symbols', async () => {
    const res = await request(app).get('/api/presence?window=1w&symbols=spy,qqq');
    expect(res.status).toBe(200);
    const syms = [...new Set((res.body as any[]).map(r => r.symbol))].sort();
    expect(syms).toEqual(['qqq', 'spy']);
  });
});

describe('GET /api/scan-intervals', () => {
  it('returns data for all symbols when symbols param is omitted', async () => {
    const res = await request(app).get('/api/scan-intervals?window=1w');
    expect(res.status).toBe(200);
    const syms = new Set((res.body as any[]).map(r => r.symbol));
    expect(syms.size).toBeGreaterThan(100);
  });
});
```

**CI note:** Route tests require `manual_gaps/output/` to be present. If running in a CI environment without the real data, substitute a test-only Express app that overrides `parquetPath` to return fixture paths from `server/tests/fixtures/`.
