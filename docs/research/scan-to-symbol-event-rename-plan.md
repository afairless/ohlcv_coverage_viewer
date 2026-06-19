# Rename "scan" → "Symbol Event" Throughout the App

**Document date:** 2026-06-19  
**Status:** Plan (not yet implemented)

## 1. Motivation

The app currently refers to equity "scans" or "scan intervals" — terminology inherited from the upstream pipeline (`ohlcv_gaps_by_scan`). To make the app more general and frame the data in terms of any event type, all user-facing labels, code identifiers, API routes, documentation, and comments should refer to **"Symbol Event"** (or `SymbolEvent` in code) instead of "scan".

This rename changes the conceptual model from *"scanning for data"* to *"events that occur for a symbol"*, which is more accurate for the downstream interpretation.

## 2. Naming Convention

| Before | After | Category |
|--------|-------|----------|
| `scan` (in prose/general text) | "Symbol Event" | Prose |
| `scan` (adjective, e.g. "scan window") | "Symbol Event" (e.g. "Symbol Event window") | Prose |
| `scan` (in code identifiers) | `symbolEvent` | Code |
| `Scan` / `SCAN` (in code types) | `SymbolEvent` / `SYMBOL_EVENT` | Code |
| `scan-intervals` (API route) | `symbol-events` | API |
| `ScanIntervalRow` | `SymbolEventRow` | TypeScript type |
| `scan_count`, `scan_count_no_gaps` | `symbol_event_count`, `symbol_event_count_no_gaps` | SQL column aliases / TypeScript fields |
| `Pre-Scan` / `Post-Scan` (UI labels) | "Pre-SymbolEvent" / "Post-SymbolEvent" | UI display text |
| `Scan intervals` (UI slider label) | "Symbol Event count" | UI display text |
| `# Scan Intervals` (table column) | "# Symbol Events" | UI display text |
| File names containing `Scan` | Replace with `SymbolEvent` | File system |

**Important note about capitalization:** In prose (documentation and comments), use **"Symbol Event"** (two words, both capitalized). In code identifiers, use `SymbolEvent` or `symbolEvent` (PascalCase or camelCase) per JavaScript convention. Avoid `Symbol_event` or `SYMBOL_EVENT` except in SQL aliases.

## 3. Scope & Out of Scope

### In scope

- All application source files (`server/src/`, `client/src/`, `shared/`)
- All test files (`server/tests/`, `client/tests/`, `tests/e2e/`)
- All documentation files (`docs/ARCHITECTURE.md`, `docs/BACKEND.md`, `docs/FRONTEND.md`, `docs/research/*.md`)
- `AGENTS.md`
- `scripts/generate-demo-data.mjs` (comments and variable names)
- `reports/` markdown files (where "scan" refers to the app concept)

### Out of scope

- External pipeline references like `ohlcv_gaps_by_scan/` directory paths, `TI_scan_eda` paths, and parquet file names (`ohlcv_present_by_scan_df.parquet`, `ohlcv_with_no_scan_date_match_df.parquet`) — these are upstream interfaces, not app concepts
- `server.config.json` config keys like `ohlcvGapOutputDir` — these point to upstream pipeline outputs that use "scan" terminology
- `shared/windows.generated.ts` — auto-generated file; no scan-specific identifiers
- `playwright.config.ts` — no scan references
- The GitHub repository / folder structure itself
- Variables that use "scan" to describe the upstream pipeline (e.g., `ohlcvGapOutputDir` comment about "ohlcv_gaps_by_scan") — these describe external data sources

> **Note:** There is a distinction between "scan" as an **app concept** (the UI shows "scan intervals", "pre-scan", "post-scan") vs. "scan" as an **upstream file/process name** (`ohlcv_present_by_scan_df.parquet`, `ohlcv_gaps_by_scan`). Only the app concept references get renamed.

## 4. Changed Entities — Complete List

### 4.1 Shared Types (`shared/types.ts`)

| Item | Change |
|------|--------|
| `ScanIntervalRow` → `SymbolEventRow` | Interface name |
| Comments referencing "scan intervals" → "Symbol Events" | Doc comments |

No change to the interface fields (`end_date`, `total_dates`, `dates_present`, `all_ohlcv_dates_present`) — these describe column names from the upstream parquet files.

