# Rug Plot for Plot F — Fix Invisible `line-ns` Markers

## Problem

The rug trace added (feature branch `agent/plot-f-rug`, now merged to `main`)
exists in the Plotly data array and receives the correct layout
(`yaxis.range: [-0.05, 1]`, `yaxis.autorange: false`). Yet no rug markers are
visible at any coverage rate — 0%, 50%, or 100% show no tick marks below the
bar chart.

## Root Cause

The rug trace uses `symbol: 'line-ns'`, which draws an SVG path of a pure
vertical line (`M0,rc V-rc`). This path has no area — it is a 1‑dimensional
stroke with no fillable interior.

The marker config in the current code is:

```typescript
marker: { symbol: 'line-ns', size: 8, color: '#333' }
```

In Plotly.js's `singlePointStyle` (in `node_modules/plotly.js/src/components/drawing/index.js`, lines 757–915):

1. **`marker.color`** is used as the SVG `fill` attribute (line ~910:
   `Color.fill(sel, fillColor)`). On a line path, `fill` has **no visual
   effect** — you cannot fill a line.

2. **`marker.line.color`** would set the SVG `stroke` attribute, but it is
   **not specified**. It defaults to `undefined`.

3. **`marker.line.width`** would set the SVG `stroke-width`, but it is
   **not specified**. The code resolves line width to `0` (line ~836).

4. The critical line (line ~913) is:
   ```javascript
   if(lineWidth) { Color.stroke(sel, lineColor); }
   ```
   Since `lineWidth` is `0`, **no stroke is applied** to the marker at all.

The result: each rug marker's SVG `<path>` has `fill: #333` (which does
nothing on a line) and no `stroke` (which is what would make the line visible).
The markers exist in the DOM but are entirely invisible.

**The original plan mistakenly asserted that `marker.line` was unnecessary
for `line-ns`.** This was wrong. The `line-ns` symbol is a line stroke — it
requires `marker.line.color` and `marker.line.width` to be visible, just like
any other line-stroke symbol such as `line-ew`, `line-ne`, `line-nw`, etc.

## Fix

Add `marker.line` to the rug trace's marker config:

```typescript
marker: {
  symbol: 'line-ns',
  size: 8,
  color: '#333',
  line: { color: '#333', width: 1.5 },
},
```

### Rationale for values

| Attribute   | Value    | Reason                                                                                                                                 |
|-------------|----------|----------------------------------------------------------------------------------------------------------------------------------------|
| `line.color`| `'#333'` | Matches the intended design color from the original plan — dark gray, visible but not distracting.                                    |
| `line.width`| `1.5`    | A full pixel (`1`) is the minimum for a visible stroke; `1.5` gives slightly better screen-pixel coverage (anti-aliasing renders it cleanly) while remaining subtle. |

### Why `marker.color` is still needed

Even though `marker.color` has no visual effect on `line-ns` itself, Plotly's
styling code reads `marker.color` first and uses it as the fallback for several
styling pathways (gradients, patterns, hover). Keeping `color: '#333'` ensures
consistency if Plotly ever references the fill color for this marker. It is
harmless — the `line` attributes are what actually produce visible pixels.

### Interaction with existing design

The rug ticks should appear as thin vertical lines `|` about 11 pixels tall
(the `size: 8` parameter is scaled by a factor of 1.4 in the symbol definition:
`rc = round(8 * 1.4, 2) = 11.2`, giving a total path height of `2 * 11.2 = 22.4`
pixels). With `line.width: 1.5`, the stroke will render crisply at typical
screen resolutions.

## Implementation instructions for a coding agent

### 1. Edit `client/src/components/plots/ScanIntervalBar.tsx`

**How to locate the edit site:** Search the file for the string `symbol: "line-ns"`.
This will find exactly one match — the rug trace's marker config object on line 39:

```typescript
marker: { symbol: "line-ns", size: 8, color: "#333" },
```

**What to change:** Expand the single-line `marker` object literal to a multi-line
object and add a `line` key as a sibling of `symbol`, `size`, and `color`.

**Exact replacement** (match the original file text exactly, then replace):

```typescript
						marker: { symbol: "line-ns", size: 8, color: "#333" },
```

becomes:

```typescript
						marker: {
							symbol: "line-ns",
							size: 8,
							color: "#333",
							line: { color: "#333", width: 1.5 },
						},
```

> **Trailing comma:** The original single-line marker had no trailing comma after
> `"#333"`. The multi-line replacement adds one after the new `line` key, and no
> comma after the closing brace (since it is followed by `,` at the outer level).
> This matches the existing style in the file.

**Verify correctness of the replacement:** after editing, confirm the surrounding
trace definition reads correctly — the rug scatter trace has a `marker` key with
all four properties, followed by `hovertemplate` and `showlegend` on subsequent
lines.

### 2. Edit `client/tests/components/ScanIntervalBar.test.tsx`

**How to locate the edit site:** Search for the test named
`"rug trace has correct configuration"` (line 92). Inside that test, find the
following block (lines 109–112):

```typescript
		const marker = rugTrace.marker as Record<string, unknown>;
		expect(marker.symbol).toBe("line-ns");
		expect(marker.size).toBe(8);
		expect(marker.color).toBe("#333");
```

**What to change:** Insert two new assertions **after** `expect(marker.color).toBe("#333");`
and **before** the `yValues` assertions (which start at line 113).

**Exact replacement** (match the original file text exactly, then replace):

```typescript
		const marker = rugTrace.marker as Record<string, unknown>;
		expect(marker.symbol).toBe("line-ns");
		expect(marker.size).toBe(8);
		expect(marker.color).toBe("#333");
		const yValues = rugTrace.y as number[];
```

becomes:

```typescript
		const marker = rugTrace.marker as Record<string, unknown>;
		expect(marker.symbol).toBe("line-ns");
		expect(marker.size).toBe(8);
		expect(marker.color).toBe("#333");
		const markerLine = marker.line as Record<string, unknown>;
		expect(markerLine.color).toBe("#333");
		expect(markerLine.width).toBe(1.5);
		const yValues = rugTrace.y as number[];
```

### 3. Verify the fix

Run the test file to confirm the changes pass:

```bash
npx vitest run client/tests/components/ScanIntervalBar.test.tsx
```

Expected output: all tests in the file pass, including both the existing
`"rug trace has correct configuration"` test (now with two extra assertions)
and all other tests.

Optionally, also run the full test suite:

```bash
npm test
```

## Files to change (summary)

| File | Change |
|------|--------|
| `client/src/components/plots/ScanIntervalBar.tsx` (line ~39) | Add `line: { color: '#333', width: 1.5 }` to the rug trace's `marker` config. Expand from single-line to multi-line object literal. |
| `client/tests/components/ScanIntervalBar.test.tsx` (lines ~112–113) | Add two `marker.line` assertions after the existing `marker.color` assertion and before the `yValues` assertions. |

### No other files need changes

- `client/src/components/plots/ScanCoverageScatter.tsx` — not affected (no rug).
- `client/src/components/tabs/SymbolTab.tsx` — not affected (xRange pass-through only).
- `client/tests/handlers.ts` — not affected (scan-interval handler unchanged).
- `client/tests/mswServer.ts` — not affected.

## Edge cases

None. The fix is a purely additive config change. All existing edge cases
(empty rows, single row, null activeSymbol, undefined data) remain safe.

## Changelog

| Date       | Change                                                    |
|------------|-----------------------------------------------------------|
| 2026-06-06 | Original analysis and fix plan (initial draft)            |
| 2026-06-06 | Added implementation instructions: anchor text, insertion points, verification step, trailing comma note |