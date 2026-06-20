# Query Key Single Source of Truth

**Date:** 2026-06-19  
**Status:** Research / Recommendation  
**Relates to:** `docs/research/multi-dataset-support-plan.md` (step 7 — frontend hooks)  
**Bug context:** Plot N, Plot M, and the Across-Windows comparison table displayed all-zeroes / no data after multi-dataset support was added, because three components manually duplicated the `symbolSummary` query key pattern without the dataset prefix.

---

## Summary

The multi-dataset support feature added a `dataset` element to the `symbolSummary` TanStack Query key, but three components that read cached data via `useQueryClient().getQueryData()` used the old key shape.  The key structure was duplicated in four places; a change to one missed the other three.  No type system or linter can catch query key mismatches — they are plain string/number arrays.

This document analyses three architectural remedies, ordered from least to most invasive.

---

## The Problem in Detail

The query key was constructed in two distinct places:

| Location | Key | Role |
|---|---|---|
| `hooks/useSymbolSummary.ts` | `["symbolSummary", dataset ?? "", pre ?? "null", post ?? "null"]` | Authoritative — drives fetch + cache |
| `plots/CrossWindowHeatmap.tsx` | `["symbolSummary", pre ?? "null", post ?? "null"]` | Stale — manual cache read |
| `plots/CoverageVsWindowLine.tsx` | `["symbolSummary", pre ?? "null", "null"]` | Stale — manual cache read |
| `tabs/WindowTab.tsx` | `["symbolSummary", pre ?? "null", "null"]` | Stale — manual cache read |

The three consumer callers used `qc.getQueryData<SymbolSummaryRow[]>([...]) ?? []`, so a key mismatch silently returned `[]` — zero counts, zero cells — never throwing or logging.

---

## Option 1: Export a Key Factory (Recommended)

### What to change

In `hooks/useSymbolSummary.ts`, export a function that constructs the key:

```typescript
import type { QueryKey } from "@tanstack/react-query";

export function symbolSummaryQueryKey(
  dataset: string | null,
  pre: string | null,
  post: string | null,
): QueryKey {
  return ["symbolSummary", dataset ?? "", pre ?? "null", post ?? "null"];
}
```

The hook uses it internally:

```typescript
export function useSymbolSummary(configOverride?: WindowConfig) {
  // … same selectors …
  return useQuery({
    queryKey: symbolSummaryQueryKey(dataset, cfg.pre, cfg.post),
    queryFn: () => api.symbolSummary(cfg, dataset),
    // …
  });
}
```

Every consumer caller imports the factory instead of inlining the array:

```typescript
// In CrossWindowHeatmap.tsx, CoverageVsWindowLine.tsx, WindowTab.tsx:
import { symbolSummaryQueryKey } from "../../hooks/useSymbolSummary";

// …
qc.getQueryData<SymbolSummaryRow[]>(
  symbolSummaryQueryKey(dataset, cfg.pre, cfg.post),
) ?? []
```

### Difficulty assessment

| Aspect | Rating | Notes |
|---|---|---|
| **Effort** | ★☆☆ (very low) | Add 8 lines to `useSymbolSummary.ts`, edit the hook's own key, and make 3 imports in consumers. |
| **Test impact** | ☆☆☆ (none) | No new logic; existing tests verify the hook key already includes dataset. The factory is a pure function — add one unit test for it, but it's safe to skip. |
| **Risk** | ☆☆☆ (none) | Each `getQueryData()` call now produces the same key the hook uses, so all reads find the data. |
| **Future-proofing** | ★★☆ (moderate) | Any future field added to the key is a one-line change in the factory. However, nothing *enforces* that future developers use the factory — a code review or ast-grep rule must catch inline arrays. |
| **Downsides** | | Still uses `getQueryData()` (manual cache read), which is intrinsically fragile: it returns `undefined` if the query hasn't been fetched yet, so every call site needs `?? []`. The cache read is also untracked by React Query — components don't re-render when the data updates. |

### Verdict

**Best effort-to-value ratio.**  Twenty minutes of work, eliminates the bug class for this query, and establishes a pattern that other hooks can follow.  A follow-up ast-grep rule can guard against inline `"symbolSummary"` array literals in components.

---

## Option 2: Eliminate `getQueryData()` — Add a Consumer Hook

### What to change

In `hooks/useSymbolSummary.ts`, export a second hook:

```typescript
/** Reads symbol-summary data for an arbitrary window config.
 *  Shares the cache with useSymbolSummary — data is fetched once. */
export function useSymbolSummaryForWindow(config: { pre: string | null; post: string | null }) {
  const dataset = useFilterStore((s) => s.selectedDataset);
  const initialized = useFilterStore((s) => s._initialized);
  return useQuery({
    queryKey: symbolSummaryQueryKey(dataset, config.pre, config.post),
    queryFn: () => api.symbolSummary(config, dataset),
    staleTime: Infinity,
    enabled: initialized,
    // prevent fetching every window on mount
    // — only fetch when the existing useSymbolSummary has triggered
  });
}
```

