# Hardcoded Default Window Offset

## Problem

When the `output` directory contains scan data that doesn't include an
`offset_-24w` subdirectory (e.g. data from `output_EARNINGS_OLD02_CURRENT`),
the app never loads symbols and shows "Loading overview..." indefinitely —
without any error message.

## Background

The app has two pre-SymbolEvent offset systems:

| System | Location | How it works |
|--------|----------|--------------|
| **Runtime discovery** | `server/src/windows.ts` | Scans the filesystem for `offset_*` directories. Returns `defaultPre` = widest available pre-SymbolEvent offset. |
| **Store default** | `client/src/store/filterStore.ts` | Hardcoded `pre: "24w"` in `DEFAULTS`. |

The runtime discovery is authoritative: the server only accepts offsets that
exist on disk. The store default, however, is hardcoded independently and is
never validated against the server.

## Chain of events

```
┌──────────────────────────────────────────────────────────────────┐
│ 1. App starts                                                   │
│    store = { pre: "24w", post: null }  (hardcoded)              │
├──────────────────────────────────────────────────────────────────┤
│ 2. GET /api/windows returns                                      │
│    { preOffsets: ["1w","2w","4w"], defaultPre: "4w", ... }      │
│                                                                  │
│    ⚠️  No frontend code initialises the store from              │
│       defaultPre/defaultPost                                     │
├──────────────────────────────────────────────────────────────────┤
│ 3. useSymbolSummary() → api.symbolSummary({pre:"24w",post:null}) │
│    → GET /api/symbol-summary?pre=24w&post=null                   │
├──────────────────────────────────────────────────────────────────┤
│ 4. Server's parseWindowConfig(q)                                 │
│    calls discoverWindows() → preOffsets = ["1w","2w","4w"]       │
│    "24w" NOT in preOffsets → returns null (→ HTTP 400)           │
├──────────────────────────────────────────────────────────────────┤
│ 5. Client receives 400 error                                     │
│    TanStack Query retries once, then enters error state          │
│    data = undefined, isError = true                              │
├──────────────────────────────────────────────────────────────────┤
│ 6. OverviewTab: if (!rows || !gaps) return <div>Loading...</div> │
│    rows is undefined → shows "Loading overview..." forever       │
│    ⚠️  Error state is never checked — no error message shown     │
└──────────────────────────────────────────────────────────────────┘
```

## Summary of what's actually wrong

- The **data** in `output_EARNINGS_OLD02_CURRENT` is fully compatible
  (same schemas, same column types, queries work correctly).
- The **store default** (`pre: "24w"`) is wrong for any dataset without an
  `offset_-24w` directory.
- The **frontend never reads `defaultPre`** from `/api/windows` to
  initialise the store.
- The **OverviewTab silently hangs** because it only checks `!data` for
  the loading state, not `isError`.

## Verified: data compatibility

| Check | Result |
|-------|--------|
| Column schemas (all 4 parquet types) | Identical (VARCHAR, DATE, BOOLEAN, UINTEGER, DOUBLE) |
| Symbol-summary query on `offset_-4w` | 9,666 rows, 21ms — works correctly |
| Gap-stats query on `offset_-4w` | Works correctly (tested) |
| Categories parquet | Exists and readable |

## Fix

The fix is a coordinated set of changes across the store, hooks, and
components. The core insight is that `pre`/`post` are **infrastructure
state** (tied to the dataset on disk), not user-preference defaults.
They should never sit in `DEFAULTS`.

### Architecture of the fix

