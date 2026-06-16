# TODO: Plot J — Sector Drill-down with Legend Interaction

**Based on:** `docs/research/plot-j-sector-drilldown-plan.md`
**Branch:** `agent/plot-j-sector-drilldown`
**Incremental workflow:** Implement one step at a time → test → verify → commit → stop. Do not write code for step N+1 before step N is committed.

---

## Summary

Replace the current Plot J (`RollingCoverage.tsx`) which draws one trace per **sub-sector** (~82 lines + universe) with a drill-down approach: default view shows one trace per **sector** (20 lines + universe). Clicking a sector's legend entry expands it, replacing that sector's aggregate line with its sub-sector lines. Multiple sectors can be expanded simultaneously.

**Key decisions (confirmed):**

- Remove `rollingCoverageByCategory()` entirely
- Create separate `client/src/utils/sectorPalette.ts` (not merged into `coverageGradient.ts`)
- Update existing `coverageByMonth.test.ts` + create new `RollingCoverage.test.tsx`

---

## Step 1 — Create `client/src/utils/sectorPalette.ts`

**Deliverable:** New file with a 20-color categorical palette array + `shadeOfColor()` function.

**Details:**

- 20-color qualitative palette (Tableau-20-inspired): `SECTOR_COLORS: string[]`
- `shadeOfColor(hex, index, total)`: converts hex to HSL, varies lightness ~35%–80% (wider range for Manufacturing's 21 sub-sectors), desaturates lighter shades. Returns `rgba(r, g, b, alpha)` so opacity is embedded.
- **Single-sub-sector edge case:** when `total === 1`, return base color at ~55% lightness (midpoint, not extreme dark).

**Tests (in existing `client/tests/utils/coverageGradient.test.ts` or new `sectorPalette.test.ts`):**

- Output shades are valid CSS rgba strings
- Shades for the same sector are distinct from each other
- Single sub-sector returns midpoint lightness (not darkest)
- Palette has exactly 20 distinct colors
- `shadeOfColor` with alpha parameter produces correct opacity

**Per-step loop:** Implement → `npm test` (all pass) → lint/type-check → `git status` → commit

---

## Step 2 — Refactor `client/src/utils/coverageByMonth.ts`

**Deliverable:** Replace `rollingCoverageByCategory()` with two new functions.

**Details:**

- **`rollingCoverageBySector(rows, categories): MonthlyCoverageGroup[]`** — aggregates at sector level (one group per sector + universe). Grouping key is `category.sector`.
- **`rollingCoverageBySubSectors(rows, categories, sector): MonthlyCoverageGroup[]`** — aggregates at sub-sector level for a single sector. **Skipping rule:** rows with empty/null `sub_sector` are skipped (they contribute to sector aggregate but not to sub-sector traces). Document this in JSDoc.
- Remove `rollingCoverageByCategory()` entirely.
- Keep `UNIVERSE_LABEL` export unchanged.
- Preserve the same aggregation logic (bucket accumulation, month sorting, coverage ratios).

**Tests (update `client/tests/utils/coverageByMonth.test.ts`):**

- Rename existing test descriptions from `rollingCoverageByCategory` to new function names
- `rollingCoverageBySector`: empty rows → universe only; single sector; multiple sectors; symbol with multiple categories doesn't double-count universe; symbols missing from categories contribute to universe only; alphabetical ordering
- `rollingCoverageBySubSectors`: returns correct sub-sector groups for a given sector; skips rows with null/empty `sub_sector`; empty when sector has no symbols; ordering

**Per-step loop:** Implement → `npm test` (all pass) → lint/type-check → `git status` → commit

---

## Step 3 — Rewrite `client/src/components/plots/RollingCoverage.tsx`

**Deliverable:** Fully rewritten component with drill-down interaction.

**Details:**

- **State:** `const [expandedSectors, setExpandedSectors] = useState<Set<string>>(new Set())` — component-local, no store changes.
- **Data hooks:** Uses existing `useScanIntervals()` and `useCategories()`.
- **Trace construction:**
  - Iterate sorted sectors. For each: if expanded → push sub-sector traces via `rollingCoverageBySubSectors`; else → push sector trace via `rollingCoverageBySector`.
  - Universe trace pushed **last** (highest z-order — Plotly renders first=bottom, last=top).
- **Coloring:** Sector traces use `SECTOR_COLORS[colorIndex]`. Sub-sector traces use `shadeOfColor(SECTOR_COLORS[colorIndex], i, subGroups.length)`.
- **Opacity:** Universe: 0.85, Sector: 0.65, Sub-sector: 0.6.
- **Z-order:** Universe trace last in array (rendered on top). Black line, width 3.
- **Legend groups:** Sub-sector traces use `legendgroup: sector` + `legendgrouptitle: { text: sector }`.
- **Legend click handler:** `onLegendClick` — guard against `!categories` (return `false`). Look up clicked trace name → resolve sector → toggle in `expandedSectors` set. Return `false` to prevent Plotly's default visibility toggle. Use `event.data[event.curveNumber]` (not `fullData`).
- **Hover:** `hovertemplate` with `<extra></extra>` to suppress secondary trace title. Sub-sector format: `<b>{sector}</b> → <b>%{fullData.name}</b>`.
- **Layout:** `height: 420`, `hovermode: 'x unified'`, subtitle explaining legend click behavior, `margin: { l: 50, r: 20, t: 70, b: 40 }`.
- **Guard:** External `div` preserves `data-testid="plot-j"`.
- **Loading state:** When no data, show `<div data-testid="plot-j">Loading...</div>` (same as current).

**Per-step loop:** Implement → `npm test` (all pass) → lint/type-check → `git status` → commit

---

## Step 4 — Create `client/tests/components/RollingCoverage.test.tsx`

**Deliverable:** Component tests for the rewritten RollingCoverage.

**Details (follow `ScanIntervalBar.test.tsx` pattern):**

- Override global react-plotly.js mock per-test to capture `data`, `layout`, and `onLegendClick` props.
- Use existing `Wrapper` pattern (`QueryClientProvider` with `retry: false`).
- **Tests:**
  - Loading state before data arrives → `<div data-testid="plot-j">Loading...</div>`
  - Default view (all sectors collapsed) → trace count = 21 (20 sectors + 1 universe)
  - Default view: first trace is a sector trace (not universe)
  - Default view: last trace is the universe (black, width 3)
  - Categories loading guard: `onLegendClick` returns `false` when categories is null
  - Legend click expands a sector: capture `onLegendClick`, simulate click on a sector trace, assert trace count changes (adds sub-sector traces, removes sector trace)
  - Legend click collapses a sector: expand then collapse, trace count returns to default
  - Multiple sectors can be expanded simultaneously
  - Clicking universe trace does nothing (returns `false` without state change)
  - Hover template contains `<b>Manufacturing</b> → <b>%{fullData.name}</b>` for sub-sector traces
  - Hover template for sector traces contains `<b>%{fullData.name}</b>`

**MSW overrides:**

- Override `POST /api/scan-intervals` to serve a fixture with symbols spanning multiple sectors and sub-sectors (use `categoriesFixture` from `handlers.ts`).
- Override `GET /api/categories` to use `categoriesFixture`.

**Per-step loop:** Write tests → `npm test` (all pass) → lint/type-check → `git status` → commit

---

## Step 5 — Manual verification

**Deliverable:** Visual confirmation that everything works.

**Steps:**

1. `npm run dev` — start both servers
2. Open browser, navigate to app
3. Navigate to Broad Trends tab (ScanTab)
4. Verify default view: 21 traces (20 sectors + 1 universe) — not 83
5. Click a sector legend entry → sector expands to sub-sectors
6. Click same sector again → collapses back to single line
7. Expand multiple sectors simultaneously
8. Hover over sub-sector traces → tooltip shows sector → sub-sector name
9. Verify "all symbols" (black line) is visually on top of all other traces
10. Verify translucency makes overlapping lines distinguishable
11. Toggle pre/post scan windows, verify data updates
12. Check that `data-testid="plot-j"` is present on outer div

**Per-step loop:** Verify → fix any issues → commit fixes if needed

---

## Step 6 — Clean up & final commit

**Deliverable:** Clean working tree, no dead code, final commit.

**Details:**

- Run `npm test` (full suite) — all must pass
- Run TypeScript type-check: `npx tsc --noEmit` (from client dir) — zero errors
- Verify no dead imports or unused exports
- Confirm `git status` shows only intended files
- Final review commit

---

## Implementation Order (summary)

| Step | What | Files touched |
|------|------|---------------|
| 1 | Create `sectorPalette.ts` + tests | `client/src/utils/sectorPalette.ts`, `client/tests/utils/sectorPalette.test.ts` |
| 2 | Refactor `coverageByMonth.ts` + update tests | `client/src/utils/coverageByMonth.ts`, `client/tests/utils/coverageByMonth.test.ts` |
| 3 | Rewrite `RollingCoverage.tsx` | `client/src/components/plots/RollingCoverage.tsx` |
| 4 | Add component tests | `client/tests/components/RollingCoverage.test.tsx` |
| 5 | Manual verification | — |
| 6 | Clean up & final commit | — |

---

## Branch

Create branch `agent/plot-j-sector-drilldown` before implementing step 1.
