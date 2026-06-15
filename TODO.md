# Flexible Pre-Scan / Post-Scan Window Discovery

Make the Coverage Explorer dynamically discover available scan windows from
disk instead of using hard-coded offset lists.  The app gracefully handles
missing parquet files and any combination of pre/post windows.

**Docs:** `docs/research/flexible-windows-plan.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | chore(config): export `reloadConfig` and `getConfigBaseDir` from config module | Config helper | `server/src/config.ts` — already exported; ensure `clearWindowsCache` pattern is supported | unit |
| 2 | feat: add build-time window type generation script | Type generation | `scripts/generate-window-types.mjs`, `shared/windows.generated.ts` (output), `package.json` scripts — `generate:windows`, dev/build/test hook integration | script |
| 3 | feat(shared): refactor types to re-export from generated file | Shared types | `shared/types.ts` — remove `PreOffset`/`PostOffset` unions and constants, re-export from `windows.generated.ts`; widen `WindowConfig` to `string \| null`; remove `ALL_WINDOW_CONFIGS`/`PRE_WINDOW_CONFIGS`; add `buildAllWindowConfigs()` runtime helper | unit |
| 4 | feat(server): add runtime window discovery module | Server discovery | `server/src/windows.ts` — `discoverWindows()` scans `offset_*` dirs from config, sorts numerically | unit |
| 5 | feat(server): add `GET /api/windows` endpoint | Server route | `server/src/routes/windows.ts`, register in `server/src/index.ts` — returns `preOffsets`, `postOffsets`, `defaultPre`, `defaultPost` | HTTP |
| 6 | feat(server): update `parseWindowConfig` for dynamic validation | Server validation | `server/src/routes/parseWindowConfig.ts` — validate against `discoverWindows()` instead of hard-coded constants | unit |
| 7 | feat(server): add `existsSync` guards to all query functions | Query resilience | `server/src/queries/symbolSummary.ts`, `gapStats.ts`, `presenceData.ts`, `scanIntervals.ts`, `outsideWindow.ts`, `yearMonthCoverage.ts` — guard every `read_parquet()` with file-existence check; fall back gracefully in combined queries | unit, property-based |
| 8 | feat(server): widen `prePath`/`postPath` to accept `string` | Server config/db | `server/src/config.ts` + `server/src/db.ts` — change `PreOffset`/`PostOffset` param types to `string` | unit, smoke |
| 9 | feat(client): add `useAvailableWindows` hook | Client hook | `client/src/hooks/useAvailableWindows.ts` — fetches `/api/windows` with `staleTime: Infinity` | unit (MSW) |
| 10 | feat(client): update filter store for `string \| null` | Client store | `client/src/store/filterStore.ts` — widen `pre`/`post` types; add `initializeDefaults` mechanism | unit |
| 11 | feat(client): update App.tsx and components for dynamic windows | Client UI | `client/src/App.tsx` — dynamic dropdowns, dynamic `StartupPrefetch`; `client/src/components/plots/CrossWindowHeatmap.tsx` — dynamic `dividerXs` and config lists; `client/src/components/plots/CoverageVsWindowLine.tsx` — dynamic pre-scan offsets; `client/src/components/tabs/WindowTab.tsx` — dynamic comparison table; empty-state message for no windows | unit (MSW), component |
| 12 | feat: add MSW handler for `/api/windows` | MSW fixture | `client/tests/handlers.ts` — add windows handler with S1 fixture data | — |
| 13 | test(server): add discovery and API tests for window scenarios | Server tests | `server/tests/windows.test.ts` — 12 discovery scenarios (S1–S12) with temp fixtures; `server/tests/routes/windows.test.ts` — S1–S9 HTTP responses; `server/tests/routes/parseWindowConfig.test.ts` — dynamic validation | unit, HTTP |
| 14 | test(server): add missing-file resilience tests for all query files | Query resilience tests | `server/tests/queries/symbolSummary.test.ts`, `gapStats.test.ts`, `presenceData.test.ts`, `scanIntervals.test.ts`, `outsideWindow.test.ts`, `yearMonthCoverage.test.ts` — existsSync guard and fallback scenarios | unit |
| 15 | test(client): add hook and component tests | Client tests | `client/tests/hooks/useAvailableWindows.test.tsx` — S1/S4 mock; `client/tests/components/Sidebar.test.tsx` — dropdown options; `client/tests/utils/windowConfig.test.ts` — `buildAllWindowConfigs`; `client/tests/utils/heatmap.test.ts` — `computeDividerXs` | unit, component |
| 16 | test: update filter store tests for widened types | Store tests | `client/tests/store/filterStore.test.ts` — update default assertions for `string \| null` | unit |
| 17 | chore: add CI drift-check step | CI integration | `package.json` scripts — add `test:check-generated` that regenerates and diffs; update `test` script | — |
| 18 | docs: document dynamic-window architecture | Documentation | `ARCHITECTURE.md` §5, `BACKEND.md` §5, `FRONTEND.md` §6/§8.4, `AGENTS.md` — update for dynamic discovery, existsSync guards, `useAvailableWindows`, `buildAllWindowConfigs` | — |