# Plan: Plot J — Sector drill-down with legend interaction

**Date:** 2026-06-16
**Status:** Draft

---

## 1. Problem

Plot J currently draws one line **per sub-sector** (~82 lines) plus the "all symbols" baseline, resulting in a cluttered, unreadable plot. The user must see 82 overlapping lines by default with no way to filter.

## 2. Requirements

1. **Default view:** Show only the top level of the sector hierarchy — one line per **sector** (20 lines) + the "all symbols" line.
2. **Drill-down:** Click a sector's legend entry to expand it, replacing that sector's aggregate line with its sub-sector lines.
3. **Multi-expand:** Multiple sectors can be expanded simultaneously.
4. **Color by sector:** Sub-sectors within the same sector are rendered in different shades of the same base sector color.
5. **Hover identification:** Hovering over a sub-sector trace shows the sub-sector name (tooltip).
6. **Translucency:** All non-universe traces are rendered with reduced opacity so overlapping lines are distinguishable.
7. **Z-order:** The "all symbols" line is always drawn last (foreground, highest z-order) regardless of which sectors/sub-sectors are shown.

## 3. Data context

| Dimension | Count |
|-----------|-------|
| Symbols with category data | 4,942 |
| Unique sectors | 20 |
| Unique sub-sectors | ~82 |
| Sub-sectors per sector | 1–21 (Manufacturing has 21) |

Current data source: `symbol_industry_df.parquet`, loaded via `GET /api/categories` → `SymbolCategory[]` with `{ symbol, sector, sub_sector }`.

Current utility: `rollingCoverageByCategory()` in `client/src/utils/coverageByMonth.ts` groups by `sub_sector` only, producing one trace per sub-sector plus the universe trace. This is the root of the clutter.

## 4. Design decisions (confirmed with user)

| Decision | Chosen option | Rationale |
|----------|--------------|-----------|
| Interaction mechanism | **Plotly legend click** | Clicking a sector legend entry toggles between sector aggregate and sub-sector lines. Most natural fit with Plotly's event system. |
| Sub-sector coloring | **Different shades of same base color** | Each sector gets a distinct categorical hue. Sub-sectors use lighter/darker tints of that hue for visual family grouping while remaining distinguishable via hover. |
| "All symbols" z-order | **Always on top** | The universe line is rendered last in the traces array and uses `opacity: 0.9` so it's always visible on top of all other lines. |
| Default view | **Sector-level lines + all symbols** | 20 sector lines + 1 universe line at startup. User clicks to expand. |

## 5. Detailed design

### 5.1 State management

The component maintains a single piece of local state:

```typescript
const [expandedSectors, setExpandedSectors] = useState<Set<string>>(new Set());
```

No store-level changes needed — this is component-local UI state. The same `useSymbolEvents()` and `useCategories()` hooks continue to supply the data.

**Loading guard:** The `onLegendClick` handler must not toggle sectors when `categories` is still loading (otherwise `lookupSector` gets an empty array and all clicks become no-ops). Wrap the handler in a check — if categories haven't loaded yet, return `false` without state mutation.

### 5.2 Utility function changes (`client/src/utils/coverageByMonth.ts`)

Replace the single `rollingCoverageByCategory()` with two functions:

**`rollingCoverageBySector(rows, categories): MonthlyCoverageGroup[]`**

Aggregates Symbol Event rows at the **sector** level (one group per sector + universe). Logic mirrors the existing function but groups by `sector` instead of `sub_sector`.

**`rollingCoverageBySubSectors(rows, categories, sector): MonthlyCoverageGroup[]`**

Aggregates Symbol Event rows at the **sub-sector** level for a single sector (one group per sub-sector within that sector). No universe trace — this function is called per expanded sector.

**Edge case — missing `sub_sector`:** Some `SymbolCategory` rows may have a valid `sector` but an empty or null `sub_sector`. `rollingCoverageBySubSectors` should skip such rows (they contribute to the sector aggregate but not to any sub-sector trace). Document this in the function's JSDoc.

**`rollingCoverageByCategory`** is removed (or renamed/deprecated).

**Updated exports:**

