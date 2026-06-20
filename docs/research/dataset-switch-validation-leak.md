# Dataset-Switch Validation Leak — Architectural Retrospective

**Document date:** 2026-06-19  
**Status:** Draft  
**Topic:** Design patterns that would have prevented `parseWindowConfig()` from validating window offsets against the wrong dataset

---

## 1. Background

The multi-dataset feature (see `multi-dataset-support-plan.md`) extended the data layer (`db.ts`, query functions, routes) to accept an optional `dataset` parameter. Routes extracted the dataset from the request via `parseDataset(req.query.dataset)` and passed it to query functions, which resolved parquet paths against the named dataset's directory via `getDatasetDir(dataset)`.

However, `parseWindowConfig()` — a shared utility that validates `pre`/`post` window offsets and returns a 400 on mismatch — was **not** made dataset-aware. It always called `getActiveDir()`, which returns the **first** dataset's path. When a user switched to a dataset with different window offsets, valid offsets for the new dataset failed validation because they did not exist in the first dataset's directory.

The fix (commit `5a6bf69`) added an optional `dataset` parameter to `parseWindowConfig()` and threaded it through all call sites. This document reviews what architectural patterns could have prevented the bug in the first place.

---

## 2. Candidate changes

---

### 2a. Single authoritative window-resolution function

Currently window discovery exists in two places:

| Location | Dataset-aware? |
|----------|---------------|
| `server/src/routes/windows.ts` `/api/windows` handler | ✅ Yes — uses `getDatasetDir(dataset)` when dataset param is present |
| `server/src/routes/parseWindowConfig.ts` | ❌ No (before fix) — always used `getActiveDir()` |

`db.ts` already has a single shared pair (`prePath`/`postPath`) that routes path resolution through a dataset-aware function. If window discovery followed the same pattern — a single `resolveWindows(dataset?)` function — both call sites would share the same logic by construction.

```typescript
// Hypothetical shared module
export function resolveWindows(dataset?: string): { pre: string[]; post: string[] } {
  const dir = dataset ? getDatasetDir(dataset) : getActiveDir();
  if (!dir) return { pre: [], post: [] };
  return discoverWindows(dir);
}
```

**Pros:**

- Eliminates the possibility of one call site being dataset-aware and another not — the single function is the only path for window discovery.
- Mirror of the existing `prePath`/`postPath` pattern in `db.ts`, making the architecture consistent.
- Easy to test in isolation with different dataset arguments and fixture directories.
- The `/api/windows` handler and `parseWindowConfig` would both use it, so they'd always agree.

**Cons:**

- Adds one more indirection layer over the already-simple `discoverWindows()` (which is just a `readdirSync` wrapper).
- Does not prevent a future developer from calling `discoverWindows(getActiveDir())` directly instead of the shared function — relies on convention.
- If `discoverWindows` ever needs call-site-specific behaviour (unlikely for a directory scanner), the shared function would need to grow parameters.

**Difficulty:** **Easy** (~30 minutes). Extract the `dataset ? getDatasetDir(dataset) : getActiveDir()` pattern from the `/api/windows` handler and `parseWindowConfig` into a new shared function in a new or existing module. Both call sites shrink to a single call. No behaviour change, test coverage already exists for both call sites.

---

### 2b. Rename `getActiveDir()` to signal "first dataset" semantics

`getActiveDir()` is a hangover from the single-dataset era. Its name sounds like "the directory the app is currently using" — which, in a multi-dataset world, is ambiguous. Every dataset is "active" when the user selects it. But `getActiveDir()` returns the **first** dataset's directory regardless of selection.

```typescript
// Current — misleading name
export function getActiveDir(): string | null {
  return _activeDir;  // first dataset's path
}

// Proposed — honest about what it returns
export function getFirstDatasetDir(): string | null {
  return _activeDir;
}
```

**Pros:**

- Makes the single-dataset fallback explicit at every call site. A developer reading `getFirstDatasetDir()` immediately knows this is the legacy behaviour, not the dataset-switching path.
- Lowers the mental model cost when reviewing code — you no longer need to remember that "getActiveDir" really means "first dataset, not necessarily the one the user picked".
- Zero behavioural changes — just a rename.

**Cons:**

- Affects every call site that uses it (`db.ts`, `parseWindowConfig.ts`, `windows.ts`, `startupSource.ts`), plus any imports in tests. Mechanical change but touches many files.
- Does not prevent misuse on its own — a developer could still call `getFirstDatasetDir()` where they should be using `getDatasetDir(dataset)`. It only makes the intent clearer.

**Difficulty:** **Easy** (~15 minutes rename + update imports). Purely mechanical. Add `/** @deprecated Use getDatasetDir(dataset) or resolveDatasetDir() instead. */` to the old name if backward compat is a concern during the transition.

---

### 2c. Keep `getActiveDir()` internal — do not export it

