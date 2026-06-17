# Plot J — Selective Sector Drill-Down Plan

**Status:** Corrected (2026-06-17)
**Builds on:** `agent/plot-j-sector-drilldown` branch (fix-plan Steps 1–6 committed, 155 tests passing)
**Dependencies:** `sectorPalette.ts` (20-color palette + `shadeOfColor`), `coverageByMonth.ts` (`rollingCoverageBySector`, `rollingCoverageBySubSectors`, `UNIVERSE_LABEL`, `MonthlyCoverageGroup`), `buildNameToSectorMap` helper

---

## Problem

When a user clicks a sector in Plot J's legend, sub-sector traces for that sector are shown alongside **all** other sector aggregate traces. The correct behavior is to **hide** non-selected sectors so the user can focus on sub-sectors of the clicked sector(s). The "all symbols" trace should always remain visible.

**Trade-off acknowledged:** Hiding non-selected sectors removes the ability to compare drill-down data against other sector aggregates on the same chart. This is the intended trade-off for focus. The "Show all sectors" button provides a quick reset.

## Desired Behavior

1. **Default view:** All sector aggregate traces visible, no sub-sectors (unchanged from current implementation).
2. **Click a sector:** Show sub-sector traces for that sector, hide all other sector aggregate traces. "All symbols" remains visible.
3. **Click a second sector:** Show sub-sectors for both clicked sectors, hide all others. "All symbols" remains visible.
4. **Click an active sector again:** Remove it (hide its sub-sectors). Other active sectors remain visible.
5. **Deselect last sector:** Return to default view — all sector aggregate traces restored, no sub-sectors visible.
6. **Return to default from any state:** A `[Show all sectors]` button appears whenever any sectors are expanded. Clicking it restores the default view (all sector aggregates visible).
   - Deselecting the last active sector also returns to default view — the button disappears because `expandedSectors` is empty. Both paths converge on the same default state.

## Design

### State

Keep the existing `expandedSectors: Set<string>` variable — no rename needed. Semantics are unchanged: an empty set means "show all sector aggregates," a non-empty set means "show sub-sectors for these sectors only + universe."

### Legend Click Handler

Keep the existing `onLegendClick` handler from the fix-plan implementation (Step 3). It already:

- Resolves both sector names (identity) and prefixed sub-sector names (→ parent sector) via `nameToSector`
- Toggles sector in `expandedSectors`
- Returns `false` to prevent Plotly's default visibility toggle
- Guards against `!categories` (loading) and universe-trace clicks

**No changes needed** to the handler logic. The behavioral change (hiding non-selected sectors) is entirely in the trace-building loop, not the handler.

### Trace Building

```
traces = []
for each sector:
  if expandedSectors.size == 0:
    traces.push(sector aggregate trace)     // default view
  else if expandedSectors.has(sector):
    traces.push(sub-sector traces...)       // active → show sub-sectors
  // else: sector not in expandedSectors → skip (hidden)
traces.push(universe trace)                // always present
```

### Key difference from current behavior

Currently, when `expandedSectors` is non-empty, non-expanded sectors still push their aggregate traces. The change is to skip non-expanded sectors entirely when any sector is expanded.

### "Show all sectors" Button

**Rendering:** A separate React `<button>` element, positioned above the `<Plot>` component inside `data-testid="plot-j"`. **Not** part of the Plotly subtitle text (Plotly `title.text` does not support React click handlers).

```
<div data-testid="plot-j" style={{ display: "flex", flexDirection: "column" }}>
  {expandedSectors.size > 0 && (
    <button onClick={() => setExpandedSectors(new Set())}
            aria-label="Show all sectors">
      Show all sectors
    </button>
  )}
  <Plot data={allTraces} layout={...} onLegendClick={...} />
</div>
```

**CSS & positioning:**

- Outer `<div>`: `display: flex; flex-direction: column;` to stack button above the Plot.
- Button: 8px bottom margin to separate from Plotly; inherit font from parent; cursor pointer.
- A `<style>` tag or inline styles are acceptable — no CSS module or Tailwind class change needed.

**Visibility:** Visible only when `expandedSectors.size > 0`. Hidden in default view. Also hidden during loading state (the early return `<div>Loading...</div>` renders before this code, so no guard needed).

**Click effect:** Sets `expandedSectors` to an empty `Set()`, returning to default view (all sector aggregates visible).

### Subtitle Text

