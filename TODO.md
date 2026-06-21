# Implementation Plan: Architecture Review Improvements

Source: `docs/research/architecture-review.md`

Referenced docs:

- `docs/research/dataset-switch-validation-leak.md` — internalize `getActiveDir`, shared `resolveWindows`, route middleware, cross-dataset test
- `docs/research/query-key-single-source-of-truth.md` — query key factory, ast-grep guard rule

## Summary

Ten modifications ranked by value, implementing the recommended order from the architecture review. The existing bugs (validation leak, query key mismatch) have already been fixed manually; this plan addresses the **structural fragilities** that would allow similar bugs to recur.

## Steps

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `refactor: export symbolSummaryQueryKey factory from useSymbolSummary hook` | Query key factory | `client/src/hooks/useSymbolSummary.ts`, `client/src/components/plots/CrossWindowHeatmap.tsx`, `client/src/components/plots/CoverageVsWindowLine.tsx`, `client/src/components/tabs/WindowTab.tsx` | unit (factory pure function) |
| 2 | `chore: add ast-grep rule to ban inline symbolSummary query keys` | Ast-grep lint rule | `.pi/lint/rules/ban-inline-symbol-summary-key.yaml` | — |
| 3 | `refactor: internalize getActiveDir and add resolveDir as the only public accessor` | Internalize `getActiveDir` | `server/src/startupSource.ts`, `server/src/db.ts`, `server/src/routes/windows.ts`, `server/src/routes/parseWindowConfig.ts` | unit (update existing mocks) |
| 4 | `refactor: add shared resolveWindows function for dataset-aware window discovery` | Shared `resolveWindows` | `server/src/resolveWindows.ts`, `server/src/routes/windows.ts`, `server/src/routes/parseWindowConfig.ts` | unit (new function) |
| 5 | `test: add cross-dataset integration test for dataset-aware validation` | Cross-dataset test | `server/tests/routes/cross-dataset.test.ts`, `server/tests/helpers/useMultiDatasetConfig.ts` | integration |
| 6 | `feat: add route middleware for dataset-aware config parsing` | Route middleware | `server/src/middleware/parseConfigMiddleware.ts` (new), `server/src/routes/coverage.ts`, `server/src/routes/gaps.ts`, `server/src/routes/presence.ts` | integration (existing route tests — no regression) |
| 7 | `refactor: move parseSymbols from presence route to dedicated utility module` | Move `parseSymbols` | `server/src/parseSymbols.ts` (new), `server/src/routes/presence.ts`, `server/src/routes/coverage.ts` | unit (existing tests — update imports) |
| 8 | `feat: add cache coalescence to prevent concurrent duplicate executions` | Cache coalescence | `server/src/cache.ts` | unit (new) |
| 9 | `chore: add generated-file check to CI test script` | CI check | `package.json` | — |

## Detailed steps

### Step 1 — Query key factory

**Files:**

- `client/src/hooks/useSymbolSummary.ts` — add exported `symbolSummaryQueryKey(dataset, pre, post)` factory, use it internally
- `client/src/components/plots/CrossWindowHeatmap.tsx` — import factory, replace inline key
- `client/src/components/plots/CoverageVsWindowLine.tsx` — import factory, replace inline key
- `client/src/components/tabs/WindowTab.tsx` — import factory, replace inline key

**Tests:** One unit test for the factory function verifying key structure for null/empty/real values.

### Step 2 — Ast-grep guard rule

**Files:**

- `.pi/lint/rules/ban-inline-symbol-summary-key.yaml` — pattern: `["symbolSummary", $$$ARGS]`, exclude `useSymbolSummary.ts`

**Tests:** — (lint-only, no runtime code change)

### Step 3 — Internalize `getActiveDir`

**Files:**

- `server/src/startupSource.ts` — remove `export` from `getActiveDir()`, add exported `resolveDir(dataset?: string): string | null`
- `server/src/db.ts` — replace `getActiveDir()` imports with `resolveDir`, update 3 call sites (`prePath`, `postPath`, `categoriesParquetPath`)
- `server/src/routes/windows.ts` — replace `getActiveDir()` with `resolveDir()`
- `server/src/routes/parseWindowConfig.ts` — replace `getActiveDir()` with `resolveDir()`

**Tests:** Update any test imports/mocks that reference `getActiveDir` from `startupSource`. Verify fallback paths still work.

### Step 4 — Shared `resolveWindows`

**Files:**

- `server/src/resolveWindows.ts` (new) — wraps `resolveDir(dataset?)` + `discoverWindows(dir)`
- `server/src/routes/windows.ts` — use `resolveWindows(dataset?)` instead of inline dir resolution
- `server/src/routes/parseWindowConfig.ts` — use `resolveWindows(dataset?)` instead of inline dir resolution

**Tests:** Unit test for `resolveWindows` with various dataset arguments.

### Step 5 — Cross-dataset integration test

**Files:**

- `server/tests/helpers/useMultiDatasetConfig.ts` — sets up config with multiple fixture directories
- `server/tests/routes/cross-dataset.test.ts` — verifies valid offsets for dataset B succeed when requested with `?dataset=B`, invalid ones return 400

**Tests:** Integration test (uses real server + supertest + fixture parquet dirs).

### Step 6 — Route middleware for dataset-aware config parsing

**Files:**

- `server/src/middleware/parseConfigMiddleware.ts` (new) — Express middleware that runs `parseDataset()` + `parseWindowConfig()` once per request, attaches to `req.parsedDataset` and `req.windowConfig`. Augments Express `Request` type.
- `server/src/routes/coverage.ts` — replace inline `parseDataset`+`parseWindowConfig` with middleware-decorated handlers
- `server/src/routes/gaps.ts` — same
- `server/src/routes/presence.ts` — same

**Tests:** Existing route tests exercise full middleware chain via supertest — verify no regression. The POST body-merge pattern needs careful handling.

### Step 7 — Move `parseSymbols`

**Files:**

- `server/src/parseSymbols.ts` (new) — move `parseSymbols()` and `TICKER_RE` here from `presence.ts`
- `server/src/routes/presence.ts` — import from new location, re-export for backward compat if needed
- `server/src/routes/coverage.ts` — update import path

**Tests:** Existing tests that use `parseSymbols` import — update import paths.

### Step 8 — Cache coalescence

**Files:**

- `server/src/cache.ts` — add a `Map<string, Promise<unknown>>` pending-cache so concurrent calls for the same key share one execution

**Tests:** Unit test verifying that concurrent `cached()` calls with the same key only execute `fn()` once.

### Step 9 — CI check for generated files

**Files:**

- `package.json` — add `npm run test:check-generated` to the test script

**Tests:** —
