# Window Discovery — Design Decisions

**Date:** 2026-06-15
**Status:** Final

## Purpose

This document records design decisions made during the review of
`docs/research/flexible-windows-plan.md`.  These decisions shaped the
implementation plan and represent deliberate trade-offs that may need
revisiting as the project evolves.

---

## Decision 1: WindowConfig typings — widen to `string`

|                | Detail |
|----------------|--------|
| **Question**   | `WindowConfig.pre` and `.post` should be `string \| null` (widened) or `PreOffset \| null` (narrow build-time union)? |
| **Decision**   | **Widen to `string \| null`** |
| **Date**       | 2026-06-15 |

### Context

The plan generated a narrow union type (`type PreOffset = "1w" | "2w" | ..."`) at
build time via `scripts/generate-window-types.mjs`.  Route handlers and
`parseWindowConfig` need to pass values from runtime discovery (plain
`string[]`) into code typed against these narrow unions, creating a type
mismatch.

### Considered alternatives

| Option | Pros | Cons |
|--------|------|------|
| **Widen to `string` (chosen)** | Honest about runtime reality; no casts needed; works immediately with new windows without a rebuild | Loses IDE autocomplete for known offset names |
| Keep narrow union + `as` casts | Preserves autocomplete | Casts lie when build-time set differs from runtime set; `as` casts everywhere add noise |

### Rationale

The narrow union provides false confidence — the very first time the pipeline
produces a new window (e.g. `offset_-48w`), the build-time types will exclude
it until someone regenerates.  The real validation is done by
`parseWindowConfig` against `discoverWindows()` (actual disk state), making
the narrow union a redundant second gate.  Autocomplete isn't needed because
dropdown options come from the API response, not from manual string literals.

### Revisit if

- The project adds UI components where users *type* offset names by hand
  (unlikely given the dropdown-based interaction model).
- A future requirement makes the build-time set *always* match the runtime set
  (e.g. if types are emitted by the pipeline itself as a manifest file).

---

## Decision 2: Build-time file-level metadata — remove

|                | Detail |
|----------------|--------|
| **Question**   | Should the generated file include a `WINDOW_FILE_MASK` bitmask and `hasTable()` helper? |
| **Decision**   | **Remove both** |
| **Date**       | 2026-06-15 |

### Context

The original plan generated a `WINDOW_FILE_MASK` bitmask (one entry per
offset, 4 bits for the 4 parquet tables) and a `hasTable()` helper to query
it.  No frontend component consumed these — they existed only in the
generated file and exported API.

### Considered alternatives

| Option | Pros | Cons |
|--------|------|------|
| **Remove (chosen)** | Simpler generated file; less surface area to test; no dead code | No build-time data for future UI gating |
| Keep for UI gating | Would enable greying-out windows with missing tables in dropdowns | Adds complexity with no current consumer; the `existsSync` guards in query files already handle missing tables gracefully |
| Keep mask only | Minimal footprint | Still dead exported code; documenting the bitmask schema in comments suffices if needed later |

### Rationale

The file-level safety mechanism lives in the query layer (`existsSync`
guards).  A build-time bitmask that may drift from disk state doesn't improve
resilience and adds maintenance cost.

### Revisit if

The frontend needs to visually indicate "this window exists on disk but is
missing some parquet tables" (e.g. grey text in the dropdown with a tooltip).
At that point, the server should serve file-level metadata alongside the
window list — a build-time bitmask is the wrong source of truth for dynamic
UI.

---

## Decision 3: ALL_WINDOW_CONFIGS — remove static constant

|                | Detail |
|----------------|--------|
| **Question**   | Should `ALL_WINDOW_CONFIGS` and `PRE_WINDOW_CONFIGS` remain as compile-time constants in `shared/types.ts`? |
| **Decision**   | **Remove both; use runtime `buildAllWindowConfigs()` instead** |
| **Date**       | 2026-06-15 |

### Context

The original plan had two definitions of the same concept:
1. A compile-time `ALL_WINDOW_CONFIGS` exported from `shared/types.ts` (derived
   from the generated file).