- **Default:** _"Click a sector in the legend to expand its sub-sectors; click again to collapse"_
- **Active:** _"Showing sub-sectors: [sector1], [sector2]"_
  - Sector list is truncated if too long; use `sectorList.slice(0, 3).join(", ") + (more ? "…" : "")`

### Performance

**`rollingCoverageBySubSectors` — per-render dedup:** Each expanded sector calls `rollingCoverageBySubSectors(scanData, cats, sector)` which iterates all scan-interval rows (~278K). If multiple sectors are expanded, calling this function once per sector in the trace-building loop would scan all rows N times within a single render. Use a local `Map` built once before the loop to deduplicate:

```typescript
// Build sub-group lookup within this render (dedup, not cross-render cache)
const subGroupCache = useMemo(() => {
  const cache = new Map<string, MonthlyCoverageGroup[]>();
  if (!scanData) return cache;
  for (const sector of expandedSectors) {
    cache.set(sector, rollingCoverageBySubSectors(scanData, cats, sector));
  }
  return cache;
}, [scanData, cats, [...expandedSectors].sort().join(",")]);
```

> **Why `[...expandedSectors].sort().join(",")` instead of `expandedSectors` directly?** React compares `useMemo` dependencies by reference. Every `setExpandedSectors` call creates a new `Set` instance, so a direct reference on the Set would always trigger recomputation even when the contents are unchanged. A serialised sort-order key provides value-based comparison. Use `// eslint-disable-next-line react-hooks/exhaustive-deps` to suppress the lint rule that wants the raw `expandedSetters` reference.

Then in the trace-building loop: `const subGroups = subGroupCache.get(sector) ?? [];`

**`buildNameToSectorMap` memoization:** Also wrap in `useMemo`, triggered by `cats`:

```typescript
const nameToSector = useMemo(() => buildNameToSectorMap(cats), [cats]);
```

### No-Sub-Sectors Edge Case

If a sector is in `expandedSectors` but `rollingCoverageBySubSectors` returns an empty array (all symbols have empty/null `sub_sector`), **use the rendering-path fallback** from the current implementation: show the sector's aggregate trace instead. This keeps the sector visible and makes the expand effectively a no-op. **Do not** add handler-level checks — that would duplicate the fallback logic and add expensive computation to the event handler.

```typescript
if (expandedSectors.has(sector)) {
  const subGroups = subGroupCache.get(sector) ?? [];
  if (subGroups.length === 0) {
    // No sub-sectors: show aggregate trace as fallback
    // (same trace as collapsed branch)
    ...
  } else {
    // Show sub-sector traces
    ...
  }
}
```

### Subtitle Height

When active sectors have long names (e.g., "Finance and Insurance"), the subtitle text extends significantly. Increase `margin.t` from 70 to **95** to accommodate the active-subtitle format ("Showing sub-sectors: Sector1, Sector2, Sector3…") on narrow viewports. Also set `title.automargin: true` so Plotly adjusts margin dynamically if the text overflows. Verify visually during manual testing with the longest sector name in the dataset.

---

## Test Plan

**Note:** Tests use the existing `categoriesFixture` (3 symbols: Manufacturing→Chemical Manufacturing, Finance and Insurance→2 sub-sectors) and `noSubSectorCategoriesFixture` (Manufacturing + Mining with empty sub-sectors) defined in `RollingCoverage.test.tsx`. No new fixtures needed.

### Existing tests to update

| Test | Current behavior (expand shows everything) | New behavior (selective) |
|------|-------------------------------------------|--------------------------|
| `default view shows one trace per sector plus universe` | 3 traces (2 sectors + 1 universe) | **Unchanged** — default is still all sectors |
| `legend click expands a sector (trace count increases)` | After Manufacturing click: 3 traces (sub-sector + Finance aggregate + universe) | After Manufacturing click: 2 traces (Manufacturing sub-sector + universe). Finance is **hidden**. |
| `legend click collapses a sub-sector (trace count returns to default)` | After collapse: 3 traces (back to default) | After collapse: 3 traces (back to default view — all sector aggregates restored) |
| `expanding a sector with no sub-sectors is a no-op` | 3 traces (same as default) | **Unchanged:** 3 traces (Mining aggregate + Manufacturing aggregate + universe — fallback) |

### New tests to add