```
┌──────────────────────────────────────────────────────────────────────┐
│ Before:                                                              │
│                                                                      │
│  DEFAULTS { pre: \"24w\", ... }  ← stale for most datasets            │
│      ↓                                                                │
│  Store initial state ← queries fire immediately with wrong value     │
│      ↓                                                                │
│  Server 400 → TanStack error → OverviewTab hangs (no isError check)  │
└──────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────┐
│ After:                                                               │
│                                                                      │
│  DEFAULTS { ... }        ← pre/post REMOVED from defaults           │
│      ↓                                                               │
│  Store initial state     ← pre:null, post:null, _initialized:false   │
│      ↓                                                               │
│  All queries: enabled:false  ← no network requests yet               │
│      ↓                                                               │
│  GET /api/windows resolves                                           │
│      ↓                                                               │
│  initializeWindows(defaultPre, defaultPost)                          │
│      → pre=valid, post=valid, _initialized=true                      │
│      → queries enable, fire once with correct values                 │
│      → no error flash, no retries, no stale data                     │
└──────────────────────────────────────────────────────────────────────┘
```

### Change 1 — Remove `pre`/`post` from `DEFAULTS`

Delete `pre` and `post` from the `DEFAULTS` object. These are not defaults
— they are dataset-infrastructure state. The store initial state explicitly
sets them to `null`.

**`client/src/store/filterStore.ts`:**

```ts
export const DEFAULTS = {
    // pre and post removed — they are infrastructure state, not defaults
    selectedSymbols: [] as string[],
    selectedCategories: [] as string[],
    coverageRange: [0, 1] as [number, number],
    dateRange: null as [string, string] | null,
    scanIntervalsRange: [0, Number.POSITIVE_INFINITY] as [number, number],
    gapThreshold1: 5,
    gapThreshold2: 21,
    topNMode: null as \"highest\" | \"lowest\" | null,
    topN: 20,
    symbolSearch: \"\",
    plotNScope: \"filtered\" as \"filtered\" | \"selected\",
    plotIScope: \"filtered\" as \"filtered\" | \"selected\",
    symbolSort: null as SymbolSortSpec | null,
    activeSymbol: null as string | null,
};
```

### Change 2 — Add `_initialized` flag and `initializeWindows` action to the store

Add an internal `_initialized` flag and a one-shot `initializeWindows`
action that atomically sets both window values and marks the store ready.

**`client/src/store/filterStore.ts`:**

```ts
export interface FilterState {
    // Internal — tracks whether windows have been initialised from the API
    _initialized: boolean;

    pre: string | null;
    post: string | null;
    // … all other fields unchanged …

    initializeWindows: (defaultPre: string | null, defaultPost: string | null) => void;
    // …
}

export const useFilterStore = create<FilterState>((set) => ({
    // Infrastructure state (not in DEFAULTS)
    _initialized: false,
    pre: null,
    post: null,

    // User defaults
    ...DEFAULTS,

    // Actions
    setPre: (p) =>
        set((st) => ({
            // Guard only activates after initialisation — prevents both axes
            // from being turned off simultaneously during normal interaction.
            pre: p === null && st.post === null && st._initialized ? st.pre : p,
        })),
    setPost: (p) =>
        set((st) => ({
            post: p === null && st.pre === null && st._initialized ? st.post : p,
        })),

    initializeWindows: (defaultPre, defaultPost) =>
        set({
            pre: defaultPre,
            post: defaultPost,
            _initialized: true,
        }),

    resetAll: () =>
        set((st) => ({
            // Start from scratch, then apply defaults, then preserve windows
            pre: null,
            post: null,
            _initialized: false,
            ...DEFAULTS,
            pre: st.pre,        // preserve current window selection
            post: st.post,      // preserve current window selection
            _initialized: true, // re-activate queries
        })),
    // … all other actions unchanged …
}));
```

**Key design decisions:**

- `_initialized` is not in `DEFAULTS` — it's internal state management, not
  a configurable user default.
- `resetAll` explicitly manages `pre`/`post`/`_initialized` in three layers:
  blank slate → DEFAULTS → preserved overrides. This is clearer than
  relying on `st.pre`/`st.post` to survive the `...DEFAULTS` spread.
- The `setPre`/`setPost` guard now checks `_initialized`. During the brief
  uninitialized window, both values can be `null` without triggering the
  guard. After initialization, the guard prevents the user from turning
  both axes off (which would be an invalid server request).

