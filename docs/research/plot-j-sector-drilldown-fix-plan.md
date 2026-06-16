# Fix Plan: Plot J — Sector Drill-down Issues

**Date:** 2026-06-16
**Status:** Draft
**Based on:** `docs/research/plot-j-sector-drilldown-plan.md`
**Branch:** `agent/plot-j-sector-drilldown`

---

## 1. Reported problems

| # | Problem | Severity |
|---|---------|----------|
| 1 | Plan documents (`TODO.md`, `plot-j-sector-drilldown-plan.md`) were never committed | Medium |
| 2 | No apparent way to select/expand sectors in the Plot J legend | High |
| 3 | Hover tooltip (`hovermode: 'x unified'`) shows all traces simultaneously, producing an unreadably large tooltip that covers the plot | High |

---

## 2. Root cause analysis

### Problem 1 — Uncommitted plan docs

The `TODO.md` and `docs/research/plot-j-sector-drilldown-plan.md` were pre-existing unstaged/untracked changes when the `agent/plot-j-sector-drilldown` branch was created. They were never staged or committed during implementation. This is a process oversight.

### Problem 2 — Legend click does not work (inconclusive until browser-tested)

The implementation follows the plan's design: `expandedSectors` state, `onLegendClick` handler, dynamic trace array rebuild. The test mocks capture the handler but **never test the crucial path**: invoke handler → state changes → data array updates. Without a test that calls `capturedOnLegendClick()` and then `waitFor(() => capturedData changes)`, we cannot confirm the interaction works.

**Likely root cause candidates (in order of probability):**

1. **Missing expand/collapse test coverage** — The entire interaction path is untested in actual component integration. The tests only verify guard behavior (returns `false` when categories are null, returns `false` for universe trace).
2. **`nameToSector` lookup mismatch** — If the sector name computed from the categories data doesn't exactly match the name displayed in the Plotly legend, the lookup `nameToSector.get(clickedName)` returns `undefined` and the click is silently swallowed.
3. **`Plotly.react` trace array restructuring** — When the data array changes length during re-render (sector trace removed, sub-sector traces added), Plotly.react may not correctly update the legend display.
4. **`e.data[e.curveNumber]` staleness** — The `data` field in `LegendClickEvent` is passed from the original Plotly data, but after re-renders it may reference an already-replaced trace.

**Fix strategy:** Write a proper integration test that simulates the full click → state change → re-render → data change cycle. Use this test to debug the interaction without needing a real browser. If the test passes, the issue is a runtime nuance; if it fails, we have a concrete bug to fix.

### Problem 3 — Hover tooltip overload

The plan chose `hovermode: 'x unified'` with the reasoning:

> *"shows all traces' y-values at the hovered x in one tooltip panel, which is more readable than 'closest' when many lines overlap."*

This reasoning is incorrect for this use case. With 21+ traces in the default view (20 sectors + universe), a unified tooltip displays 21 lines of text, which:

