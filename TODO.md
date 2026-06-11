# Config File Implementation Plan

Implement an external JSON configuration file (`server.config.json`) to replace
hardcoded `__dirname` arithmetic for data source paths in `server/src/db.ts`
and `server/src/index.ts`.  Based on `docs/research/config-file-plan.md`.

## Commit 1 — Create config file and config loader module

**Files:**
- `server.config.json` — **Create** — valid JSON (no inline comments) with defaults
  for `ohlcvGapOutputDir`, `categoriesParquet`, `host`, `port`, `clientDistDir`
- `server/src/config.ts` — **Create** — module with:
  - Marker-file project root discovery: walk up from `__dirname` looking for
    `package.json` (works in both dev `tsx` and production `tsc` layouts)
  - `CONFIG_PATH` env var override
  - JSONC comment stripping (`//` and `/* */`) before `JSON.parse`
  - `fs.existsSync()` validation of resolved paths at load time, with clear error
    messages naming the missing key and resolved path
  - Exported functions: `prePath(pre, table)`, `postPath(post, table)`,
    `getCategoriesParquetPath()`, `getServerConfig()`, `configBaseDir`

## Commit 2 — Wire config into db.ts and index.ts

**Files:**
- `server/src/db.ts` — **Edit** — Replace hardcoded `__dirname` arithmetic in
  `prePath`, `postPath`, and `categoriesParquetPath` with delegation to `config.ts`.
  Keep `categoriesParquetPath` as a `const` string (not a function) so the
  `pathOverride ?? categoriesParquetPath` pattern in `queries/categories.ts`
  still works correctly.
- `server/src/index.ts` — **Edit** — Replace hardcoded `listen(3001, '127.0.0.1')`
  and the production static dist path with values from `getServerConfig()`.

## Commit 3 — Update backend tests

**Files:**
- `server/tests/db.test.ts` — **Edit** — Update path assertions in `prePath` and
  `postPath` tests. Keep exact (absolute) path assertions — not relaxed `toContain`
  checks — to catch broken `configBaseDir` resolution in CI.
- `server/tests/config.test.ts` — **Create** — Tests for:
  - Validation: load from nonexistent path, verify descriptive error
  - Path resolution: `prePath` produces absolute paths
  - `CONFIG_PATH` env var override (via temp file or fixture)
  - `typeof categoriesParquetPath === "string"` assertion
  - Missing required fields
- `server/tests/fixtures/test-config.json` — **Create** — Minimal fixture with
  known values for config loader tests

## Commit 4 — Update documentation

**Files:**
- `ARCHITECTURE.md` — **Edit** — §4 Data Sources: replace hardcoded path
  descriptions with note that paths are configured in `server.config.json`.
  List the config key names.
- `BACKEND.md` — **Edit** — §3 DuckDB Setup: mention that `prePath`/`postPath`
  read from `server.config.json` via `config.ts`. Add brief config schema
  reference (host, port, clientDistDir).
- `AGENTS.md` — **Edit** — Add restart-on-config-change caveat. List
  `server.config.json` near the build/dev commands.

## Commit 5 — Verify full test suite

```bash
npm run test    # server unit tests → client unit tests
npm run build   # production build (vite)
```

Fix any failures before marking complete.