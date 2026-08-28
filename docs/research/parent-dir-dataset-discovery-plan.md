# Plan: Parent-Directory Dataset Discovery

**Date:** 2026-08-28
**Status:** Draft

## 1. Motivation

`server.config.json` currently requires the user to enumerate **every** dataset directory explicitly:

```json
{
  "ohlcvGapOutputDir": [
    "../../trades_plots_data/OHLCV_gaps/scans_1781716464",
    "../../trades_plots_data/OHLCV_gaps/scans_1781896705",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781717073",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781897307"
  ]
}
```

Each pipeline run produces a new timestamped directory (`scans_<ts>`, `earnings_<ts>`), so the list grows and must be hand-edited on every server upgrade. All scan directories live under a single parent: `../../trades_plots_data/OHLCV_gaps/`.

This plan switches the specification to the parent directory. The server auto-discovers the dataset directories inside it on startup, so new runs appear without editing the config.

## 2. Design Decisions

The first four decisions were confirmed with the user.

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Config key | **Keep `ohlcvGapOutputDir`** (no rename) | Zero breaking changes; tests, docs, and existing configs keep working. |
| Detection mode | **Auto-detect** per entry: if the entry directly contains `offset_*` dirs → single dataset (existing behavior); otherwise → expand its immediate subdirectories | Backward compatible *and* supports parents; no new config surface. |
| Subdirectory filter | Only immediate subdirectories that **contain at least one `offset_*` subdirectory** become datasets | Stray dirs (archives, notes, half-finished runs) never pollute the dataset dropdown or `/api/datasets`. |
| Arity | Value stays **string or array**; each entry is auto-detected independently | Lets users mix multiple parents with explicit scan dirs; multi-dataset tests/helpers stay valid. |
| Search depth | **One level** under a parent | Matches the real layout (`parent/<dataset>/offset_*`); simple and predictable, no mis-nesting risk. |
| Ordering | Within a parent, children are **sorted by name** before being added | `readdir` order is filesystem-dependent; sorting makes the default/first dataset and dropdown order deterministic. |
| Dataset identity | Base name of the scan directory (unchanged) | `scans_1781896705` — stable, human-readable, URL-safe. |

## 3. Config Schema

Before:

```json
{
  "ohlcvGapOutputDir": [
    "../../trades_plots_data/OHLCV_gaps/scans_1781716464",
    "../../trades_plots_data/OHLCV_gaps/scans_1781896705",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781717073",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781897307"
  ]
}
```

After:

```json
{
  "ohlcvGapOutputDir": "../../trades_plots_data/OHLCV_gaps/"
}
```

Both the old explicit-array form and the old single-scan-dir form remain valid (auto-detect). A mixed array is also valid:

```json
{
  "ohlcvGapOutputDir": [
    "../../trades_plots_data/OHLCV_gaps",
    "../../trades_plots_data/OHLCV_gaps/earnings_1781897307"
  ]
}
```

## 4. Detection Algorithm

New helper in `server/src/config.ts` (replaces the per-entry loop in `loadConfig()`):

```text
function expandDatasetEntry(root, entry) -> { name, path }[]:
    resolved = resolve(root, entry)
    if not exists(resolved) or not isDirectory(resolved):
        # isDirectory guard: an entry pointing at a regular file (config typo)
        # would otherwise crash readdir with ENOTDIR.
        warn("Config path entry ... not found on disk, or is a file — skip")
        return []

    hasOffsetDir = any DIRECT child of resolved is a directory named "offset_*"
    if hasOffsetDir:
        # Scan directory — existing single-dataset behavior
        return [{ name: basename(resolved), path: resolved }]

    # Parent directory — discover exactly one level deep
    result = []
    for child of readdir(resolved) where child.isDirectory():
        # Dataset candidate: child must DIRECTLY contain an "offset_*"
        # subdirectory, i.e. parent/<child>/offset_* — no deeper nesting.
        if any DIRECT subdirectory of child is named "offset_*":
            result.push({ name: child.name, path: resolve(resolved, child.name) })
    result.sort(by name, localeCompare)
    return result
```

`loadConfig()` then runs each entry through `expandDatasetEntry`, concatenates the results, and applies the existing **duplicate-name dedupe** (warn + skip) across the full list. Dataset names remain base names, so every downstream consumer (`startupSource.ts`, `datasetUtils.ts`, `db.ts`, `resolveWindows.ts`, routes, frontend) works unchanged.

## 5. Detailed Changes

### 5.1 `server/src/config.ts`