### 4.2 API Routes (`server/src/routes/presence.ts`)

| Path | Change |
|------|--------|
| `/scan-intervals` (GET + POST) | → `/symbol-events` (GET + POST) |

This also affects:

- Router registration in `server/src/index.ts` (where `presenceRouter` is mounted)
- All client-side API calls referencing this path

### 4.3 Server Query Files

File: `server/src/queries/scanIntervals.ts` → rename to `symbolEvents.ts`

| Item | Change |
|------|--------|
| `ScanIntervalsOverride` | → `SymbolEventsOverride` |
| `queryScanIntervals` | → `querySymbolEvents` |
| `ScanIntervalRow` imports | → `SymbolEventRow` |
| Internal variable names | `file` remains generic; `where` remains generic |
| File name | `scanIntervals.ts` → `symbolEvents.ts` |

File: `server/src/queries/symbolSummary.ts`

| Item | Change |
|------|--------|
| `preScans` / `postScans` (override fields, local variables) | → `preSymbolEvents` / `postSymbolEvents` |
| `scansFile` (local variable) | → `symbolEventsFile` |
| `scan_count` (SQL alias) | → `symbol_event_count` |
| `scan_count_no_gaps` (SQL alias) | → `symbol_event_count_no_gaps` |
| `scans` (SQL CTE name) | → `symbol_events` |
| Comments mentioning "scan intervals" | → "Symbol Events" |

### 4.4 Server Route Files

File: `server/src/routes/presence.ts`

| Item | Change |
|------|--------|
| Import from `'../queries/scanIntervals'` | → `'../queries/symbolEvents'` |
| `queryScanIntervals` function name | → `querySymbolEvents` |
| `'/scan-intervals'` route paths (GET + POST) | → `'/symbol-events'` |
| Comments | Update any scan references |

File: `server/src/routes/coverage.ts` (if any scan references in comments)

File: `server/src/config.ts`

| Item | Change |
|------|--------|
| Comments: "pre-scan parquet path" | → "pre-SymbolEvent parquet path" |
| Comments: "post-scan parquet path" | → "post-SymbolEvent parquet path" |

File: `server/src/db.ts`

| Item | Change |
|------|--------|
| Comments: "pre-scan parquet path" | → "pre-SymbolEvent parquet path" |
| Comments: "post-scan parquet path" | → "post-SymbolEvent parquet path" |

File: `server/src/windows.ts`

| Item | Change |
|------|--------|
| Comments: "pre-scan and post-scan offset names" | → "pre-SymbolEvent and post-SymbolEvent offset names" |

### 4.5 Server Index (`server/src/index.ts`)

Any import references to the presence router's scan-intervals routes are handled via the `presenceRouter` mount, so only route paths change (not the mount point).

### 4.6 Client API Layer (`client/src/api/client.ts`)

| Item | Change |
|------|--------|
| `import { ScanIntervalRow }` | → `import { SymbolEventRow }` |
| `scanIntervals` method name | → `symbolEvents` |
| API path `'/api/scan-intervals'` | → `'/api/symbol-events'` |

### 4.7 Client Hooks

File: `client/src/hooks/useScanIntervals.ts` → rename to `useSymbolEvents.ts`

| Item | Change |
|------|--------|
| `useScanIntervals` | → `useSymbolEvents` |
| `queryKey: ["scanIntervals", ...]` | → `queryKey: ["symbolEvents", ...]` |
| `api.scanIntervals(...)` | → `api.symbolEvents(...)` |
| File name | `useScanIntervals.ts` → `useSymbolEvents.ts` |

Other hooks that import from `useScanIntervals`:

| File | Changes |
|------|---------|
| `useGlobalStats.ts` | No import changes from the renamed hook — but does destructure `scanIntervalsRange` from the store (see 4.8), which becomes `symbolEventCountRange`. The destructuring and all references must be updated (handled in Step 5). |
| `useSymbolTabDateRange.ts` | Import from `./useSymbolEvents` instead of `./useScanIntervals`; rename local variable `scans` → `symbolEvents` |
| `useOrderedSelectedSymbols.ts` | `case "scan_intervals":` → `case "symbol_event_count":` (uses `row.summary?.symbol_event_count`); `case "scan_no_gaps":` → `case "symbol_event_count_no_gaps":` (uses `row.summary?.symbol_event_count_no_gaps`); `case "scan_no_gaps_pct":` → `case "symbol_event_no_gaps_pct":` (uses both renamed fields) |
| `client/src/utils/coverageByMonth.ts` | Import `SymbolEventRow` instead of `ScanIntervalRow` |
| `client/src/utils/timeline.ts` | Comments: "in-scan" → "in-SymbolEvent" |

