# Plan: External Configuration File for Data Source Paths

**Date:** 2026-06-11  
**Status:** Draft

## Motivation

The server currently hardcodes all file paths via `__dirname` arithmetic in
`server/src/db.ts` and `server/src/index.ts`.  Changing data locations — for
example pointing at a different pipeline run or running on a different machine
with a different directory layout — requires editing source code.

A configuration file externalises these paths so that data source locations can
be adjusted without code changes.

## Design decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Format | **JSON** (comments stripped before parse) | Zero runtime deps; Node parses natively. The actual file must be valid JSON. Inline `//` comments shown in examples below are stripped by the config loader before parsing. |
| Location | **Project root** (`ohlcv_missing_viz/server.config.json`) | Single source of truth visible from the top level alongside `package.json` and `ARCHITECTURE.md`. |
| Discovery | **Project root marker** + `CONFIG_PATH` env var | Default: walk up from `__dirname` looking for `package.json` (handles both dev and compiled output). Override: `CONFIG_PATH` env var for CI/testing/alternate configs. |

## Config schema

All paths are **relative to the project root** (`ohlcv_missing_viz/`), not to
`__dirname` or `process.cwd()`.  This keeps the config file self-documenting
and avoids the fragile `../../..` nesting that the current code relies on.

```json
{
  "ohlcvGapOutputDir": "../ohlcv_gaps_by_scan/output",
  "categoriesParquet": "../../2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet",
  "host": "127.0.0.1",
  "port": 3001,
  "clientDistDir": "client/dist"
}
```

### How paths are resolved

The config loader determines the project root by walking up from `__dirname`
looking for a marker file (`package.json`). This works in both dev and
production because it searches by content, not by a fixed hop count.

**Dev** (`tsx` — `__dirname = server/src/`):
```
server/src/ → server/ → ohlcv_missing_viz/  ← package.json found → project root
```

**Production** (`tsc` — `__dirname = server/dist/server/src/`):
```
server/dist/server/src/ → server/dist/server/ → server/dist/ → server/ → ohlcv_missing_viz/  ← found
```

> **Why not a fixed hop count?** The compiled output with `rootDir: ".."` and
> `outDir: "dist"` nests paths 4 directories deep (`dist/server/src/`), not the
> 2 levels of the source tree (`server/src/`). A marker-file search handles
> both layouts automatically.

A path like `"../ohlcv_gaps_by_scan/output"` in the config is then resolved as:

```
resolve(projectRoot, "../ohlcv_gaps_by_scan/output")
→ analysis_pipeline/ohlcv_gaps_by_scan/output/
```

This produces the same absolute paths as the current `__dirname` arithmetic,
but expressed clearly and centrally.

## Implementation steps

### Step 1 — Create `server.config.json`

Write the JSON object above to `ohlcv_missing_viz/server.config.json`.

### Step 2 — Add `server/src/config.ts`

New module with the following responsibilities:

1. **Locate** — resolve config file path:
   - If `CONFIG_PATH` env var is set, use it directly.
   - Otherwise, walk up from `__dirname` looking for a `package.json` marker
     to find the project root, then read `<projectRoot>/server.config.json`.
2. **Load & strip comments** — read the file and strip `//` and `/* */`
   comments (JSONC format) before calling `JSON.parse`. This keeps the
   on-disk file human-readable while using zero runtime deps.
3. **Validate** — at load time:
   - Check that all required fields are present and non-empty.
   - Resolve relative paths against the project root and verify they exist
     on disk via `fs.existsSync()`. Throw with a clear message like:
     `Config path "ohlcvGapOutputDir" resolved to "/.../ohlcv_gaps_by_scan/output" — not found.`
4. **Export typed getters** — same signatures as the current exports in `db.ts`:

```typescript
// server/src/config.ts — public API

export function prePath(pre: PreOffset, table: string): string;
export function postPath(post: PostOffset, table: string): string;
export function getCategoriesParquetPath(): string;
export function getServerConfig(): ServerConfig;
export const configBaseDir: string;   // resolved project root
```

`prePath` and `postPath` resolve `ohlcvGapOutputDir/offset_-{pre}/{table}.parquet`
against `configBaseDir`.

`getCategoriesParquetPath` resolves `categoriesParquet` against `configBaseDir`.

`getServerConfig` returns the raw config object (for `host`, `port`,
`clientDistDir`).

### Step 3 — Update `server/src/db.ts`

