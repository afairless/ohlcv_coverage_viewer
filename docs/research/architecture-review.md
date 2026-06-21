# Architecture Review — Coverage Explorer

**Document date:** 2026-06-20  
**Status:** Current  
**Relates to:**

- `docs/research/dataset-switch-validation-leak.md`
- `docs/research/query-key-single-source-of-truth.md`

---

## 1. Overall Assessment

The architecture is **well-structured for a single-developer local tool**. It follows sensible patterns: clear separation between Express routes/query functions, a centralized API client, TanStack Query for data fetching, Zustand for UI state, and shared types as the contract between layers. The test pyramid (SQL unit → HTTP integration → component → E2E) is well-defined and gives good coverage at each layer.

However, the recent addition of **multi-dataset support** introduced some architectural strains that the original single-dataset design wasn't built for. Two bugs have already been found and fixed (the validation leak and the query-key mismatch), and the research documents identify several more structural improvements that would prevent similar bugs from recurring.

**The architecture is solid — but several of the improvements recommended in the two research docs remain unimplemented and would meaningfully reduce future fragility.**

---

## 2. Pros

| Area | What's good |
|------|------------|
| **Separation of concerns** | Routes (HTTP) → Queries (SQL) → db.ts (connection management). Clean decision: routes never write SQL, queries never touch `req`/`res`. |
| **Shared types** | `shared/types.ts` is the single source of truth for API shapes. Both server and client compile against it. |
| **Test pyramid** | Four distinct testing layers with clear responsibilities, fixtures, and good coverage of the layers most likely to break. |
| **Dependency economy** | Every dependency is justified. No framework bloat. |
| **Data flow** | Unidirectional: parquet → DuckDB → Express → JSON → TanStack Query → components. No data mutation loops. |
| **Demo fallback** | Automatically starts with synthetic data when no real data exists. Essential for developer onboarding. |
| **Dynamic window discovery** | Windows are read from disk, not hardcoded. `windows.generated.ts` is build-time but `discoverWindows()` is runtime. |
| **Security** | Rate limiting, security headers, ticker regex allowlisting, production error message suppression. |

---

## 3. Cons

| Area | What could be better |
|------|---------------------|
| **Query key duplication** | The `["symbolSummary", dataset, pre, post]` key shape is copy-pasted in 4 locations. Change one, miss three — silent `[]`. |
| **`getActiveDir()` exported** | This function returns the *first* dataset's directory but the name says "active." Misleading in a multi-dataset world. Three `db.ts` call sites use it as a fallback. |
| **Route handler boilerplate** | Every one of 12 route handlers repeats `parseDataset()` + `parseWindowConfig()`. Easy to forget one (and one was forgotten, causing the validation leak bug). |
| **No shared `resolveWindows()`** | `discoverWindows()` is called from two places with different dir-resolution logic. Inconsistent with the `prePath`/`postPath` pattern that centralizes path resolution. |
| **No cache coalescence** | `cached()` doesn't prevent concurrent duplicate calls — the second caller also executes `fn()`. Documented as "acceptable for single-user" but it's a known weak point. |
| **`parseSymbols` lives in a route file** | It's exported from `presence.ts` and imported elsewhere. Utility functions shouldn't live in route files. |
| **CJS/ESM split** | Server is CommonJS, client is ESM. Deliberate and justified (`__dirname` availability), but it's a permanent mental-model split. |
| **No CI enforcement for generated files** | `test:check-generated` exists but isn't part of CI scripts. A stale `windows.generated.ts` would compile fine. |
| **No cross-dataset tests** | Zero tests exercise the multi-dataset request path. The validation-leak bug would have been caught by a 30-line test. |

---

## 4. Dependencies Audit

| Dependency | Role | Verdict |
|-----------|------|---------|
| `@duckdb/node-api` | Parquet query engine | Essential — the whole app is a DuckDB reader |
| `express` | HTTP server | Essential |
| `express-rate-limit` | Prevents abuse | Valuable for security, lightweight |
| `node-cache` | Response cache | Could be replaced by a `Map`, but adds TTL semantics for free |
| `@tanstack/react-query` | Data fetching + caching | Essential — would be painful without it |
| `plotly.js` | All visualizations | Essential — 11 plot types |
| `react-plotly.js` | React wrapper | Essential — avoids raw plotly interop |
| `zustand` | Filter state | Lightweight (~1KB), better than Context for this |
| `rc-slider` | Range sliders | Could use native inputs but rc-slider gives better UX |
| `buffer` | Polyfill | Needed by some transitive dependency; removable if not directly used |

**Conclusion:** No dependency is frivolous or replaceable with trivial code. All are justified.

---

## 5. Modifications Ranked by Value

### 5.1 Query Key Factory — Export a key constructor from hooks (Highest Value / Lowest Effort)

