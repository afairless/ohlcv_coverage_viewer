# TODO: Plot J — Sector Drill-down Fixes

**Based on:** `docs/research/plot-j-sector-drilldown-fix-plan.md`
**Branch:** `agent/plot-j-sector-drilldown`
**Current HEAD:** `e2b3e63` — commit plan docs (Step 1 ✅)
**Incremental workflow:** Implement one step at a time → test → verify → commit → stop. Do not write code for step N+1 before step N is committed.

---

## Summary

Apply targeted fixes on top of the existing sector drill-down implementation (commits `ac6452d`..`e2b3e63`). The core code structure is sound; the issues are:

| # | Problem | Severity |
|---|---------|----------|
| 1 | ~~Plan docs were never committed~~ ✅ Done at `e2b3e63` | — |
| 2 | Legend expand/collapse lacks integration test coverage | High |
| 3 | `hovermode: 'x unified'` produces an unreadably large tooltip with 21+ traces | High |
| 4 | `rollingCoverageBySector()` called N+1 times per render (~5.8M rows with 20 sectors) | High (perf) |
| 5 | Sub-sector `hovertemplate` has redundant sector name | Medium |
| 6 | No fallback when expanding a sector with no sub-sectors | Medium |
| 7 | Misleading subtitle when categories are still loading | Low |
| 8 | Stale/incorrect test descriptions | Low |

---

## Branch and workspace

Current branch: `agent/plot-j-sector-drilldown`
Current HEAD: `e2b3e63` — plan docs committed.

**Uncommitted changes:** 6 files with formatting-only changes (prettier whitespace, trailing newlines). These are cosmetic only and unrelated to the substantive fixes below.

---

## Implementation steps

### Step 1 ✅ (Done) — Commit plan documents

Already committed at `e2b3e63`.

---

### Step 2 — Fix hover tooltip (`hovermode: 'closest'`)

**Files:** `client/src/components/plots/RollingCoverage.tsx`, `client/tests/components/RollingCoverage.test.tsx`

**Changes:**

- Replace `hovermode: 'x unified'` with `hovermode: 'closest'` in the Plotly layout config
- Update the `"layout has correct hovermode"` test assertion from `'x unified'` to `'closest'`

**Rationale:** With 21+ traces in the default view, unified mode displays all 21 lines in a single tooltip panel, overwhelming the user. `'closest'` shows only the nearest trace's data point. Each trace's `hovertemplate` already identifies the sector/sub-sector name.

**Per-step loop:** Implement → `npm test` (all pass) → `npx tsc --noEmit` (zero errors) → `npm run lint` (zero warnings) → `git status` → commit

---

### Step 3 — Refine trace naming, handler, hovertemplate, and add integration test (atomic commit)

**Files:** `client/src/components/plots/RollingCoverage.tsx`, `client/tests/components/RollingCoverage.test.tsx`

These changes are interdependent and must be committed together:

#### 3.1 Trace naming

- Remove `legendgroup` and `legendgrouptitle` from sub-sector traces (unreliable with dynamically added/removed traces)
- Prefix sub-sector trace `name` with sector: `"${sector} ⟶ ${sub_sector}"` (uses Unicode U+27F6 LONG RIGHTWARDS ARROW FROM BAR)
- Remove explicit `showlegend: true` on sub-sector traces (redundant — Plotly defaults to `true`)

#### 3.2 Update `buildNameToSectorMap`

- Include both bare sector names (identity mapping) and prefixed sub-sector names (→ parent sector)
- Eliminates the need for `parseTraceName` from the original fix plan — handler uses O(1) map lookup

#### 3.3 Update `onLegendClick` handler

- Simplified: single `nameToSector.get(trace.name)` lookup instead of string parsing

#### 3.4 Simplify hovertemplate

- Sub-sector traces: replace template literal `"<b>${sector}</b> → <b>%{fullData.name}</b>"` → `"<b>%{fullData.name}</b>"` (trace name already includes sector prefix)
- Sector traces and universe trace: unchanged

#### 3.5 Expand/collapse integration test (critical)

Add tests that exercise the full click → state change → re-render → data change cycle:

1. Default view shows 1 trace per sector + 1 universe (3 traces with 2-sector fixture)
2. Click a sector trace → trace count increases (sub-sector traces replace sector trace)
3. Click same sector trace again → returns to default count (collapse)
4. Click a sub-sector trace → collapses its parent sector
5. Clicking universe trace does nothing

#### 3.6 Unit test `buildNameToSectorMap`