Replace the three hardcoded path helpers with wrappers that delegate to
`config.ts`.  The function **signatures and exports stay the same** — no query
file or route file needs an import change.

```typescript
// Before (current db.ts):
export function prePath(pre: PreOffset, table: string): string {
  return resolve(__dirname, "../../..", "ohlcv_gaps_by_scan", "output",
    `offset_-${pre}`, `${table}.parquet`);
}

export function postPath(post: PostOffset, table: string): string { ... }
export const categoriesParquetPath = resolve(__dirname, "../../../..", ...);

// After (db.ts delegates to config.ts):
import { prePath as cfgPrePath, postPath as cfgPostPath,
         getCategoriesParquetPath } from "./config";

export function prePath(pre: PreOffset, table: string): string {
  return cfgPrePath(pre, table);
}

export function postPath(post: PostOffset, table: string): string {
  return cfgPostPath(post, table);
}

// ⚠️ Keep this as a const, NOT a function — the call site in
// queries/categories.ts uses `pathOverride ?? categoriesParquetPath`
// which would evaluate to the function reference (truthy) instead of
// the string path if categoriesParquetPath were a function.
export const categoriesParquetPath: string = getCategoriesParquetPath();
```

**Key detail:** `categoriesParquetPath` stays a `const` string (evaluated at
module load), not a function.  The `pathOverride ?? categoriesParquetPath`
pattern in `queries/categories.ts` relies on it being a value — using a
function would inject the function reference into the SQL string.

The test in `server/tests/db.test.ts` also treats it as a value
(`expect(categoriesParquetPath).toBe(...)`), so keeping it a `const` avoids
changing that assertion.

### Step 4 — Update `server/src/index.ts`

Replace hardcoded `listen(3001, '127.0.0.1', ...)` and the client dist path:

```typescript
import { getServerConfig, configBaseDir } from "./config";
import { resolve } from "path";

// In the listen block:
const cfg = getServerConfig();
app.listen(cfg.port, cfg.host, () => {
  console.log(`Coverage Explorer backend on ${cfg.host}:${cfg.port}`);
});

// In the production static serving block:
if (process.env.NODE_ENV === "production") {
  const distPath = resolve(configBaseDir, cfg.clientDistDir ?? "client/dist");
  app.use(express.static(distPath));
  app.get("*", (_req, res) => res.sendFile(resolve(distPath, "index.html")));
}
```

### Step 5 — Update backend tests

1. **`server/tests/db.test.ts`** — update path assertions. Keep exact path
   assertions (not relaxed `toContain` checks) to catch broken `configBaseDir`
   resolution. The expected values reflect the current `server.config.json`
   defaults:

```typescript
// Same structure as before, but the base directory now comes from config.
// The exact path string depends on the working directory at test time.
// Use resolve() with the same logic to derive the expected value.
import { resolve } from "path";

it("prePath resolves under ohlcv_gaps_by_scan/output with offset_- prefix", () => {
  const p = prePath("24w", "ohlcv_present_by_date_df");
  // Assert exact path — catches incorrect project root resolution
  expect(p).toBe(
    resolve(__dirname, "../../../ohlcv_gaps_by_scan/output/offset_-24w/ohlcv_present_by_date_df.parquet"),
  );
});

it("categoriesParquetPath stays a const string (not a function)", () => {
  expect(typeof categoriesParquetPath).toBe("string");
  expect(categoriesParquetPath).toContain("symbol_industry_df.parquet");
});
```

2. **`server/tests/config.test.ts`** — new file. Use an injectable config path
   rather than reading the real on-disk file, so tests aren't coupled to
   whatever the user's current `server.config.json` contains:

```typescript
import { describe, it, expect } from "vitest";
import path from "path";

describe("config loader", () => {
  // Load config from an inline string rather than the real on-disk file.
  // The config module should export a `loadConfigFromString` or accept
  // an optional file path parameter for testability.

  it("validates required fields are present", async () => {
    const { loadConfig } = await import("../src/config");
    // If config is missing a required key, loadConfig() should throw
    // with a descriptive message naming the missing key.
    expect(() => loadConfig("/nonexistent/config.json")).rejects.toThrow();
  });

  it("resolves relative paths against the project root", async () => {
    // Inject a minimal config via a temp file or the CONFIG_PATH env var
    process.env.CONFIG_PATH = path.resolve(__dirname, "../fixtures/test-config.json");
    // ... test that prePath returns an absolute path
  });

  it("prePath produces an absolute path", () => {
    const p = prePath("1w", "ohlcv_prop_days_present_df");
    expect(path.isAbsolute(p)).toBe(true);
  });

  it("CONFIG_PATH env var overrides default config location", async () => {
    process.env.CONFIG_PATH = "/some/other/config.json";
    // reload config and verify it reads from the custom path
  });
});
```

