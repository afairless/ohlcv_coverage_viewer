# AGENTS.md — Coverage Explorer

This file helps AI coding agents navigate the project quickly. Read this first, then dive into the specific doc for your task.

## Quick navigation

| If you are… | Read this first |
|---|---|
| New to the project | `ARCHITECTURE.md` — system design, shared types, API contract, data sources |
| Working on backend | `BACKEND.md` — Express, DuckDB, SQL queries, backend tests |
| Working on frontend | `FRONTEND.md` — React, Plotly, hooks, zustand store, frontend tests |
| Adding a new query/endpoint | `ARCHITECTURE.md` §5 (types) + §6 (API contract) + `BACKEND.md` §5–6 |
| Adding a new plot | `FRONTEND.md` §8 + `ARCHITECTURE.md` §5 (types) + §6 (API contract) |
| Writing tests | `BACKEND.md` §8 (query + route tests) + `FRONTEND.md` §11 (component + hook tests) |

## Critical conventions (do not violate)

### Module system

- **Server** (`server/`): **CommonJS** (`module: "CommonJS"` in tsconfig). Use `require.main === module` guard. Do not use ESM `import.meta` or top-level await.
- **Client** (`client/`): **ESM** (`module: "ESNext"`, moduleResolution: "bundler"). Uses Vite bundler.
- **Shared** (`shared/`): Plain directory, not a workspace package. Imported via `@shared` path alias.

### Path aliases

- `@shared/types` → `shared/types.ts`. Configured in both `server/tsconfig.json` and `client/tsconfig.json` (and `vite.config.ts`).
- **Never** use raw relative paths like `../../shared/types` to import shared types.

### DuckDB

- One `DuckDBInstance` singleton per server process (created in `db.ts`).
- **Per-request connection**: open via `instance.connect()`, query with `conn.runAndReadAll(sql)` + `reader.getRowObjectsJS()`, close with `conn.closeSync()`. Do not reuse connections across requests.
- Use `prePath(pre, table, baseDir?, dataset?)` / `postPath(post, table, baseDir?, dataset?)` helpers for parquet paths.
  - At runtime: resolve against `activeDir` (startup-selected data source — real or demo).
  - In tests: pass a `baseDir` override to point at fixture directories.
  - When `dataset` is provided (and no `baseDir`): resolve against the named dataset's directory via `getDatasetDir(dataset)`.
  - Fallback: when no data source is active, fall back to config-based resolution (empty-responses path).

### Caching

- Aggregate/scoped queries (symbol-summary, gap-stats, ym-coverage, categories) use `cached()` with `stdTTL: 0` (never expire).
- **Note:** `POST /api/year-month-coverage` (the symbol-filtered variant) is **not cached** per-request — the route explicitly skips the response cache. TanStack Query on the client memoizes by query key, so repeat lookups with the same symbol set are still cheap.
- Symbol-specific endpoints (presence, symbol-events, outside-window) are **not cached**.
- POST variants for symbol-events and outside-window **require** a `symbols` array in the body (returns 400 if absent). GET variants accept optional symbols (omit to fetch all).
- Do not change cache TTL — parquet data is read-only for the server lifetime.

### Logging

- The server uses a minimal console-based logger (`server/src/logger.ts`) with no external dependencies. Log lines follow `[level] component key=value` format.
- **`LOG_LEVEL`** env var controls verbosity: `debug` (default, shows everything), `info`, `warn`, `error`. Set to `warn` or `error` to suppress info/debug output.
- **Request logger** (`server/src/middleware/requestLogger.ts`) logs every API request with method, path, status code, and duration. Log level is driven by status code (2xx→info, 4xx→warn, 5xx→error).
- **Query timing** — all query functions use `timedQuery()` which logs query duration and row count at info level.
- **Cache events** — hits, misses, stores, and coalesces are logged at debug level.
- **Missing files** — parquet file `existsSync` misses are logged at debug level.
- **Client-side** — failed API requests log a `console.warn` to the browser devtools console (does not change error flow).
- The global error handler (`server/src/index.ts`) includes request context (method, path, window config, dataset) when logging unhandled errors.
- **File logging** — all log output is also written to a daily-rotated file at `<logDir>/server-YYYY-MM-DD.log`.
  - **`LOG_FILE_LEVEL`** env var controls file threshold (default `"debug"`), independent of console `LOG_LEVEL`.
  - **Log directory** defaults to `$XDG_STATE_HOME/coverage-explorer/logs` (or `~/.local/share/coverage-explorer/logs`), overridable via `logDir` in `server.config.json`.
  - Every logged line is prefixed with an ISO 8601 UTC timestamp (e.g. `2026-06-24T19:51:01Z`).

### Testing layers

| Layer | What | Runner | Needs real parquet? |
|-------|------|--------|---------------------|
| 1 | SQL query tests | Vitest (Node) | No (fixture parquets) |
| 2 | HTTP route tests | Vitest + supertest | Yes (real data) |
| 3 | Component/hook tests | Vitest + jsdom + MSW | No (mocked API) |
| 4 | E2E tests | Playwright | Yes (real data + both servers) |

