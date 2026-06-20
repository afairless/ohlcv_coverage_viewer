# Implementation Plan: Fix Rate Limiter & Transitional Query Disable

Source: `docs/research/fix-rate-limit-and-transitional-queries.md`

## Summary

Two fixes that together prevent dataset-switch failures after 2–3 switches:

- **Part A:** Raise `express-rate-limit` cap from 100 to 1000 req/15min to accommodate ~45 requests per dataset switch
- **Part B:** Add a `_datasetReady` flag to the Zustand store that gates window-dependent queries (`useSymbolSummary`, `useGapStats`, `useYearMonthCoverage`) during dataset transitions, preventing transitional requests with misaligned windows

## Steps

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `fix: raise rate limit max from 100 to 1000 for multi-dataset prefetch` | Rate limit config | `server/src/index.ts` | — |
| 2 | `feat: add _datasetReady flag to filterStore for dataset-transition gating` | Store gating flag | `client/src/store/filterStore.ts` | unit (flag lifecycle, ordering) |
| 3 | `feat: gate window-dependent hooks on _datasetReady` | Hook enabled gates | `client/src/hooks/useSymbolSummary.ts`, `client/src/hooks/useGapStats.ts`, `client/src/hooks/useYearMonthCoverage.ts` | unit (enabled=false during transition) |
| 4 | `test: add filterStore tests for _datasetReady lifecycle` | Store tests | `client/tests/store/filterStore.test.ts` | unit (7 cases) |
| 5 | `test: update hook tests for _datasetReady gating` | Hook test updates | `client/tests/hooks/useSymbolSummary.test.tsx`, `client/tests/hooks/useGapStats.test.tsx` | unit (transition-disabled case) |
