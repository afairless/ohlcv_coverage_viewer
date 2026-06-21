# Logging System — Implementation Plan

**Document date:** 2026-06-21  
**Status:** Draft

## 1. Motivation

The Coverage Explorer is a local development tool that reads parquet files (775K–3.8M rows per offset) on the server and renders interactive Plotly plots on the client. During development and debugging, several classes of problems are hard to diagnose because the current error handling is too sparse:

- **Silent 400s**: `parseConfigMiddleware` returns `{ error: "invalid window config" }` with no server-side trace.
- **Context-free exception logging**: The global error handler logs `err.stack` but discards the route, query parameters, dataset, and window config that triggered it.
- **Invisible graceful degradation**: Every query function silently returns `[]` when `existsSync` fails on a parquet file. The app keeps working (good), but developers have no way to know a file was missing.
- **No performance visibility**: Large queries (symbol-events: 278K rows, presence: up to 3.8M rows) have no timing information. Regressions go unnoticed until users feel UI lag.
- **No client-side error visibility**: API failures on the frontend are swallowed by TanStack Query's error state; the browser console stays clean even when requests are failing.

The goal is not full production observability but **actionable debugging information** when something goes wrong — with zero overhead when things are working.

## 2. Design Principles

1. **Minimal to zero overhead when things are working.** Logs should be compact (single line per request) and the code path should be fast (no serialisation of large objects).
2. **Everything goes to stdout/stderr.** No file rotation, no external sinks. This is a local tool; the developer controls output via shell piping if needed.
3. **Use `console.log`/`console.warn`/`console.error` directly.** No logging library dependency. The app currently has no third-party logger, and adding one (`pino`, `winston`) is overkill for a single-user local tool.
4. **Structured as key=value pairs** in a single line for easy `grep`-ability: `[level] component key1=val1 key2=val2`
5. **Log what matters for debugging** — not every variable value, but the identity and outcome of each operation.

## 3. Plan Overview

| # | Component | What to implement | File(s) |
|---|-----------|-------------------|---------|
| 1 | Request logger middleware | Log every API request: method, path, params, status, duration | `server/src/middleware/requestLogger.ts` |
| 2 | Context-rich global error handler | Attach route, query, dataset to error logs | `server/src/index.ts` |
| 3 | Query-level helper (timedQuery) | Time DuckDB calls, log parquet misses | `server/src/db.ts` |
| 4 | Startup summary | Log data source, dataset, window discovery | `server/src/startupSource.ts`, `server/src/index.ts` |
| 5 | Cache logger | Log cache hits and misses at debug level | `server/src/cache.ts` |
| 6 | Client-side API error helper | Log failed requests to browser console | `client/src/api/client.ts` |
| 7 | Helper functions | Reusable log formatting with consistent key=value | `server/src/logger.ts` |

## 4. Detailed Specification

### 4.1 Log Helper — `server/src/logger.ts`

A minimal module that provides consistent log formatting. No library, no singleton — just functions that format a single line.

```typescript
// server/src/logger.ts

export type LogLevel = "info" | "warn" | "error" | "debug";

// Map of log levels to their enabled state.
// The default enables everything. Set LOG_LEVEL=warn to suppress info/debug.
const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function currentLevel(): number {
  const raw = (process.env["LOG_LEVEL"] ?? "debug").toLowerCase();
  const env = raw as LogLevel;
  return LOG_LEVELS[env] ?? 0;
}

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVELS[level] >= currentLevel();
}

/**
 * Format key=value pairs into a space-separated string.
 * Values are quoted only when they contain spaces or special characters.
 */
function fmt(kv: Record<string, unknown>): string {
  return Object.entries(kv)
    .map(([k, v]) => {
      const s = v === null ? "null" : v === undefined ? "" : String(v);
      return /[\s"\\=]/.test(s) ? `${k}="${s}"` : `${k}=${s}`;
    })
    .join(" ");
}

/**
 * Log at the given level with a component tag and key=value pairs.
 *
 * Examples:
 *   log("info", "startup", { source: "real", dataset: "scans_2025" })
 *   → "[info] startup source=real dataset=scans_2025"
 *
 *   log("error", "query", { fn: "queryGapStats", file: "/path/to/x.parquet", err: "file not found" })
 *   → "[error] query fn=queryGapStats file=/path/to/x.parquet err="file not found""
 */
export function log(
  level: LogLevel,
  component: string,
  kv: Record<string, unknown>,
): void {
  if (!shouldLog(level)) return;

  // Use the correct console method for each level.
  // This ensures colorisation and proper stack-trace capture for errors.
  const line = `[${level}] ${component} ${fmt(kv)}`;
  switch (level) {
    case "error":
      console.error(line);
      break;
    case "warn":
      console.warn(line);
      break;
    case "debug":
    case "info":
    default:
      console.log(line);
      break;
  }
}

/**
 * Convenience for logging a duration in milliseconds.
 * Returns a timed handler that you call after the operation completes.
 *
 * Usage:
 *   const done = logTimer("info", "query", { fn: "querySymbolSummary" })
 *   const result = await runQuery()
 *   done({ rows: result.length })
 *
 * Output: "[info] query fn=querySymbolSummary duration=342ms rows=7167"
 */
export function logTimer(
  level: LogLevel,
  component: string,
  kv: Record<string, unknown>,
): (extra?: Record<string, unknown>) => void {
  if (!shouldLog(level)) return () => {};
  const start = Date.now();
  return (extra?: Record<string, unknown>) => {
    const elapsed = Date.now() - start;
    log(level, component, { ...kv, ...extra, duration: `${elapsed}ms` });
  };
}
```

