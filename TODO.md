# Implementation Plan: Logging System

Source: `docs/research/logging-system-plan.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `feat: add server-side log helper with log() and logTimer()` | Log helper | `server/src/logger.ts`, `server/tests/logger.test.ts` | Unit |
| 2 | `feat: add request-logger middleware capturing method/path/status/duration` | Request logger middleware | `server/src/middleware/requestLogger.ts`, edit `server/src/index.ts` | Unit, Smoke (route) |
| 3 | `feat: attach request context (route, params, dataset) to global error handler` | Context-rich error handler | Edit `server/src/index.ts` (error handler) | Unit (capture stdout) |
| 4 | `feat: add timedQuery() wrapper for DuckDB call timing` | timedQuery base | Edit `server/src/db.ts`, edit `server/tests/db.test.ts` | Unit |
| 5 | `feat: replace query() with timedQuery() in symbol-summary and gap-stats, log missing files` | Critical query migration | Edit `server/src/queries/symbolSummary.ts`, `server/src/queries/gapStats.ts` | Unit (existing query tests) |
| 6 | `feat: replace query() with timedQuery() in remaining query files, log missing files` | Remaining query migration | Edit `server/src/queries/presenceData.ts`, `symbolEvents.ts`, `outsideWindow.ts`, `yearMonthCoverage.ts`, `categories.ts` | Unit (existing query tests) |
| 7 | `feat: log startup summary (source, dataset, port, n_datasets)` | Startup summary | Edit `server/src/startupSource.ts`, edit `server/src/index.ts` | Unit |
| 8 | `feat: log cache hits/misses/stored/coalesce at debug level` | Cache logging | Edit `server/src/cache.ts`, edit `server/tests/cache.test.ts` | Unit |
| 9 | `feat: log failed API requests to browser console` | Client-side error helper | Edit `client/src/api/client.ts`, edit `client/tests/api/client.test.ts` | Unit |
| 10 | `docs: document LOG_LEVEL env var and log format in AGENTS.md and BACKEND.md` | Documentation | Edit `AGENTS.md`, edit `BACKEND.md` | — |

### Notes

- **ESLint `no-console`**: The `server/src/logger.ts` module calls `console.log`/`console.warn`/`console.error`. Each call needs `// eslint-disable-next-line no-console` (the server has the rule enabled).
- **Test noise**: After Step 2, all route tests will produce log output. Mitigation: set `LOG_LEVEL=error` in the test's `beforeEach` or use a global `vi.spyOn(console, 'log').mockImplementation(() => {})` in the server test setup. This is addressed in Step 2's test implementation.
