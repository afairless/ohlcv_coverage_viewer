# Implementation Plan: Parent-Directory Dataset Discovery

Source: `docs/research/parent-dir-dataset-discovery-plan.md`

Switch `ohlcvGapOutputDir` from enumerating every scan directory to pointing at the shared parent (`../../trades_plots_data/OHLCV_gaps/`). The server auto-discovers dataset directories (immediate children containing `offset_*` dirs) on startup, so new pipeline runs appear without config edits. Config key, arity (string | array), and dataset identity (base name) are unchanged; each entry is auto-detected independently.

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `feat(config): auto-discover datasets under parent directory` | `expandDatasetEntry()` — per-entry auto-detect (scan dir vs parent), one-level child discovery, `isDirectory()` guard, name sort, post-union dedupe | `server/src/config.ts`, `server/tests/config.test.ts` | Unit |
| 2 | `feat(scripts): discover datasets before scanning windows` | Script-side parent expansion + pinning drift guard | `scripts/generate-window-types.mjs`, `shared/windows.generated.ts` (regenerated), `server/tests/config.test.ts` (pinning test) | Unit |
| 3 | `docs: document parent-directory dataset discovery` | Config migration to parent form + docs (note: implicit default dataset flips to alphabetically-first child) | `server.config.json`, `README.md`, `docs/ARCHITECTURE.md`, `docs/BACKEND.md`, `AGENTS.md` | — |
| 4 | `test(routes): verify datasets/windows through parent config` | Parent-config route coverage (pins default-dataset flip + file-entry guard at integration level) | `server/tests/helpers/setupParentConfig.ts`, `server/tests/routes/datasets.test.ts`, `server/tests/routes/windows.test.ts` | Integration |

## Step notes

1. **config.ts** — extract the per-entry resolve/validate block from `loadConfig()` into `expandDatasetEntry(root, entry)` per §4 of the plan: `existsSync` + `statSync().isDirectory()` guard (warn + skip), then either return the single scan dir or discover/sort immediate `offset_*`-containing children. Keep the existing name dedupe but run it across the **concatenated** expansion results. Comment the kept `String(array)` fallback quirk in `prePath()/postPath()`. Do **not** touch `ServerConfig` type, `getDatasetPaths()`/`getDatasetDir()`, or the fallback branch.
   - Tests (§7 Layer 1): parent with 2 children (sorted by name), stray dir + stray file filter, entry is a regular file, mixed `[parent, scanDir]` array with dedupe, missing parent, empty parent, backward compat (existing single-string + array tests unchanged), `prePath()`/`postPath()` against first discovered child, determinism across `reloadConfig()`.
   - Verify: `npm run test` (this passes with the old script + old array config — `test:check-generated` is unaffected).

2. **generate-window-types.mjs** — before scanning, expand each `ohlcvGapOutputDir` entry the same way: entry directly contains `offset_*` → scan it; else scan each immediate subdir directly containing `offset_*` (one level only). Add the same `isDirectory()` guard (a file entry currently crashes with `ENOTDIR`). Keep union + demo logic. Regenerate `shared/windows.generated.ts` — content must be **identical** for the current data (still the old array config at this commit).
   - **Pinning test rides here, not step 1:** it spawns the script, which only understands parents after this commit. Global `findProjectRoot` fixes the script's output to the real `shared/windows.generated.ts` regardless of `CONFIG_PATH`, so the test must **back up that file, spawn `node ../scripts/generate-window-types.mjs` with a temp parent config, parse PRE/POST_OFFSETS from the regenerated file, compare against the union of `getDatasetPaths()` offsets, then restore** the file. Give each temp child a unique offset signature so dataset-list drift changes the emitted offset set (the plan's §7 pinning intent). Temp config must set `demoDataDir` to a nonexistent path so demo offsets stay out of the comparison.
   - Verify: `npm run test` and `npm run build` (type generation path).

3. **Migration** — switch `server.config.json` to the parent form: `"ohlcvGapOutputDir": "../../trades_plots_data/OHLCV_gaps/"`. Update config examples in `README.md`, `docs/ARCHITECTURE.md`, `docs/BACKEND.md`, `AGENTS.md`. Call out the §10 default flip (implicit default changes from `scans_1781716464` to `earnings_1781717073`, aligning with `/api/datasets`) in the commit message.
   - Verify: `npm run test:check-generated` — asserts the parent form unions to the identical window set.

4. **Route tests** — add `setupParentConfig` helper (mirroring `useMultiDatasetConfig.ts`, but wrapped in a parent dir). Assert `GET /api/datasets` returns the discovered children sorted, and `GET /api/windows` unions their windows; also verify the entry-is-a-file config does not crash startup and yields empty datasets. Existing scan-dir route tests need no changes.

## Known caveats (from plan §6, §5.1)

- Comparator mismatch: discovery uses `localeCompare`, `/api/datasets` uses plain `.sort()` (UTF-16). Both agree for ASCII names; unify only if non-ASCII dataset names ever appear.
- Symlinked dataset dirs may be skipped (`Dirent.isDirectory()` false on some platforms) — documented limitation, not handled.
- Duplicated expansion between `config.ts` and the script is intentional; the step-2 pinning test is the drift guard.

## Verification commands

- After steps 1–2: `npm run test`
- After step 2: `npm run build`
- After step 3: `npm run test:check-generated`
- After step 4: `npm run test -w server`

## Out of scope

No client changes (dropdown shows discovered names — zero code). No changes to `startupSource.ts`, `db.ts`, `resolveWindows.ts`, `datasetUtils.ts`, or routes. No E2E tests.
