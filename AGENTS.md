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
- Use `prePath(pre, table)` / `postPath(post, table)` helpers for parquet paths (both resolve to `ohlcv_gaps_by_scan/output/`).

### Caching
- Aggregate/scoped queries (symbol-summary, gap-stats, ym-coverage, categories) use `cached()` with `stdTTL: 0` (never expire).
- **Note:** `POST /api/year-month-coverage` (the symbol-filtered variant) is **not cached** per-request — the route explicitly skips the response cache. TanStack Query on the client memoizes by query key, so repeat lookups with the same symbol set are still cheap.
- Symbol-specific endpoints (presence, scan-intervals, outside-window) are **not cached**.
- Do not change cache TTL — parquet data is read-only for the server lifetime.

### Testing layers
| Layer | What | Runner | Needs real parquet? |
|-------|------|--------|---------------------|
| 1 | SQL query tests | Vitest (Node) | No (fixture parquets) |
| 2 | HTTP route tests | Vitest + supertest | Yes (real data) |
| 3 | Component/hook tests | Vitest + jsdom + MSW | No (mocked API) |
| 4 | E2E tests | Playwright | Yes (real data + both servers) |

## Build & dev commands

```bash
npm install           # installs all workspace deps (server + client)
npm run dev           # starts Express :3001 + Vite :5173 concurrently
npm run test          # server unit tests → client unit tests
npm run test:e2e      # Playwright E2E (requires both servers)
npm run build         # vite build for production
```

> **Config file:** `server.config.json` is read at server startup. Changes require a server restart to take effect.

> **Config override:** Set `CONFIG_PATH` environment variable to point to an alternate config file for CI/testing.

### Key files

| File | Purpose |
|------|---------|
| `server.config.json` | External config — data source paths, host, port, client dist dir |
| `server/src/config.ts` | Config loader — marker-file root discovery, comment stripping, path validation |

## Key architectural rules

- **Filters compose with AND**: category → coverage range → min scan intervals → symbol search → top-N. See `FRONTEND.md` §5.
- **`selectedSymbols` is independent** of filtered symbol list — selections persist across filter changes.
- **GlobalStats exclude zero-coverage symbols** from gap denominators (their single large gap would distort aggregates).
- **Plot I** (scan scatter, 278K rows) lives in the **Symbol Timelines tab** and is **always visible** regardless of symbol selection. It uses `scattergl` (WebGL). Accept ~1–3s initial load; data is cached after first fetch.
- **E2E tests are intentionally few** — they test cross-layer integration, not unit calculations (covered by Layers 1–3).

## When in doubt

- Shared types live in `shared/types.ts`. If a type doesn't exist there, add it there first.
- API routes go in `server/src/routes/`; query functions go in `server/src/queries/`.
- Hooks go in `client/src/hooks/`; components go in `client/src/components/`.
- Store lives in `client/src/store/filterStore.ts` (single Zustand store).