| Test | Description | Verify |
|------|-------------|--------|
| `clicking one sector hides other sectors` | Click Manufacturing → only Manufacturing sub-sector + universe (2 traces) | Finance aggregate NOT present |
| `clicking two sectors shows sub-sectors for both` | Click Manufacturing then Finance → 3 sub-sector traces + universe = 4 traces | All sector aggregates hidden, sub-sectors present |
| `clicking an active sector removes it` | Activate Mfg + Finance → click Mfg to deactivate → only Finance sub-sectors + universe | Mfg trace gone, Finance sub-sector + universe remain |
| `deselecting last sector returns to default view` | Activate Mfg → click Mfg to deactivate → all sector aggregates restored (3 traces) | Same trace count and structure as default view |
| `"Show all sectors" button is visible when sectors are active` | Activate Manufacturing → button renders | `screen.getByRole("button", { name: /show all sectors/i })` exists |
| `"Show all sectors" button is hidden in default view` | Default render → button NOT present | `screen.queryByRole("button", { name: /show all sectors/i })` is null |
| `"Show all sectors" button is hidden during loading` | Loading state (no scan data) → button NOT present | `screen.queryByRole("button", { name: /show all sectors/i })` is null |
| `"Show all sectors" button resets to default` | Activate Mfg → click button → all sector aggregates return (3 traces) | Trace count back to 3, no sub-sector traces |
| `"Show all sectors" button hides after reset` | Activate Mfg → click button → button disappears | `screen.queryByRole("button", { name: /show all sectors/i })` is null |
| `subtitle shows active sector names when sectors are expanded` | Activate Mfg → subtitle changes to "Showing sub-sectors: Manufacturing" | `capturedLayout.title.text` contains "Showing sub-sectors" and "Manufacturing" |
| `subtitle reverts to default hint after "Show all sectors" click` | Activate Mfg → click button → subtitle shows default hint | `capturedLayout.title.text` contains "click again to collapse" |
| `universe click still no-op when other sectors active` | Activate Manufacturing → click universe → no change | Trace count unchanged |

---

## Implementation Steps

### Step 1 — Trace-building change + "Show all sectors" button + memoization + tests

**Files to modify:**

- `client/src/components/plots/RollingCoverage.tsx`
- `client/tests/components/RollingCoverage.test.tsx`

**Changes in `RollingCoverage.tsx`:**

1. **Trace-building loop:** Change the `else` branch: when `expandedSectors.size > 0` and sector is NOT in `expandedSectors`, skip entirely (don't push aggregate trace). When `expandedSectors.size === 0`, push all aggregate traces as before.
2. **Add `useMemo` for `rollingCoverageBySubSectors`:** Pre-compute all expanded sectors' sub-groups in a `Map<string, MonthlyCoverageGroup[]>`. Use `[...expandedSectors].sort().join(",")` as the dependency (value-based comparison avoids the Set reference-equality trap). Add `eslint-disable-next-line react-hooks/exhaustive-deps` to suppress the lint rule.
3. **Add `useMemo` for `buildNameToSectorMap`:** Wrap the existing call in `useMemo` keyed on `cats`.
4. **"Show all sectors" button:** Render a `<button>` above the `<Plot>` component, visible when `expandedSectors.size > 0`. Adjust outer div to `display: flex; flex-direction: column;` if needed.
5. **Subtitle:** Show active sector names when `expandedSectors.size > 0`, default hint otherwise. Add `title.automargin: true`. Increase `margin.t` to 95.
6. **No-sub-sector fallback:** Keep existing rendering-path fallback (show aggregate when `subGroups.length === 0`). Remove any handler-level guard (there is none currently — verify).

**Changes in `RollingCoverage.test.tsx`:**

Update the four existing tests listed above. Add the eleven new tests listed above (see Test Plan — New tests to add).

### Step 2 — Verify

- Run `npm run test` (all 155+ tests pass)
- Run TypeScript type-check (`npx tsc --noEmit` in client/)
- Manual review of diff for correctness
- Browser verification: default view, expand/collapse, multi-expand, button visibility, hover tooltips, z-order

---

## Files changed

```
M  client/src/components/plots/RollingCoverage.tsx
M  client/tests/components/RollingCoverage.test.tsx
```

No new files. No changes to server, shared types, store, or any other component. All dependencies (`sectorPalette.ts`, `coverageByMonth.ts`, `categoriesFixture`, `noSubSectorCategoriesFixture`) are already in place from the previous implementation steps.