**Design rationale:**

- No external dependency — pure TypeScript.
- `LOG_LEVEL` env var controls verbosity; defaults to `debug` (everything).
- `logTimer` uses a closure to capture a timestamp and log on completion — avoids passing a `start` value through the call chain.
- `fmt` quotes values that contain spaces or special characters, so output is parseable by simple `awk`/`grep` scripts.
- `shouldLog` is evaluated lazily inside each call, so there is no module-init overhead.

### 4.2 Request Logger Middleware — `server/src/middleware/requestLogger.ts`

A per-request middleware that logs every API call. Must be registered **before** all routes (including the static error handler) to capture status codes and durations.

```typescript
// server/src/middleware/requestLogger.ts

import type { Request, Response, NextFunction } from "express";
import { log } from "../logger";

export function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // Skip health-check noise
  if (req.path === "/api/health") {
    next();
    return;
  }

  const start = Date.now();

  // Capture the response finish event — fires after headers are sent and
  // the status code is final.
  res.on("finish", () => {
    const elapsed = Date.now() - start;
    const kv: Record<string, unknown> = {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration: `${elapsed}ms`,
    };

    // Attach window config and dataset if present (set by parseConfigMiddleware)
    const windowConfig = (req as any).windowConfig;
    if (windowConfig) {
      kv.pre = windowConfig.pre ?? "null";
      kv.post = windowConfig.post ?? "null";
    }
    const dataset = (req as any).parsedDataset;
    if (dataset) kv.dataset = dataset;

    // Attach symbol count for POST endpoints that carry symbol lists
    if (req.method === "POST" && typeof req.body === "object" && req.body) {
      const syms = (req.body as Record<string, unknown>).symbols;
      if (Array.isArray(syms)) kv.n_symbols = syms.length;
    }

    // Choose log level based on status code
    const level =
      res.statusCode >= 500 ? "error" :
      res.statusCode >= 400 ? "warn" :
      "info";

    log(level, "request", kv);
  });

  next();
}
```

**Registration in `server/src/index.ts`:**

Register the middleware **after** `express.json()` (so POST bodies are parsed for symbol count logging) but **before** all route handlers. Use `app.use()` at app level (not scoped under `/api`) to capture all requests including production static-file errors.

```typescript
// After express.json(), before any route handlers
import { requestLogger } from "./middleware/requestLogger";
app.use(requestLogger);
```

**Example output:**

```
[info] request method=GET path=/api/symbol-summary status=200 duration=1234ms pre=24w post=null dataset=scans_2025
[warn] request method=GET path=/api/symbol-summary status=400 duration=2ms pre=bogus post=null
[info] request method=POST path=/api/presence status=200 duration=567ms pre=1w post=1d n_symbols=150
```

### 4.3 Context-Rich Global Error Handler — `server/src/index.ts`

The existing handler logs `err.stack` but doesn't include the request context. The improved version reads from `req` and adds it to the log message.

**Current (index.ts line 65–74):**

```typescript
app.use((err, _req, res, _next) => {
  console.error(err.stack ?? err);
  const msg = process.env.NODE_ENV === "production"
    ? "internal server error"
    : (err.message ?? "internal server error");
  res.status(500).json({ error: msg });
});
```

**Improved:**

