# Implementation Plan: Add Coverage % to GlobalStats Days Section

Source: `docs/research/days-coverage-percentage-plan.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `feat: add daysCoverageRate field to GlobalStats, compute in useGlobalStats, render in UI` | Core feature — type + hook + UI | `shared/types.ts`, `client/src/hooks/useGlobalStats.ts`, `client/src/components/layout/GlobalStats.tsx` | unit (via component tests in step 2) |
| 2 | `test: add GlobalStats and OverviewTab tests for daysCoverageRate` | Tests for new field | `client/tests/components/GlobalStats.test.tsx`, `client/tests/components/OverviewTab.test.tsx` | unit |
| 3 | `docs: document daysCoverageRate in ARCHITECTURE.md and FRONTEND.md` | Documentation | `docs/ARCHITECTURE.md`, `docs/FRONTEND.md` | — |

## Detailed per-step notes

### Step 1 — Core feature (types + hook + UI)

**`shared/types.ts`** — Add `daysCoverageRate: number` to the `GlobalStats` interface after `daysPresent`:

```typescript
export interface GlobalStats {
  // ... existing fields ...
  expectedDays: number;
  daysPresent: number;
  daysCoverageRate: number;  // daysPresent / expectedDays (0–1 ratio); displayed as "Coverage"
  meanLongestGap: number;
  // ... remaining fields ...
}
```

**`client/src/hooks/useGlobalStats.ts`** — Add computation after `daysPresent` (zero-safe) and include in returned object:

```typescript
const expectedDays = filtered.reduce((s, r) => s + r.total_dates, 0);
const daysPresent = filtered.reduce((s, r) => s + r.dates_present, 0);
const daysCoverageRate = expectedDays > 0 ? daysPresent / expectedDays : 0;
```

Add `daysCoverageRate` to the returned object (in alphabetical position after `daysPresent`).

**`client/src/components/layout/GlobalStats.tsx`** — Add third `<div>` in the "Days" column block after the "Present" line:

```tsx
<div data-testid="days-coverage-rate">Coverage: {pct(stats.daysCoverageRate)}</div>
```

### Step 2 — Tests

**`client/tests/components/GlobalStats.test.tsx`** — Add two new `it()` blocks:

1. **Fixture data test**: Verify the displayed value is `"69.3%"` (computed from 3-symbol fixture: spy 944/963 + qqq 944/963 + nugt 0/800 = 1888/2726 ≈ 0.6926).

2. **Zero-state edge case**: Set `coverageRange` to `[1.5, 2.0]` (no symbol passes), verify displayed value is `"0.0%"`.

**`client/tests/components/OverviewTab.test.tsx`** — Extend the "renders plots when data loads successfully" test to also assert `days-coverage-rate` testid exists:

```typescript
await waitFor(() =>
  expect(screen.getByTestId("days-coverage-rate")).toBeInTheDocument(),
);
```

### Step 3 — Documentation

**`docs/ARCHITECTURE.md` §5** — Add `daysCoverageRate: number;   // daysPresent / expectedDays (0–1 ratio); displayed as "Coverage"` to the `GlobalStats` interface block after `daysPresent`.

**`docs/FRONTEND.md`** — Two changes:

- §6 (`useGlobalStats.ts` section): Add note about `daysCoverageRate` being computed and returned alongside `daysPresent`.
- §11 (test docs): Update the `GlobalStats` description line to mention days coverage rate tests.
