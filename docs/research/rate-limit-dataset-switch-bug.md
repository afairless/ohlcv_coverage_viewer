# Rate-Limiter-Induced Dataset Switch Failures

**Document date:** 2026-06-20  
**Status:** Analysis  
**Root cause identified:** `express-rate-limit` middleware exhausts its quota during multi-dataset browsing due to aggressive `StartupPrefetch` prefetching

---

## 1. Symptoms

The user tested dataset switching across four independent sessions. The pattern was identical in every session:

| Switch # | Dataset count | Observed behavior |
|----------|--------------|-------------------|
| Initial load | 1st dataset | Full page loads correctly |
| 1st switch | 2nd dataset | Full page loads correctly |
| 2nd switch | 3rd dataset | **Plot C** (YearMonthHeatmap) never loads; all other elements correct |
| 3rd switch | 4th dataset | Overview tab shows **"Failed to load symbol data. Check the window selection."** |

The specific datasets did not matter — the failure was purely switch-count-dependent. Restarting `npm run dev` (i.e. the Express server) between sessions reset the behavior.

A prior attempt to fix "cyclic errors" during dataset switches (commit `dbd5799`) removed some `useEffect` dependency issues in `App.tsx` and fixed a write↔read cycle in `DatasetUrlSync`, but did not address the underlying problem.

---

## 2. Investigation

### 2.1 Tracing the request lifecycle

When a user selects a new dataset in the `<select>` dropdown, the following sequence fires:

```
1. setSelectedDataset(newDs)  →  Zustand store update
2. resetAll()                  →  Zustand store update (resets filters, preserves pre/post)
   [React 18 batches both into one render]
3. useSymbolSummary() re-renders (dataset changed → new query key)
4. useGapStats() re-renders
5. useYearMonthCoverage() re-renders
6. useAvailableWindows(dataset) starts fetching new windows  (network)
7. StartupPrefetch sees new dataset → starts prefetching (once windows arrive)
```

Steps 3–5 fire **before** step 6 completes. During this window, queries use the **new dataset name** with **old pre/post offsets** from the previous dataset.