```typescript
app.use((err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const kv: Record<string, unknown> = {
    method: req.method,
    path: req.path,
    err: err.message ?? String(err),
  };
  const windowConfig = (req as any).windowConfig;
  if (windowConfig) { kv.pre = windowConfig.pre ?? "null"; kv.post = windowConfig.post ?? "null"; }
  const dataset = (req as any).parsedDataset;
  if (dataset) kv.dataset = dataset;

  // Log the context and the full stack trace on the next line
  log("error", "unhandled", kv);
  if (err.stack) console.error(err.stack);

  const msg = process.env.NODE_ENV === "production"
    ? "internal server error"
    : (err.message ?? "internal server error");
  res.status(500).json({ error: msg });
});
```

This ensures that if a DuckDB SQL parse error or a corrupt parquet file causes a crash, the log includes which route and config triggered it — not just a bare stack trace.

### 4.4 Query-Level Timed Helper — `server/src/db.ts`

The existing `query()` function is a generic SQL runner. Add a `timedQuery()` wrapper that logs execution time, row count, and the table being read. Also log when parquet files are missing (the silent `existsSync` guards).

**Add to `server/src/db.ts`:**

```typescript
import { log, logTimer } from "./logger";

/**
 * Like query(), but logs the query duration and row count.
 * Use for large queries that scan parquet files.
 *
 * When the query throws, the error and duration are logged before re-throwing,
 * so the global error handler has the full context.
 */
export async function timedQuery<T>(
  sql: string,
  label: string,
): Promise<T[]> {
  const done = logTimer("info", "query", { label });
  try {
    const rows = await query<T>(sql);
    done({ rows: (rows as any[]).length });
    return rows;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    done({ rows: 0, err: msg });
    throw err;
  }
}
```

**Replace `query` calls in query files with `timedQuery`:**

For each `query<T>(...)` call in `server/src/queries/*.ts`, replace with `timedQuery<T>(..., 'queryFunctionName')`.

Example in `symbolSummary.ts`:

```typescript
// Before:
return query<SymbolSummaryRow>(`SELECT ...`);
// After:
return timedQuery<SymbolSummaryRow>(`SELECT ...`, "symbolSummary.singleFile");
```

**Log missing parquet files in query functions:**

In each query file's dispatch logic, add a `debug`-level log when `existsSync` returns false:

```typescript
if (!existsSync(file)) {
  log("debug", "parquet", { file, status: "missing", fn: "queryGapStats" });
  return [];
}
```

These are `debug` level so they're suppressed when `LOG_LEVEL=warn` or higher.

### 4.5 Startup Summary — `server/src/startupSource.ts` + `server/src/index.ts`

The startup flow currently emits one line: `Coverage Explorer backend on 127.0.0.1:3001`. Add detailed startup logs so a developer can see at a glance what the server loaded.

**In `server/src/startupSource.ts`, at the end of `compute()`:**

```typescript
import { log } from "./logger";

function compute(): void {
  // ... existing multi-dataset / demo / none logic ...

  // Log the result
  switch (_activeSource) {
    case "real":
      log("info", "startup", { source: "real", dataset: basename(_activeDir!), dir: _activeDir });
      break;
    case "demo":
      log("info", "startup", { source: "demo", dir: demoDir });
      break;
    case "none":
      log("warn", "startup", { source: "none", note: "No data source available" });
      break;
  }
}
```

**In `server/src/index.ts`, after listening:**

```typescript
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

### 4.6 Cache Logger — `server/src/cache.ts`

Add logging to the `cached()` function so developers can observe cache behavior per-key.

```typescript
import { log } from "./logger";

export async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== undefined) {
    log("debug", "cache", { key, event: "hit" });
    return hit;
  }

  // Coalesce concurrent misses for the same key
  const existing = pending.get(key) as Promise<T> | undefined;
  if (existing) {
    log("debug", "cache", { key, event: "coalesce" });
    return existing;
  }

  log("debug", "cache", { key, event: "miss" });

  const promise = fn()
    .then((result) => {
      cache.set(key, result);
      pending.delete(key);
      log("debug", "cache", { key, event: "stored" });
      return result;
    })
    .catch((err) => {
      pending.delete(key);
      throw err;
    });

  pending.set(key, promise);
  return promise;
}
```

At `debug` level, this is invisible during normal operation. When `LOG_LEVEL=debug` (the default), it shows which cache keys miss on first access and hit on subsequent requests.

### 4.7 Client-Side API Error Helper — `client/src/api/client.ts`

The API client currently throws errors silently. Add `console.warn` output so browser devtools show failed requests.

```typescript
// client/src/api/client.ts

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) {
    console.warn(`API error: GET ${path} → ${res.status} ${res.statusText}`);
    throw new Error(`API ${res.status}: ${path}`);
  }
  return res.json() as Promise<T>;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const bodySize = JSON.stringify(body).length;
    console.warn(
      `API error: POST ${path} → ${res.status} ${res.statusText} (body=${bodySize}b)`,
    );
    throw new Error(`API ${res.status}: POST ${path}`);
  }
  return res.json() as Promise<T>;
}
```

> **ESLint note:** The client codebase enforces `no-console`. Add `// eslint-disable-next-line no-console` before each `console.warn` call, or add a one-time file-level exemption at the top of `client/src/api/client.ts`.

