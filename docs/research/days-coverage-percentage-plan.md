# Plan: Add "Coverage %" statistic to GlobalStats Days section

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

Add a new `coveragePct` field to the `GlobalStats` interface, compute it in `useGlobalStats`, and display it in `GlobalStats.tsx` as a third line under the "Days" section.

### Formula

```
coveragePct = (daysPresent / expectedDays) * 100
```

- Display format: same `pct()` helper that other percentage fields use → one decimal place followed by `%` (e.g., `"82.3%"`)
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
| 1 | `shared/types.ts` | Add `coveragePct: number` to `GlobalStats` interface |
| 2 | `client/src/hooks/useGlobalStats.ts` | Compute `coveragePct` near the `expectedDays` / `daysPresent` computation; include it in the returned object |
| 3 | `client/src/components/layout/GlobalStats.tsx` | Add a third `<div>` inside the "Days" column showing `Coverage: {pct(stats.coveragePct / 100)}` (the `pct()` helper expects a decimal 0–1, so divide by 100) |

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

Find the `GlobalStats` interface and add `coveragePct` after `daysPresent`:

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
+  coveragePct: number;
   meanLongestGap: number;
   medianLongestGap: number;
   pctSymbolsAboveGapThreshold1: number;
   pctSymbolsAboveGapThreshold2: number;
 }
```

### 4.2 `client/src/hooks/useGlobalStats.ts` — Add computation

Find the line where `daysPresent` is computed and add `coveragePct` immediately after:

```diff
   const expectedDays = filtered.reduce((s, r) => s + r.total_dates, 0);
   const daysPresent = filtered.reduce((s, r) => s + r.dates_present, 0);
+  const coveragePct = expectedDays > 0 ? (daysPresent / expectedDays) * 100 : 0;
```

Then add `coveragePct` to the returned object:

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
+    coveragePct,
     meanLongestGap,
     medianLongestGap,
     pctSymbolsAboveGapThreshold1: pct1,
     pctSymbolsAboveGapThreshold2: pct2,
   };
```

### 4.3 `client/src/components/layout/GlobalStats.tsx` — Add UI element

Find the "Days" column block and add a third line after the "Present" line:

```diff
   <div>
     <div style={{ fontWeight: 600 }}>Days</div>
     <div data-testid="expected-days">Expected: {int(stats.expectedDays)}</div>
     <div>Present: {int(stats.daysPresent)}</div>
+    <div data-testid="days-coverage-pct">Coverage: {pct(stats.coveragePct / 100)}</div>
   </div>
```

**Note:** The existing `pct()` helper in `GlobalStats.tsx` (defined at module top as `const pct = (x: number) => \`${(x * 100).toFixed(1)}%\``) expects a decimal value in `[0, 1]` and multiplies by 100. Since `coveragePct` has already been multiplied by 100 in `useGlobalStats`, we must divide back by 100 before passing to `pct()`. Alternatively, we could display it directly as `${stats.coveragePct.toFixed(1)}%` to avoid the double-multiply confusion. Either approach works; using the `pct()` helper is slightly more consistent if we pass `stats.coveragePct / 100`. An even cleaner option: store`coveragePct` as a raw ratio (0–1) in the interface and let `pct()` do the ×100, keeping the naming but avoiding the inconsistency. **Recommendation:** store as 0–1 ratio to match all other percentage fields in `GlobalStats`, let`pct()` handle the ×100 conversion just like `meanCoverage` and `medianCoverage`. See §4.3a (Alternative) below.

#### 4.3a (Recommended) — Store as ratio 0–1, keep pct helper unchanged

To keep things consistent with how `meanCoverage` and `medianCoverage` are handled (stored as 0–1 decimals, displayed with `pct()` which multiplies by 100), compute `coveragePct` as a 0–1 ratio in `useGlobalStats`:

```diff
-  const coveragePct = expectedDays > 0 ? (daysPresent / expectedDays) * 100 : 0;
+  const coveragePct = expectedDays > 0 ? daysPresent / expectedDays : 0;
```

And in `GlobalStats.tsx`, the display line becomes:

```diff
-  <div data-testid="days-coverage-pct">Coverage: {pct(stats.coveragePct / 100)}</div>
+  <div data-testid="days-coverage-pct">Coverage: {pct(stats.coveragePct)}</div>
```

