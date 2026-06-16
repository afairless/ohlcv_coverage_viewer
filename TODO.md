# Hardcoded Default Window Offset — Implementation Plan

Eliminate the hardcoded `pre: "24w"` store default so datasets without an
`offset_-24w` directory load correctly instead of hanging on
"Loading overview..." indefinitely.

**Design doc:** `docs/research/hardcoded-default-window-offset-plan.md`

The fix establishes a `_initialized` gating mechanism: pre/post start as
`null`, all window-dependent queries are disabled until `initializeWindows()`
populates the correct values from the server's `GET /api/windows` response.
This eliminates stale defaults, race conditions, and the silent hang.

**Key architectural points:**
- `DEFAULTS` no longer contains `pre`/`post` — these are infrastructure state
- `_initialized: false` gates all 6 window-dependent query hooks via `enabled`
- `useInitializeWindows()` hook fires once when `useAvailableWindows` resolves
- `resetAll()` preserves the current window selection (never resets to stale default)
- `OverviewTab` gets an `isError` safety net for unforeseen edge cases

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | refactor: remove pre/post from DEFAULTS and add _initialized gate | Store changes | `client/src/store/filterStore.ts` — remove pre/post from DEFAULTS, add `_initialized`, `initializeWindows`, update guards in `setPre`/`setPost`, update `resetAll` | unit (existing tests adapt) |
| 2 | feat: add useInitializeWindows hook to bootstrap window state from API | Init hook | `client/src/hooks/useInitializeWindows.ts` (new), `client/src/App.tsx` (wire into `Shell`) | unit |
| 3 | fix: gate window-dependent query hooks behind _initialized | Hook gating | `client/src/hooks/useSymbolSummary.ts`, `useGapStats.ts`, `usePresenceData.ts`, `useScanIntervals.ts`, `useYearMonthCoverage.ts`, `useOutsideWindow.ts` — add `enabled: _initialized` | unit |
| 4 | fix: add isError safety net to OverviewTab | Error handling | `client/src/components/tabs/OverviewTab.tsx` — check `isError` / `gapsError` before loading state | unit |
| 5 | test: add tests for initialization flow, narrow-dataset scenario, and error states | Tests | `client/tests/store/filterStore.test.ts`, `client/tests/hooks/useSymbolSummary.test.tsx`, `client/tests/hooks/useGapStats.test.tsx`, `client/tests/handlers.ts` | unit, smoke |

---

## Commit 1 — Store changes

**Files:** `client/src/store/filterStore.ts`

**Changes (all in one file, applied together via a single edit with non-overlapping hunks):**

1. **Remove `pre` and `post` from `DEFAULTS`.** Delete these two lines:
   ```ts
   pre: "24w" as string | null,
   post: null as string | null,
   ```

2. **Add `_initialized` and `initializeWindows` to the store.** Insert these into
   the `FilterState` interface:
   ```ts
   _initialized: boolean;
   initializeWindows: (defaultPre: string | null, defaultPost: string | null) => void;
   ```

3. **Replace `...DEFAULTS` spread with explicit initial state.** The initial
   `create()` call becomes:
   ```ts
   _initialized: false,
   pre: null,
   post: null,
   ...DEFAULTS,
   ```
   (i.e. `_initialized: false` and `pre: null, post: null` go before `...DEFAULTS`)

4. **Update `setPre`/`setPost` guards** to check `_initialized`:
   ```ts
   setPre: (p) =>
     set((st) => ({ pre: p === null && st.post === null && st._initialized ? st.pre : p })),
   setPost: (p) =>
     set((st) => ({ post: p === null && st.pre === null && st._initialized ? st.post : p })),
   ```
   The `_initialized` check ensures both axes can be `null` during the brief
   uninitialized window before `initializeWindows()` is called.

5. **Add `initializeWindows` action:**
   ```ts
   initializeWindows: (defaultPre, defaultPost) =>
     set({ pre: defaultPre, post: defaultPost, _initialized: true }),
   ```

6. **Update `resetAll`** to preserve the current window:
   ```ts
   resetAll: () =>
     set((st) => ({
       _initialized: false,
       pre: null,
       post: null,
       ...DEFAULTS,
       pre: st.pre,
       post: st.post,
       _initialized: true,
     })),
   ```
   The ordering: blank slate → DEFAULTS (no pre/post anymore) → explicit
   preservation of current window → re-activate queries.