This adds visibility without changing the error flow — TanStack Query still catches the error and sets `isError`.

## 5. Implementation Checklist

### Step 1 — `server/src/logger.ts` (foundation)

- [ ] Write `log()` and `logTimer()` functions
- [ ] Expose `LogLevel`, `log`, `logTimer`
- [ ] Respect `LOG_LEVEL` env var (default `"debug"`)
- [ ] Write unit tests for:
  - `log` with various level/component/kv combos
  - `logTimer` completion logging
  - `LOG_LEVEL` filtering
- [ ] Verify output format in test assertions

### Step 2 — Request logger middleware

- [ ] Write `server/src/middleware/requestLogger.ts`
- [ ] Register in `server/src/index.ts` before all routes
- [ ] Verify smoke test passes (health check is skipped)
- [ ] Verify route tests produce log lines (capture stdout)
- [ ] Test that status code drives log level (500 → error, 400 → warn, 200 → info)

### Step 3 — Context-rich global error handler

- [ ] Update the `app.use` error handler in `index.ts`
- [ ] Include `req` context (method, path, windowConfig, dataset) in the log line
- [ ] Still emit the full stack trace via `console.error`
- [ ] Test: trigger an error and confirm context appears in the log

### Step 4a — `timedQuery()` foundation in db.ts

- [ ] Add `timedQuery<T>(sql, label)` function to `server/src/db.ts`
- [ ] Write unit tests: `timedQuery` returns same data as `query`; logs duration; logs error on SQL failure
- [ ] Verify existing `db.test.ts` tests still pass

### Step 4b — Migrate critical query files

- [ ] Replace `query<T>` → `timedQuery<T>` in `symbolSummary.ts` (3 calls: singleFile, combinedFiles)
- [ ] Replace `query<T>` → `timedQuery<T>` in `gapStats.ts` (2 calls: singleFile, combinedFiles)
- [ ] Add `log("debug", "parquet", { file, status: "missing", fn: ... })` for each `existsSync` miss in `symbolSummary.ts`
- [ ] Add `log("debug", "parquet", ...)` for each `existsSync` miss in `gapStats.ts`
- [ ] Verify symbol-summary and gap-stats query tests still pass

### Step 4c — Migrate remaining query files

- [ ] Replace `query<T>` → `timedQuery<T>` in:
  - `presenceData.ts` (4 calls: two schema paths × pre/combined)
  - `symbolEvents.ts` (2 calls: singleFile, combinedFiles)
  - `outsideWindow.ts` (2 calls: singleFile, combinedFiles)
  - `yearMonthCoverage.ts` (2 calls: singleFile, combinedFiles)
  - `categories.ts` (1 call)
- [ ] Add `log("debug", "parquet", ...)` for each `existsSync` miss in the files above
- [ ] Verify all query tests still pass with the logging wrapper

### Step 5 — Startup summary

- [ ] Add `log("info", "startup", ...)` to `startupSource.ts` `compute()`
- [ ] Add `log("info", "startup", ...)` to `index.ts` listen callback
- [ ] Manually verify output for each startup mode (real, demo, none)

### Step 6 — Cache logger

- [ ] Add `log("debug", "cache", ...)` calls to `cached()` in `cache.ts`
- [ ] Update `cache.test.ts` to assert log output is correct

### Step 7 — Client-side API error helper

- [ ] Add `console.warn` to `get()` and `postJson()` in `client/src/api/client.ts`
- [ ] Update `client/src/api/client.test.ts` to verify warn is called on errors

### Step 8 — Documentation