### Change 3 — Add `initializeWindows` call in `Shell`

Instead of `InitWindows` as a separate component (which adds an unnecessary
fiber), integrate the init call directly into `Shell` alongside the existing
`StartupPrefetch` pattern — or use a custom hook.

**`client/src/App.tsx` (or a new `useInitializeWindows.ts` hook):**

```ts
function useInitializeWindows() {
    const { data: windows } = useAvailableWindows();
    const initializeWindows = useFilterStore((s) => s.initializeWindows);

    useEffect(() => {
        if (!windows) return;
        // No windows at all — queries stay disabled, Header shows error banner
        if (windows.preOffsets.length === 0 && windows.postOffsets.length === 0) {
            return;
        }
        initializeWindows(windows.defaultPre, windows.defaultPost);
    }, [windows, initializeWindows]);
}
```

Called from `Shell`:

```ts
function Shell() {
    useInitializeWindows();          // ← added
    const { data: windows } = useAvailableWindows();
    return (
        <>
            <StartupPrefetch />
            <Header />
            …
        </>
    );
}
```

**Why this works for all dataset shapes:**

| Dataset | `defaultPre` | `defaultPost` | `initializeWindows()` | Queries fire with |
|---------|-------------|--------------|----------------------|-------------------|
| Dual-axis (e.g. S1) | `"24w"` | `"1d"` | `init("24w","1d")` | `pre=24w&post=1d` ✓ |
| Pre-only | `"4w"` | `null` | `init("4w",null)` | `pre=4w&post=null` ✓ |
| Post-only | `null` | `"1d"` | `init(null,"1d")` | `pre=null&post=1d` ✓ |
| No windows | `null` | `null` | skips (early return) | queries stay disabled ✓ |

The post-only / pre-only blind spot from the previous draft is eliminated
because `initializeWindows` is called unconditionally (skipped only when
both lists are empty). The `null`-vs-empty-string confusion is also gone —
there is no `pre ?? ''` anywhere.

### Change 4 — Add `enabled: _initialized` to all window-dependent query hooks

Every hook that reads `pre`/`post` from the store must gate its query with
`enabled: _initialized`. This prevents network requests during the brief
window before `initializeWindows` is called.

**Six hooks need this change** (all in `client/src/hooks/`):

| Hook | Current `enabled` | New `enabled` |
|------|-------------------|---------------|
| `useSymbolSummary` | (none) | `_initialized` |
| `useGapStats` | (none) | `_initialized` |
| `usePresenceData` | `symbols.length > 0` | `_initialized && symbols.length > 0` |
| `useSymbolEvents` | (none) | `_initialized` |
| `useYearMonthCoverage` | (none) | `_initialized` |
| `useOutsideWindow` | (none) | `_initialized` |

Each hook reads `_initialized` from the store:

```ts
export function useSymbolSummary(configOverride?: WindowConfig) {
    const pre = useFilterStore((s) => s.pre);
    const post = useFilterStore((s) => s.post);
    const initialized = useFilterStore((s) => s._initialized);
    const cfg = configOverride ?? { pre, post };
    return useQuery({
        queryKey: ['symbolSummary', cfg.pre ?? 'null', cfg.post ?? 'null'],
        queryFn: () => api.symbolSummary(cfg),
        enabled: initialized,
        staleTime: Infinity,
    });
}
```

**Rationale:** When `enabled: false`, TanStack Query returns `data: undefined`
with `fetchStatus: 'idle'`. All existing consumers that check `!data` for
the loading state continue to work — they show "Loading overview..." until
initialization completes. Once initialized, queries fire once with correct
values and never experience the 400 error.

The consumer components that inherit this automatically:
- `OverviewTab` — shows loading via `!rows || !gaps` ✓
- `GlobalStats` (via `useGlobalStats` → `useSymbolSummary` + `useGapStats`) — returns null for loading ✓
- `useOrderedSelectedSymbols` — their data is undefined; the parent tab handles it ✓
- `useSymbolTabDateRange` — returns null when inputs are undefined ✓