In `CrossWindowHeatmap.tsx`:

```typescript
// Replace:
const rows = qc.getQueryData<...>(...) ?? [];

// With:
const { data: rows = [] } = useSymbolSummaryForWindow(cfg);
```

Similarly for `CoverageVsWindowLine` and `ComparisonTable`.

Because all callers use the same query key, TanStack Query's cache deduplication means only one network fetch per window config fires, even though three components call the hook.

### Difficulty assessment

| Aspect | Rating | Notes |
|---|---|---|
| **Effort** | ★★☆ (moderate) | Add the consumer hook (~15 lines), replace 3 cache-read sites.  Must also handle `{ enabled }` carefully to avoid N extra fetch requests on mount. |
| **Test impact** | ★☆☆ (low) | Add unit tests for the new hook (mock API + store). Existing hook tests unchanged. |
| **Risk** | ★☆☆ (low) | The hook must return cached data instantly (no net new fetches). Need to verify TanStack Query's deduplication triggers before the initial fetch completes — there is a subtle race where the consumer hook fires before the primary hook and both send requests. Mitigation: give the consumer hook `staleTime: Infinity` and rely on query key equality. |
| **Future-proofing** | ★★★ (high) | Query key construction is never duplicated — it lives inside the factory, which lives inside the hook module. Components never mention `"symbolSummary"` at all. |
| **Downsides** | | Slightly more code than Option 1.  The consumer hook pattern can proliferate: every query that has cross-component consumers needs its own accessor.  The naming convention (`useXxxForYyy`) must remain disciplined to keep exports discoverable. |

### Verdict

**Strong architectural improvement.**  Eliminates all raw cache-key string literals from components.  Worth the extra effort if the project expects to add more cross-component cache-read patterns.

---

## Option 3: Move Derived Data to Zustand Store (Most Principled)

### What to change

Instead of multiple components reading from the query cache, have one orchestrator fetch the data and push it into the Zustand store, where all components read it reactively.

In the store:

```typescript
// filterStore.ts additions
interface WindowAggregates {
  coverageRate: Record<string, number>;
  datesPresent: number;
  totalDates: number;
}

type WindowData = Record<string, Record<string, WindowAggregates>>; // windowLabel → symbol → …

selectedWindowData: WindowData | null;
setSelectedWindowData: (data: WindowData | null) => void;
```

In `useSymbolSummary.ts` (or a new orchestrator hook), listen for `selectedSymbols` changes, fetch all relevant windows, and write to the store.

Components read from the store:

```typescript
const windowData = useFilterStore((s) => s.selectedWindowData);
// No getQueryData anywhere.
```

### Difficulty assessment

| Aspect | Rating | Notes |
|---|---|---|
| **Effort** | ★★★ (high) | New store state, new normalization logic, a new orchestrator hook, removal of `getQueryData()` from all components. The store schema must accommodate enough data for Plot N (band counts), Plot M (per-symbol traces), and the table (coverage cells). |
| **Test impact** | ★★☆ (moderate) | Store unit tests for new state/setters. Integration tests for the fetch-and-write orchestrator. Update all three component tests to supply store data instead of mocking query cache. |
| **Risk** | ★★☆ (moderate) | The orchestrator must avoid refetching when only unrelated store slices change.  React Query's caching is bypassed — you either reimplement deduplication or accept redundant fetches. |
| **Future-proofing** | ★★★ (high) | Components are fully decoupled from React Query's cache internals.  Store selectors provide reactive updates and can be unit-tested independently. |
| **Downsides** | | The store becomes a query cache in miniature.  If multiple such patterns emerge, the store grows into an unstructured dump of all derived data.  React Query's `staleTime`, `gcTime`, and background refetch policies must be re-implemented if needed.  This is a significant refactor for a three-component problem. |

### Verdict

**Too heavy for this bug.**  Justified only if the project already has a pattern of piping query results through the store, or if cross-window data is used by many more components in the future.

---

## Recommendation

**Implement Option 1 (key factory) immediately** — it's a 20-minute fix that eliminates the root cause for this specific query, establishes a visible pattern, and opens the door to Option 2 later.

**Follow with Option 2 (consumer hook)** if the team expects to add more cross-component cache readers.  The factory from Option 1 is a prerequisite for Option 2 anyway, so there is no wasted work.

**Skip Option 3** unless the query-cache-as-cross-component-bus pattern proves to be a systemic problem across multiple query types.

---

## Appendix: Ast-Grep Guard

To prevent regression, add an ast-grep rule that flags raw `"symbolSummary"` array literals outside the hook module:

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

(See `docs/research/ast-grep-rules.md` or the [write-ast-grep-rule skill](../../pi/agent/skills/write-ast-grep-rule/SKILL.md) for adding rules.)