A stronger version of 2b: instead of just renaming, make `getActiveDir()` a private detail of a single "resolve directory" module. Routes and query functions would never import it directly — they'd always call a function that either takes a dataset name or explicitly opts into the first-dataset fallback.

```typescript
// startupSource.ts — no longer exports getActiveDir()
function getActiveDir(): string | null { ... }

// New shared module — the ONLY way to get a directory
export function resolveDir(dataset?: string): string | null {
  if (dataset) return getDatasetDir(dataset);
  return getActiveDir();  // internal, not importable
}
```

**Pros:**

- **Structural guarantee** — you cannot accidentally use the first dataset's directory when dataset-aware resolution is required. The compiler won't let you import `getActiveDir`.
- Every call site is forced to make the dataset-vs-fallback decision explicitly by either passing a dataset or not.
- Eliminates the class of bug where a developer adds a new route and forgets to make it dataset-aware because `getActiveDir` was sitting there, ready to use.

**Cons:**

- Tightens coupling — all directory resolution flows through one function. If a call site ever needs a genuinely different resolution strategy (unlikely), it would have to add parameters or a new export.
- Call sites that need the legacy fallback (like the no-data error path in `autofallback.test.ts`) still get it, but it's less visible.
- Still possible to misuse by calling `resolveDir()` without a dataset when a dataset-aware one was intended — but the function name is neutral rather than misleading.

**Difficulty:** **Medium** (~1 hour). Requires:

1. Removing the `getActiveDir` export and adding `resolveDir` (or similar) to a shared module.
2. Updating all import sites in `db.ts`, `parseWindowConfig.ts`, `windows.ts`, and any test helpers that import it.
3. Updating tests that mock or spy on `getActiveDir` to use the new function name.
4. Verifying that the no-data fallback paths still work (they call `resolveDir()` with no dataset, which falls through to the internal `getActiveDir()`).

---

### 2d. Route-level middleware for dataset-aware config parsing

Currently every route handler manually runs two steps in sequence:

```typescript
// Every route handler — easy to get wrong
const dataset = parseDataset(req.query.dataset);
const config = parseWindowConfig(req.query, dataset ?? undefined);
```

A middleware could extract the validated dataset and parsed window config once and attach them to the request:

```typescript
// Middleware — one place to get it right
router.use((req, res, next) => {
  req.parsedDataset = parseDataset(req.query.dataset) ?? undefined;
  req.windowConfig = parseWindowConfig(req.query, req.parsedDataset);
  if (!req.windowConfig) return res.status(400).json({ error: 'invalid window config' });
  next();
});
```

Then routes become:

```typescript
// No way to forget the dataset — it's already on req
router.get('/symbol-summary', async (req, res, next) => {
  const data = await cached(..., () =>
    querySymbolSummary(req.windowConfig, undefined, req.parsedDataset),
  );
  res.json(data);
});
```

**Pros:**

- **Structural guarantee** — the dataset and window config are parsed exactly once per request, in one place. A new route cannot accidentally skip dataset awareness because both `parsedDataset` and `windowConfig` are provided by the middleware.
- Eliminates the repetitive `parseDataset`+`parseWindowConfig` boilerplate from every route handler (12 call sites across coverage, gaps, presence).
- Centralized error handling — the 400 response for invalid window config is in one place, consistent across all routes.
- Makes it obvious where request-scoped state lives, easier to extend later (e.g., adding user authentication).

**Cons:**

- Some routes do not need window config at all (`/api/categories`, `/api/datasets`, `/api/health`). The middleware must either be scoped to specific routes or include an opt-out mechanism.
- The body-parameter variants (POST routes) merge `req.body` into the query values before parsing. The middleware would need special handling for POST routes or the merge would need to happen in the middleware as well (adding complexity).
- Changes the request type — requires augmenting Express's `Request` type with `.parsedDataset` and `.windowConfig` properties. This is standard Express practice but adds ceremony.
- POST endpoints like `/year-month-coverage` with body-based symbol filters still need access to `req.body`, which the middleware doesn't affect — but the merge logic (`{ ...req.query, ...(req.body as object) }`) would need to move into the middleware or a wrapper.
- Tests would need to be updated if they exercise routes directly rather than the middleware.

**Difficulty:** **Medium-Hard** (~2-3 hours). Requires:

1. Augmenting the Express `Request` type via module augmentation (a `.d.ts` file).
2. Creating the middleware function.
3. Applying it to all window-dependent route groups (coverage, gaps, presence) but not to categories, datasets, health.
4. Handling the POST body merge pattern — either the middleware checks `req.method` and merges, or POST routes call a different middleware, or the merge moves into a post-middleware step.
5. Updating route tests — most use `request(app)` and hit the full middleware chain, so they'd naturally work. But any test that stubs/mocks individual route handlers would need updating.
6. Verifying all 137 existing server tests still pass.

---

### 2e. Property-based integration tests for cross-dataset requests

