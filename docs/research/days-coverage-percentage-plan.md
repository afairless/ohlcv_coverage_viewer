# Plan: Add "Coverage %" statistic to GlobalStats Days section

> **Note:** After review, the plan was updated (2026-06-18): renamed the field to `daysCoverageRate`
> (stores a 0–1 ratio, not a percentage) to avoid naming inconsistency with other `*Coverage` fields.
> Added a zero-state test for `expectedDays === 0` and specific FRONTEND.md update content.

**Date:** 2026-06-18  
**Author:** AI agent  
**Status:** Proposed (not yet implemented)

---

## 1. Problem / Motivation

The GlobalStats panel on the Overview tab currently shows two statistics under the "Days" label:

- **Expected** — sum of `total_dates` across all filtered symbols
- **Present** — sum of `dates_present` across all filtered symbols

These raw counts are informative, but they require the user to do mental math to compute the overall coverage rate across the universe: (Present / Expected) × 100. Adding a third statistic — **Coverage %** — saves the user one mental step and makes the panel more self-contained.

---

## 2. Proposed Solution

Add a new `daysCoverageRate` field to the `GlobalStats` interface, compute it in `useGlobalStats`, and display it in `GlobalStats.tsx` as a third line under the "Days" section.

### Formula

```
daysCoverageRate = daysPresent / expectedDays  (ratio 0–1)
```

- Display format: same `pct()` helper that other percentage fields use → one decimal place followed by `%` (e.g., `"82.3%"`)
- Stored as a 0–1 **ratio** (not a percentage) to be consistent with `meanCoverage` and `medianCoverage`
- Edge case: if `expectedDays === 0`, return `0` (avoid division by zero)
- The value rounds naturally via `toFixed(1)` in the existing `pct()` helper

### Where it goes

In the `GlobalStats.tsx` grid, the "Days" column currently has two lines:

```
Days
Expected: 34,912
Present: 28,730
```

After the change it will have three:

```
Days
Expected: 34,912
Present: 28,730
Coverage: 82.3%
```

The new line should appear **third**, after Present, to maintain a logical flow: raw totals followed by the derived ratio.

---

## 3. Affected Files and Changes

| # | File | Change |
|---|------|--------|
| 1 | `shared/types.ts` | Add `daysCoverageRate: number` to `GlobalStats` interface |
| 2 | `client/src/hooks/useGlobalStats.ts` | Compute `daysCoverageRate` near the `expectedDays` / `daysPresent` computation; include it in the returned object |
| 3 | `client/src/components/layout/GlobalStats.tsx` | Add a third `<div>` inside the "Days" column showing `Coverage: {pct(stats.daysCoverageRate)}` |

### No changes required

| File | Reason |
|------|--------|
| `server/src/queries/symbolSummary.ts` | The computation is 100% client-side from already-available data (`total_dates` + `dates_present`). No new server endpoint or query modification needed. |
| `client/src/api/client.ts` | No API changes — uses existing `symbolSummary` endpoint response. |
| `client/src/store/filterStore.ts` | No store changes — the new value is a pure derivative of existing state. |
| `server/tests/` | No server-side changes. |
| `client/tests/handlers.ts` | Fixture data already has `total_dates` and `dates_present` — the computation just uses what's there. |

---

## 4. Detailed Implementation

### 4.1 `shared/types.ts` — Add field to `GlobalStats`

Find the `GlobalStats` interface and add `daysCoverageRate` after `daysPresent`:

```diff
 export interface GlobalStats {
   config: WindowConfig;
   symbolsShown: number;
   symbolsTotal: number;
   meanCoverage: number;
   medianCoverage: number;
   zeroCount: number;
   fullCount: number;
   expectedDays: number;
   daysPresent: number;
+  daysCoverageRate: number;
   meanLongestGap: number;
   medianLongestGap: number;
   pctSymbolsAboveGapThreshold1: number;
   pctSymbolsAboveGapThreshold2: number;
 }
```

### 4.2 `client/src/hooks/useGlobalStats.ts` — Add computation

Find the line where `daysPresent` is computed and add `daysCoverageRate` immediately after:

```diff
   const expectedDays = filtered.reduce((s, r) => s + r.total_dates, 0);
   const daysPresent = filtered.reduce((s, r) => s + r.dates_present, 0);
+  const daysCoverageRate = expectedDays > 0 ? daysPresent / expectedDays : 0;
```

