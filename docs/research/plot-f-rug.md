# Rug Plot for Plot F — Implementation Plan

## Problem

Plot F (Symbol Event Coverage Bar Chart) shows one bar per Symbol Event for the
active symbol. Bars with 0% coverage have y = 0 and are invisible — the user
cannot tell whether a scan occurred on a given date or not.

## Investigation: Does Plotly support rug plots?

Plotly.js v2.35.3 (confirmed via package.json on disk) does **not** have a
standalone `'rug'` trace type. The `marginal` parameter (which renders rugs,
box plots, or violin plots alongside histograms) is only available on
distribution-oriented trace types: `histogram`, `box`, `violin` — not on `bar`.
A survey of all 50 registered trace types in `node_modules/plotly.js/src/traces/`
confirms no rug exists.

## Approach Chosen (via user decision)

**Simulate a rug with a scatter trace placed at y = -0.03.**

Add a second trace to the existing `data` array: a `scatter` with
`mode: 'markers'` at a fixed y = -0.03, using `symbol: 'line-ns'` (a thin
vertical line) so they look like tick marks. This shows every scan's end_date
regardless of coverage rate.

### Changes required in `SymbolEventIntervalBar.tsx`

1. **Add rug trace** after the existing bar trace in the `data` array:
   - `type: 'scatter'`
   - `mode: 'markers'`
   - `x: rows.map((r) => r.end_date)` — same x values as bars
   - `y: rows.map(() => -0.03)` — constant y slightly below zero
   - `marker: { symbol: 'line-ns', size: 8, color: '#333' }`
   - `hovertemplate: 'Scan ending %{x}<extra></extra>'`
   - `showlegend: false`

   **Design rationale for `color: '#333'` / `size: 8`:**
   The purpose of the rug is to make invisible zero-coverage Symbol Event dates visible.
   A medium gray (`#666`) at small size (`6`) is too subtle — the ticks disappear
   against a white background, defeating the feature's goal. `#333` (dark gray)
   with `size: 8` (slightly taller ticks) provides enough contrast to be
   noticeable without drawing attention away from the bars that do have coverage.

   **`marker.line` omitted:** For the `line-ns` symbol (a thin vertical line `|`),
   Plotly's `marker.line` controls the outline/border around the marker shape.
   Since `line-ns` is itself a line (not a filled shape), a border has no visible
   effect. Only `marker.color` and `marker.size` are needed.

2. **Extend y-axis range** from `[0, 1]` to `[-0.05, 1]` so the rug trace is
   visible in the plotting area.

No other component files need changes — surveyed `SymbolEventCoverageScatter.tsx`,
`RollingCoverage.tsx`, `YearlyCoverageBar.tsx`, `CoverageVsWindowLine.tsx`:
all have their own `yaxis: { range: [0, 1] }` and correctly do not get the rug
(only Plot F benefits). `SymbolTab.tsx` needs no changes since it passes
`xRange` to `SymbolEventIntervalBar` — the parent is unaffected.

### Interaction note: rug clicks

The existing `onClick` handler on the Plot component calls
`setDateRange([x, x])` when a point is clicked. Plotly's `onClick` fires for
**all** traces, not just the bar trace. This means clicking a rug scatter marker
also sets `dateRange` to that scan's end_date — the same behavior as clicking a
bar. This is intentional and useful: it lets the user highlight a zero-coverage
Symbol Event on Plot E even though the bar is invisible.

### Edge cases

| Edge case | Behavior | Safe? |
|-----------|----------|-------|
| `rows` is empty (no Symbol Events for active symbol) | Empty scatter arrays → Plotly renders nothing | Yes, harmless |
| `rows` has 1 row | 1 rug tick at y=-0.03 | Yes, fine |
| `activeSymbol` is null | Component returns early "Select a symbol" text before any Plot rendering | Yes, rug never created |
| `data` is undefined (loading) | Component returns "Loading..." before any Plot rendering | Yes, rug never created |

No additional guard code is needed for these cases.

### Verification across the codebase