2. A runtime `buildAllWindowConfigs(windows)` function consuming the API
   response.

Both are identical in form but can produce different results when build-time
and runtime data diverge.

### Considered alternatives

| Option | Pros | Cons |
|--------|------|------|
| **Remove static constant (chosen)** | Single source of truth; no drift between build-time and runtime; eliminates a footgun | All frontend components that import `ALL_WINDOW_CONFIGS` must be updated to use the runtime version |
| Keep both | Less up-front refactoring | Two definitions of the same concept; subtle bugs when they diverge |

### Rationale

CrossWindowHeatmap (`Plot N`), StartupPrefetch, and WindowTab all consume
window configs.  If these use a compile-time constant while the rest of the
app runs on runtime data, they will silently show stale data or miss windows.
A single runtime path is cleaner and eliminates an entire class of bugs.

### Revisit if

- The app adds a build-time static analysis pass that needs the full config
  matrix (e.g. a bundle-splitting optimizer).
- Performance measurements show that computing `buildAllWindowConfigs()` on
  every render is a bottleneck (unlikely — the computation is trivial).

---

## Decision 4: Generated file CI strategy — check in

|                | Detail |
|----------------|--------|
| **Question**   | Should `shared/windows.generated.ts` be committed to git or regenerated in CI? |
| **Decision**   | **Commit the generated file** |
| **Date**       | 2026-06-15 |

### Context

`shared/windows.generated.ts` is both a build dependency (TypeScript needs it
to compile) and a discovery artifact (its contents depend on actual parquet
data).  CI platforms typically don't have access to the real parquet output
directory.

### Considered alternatives

| Option | Pros | Cons |
|--------|------|------|
| **Commit (chosen)** | Zero CI setup; server unit tests (fixtures) and client tests (MSW) work unchanged; E2E tests use real data matching the committed file | File can drift from real data if developer forgets to regenerate after a pipeline change |
| Regenerate in CI | Always matches real data | CI may lack parquet data; client TypeScript compilation fails without the file; need fallback stub or fixture-based generation |
| .gitignore + generate on dev | No committed file | Same CI problem; developers must remember to generate before first build |

### Mitigation for drift

Add a CI check that detects stale generated files:

```json
{
  "test": "npm run generate:windows && git diff --quiet shared/windows.generated.ts || (echo '⚠️ windows.generated.ts is stale — regenerate and commit' && false)"
}
```

This runs after code checkout in CI.  If the committed file doesn't match the
current parquet data, the check fails with a clear message.  The failure is
actionable and prevents silent drift.

Note that drift is **not a runtime failure** — the server's
`discoverWindows()` handles whatever is on disk regardless of the generated
file.  Drift only affects IDE autocomplete and the CI check.

### Revisit if

- The pipeline becomes a regular (daily/weekly) producer of new windows,
  making drift a frequent occurrence.
- A developer automation workflow is created (e.g. a post-pipeline hook that
  regenerates the file automatically).
- The project adopts a monorepo CI where the pipeline and app are built
  together and the generated file is always up-to-date.

---

## Bug fixes applied to the plan

In addition to the design decisions above, the following concrete bugs were
identified and corrected in the updated plan:

| Bug | Location in original plan | Fix |
|-----|--------------------------|-----|
| `computeDividerXs()` emits spurious dividers when `nPost === 0` | Phase 6.5 heatmap divider tests | Gate array spread on `nPost > 0` |
| S10 test expects `['3d', '48w', '2m']` but numeric sort gives `['2m', '3d', '48w']` | Phase 6.1 scenario catalogue | Correct expected output to `['2m', '3d', '48w']` |
| `parquetExists()` helper has undefined `resolvedPath` and is never called | Phase 3b | Remove the broken helper |
| `config.ts` `prePath`/`postPath` not updated for widened types | Phase 2 / Summary table | Update signatures to accept `string` |
| `hasColumn()` in `presenceData.ts` calls DuckDB DESCRIBE before `existsSync` guard can catch missing file | Phase 3c interaction with Phase 3b | Move `existsSync` guard before any DuckDB call, including `hasColumn` |