### 4.8 Client Store (`client/src/store/filterStore.ts`)

| Item | Change |
|------|--------|
| `"scan_intervals"` (sort column) | → `"symbol_event_count"` |
| `"scan_no_gaps"` (sort column) | → `"symbol_event_count_no_gaps"` |
| `"scan_no_gaps_pct"` (sort column) | → `"symbol_event_no_gaps_pct"` |
| `scanIntervalsRange` (state field) | → `symbolEventCountRange` |
| `setScanIntervalsRange` (method) | → `setSymbolEventCountRange` |
| `DEFAULTS.scanIntervalsRange` | → `DEFAULTS.symbolEventCountRange` |
| Comments | Any "scan" references → "Symbol Event" |

**Note:** The store field name changes from `scanIntervalsRange` to `symbolEventCountRange` to better describe its meaning (a range on the count of Symbol Events, not the range of Symbol Events themselves). This is a semantic improvement as well as a rename.

### 4.9 Client Components

File: `client/src/components/layout/Sidebar.tsx`

| Item | Change |
|------|--------|
| `scanIntervalsRange` destructuring | → `symbolEventCountRange` |
| `setScanIntervalsRange` destructuring | → `setSymbolEventCountRange` |
| `scanCountMax` variable | → `symbolEventCountMax` |
| `effectiveScanRange` variable | → `effectiveCountRange` |
| `r.scan_count` references | → `r.symbol_event_count` |
| "Scan intervals:" label | → "Symbol Event count:" |
| Slider attributes referencing `scanIntervalsRange` | → `symbolEventCountRange` |
| `setScanIntervalsRange(...)` call | → `setSymbolEventCountRange(...)` |
| `data-testid` for slider | No change needed (no scan in testid) |

File: `client/src/components/tabs/SymbolTab.tsx`

| Item | Change |
|------|--------|
| Import `ScanIntervalBar` | → `SymbolEventIntervalBar` |
| Import `ScanCoverageScatter` | → `SymbolEventCoverageScatter` |
| `id: 'scan_intervals'` | → `id: 'symbol_event_count'` |
| `label: '# Scan Intervals'` | → `label: '# Symbol Events'` |
| `r.summary.scan_count` | → `r.summary.symbol_event_count` |
| `id: 'scan_no_gaps'` | → `id: 'symbol_event_count_no_gaps'` |
| `label: '# Scan Intervals with No Gaps'` | → `label: '# Symbol Events with No Gaps'` |
| `r.summary.scan_count_no_gaps` | → `r.summary.symbol_event_count_no_gaps` |
| `id: 'scan_no_gaps_pct'` | → `id: 'symbol_event_no_gaps_pct'` |
| `label: '% Scan Intervals with No Gaps'` | → `label: '% Symbol Events with No Gaps'` |
| `s.scan_count` | → `s.symbol_event_count` |
| `s.scan_count_no_gaps` | → `s.symbol_event_count_no_gaps` |
| Component references `ScanIntervalBar` / `ScanCoverageScatter` | → Updated component names |

File: `client/src/components/tabs/OverviewTab.tsx`

| Item | Change |
|------|--------|
| `scanIntervalsRange` destructuring | → `symbolEventCountRange` |
| `r.scan_count` in filter | → `r.symbol_event_count` |

| Item | Change |
|------|--------|
| `scanIntervalsRange` | → `symbolEventCountRange` |
| `r.scan_count` | → `r.symbol_event_count` |

File: `client/src/components/tabs/ScanTab.tsx`

| Item | Change |
|------|--------|
| `export function ScanTab()` | → `export function TrendsTab()` |
| File name | `ScanTab.tsx` → `TrendsTab.tsx` (component already called "Broad Trends" in the UI) |