The existing route tests all use `useFixtureConfig()`, which sets up a single dataset directory (`FIXTURES_DIR`). No test exercises the multi-dataset code path — the fixture generator produces one set of parquet files with one set of window offsets.

A test that sets up two independent fixture directories with different window offsets would have caught this bug immediately:

```typescript
// Hypothetical test — exercises the cross-dataset request path
import { mkdtempSync, mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';

describe('cross-dataset requests', () => {
  it('validates offsets against the requested dataset, not the first', async () => {
    // Arrange: two fixture directories with different window offsets
    const ds1 = setupFixtureDir(['24w', '1w'], ['1d']);
    const ds2 = setupFixtureDir(['2w', '4w'], ['2d']);  // different offsets!
    using config = useMultiDatasetConfig([ds1, ds2]);

    // Act: request data from ds2 with ds2's own valid offsets
    const res = await request(app)
      .get(`/api/symbol-summary?pre=2w&post=null&dataset=${ds2.name}`);

    // Assert: should succeed — 2w is valid for ds2
    expect(res.status).toBe(200);  // Was 400 before the fix!
  });
});
```

With property-based testing (e.g., `fast-check`), this could be generalized over arbitrary offset combinations:

```typescript
import * as fc from 'fast-check';

describe('any dataset valid offset pair always succeeds', () => {
  it('accepts any valid pre offset for the requested dataset', () =>
    fc.assert(
      fc.asyncProperty(
        fc.array(fc.hexaString({ minLength: 4 }), { minLength: 1, maxLength: 5 }), // dataset names
        fc.array(fc.string({ minLength: 1 }), { minLength: 1, maxLength: 5 }),     // pre offsets per dataset
        fc.nat(),                                                                   // which dataset
        fc.nat(),                                                                   // which pre offset
        async (dsNames, datasetPrefs, dsIdx, offsetIdx) => {
          // ... set up N datasets with independent offsets ...
          // ... request from dataset[dsIdx] with its own offset[offsetIdx] ...
          expect(res.status).toBe(200);
        }
      ),
      { numRuns: 50 }
    )
  );
});
```

**Pros:**

- **Direct regression guard** — any future regression in dataset-aware validation would be caught by this test before deployment.
- Works regardless of which architectural approach (2a–2d) is adopted upstream. It tests the observable behaviour, not the implementation.
- The property-based variant explores corner cases a manual test would miss (empty datasets, single-offset datasets, duplicate offsets across datasets).
- Easy to write with the existing `useFixtureConfig` pattern — just extend it to support multiple directories.

**Cons:**

- Tests only the server — does not prevent the bug from happening in newly written code that isn't covered by this test. It's a safety net, not a structural change.
- Requires fixture generation for each dataset — generating parquet files for every test permutation could be slow. A property-based test would need to limit `numRuns` or use in-memory DuckDB tables instead of parquet files on disk.
- The manual test (fixed offsets) is straightforward; the property-based variant is more complex and may be overkill for this specific bug class.
- Does not help the frontend — client-side dataset-awareness bugs (e.g., not passing `dataset` in a query key) are a separate concern.

**Difficulty:** **Medium** (~1-2 hours for manual test; ~3-4 hours for property-based version). Requires:

1. Writing a helper that creates two (or N) fixture directories with different `offset_*` subdirectories and the required parquet files (can reuse the existing `generate.ts` fixture logic).
2. Writing a test helper that sets up a `server.config.json` with an array of paths pointing to these directories.
3. Writing assertions that valid offsets for dataset B succeed when requested against dataset B, and invalid offsets for dataset B return 400.
4. For property-based: pulling in `fast-check` (or similar) and writing a generator for dataset configurations.

---

## 3. Recommendations

These changes are not mutually exclusive. They range from naming tweaks to structural rework. The following table assesses their impact and independence:

| Change | Prevents class of bug? | Effort | Risk | Blocks others? |
|--------|------------------------|--------|------|----------------|
| 2a — Single window-resolution function | Prevents inconsistent window discovery | Easy (~30m) | Low — pure extraction | No |
| 2b — Rename `getActiveDir` | Naming clarity only | Easy (~15m) | Low — mechanical | No |
| 2c — Internalize `getActiveDir` | Structural — cannot import wrong function | Medium (~1h) | Low — mechanical | Yes (unblocks 2d, makes 2b unnecessary) |
| 2d — Route middleware | Structural — dataset parsed once per request | Medium-Hard (~2-3h) | Medium — touches route structure, POST body merge | Best done after 2c |
| 2e — Property-based tests | Regression detection (observable behaviour) | Medium (~1-2h manual, ~3-4h property) | Low — test-only change | No |

**Suggested order of implementation:** 2c → 2a → 2e (manual). This sequence is incremental: first make `getActiveDir` inexportable (structural guarantee), then centralize window discovery (consistency with `prePath`/`postPath`), then add a regression test (safety net). The middleware (2d) would be an additional layer of structural safety but carries more risk and effort; it is worth considering if further request-scoped state is added (e.g., authentication, feature flags).