Then add `daysCoverageRate` to the returned object:

```diff
   return {
     config: { pre, post },
     symbolsShown: filtered.length,
     symbolsTotal: allSymbols.length,
     meanCoverage,
     medianCoverage,
     zeroCount,
     fullCount,
     expectedDays,
     daysPresent,
+    daysCoverageRate,
     meanLongestGap,
     medianLongestGap,
     pctSymbolsAboveGapThreshold1: pct1,
     pctSymbolsAboveGapThreshold2: pct2,
   };
```

**Key point:** `daysCoverageRate` is stored as a 0–1 ratio (e.g., `0.823`), matching how
`meanCoverage` and `medianCoverage` are stored. The `pct()` helper in `GlobalStats.tsx`
handles the ×100 conversion for display.

### 4.3 `client/src/components/layout/GlobalStats.tsx` — Add UI element

Find the "Days" column block and add a third line after the "Present" line:

```diff
   <div>
     <div style={{ fontWeight: 600 }}>Days</div>
     <div data-testid="expected-days">Expected: {int(stats.expectedDays)}</div>
     <div>Present: {int(stats.daysPresent)}</div>
+    <div data-testid="days-coverage-rate">Coverage: {pct(stats.daysCoverageRate)}</div>
   </div>
```

**Note:** The value is already stored as a 0–1 ratio (see §4.2), so `pct()`
(which does ×100 and formats to one decimal) works directly — no division or
double-multiply needed. This is consistent with how `meanCoverage` and
`medianCoverage` are displayed.

**Test id:** Uses `data-testid="days-coverage-rate"` rather than `"days-coverage-pct"`
to accurately reflect that the value is a rate/ratio, not a pre-computed percentage.

---

## 5. Test Changes

### 5.1 Existing GlobalStats test — add assertion for new field

The existing `GlobalStats.test.tsx` already has two tests:

1. **"shows a loading state before data arrives"** — unchanged, still passes.
2. **"renders mean coverage from mocked API"** — add an assertion that `daysCoverageRate` is correct given the fixture data.

The fixture data (`handlers.ts`):

- `spy`: total_dates=963, dates_present=944
- `qqq`: total_dates=963, dates_present=944
- `nugt`: total_dates=800, dates_present=0

After filtering (no sidebar filters active, so all 3 symbols pass):

```
expectedDays = 963 + 963 + 800 = 2726
daysPresent  = 944 + 944 + 0   = 1888
daysCoverageRate = 1888 / 2726 ≈ 0.6926... (ratio)
             → displayed via pct() ≈ 69.3%
```

Add a separate `it()` block for the new field to keep assertions focused:

```typescript
it("renders days coverage rate from mocked API", async () => {
  render(<GlobalStats />, { wrapper: Providers });
  await waitFor(() =>
    expect(screen.getByTestId("days-coverage-rate")).toHaveTextContent("69.3%"),
  );
});
```

### 5.2 Existing OverviewTab test — add assertion for the new field

The existing `OverviewTab.test.tsx` test "renders plots when data loads successfully" already waits for `global-stats` to appear. Extend it to also verify the new testid exists:

```diff
   // GlobalStats renders after data loads
   await waitFor(() =>
     expect(screen.getByTestId("global-stats")).toBeInTheDocument(),
   );
+  await waitFor(() =>
+    expect(screen.getByTestId("days-coverage-rate")).toBeInTheDocument(),
+  );
```

### 5.3 Edge-case: division by zero (defensive)

If the filter reduces `expectedDays` to 0 (e.g., everything filtered out), `daysCoverageRate` will be 0 due to the guard in `useGlobalStats`. This is already handled:

```typescript
const daysCoverageRate = expectedDays > 0 ? daysPresent / expectedDays : 0;
```

**Add a zero-state test** to verify this edge case. Use a filter that eliminates all
symbols (e.g., a coverage range of `[1.5, 2.0]`), then verify the displayed value is `0.0%`:

```typescript
it("shows 0.0% coverage rate when all symbols are filtered out", async () => {
  // Set coverage range to an impossible value so nothing passes the filter
  useFilterStore.getState().setCoverageRange([1.5, 2.0]);
  render(<GlobalStats />, { wrapper: Providers });
  await waitFor(() =>
    expect(screen.getByTestId("days-coverage-rate")).toHaveTextContent("0.0%"),
  );
});
```