**No component changes needed** for the loading state — it's handled naturally.

### Change 5 — Modify `resetAll` to preserve window selection (updated)

Already described in Change 2's `resetAll` implementation above. The
preservation is explicit and `DEFAULTS` no longer contains `pre`/`post`,
so there's no stale-default hazard.

### Change 6 — Show error in the OverviewTab (safety net)

Even though the `enabled` guard means the 400 error should never occur on
startup, an `isError` check still provides a safety net for unforeseen
edge cases (e.g. network failure after initialization, server restart).

**`client/src/components/tabs/OverviewTab.tsx`:**

```ts
const { data: rows, isError } = useSymbolSummary();
const { data: gaps, isError: gapsError } = useGapStats();

if (isError || gapsError) {
    return <div>Failed to load symbol data. Check the window selection.</div>;
}
if (!rows || !gaps) return <div>Loading overview...</div>;
```

The `isError` destructuring is included — the plan's earlier draft omitted it.

### Change 7 — Add a custom hook for `useInitializeWindows` instead of a component

Using a custom hook (`useInitializeWindows` from Change 3) instead of a
`<InitWindows />` component avoids polluting the render tree with a no-op
fiber. This is more idiomatic for side-effect-only initialization.

### Change 8 — Update tests

The existing MSW handlers in `client/tests/handlers.ts` always set
`defaultPre: "24w"`. Add a test scenario for a dataset *without* `-24w`:

```ts
// client/tests/handlers.ts — add this alongside the existing handler
export const narrowWindowsFixture = {
    preOffsets: ["1w", "2w", "4w"],
    postOffsets: ["1d", "2d", "3d", "1w", "2w"],
    defaultPre: "4w",
    defaultPost: "1d",
};
```

New tests to add:

| Test | File | What it asserts |
|------|------|-----------------|
| Initial state has `_initialized: false` | `filterStore.test.ts` | pre/post are null, queries are blocked |
| `initializeWindows` sets correct values | `filterStore.test.ts` | pre="4w", post="1d", `_initialized: true` |
| `resetAll` preserves window | `filterStore.test.ts` | After setPre("2w") + resetAll, pre is still "2w" |
| Query is disabled before `_initialized` | `hooks/useSymbolSummary.test.tsx` | No network request fired |
| Query fires after `initializeWindows` | `hooks/useSymbolSummary.test.tsx` | Network request fired with correct params |
| Dataset without -24w loads correctly | Integration/E2E | Symbols load, no "Loading overview..." hang |

### Summary of all changes

| Change | File(s) | Description |
|--------|---------|-------------|
| 1 | `client/src/store/filterStore.ts` | Remove `pre`/`post` from `DEFAULTS` |
| 2 | `client/src/store/filterStore.ts` | Add `_initialized`, `initializeWindows`, update guard in `setPre`/`setPost`, update `resetAll` |
| 3 | `client/src/App.tsx` (or new hook) | Add `useInitializeWindows()` that calls `initializeWindows(defaultPre, defaultPost)` |
| 4 | 6 hooks in `client/src/hooks/` | Add `enabled: _initialized` to all `useQuery` calls that depend on pre/post |
| 5 | `client/src/store/filterStore.ts` | `resetAll` preserves window selection (done in Change 2) |
| 6 | `client/src/components/tabs/OverviewTab.tsx` | Add `isError` / `gapsError` safety net |
| 7 | `client/src/App.tsx` | Custom hook instead of `<InitWindows />` component |
| 8 | `client/tests/` | New test fixtures and test cases for no-24w dataset, init flow, resetAll preservation |

**Benefits of this combined approach over the original plan:**