```typescript
export function rollingCoverageBySector(
  rows: ScanIntervalRow[],
  categories: SymbolCategory[],
): MonthlyCoverageGroup[]

export function rollingCoverageBySubSectors(
  rows: ScanIntervalRow[],
  categories: SymbolCategory[],
  sector: string,
): MonthlyCoverageGroup[]

export const UNIVERSE_LABEL = "all symbols";
```

### 5.3 Color palette (`client/src/utils/sectorPalette.ts` — new file)

A categorical palette of 20 distinct colors plus a per-sector shade generator.

**Sector colors:**
Use a 20-color qualitative palette (e.g. Tableau 20, d3 `schemeCategory20`, or Plotly's default). Hard-code 20 hex colors that are distinguishable (color-blind safe where possible):

```typescript
export const SECTOR_COLORS: string[] = [
  '#4e79a7', '#59a14f', '#f28e2b', '#e15759', '#b07aa1',
  '#76b7b2', '#ff9da7', '#9c755f', '#bab0ac', '#edc948',
  '#af7aa1', '#86b7d9', '#f08e2b', '#c75a5a', '#9e755f',
  '#babbac', '#edc938', '#4979a7', '#59a13f', '#e25749',
];
```

**Shade generation:**
For each sector color (hex), generate N shades by varying lightness and, optionally, saturation. Sub-sectors are assigned shade indices based on their alphabetical order within the sector:

```typescript
export function shadeOfColor(hex: string, index: number, total: number): string {
  // Convert hex to HSL, vary lightness from ~35% to ~80%
  // (wider range than 55-85% to keep 21 shades of Manufacturing distinct)
  // Also desaturate slightly for lighter shades to avoid pastel washout
  // index=0 → darker, index=total-1 → lighter
  // Returns rgba string with configurable alpha
}
```

**Edge case — single sub-sector:** When `total === 1`, the index is 0 and the shade should match the base sector color at the midpoint lightness (not the extreme dark end). Handle this explicitly: return the base color at ~55% lightness.

**Output format:** `rgba(r, g, b, alpha)` strings so opacity is embedded in the color.

## 5.4 RollingCoverage component rewrite (`client/src/components/plots/RollingCoverage.tsx`)

The component is substantially reworked. High-level structure:

```
RollingCoverage
├── useSymbolEvents()          — all Symbol Event rows
├── useCategories()             — all symbol→sector→sub_sector mappings
├── useState<Set<string>>       — expandedSectors
│
├── Compute:
│   ├── rollingCoverageBySector(data, categories) → sector groups
│   ├── per expanded sector:
│   │   └── rollingCoverageBySubSectors(data, categories, sector) → sub-sector groups
│   │
│   └── Build traces array:
│       ├── [0] Universe trace (opacity 0.85, black, width 3, always visible)
│       ├── [1…20] Sector traces (opacity 0.65, one per sector)
│       └── Replaced by sub-sector traces for expanded sectors
│           └── Each: opacity 0.6, shade of sector palette color
│
├── onLegendClick handler       — toggles expansion (guarded: no-op while categories loading)
├── onLegendDoubleClick handler — (optional, collapse all)
│
└── <Plot data={traces} layout={layout} />
```

**Trace structure:**

```typescript
const allTraces: Plotly.Data[] = [];

// Build sectorIndexMap for color lookup
const sectorIndexMap = new Map<string, number>();
sortedSectors.forEach((s, i) => sectorIndexMap.set(s, i));

// 1. Sector-level / sub-sector traces first (rendered bottom)
for (const sector of sortedSectors) {
  const colorIndex = sectorIndexMap.get(sector) ?? 0;
  if (expandedSectors.has(sector)) {
    // Expanded: show sub-sector traces
    const subGroups = rollingCoverageBySubSectors(data, categories ?? [], sector);
    for (let i = 0; i < subGroups.length; i++) {
      const shade = shadeOfColor(SECTOR_COLORS[colorIndex], i, subGroups.length);
      allTraces.push({
        type: 'scatter',
        mode: 'lines+markers',
        name: subGroups[i].name,          // sub-sector name
        legendgroup: sector,              // grouped under sector in legend
        legendgrouptitle: { text: sector }, // group title
        showlegend: true,
        x: subGroups[i].months,
        y: subGroups[i].coverage,
        line: { color: shade, width: 1.5 },
        marker: { symbol: 'circle', size: 2 },
        opacity: 0.6,
        hovertemplate: `<b>${sector}</b> → <b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>`,
      });
    }
  } else {
    // Collapsed: show sector aggregate trace
    allTraces.push({
      type: 'scatter',
      mode: 'lines+markers',
      name: sector,
      x: sectorGroups[i].months,
      y: sectorGroups[i].coverage,
      line: { color: SECTOR_COLORS[colorIndex], width: 2 },
      marker: { symbol: 'circle', size: 3 },
      opacity: 0.65,
      hovertemplate: `<b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>`,
    });
  }
}

// 2. Universe trace last (rendered top = highest z-order)
allTraces.push({
  type: 'scatter',
  mode: 'lines+markers',
  name: UNIVERSE_LABEL,
  x: universeGroup.months,
  y: universeGroup.coverage,
  line: { color: 'black', width: 3 },
  marker: { symbol: 'circle', size: 3 },
  opacity: 0.85,
  hovertemplate: `%{y:.2%}<extra>%{fullData.name}</extra>`,
});
```

**Z-order:** Plotly renders traces in array order (first = bottom layer, last = top layer). Placing the universe trace last ensures it sits visually on top of all sector and sub-sector lines.

**Legend click handler:**

```typescript
function onLegendClick(e: Readonly<Plotly.LegendClickEvent>): boolean {
  // Guard: if categories haven't loaded yet, ignore clicks
  if (!categories) return false;

  // Use e.data[e.curveNumber] to get the clicked trace.
  // curveNumber indexes into the original data array (pre-Plotly processing),
  // which is safer than indexing into e.fullData.
  const trace = e.data[e.curveNumber];
  if (!trace || trace.name === UNIVERSE_LABEL) return false;

  const clickedName: string = trace.name;
  const sector = lookupSector(clickedName, categories);
  if (!sector) return false;

  setExpandedSectors(prev => {
    const next = new Set(prev);
    if (next.has(sector)) {
      next.delete(sector); // Collapse: remove sub-sectors, show sector
    } else {
      next.add(sector); // Expand: hide sector, show sub-sectors
    }
    return next;
  });

  return false; // Prevent Plotly's default visibility toggle
}
```

The `lookupSector` helper maps a trace name to its parent sector:

| Trace name type | Resolution |
|----------------|------------|
| Sector name (e.g. "Manufacturing") | Is this name a known sector? → return it |
| Sub-sector name (e.g. "Chemical Manufacturing") | Find which sector this sub-sector belongs to → return parent sector |

This is O(1) with a `Map<name, sector>` precomputed from categories. If a sector name and sub-sector name happen to be identical (extremely unlikely), the sector name match takes priority.

**Hover behavior:**

`hovertemplate` is set on each trace. For sub-sector traces:

```
<b>{sector}</b> → <b>%{fullData.name}</b><br>Coverage: %{y:.1%}<extra></extra>
```

The `<extra></extra>` tag suppresses the secondary trace title that Plotly appends by default, keeping the tooltip clean with just the sub-sector name and coverage value.

**Plot layout changes:**

```typescript
layout: {
  title: {
    text: "Plot J — Monthly coverage: Sectors" +
      "<br><sub>" +
      "Click a sector in the legend to expand its sub-sectors; " +
      "click again to collapse" +
      "</sub>",
  },
  height: 420,  // slightly taller for drill-down
  margin: { l: 50, r: 20, t: 70, b: 40 },
  yaxis: { title: { text: "coverage rate" }, range: [0, 1.05] },
  legend: {
    // No special config needed; Plotly auto-populates from traces
    traceorder: 'normal', // sectors in order, universe at bottom
  },
  hovermode: 'x unified',
}
```

Using `hovermode: 'x unified'` shows all traces' y-values at the hovered x in one tooltip panel, which is more readable than `'closest'` when many lines overlap.

### 5.5 Avoiding Plotly legend limitations

The dynamic trace count approach (rebuilding the traces array when a sector is expanded/collapsed) has a key implication: the legend entries change as traces are added or removed. When a sector is collapsed, its sub-sector traces are removed from the array, and the sector trace is added back. The legend updates automatically.

**Edge case to handle:** If the user expands a sector, then the data source refreshes (unlikely with `staleTime: Infinity`, but defensive), the expanded sectors set should remain intact.

**Performance consideration:** With all sub-sector traces visible (~82), the render is ~2× the current default, but still well within Plotly scatter performance (line traces are much lighter than scattergl heatmaps). No WebGL needed.

## 6. Files to modify

| File | Change | Type |
|------|--------|------|
| `client/src/utils/coverageByMonth.ts` | Replace `rollingCoverageByCategory()` with `rollingCoverageBySector()` and `rollingCoverageBySubSectors()` | Modify |
| `client/src/utils/sectorPalette.ts` | New file: 20-sector categorical palette + per-sector shade generator | Create |
| `client/src/components/plots/RollingCoverage.tsx` | Rewrite: expandedSectors state, dynamic trace building, legend click handler, opacity, z-order. Preserve `data-testid="plot-j"` on outer div. | Modify |
| `client/tests/utils/coverageByMonth.test.ts` | Update tests for the two new functions | Modify |
| `client/tests/components/RollingCoverage.test.tsx` | New: component tests following `SymbolEventIntervalBar.test.tsx` pattern — capturable Plotly mock, trace counts, legend click simulation | Create |
| `client/src/utils/coverageGradient.ts` | No changes needed (coverage gradient is used by other plots, not Plot J) | — |

## 7. Implementation order

| Step | What | Deliverable |
|------|------|-------------|
| 1 | **Create `sectorPalette.ts`** | 20-color palette array + `shadeOfColor()` function. Unit-test that shades are valid CSS colors and produce correct HSL variations, including the single-sub-sector edge case. |
| 2 | **Refactor `coverageByMonth.ts`** | `rollingCoverageBySector()` (sector-level aggregate) + `rollingCoverageBySubSectors()` (per-sector sub-sector aggregate, skipping null/empty `sub_sector`). Update existing tests and add new ones. |
| 3 | **Rewrite `RollingCoverage.tsx`** | Dynamic traces, legend click handler, expandedSectors state, opacity, z-order, hover template. Preserve `data-testid="plot-j"` on the outer div. |
| 4 | **Update component tests** | Add tests for RollingCoverage behavior following the `SymbolEventIntervalBar.test.tsx` pattern — capturable Plotly mock, trace count assertions, legend click simulation. |
| 5 | **Verify manually** | `npm run dev`, check: default view (21 traces), expand/collapse cycles, multi-expand, hover tooltips, z-order (black line on top), translucency. |
| 6 | **Clean up & commit** | Remove dead code, final review, conventional commit. |

## 8. Risks and considerations

### 8.1 Plotly legend event handling in react-plotly.js

The `onLegendClick` prop on `<Plot>` fires before Plotly's internal handler. Returning `false` from the handler **prevents the default toggle** — this is the standard Plotly pattern. However, react-plotly.js wraps this differently:

- In react-plotly.js v2.6.x, `onLegendClick` is bound to Plotly's `plotly_legendclick` event
- The handler receives `(event: Readonly<Plotly.LegendClickEvent>)` — `event.curveNumber` gives the trace index in the **original data array** (`event.data`)
- Returning `false` prevents the default visibility toggle
- **Important caveat:** Use `event.data[event.curveNumber]` to get the clicked trace, not `event.fullData[curveNumber]`. Plotly's `fullData` may differ in length or order from the original `data` after post-processing.
- **Categories loading guard:** If categories haven't loaded yet (`undefined`), the handler should return `false` early to avoid no-op clicks.

### 8.2 Legend group titles with dynamic traces

When sub-sector traces are visible, we want them visually grouped under their sector in the legend. Plotly supports `legendgroup` + `legendgrouptitle` on traces. However:

- The group title appears only when at least one trace with that `legendgroup` is visible
- When collapsing back to sector aggregate, we remove sub-sector traces, so the group title disappears

This is acceptable behavior — the sector name appears as a normal legend entry in collapsed state.

### 8.3 Trace array ordering

Plotly renders traces in array order (first = bottom, last = top). The "all symbols" line must be **last** in the array to sit on top. Traces are built by iterating over sorted sectors and conditionally pushing either a sector-level trace or sub-sector traces for each sector, followed by the universe trace:

```typescript
for (const sector of sortedSectors) {
  if (expandedSectors.has(sector)) {
    // push sub-sector traces (middle layer for this sector)
  } else {
    // push sector trace (bottom layer for this sector)
  }
}
// universe trace last (top layer)
```

This interleaved approach keeps legend ordering stable: sub-sector traces for an expanded sector appear exactly where that sector's trace would have been in collapsed state.

### 8.4 Color blindness

The Tableau 20 palette provides decent distinction for most common color vision deficiencies, though red-green issues may affect some pairs. Given that:

1. Users can hover to identify specific traces
2. Lines are distinguishable by position even without color
3. This is a local tool, not a published product

The Tableau 20 palette is acceptable. If color-blind accessibility is a priority later, add a toggle for a color-blind-safe palette (e.g., Wong's palette).

### 8.5 Legend length with all sectors expanded

If all 20 sectors are expanded simultaneously, the legend shows ~82 sub-sector entries + "all symbols" = 83 entries. This is large but:

- Plotly's legend scrolls vertically if it exceeds the plot height
- Users are unlikely to expand all 20 sectors at once
- If this becomes a problem, a "Collapse all" button or double-click-to-collapse-all behavior can be added later

### 8.6 Test strategy

| Test type | Scope | Approach |
|-----------|-------|----------|
| Unit | `sectorPalette.ts` | `shadeOfColor` produces valid CSS, shades are distinct, single-sub-sector edge case returns midpoint lightness |
| Unit | `coverageByMonth.ts` | `rollingCoverageBySector` correctly aggregates 20 sectors; `rollingCoverageBySubSectors` returns correct groups for a sector, skips empty/null `sub_sector` rows |
| Component | `RollingCoverage.tsx` | Use the established mock pattern from `SymbolEventIntervalBar.test.tsx` — override the global react-plotly.js mock to capture `data`, `layout`, and the `onLegendClick` handler. Assert trace count and structure for default (21 traces) and expanded states. |
| Component | Legend click | Capture the mock `onLegendClick` prop, invoke it with a synthetic `LegendClickEvent`, assert `expandedSectors` state updates correctly via re-render trace count changes |

**Existing test infrastructure leveraged:**

- `setup.ts` already mocks react-plotly.js → override per test to capture props
- MSW handlers in `handlers.ts` serve `categoriesFixture` with 3 known symbols across 2 sectors
- For Symbol Event data, add a per-test MSW override (same pattern as `SymbolEventIntervalBar.test.tsx`) or use the default `[]` if the unit tests cover logic

**Component test for click behavior** (following `SymbolEventIntervalBar.test.tsx` pattern):

```typescript
// Override global mock to capture onLegendClick
let capturedOnLegendClick: ((e: LegendClickEvent) => boolean) | null = null;
vi.mock("react-plotly.js", () => ({
  default: (props: { onLegendClick: unknown }) => {
    capturedOnLegendClick = props.onLegendClick as (e: LegendClickEvent) => boolean;
    return <div data-testid="plotly-mock" />;
  },
}));

it("expands sector on legend click", async () => {
  server.use(
    http.post("/api/symbol-events", () =>
      HttpResponse.json(scanIntervalFixture),
    ),
  );
  render(<RollingCoverage />, { wrapper: Wrapper });
  await waitFor(() => expect(capturedOnLegendClick).not.toBeNull());

  // Simulate clicking a sector legend entry
  const result = capturedOnLegendClick!({
    event: new MouseEvent("click"),
    node: {} as PlotlyHTMLElement,
    curveNumber: 1, // first sector trace
    expandedIndex: 0,
    data: [{ name: "Manufacturing" }] as Plotly.Data[],
    // ... other required LegendClickEvent fields
  });
  expect(result).toBe(false);
  // After re-render, trace count should change
});
```

## 9. Future considerations (not in scope)

- **Plotly legend search/filter** — Add a search box above the legend to filter visible sector entries
- **Collapse all button** — A reset button that collapses all expanded sectors
- **Right-click to collapse** — Use `plotly_legenddoubleclick` to collapse all expanded sectors on double-click
- **Download as image with full legend** — Plotly's built-in camera export works with dynamic traces
- **Sector count badge in legend** — Show "(N sub-sectors)" next to each sector legend entry