**Source:** `docs/research/query-key-single-source-of-truth.md` — Option 1

**What:** Export a function like `symbolSummaryQueryKey(dataset, pre, post)` from `useSymbolSummary.ts`. Replace all inline `["symbolSummary", ...]` arrays in the 3 consumer components (`CrossWindowHeatmap`, `CoverageVsWindowLine`, `WindowTab`) with calls to the factory. Same pattern for `gapStats`, `symbolEvents`, etc. if they ever gain cross-component cache readers.

**Why:** The immediate bug (missing `dataset` prefix in consumer keys) was fixed manually (`2affb76`), but the underlying fragility remains. Any future change to the key structure (e.g., adding a `version` field) requires finding and updating all 4 locations. A factory makes it a single-line change.

**Difficulty:** ~20 minutes. Add 8 lines to `useSymbolSummary.ts`, import in 3 components, replace inline arrays.

**Risk:** None — pure refactor, no behavior change.

**Value: ★★★★★** — Best effort-to-value ratio. Eliminates the entire class of query-key-mismatch bugs.

```typescript
// In useSymbolSummary.ts — add:
import type { QueryKey } from "@tanstack/react-query";

export function symbolSummaryQueryKey(
  dataset: string | null,
  pre: string | null,
  post: string | null,
): QueryKey {
  return ["symbolSummary", dataset ?? "", pre ?? "null", post ?? "null"];
}

// Use internally:
return useQuery({
  queryKey: symbolSummaryQueryKey(dataset, cfg.pre, cfg.post),
  // ...
});

// In consumers — replace:
qc.getQueryData<SymbolSummaryRow[]>(symbolSummaryQueryKey(dataset, cfg.pre, cfg.post)) ?? []
```

---

### 5.2 Internalize `getActiveDir()` — Don't export it (High Value / Medium Effort)

**Source:** `docs/research/dataset-switch-validation-leak.md` — Option 2c

**What:** Remove the `getActiveDir` export from `startupSource.ts`. Create a single `resolveDir(dataset?: string)` function that returns `getDatasetDir(dataset)` when given a dataset, or the internal `getActiveDir()` when not. Update the 3 call sites in `db.ts` (`prePath`, `postPath`, `categoriesParquetPath`) and 1 in `routes/windows.ts` to use the new function.

**Why:** `getActiveDir()` was the root cause of the validation-leak bug — `parseWindowConfig` called it instead of resolving against the requested dataset. The current code has been fixed (`5a6bf69`), but `getActiveDir()` is still exported and usable. A developer adding a new route or query could accidentally use it and recreate the same bug. Making it inexportable makes that impossible — the compiler won't let you.

**Difficulty:** ~1 hour. Remove export, add `resolveDir`, update ~4 call sites + 2 test files.

**Risk:** Low — mechanical change. Tests that mock `getActiveDir` need updating to use the new name.

**Value: ★★★★☆** — Structural guarantee against the most common class of multi-dataset bug.

```typescript
// startupSource.ts — no longer exports getActiveDir()
function getActiveDir(): string | null { return _activeDir; }

// New shared module — the ONLY way to get a directory
export function resolveDir(dataset?: string): string | null {
  if (dataset) return getDatasetDir(dataset);
  return getActiveDir();  // internal, not importable
}
```

---

### 5.3 Route Middleware for Dataset-Aware Config Parsing (High Value / Medium-Hard Effort)

**Source:** `docs/research/dataset-switch-validation-leak.md` — Option 2d

**What:** Create an Express middleware that runs `parseDataset()` and `parseWindowConfig()` once per request and attaches results to `req.parsedDataset` and `req.windowConfig`. Apply it to the `coverage`, `gaps`, and `presence` route groups (not to `categories`/`datasets`/`health`). Remove the 12 copies of the boilerplate from individual handlers.

**Why:** Currently every route handler independently calls `parseDataset` + `parseWindowConfig`. This is duplicated 12 times. It's working now (all 12 were fixed in `5a6bf69`) but a developer adding a new route has to remember both calls. A middleware makes it structurally impossible to forget either step — you get parsed config for free on `req`.

**Difficulty:** ~2–3 hours. Requires:

- Express `Request` type augmentation (`.d.ts`)
- Handling POST body merge in the middleware or at call sites
- Updating ~12 route handlers to use `req.parsedDataset`/`req.windowConfig` instead of local variables
- Updating route tests (they already hit the full middleware chain via supertest, so minimal changes)

**Risk:** Medium — touches the route layer. POST body merge handling is the trickiest part.

**Value: ★★★★☆** — Structural guarantee that new routes can't skip dataset awareness. Also reduces boilerplate by ~40 lines.