- Extract the per-entry resolution/validation block in `loadConfig()` into `expandDatasetEntry(root, entry)` implementing §4.
- Keep the existing warning + skip behavior for missing paths and duplicate base names.
- Sort discovered children by name for determinism (§2) using `localeCompare`.
  - **Comparator note:** `/api/datasets` uses plain `.sort()` (UTF-16 order). Both agree for the current (ASCII) names; if non-ASCII dataset names ever appear, unify the comparators.
- Guard against entries that resolve to a regular file: `statSync(resolved).isDirectory()` → warn + skip (see §6).
- **Pre-existing quirk kept (add a code comment):** with an **array** config where all entries are invalid, the `prePath()`/`postPath()` fallback branch does `String(array)` → `"path1,path2"`. Harmless in practice (that fallback only runs when no datasets validated), but worth documenting since this block is being touched.
- `ServerConfig.ohlcvGapOutputDir` type (`string | string[]`), `getDatasetPaths()`, `getDatasetDir()`, `prePath()`/`postPath()` fallback branch — **all unchanged**.

### 5.2 `scripts/generate-window-types.mjs`

The build-time script scans datasets for `offset_*` dirs and emits `shared/windows.generated.ts`. It must replicate the §4 expansion (it already duplicates `findProjectRoot`/`stripJsoncComments` from `config.ts` — precedent for this):

- For each entry in `ohlcvGapOutputDir`: if the entry dir **directly** contains `offset_*` dirs, scan it; else scan each immediate subdir that **directly** contains `offset_*` dirs (one level only — no deeper nesting).
- Apply the same is-directory guard per entry as §5.1 (a file entry currently crashes with `ENOTDIR`).
- Union results across entries + demo data (existing `unionWindows`), then regenerate `shared/windows.generated.ts`.
- **Drift risk:** this expansion is intentionally duplicated, not shared, with `config.ts`. Since `test:check-generated` only compares the generated window-set, a dataset-list drift (one side treating a borderline dir as a dataset, the other not) passes silently. Pinned by the §7 pinning test.

### 5.3 `server.config.json`

Update the checked-in example to the parent form (migration, see §9).

### 5.4 No change needed

| File | Why |
|------|-----|
| `server/src/startupSource.ts` | Already iterates `getDatasetPaths()`; discovery is upstream in config |
| `server/src/db.ts`, `resolveWindows.ts`, `datasetUtils.ts` | All keyed off `getDatasetPaths()`/`getDatasetDir()`/`getActiveDir()`, which reflect discovered datasets |
| `server/src/routes/` (datasets, windows, coverage, …) | Keyed off the same config accessors; cache keys use dataset base names (unchanged) |
| Client (store, hooks, API, UI) | Dropdown shows discovered dataset names; zero changes |
| `server/tests/helpers/useFixtureConfig.ts`, `useMultiDatasetConfig.ts` | They pass scan-dir paths (directories containing `offset_*`), which auto-detect to single datasets exactly as before |

## 6. Edge Cases

| Case | Behavior |
|------|----------|
| Parent path missing | Existing warning + skip; no datasets → demo/`none` fallback (existing paths) |
| Parent empty (or all children invalid) | No datasets → demo/`none` fallback |
| Entry resolves to a regular file (config typo) | `statSync(...).isDirectory()` guard → warn + skip. Without the guard this crashes startup with `ENOTDIR` (today it crashes later in `discoverWindows`) |
| Stray dir / file in parent (no `offset_*` child) | Excluded from datasets (§2 filter) |
| Nested structure deeper than one level (`parent/group/scans_x/`) | Not discovered (one level only, by design) |
| Parent dir itself contains `offset_*` dirs (i.e. it is a scan dir) | Treated as a single dataset — auto-detect handles it |
| Duplicate base names across entries (two parents both containing `scans_x`) | Existing dedupe: warn + skip the second |
| Subdirectory is a symlink | `Dirent.isDirectory()` is false for symlinks on some platforms, so a symlinked dataset dir may be skipped. Real datasets are plain dirs; note as a known limitation, not handled |
| Deterministic default dataset | Within a parent, children sorted by name (`localeCompare`); `getDatasetPaths()[0]` is stable. `/api/datasets` already sorts names — note the default may flip after migration, see §10 |

## 7. Testing Strategy

### Layer 1: config unit tests (`server/tests/config.test.ts`)

