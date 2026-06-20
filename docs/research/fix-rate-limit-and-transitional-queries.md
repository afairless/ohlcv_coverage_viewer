# Fix Plan: Rate Limiter & Transitional Query Disable

**Document date:** 2026-06-20  
**Status:** Plan  
**Parent analysis:** `docs/research/rate-limit-dataset-switch-bug.md`

---

## 1. Problem summary

Two interacting issues cause dataset switches to fail after 2–3 switches:

| # | Issue | Effect |
|---|-------|--------|
| A | `express-rate-limit` caps `/api` at 100 req/15min; `StartupPrefetch` generates ~40 req per switch | Cumulative request count exceeds limit on 2nd–3rd switch → 429 responses → TanStack Query errors |
| B | `_initialized` stays `true` across dataset switches; query hooks fire with new dataset + old pre/post during transition | Extra 3–5 transitional requests waste quota; 400 errors if offsets don't match across datasets |

**Fix A** is the immediate cause of the user-visible failures. **Fix B** prevents unnecessary requests and error flashes.

---

## 2. Part A: Adjust rate limit

### 2.1 File: `server/src/index.ts`

**Current:**

```typescript
app.use(
    "/api",
    rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 100,
        standardHeaders: true,
        legacyHeaders: false,
    }),
);
```

**Change:** Raise `max` to accommodate 4–5 dataset switches within the window.

A single dataset switch generates ~45 requests. Four switches = ~180 requests. Add a 2× safety factor for the transitional queries and retries: **`max: 1000`**.

Alternatively, skip rate limiting entirely in non-production:

```typescript
app.use(
    "/api",
    rateLimit({
        windowMs: 15 * 60 * 1000,
        max: process.env.NODE_ENV === "production" ? 500 : 10_000,
        standardHeaders: true,
        legacyHeaders: false,
    }),
);
```

But since there's no production deployment yet, the simpler change is `max: 1000`.

**Rationale for 1000 vs. removing entirely:**

- 1000 keeps a safety net against accidental infinite request loops in development
- 1000 accommodates 20+ dataset switches (well beyond realistic usage) — 4 switches = ~180 requests, doubled safety factor = ~360, plus headroom for retries, health checks, and tab-specific fetches (year-month-coverage POSTs) ≈ 1000
- The existing `max: 100` is the right idea (DOS protection), just miscalibrated for the multi-dataset prefetch pattern

### 2.2 No other files changed

The rate limiter config lives entirely in `server/src/index.ts`. No imports, no store changes, no frontend changes.

### 2.3 Test impact

Existing server route tests (`server/tests/routes/*.test.ts`) use `supertest` against the Express `app` directly — they hit the middleware chain including the rate limiter. With `max: 1000`, no existing test should exceed the new limit.

If a test is added that sends >1,000 requests in one test case, it would need to account for the rate limiter. That's unlikely.

---

## 3. Part B: Disable queries during dataset transitions

### 3.1 Problem: `_initialized` never becomes `false`

The `_initialized` flag in the Zustand store gates all window-dependent queries:

```typescript
// useSymbolSummary, useGapStats, useYearMonthCoverage — all share this pattern
enabled: initialized
```

Currently, `_initialized` starts `false`, becomes `true` on the first `initializeWindows()` call, and **never returns to `false`**. When the user switches datasets:

1. `setSelectedDataset(newDs)` + `resetAll()` → store updates
2. Query hooks re-render with new dataset + old pre/post + `_initialized: true` → **queries fire immediately** (the transitional problem)
3. `useInitializeWindows` fetches new windows → `initializeWindows(newDefaults)` → store updates
4. Query hooks re-render with correct values → correct queries fire

If `_initialized` were set to `false` during step 1 and only re-enabled in step 3, the transitional queries in step 2 would be skipped.

### 3.2 Design: A "dataset gate" in the store

Add a `_datasetReady` flag (or repurpose `_initialized`) that becomes `false` when the dataset changes and `true` when the new window config arrives.

**Option A: Repurpose `_initialized`** — simplest, but `_initialized` currently means "app has bootstrapped once." Changing its semantics could break the initial-load UX (where the header needs to know about unavailable offsets).

**Option B: Add `_datasetReady` flag** — separate from `_initialized`. Cleaner separation of concerns:

| Flag | Meaning | Set to `false` when… | Set to `true` when… |
|------|---------|---------------------|--------------------|
| `_initialized` | App bootstrapped at least once | Never (or full reset) | First `initializeWindows()` call |
| `_datasetReady` | Current dataset's windows are loaded | Dataset changes | `initializeWindows()` completes |

Query hooks use `enabled: _initialized && _datasetReady`.

**Recommendation: Option B**. It's a small addition that prevents a semantic tangle.

### 3.3 Store changes: `client/src/store/filterStore.ts`

Add `_datasetReady` to the state and wire it into existing setters:

```typescript
export interface FilterState {
    _initialized: boolean;
    _datasetReady: boolean;          // ← new
    // ... existing fields ...

    setSelectedDataset: (d: string | null) => void;
    initializeWindows: (defaultPre: string | null, defaultPost: string | null) => void;
    // ... existing setters ...
}
```