```typescript
// Hypothetical middleware
import { Request, Response, NextFunction } from "express";

declare global {
  namespace Express {
    interface Request {
      parsedDataset?: string;
      windowConfig?: WindowConfig | null;
    }
  }
}

export function parseConfigMiddleware(req: Request, res: Response, next: NextFunction) {
  const dataset = parseDataset(req.query.dataset) ?? undefined;
  const config = parseWindowConfig(req.query, dataset);
  if (!config) return res.status(400).json({ error: "invalid window config" });
  req.parsedDataset = dataset;
  req.windowConfig = config;
  next();
}

// Routes become:
router.get("/symbol-summary", parseConfigMiddleware, async (req, res, next) => {
  const data = await cached(..., () =>
    querySymbolSummary(req.windowConfig!, undefined, req.parsedDataset),
  );
  res.json(data);
});
```

---

### 5.4 Shared `resolveWindows(dataset?)` Function (Medium Value / Easy Effort)

**Source:** `docs/research/dataset-switch-validation-leak.md` — Option 2a

**What:** Extract the `dataset ? getDatasetDir(dataset) : getActiveDir()` + `discoverWindows()` pattern from `parseWindowConfig.ts` and `routes/windows.ts` into a single shared `resolveWindows(dataset?)` function. Both call sites use it instead of calling `discoverWindows()` directly with their own dir resolution.

**Why:** Mirrors the existing `prePath`/`postPath` pattern in `db.ts` where path resolution is centralized. Ensures both call sites always agree on how to resolve a directory for window discovery. Currently `parseWindowConfig` and the `/api/windows` handler each independently compute the dir — they agree because of the bug fix, but structurally they could diverge.

**Difficulty:** ~30 minutes. Extract function, update 2 call sites.

**Risk:** None — pure extraction, no behavior change.

**Value: ★★★☆☆** — Good consistency improvement but less critical now that both call sites have been fixed.

```typescript
// Hypothetical shared module
export function resolveWindows(dataset?: string): { pre: string[]; post: string[] } {
  const dir = dataset ? getDatasetDir(dataset) : getActiveDir();
  if (!dir) return { pre: [], post: [] };
  return discoverWindows(dir);
}
```

---

### 5.5 Cross-Dataset Integration Test (Medium Value / Medium Effort)

**Source:** `docs/research/dataset-switch-validation-leak.md` — Option 2e

**What:** Write a route test that sets up two fixture directories with different window offsets, then verifies that valid offsets for dataset B succeed when requested with `?dataset=B` and invalid offsets return 400.

**Why:** No existing test exercises the multi-dataset request path. Every test uses `useFixtureConfig()` which sets up a single dataset. This test would have caught the validation-leak bug immediately.

**Difficulty:** ~1–2 hours. Write a `useMultiDatasetConfig()` helper, create a second fixture directory, write assertions.

**Risk:** Low — test-only change.

**Value: ★★★☆☆** — Catches regressions in the most fragile code path. But it's a safety net, not a structural fix. The middleware (modification #5.3) and internalization (#5.2) prevent the bug class; this test detects it if prevention fails.

```typescript
// Hypothetical test
it("validates offsets against the requested dataset, not the first", async () => {
  const ds1 = setupFixtureDir(["24w", "1w"], ["1d"]);
  const ds2 = setupFixtureDir(["2w", "4w"], ["2d"]); // different offsets
  using config = useMultiDatasetConfig([ds1, ds2]);

  // Request from ds2 with ds2's own valid offsets
  const res = await request(app)
    .get(`/api/symbol-summary?pre=2w&post=null&dataset=${ds2.name}`);

  expect(res.status).toBe(200); // Was 400 before the fix
});
```

---

### 5.6 Move `parseSymbols` Out of Route File (Low-Medium Value / Easy Effort)

**What:** `parseSymbols` is currently defined and exported from `server/src/routes/presence.ts` and imported by other route files. Move it to a dedicated `server/src/parseSymbols.ts` or into `datasetUtils.ts`.

**Why:** Utility functions shouldn't live in route files — it's a layering violation that makes the dependency graph confusing. A new developer looking for `parseSymbols` won't think to look in a route file.

**Difficulty:** ~10 minutes. Move function, update imports in 3 files.

**Risk:** None.

**Value: ★★☆☆☆** — Minor cleanup, won't prevent bugs, just improves navigability.

---

### 5.7 Ast-Grep Rule for Query Key Literals (Low-Medium Value / Easy Effort)

**Source:** `docs/research/query-key-single-source-of-truth.md` — Appendix

**What:** Add a pi-lens ast-grep rule that flags `["symbolSummary", ...]` array literals appearing outside of `useSymbolSummary.ts`. Enforces use of the factory function from modification #5.1.

**Why:** Even with a key factory, nothing prevents a developer from inlining the array. An automated lint rule catches it at edit time. However, this is only valuable if #5.1 is implemented first — it enforces the pattern the factory establishes.