- Valid: one sector + sub-sector → both entries present
- Valid: multiple sectors → no cross-contamination
- Valid: empty `sub_sector` → no prefixed entry created
- Invalid: empty categories → empty map

**Per-step loop:** Implement → `npm test` (all pass) → `npx tsc --noEmit` (zero errors) → `npm run lint` (zero warnings) → `git status` → commit

---

### Step 4 — Add `useMemo` for expensive computations (performance)

**File:** `client/src/components/plots/RollingCoverage.tsx`

**Problem:** `rollingCoverageBySector(scanData, cats)` is called N+1 times per render (once for `universeGroup` extraction + once per sector). With 20 sectors and 278K rows, this means ~5.8M total iterations per render.

**Fix:**

- Compute `allSectorGroups` once with `useMemo([scanData, cats])`
- Build a `Map<string, MonthlyCoverageGroup>` lookup for the sector loop
- Replace `rollingCoverageBySector(scanData, cats).find(g => g.name === sector)` with O(1) map lookup

**Test impact:** No behavioral change. Existing tests continue to pass.

**Per-step loop:** Implement → `npm test` (all pass) → `npx tsc --noEmit` (zero errors) → `npm run lint` (zero warnings) → `git status` → commit

---

### Step 5 — Handle edge cases

**Files:** `client/src/components/plots/RollingCoverage.tsx`, `client/tests/components/RollingCoverage.test.tsx`

#### 5.1 Sector with no sub-sectors

When a sector has symbols but all have empty/null `sub_sector`, `rollingCoverageBySubSectors` returns `[]`. Expanding such a sector would remove the sector trace but add nothing.

**Fix:** When `expandedSectors.has(sector)` but `rollingCoverageBySubSectors` returns `[]`, fall back to showing the sector aggregate trace (expand is a no-op).

**Test:** Add a fixture sector with symbols whose `sub_sector` is `""`. After clicking to expand, assert the sector trace is still present.

#### 5.2 Corrected subtitle message

Currently shows `"Click a sector in the legend to expand its sub-sectors"` when `sectorTraceCount === 0`. This is misleading when categories haven't loaded.

**Fix:** Distinguish:

- `categories === undefined` (loading): `"Loading categories…"`
- `categories !== undefined && sectorTraceCount === 0`: `"No sector data available"`

**Test:** Assert subtitle text for each state.

**Per-step loop:** Implement → `npm test` (all pass) → `npx tsc --noEmit` (zero errors) → `npm run lint` (zero warnings) → `git status` → commit

---

### Step 6 — Update test descriptions

**File:** `client/tests/components/RollingCoverage.test.tsx`

| Old description | New description |
|----------------|----------------|
| `"default view shows 21 traces (20 sectors + 1 universe)"` | `"default view shows one trace per sector plus universe"` |

**Per-step loop:** Implement → `npm test` (all pass) → `git status` → commit

---

### Step 7 — Manual verification & final commit

1. `npm run dev` — start both servers
2. Open browser, navigate to app → Broad Trends tab
3. Verify default view shows sector-level lines (not sub-sector lines)
4. Click a sector legend entry → sub-sector traces appear
5. Click again → collapse back to sector line
6. Hover over a line → only one tooltip, not a giant unified panel
7. Verify black "all symbols" line on top
8. Verify `data-testid="plot-j"` present
9. Run full test suite: `npm test`
10. Run type-check: `npx tsc --noEmit`
11. Run lint: `npm run lint`
12. Final commit if any fixes needed during verification

---

## Implementation order (summary)

| Step | What | Files touched |
|------|------|---------------|
| 1 ✅ | Commit plan docs | `docs/research/plot-j-sector-drilldown-plan.md`, `TODO.md` |
| 2 | Fix hover tooltip (closest) | `RollingCoverage.tsx` + test |
| 3 | Refine naming, handler, hovertemplate, integration test (atomic) | `RollingCoverage.tsx`, `RollingCoverage.test.tsx` |
| 4 | `useMemo` for expensive computations (perf) | `RollingCoverage.tsx` |
| 5 | Edge cases (no-sub-sectors, subtitle) | `RollingCoverage.tsx`, `RollingCoverage.test.tsx` |
| 6 | Update test descriptions | `RollingCoverage.test.tsx` |
| 7 | Manual verification & final commit | — |

---

## Resources

- **Fix plan:** `docs/research/plot-j-sector-drilldown-fix-plan.md`
- **Original plan:** `docs/research/plot-j-sector-drilldown-plan.md`
- **Skills:** incremental-development, conventional-commit, typescript-dev