This means the field name `coveragePct` is slightly misleading (it's actually a ratio, not a percentage), but it matches the pattern used by the other fields and avoids any double-multiply bugs. If desired, rename the field to `daysCoverageRate` — but that's a cosmetic decision outside the scope of this plan.

**Decision summary:**

| Approach | `coveragePct` value in `GlobalStats` | Display call | Pros | Cons |
|----------|--------------------------------------|--------------|------|------|
| **A: Store as ratio (Recommended)** | `0.823` | `pct(stats.coveragePct)` → `82.3%` | Matches `meanCoverage`, `medianCoverage`; `pct()` works directly | Field name says "Pct" but value is 0–1 ratio |
| B: Store as percentage | `82.3` | `pct(stats.coveragePct / 100)` → `82.3%` | Field name matches value semantics | Requires divide-by-100 at display; inconsistent with other fields |
| C: Display directly | `82.3` | `` `${stats.coveragePct.toFixed(1)}%` `` | Simple and direct | Inconsistent with rest of component using `pct()` helper |

---

## 5. Test Changes

### 5.1 Existing GlobalStats test — add assertion for new field

The existing `GlobalStats.test.tsx` already has two tests:

1. **"shows a loading state before data arrives"** — unchanged, still passes.
2. **"renders mean coverage from mocked API"** — add an assertion that `coveragePct` is correct given the fixture data.

The fixture data (`handlers.ts`):

- `spy`: total_dates=963, dates_present=944
- `qqq`: total_dates=963, dates_present=944
- `nugt`: total_dates=800, dates_present=0

After filtering (no sidebar filters active, so all 3 symbols pass):

```
expectedDays = 963 + 963 + 800 = 2726
daysPresent  = 944 + 944 + 0   = 1888
coveragePct  = 1888 / 2726      ≈ 0.6926... (ratio)
             → displayed as     ≈ 69.3%
```

Add the following assertion to the existing "renders mean coverage from mocked API" test:

```typescript
it("renders mean coverage from mocked API", async () => {
  render(<GlobalStats />, { wrapper: Providers });
  // spy 0.98, qqq 0.98, nugt 0 → mean = 0.6533...
  await waitFor(() =>
    expect(screen.getByTestId("mean-coverage")).toHaveTextContent(/65\.3%/),
  );
  // Also verify the new days coverage percentage:
  // expectedDays = 963 + 963 + 800 = 2726
  // daysPresent  = 944 + 944 + 0   = 1888
  // coveragePct  = 1888 / 2726     ≈ 0.6926 → "69.3%"
  await waitFor(() =>
    expect(screen.getByTestId("days-coverage-pct")).toHaveTextContent("69.3%"),
  );
});
```

Alternatively, add a separate `it()` block for the new field to keep the assertions focused:

```typescript
it("renders days coverage percentage from mocked API", async () => {
  render(<GlobalStats />, { wrapper: Providers });
  await waitFor(() =>
    expect(screen.getByTestId("days-coverage-pct")).toHaveTextContent("69.3%"),
  );
});
```

### 5.2 Existing OverviewTab test — add assertion for the new field

The existing `OverviewTab.test.tsx` test "renders plots when data loads successfully" already waits for `global-stats` to appear. Optionally extend it to also verify the new testid exists:

```diff
   // GlobalStats renders after data loads
   await waitFor(() =>
     expect(screen.getByTestId("global-stats")).toBeInTheDocument(),
   );
+  await waitFor(() =>
+    expect(screen.getByTestId("days-coverage-pct")).toBeInTheDocument(),
+  );
```

### 5.3 Edge-case: division by zero (defensive)

If the filter reduces `expectedDays` to 0 (e.g., everything filtered out), `coveragePct` will be 0 due to the guard in `useGlobalStats`. This is already handled:

```typescript
const coveragePct = expectedDays > 0 ? daysPresent / expectedDays : 0;
```

No special test is needed since `GlobalStats` already handles the `Loading...` state when data is null, and when `filtered` is empty all aggregations naturally result in zeros.

### 5.4 Summary of test additions

| Test file | What to add |
|-----------|-------------|
| `client/tests/components/GlobalStats.test.tsx` | New `it()` block (or extend existing) that asserts `days-coverage-pct` shows `"69.3%"` from fixture data |
| `client/tests/components/OverviewTab.test.tsx` | Optionally add `expect(screen.getByTestId("days-coverage-pct")).toBeInTheDocument()` to the "renders plots" test |

No changes to `client/tests/handlers.ts` — the fixture data already includes all required columns (`total_dates`, `dates_present`).

No changes to server-side tests — no server code was modified.

---

## 6. Documentation Updates

| Document | Change |
|----------|--------|
| `ARCHITECTURE.md` §5 | Add `coveragePct: number` to the `GlobalStats` interface in the type documentation block |
| `FRONTEND.md` §6 | Update the `useGlobalStats.ts` description to mention the new field; update any inline code excerpts of the returned object |
| `FRONTEND.md` §11 (test docs) | Add the new "renders days coverage percentage" test to the GlobalStats test documentation block |

---

## 7. Implementation Order

1. **`shared/types.ts`** — Add `coveragePct: number` to `GlobalStats` interface
2. **`client/src/hooks/useGlobalStats.ts`** — Add computation and return the new field
3. **`client/src/components/layout/GlobalStats.tsx`** — Add the new `<div>` to the Days column
4. **`client/tests/components/GlobalStats.test.tsx`** — Add test assertion
5. **`client/tests/components/OverviewTab.test.tsx`** — Optionally extend the plots-renders test
6. **`ARCHITECTURE.md`** — Update `GlobalStats` interface documentation
7. **`FRONTEND.md`** — Update `useGlobalStats.ts` documentation and test docs

Steps 1–3 are the core feature and must ship together (interface change + implementation + UI). Step 4 should land in the same commit as steps 1–3. Steps 5–7 are optional follow-up cleanup that can be done in the same commit or a subsequent commit.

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