- **Parent discovery:** temp parent dir with two children (`dataset_a` with `offset_1d`, `dataset_b` with `offset_-1w`, `offset_2d`) → `getDatasetPaths()` returns both, **sorted by name**.
- **Stray filter:** parent with a non-dataset dir (no `offset_*` child) and a stray file → only the valid child becomes a dataset.
- **File entry:** entry pointing at a regular file → warn, no dataset, no crash.
- **Mixed array:** `[parentDir, scanDir]` → union of discovered + explicit dataset, duplicates deduped.
- **Missing parent:** nonexistent path → warn, empty `getDatasetPaths()`.
- **Empty parent:** no children → empty dataset list → demo fallback verified via `startupSource` (or existing autofallback route test).
- **Backward compat:** existing tests (single string scan dir, array of scan dirs) keep passing unchanged.
- **`prePath`/`postPath`:** resolve against the first discovered dataset of a parent config.
- **Determinism:** a second `reloadConfig()` returns the same order.
- **Pinning (drift guard):** temp parent with a known name set → assert `getDatasetPaths()` names match the `generate-window-types.mjs` expansion for the same config (run the script against a temp root, compare names). Prevents the duplicated expansion (§5.2) from silently drifting.

### Layer 2: HTTP route tests (`server/tests/routes/`)

- **Required:** add a parent-style helper (e.g. a `setupParentConfig` in `server/tests/helpers/`) and verify `GET /api/datasets` + `GET /api/windows` through a parent path. This pins §10's default-dataset flip and the entry-is-a-file guard at the integration level — the two behaviors most likely to regress.
- Existing scan-dir route tests (`windows.test.ts`, `autofallback.test.ts`, `requestLogger.test.ts`) require no changes.

### Layer 4: E2E

No new E2E test needed — dataset identity and the dropdown are unchanged; this is a config-loading-only change.

## 8. Files Changed

| File | Change |
|------|--------|
| `server/src/config.ts` | Add `expandDatasetEntry()` discovery; keep everything else |
| `scripts/generate-window-types.mjs` | Replicate one-level expansion before scanning; keep union + demo logic |
| `shared/windows.generated.ts` | Regenerated (content identical for the current data, but re-run the script) |
| `server.config.json` | Switch to parent form |
| `server/tests/config.test.ts` | Add parent-discovery, stray-filter, file-entry, mixed-array, missing/empty-parent, determinism, and pinning tests |
| `server/tests/routes/` | Route-level test with a parent config (**required**, see §7) |
| `README.md`, `docs/ARCHITECTURE.md`, `docs/BACKEND.md`, `AGENTS.md` | Update config examples/descriptions to mention parent auto-discovery |

After `server.config.json` switches to the parent form (commit 3), re-run `npm run test:check-generated` — it asserts `shared/windows.generated.ts` is unchanged, proving the parent discovery unions to the identical window set.

## 9. Commit Plan

| # | Commit | Scope |
|---|--------|-------|
| 1 | `feat(config): auto-discover datasets under parent directory` | `config.ts` + `config.test.ts` |
| 2 | `feat(scripts): discover datasets before scanning windows` | `generate-window-types.mjs`, regenerate `windows.generated.ts` |
| 3 | `docs: document parent-directory dataset discovery` | `server.config.json`, README, ARCHITECTURE, BACKEND, AGENTS |
| 4 | `test(routes): verify datasets/windows through parent config` | route tests |

Run `npm run test` after steps 1–2 and `npm run build` after step 2 (type generation) before committing.

## 10. Migration Path

Existing configs require **no changes**:

- Old single-string scan dir → auto-detected as one dataset (exact same behavior as today).
- Old array of scan dirs → each entry auto-detected as one dataset (exact same behavior as today).

Users who want parent auto-discovery edit `server.config.json` to point at the parent, then restart the server. New pipeline runs appear as new datasets on the next restart with no config edits.

> **Behavioral change to be aware of:** with the parent form, the legacy no-`dataset` default (`getDatasetPaths()[0]` → `startupSource._activeDir` → all unqualified requests) becomes the **alphabetically-first child**, not the first-listed scan dir. For the current layout the implicit default flips from `scans_1781716464` to `earnings_1781717073`. This is arguably more consistent (matches `/api/datasets`' default), but it is a change and ships with the migration — call it out in the release notes and commit 3's message.

## 11. Open Questions (resolved)

1. *Key rename?* → Keep `ohlcvGapOutputDir`, auto-detect (user-confirmed).
2. *Filter by `offset_*`?* → Yes, only valid dataset dirs (user-confirmed).
3. *Array still allowed?* → Yes (user-confirmed).
4. *Recursive search?* → No, one level (user-confirmed).
5. *Symlinked dataset dirs?* → Not handled (rare; documented limitation in §6).