**Tests to update (same commit):**
- `'starts with defaults'` — now asserts `_initialized: false`, `pre: null`, `post: null`
- `'resetAll restores defaults'` — now asserts `pre`/`post` are preserved
- `'setPre/setPost enforce at-least-one constraint'` — logic changes: the guard
  only activates after `_initialized`. Must call `initializeWindows` before testing the guard,
  or test with an explicit `set()` to set `_initialized: true`.
- Add new tests: `'_initialized starts false'`, `'initializeWindows sets values and _initialized true'`,
  `'setPre guard allows both null before initialization'`, `'resetAll preserves window selection'`

---

## Commit 2 — Init hook

**Files:**
- `client/src/hooks/useInitializeWindows.ts` (new)
- `client/src/App.tsx` (modify)

**`useInitializeWindows.ts`** — fires `initializeWindows(defaultPre, defaultPost)`
once when `useAvailableWindows()` resolves:
```ts
import { useEffect } from 'react';
import { useAvailableWindows } from './useAvailableWindows';
import { useFilterStore } from '../store/filterStore';

export function useInitializeWindows() {
  const { data: windows } = useAvailableWindows();
  const initializeWindows = useFilterStore((s) => s.initializeWindows);

  useEffect(() => {
    if (!windows) return;
    // No windows at all — Header shows error banner, queries stay disabled
    if (windows.preOffsets.length === 0 && windows.postOffsets.length === 0) return;
    initializeWindows(windows.defaultPre, windows.defaultPost);
  }, [windows, initializeWindows]);
}
```

**`App.tsx`** — call `useInitializeWindows()` inside `Shell`:
```tsx
import { useInitializeWindows } from './hooks/useInitializeWindows';

function Shell() {
  useInitializeWindows();          // ← added here
  const { data: windows } = useAvailableWindows();
  return (
    <>
      <StartupPrefetch />
      <Header />
      <div style={{ display: 'flex', height: 'calc(100vh - 130px)' }}>
        <Sidebar />
        <Tabs windows={windows} />
      </div>
    </>
  );
}
```

Note: The `useInitializeWindows()` call is placed before `useAvailableWindows()`
in the body but since TanStack Query deduplicates by query key, both share the
same network request. No double fetch.

**Tests (hook):**
- Render `useInitializeWindows` in a wrapper with `QueryClientProvider`.
- Mock `useAvailableWindows` data to return a windows fixture.
- Assert `useFilterStore.getState()._initialized` becomes `true` and
  `pre`/`post` are set to `defaultPre`/`defaultPost`.
- When `windows` returns `null` (loading), assert `_initialized` stays `false`.
- When both offset lists are empty, assert `_initialized` stays `false`.

---

## Commit 3 — Gate query hooks behind `_initialized`

**Files (6 hooks, all in `client/src/hooks/`):**
- `useSymbolSummary.ts`
- `useGapStats.ts`
- `usePresenceData.ts`
- `useScanIntervals.ts`
- `useYearMonthCoverage.ts`
- `useOutsideWindow.ts`

Each hook reads `_initialized` from the store and adds `enabled: _initialized`
(or `enabled: _initialized && symbols.length > 0` for `usePresenceData`).

**Template (same pattern for all 6):**
```ts
export function useSymbolSummary(configOverride?: WindowConfig) {
  const pre = useFilterStore((s) => s.pre);
  const post = useFilterStore((s) => s.post);
  const initialized = useFilterStore((s) => s._initialized);
  const cfg = configOverride ?? { pre, post };
  return useQuery({
    queryKey: ['symbolSummary', cfg.pre ?? 'null', cfg.post ?? 'null'],
    queryFn: () => api.symbolSummary(cfg),
    enabled: initialized,                       // ← added
    staleTime: Infinity,
  });
}
```

`usePresenceData` gets `enabled: initialized && symbols.length > 0`.

**Rationale:** When `enabled: false`, TanStack Query returns `data: undefined`
with `fetchStatus: 'idle'`. All existing consumers that check `!data` for the
loading state continue to work — they show their loading/empty state until
initialization completes. Once initialized, queries fire once with correct
values and never encounter the 400 error.

