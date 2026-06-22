# Coverage Explorer

An interactive browser-based tool for auditing OHLCV equity-price dataset
completeness against equity scan history. Reads pre-computed parquet files
produced by `ohlcv_gaps_by_scan/src/check_bad_dates_TI_data.py` for five
pre-scan lookback windows (1w–24w), five post-scan forward windows (1d–2w),
and all 25 combined pre+post configurations, then renders them as filterable
plots.

See `ARCHITECTURE.md` for the system contract (shared types, API,
data sources), `BACKEND.md` for the Express + DuckDB layer, and
`FRONTEND.md` for the React + Plotly layer.

## Install and run

```bash
npm install            # installs server + client deps
npm run dev            # Express :3001 + Vite :5173 in parallel
```

Then open <http://localhost:5173>.

Other commands:

```bash
npm run test           # backend then frontend unit/integration tests
npm run test:e2e       # Playwright E2E (launches both dev servers)
npm run build          # production client bundle in client/dist
```

The backend expects to find parquet output at
`../ohlcv_gaps_by_scan/output/<window>/*.parquet` relative to this directory.

## Security features

The server runs with several hardening measures:

- **Binds to 127.0.0.1** only (not 0.0.0.0) to prevent LAN exposure
- **HTTP security headers**: `X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection`
- **Rate limiting**: `/api/*` routes limited to 100 requests per 15 minutes
- **Production error suppression**: error details are replaced with `'internal server error'`
- **Source maps disabled** in production builds

## Logging

Logs are written to **stdout/stderr** (the terminal running the dev server), not to files. Control verbosity with the `LOG_LEVEL` env var:

```bash
LOG_LEVEL=warn npm run dev   # suppress info/debug output, show warnings and errors only
```

To persist logs to a file for later inspection:

```bash
# Save all logs to a file
npm run dev 2>&1 | tee server.log

# Save only warnings and errors
npm run dev 2>&1 | grep -E '\[(warn|error)\]' > server-errors.log
```

See `docs/BACKEND.md` §9 for the full log format reference.

## Architecture overview

```
┌───────────────────────┐    HTTP/JSON     ┌──────────────────────────┐
│ Browser (React, Vite) │ ◄──────────────► │ Node / Express server    │
│ Plotly · Zustand ·    │  /api/...        │ @duckdb/node-api         │
│ TanStack Query        │                  │ node-cache (TTL=0)       │
│                       │                  │ express-rate-limit       │
└───────────────────────┘                  └──────────────────────────┘
        ▲                                            ▲
   Vite dev server                            parquet files on disk
   :5173 → /api/* → :3001                     ohlcv_gaps_by_scan/output/
```

Development: two processes run side-by-side; Vite proxies `/api/*` to
Express. Production: `vite build` produces `client/dist/`, which Express
serves on a single port.

**Tab note:** The third tab is labeled **"Broad Trends"** in the UI (previously "Scan"). The component, testId, and code references still use `ScanTab` / `tab-scan`.

## Project layout

```
ohlcv_missing_viz/
├── shared/types.ts              Shared TypeScript interfaces
├── server/                      Express + DuckDB
│   ├── src/{db,cache,index}.ts
│   ├── src/queries/             SQL query functions
│   ├── src/routes/              Route handlers
│   └── tests/{queries,routes}/  Layers 1–2 (Vitest)
├── client/                      React + Vite + Plotly
│   ├── src/{api,store,hooks}/
│   ├── src/utils/               Pure helpers (gaps, timeline, heatmap)
│   ├── src/components/
│   │   ├── layout/              Header, Sidebar, GlobalStats, TabLayout
│   │   ├── tabs/                Overview / Symbol Timelines / Scan / Across windows
│   │   └── plots/               14 Plotly visualizations (A–O, excl. L)
│   └── tests/                   Layer 3 (Vitest + MSW + jsdom)
├── tests/e2e/                   Layer 4 (Playwright)
└── (reads industry parquet from sibling pipeline)
```

## Testing layers

| Layer | What | Runner | Real parquet? |
|-------|------|--------|---------------|
| 1 | SQL queries (`server/tests/queries/`) | Vitest | No (fixtures) |
| 2 | HTTP routes (`server/tests/routes/`)  | Vitest + supertest | Yes |
| 3 | Components / hooks / utils (`client/tests/`) | Vitest + jsdom + MSW | No |
| 4 | End-to-end (`tests/e2e/`) | Playwright | Yes + both servers |

Run all of Layers 1–3 with `npm run test`. Layer 4 needs both dev
servers and the real `ohlcv_gaps_by_scan/output/` data and is run separately
via `npm run test:e2e`.