- `client/src/components/plots/SymbolEventIntervalBar.tsx` — the only file changed.
- `client/src/components/tabs/SymbolTab.tsx` — passes `xRange` unchanged; no modification needed.
- `client/src/components/plots/SymbolEventCoverageScatter.tsx` — has its own y-axis, separate from Plot F. No rug needed here (scatter plot, not a bar chart).
- `client/tests/handlers.ts` — MSW handlers for `/api/symbol-events` return `[]`. New test fixtures can be added for SymbolEventIntervalBar tests without modifying existing handlers.

## Visual result

```
  coverage rate
  1.0 |  ██
      |  ██  ██
  0.5 |  ██  ██  ██  ██
      |  ██  ██  ██  ██  ██
  0.0 |
      | ||| || | ||||| ||| | |   ← rug ticks at y=-0.03
      └──────────────────────────
         scan end_date →
```

Note that the bar row at y=0.0 is empty — zero-coverage bars are invisible.
The rug ticks below reveal the Symbol Event dates that would otherwise be hidden.

All Symbol Event dates are visible as tiny vertical ticks, even those with 0% coverage.

## Testing

Add `client/tests/components/SymbolEventIntervalBar.test.tsx` — Layer 3 component test
(Vitest + jsdom + MSW, following the pattern of existing component tests).

### Required test scenarios

1. **Rug trace is present in the data array** alongside the bar trace when an
   active symbol and Symbol Event data are available.
2. **Rug trace configuration is correct:** `type: 'scatter'`, `mode: 'markers'`,
   `symbol: 'line-ns'`, constant `y: -0.03`, `showlegend: false`.
3. **Y-axis range is extended:** the `layout.yaxis.range` is `[-0.05, 1]`.
4. **Empty state preserved:** when `activeSymbol` is null, the component renders
   "Select a symbol to see Symbol Events." and no Plot is created.
5. **Loading state preserved:** when data is still loading, the component renders
   "Loading..." and no Plot is created.
6. **Click on rug tick sets dateRange:** when a rug scatter marker is clicked,
   `setDateRange` is called with the scan's end_date (same behavior as clicking
   a bar).

### ScanIntervalRow fixture for tests

```typescript
// A minimal but realistic fixture covering 0%, 50%, and 98% coverage
const scanIntervalFixture: ScanIntervalRow[] = [
  { symbol: 'spy', end_date: '2025-01-01', total_dates: 100, dates_present: 98, all_ohlcv_dates_present: false },
  { symbol: 'spy', end_date: '2025-01-02', total_dates: 100, dates_present: 0,  all_ohlcv_dates_present: false },
  { symbol: 'spy', end_date: '2025-01-03', total_dates: 100, dates_present: 50, all_ohlcv_dates_present: false },
];
```

No changes to `client/tests/handlers.ts` are required — the test can use MSW's
`server.use()` to override the `/api/symbol-events` handler for the specific
test scope, or pass data directly via TanStack Query's `queryClient.setQueryData()`.

### Assertion approach

Since `react-plotly.js` renders into an SVG/WebGL canvas in jsdom (which doesn't
support full rendering), assertions should inspect the **props passed to the
`<Plot>` component** rather than the rendered DOM. Use a mock or a test-id on
the wrapping div (`data-testid="plot-f"`) combined with a spy on the Plot
component to capture the `data` and `layout` props.

Example structure:

```typescript
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SymbolEventIntervalBar } from '../../src/components/plots/SymbolEventIntervalBar';
import { useFilterStore } from '../../src/store/filterStore';
import type { ScanIntervalRow } from '@shared/types';

// Mock react-plotly.js to capture data/layout props
let capturedData: unknown = null;
let capturedLayout: unknown = null;
vi.mock('react-plotly.js', () => ({
  default: (props: { data: unknown; layout: unknown }) => {
    capturedData = props.data;
    capturedLayout = props.layout;
    return <div data-testid="plotly-mock" />;
  },
}));

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      {children}
    </QueryClientProvider>
  );
}
```

## Changelog

| Date | Change |
|------|--------|
| 2026-06-06 | Original plan |
| 2026-06-06 | Fixed ASCII art (bars at y=0 are invisible, consistent with problem statement); removed unnecessary `marker.line`; added testing section with fixture and assertion approach; added edge-case analysis; added click-interaction note; added design rationale for rug tick color/size; added cross-file verification survey |