**Existing consumers affected (all already handle `undefined` correctly):**
- `OverviewTab` — checks `!rows || !gaps` → shows loading ✓
- `GlobalStats` (via `useGlobalStats`) — returns `null` on `!allSymbols || !gapStats` → consumer shows "Loading..." ✓
- `useSymbolTabDateRange` — returns `null` when inputs are undefined ✓
- `useOrderedSelectedSymbols` — parent tab handles it ✓

**Tests (update existing hook tests):**
- Current hook tests (`useSymbolSummary`, `useGapStats`) assert `isSuccess === true`.
  They need a store pre-initialized with `_initialized: true` and valid pre/post
  values so the queries actually fire.
- Add a test: when `_initialized` is `false`, the query is NOT triggered
  (assert `fetchStatus === 'idle'` and `data === undefined`).

---

## Commit 4 — OverviewTab error safety net

**File:** `client/src/components/tabs/OverviewTab.tsx`

Add `isError` destructuring alongside the existing loading check:
```tsx
const { data: rows, isError } = useSymbolSummary();
const { data: gaps, isError: gapsError } = useGapStats();

if (isError || gapsError) {
  return <div>Failed to load symbol data. Check the window selection.</div>;
}
if (!rows || !gaps) return <div>Loading overview...</div>;
```

This is a safety net. The `enabled: _initialized` guard from Commit 3 should
prevent the 400 error on startup. But if the error occurs for any other reason
(e.g. network failure, server restart after initialization), the user sees a
clear error message instead of "Loading overview..." indefinitely.

**Tests:**
- Render `OverviewTab` with MSW returning a 400 error for the active window.
- Assert the error message is shown.
- Render with MSW returning valid data (normal path — still works).

---

## Commit 5 — Tests for initialization flow and edge cases

**Files:**
- `client/tests/handlers.ts` — add `narrowWindowsFixture`
- `client/tests/store/filterStore.test.ts` — new tests for initialization flow
- `client/tests/hooks/useSymbolSummary.test.tsx` — test `enabled: _initialized` behavior
- `client/tests/hooks/useGapStats.test.tsx` — test `enabled: _initialized` behavior

**Test scenarios to add:**

| Test | File | What it asserts |
|------|------|-----------------|
| `_initialized` starts as `false` | `filterStore.test.ts` | `pre: null`, `post: null`, `_initialized: false` |
| `initializeWindows` sets correct values | `filterStore.test.ts` | After call, `pre="4w", post="1d", _initialized: true` |
| `setPre` allows both null before init | `filterStore.test.ts` | Before `_initialized`, setting `setPre(null)` when post=null works |
| `setPre` blocks both null after init | `filterStore.test.ts` | After `initializeWindows`, `setPre(null)` is blocked when post=null |
| `resetAll` preserves window selection | `filterStore.test.ts` | After `setPre("2w")` then `resetAll`, `pre` is still `"2w"` |
| Query disabled before `_initialized` | `useSymbolSummary.test.tsx` | `fetchStatus: 'idle'`, `data: undefined` |
| Query fires after `initializeWindows` | `useSymbolSummary.test.tsx` | Store initialized → query resolves with fixture data |
| Narrow-windows dataset loads correctly | Integration (smoke test) | MSW returns `narrowWindowsFixture`, symbols load, no hang |

**`handlers.ts` additions:**
```ts
export const narrowWindowsFixture = {
  preOffsets: ["1w", "2w", "4w"],
  postOffsets: ["1d", "2d", "3d", "1w", "2w"],
  defaultPre: "4w",
  defaultPost: "1d",
};
```

---

## Rollback plan

Each commit is independently revertible. If a regression is discovered:

| Commit | Revert command | What you get back |
|--------|----------------|-------------------|
| 5 | `git revert HEAD~0` | Original test suite |
| 4 | `git revert HEAD~1` | OverviewTab without isError check |
| 3 | `git revert HEAD~2` | Queries fire immediately (pre-`_initialized` behavior) |
| 2 | `git revert HEAD~3` | No init hook; store never initialized |
| 1 | `git revert HEAD~4` | Full hardcoded `pre: "24w"` default restored |

Reverting commit 1 (store changes) would break commits 2–5 since they depend on
`_initialized` and the new `initializeWindows` action. If reverting commit 1,
revert all 5 commits in reverse order.