Initial state: `_datasetReady: false`.

**`setSelectedDataset`**: set `_datasetReady: false` when the dataset actually changes:

```typescript
setSelectedDataset: (d) =>
    set((st) => ({
        selectedDataset: d,
        _datasetReady: st.selectedDataset !== d ? false : st._datasetReady,
    })),
```

(The guard `st.selectedDataset !== d` prevents spurious false-setting on re-renders.)

**`initializeWindows`**: set `_datasetReady: true`:

```typescript
initializeWindows: (defaultPre, defaultPost) =>
    set({
        pre: defaultPre,
        post: defaultPost,
        _initialized: true,
        _datasetReady: true,
    }),
```

**`resetAll`**: preserve `_datasetReady` (it's managed by `setSelectedDataset` and `initializeWindows`). **Important:** `resetAll` must be called *after* `setSelectedDataset` so that `_datasetReady: false` (set by the dataset change guard) is preserved. Both existing call sites (`Header.onChange`, `DatasetUrlSync`) already follow this ordering. Zustand v4 `set()` is synchronous, so `resetAll`'s state updater `(st) => ...` sees the already-updated `_datasetReady`:

```typescript
resetAll: () =>
    set((st) => ({
        ...DEFAULTS,
        pre: st.pre,
        post: st.post,
        selectedDataset: st.selectedDataset,
        _initialized: true,
        _datasetReady: st._datasetReady,   // ← preserve (will be false if setSelectedDataset just ran)
    })),
```

### 3.4 Hook changes: 3 files

Each window-dependent hook adds `_datasetReady` to its `enabled` gate:

**`client/src/hooks/useSymbolSummary.ts`:**

```typescript
const initialized = useFilterStore((s) => s._initialized);
const datasetReady = useFilterStore((s) => s._datasetReady);
// ...
enabled: initialized && datasetReady,
```

**`client/src/hooks/useGapStats.ts`:**

```typescript
const initialized = useFilterStore((s) => s._initialized);
const datasetReady = useFilterStore((s) => s._datasetReady);
// ...
enabled: initialized && datasetReady,
```

**`client/src/hooks/useYearMonthCoverage.ts`:**

```typescript
const initialized = useFilterStore((s) => s._initialized);
const datasetReady = useFilterStore((s) => s._datasetReady);
// ...
enabled: initialized && datasetReady,
```

(Other hooks like `usePresenceData`, `useSymbolEvents`, `useOutsideWindow` are not auto-triggered — they fire on user action, not on dataset change — but adding the gate for consistency is harmless.)

### 3.5 Component changes

`useInitializeWindows` in `client/src/hooks/useInitializeWindows.ts` does not need changes — it already calls `initializeWindows()`, which will now set `_datasetReady: true`.

**Race condition note (rapid dataset switching):** If the user switches datasets before the previous `useAvailableWindows` fetch resolves, the effect may call `initializeWindows()` with the wrong dataset's window defaults (the earlier fetch resolving after a later switch). This causes queries to fire briefly with correct dataset + wrong windows before the correct fetch self-corrects. This is an edge case (requires rapid switch + slow network) and self-resolves on the next render. A future enhancement could add a dataset guard inside the effect:

```typescript
useEffect(() => {
    if (!windows) return;
    // Discard if dataset changed since fetch was initiated
    if (typeof windows._requestedFor === "string" && windows._requestedFor !== dataset) return;
    if (windows.preOffsets.length === 0 && windows.postOffsets.length === 0) return;
    initializeWindows(windows.defaultPre, windows.defaultPost);
}, [windows, initializeWindows, dataset]);
```

This is noted for completeness but is **not required** for this fix — it requires the server to echo back the requested dataset (adds scope).

**Fallback for failed `useAvailableWindows`:** If `GET /api/windows` returns an error (network failure, server crash), `_datasetReady` will remain `false` permanently, and queries will stay disabled with "Loading overview..." shown indefinitely. As a safety net, `initializeWindows()` should still set `_datasetReady: true` even if `defaultPre` / `defaultPost` are `null` — this ensures queries eventually fire (with `null` windows, which return empty data rather than hanging forever). The current `useInitializeWindows` effect already calls `initializeWindows(null, null)` when `windows` is empty, which covers the all-empty-data path but not the fetch-error path. For this fix, the error path is left as-is since `express-rate-limit` errors are the root cause being addressed; a fetch error would indicate a server crash, which is a separate operational concern.

`Header` component does not need changes — the window selectors don't depend on `_datasetReady`. During the brief transition window (<1s typically), `OverviewTab` will show "Loading overview..." while `_datasetReady: false` gates the queries. This is preferable to showing incorrect data from the previous dataset.

### 3.6 What about the `StartupPrefetch`?

`StartupPrefetch` watches `windows` and `dataset`. When `selectedDataset` changes in the store, `useAvailableWindows()` (called without a dataset argument) gets a new store value, creating a new TanStack Query key and re-fetching. During the fetch, `windows` is `undefined` (new cache key, no cached data). The `StartupPrefetch` effect has `[qc, windows, dataset]` as deps. During the transition:

1. `windows` is `undefined` (loading a new key) → effect returns early (no prefetch)
2. `windows` becomes the new dataset's windows → effect fires → prefetch happens

The prefetch should NOT be gated by `_datasetReady` because it needs to run after the windows arrive but before the view queries (to pre-populate the cache). Since it uses `prefetchQuery` (not `useQuery`), it doesn't need an `enabled` gate.

### 3.7 Test impact: frontend

**`client/tests/hooks/useSymbolSummary.test.tsx`** — tests that check `enabled` behavior may need updating to also set `_datasetReady: true`. The current test fixture likely sets `_initialized: true` via `initializeWindows()`.

**`client/tests/hooks/useGapStats.test.tsx`** — same as above.

**`client/tests/store/filterStore.test.ts`** — add tests:

- `_datasetReady` starts `false`
- `initializeWindows()` sets `_datasetReady: true`
- `setSelectedDataset(newDs)` sets `_datasetReady: false` when dataset changes
- `setSelectedDataset(sameDs)` does NOT change `_datasetReady`
- `resetAll()` preserves `_datasetReady`
- `resetAll()` called after `setSelectedDataset(newDs)` keeps `_datasetReady: false` (ordering guard)

**`client/tests/hooks/useSymbolSummary.test.tsx`** — add test for `_datasetReady` isolation:

- `_initialized: true` + `_datasetReady: false` disables query (simulates dataset transition)
- (Same test should be added in `useGapStats.test.tsx` and `useYearMonthCoverage.test.tsx` if those test files exist)

**`client/tests/components/OverviewTab.test.tsx`** — should still work; the test's MSW handlers mock the API, and the rate limiter isn't involved. If the test explicitly sets `_datasetReady: false`, the OverviewTab should show "Loading overview..." (not the error banner).

### 3.8 How Part B interacts with Part A

Part B reduces the number of transitional requests, but the prefetch volume is still ~40 requests per switch. With Part A alone (rate limit raised to 1000), the bug is fixed even without Part B. With Part B alone (transitional queries disabled), the bug is **mitigated** but not fixed — the prefetch still burns 40 requests per switch, so the rate limit would still be hit after 2 switches (40 × 3 = 120 > 100).

**Both fixes should be applied together** for a robust solution.

---

## 4. Implementation order

| Step | File | Change | Risk |
|------|------|--------|------|
| 1 | `server/src/index.ts` | `max: 100` → `max: 1000` | Low |
| 2 | `client/src/store/filterStore.ts` | Add `_datasetReady` flag, wire into `setSelectedDataset`, `initializeWindows`, `resetAll` | Low |
| 3 | `client/src/hooks/useSymbolSummary.ts` | Add `_datasetReady` to `enabled` | Low |
| 4 | `client/src/hooks/useGapStats.ts` | Add `_datasetReady` to `enabled` | Low |
| 5 | `client/src/hooks/useYearMonthCoverage.ts` | Add `_datasetReady` to `enabled` | Low |
| 6 | `client/src/store/filterStore.ts` | Add unit tests for `_datasetReady` behavior | Low |
| 7 | `client/tests/hooks/` | Update hook tests that depend on `enabled` | Low |

**Total estimated effort:** ~1 hour.

---

## 5. Verification

After implementing:

1. **Manual test:** Start `npm run dev`, switch through all 4 datasets in sequence — all plots should load on every dataset.
2. **Rate limit monitoring:** Inspect the `X-RateLimit-Remaining` response header after each switch — it should never approach zero. With `max: 1000` and ~45 requests per switch, 4 switches use ~180 requests (18% of quota), leaving ample headroom.
3. **Transitional query check:** Open browser DevTools Network tab, filter by `/api/`, switch datasets rapidly — there should be no 400 responses during the transition window. Trust that `_datasetReady` gates the hooks; you can also verify in React DevTools that query status shows "disabled" during the transition.
4. **Existing tests:** `npm run test` — all 137 server tests + client tests should pass.
5. **Automated rate-limit verification (optional):** A supertest-based integration test sending 200 requests through `/api/symbol-summary` in sequence and asserting zero 429 responses would provide regression protection. This is not required for the initial fix but should be added to `server/tests/routes/` in a follow-up.

---

## 6. Future consideration: reduce prefetch volume

The `StartupPrefetch` currently prefetches ALL window config combinations for each dataset. With 35 configs and 4 datasets, that's 140 cache entries that may never be viewed. Options for later:

- **Lazy prefetch**: Only prefetch the pre-only configs (5) and the combined configs for the current pre (3–5), deferring others to on-demand.
- **Tab-scoped prefetch**: Prefetch configs needed for the active tab only, prefetch others when tabs switch.
- **Batch endpoint**: Add a `POST /api/prefetch` that returns multiple window configs in one response, amortizing rate-limit overhead.

These are outside the scope of this fix — the rate limit adjustment makes the current prefetch volume sustainable.