**Difficulty:** ~15 minutes. Copy the YAML rule from the research doc, configure pi-lens.

**Risk:** None — lint-only, doesn't affect builds.

**Value: ★★☆☆☆** — Good hygiene but only useful as a supplement to #5.1.

```yaml
# pi-lens rule: ban-inline-symbol-summary-key.yaml
id: ban-inline-symbol-summary-key
message: Use `symbolSummaryQueryKey()` from `useSymbolSummary` instead of inlining the query key array
severity: error
language: typescript
rule:
  pattern: '["symbolSummary", $$$ARGS]'
  not:
    inside:
      stopBy: end
      kind: source_file
      pattern: file://**/useSymbolSummary.ts
```

---

### 5.8 Rename `getActiveDir` → `getFirstDatasetDir` (Low Value / Easy Effort)

**Source:** `docs/research/dataset-switch-validation-leak.md` — Option 2b

**What:** Rename the function to honestly describe what it returns: the first dataset's directory (not "the active one").

**Why:** Improves code readability and signals intent. However, modification #5.2 (internalization) subsumes this — if `getActiveDir` isn't exported, the name matters less. If #5.2 is rejected (e.g., `db.ts`'s fallback pattern genuinely needs it exported), this rename is a good alternative.

**Difficulty:** ~15 minutes. Rename + update ~6 call sites.

**Risk:** None — mechanical.

**Value: ★★☆☆☆** — Good naming practice but low impact. Subsumed by #5.2.

---

### 5.9 Cache Coalescence (Low Value / Easy Effort)

**What:** Add a simple `Map<string, Promise<T>>` pending-cache in `cached()` so concurrent calls for the same key share one execution.

**Why:** Currently documented as "acceptable for single-user" but it's a known gap. With multi-dataset startup prefetching 35+ window configs simultaneously, concurrent cache misses are possible.

**Difficulty:** ~15 minutes. Add ~5 lines to `cache.ts`.

**Risk:** None — small, well-understood pattern.

**Value: ★★☆☆☆** — Fixes a documented weakness, but in practice unlikely to cause observable problems with the current usage pattern (startup prefetch runs sequentially).

```typescript
const pending = new Map<string, Promise<unknown>>();

export async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get<T>(key);
  if (hit !== undefined) return hit;
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fn();
  pending.set(key, promise);
  try {
    const result = await promise;
    cache.set(key, result);
    return result;
  } finally {
    pending.delete(key);
  }
}
```

---

### 5.10 CI Check for Generated Files (Low Value / Easy Effort)

**What:** Add `npm run test:check-generated` to the CI test pipeline (`npm run test`).

**Why:** If someone edits `windows.generated.ts` by hand or forgets to regenerate after changing data, CI would catch it. Currently the check script exists but isn't called by any pipeline.

**Difficulty:** ~5 minutes. Add one line to root `package.json` test script.

**Risk:** None.

**Value: ★☆☆☆☆** — Low risk of this actually happening, but trivial to add.

---

## 6. Summary Table

| # | Modification | Value | Effort | Risk |
|---|-------------|-------|--------|------|
| 5.1 | Query key factory | ★★★★★ | ~20m | None |
| 5.2 | Internalize `getActiveDir` | ★★★★☆ | ~1h | Low |
| 5.3 | Route middleware for config | ★★★★☆ | ~2–3h | Medium |
| 5.4 | Shared `resolveWindows()` | ★★★☆☆ | ~30m | None |
| 5.5 | Cross-dataset integration test | ★★★☆☆ | ~1–2h | Low |
| 5.6 | Move `parseSymbols` | ★★☆☆☆ | ~10m | None |
| 5.7 | Ast-grep key literal rule | ★★☆☆☆ | ~15m | None |
| 5.8 | Rename `getActiveDir` | ★★☆☆☆ | ~15m | None |
| 5.9 | Cache coalescence | ★★☆☆☆ | ~15m | None |
| 5.10 | CI generated-file check | ★☆☆☆☆ | ~5m | None |

---

## 7. Recommended Implementation Order

1. **5.1 (key factory)** — immediate win, eliminates the query-key-mismatch bug class
2. **5.7 (ast-grep rule)** — enforces the factory, best done right after 5.1
3. **5.2 (internalize `getActiveDir`)** — structural guarantee against the validation-leak bug class
4. **5.4 (shared `resolveWindows`)** — consistency after 5.2 (depends on 5.2 for the dir-resolution pattern)
5. **5.5 (cross-dataset test)** — safety net after the structural fixes
6. **5.3 (route middleware)** — largest improvement but most effort; best attempted after 5.2 and 5.4 are in place
7. **5.6, 5.9, 5.10** — cleanup items, do anytime
