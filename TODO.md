# Implementation Plan: Rename "scan" → "Symbol Event" Throughout the App

Source: `docs/research/scan-to-symbol-event-rename-plan.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `refactor: rename ScanIntervalRow to SymbolEventRow in shared types` | Shared types | `shared/types.ts` | unit (type-check) |
| 2 | `refactor: rename server query file and function names (scanIntervals → symbolEvents)` | Server query layer | `server/src/queries/scanIntervals.ts` → `server/src/queries/symbolEvents.ts`, `server/src/queries/symbolSummary.ts` | unit (SQL query tests) |
| 3 | `refactor: rename API routes /api/scan-intervals → /api/symbol-events and update client API method` | API layer (server routes + client API) | `server/src/routes/presence.ts`, `client/src/api/client.ts` | integration (route tests) |
| 4 | `refactor: rename useScanIntervals hook and store fields (scanIntervalsRange → symbolEventCountRange)` | Client hooks + store | `client/src/hooks/useScanIntervals.ts` → `client/src/hooks/useSymbolEvents.ts`, `client/src/store/filterStore.ts` | unit (store tests) |
| 5 | `refactor: rename store-derived consumers (useGlobalStats, useOrderedSelectedSymbols, useSymbolTabDateRange)` | Store-derived hooks | `client/src/hooks/useGlobalStats.ts`, `client/src/hooks/useOrderedSelectedSymbols.ts`, `client/src/hooks/useSymbolTabDateRange.ts` | unit |
| 6 | `refactor: rename ScanCoverageScatter → SymbolEventCoverageScatter` | Plot component rename | `client/src/components/plots/ScanCoverageScatter.tsx` → `client/src/components/plots/SymbolEventCoverageScatter.tsx`, imports in consumers | — |
| 7 | `refactor: rename ScanIntervalBar → SymbolEventIntervalBar` | Plot component rename | `client/src/components/plots/ScanIntervalBar.tsx` → `client/src/components/plots/SymbolEventIntervalBar.tsx`, imports in consumers | — |
| 8 | `refactor: rename ScanTab → TrendsTab and update App.tsx references` | Tab component rename | `client/src/components/tabs/ScanTab.tsx` → `client/src/components/tabs/TrendsTab.tsx`, `client/src/App.tsx` | — |
| 9 | `refactor: update UI labels and legends in Sidebar, PresenceTimeline, and remaining components` | UI labels | `client/src/components/layout/Sidebar.tsx`, `client/src/components/plots/PresenceTimeline.tsx`, `client/src/components/plots/RollingCoverage.tsx`, `client/src/components/plots/YearlyCoverageBar.tsx`, `client/src/components/tabs/SymbolTab.tsx`, `client/src/components/tabs/OverviewTab.tsx` | — |
| 10 | `refactor: update utils imports (coverageByMonth, timeline, coverageGradient)` | Utils | `client/src/utils/coverageByMonth.ts`, `client/src/utils/timeline.ts`, `client/src/utils/coverageGradient.ts` | unit |
| 11 | `test: update test files for renamed types, hooks, components, and API routes` | Test file updates | `client/tests/api/client.test.ts`, `client/tests/components/ScanIntervalBar.test.tsx` → `SymbolEventIntervalBar.test.tsx`, `client/tests/components/RollingCoverage.test.tsx`, `client/tests/components/OverviewTab.test.tsx`, `client/tests/handlers.ts`, `server/tests/queries/symbolSummary.test.ts`, `server/tests/routes/gaps.test.ts`, `server/tests/routes/coverage.test.ts`, `server/tests/routes/autofallback.test.ts`, `server/tests/fixtures/generate.ts`, `client/tests/store/filterStore.test.ts`, `client/tests/utils/coverageByMonth.test.ts`, `client/tests/utils/timeline.test.ts` | unit, integration |
| 12 | `docs: update ARCHITECTURE.md, BACKEND.md, FRONTEND.md, AGENTS.md` | Documentation | `docs/ARCHITECTURE.md`, `docs/BACKEND.md`, `docs/FRONTEND.md`, `AGENTS.md` | — |
| 13 | `docs: update research plan documents for consistency` | Research docs | `docs/research/plot-f-rug.md`, `docs/research/plot-j-sector-drilldown-plan.md`, `docs/research/demo-data-plan.md`, `docs/research/days-coverage-percentage-plan.md`, `docs/research/coverage-100pct-exclusion-fix-plan.md`, `docs/research/hardcoded-default-window-offset-plan.md` | — |
| 14 | `refactor: update scripts/generate-demo-data.mjs comments and variable names` | Scripts | `scripts/generate-demo-data.mjs` | — |

## Detailed per-step notes

### Step 1 — Shared types

- `shared/types.ts`: Rename interface `ScanIntervalRow` → `SymbolEventRow`
- Rename fields `scan_count` → `symbol_event_count` and `scan_count_no_gaps` → `symbol_event_count_no_gaps` on `SymbolSummaryRow`
- Update all associated JSDoc comments
- Verify no other shared types reference old names

### Step 2 — Server query layer

- `git mv server/src/queries/scanIntervals.ts server/src/queries/symbolEvents.ts`
- Rename `queryScanIntervals` → `querySymbolEvents`, `ScanIntervalsOverride` → `SymbolEventsOverride`
- In `server/src/queries/symbolSummary.ts`: rename `preScans`/`postScans` → `preSymbolEvents`/`postSymbolEvents`, `scansFile` → `symbolEventsFile`, `scans` CTE → `symbol_events`, SQL aliases `scan_count` → `symbol_event_count` and `scan_count_no_gaps` → `symbol_event_count_no_gaps`
- Update imports from `../queries/scanIntervals` → `../queries/symbolEvents`
- Update comments in `server/src/config.ts`, `server/src/db.ts`, `server/src/windows.ts`

### Step 3 — API layer (server routes + client API, same commit)

**Server side:**

- `server/src/routes/presence.ts`: Change route paths `'/scan-intervals'` → `'/symbol-events'` for both GET and POST; update imported function name to `querySymbolEvents`
- Import from `'../queries/symbolEvents'` instead of `'../queries/scanIntervals'`
- Update any comments referencing "scan"

**Client side (same commit to avoid 404s in dev mode):**

- `client/src/api/client.ts`: Rename import `ScanIntervalRow` → `SymbolEventRow`; rename `scanIntervals` method → `symbolEvents`; API path `'/api/scan-intervals'` → `'/api/symbol-events'`

### Step 4 — Client hooks + store

- `git mv client/src/hooks/useScanIntervals.ts client/src/hooks/useSymbolEvents.ts`
- Rename `useScanIntervals` → `useSymbolEvents`
- Rename TanStack Query key `"scanIntervals"` → `"symbolEvents"`
- In `client/src/store/filterStore.ts`: Rename state field `scanIntervalsRange` → `symbolEventCountRange`; method `setScanIntervalsRange` → `setSymbolEventCountRange`; sort column values `"scan_intervals"` → `"symbol_event_count"`, `"scan_no_gaps"` → `"symbol_event_count_no_gaps"`, `"scan_no_gaps_pct"` → `"symbol_event_no_gaps_pct"`; `DEFAULTS.scanIntervalsRange` → `DEFAULTS.symbolEventCountRange`

### Step 5 — Store-derived hooks

- `client/src/hooks/useGlobalStats.ts`: Update destructured `scanIntervalsRange` → `symbolEventCountRange`; update `row.scan_count` → `row.symbol_event_count` references in filter/memo logic
- `client/src/hooks/useOrderedSelectedSymbols.ts`: Update `case "scan_intervals"` → `case "symbol_event_count"`, `case "scan_no_gaps"` → `case "symbol_event_count_no_gaps"`, `case "scan_no_gaps_pct"` → `case "symbol_event_no_gaps_pct"`; update `row.summary.scan_count` → `row.summary.symbol_event_count` and `row.summary.scan_count_no_gaps` → `row.summary.symbol_event_count_no_gaps`
- `client/src/hooks/useSymbolTabDateRange.ts`: Update import from `./useSymbolEvents`; rename local variable `scans` → `symbolEvents`

### Step 6 — ScanCoverageScatter → SymbolEventCoverageScatter

- `git mv client/src/components/plots/ScanCoverageScatter.tsx client/src/components/plots/SymbolEventCoverageScatter.tsx`
- Rename component `ScanCoverageScatter` → `SymbolEventCoverageScatter`
- Update import `useScanIntervals` → `useSymbolEvents`
- Update UI text: loading message, plot title, tooltip subtext, axis title
- Update imports in all consumer files

### Step 7 — ScanIntervalBar → SymbolEventIntervalBar

- `git mv client/src/components/plots/ScanIntervalBar.tsx client/src/components/plots/SymbolEventIntervalBar.tsx`
- Rename component `ScanIntervalBar` → `SymbolEventIntervalBar`
- Update import `useScanIntervals` → `useSymbolEvents`
- Update UI text: empty state, hover template, plot title, description, axis title
- Update imports in `SymbolTab.tsx`

### Step 8 — ScanTab → TrendsTab

- `git mv client/src/components/tabs/ScanTab.tsx client/src/components/tabs/TrendsTab.tsx`
- Rename export `ScanTab` → `TrendsTab`
- In `client/src/App.tsx`: Update import `ScanTab` → `TrendsTab`; tab id `"scan"` → `"trends"`; `testId: "tab-scan"` → `"tab-trends"`; `render: () => <ScanTab />` → `render: () => <TrendsTab />`; update error message "No scan window data found" → "No Symbol Event window data found"; update labels "Pre-Scan:" → "Pre-SymbolEvent:" and "Post-Scan:" → "Post-SymbolEvent:"

### Step 9 — UI labels in remaining components

- `Sidebar.tsx`: Update `scanIntervalsRange` → `symbolEventCountRange`, `setScanIntervalsRange` → `setSymbolEventCountRange`, `scanCountMax` → `symbolEventCountMax`, `effectiveScanRange` → `effectiveCountRange`, `r.scan_count` → `r.symbol_event_count`, "Scan intervals:" → "Symbol Event count:"
- `SymbolTab.tsx`: Update table column ids, labels, `r.summary.scan_count` → `r.summary.symbol_event_count`, `r.summary.scan_count_no_gaps` → `r.summary.symbol_event_count_no_gaps`, component references to renamed variants
- `OverviewTab.tsx`: Update `scanIntervalsRange` → `symbolEventCountRange`, `r.scan_count` → `r.symbol_event_count`
- `PresenceTimeline.tsx`: Update legend text "outside scan window" → "outside Symbol Event"
- `RollingCoverage.tsx`: Update import `useScanIntervals` → `useSymbolEvents`, variable `scanData` → `symbolEventData`
- `YearlyCoverageBar.tsx`: Update import `useScanIntervals` → `useSymbolEvents`

### Step 10 — Utils

- `client/src/utils/coverageByMonth.ts`: Import `SymbolEventRow` instead of `ScanIntervalRow`
- `client/src/utils/timeline.ts`: Update comments "in-scan" → "in-SymbolEvent"

### Step 11 — Test files

- `client/tests/components/ScanIntervalBar.test.tsx`: `git mv` to `SymbolEventIntervalBar.test.tsx`; update all `ScanIntervalBar` → `SymbolEventIntervalBar`, `scanIntervalFixture` → `symbolEventFixture`, `ScanIntervalRow` → `SymbolEventRow`; API mocks `/api/scan-intervals` → `/api/symbol-events`
- `client/tests/api/client.test.ts`: `api.scanIntervals` → `api.symbolEvents`
- `client/tests/components/RollingCoverage.test.tsx`: `ScanIntervalRow` → `SymbolEventRow`, `scanIntervalFixture` → `symbolEventFixture`, API mock paths
- `client/tests/components/OverviewTab.test.tsx`: `scanIntervalsRange` → `symbolEventCountRange`
- `client/tests/handlers.ts`: `scan_count` → `symbol_event_count`, `scan_count_no_gaps` → `symbol_event_count_no_gaps`, API mock paths `/api/scan-intervals` → `/api/symbol-events`
- `client/tests/store/filterStore.test.ts`: `setScanIntervalsRange` → `setSymbolEventCountRange`, `scanIntervalsRange` → `symbolEventCountRange`
- `client/tests/utils/coverageByMonth.test.ts`: `ScanIntervalRow` → `SymbolEventRow`
- `server/tests/queries/symbolSummary.test.ts`: `scan_count` → `symbol_event_count`, `scan_count_no_gaps` → `symbol_event_count_no_gaps`, `PRE_SCANS`/`POST_SCANS` → `PRE_SYMBOL_EVENTS`/`POST_SYMBOL_EVENTS`
- `server/tests/routes/gaps.test.ts`: Route paths `/api/scan-intervals` → `/api/symbol-events` in describe blocks
- `server/tests/routes/coverage.test.ts`: `scan_count` → `symbol_event_count`
- `server/tests/routes/autofallback.test.ts`: `GET /api/scan-intervals` → `/api/symbol-events`
- `server/tests/fixtures/generate.ts`: Comments "pre-scan" → "pre-SymbolEvent"
- `client/tests/utils/timeline.test.ts`: Comments "in-scan" → "in-SymbolEvent"

No E2E test changes needed (`tests/e2e/app.spec.ts` has no app-concept "scan" references).

### Step 12 — Core documentation

Update all occurrences of "scan" in the app-concept sense in:

- `docs/ARCHITECTURE.md` (types, API routes, prose descriptions)
- `docs/BACKEND.md` (query names, route paths, prose)
- `docs/FRONTEND.md` (hooks, store, components, API paths, prose labels)
- `AGENTS.md` (scan-related references)

### Step 13 — Research docs

Update app-concept "scan" references in:

- `docs/research/plot-f-rug.md`
- `docs/research/plot-j-sector-drilldown-plan.md`
- `docs/research/demo-data-plan.md`
- `docs/research/days-coverage-percentage-plan.md`
- `docs/research/coverage-100pct-exclusion-fix-plan.md`
- `docs/research/hardcoded-default-window-offset-plan.md`

### Step 14 — Scripts

- `scripts/generate-demo-data.mjs`: Update comments ("Scan interval generator" → "Symbol Event generator", "Each scan interval" → "Each Symbol Event", "Pre-scan:" → "Pre-SymbolEvent:", "Post-scan:" → "Post-SymbolEvent:") and variable names (`scans` → `symbolEvents` where it refers to the app concept)
