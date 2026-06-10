# Parquet Category Tree — Replace CSV Categories with Multi-Level Tree

Replace the hardcoded `symbol_categories.csv` (3 categories, 16 symbols) with a
multi-level sector → sub-sector tree sourced from
`symbol_industry_df.parquet` (20 sectors, 82 sub-sectors, 4,942 distinct rows).

**Design doc:** `docs/research/parquet-category-tree-plan.md`

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `feat(types): Update SymbolCategory to sector/sub_sector fields` | Shared type | `shared/types.ts` — replace `category: string` with `sector: string; sub_sector: string` | — |
| 2 | `feat(server): Add categoriesParquetPath constant to db.ts` | Path constant | `server/src/db.ts` — add `categoriesParquetPath` (4 levels up to stock_data03/) | `server/tests/db.test.ts` — assert path resolves correctly |
| 3 | `feat(server): Rewrite categories query to read from parquet` | SQL query | `server/src/queries/categories.ts` — `LOWER(symbol)`, `COALESCE("sub-sector", sector)`, `DISTINCT` | — |
| 4 | `test(server): Update categories route test for new shape` | Route test | `server/tests/routes/categories.test.ts` — `{symbol, sector, sub_sector}` assertions, spy check | `npm run test -w server` |
| 5 | `refactor(client): Update frontend data layer destructuring for sub_sector` | Client hooks | `client/src/api/client.ts` (verify), `useGlobalStats.ts`, `useOrderedSelectedSymbols.ts`, `coverageByMonth.ts` — `{symbol, category}` → `{symbol, sub_sector}` | — |
| 6 | `refactor(client): Update OverviewTab inline catMap destructuring` | Overview tab | `client/src/components/tabs/OverviewTab.tsx` — `category` → `sub_sector` in catMap loop | — |
| 7 | `test(client): Update frontend test fixtures to sub_sector shape` | Test fixtures | `client/tests/handlers.ts`, `client/tests/utils/coverageByMonth.test.ts` — real sub-sector values | `npm run test -w client` |
| 8 | `refactor(client): Update RollingCoverage subtitle text` | Subtitle | `client/src/components/plots/RollingCoverage.tsx` — `symbol_categories.csv` → `symbol_industry_df.parquet` | — |
| 9 | `feat(client): Replace flat category list with accordion tree in Sidebar` | Tree UI | `client/src/components/layout/Sidebar.tsx` — (A) catMap `{symbol, category}` → `{symbol, sub_sector}`, (B) flat list → collapsible sector accordion with checkbox tri-state | — |
| 10 | `test(client): Update Sidebar tests for category tree UI` | Sidebar tests | `client/tests/components/Sidebar.test.tsx` — update fixture value, add tree tests (header, expand, sector toggle, indeterminate) | `npm run test -w client` |
| 11 | `docs: Update FRONTEND.md, BACKEND.md, ARCHITECTURE.md, README.md` | Documentation | 4 doc files — `symbol_categories.csv` references → parquet, old type → new type, API table | — |
| 12 | `chore: Delete symbol_categories.csv` | Cleanup | `symbol_categories.csv` — remove file | — |
| 13 | `refactor(server): Remove unused categoriesPath constant from db.ts` | Cleanup | `server/src/db.ts` — delete `categoriesPath` (only after verifying all CSV refs migrated) | — |

## Per-step workflow (from incremental-development skill)

Execute this loop for each step, then stop:

```
┌─────────────────────────────────────────────────────────┐
│  1. Implement  ──  code changes for this step only      │
│  2. Test       ──  run relevant tests, fix failures     │
│  3. Verify     ──  lint, type-check, no warnings        │
│  4. Review     ──  git status, git diff                 │
│  5. Commit     ──  conventional message (from table)    │
│  6. ⚠️ STOP    ──  do NOT start next step               │
└─────────────────────────────────────────────────────────┘
```
