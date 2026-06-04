# Download-error black bands in Plot E timeline

**Author:** AI-assisted  
**Date:** 2026-06-03  
**Status:** Planned

## Motivation

The files `ohlcv_gaps_by_scan/output/offset_*/ohlcv_present_by_date_df.parquet` now include two new columns:

- `month` — calendar month of the date
- `download_error` — boolean indicating whether an attempted download failed repeatedly for a given symbol-month pair

Currently Plot E (Presence Timeline) uses a two-colour scheme:
- **Green** (Z=1): OHLCV data present in scan window
- **Red** (Z=0): OHLCV data absent in scan window
- **Gray** (Z=-1): date outside all scan windows (sentinel `OUTSIDE_WINDOW_Z`)

We want to modify the red areas so that when absence is accompanied by a download error, the cell appears **black** instead of red. When the `download_error` column is absent from the parquet (backwards compatibility), the original red-only behaviour must be preserved.

---

## Design decisions

1. **Daily resolution only.** At weekly, monthly, and 30-day aggregation, the existing red→yellow→green gradient is unchanged. The download-error black appears exclusively at daily resolution.
2. **Black takes priority.** If a daily cell has OHLCV absent and `download_error=true`, it shows black regardless.
3. **Backwards compatible.** The `download_error` field on `PresenceRow` is optional (`?:`). The SQL query uses DESCRIBE-first detection to check column existence and falls back to the original query if the column is absent. The frontend bucket tracking only flags `absentWithError` when `resolution === 'day'`.
4. **No new API endpoint.** The existing `/api/presence` endpoint simply starts returning an extra field when the column exists.
5. **Computed `download_error` in SQL.** To handle the `combinedFiles()` edge case where pre-window and post-window disagree (one has a download error, the other found data), `download_error` is computed via `COALESCE(download_error, false) AND NOT ohlcv_present`. This ensures the frontend never sees a row where both fields are true simultaneously and can check `r.download_error` directly without an `!r.ohlcv_present` guard.

---

## Changes by layer

### Layer 1 — Shared types (`shared/types.ts`)

Add an optional field to `PresenceRow`:

```typescript
export interface PresenceRow {
  symbol: string;
  date: string;
  ohlcv_present: boolean;
  download_error?: boolean;   // new, optional for backwards compat
}
```

### Layer 2 — Backend SQL (`server/src/queries/presenceData.ts`)

- **Column detection via DESCRIBE** — a `hasColumn(file, column)` helper queries `SELECT column_name FROM (DESCRIBE SELECT * FROM read_parquet('$file')) WHERE column_name = '$column'` and returns `true` if a row is returned. No try/catch, no error-string matching.
- **`singleFile()`** — check `hasColumn(file, 'download_error')`. If true, include `download_error` with computed expression `COALESCE(download_error, false) AND NOT ohlcv_present AS download_error`. If false, use original SQL without `download_error`.
- **`combinedFiles()`** — check `hasColumn()` on both files. If both have the column, use:
  ```sql
  SELECT symbol,
         date::varchar AS date,
         MAX(ohlcv_present::int)::boolean AS ohlcv_present,
         BOOL_OR(COALESCE(download_error, false))
           AND NOT MAX(ohlcv_present::int)::boolean AS download_error
  FROM (
    SELECT symbol, date, ohlcv_present, download_error FROM read_parquet('${preFile}')
    WHERE symbol IN (${inList})
    UNION ALL
    SELECT symbol, date, ohlcv_present, download_error FROM read_parquet('${postFile}')
    WHERE symbol IN (${inList})
  ) x
  GROUP BY symbol, date
  ORDER BY symbol, date
  ```
  If either file lacks the column, fall back to original SQL without `download_error` (assumes atomic column presence across all offset directories).
- **Caching:** DESCRIBE results are not cached in this implementation. Future optimization if needed.

### Layer 3 — Timeline utility (`client/src/utils/timeline.ts`)

- Add sentinel: `export const DOWNLOAD_ERROR_Z = -2;`
- Update `inScanCounts` data structure. Type changes from `{ present: number; total: number }` to `{ present: number; total: number; absentWithError: boolean }`.
- During per-row iteration (daily resolution only): if `r.download_error` is truthy, set `cur.absentWithError = true`. Due to the computed SQL column, `r.download_error` alone is sufficient — the `!r.ohlcv_present` guard is belt-and-suspenders.
- During Z-assignment: check `absentWithError` first, before the coverage ratio:
  ```typescript
  if (inScan && inScan.absentWithError) return DOWNLOAD_ERROR_Z;
  if (inScan && inScan.total > 0) return inScan.present / inScan.total;
  ```