File: `client/src/components/plots/ScanCoverageScatter.tsx` → rename to `SymbolEventCoverageScatter.tsx`

| Item | Change |
|------|--------|
| Component name `ScanCoverageScatter` | → `SymbolEventCoverageScatter` |
| Import `useScanIntervals` | → `useSymbolEvents` |
| Loading text "Loading scan scatter..." | → "Loading Symbol Event scatter..." |
| Title "Plot I — Scan coverage scatter" | → "Plot I — Symbol Event coverage scatter" |
| Tooltip subtext "each point = one scan interval" | → "each point = one Symbol Event" |
| Axis title "scan end_date" | → "Symbol Event end_date" |
| File name | `ScanCoverageScatter.tsx` → `SymbolEventCoverageScatter.tsx` |

File: `client/src/components/plots/ScanIntervalBar.tsx` → rename to `SymbolEventIntervalBar.tsx`

| Item | Change |
|------|--------|
| Component name `ScanIntervalBar` | → `SymbolEventIntervalBar` |
| Import `useScanIntervals` | → `useSymbolEvents` |
| Empty state "Select a symbol to see scan intervals." | → "Select a symbol to see Symbol Events." |
| Hover template "Scan ending %{x}" | → "Symbol Event ending %{x}" |
| Title "Plot F — Scan interval coverage" | → "Plot F — Symbol Event coverage" |
| Description "coverage rate = ... in the scan interval" | → "coverage rate = ... in the Symbol Event" |
| Axis title "scan end_date" | → "Symbol Event end_date" |
| File name | `ScanIntervalBar.tsx` → `SymbolEventIntervalBar.tsx` |

File: `client/src/components/plots/PresenceTimeline.tsx`

| Item | Change |
|------|--------|
| Legend text "outside scan window" | → "outside Symbol Event" |
| Comment/legend: "outside scan window" | → "outside Symbol Event" |
| Hover label "outside scan window" | → "outside Symbol Event" |

File: `client/src/components/plots/RollingCoverage.tsx`

| Item | Change |
|------|--------|
| Import `useScanIntervals` | → `useSymbolEvents` |
| `const { data: scanData } = useScanIntervals()` | → `const { data: symbolEventData } = useSymbolEvents()` |
| All `scanData` variable references | → `symbolEventData` |

File: `client/src/components/plots/YearlyCoverageBar.tsx`

| Item | Change |
|------|--------|
| Import `useScanIntervals` | → `useSymbolEvents` |
| `const { data } = useScanIntervals()` | → `const { data } = useSymbolEvents()` |

File: `client/src/App.tsx`