- Overwhelms the user with information
- Covers the plot area
- Defeats the purpose of `hovertemplate` customization (each trace's template is rendered but stacked)

**Fix:** Switch to `hovermode: 'closest'` (or omit it to use Plotly's default `'closest'`). Each hover shows only the nearest trace's data point. The `hovertemplate` on each trace already identifies the sector/sub-sector name, so the user can still identify any individual trace by hovering close to it.

---

## 3. Additional gaps found during assessment

| Gap | Impact | Fix |
|-----|--------|-----|
| Test `"default view shows 21 traces"` actually checks for 3 traces (2-sector fixture). Description is misleading. | Low | Update test description |
| No test verifies trace count changes after legend click (expand → more traces, collapse → fewer traces) | High | Add expand/collapse tests |
| `rollingCoverageBySector()` is called N+1 times per render (once for `universeGroup` extraction, once per sector in the loop). With 20 sectors and 278K rows, this means ~5.8M total iterations. | High (perf) | Compute once and reuse; wrap in `useMemo` |
| Sub-sector `hovertemplate` embeds the sector name via JS template literal (`<b>${sector}</b> → …`). After the trace `name` change to `"${sector} ⟶ ${sub_sector}"`, the sector name appears twice in the tooltip (once from the template literal, once from the trace name). | Medium | Simplify hovertemplate to use only `%{fullData.name}` |
| The fix plan's `parseTraceName` function hard-codes `sep + 3` to skip the separator `" ⟶ "`. If the separator ever changes, the slice offset breaks silently. | Low | Remove `parseTraceName` entirely — the updated `buildNameToSectorMap` (see Step 3) already provides O(1) lookup for both sector and prefixed sub-sector names without string parsing |
| Removing `legendgroup` from sub-sector traces means the legend becomes a flat, alphabetically-ordered list. The sector prefix in the trace name (`"Manufacturing ⟶ …"`) provides some visual grouping, but sub-sectors of different sectors may interleave. | Low | Accept this trade-off; the `legendgroup` approach was unreliable with dynamically added/removed traces. Note this in a code comment |
| When `categories` is empty (`[]`), the subtitle reads "Click a sector in the legend to expand its sub-sectors" but there are no sectors to click — the message is misleading. | Low | Show a distinct message when sectors haven't loaded vs. when sectors are loaded but none are expanded |
| `showlegend` is explicitly set to `true` on sub-sector traces (redundant — already default `true`) | Negligible | Remove if touching the file |

---

## 4. Fix plan

### Strategy: Proceed from current HEAD (no revert needed)

All five implementation commits are structurally correct. The code layout is sound. Reverting would destroy the working code and tests. Instead, apply targeted fixes as new commits on top of the existing branch.

### Step 1 — Commit plan documents

| Action | File |
|--------|------|
| `git add docs/research/plot-j-sector-drilldown-plan.md` | Plan document |
| `git add TODO.md` | Task list |
| `git commit -m "docs(plot-j): Add plan and TODO for sector drill-down implementation"` | |

### Step 2 — Fix hover tooltip

**File:** `client/src/components/plots/RollingCoverage.tsx`

**Change:** Replace `hovermode: 'x unified'` with `hovermode: 'closest'`.

**Rationale:** With 21+ traces in the default view, `'x unified'` displays all 21 lines in a single tooltip panel, overwhelming the user and covering the plot area. `'closest'` shows only the nearest trace's data point. Each trace's `hovertemplate` already identifies the sector/sub-sector name, so users can still identify any individual trace by hovering close to it. This is Plotly's default behavior — omitting `hovermode` entirely is also valid.

**Hovertemplate review (concurrent with this step):** Since the tooltip now shows only one trace at a time, verify each trace's `hovertemplate` is self-contained:

- Sector traces: `"<b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>"` — clean and sufficient.
- Sub-sector traces (after Step 3 name change): `"<b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>"` — the trace name already includes the sector prefix, no need for a separate template literal.
- Universe trace: `"%{y:.2%}<extra>%{fullData.name}</extra>"` — unchanged.

**Test update:** Update the `"layout has correct hovermode"` test assertion from `'x unified'` to `'closest'`.

### Step 3 — Refine trace naming, handler, hovertemplate, and add integration test

**This step replaces Step 3a/3b/3c from the original fix plan.** The trace naming change, handler update, hovertemplate fix, and integration test are interdependent and must be committed atomically.

**Files:** `client/src/components/plots/RollingCoverage.tsx`, `client/tests/components/RollingCoverage.test.tsx`

#### 3.1 Trace naming

Remove `legendgroup` and `legendgrouptitle` from sub-sector traces (unreliable with dynamically added/removed traces). Instead, prefix the trace `name` with the sector:

| Trace type | Old `name` | New `name` |
|------------|-----------|------------|
| Universe | `"all symbols"` | *(unchanged)* |
| Sector (collapsed) | sector name | *(unchanged)* |
| Sub-sector (expanded) | bare sub-sector name | `"${sector} ⟶ ${sub_sector}"` |

**Separator note:** `" ⟶ "` uses Unicode U+27F6 (LONG RIGHTWARDS ARROW FROM BAR). Standard industry classification sector names do not contain this character, so string-based lookup is safe. If classification names ever include it, switch to a delimiter not present in the domain (e.g., `"\x00"`).

#### 3.2 Simplified `nameToSector` lookup

Update `buildNameToSectorMap` to include both bare sector names (self-mapping) and prefixed sub-sector names:

```typescript
function buildNameToSectorMap(
  categories: SymbolCategory[],
): Map<string, string> {
  const map = new Map<string, string>();
  // Sector names → self (identity mapping for collapsed state)
  for (const { sector } of categories) {
    if (!map.has(sector)) map.set(sector, sector);
  }
  // Prefixed sub-sector names → parent sector
  for (const { sector, sub_sector } of categories) {
    if (sub_sector) {
      const name = `${sector} ⟶ ${sub_sector}`;
      if (!map.has(name)) map.set(name, sector);
    }
  }
  return map;
}
```

This eliminates the need for `parseTraceName` (removed from the original fix plan). The handler is a single O(1) map lookup:

```typescript
const onLegendClick = useCallback(
  (e: Readonly<LegendClickEvent>): boolean => {
    if (!categories) return false;
    const trace = e.data[e.curveNumber];
    if (!trace || trace.name === UNIVERSE_LABEL) return false;
    const sector = nameToSector.get(trace.name as string);
    if (!sector) return false;
    setExpandedSectors((prev) => {
      const next = new Set(prev);
      if (next.has(sector)) next.delete(sector);
      else next.add(sector);
      return next;
    });
    return false;
  },
  [categories, nameToSector],
);
```

#### 3.3 Hovertemplate simplification

After the name change, sub-sector traces already carry the sector prefix in `%{fullData.name}`. Replace the redundant template-literal hovertemplate:

| Trace type | Old hovertemplate | New hovertemplate |
|------------|-------------------|-------------------|
| Sector (collapsed) | `"<b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>"` | *(unchanged)* |
| Sub-sector (expanded) | `"<b>${sector}</b> → <b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>"` | `"<b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>"` |
| Universe | `"%{y:.2%}<extra>%{fullData.name}</extra>"` | *(unchanged)* |

#### 3.4 Clean up `showlegend`

Remove the explicit `showlegend: true` on sub-sector traces (redundant — Plotly defaults to `true`).

#### 3.5 Expand/collapse integration test (critical)

Add a test that exercises the full click → state change → re-render → data change cycle:

1. Renders `RollingCoverage` with MSW fixture data (scan-interval + categories)
2. Captures `onLegendClick` and `capturedData` from the Plotly mock
3. Asserts default view shows 1 trace per sector + 1 universe (3 traces with the 2-sector fixture)
4. Invokes `capturedOnLegendClick` with a synthetic `LegendClickEvent` targeting a sector trace
5. Waits for `capturedData` to change (React re-renders with updated `expandedSectors`)
6. Asserts trace count increases (sector trace replaced by its sub-sector traces)
7. Invokes `capturedOnLegendClick` again with the same sector (now a sub-sector trace; the updated `nameToSector` resolves it to the parent sector)
8. Asserts trace count returns to the default (collapsed)

**Sub-test: clicking a sub-sector trace collapses its parent sector.** After expanding, invoke `capturedOnLegendClick` with a curveNumber pointing to a sub-sector trace. Assert the sector collapses.

**Test data requirement:** Use a fixture with at least one sector that has 2+ sub-sectors, so the trace count delta from expand/collapse is observable.

#### 3.6 Unit test `buildNameToSectorMap`

Add unit tests for the updated function:

- **Valid input — one sector, one sub-sector:** map contains sector → sector and `"S ⟶ SS"` → sector
- **Valid input — multiple sectors:** all entries correct, no cross-contamination
- **Valid input — empty sub_sector:** prefixed entry not created (already handled by `if (sub_sector)` guard)
- **Invalid input — empty categories:** returns empty map (the guard in `onLegendClick` handles this)

### Step 4 — Add `useMemo` for expensive computations

**File:** `client/src/components/plots/RollingCoverage.tsx`

**Problem:** `rollingCoverageBySector(scanData, cats)` is called once for `universeGroup` extraction and once per sector in the loop. With 20 sectors and 278K rows, this iterates ~5.8M rows per render. Each React re-render (e.g., from `expandedSectors` state change) recomputes all these calls.

**Fix:** Wrap the full sector group array in `useMemo`:

```typescript
const allSectorGroups = useMemo(
  () => rollingCoverageBySector(scanData, cats),
  [scanData, cats],
);
const universeGroup = allSectorGroups[0];
// Build a lookup map for the sector loop
const sectorGroupMap = useMemo(() => {
  const m = new Map<string, MonthlyCoverageGroup>();
  for (const g of allSectorGroups) m.set(g.name, g);
  return m;
}, [allSectorGroups]);
```

Then in the sector loop, replace:

```typescript
const sectorGroup = rollingCoverageBySector(scanData, cats).find(
  (g) => g.name === sector,
);
```

with:

```typescript
const sectorGroup = sectorGroupMap.get(sector);
```

This eliminates all redundant calls — each render now computes `rollingCoverageBySector` exactly once.

**Test impact:** No behavioral change. Existing tests continue to pass. No new tests needed (this is a pure optimization).

### Step 5 — Handle edge cases

**Files:** `client/src/components/plots/RollingCoverage.tsx`, `client/tests/components/RollingCoverage.test.tsx`

#### 5.1 Sector with no sub-sectors

When a sector has symbols but all have empty/null `sub_sector`, `rollingCoverageBySubSectors` returns `[]`. Expanding such a sector removes the sector trace but adds nothing — the sector disappears from the plot.

**Fix:** In the component, when `expandedSectors.has(sector)` but `rollingCoverageBySubSectors` returns `[]`, fall back to showing the sector aggregate trace instead. This means the expand is effectively a no-op for such sectors:

```typescript
if (expandedSectors.has(sector)) {
  const subGroups = rollingCoverageBySubSectors(scanData, cats, sector);
  if (subGroups.length === 0) {
    // No sub-sectors — show sector trace instead
    // (same code as collapsed branch)
  } else {
    // show sub-sector traces
  }
}
```

**Test:** Add a fixture sector with symbols whose `sub_sector` is `""`. After clicking to expand, assert the sector trace is still present (trace count unchanged).

#### 5.2 Corrected subtitle message

The subtitle currently shows `"Click a sector in the legend to expand its sub-sectors"` when `sectorTraceCount === 0`. This is misleading when no sectors are loaded at all (categories still loading).

**Fix:** Distinguish two states:

- `categories === undefined` (loading): show `"Loading categories…"`
- `categories !== undefined && sectorTraceCount === 0`: show `"No sector data available"`

**Test:** Assert the subtitle text changes appropriately for each state.

### Step 6 — Update test descriptions

| Old description | New description |
|----------------|----------------|
| `"default view shows 21 traces (20 sectors + 1 universe)"` | `"default view shows one trace per sector plus universe"` |

### Step 7 — Manual verification & final commit

1. `npm run dev`
2. Open browser to app → Broad Trends tab
3. Verify default view shows sector-level lines (not sub-sector lines)
4. Click a sector legend entry → sub-sector traces appear
5. Click again → collapse back to sector line
6. Hover over a line → only one tooltip, not a giant unified panel
7. Verify black "all symbols" line on top
8. Verify `data-testid="plot-j"` present

---

## 5. Implementation order

| Step | What | Files |
|------|------|-------|
| 1 | Commit plan docs | `docs/research/plot-j-sector-drilldown-plan.md`, `TODO.md` |
| 2 | Fix hover tooltip (closest) | `RollingCoverage.tsx` + test |
| 3 | Refine trace naming, handler, hovertemplate, and add integration test (single atomic commit — naming/hovertemplate/handler changes and tests are interdependent) | `RollingCoverage.tsx`, `RollingCoverage.test.tsx` |
| 4 | Add `useMemo` for expensive computations (pure performance optimization) | `RollingCoverage.tsx` |
| 5 | Handle edge cases (no-sub-sectors sector, corrected subtitle) | `RollingCoverage.tsx`, `RollingCoverage.test.tsx` |
| 6 | Update test descriptions | `RollingCoverage.test.tsx` |
| 7 | Manual verification & final commit | — |

---

## 6. Per-step loop

Follow the incremental-development skill: implement one step → test → verify → commit → stop. Each step must be independently completable and verifiable — the step's tests pass before moving on. Step 3 (naming/handler/hovertemplate/test) is treated as a single step because its sub-changes are interdependent and not individually testable.