3. **Create a test fixture config** (`server/tests/fixtures/test-config.json`)
   with known values for the config loader tests:

### Step 6 — Verify full test suite

```bash
npm run test    # server unit tests → client unit tests
npm run build   # production build
```

Fix any failures (likely just the `db.test.ts` path assertions) before
proceeding.

### Step 7 — Git tracking decision

Decide whether to commit `server.config.json` or gitignore it:

- **Option A (commit):** The file contains default relative paths that work on
  all developer machines. Customisations are expected but should be documented.
  Add `server.config.json` to `.gitignore` only if it regularly diverges.
- **Option B (gitignore):** Commit a `server.config.json.example` template.
  Each developer copies it to `server.config.json` and adjusts paths.
  Add `server.config.json` to the root `.gitignore`.

**Current recommendation:** Option A for now — the default paths are relative
and should work on any clone with the sibling pipeline present. If users
routinely customise paths, switch to Option B.

### Step 8 — Update documentation

**`ARCHITECTURE.md` §4 (Data Sources):** replace the hardcoded path
descriptions with a note that these paths are configured in
`server.config.json`.  Include the config key names.

**`BACKEND.md` §3 (DuckDB Setup):** mention that `prePath`/`postPath` now read
from `server.config.json` via `config.ts`.  Add a brief config schema reference
(host, port, clientDistDir).

**`AGENTS.md`:** add a note that the config file is read at startup — restart
required after changes. List `server.config.json` in the build/dev commands
table (`npm run dev` should note that config changes require restart).

## What stays the same

- All query function signatures and their `override`/`parquetOverride`
  parameters for tests.
- All route files, shared types, and client code.
- Test fixtures and the fixture generation script.
- The `hasColumn()` helper in `presenceData.ts`.
- MSW handlers and frontend test structure.

## Files changed

| File | Action |
|------|--------|
| `ohlcv_missing_viz/server.config.json` | **Create** — valid JSON (no comments) |
| `ohlcv_missing_viz/server/src/config.ts` | **Create** — marker-file root detection, CONFIG_PATH override, comment stripping, fs.existsSync validation |
| `ohlcv_missing_viz/server/src/db.ts` | **Edit** — delegate prePath/postPath to config; keep categoriesParquetPath as const |
| `ohlcv_missing_viz/server/src/index.ts` | **Edit** — read host/port/clientDistDir from config |
| `ohlcv_missing_viz/server/tests/db.test.ts` | **Edit** — update path assertions (keep exact) |
| `ohlcv_missing_viz/server/tests/config.test.ts` | **Create** — injectable config path, CONFIG_PATH tests |
| `ohlcv_missing_viz/server/tests/fixtures/test-config.json` | **Create** — fixture for config tests |
| `ohlcv_missing_viz/ARCHITECTURE.md` | **Edit** — §4 Data Sources |
| `ohlcv_missing_viz/BACKEND.md` | **Edit** — §3 DuckDB Setup |
| `ohlcv_missing_viz/AGENTS.md` | **Edit** — note restart-on-config-change |

## Fixes applied since initial review

| # | Issue | Fix |
|---|-------|-----|
| 1 | `categoriesParquetPath` as function breaks `??` operator | Kept as `const` string, not function |
| 2 | Fixed-hop project root breaks with compiled output | Marker-file search (find `package.json`) handles both dev and production |
| 3 | JSON with `//` comments not parseable by `JSON.parse` | Comment-stripping before parse; actual file is valid JSON |
| 4 | No fallback for config discovery | `CONFIG_PATH` env var override |
| 5 | No on-disk path validation | `fs.existsSync()` on resolved paths at load time |
| 6 | Config tests coupled to real on-disk file | Injectable config path / `CONFIG_PATH` in tests |
| 7 | Missing .gitignore guidance | Documented Option A vs Option B; recommended A |
| 8 | Weakened path assertions miss broken root resolution | Keep exact path assertions in db.test.ts |
| 9 | No restart note for config changes | Added to AGENTS.md |