| Item | Change |
|------|--------|
| Import `ScanTab` | → `TrendsTab` |
| Tab `id: "scan"` | → `id: "trends"` (or keep as-is; it's an internal tab id) |
| `testId: "tab-scan"` | → `testId: "tab-trends"` |
| `render: () => <ScanTab />` | → `render: () => <TrendsTab />` |
| Error message "No scan window data found" | → "No Symbol Event window data found" |
| Label "Pre-Scan:" | → "Pre-SymbolEvent:" |
| Label "Post-Scan:" | → "Post-SymbolEvent:" |

File: `client/src/components/tabs/WindowTab.tsx` (if any scan references)

### 4.10 Client Test Files

| File | Key changes |
|------|-------------|
| `client/tests/api/client.test.ts` | `api.scanIntervals` → `api.symbolEvents`; test descriptions updated |
| `client/tests/components/ScanIntervalBar.test.tsx` | File renamed to `SymbolEventIntervalBar.test.tsx`; all `ScanIntervalBar` → `SymbolEventIntervalBar`; `scanIntervalFixture` → `symbolEventFixture`; `ScanIntervalRow` → `SymbolEventRow`; API mocks for `/api/scan-intervals` → `/api/symbol-events` |
| `client/tests/components/RollingCoverage.test.tsx` | `ScanIntervalRow` → `SymbolEventRow`; `scanIntervalFixture` → `symbolEventFixture`; API mocks for `/api/scan-intervals` → `/api/symbol-events` |
| `client/tests/components/OverviewTab.test.tsx` | If it references `scanIntervalsRange` → `symbolEventCountRange` |
| `client/tests/handlers.ts` | `scan_count` → `symbol_event_count`; `scan_count_no_gaps` → `symbol_event_count_no_gaps`; API mocks for `/api/scan-intervals` → `/api/symbol-events` |
| `client/tests/store/filterStore.test.ts` | `setScanIntervalsRange` → `setSymbolEventCountRange`; `scanIntervalsRange` → `symbolEventCountRange` |
| `client/tests/utils/coverageByMonth.test.ts` | `ScanIntervalRow` → `SymbolEventRow` |
| `client/tests/utils/timeline.test.ts` | Comments referencing "in-scan" → "in-SymbolEvent" |

### 4.11 Server Test Files

| File | Key changes |
|------|-------------|
| `server/tests/queries/symbolSummary.test.ts` | `scan_count` → `symbol_event_count`; `scan_count_no_gaps` → `symbol_event_count_no_gaps`; `preScans` / `postScans` → `preSymbolEvents` / `postSymbolEvents`; test description "scan_count matches..." → "symbol_event_count matches..." |
| `server/tests/routes/gaps.test.ts` | `describe("GET /api/scan-intervals"` → `describe("GET /api/symbol-events"`; `POST /api/scan-intervals` → `POST /api/symbol-events` |
| `server/tests/routes/coverage.test.ts` | `scan_count` reference → `symbol_event_count` |
| `server/tests/routes/autofallback.test.ts` | `GET /api/scan-intervals` → `GET /api/symbol-events` |
| `server/tests/fixtures/generate.ts` | Comments: "pre-scan" → "pre-SymbolEvent" |

### 4.12 E2E Tests (`tests/e2e/app.spec.ts`)

No changes needed — the E2E tests currently contain zero app-concept "scan" references. If a `tab-scan` or other scan-related selector is added in the future, update it at that time.

### 4.13 Documentation Files

#### `docs/ARCHITECTURE.md`

All occurrences of "scan" in the app-concept sense need to change. Key changes:

| Section | Before | After |
|---------|--------|-------|
| §1 Purpose | "equity scan history", "pre-scan and post-scan offset windows" | "Symbol Event history", "pre-SymbolEvent and post-SymbolEvent offset windows" |
| §1 Core questions | "within its scan windows", "per scan" | "within its Symbol Event windows", "per Symbol Event" |
| §2 Scope | "pre-scan, five post-scan" | "pre-SymbolEvent, five post-SymbolEvent" |
| §2 Scope | "A *pre-scan offset* covers ... before each scan date; a *post-scan offset* covers ... from each scan date" | "A *pre-SymbolEvent offset* covers ... before each Symbol Event date; a *post-SymbolEvent offset* covers ... from each Symbol Event date" |
| §2 Dataset | "Scan intervals (TI events)" | "Symbol Events (TI events)" |
| §3 System diagram comment | "reads parquet files from ohlcv_gaps_by_scan" | (External — keep as-is) |
| §4 Data Sources | Various parquet descriptions mentioning "scan windows" | "Symbol Event windows" |
| §4 Tables | "one row per TI scan interval" | "one row per TI Symbol Event" |
| §4 Tables | "Scan event boundary date" | "Symbol Event boundary date" |
| §4 Tables | "Scan event date" | "Symbol Event date" |
| §5 Types | `ScanIntervalRow` → `SymbolEventRow`; comments about "TI scan intervals" → "TI Symbol Events" |
| §5 Types | `scan_count`, `scan_count_no_gaps` comments | → `symbol_event_count`, `symbol_event_count_no_gaps` |
| §6 API Contract | `/api/scan-intervals` | → `/api/symbol-events` |
| §6 API Contract | "pre-scan and post-scan offsets" | → "pre-SymbolEvent and post-SymbolEvent offsets" |
| §6 API Contract | "scan-intervals GET/outside-window GET" | → "symbol-events GET/outside-window GET" |
| §6 Parameter rules | "scan-intervals GET" | → "symbol-events GET" |
| §7 Repository Layout | `scanIntervals.ts`, `ScanTab.tsx` | → `symbolEvents.ts`, `TrendsTab.tsx` |
| §7 Repository Layout | `ScanIntervalBar.tsx`, `ScanCoverageScatter.tsx` | → `SymbolEventIntervalBar.tsx`, `SymbolEventCoverageScatter.tsx` |

#### `docs/BACKEND.md`

| Item | Change |
|------|--------|
| `scanIntervals.ts` references | → `symbolEvents.ts` |
| `ScanIntervalsOverride` | → `SymbolEventsOverride` |
| `scan_count`, `scan_count_no_gaps` | → `symbol_event_count`, `symbol_event_count_no_gaps` |
| `preScans` / `postScans` | → `preSymbolEvents` / `postSymbolEvents` |
| `scansFile` | → `symbolEventsFile` |
| `scans` CTE | → `symbol_events` |
| `GET /api/scan-intervals` | → `GET /api/symbol-events` |
| `POST /api/scan-intervals` | → `POST /api/symbol-events` |
| All prose: "pre-scan", "post-scan", "scan intervals", "scan window" | → "pre-SymbolEvent", "post-SymbolEvent", "Symbol Events", "Symbol Event window" |
| "A stateless scanner that lists offset_* subdirectories" | → "A stateless scanner that lists `offset_*` subdirectories" (the word "scanner" here refers to code scanning the filesystem — can be kept or changed to "scanner/scanner function") **Note:** "scanner" meaning "filesystem directory scanner" is a different sense and can stay. |

#### `docs/FRONTEND.md`

| Item | Change |
|------|--------|
| `ScanIntervalRow` imports | → `SymbolEventRow` |
| `scanIntervals` method | → `symbolEvents` |
| API path `/api/scan-intervals` | → `/api/symbol-events` |
| Sort columns `scan_intervals`, `scan_no_gaps`, `scan_no_gaps_pct` | → `symbol_event_count`, `symbol_event_count_no_gaps`, `symbol_event_no_gaps_pct` |
| Store fields `scanIntervalsRange`, `setScanIntervalsRange` | → `symbolEventCountRange`, `setSymbolEventCountRange` |
| Filter description "Scan intervals range" | → "Symbol Event count range" |
| `useScanIntervals` hook references | → `useSymbolEvents` |
| `useGlobalStats` description | Update scan-count references |
| "Pre-Scan" / "Post-Scan" labels | → "Pre-SymbolEvent" / "Post-SymbolEvent" |
| "Scan intervals range" slider label | → "Symbol Event count" |
| Timeline legend: "In scan window, OHLCV absent" | → "In Symbol Event window, OHLCV absent" |
| "Date outside all scan windows" | → "Date outside all Symbol Event windows" |
| "Plot F — Scan Interval Coverage Bar Chart" | → "Plot F — Symbol Event Coverage Bar Chart" |
| "Plot I — Scan Coverage Scatter" | → "Plot I — Symbol Event Coverage Scatter" |
| Tab: "Broad Trends", component `ScanTab` | → `TrendsTab` |
| `data-testid: tab-scan` | → `data-testid: tab-trends` |
| All prose referring to scan concept | Updated to "Symbol Event" |

#### Research plans (`docs/research/*.md`)

Many research documents reference "scan" in the app-concept sense. These are reference documents that have already been implemented or are historical records. Changes here are **optional but recommended** for consistency in the documents that are actively referenced.

| File | Changes |
|------|---------|
| `plot-f-rug.md` | "scan interval", "scan end_date", "scan dates", `api/scan-intervals` → Symbol Event equivalents |
| `plot-j-sector-drilldown-plan.md` | `useScanIntervals()` → `useSymbolEvents()`, "scan-interval data" → "Symbol Event data", `/api/scan-intervals` → `/api/symbol-events` |
| `demo-data-plan.md` | `GET /api/scan-intervals` → `/api/symbol-events`, "scan count", "scan intervals" → Symbol Event equivalents |
| `days-coverage-percentage-plan.md` | "scan-intervals range" → "Symbol Event count range" |
| `coverage-100pct-exclusion-fix-plan.md` | `ScanCoverageScatter.tsx` / `ScanIntervalBar.tsx` → updated file names |
| `hardcoded-default-window-offset-plan.md` | "pre-scan offset" → "pre-SymbolEvent offset" |

#### Other documentation

| File | Changes |
|------|---------|
| `AGENTS.md` | All scan-related references (lines 42, 43, 95, 98) → Symbol Event equivalents |
| `reports/low-coverage-symbol-industry-analysis.md` | "scanned" / "scanning" in the pipeline sense — these describe the upstream process and can stay. "scan intervals" → "Symbol Event intervals" where it's an app concept. |
| `reports/month_end_gaps.txt` | (If it has scan references related to the app concept) |

### 4.14 Test Helper/Fixture Files

| File | Changes |
|------|---------|
| `server/tests/fixtures/generate.ts` | Comment "pre-scan" → "pre-SymbolEvent"; variable names if they use `scan` |
| `server/tests/queries/symbolSummary.test.ts` | Test constants `PRE_SCANS` / `POST_SCANS` → `PRE_SYMBOL_EVENTS` / `POST_SYMBOL_EVENTS` |
| `server/tests/routes/gaps.test.ts` | Route paths changed |
| `server/tests/routes/coverage.test.ts` | `scan_count` assertion → `symbol_event_count` |

### 4.15 Scripts

File: `scripts/generate-demo-data.mjs`

| Item | Change |
|------|--------|
| Comments: "Scan interval generator" | → "Symbol Event generator" |
| Comments: "Each scan interval produces..." | → "Each Symbol Event produces..." |
| Comments: "Pre-scan:" / "Post-scan:" | → "Pre-SymbolEvent:" / "Post-SymbolEvent:" |
| Variable names: `scans` → `symbolEvents` (in demo data generation) | Where `scans` refers to the app's scan event concept |

## 5. Detailed Category Plan

### Category A: User-Facing Label Changes (high visibility)

These changes are visible in the UI and must be carefully reviewed for correctness:

1. "Pre-Scan" / "Post-Scan" dropdown labels in `App.tsx`
2. "Scan intervals" slider label in `Sidebar.tsx`
3. "# Scan Intervals" / "# Scan Intervals with No Gaps" / "% Scan Intervals with No Gaps" in `SymbolTab.tsx`
4. Plot titles and hover text in `ScanCoverageScatter.tsx` / `ScanIntervalBar.tsx`
5. Legend text in `PresenceTimeline.tsx` ("outside scan window")
6. Loading/empty state text in plot components
7. Error message in `App.tsx` ("No scan window data found")
8. Tab labels and test IDs

### Category B: Code Identifier Changes (types, functions, variables)

These are internal-only but propagate across files:

1. `ScanIntervalRow` → `SymbolEventRow` (`shared/types.ts`, all imports)
2. `queryScanIntervals` → `querySymbolEvents` (server queries + routes)
3. `useScanIntervals` → `useSymbolEvents` (client hook + all consumers)
4. `ScanIntervalsOverride` → `SymbolEventsOverride`
5. Store: `scanIntervalsRange` → `symbolEventCountRange`, `setScanIntervalsRange` → `setSymbolEventCountRange`
6. Store sort column values: `"scan_intervals"` → `"symbol_event_count"`, etc.
7. `scan_count` / `scan_count_no_gaps` → `symbol_event_count` / `symbol_event_count_no_gaps` (SQL, type defs, all consumers)
8. `preScans` / `postScans` → `preSymbolEvents` / `postSymbolEvents`
9. Local variables: `scansFile` → `symbolEventsFile`, `scanCountMax` → `symbolEventCountMax`, etc.
10. TanStack Query keys: `"scanIntervals"` → `"symbolEvents"`

### Category C: API Route Changes

1. `/api/scan-intervals` (GET + POST) → `/api/symbol-events`

### Category D: File Renames

1. `server/src/queries/scanIntervals.ts` → `symbolEvents.ts`
2. `client/src/hooks/useScanIntervals.ts` → `useSymbolEvents.ts`
3. `client/src/components/plots/ScanCoverageScatter.tsx` → `SymbolEventCoverageScatter.tsx`
4. `client/src/components/plots/ScanIntervalBar.tsx` → `SymbolEventIntervalBar.tsx`
5. `client/src/components/tabs/ScanTab.tsx` → `TrendsTab.tsx` (the component is conceptually "Broad Trends")
6. `client/tests/components/ScanIntervalBar.test.tsx` → `SymbolEventIntervalBar.test.tsx`

### Category E: Documentation/Prose Changes

1. All three doc files (`ARCHITECTURE.md`, `BACKEND.md`, `FRONTEND.md`)
2. `AGENTS.md`
3. Research plan documents in `docs/research/`

## 6. Implementation Order (Recommended)

The implementation should proceed in this order to minimize broken intermediate states:

> **Coordination note:** Server route changes and client API path/method changes (both in Step 2) should be applied in the **same commit**. If done separately, the client will 404 on the old route path while the server only serves the new one, causing transient breakage in dev mode.

### Step 1: Shared types

- Rename `ScanIntervalRow` → `SymbolEventRow` in `shared/types.ts`
- Rename `scan_count` / `scan_count_no_gaps` fields on `SymbolSummaryRow`

### Step 2: API layer (server + client)

- Rename server query file (`scanIntervals.ts` → `symbolEvents.ts`) and function names
- Rename API routes (`/api/scan-intervals` → `/api/symbol-events`) in routes and client
- Rename client API method (`scanIntervals` → `symbolEvents`) (do this in the same commit as the server route change to avoid 404s)

### Step 3: Client hooks and store

- Rename `useScanIntervals` → `useSymbolEvents`
- Rename store fields: `scanIntervalsRange` → `symbolEventCountRange`, etc.
- Rename TanStack Query keys

### Step 4: Client components

- Rename components (`ScanCoverageScatter` → `SymbolEventCoverageScatter`, etc.)
- Update all imports, labels, tooltips, legend text
- Rename `ScanTab` → `TrendsTab`

### Step 5: Store-derived consumers (`useGlobalStats`, `useOrderedSelectedSymbols`, `useSymbolTabDateRange`)

- Update all references to renamed functions and fields
- **`useOrderedSelectedSymbols.ts`**: Update the three `case` branches matching renamed sort column values (`scan_intervals` → `symbol_event_count`, `scan_no_gaps` → `symbol_event_count_no_gaps`, `scan_no_gaps_pct` → `symbol_event_no_gaps_pct`) and their associated `row.summary.scan_count` / `row.summary.scan_count_no_gaps` field accesses
- **`useGlobalStats.ts`**: Update the destructured `scanIntervalsRange` → `symbolEventCountRange` and the `row.scan_count` → `row.symbol_event_count` references in the filter/memo logic

### Step 6: Utils

- Update `coverageByMonth.ts`, `timeline.ts`, `coverageGradient.ts` (imports and comments)

### Step 7: Test files

- Update all test imports, mock paths, type references, assertions
- No E2E test changes needed (no app-concept "scan" references exist in `tests/e2e/app.spec.ts`)

### Step 8: Documentation

- Update `docs/ARCHITECTURE.md`, `docs/BACKEND.md`, `docs/FRONTEND.md`
- Update `AGENTS.md`
- Update research plans in `docs/research/`

### Step 9: Scripts

- Update `scripts/generate-demo-data.mjs` comments and variable names

## 7. Known Risks & Edge Cases

1. **Search-and-replace is insufficient** — Manual review is required for each change to distinguish "scan" as an app concept from "scan" in external pipeline references (file paths, parquet file names, upstream dir paths).

2. **API route change breaks existing clients** — If anyone has scripts hitting `/api/scan-intervals`, they'll need updating. Consider a temporary redirect or communicate the change.

3. **SQL alias changes** — `scan_count` → `symbol_event_count` changes the response shape. All consumers of `symbolSummary` endpoint need to read the new field name.

4. **Store field rename** — `scanIntervalsRange` → `symbolEventCountRange` changes the public API of the Zustand store. Any code importing these fields must be updated.

5. **File renames in Git** — File renames (e.g., `ScanTab.tsx` → `TrendsTab.tsx`) should use `git mv` to preserve history.

6. **The word "scanner" in `windows.ts`** — "A stateless scanner that lists `offset_*` subdirectories" uses "scanner" in the filesystem-scanning sense, not the app-concept sense. This should be kept as-is.

7. **References to "scans" meaning the upstream `ohlcv_present_by_scan_df.parquet`** — These are data source references, not app concepts. E.g., in `docs/ARCHITECTURE.md` §4, the parquet file names should remain unchanged.