1. ✅ **No stale default** — `DEFAULTS` is clean, no `\"24w\"` lying around
2. ✅ **No error flash** on startup — queries are `enabled: false` until initialized
3. ✅ **Post-only / pre-only datasets handled** — `initializeWindows` is unconditional
4. ✅ **No `?? ''`** — `null` is treated correctly as \"valid off\" state
5. ✅ **No race conditions** — initialization is atomic via `initializeWindows`
6. ✅ **`setPre`/`setPost` guard still works** for normal user interaction (stops `null+null`)
7. ✅ **`resetAll` preserves window** — good UX, no stale default to fight
8. ✅ **Safety net** remains if anything slips through
9. ✅ **Tests cover edge cases** — no-24w, post-only, init flow, resetAll", "oldText": "## Fix\n\nThree changes, applied together:\n\n### Change 1 — Initialise store from API\n\nAdd a one-time `useEffect` in `App.tsx` (or `Shell`) after\n`useAvailableWindows()` resolves that sets the store's `pre`/`post` to\n`defaultPre`/`defaultPost` if the current values are invalid for the\ndiscovered dataset.\n\n```ts\nfunction InitWindows() {\n  const { data: windows } = useAvailableWindows();\n  const pre = useFilterStore((s) => s.pre);\n  const post = useFilterStore((s) => s.post);\n  const setPre = useFilterStore((s) => s.setPre);\n  const setPost = useFilterStore((s) => s.setPost);\n\n  useEffect(() => {\n    if (!windows) return;\n    // Only initialise if the current values are invalid for this dataset\n    if (windows.preOffsets.length > 0 && !windows.preOffsets.includes(pre ?? '')) {\n      setPre(windows.defaultPre);\n    }\n    if (windows.postOffsets.length > 0 && !windows.postOffsets.includes(post ?? '')) {\n      setPost(windows.defaultPost);\n    }\n  }, [windows]); // eslint-disable-line react-hooks/exhaustive-deps\n\n  return null;\n}\n```\n\n**Rationale:** Fixes the problem for any dataset with different offset\ncoverage. The user's manual selection is preserved when valid in the\ncurrent dataset.\n\n### Change 2 — Modify `resetAll` to preserve the current window selection\n\nThe hardcoded `DEFAULTS.pre = \"24w\"` means `resetAll()` restores a value\nthat is wrong for datasets without `offset_-24w`. Simply setting `pre`/`post`\nto `null` doesn't help — the server rejects `pre=null&post=null` the same as\nan unknown offset, and worse, it introduces a spurious bad request on healthy\ndatasets (where `resetAll` previously worked fine).\n\nInstead, modify `resetAll` to **preserve** the current `pre`/`post` selection\nwhile resetting everything else to defaults:\n\n```ts\nresetAll: () => set((st) => ({\n    ...DEFAULTS,\n    pre: st.pre,\n    post: st.post,\n})),\n```\n\nThis way:\n- On a **healthy dataset** (e.g. S1 with `-24w`): `resetAll` leaves the valid\n  window untouched — zero change in behavior.\n- On a **dataset without `-24w`**: `InitWindows` (Change 1) already corrected\n  `pre` to `defaultPre` (e.g. `\"4w\"`), and `resetAll` preserves it — no bad\n  request fires.\n- All other filter state (categories, coverage range, top-N, search, etc.)\n  resets to defaults as expected.\n\n**Rationale:** Completely eliminates the stale-default flash during\n`resetAll` without introducing any regression for healthy datasets. The\nwindow selection is now treated as infrastructure state (always valid for\nthe current dataset), not something the user resets.\n\n### Change 3 — Show error in the OverviewTab\n\nAdd an `isError` check alongside `!data` so the user sees a clear message\nwhen the window config is invalid.\n\n```tsx\nif (isError) return <div>Failed to load symbol data. Check the window selection.</div>;\nif (!rows || !gaps) return <div>Loading overview...</div>;\n```\n\n**Rationale:** Safety net for any remaining edge cases where the window\nconfig is invalid. Without it, the app hangs on \"Loading overview...\"\nforever with no error message.\n\nChanges 1 and 2 together prevent the problem entirely and eliminate the\nstale-default flash. Change 3 ensures the bug can never reappear silently."}]