# Coverage Explorer

An interactive browser-based tool for auditing OHLCV equity price dataset completeness against equity scan history, built with React + TypeScript + Plotly on the frontend and Express + DuckDB on the backend.

**Docs:** `ARCHITECTURE.md`, `BACKEND.md`, `FRONTEND.md`, `docs/research/browser-only-vs-nodejs-backend-testing.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | chore: initialise repository | Repo setup | `.gitignore`, root `package.json` (npm workspaces), `playwright.config.ts`, `symbol_categories.csv` | — |
| 2 | feat: add shared types | Shared types | `shared/types.ts` — `WindowSize`, `WINDOWS`, all shared interfaces (`SymbolSummaryRow`, `GapStatsRow`, `PresenceRow`, `ScanIntervalRow`, `OutsideWindowRow`, `YearMonthCoverageRow`, `SymbolCategory`, `GlobalStats`) | — |
| 3 | feat: scaffold server package | Server skeleton | `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`, stub `server/src/index.ts` | smoke |
| 4 | feat: add DuckDB database module | DB singleton | `server/src/db.ts` — `getDB`, `query` helper (Date→string, BigInt→number), `parquetPath`, `categoriesPath` | unit |
| 5 | feat: add response cache module | Response cache | `server/src/cache.ts` — `cached` helper wrapping node-cache with TTL=0 | unit |
| 6 | feat: add SQL query modules | SQL queries | `server/src/queries/` — `symbolSummary.ts`, `gapStats.ts`, `presenceData.ts`, `scanIntervals.ts`, `outsideWindow.ts`, `yearMonthCoverage.ts`, `categories.ts` | — |
| 7 | feat: generate and commit test fixtures | Test fixtures | `server/tests/fixtures/generate.ts`, committed `tiny_24w_presence.parquet`, `tiny_24w_summary.parquet`, `tiny_24w_scans.parquet` | — |
| 8 | test: add SQL query tests | Query unit tests | `server/tests/queries/symbolSummary.test.ts`, `gapStats.test.ts`, `presenceData.test.ts`, `yearMonthCoverage.test.ts` | unit |
| 9 | feat: add Express route handlers | Route modules | `server/src/routes/coverage.ts`, `gaps.ts`, `presence.ts` (with `parseSymbols`), `categories.ts` | — |
| 10 | test: add HTTP route tests | Route integration tests | `server/tests/routes/coverage.test.ts`, `gaps.test.ts`, `categories.test.ts` | integration |
| 11 | feat: wire Express entry point | Entry point | `server/src/index.ts` — mount all routers under `/api`, JSON error handler, production static serving, conditional port binding | smoke |
| 12 | feat: scaffold client package | Client skeleton | `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts` (proxy, `@shared` alias, Plotly pre-bundle), `client/vitest.config.ts`, stub `client/src/main.tsx` | smoke |
| 13 | feat: add API client | API client | `client/src/api/client.ts` — typed `fetch` wrappers for all seven API endpoints | unit |
| 14 | feat: add Zustand filter store | Filter state | `client/src/store/filterStore.ts` — full `FilterState` interface, `DEFAULTS`, all setters, `resetAll` | unit |
| 15 | feat: add data-fetching hooks | TanStack Query hooks | `client/src/hooks/` — `useSymbolSummary.ts`, `useGapStats.ts`, `usePresenceData.ts`, `useScanIntervals.ts`, `useOutsideWindow.ts`, `useYearMonthCoverage.ts`, `useCategories.ts`, `useGlobalStats.ts` | unit |
| 16 | feat: add client-side utility functions | Pure utilities | `client/src/utils/gaps.ts` (`computeGapRuns`), `client/src/utils/timeline.ts` (`buildTimelineMatrix`), `client/src/utils/heatmap.ts` (`buildYearMonthMatrix`) | unit, property-based |
| 17 | feat: set up MSW test infrastructure | Test infrastructure | `client/tests/setup.ts`, `client/tests/mswServer.ts`, `client/tests/handlers.ts` (fixtures for all seven endpoints) | — |
| 18 | test: add hook and utility tests | Hook + utility tests | `client/tests/hooks/useSymbolSummary.test.ts`, `useGapStats.test.ts`; `client/tests/utils/timeline.test.ts`, `gaps.test.ts` | unit |
| 19 | feat: add layout components | Layout shell | `client/src/components/layout/Sidebar.tsx`, `GlobalStats.tsx`, `TabLayout.tsx` | unit |
| 20 | feat: add Overview tab | Overview tab | `OverviewTab.tsx`, `CoverageHistogram.tsx` (Plot A), `CoverageBandDonut.tsx` (Plot B), `YearMonthHeatmap.tsx` (Plot C), `SymbolRankBar.tsx` (Plot D), `GapHistogram.tsx` (Plot O) | unit |
| 21 | feat: add Symbol Explorer tab | Symbol tab | `SymbolTab.tsx`, `PresenceTimeline.tsx` (Plot E), `ScanIntervalBar.tsx` (Plot F), `MultiSymbolHeatmap.tsx` (Plot G), per-symbol `GapHistogram` variant (Plot H) | unit |
| 22 | feat: add Scan Interval tab | Scan tab | `ScanTab.tsx`, `ScanCoverageScatter.tsx` (Plot I, WebGL), `RollingCoverage.tsx` (Plot J), `YearlyCoverageBar.tsx` (Plot K) | unit |
| 23 | feat: add Window Comparison tab | Compare tab | `WindowTab.tsx`, `WindowComparisonBar.tsx` (Plot L), `CoverageVsWindowLine.tsx` (Plot M), `CrossWindowHeatmap.tsx` (Plot N), Window Comparison Table | unit |
| 24 | feat: wire application entry point | App wiring | `client/src/App.tsx` — `QueryClientProvider`, startup prefetch for all five windows, tab layout, window selector header | smoke |
| 25 | test: add component tests | Component tests | `client/tests/components/GlobalStats.test.tsx`, `PresenceTimeline.test.tsx`, `Sidebar.test.tsx` | unit |
| 26 | test: add E2E tests | End-to-end tests | `tests/e2e/app.spec.ts` — window-switch updates GlobalStats, Plot D click adds symbol to timeline | integration |
| 27 | docs: write README | Documentation | `README.md` — setup, dev commands, architecture overview, test layers | — |

---

## Post-Scan Windows Feature

| # | Commit message | Key deliverables |
|---|---|---|
| 28 | [x] docs: update for post-scan windows | ARCHITECTURE.md, BACKEND.md, FRONTEND.md — new type system, API params, directory structure |
| 29 | [x] feat(types): replace WindowSize with PreOffset/PostOffset/WindowConfig | `shared/types.ts` — remove `WindowSize`/`WINDOWS`; add `PreOffset`, `PostOffset`, `WindowConfig`, `windowConfigKey`, `preDir`, `postDir`, `PRE_WINDOW_CONFIGS`; update `GlobalStats.config: WindowConfig` |
| 30 | [x] feat(db): replace parquetPath with prePath/postPath | `server/src/db.ts` — remove `parquetPath`; add `prePath(pre, table)` and `postPath(post, table)` |
| 31 | [x] feat(queries): update all 6 server query functions for WindowConfig | `server/src/queries/` — all functions take `config: WindowConfig`; single-file or combined SQL (FULL OUTER JOIN for summary, UNION ALL + GROUP BY MAX for date tables) |
| 32 | [x] feat(routes): add parseWindowConfig and update all route handlers | `server/src/routes/parseWindowConfig.ts`; replace `WINDOWS.includes` checks; update cache keys to `windowConfigKey(config)` |
| 33 | [x] test(fixtures): add offset_-1w and offset_1d parquet fixtures | `server/tests/fixtures/offset_-1w/`, `server/tests/fixtures/offset_1d/`; update `generate.ts` |
| 34 | [x] test(server): update all server tests for WindowConfig | Layer 1: pass `{ pre: '1w', post: null }` to queries; Layer 2: `?pre=1w&post=null`; add combined/post-only/invalid cases; `npm run test -w server` passes |
| 35 | [x] feat(store): replace window with pre/post in filterStore | `client/src/store/filterStore.ts` — remove `window`/`setWindow`; add `pre` (default `'24w'`), `post` (default `null`), `setPre`/`setPost` with at-least-one enforcement |
| 36 | [x] feat(api): update API client and all 7 hooks for WindowConfig | `client/src/api/client.ts` + all hooks — `WindowConfig` params, `windowConfigKey` URLs, `[pre??'null', post??'null']` cache keys; startup prefetch iterates `PRE_WINDOW_CONFIGS` |
| 37 | [x] feat(app): add Pre-Scan/Post-Scan dropdowns and update WindowTab | `client/src/App.tsx` — two dropdowns with at-least-one enforcement; `WindowTab` uses `PRE_WINDOW_CONFIGS` |
| 38 | [x] feat(components): update GlobalStats and across-windows plots | `GlobalStats.tsx` shows `Pre/Post` labels; `CoverageVsWindowLine`, `CrossWindowHeatmap`, `ComparisonTable` iterate `PRE_WINDOW_CONFIGS` |
| 39 | [x] test(client): update MSW handlers and all client tests | `handlers.ts` — `?pre=&post=` URL patterns; hook/store tests; at-least-one constraint tests; `npm run test -w client` passes |

---

## Security Hardening

Full analysis: `docs/research/security-evaluation.md`

| # | Commit message | Key deliverables | Verify |
|---|---|---|---|
| S1 | [ ] fix(server): bind to 127.0.0.1 to prevent LAN exposure | `server/src/index.ts`: `app.listen(3001, '127.0.0.1', ...)` | `ss -tlnp \| grep 3001` shows `127.0.0.1` not `0.0.0.0` |
| S2 | [ ] fix(server): suppress error details from API responses in production | `server/src/index.ts` error handler: `console.error(err.stack)`; return `'internal server error'` when `NODE_ENV=production` | `NODE_ENV=production` + trigger 500 → response body is generic |
| S3 | [ ] feat(server): add rate limiting to /api routes | Install `express-rate-limit`; add limiter middleware (100 req / 15 min) before routes in `server/src/index.ts` | Exceed limit → 429 response |
| S4 | [ ] feat(server): add HTTP security headers | Add middleware in `server/src/index.ts` setting `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `X-XSS-Protection: 1; mode=block` | `curl -I http://localhost:3001/api/...` shows headers |
| S5 | [ ] fix(client): disable source maps in production build | `client/vite.config.ts`: `build: { sourcemap: false }` | `npm run build` in `client/` — no `.map` files in `dist/` |