## Build & dev commands

```bash
npm install               # installs all workspace deps (server + client)
npm run dev               # generates windows + starts Express :3001 + Vite :5173
npm run test              # generates windows + server unit tests → client unit tests
npm run test:e2e          # generates windows + Playwright E2E (requires both servers)
npm run build             # generates windows + vite build for production
npm run generate:windows  # regenerate shared/windows.generated.ts from disk offsets
npm run generate:demo     # regenerate demo-data/ parquet files
```

> **Config file:** `server.config.json` is read at server startup. Changes require a server restart to take effect.

> **Config override:** Set `CONFIG_PATH` environment variable to point to an alternate config file for CI/testing.

### Auto-fallback & demo data

When all directories in `ohlcvGapOutputDir` are missing or empty, the server automatically falls back to synthetic demo data in `demo-data/` (generated by `scripts/generate-demo-data.mjs`).

```bash
node scripts/generate-demo-data.mjs     # regenerate demo parquet files
```

See `docs/research/demo-data-plan.md` for the full specification. Key points:

- **startupSource.ts** selects `"real"` / `"demo"` / `"none"` once at import time; iterates all configured datasets
- **Both** `ohlcvGapOutputDir` and `categoriesParquet` paths are optional at startup — missing paths log warnings, don't crash
- **ohlcvGapOutputDir** accepts a single path, an array, or a parent directory; each entry is auto-detected (scan dir vs one-level child discovery), and each dataset is identified by its base name
- **25 demo symbols** (`f1`–`m7`), 5 offsets, 21 parquet files
- **No runtime toggle** — data source is fixed for the server's lifetime

### Multi-dataset support

- **Config:** `ohlcvGapOutputDir` accepts a single path, an array, or a parent directory. Point at the shared parent (`../../trades_plots_data/OHLCV_gaps/`) and child directories directly containing `offset_*` become datasets automatically on startup; old single-path/array forms keep working.
- **API:** `GET /api/datasets` returns available dataset names and default. All windowed endpoints accept `?dataset=` param.
- **Frontend:** Dataset selector dropdown appears in the header when multiple datasets are configured. `selectedDataset` is stored in Zustand and persisted in the URL via `?dataset=`.
- **Cache keys** include the dataset name (e.g., `symbol-summary:scans_2025:pre=24w&post=null`) to isolate data between datasets.
- **Query hooks** include `dataset ?? ""` as the first element of TanStack Query keys, auto-invalidating on dataset switch.

### Key files

| File | Purpose |
|------|---------|
| `server.config.json` | External config — data source paths, host, port, client dist dir |
| `server/src/config.ts` | Config loader — marker-file root discovery, comment stripping, parent-directory dataset discovery |
| `server/src/datasetUtils.ts` | `parseDataset()` — validates dataset query params against known datasets |
| `server/src/startupSource.ts` | Data source selection (real/demo/none) at startup |
| `server/src/windows.ts` | `discoverWindows()` — scans `offset_*` directories |
| `server/src/resolveWindows.ts` | `resolveWindows()` — dataset-aware window resolution |
| `server/src/middleware/parseConfigMiddleware.ts` | Parses dataset + window config, attaches to `req` |
| `server/src/middleware/requestLogger.ts` | Per-request duration/status logging middleware |
| `server/src/fileLogger.ts` | `initFileLogger()` / `writeLogLine()` / `closeFileLogger()` — daily-rotated file logging |
| `server/src/logger.ts` | Console/file logging with timestamp prefix, `LOG_LEVEL` and `LOG_FILE_LEVEL` env vars
| `server/src/parseSymbols.ts` | `parseSymbols()` / `bodySymbols()` — ticker validation helpers |
| `shared/types.ts` | Shared TypeScript interfaces |

## Key architectural rules

- **Filters compose with AND**: category → coverage range → min Symbol Events → symbol search → top-N. See `FRONTEND.md` §5.
- **`selectedSymbols` is independent** of filtered symbol list — selections persist across filter changes.
- **GlobalStats exclude zero-coverage symbols** from gap denominators (their single large gap would distort aggregates).
- **Plot I** (Symbol Event scatter, 278K rows) lives in the **Symbol Timelines tab** and is **always visible** regardless of symbol selection. It uses `scattergl` (WebGL). Accept ~1–3s initial load; data is cached after first fetch.
- **E2E tests are intentionally few** — they test cross-layer integration, not unit calculations (covered by Layers 1–3).

## When in doubt

- Shared types live in `shared/types.ts`. If a type doesn't exist there, add it there first.
- API routes go in `server/src/routes/`; query functions go in `server/src/queries/`.
- Hooks go in `client/src/hooks/`; components go in `client/src/components/`.
- Store lives in `client/src/store/filterStore.ts` (single Zustand store).