Note: This test requires that `setCoverageRange` exists on the filter store. If it
exposes a different API (e.g., `coverageRange` as a direct setter), adjust accordingly.

### 5.4 Summary of test additions

| Test file | What to add |
|-----------|-------------|
| `client/tests/components/GlobalStats.test.tsx` | New `it()` block asserting `days-coverage-rate` shows `"69.3%"` from fixture data |
| `client/tests/components/GlobalStats.test.tsx` | New `it()` block for the zero-state edge case (expectedDays=0 → 0.0%) — see §5.3 |
| `client/tests/components/OverviewTab.test.tsx` | Add `expect(screen.getByTestId("days-coverage-rate")).toBeInTheDocument()` to the "renders plots" test |

No changes to `client/tests/handlers.ts` — the fixture data already includes all required columns (`total_dates`, `dates_present`).

No changes to server-side tests — no server code was modified.

---

## 6. Documentation Updates

| Document | Change |
|----------|--------|
| `ARCHITECTURE.md` §5 | Add `daysCoverageRate: number` to the `GlobalStats` interface in the type documentation block (after `daysPresent`) |
| `FRONTEND.md` §6 | Update the `useGlobalStats.ts` description to mention the new field (see below for specific text) |
| `FRONTEND.md` §11 (test docs) | Add the new "renders days coverage rate" and zero-state tests to the GlobalStats test documentation block |

### FRONTEND.md §6 — Specific update text

Add a bullet after the `daysPresent` line in the `useGlobalStats` return description:

```diff
 - `daysPresent` — total dates_present across the filtered set
+- `daysCoverageRate` — `daysPresent / expectedDays` (0–1 ratio); displayed as "Coverage" in the Days column
```

### FRONTEND.md §11 — Specific update text

In the test documentation block for `GlobalStats.test.tsx`, update the description line:

```diff
-- `GlobalStats`: loading state; correct mean/median from mocked data; gap threshold inputs update displayed percentages without network calls
+- `GlobalStats`: loading state; correct mean/median from mocked data; days coverage rate from mocked data; zero-state coverage rate when all filtered out; gap threshold inputs update displayed percentages without network calls
```

### ARCHITECTURE.md §5 — Specific update text

Add the field to the inline type block after `daysPresent`:

```diff
   daysPresent: number;
+  daysCoverageRate: number;   // daysPresent / expectedDays (0–1 ratio); displayed as "Coverage"
   meanLongestGap: number;
```

---

## 7. Implementation Order

1. **`shared/types.ts`** — Add `daysCoverageRate: number` to `GlobalStats` interface
2. **`client/src/hooks/useGlobalStats.ts`** — Add computation (ratio, not percentage) and return the new field
3. **`client/src/components/layout/GlobalStats.tsx`** — Add the new `<div>` to the Days column using `{pct(stats.daysCoverageRate)}`
4. **`client/tests/components/GlobalStats.test.tsx`** — Add two test assertions: one for fixture data (`69.3%`) and one for the zero-state edge case (`0.0%`)
5. **`client/tests/components/OverviewTab.test.tsx`** — Extend the plots-renders test to verify the new testid exists
6. **`ARCHITECTURE.md`** — Update `GlobalStats` interface documentation
7. **`FRONTEND.md`** — Update `useGlobalStats.ts` documentation and test docs

Steps 1–3 are the core feature and must ship together (interface change + implementation + UI). Step 4 should land in the same commit as steps 1–3. Steps 5–7 should land in the same commit as the implementation (they are small, targeted updates).

> **Note on naming:** The field is named `daysCoverageRate` rather than `daysCoveragePct`
> because it stores a 0–1 ratio, consistent with `meanCoverage` and `medianCoverage`.
> The display label in the UI is "Coverage" followed by the percentage.

---

## 8. Expected Outcome

**Before:**

```
Days
Expected: 34,912
Present: 28,730
```

**After:**

```
Days
Expected: 34,912
Present: 28,730
Coverage: 82.3%
```

The new statistic updates reactively whenever the user changes window config, category filters, coverage range, or scan-intervals range — exactly like `expectedDays` and `daysPresent` do.