### Layer 4 — Plot E component (`client/src/components/plots/PresenceTimeline.tsx`)

- Update `zmin` from `-1` to `-2` (zmax stays `1`).
- Update `colorscale` with a hard black-to-gray stop at the normalized position of `z = -1` (which is `1/3` of the range `-2`..`1`):
  ```typescript
  colorscale: [
    [0, '#000000'],         // z = -2, DOWNLOAD_ERROR_Z (black)
    [0.332, '#000000'],     // hard stop just before z = -1
    [0.333, '#999999'],     // z = -1, OUTSIDE_WINDOW_Z (gray)
    [0.5, COVERAGE_COLORSCALE[0][1]],    // z = 0, red
    [0.75, COVERAGE_COLORSCALE[1][1]],   // z = 0.5, yellow
    [1, COVERAGE_COLORSCALE[2][1]],      // z = 1, green
  ],
  ```
- Update `customdata` hover text to detect `DOWNLOAD_ERROR_Z` and display `"· download error"`.
- Update legend subtitle to include a black square: `■ download error`.

### Layer 5 — Tests

**`client/tests/utils/timeline.test.ts`** — add cases:

| Scenario | Resolution | Expected |
|----------|-----------|----------|
| absent + download_error = true | day | `DOWNLOAD_ERROR_Z` |
| absent + download_error = false | day | 0 (red) |
| absent, no download_error field | day | 0 (red, backwards compat) |
| absent + download_error = true | week | coverage ratio (unaffected) |

**`server/tests/queries/presenceData.test.ts`** — add cases:

| Scenario | Fixture(s) | Config | Assertion |
|----------|-----------|--------|-----------|
| single-file, `download_error` column present | `tiny_24w_presence_with_error.parquet` (new) | pre-only | row has `download_error` as boolean |
| combined, `download_error` column present | both files use the new fixture (pre and post point to same file) | pre + post | row has `download_error` as boolean; no duplicates |
| single-file, missing column (backwards compat) | `tiny_24w_presence.parquet` (existing, unchanged) | pre-only | succeeds, rows have no `download_error` field |
| combined, missing column (backwards compat) | both files point to existing fixtures | pre + post | succeeds, rows have no `download_error` field |

**Fixture generation:** `server/tests/fixtures/generate.ts` needs a new block to create `tiny_24w_presence_with_error.parquet` from the same source (`offset_-24w/ohlcv_present_by_date_df.parquet`). This file now has `download_error` in the real data, so `SELECT *` will include it. Do **not** regenerate `tiny_24w_presence.parquet` — it must remain column-free for the fallback test.

### No changes

- `api/client.ts` — existing POST body doesn't need modification
- `usePresenceData.ts` — hook is unchanged, type narrows automatically
- Route handlers — no new routes needed
- MSW handlers — old fixtures satisfy the optional field
- Any other component or hook

---

## Data flow diagram

```
ohlcv_present_by_date_df.parquet (with download_error column)
    │
    ▼
hasColumn() DESCRIBE check → if present, include download_error in SQL
    │
    ▼
presenceData.ts (SELECT with COALESCE(error) AND NOT present AS download_error)
    │
    ▼  JSON response (symbol, date, ohlcv_present, download_error?)
    │
buildTimelineMatrix()
    │  per-row: if resolution === 'day' && r.download_error
    │    → cur.absentWithError = true
    │  per-cell Z: if absentWithError → DOWNLOAD_ERROR_Z (-2)
    │              else → coverage ratio [0, 1] or OUTSIDE_WINDOW_Z (-1)
    ▼
PresenceTimeline.tsx (colorscale black → gray → red → yellow → green)
```

## Edge cases

### combinedFiles() both-true row

When pre-window has `download_error=true, ohlcv_present=false` and post-window has `ohlcv_present=true` for the same (symbol, date), a naive `BOOL_OR(COALESCE(download_error, false))` would produce both fields true. The computed expression `BOOL_OR(...) AND NOT MAX(...)` guards against this: if either window successfully found data, `download_error` is forced to `false`.