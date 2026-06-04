# Plot E — Download-error black bands in timeline

Add black colouring to daily-resolution timeline cells where OHLCV data is absent due to a download error, with backwards compatibility for parquet files that lack the `download_error` column.

**Docs:** `docs/research/download-error-timeline-plan.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | feat(shared): add `download_error` field to PresenceRow | Shared types | `shared/types.ts` — `PresenceRow.download_error?: boolean` | — |
| 2 | feat(server): add hasColumn helper and include download_error in presence SQL | Backend query | `server/src/queries/presenceData.ts` — `hasColumn(file, 'download_error')` DESCRIBE-first detection; `singleFile()` uses `COALESCE(download_error, false) AND NOT ohlcv_present AS download_error`; `combinedFiles()` uses `BOOL_OR(COALESCE(download_error, false)) AND NOT MAX(ohlcv_present::int)::boolean AS download_error`; fallback when column absent | unit |
| 3 | feat(client): add DOWNLOAD_ERROR_Z sentinel to timeline utils | Timeline utility | `client/src/utils/timeline.ts` — `DOWNLOAD_ERROR_Z = -2`, updated bucket tracking for daily resolution | unit |
| 4 | feat(client): render black cells in PresenceTimeline | Plot E component | `client/src/components/plots/PresenceTimeline.tsx` — new colorscale, zmin=-2, hover text, legend | — |
| 5 | test(client): add timeline utils tests for download_error | Timeline tests | `client/tests/utils/timeline.test.ts` — daily black, daily red, weekly unaffected, backwards-compat | unit |
| 6 | test(server): add presence query tests for download_error | Backend query tests | `server/tests/queries/presenceData.test.ts` — column-present (new `tiny_24w_presence_with_error.parquet` fixture), missing-column fallback (existing `tiny_24w_presence.parquet`, left untouched); also update `server/tests/fixtures/generate.ts` to create the new fixture | unit |

## Branch name

```
feat/download-error-timeline
```

## Commit order rationale

1. **Shared types first** — both server and frontend depend on the `PresenceRow` interface. Changing it first means every subsequent file compiles against the new type.
2. **Backend SQL** — the server must return the new field before the frontend can consume it. No routing changes needed; the existing endpoint just starts including the extra column.
3. **Timeline utility** — `buildTimelineMatrix` is a pure function in its own file. It can be unit-tested independently of React/Plotly.
4. **Plot E component** — updates the visual layer (colorscale, hover, legend). Depends on the utility function returning `DOWNLOAD_ERROR_Z`.
5. **Client tests** — added after the production code they validate.
6. **Server tests** — added after the production code they validate. Uses existing `tiny_24w_presence.parquet` for the fallback path (unchanged) and new `tiny_24w_presence_with_error.parquet` for the column-present path. Before running tests, generate the new fixture via `npx tsx server/tests/fixtures/generate.ts`.

## Verification after each commit

| Commit | Verification |
|--------|-------------|
| 1 | `npx tsc --noEmit` in both `server/` and `client/` — no type errors |
| 2 | `npm run test -w server` — existing tests still pass (no new tests yet) |
| 3 | `npm run test -w client` — existing timeline tests + new tests pass |
| 4 | Manual: open app, select a symbol, verify black cells appear at daily res only; switch to weekly/monthly — no black |
| 5 | Same as step 3 |
| 6 | `npx tsx server/tests/fixtures/generate.ts` to create new fixture, then `npm run test -w server` — existing + new tests pass |