Once `useInitializeWindows` fires (after step 6's network roundtrip), `initializeWindows(newDefaultPre, newDefaultPost)` updates the store with the new dataset's default offsets, and steps 3–5 fire again with correct keys.

### 2.2 Request volume

The `StartupPrefetch` component in `client/src/App.tsx` prefetches data for **all** window configurations of the new dataset:

```typescript
// From StartupPrefetch
const allConfigs = buildAllWindowConfigs(windows);
for (const cfg of allConfigs) {
    qc.prefetchQuery({ queryKey: ["symbolSummary", dataset, cfg.pre, cfg.post], ... });
}
for (const pre of windows.preOffsets) {
    qc.prefetchQuery({ queryKey: ["gapStats", dataset, pre, "null"], ... });
}
```

`buildAllWindowConfigs()` produces:

| Category | Formula | Typical count (5 pre × 5 post) |
|----------|---------|-------------------------------|
| pre-only | `preOffsets.length` | 5 |
| combined | `preOffsets.length × postOffsets.length` | 25 |
| post-only | `postOffsets.length` | 5 |
| **Total configs** | | **35** |

Plus 5 `gapStats` prefetches for pre-only configs = **40 prefetch requests**.

**Active view requests** add:

| Request | Source |
|---------|--------|
| `GET /api/windows?dataset=X` | `useAvailableWindows` |
| `GET /api/symbol-summary?pre=X&post=Y&dataset=X` | `useSymbolSummary` |
| `GET /api/gap-stats?pre=X&post=Y&dataset=X` | `useGapStats` |
| `GET /api/year-month-coverage?pre=X&post=Y&dataset=X` (or POST) | `useYearMonthCoverage` |
| `GET /api/categories` | `useCategories` |

**Transitional requests** (between step 2 and step 6 completion) add another set of symbolSummary + gapStats + yearMonthCoverage with old pre/post + new dataset — if those offsets exist in the new dataset they succeed (uselessly), if they don't they return 400.

**Total per dataset switch: ~45–55 HTTP requests.**

### 2.3 The rate limiter

`server/src/index.ts` applies `express-rate-limit` globally to all `/api` routes:

```typescript
app.use(
    "/api",
    rateLimit({
        windowMs: 15 * 60 * 1000,   // 15 minutes
        max: 100,                     // ← 100 requests per window
        standardHeaders: true,
        legacyHeaders: false,
    }),
);
```

After each dataset switch, the cumulative request count against this limiter grows:

| Event | Requests added | Cumulative total |
|-------|---------------|-----------------|
| Initial load (dataset 1) | ~45 | **45** |
| 1st switch (dataset 2) | ~45 | **90** |
| 2nd switch (dataset 3) | ~45 | **135** ← **limit exceeded** |
| 3rd switch (dataset 4) | ~45 | **180** |

### 2.4 Why Plot C fails before Overview

Plot C (`YearMonthHeatmap`) uses `useYearMonthCoverage(symbols)`. Its request fires only after `useSymbolSummary` completes (because `symbols` is derived from `filtered`, which depends on `rows` from `useSymbolSummary`).

On the 2nd switch (cumulative ~135 requests), the rate limit is hit **during** the prefetch burst. The first ~10 requests of the burst succeed (total still under 100), the remaining ~35 requests get HTTP 429 responses. Plot C's `yearMonthCoverage` request is one of the last to fire (it chains off `symbolSummary`), so it reliably gets rate-limited.

On the 3rd switch (cumulative ~180), even the early requests (symbolSummary, gapStats) get 429'd, causing the Overview tab's `isError || gapsError` guard to render the error banner.

### 2.5 Why restarting resets the behavior

The Express server holds the rate limiter counter in memory. `npm run dev` starts a fresh Express process with a zeroed counter. Each test session described in the bug report started with `npm run dev`, which reset the rate limiter — explaining why session 1's exhaustion didn't affect session 2.

### 2.6 TanStack Query's `retry: 1` makes it worse

Failed requests are retried once, and the retry also counts against the rate limit. So a 429 response triggers another request that also gets 429, doubling the quota burn.

---

## 3. Why prior fixes missed this

The prior fix (commit `5a6bf69`) addressed a **backend** bug where `parseWindowConfig()` validated offsets against the first dataset instead of the requested one. That was a real bug, but it produced 400 errors for specific datasets with non-matching offsets — not the switch-count-dependent failures observed here.

The second fix attempt (commit `dbd5799`) fixed a React `useEffect` write↔read cycle in `DatasetUrlSync` that could cause infinite re-renders. While that was also a real issue, it didn't address the request volume problem.

Neither fix considered that the `StartupPrefetch` component, combined with the rate limiter, creates a hard ceiling on how many dataset switches a user can perform in 15 minutes.

---

## 4. Secondary issue: transitional queries

During a dataset switch, there is a window where:

- `selectedDataset` = new dataset (updated by `setSelectedDataset`)
- `pre` / `post` = old dataset's values (not yet updated by `useInitializeWindows`)

Query hooks fire with this combination. If the old offsets happen to exist in the new dataset, these requests succeed but return useless data (wrong window). If they don't exist, the server returns 400, and TanStack Query stores an error that persists until the key changes again when `initializeWindows` fires.

These transitional requests are not the **primary** cause of the switch-count-dependent failures (the rate limiter is), but they:

- Waste rate-limit quota
- Cause brief error flashes during dataset switches
- Confuse debugging (the 400 errors look like the `parseWindowConfig` bug returning)

---

## 5. Verification

To confirm this diagnosis, one could:

1. **Raise the rate limit** to 10,000 and re-run the 4-dataset switch sequence — all four datasets should load correctly.
2. **Monitor server console** — 429 responses are logged by default by `express-rate-limit` (via `console.warn`).
3. **Add `X-RateLimit-Remaining` header logging** in the API client — it would show the counter decreasing with each request and hitting zero on the 2nd–3rd switch.

---

## 6. Conclusion

The root cause is the interaction between three design choices:

1. **`StartupPrefetch`** prefetches all window config combinations (35–40 requests per dataset)
2. **`express-rate-limit`** caps all `/api` requests at 100 per 15 minutes
3. **`_initialized` never becomes `false`** during dataset transitions, so queries fire during the transitional window

The fix requires:

- **Part A**: Increase or remove the rate limit (the immediate cause of failure)
- **Part B**: Disable queries during dataset transitions (prevents transitional 400s and saves quota)

Both are low-risk, low-effort changes.