- [ ] Add log level docs to `AGENTS.md` (`LOG_LEVEL=warn` suppresses info/debug)
- [ ] Add log format examples to `BACKEND.md` § Logging section
- [ ] Update `server.config.json` schema if any logging config is added

## 6. Testing Strategy

### Layer 1 — Unit tests (existing pattern)

| File | What to test |
|------|-------------|
| `server/tests/logger.test.ts` | `log` filters by `LOG_LEVEL`; `logTimer` captures duration; `fmt` quotes correctly; edge cases: empty `kv`, null/undefined values, values containing `=`, empty component string |
| `server/tests/cache.test.ts` | Spy on `console.log` with `LOG_LEVEL=debug`; cache miss/hit/stored/coalesce lines contain key and event; no crash on cache miss |
| `server/tests/db.test.ts` | `timedQuery` returns same data as `query`; logs duration; logs error on throw |
| `server/tests/startupSource.test.ts` | `log("info", "startup", ...)` fires with correct source/dataset for real, demo, and none modes |
| `client/tests/api/client.test.ts` | `console.warn` is called on non-OK responses; use `vi.spyOn(console, 'warn')`; test with an MSW handler override returning 500, or by mocking `fetch` to reject |

### Layer 2 — Route tests (supertest)

Capture stdout in route tests and assert log lines are emitted:

```typescript
import { log } from '../../src/logger';

// In a test:
let output = '';
const spy = vi.spyOn(console, 'log').mockImplementation((msg) => { output += msg });

it('logs request on 400', async () => {
  const res = await request(app).get('/api/symbol-summary?pre=bogus&post=null');
  expect(res.status).toBe(400);
  expect(output).toContain('[warn] request');
  expect(output).toContain('status=400');
  expect(output).toContain('path=/api/symbol-summary');
});

afterEach(() => { spy.mockRestore(); });
```

> **Test output noise:** When the request logger middleware is active, ALL route tests that start Express will produce log lines for every request. To prevent noise in tests that don't assert log output, either:
>
> - Set `LOG_LEVEL=error` in the test's `beforeEach` to suppress info/warn lines, or
> - Use a global `vi.spyOn(console, 'log').mockImplementation(() => {})` in the test setup file, and selectively restore in tests that assert log output.

### Manual verification checklist

- Start server: verify startup log shows source, dataset, port
- Open app in browser: verify request log lines appear for each API call
- Set `LOG_LEVEL=warn` and restart: verify info/debug lines are suppressed
- Force an error (use wrong window offset via curl): verify error log with context
- Check browser devtools console: verify client-side `console.warn` on failed requests

## 7. Example Log Output (Real Usage)

```
[info] startup source=real dataset=scans_2025 dir=/home/.../scans_1781716464
[info] startup host=127.0.0.1 port=3001
[info] startup n_datasets=2 names=earnings_1781717073,scans_1781716464
[info] request method=GET path=/api/windows status=200 duration=1ms
[info] request method=POST path=/api/symbol-summary status=200 duration=342ms pre=24w post=null dataset=scans_2025
[info] query label=symbolSummary.singleFile rows=7167 duration=340ms
[debug] cache key=symbol-summary:scans_2025:pre=24w&post=null event=miss
[debug] cache key=symbol-summary:scans_2025:pre=24w&post=null event=stored
[info] request method=GET path=/api/symbol-summary status=200 duration=1ms pre=12w post=null dataset=scans_2025
[debug] cache key=symbol-summary:scans_2025:pre=12w&post=null event=hit
[warn] request method=GET path=/api/gap-stats status=400 duration=2ms pre=bogus post=null
[info] request method=POST path=/api/presence status=200 duration=567ms pre=1w post=1d n_symbols=150 dataset=scans_2025
[info] query label=presenceData.singleFile rows=8254 duration=565ms
[debug] parquet file=/.../offset_-1w/ohlcv_present_by_date_df.parquet status=missing fn=queryGapStats
[error] unhandled method=GET path=/api/symbol-events pre=24w post=null err="Binder Error: ..."
```

## 8. Open Questions

- Should the request logger also log query string parameters beyond pre/post/dataset? (Current plan: no — too noisy.)
- Should the client-side logger be extended to log TanStack Query errors with a global `onError`? (Current plan: no — too invasive; individual components can add their own.)
- Should there be a `LOG_FORMAT` option (json vs. text)? (Current plan: no — plain text is grep-friendly. Can add JSON later if needed.)
- Should the `console.warn` in `client/src/api/client.ts` include the response body? (Current plan: no — bodies can be megabytes of symbol arrays.)
