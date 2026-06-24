# Implementation Plan: File Logging

Source: `docs/research/file-logging-plan.md`

## Overview

Add daily-rotated file logging to the Coverage Explorer server, with timestamped output, independent LOG_FILE_LEVEL control, and zero external dependencies.

| # | Commit message | Logical unit | Key deliverables | Tests |
|---|---|---|---|---|
| 1 | `feat: add logDir config field and getLogDir() accessor` | Config `logDir` field | `server/src/config.ts`, `server.config.json`, `server/tests/config.test.ts` | Unit |
| 2 | `feat: create fileLogger module with daily rotation` | File writer module | `server/src/fileLogger.ts`, `server/tests/fileLogger.test.ts` | Unit |
| 3 | `feat: integrate file logging into logger.ts with timestamps` | Logger integration | `server/src/logger.ts`, `server/tests/logger.test.ts` | Unit |
| 4 | `feat: wire fileLogger into server startup and shutdown` | Startup integration | `server/src/index.ts` | Smoke |
| 5 | `docs: document logDir config and LOG_FILE_LEVEL env var` | Documentation | `docs/BACKEND.md`, `docs/AGENTS.md` | — |

---

## Step 1 — Config: add `logDir` field

**Files:** `server/src/config.ts`, `server.config.json`, `server/tests/config.test.ts`

**Details:**

- Add `logDir?: string` to `ServerConfig` interface
- Load `parsed["logDir"]` in the config object (if present)
- Add `getLogDir(): string` public accessor:
  - Returns config value if set
  - Otherwise returns XDG default: `${XDG_DATA_HOME}/coverage-explorer/logs` (falling back to `~/.local/share/coverage-explorer/logs` when `XDG_DATA_HOME` is unset)
  - Use `os.homedir()` for tilde expansion (not `path.resolve`)
  - Calls `ensureLoaded()` internally like other accessors
- Add `logDir` as a commented optional field in `server.config.json`
- Do NOT add to `REQUIRED_KEYS` or `OPTIONAL_PATH_KEYS`

**Tests (in `config.test.ts`):**

- Returns XDG default when no config value and `XDG_DATA_HOME` is set
- Returns `~/.local/share/...` fallback when no `XDG_DATA_HOME`
- Returns config value when `logDir` is set in config
- Callable before `ensureLoaded()` (same pattern as other accessors)

---

## Step 2 — Create `fileLogger.ts` + unit tests

**Files:** `server/src/fileLogger.ts`, `server/tests/fileLogger.test.ts`

**API:**

- `initFileLogger(logDir: string): string` — create dir, compute file path, open write stream; returns resolved log directory
- `writeLogLine(line: string): void` — check date, rotate if needed, append line
- `closeFileLogger(): void` — end stream, null reference for idempotency

**Implementation details:**

- Uses `fs.createWriteStream()` with append mode
- File path: `<logDir>/server-YYYY-MM-DD.log`
- Date check: `new Date().toISOString().slice(0, 10)`
- On rotation: close old stream, open new day, write rotation header: `<timestamp> [info] file-logger rotation new-file=server-YYYY-MM-DD.log`
- Wrap `stream.write()` in try-catch; bind `error` event on stream
- On write failure: log to `console.warn` (not `writeLogLine` — avoid recursion)
- `path.resolve(logDir)` for relative paths
- `fs.mkdirSync(logDir, { recursive: true })` in `initFileLogger`
- No-op with console warning if `writeLogLine` called before init
- Double `initFileLogger`: close existing stream, reopen
- Empty `logDir` string: delegate to caller (getLogDir returns XDG default)
- `closeFileLogger` idempotent: second call is no-op

**Tests:**

- `initFileLogger` creates the directory
- `writeLogLine` writes to correct file with expected content
- `writeLogLine` appends, not overwrites
- Daily rotation (mock Date or inject todayStr)
- Rotation header line is written on new day
- Missing directory is created
- Write error is caught (read-only directory); `console.warn` called; no crash
- `closeFileLogger` flushes stream
- `closeFileLogger` is idempotent
- No-op before init (warning emitted)
- Double `initFileLogger`: second call reopens, writes go to new handle
- Use `fs.mkdtempSync` for test isolation

---

## Step 3 — Integrate into `logger.ts`

**Files:** `server/src/logger.ts`, `server/tests/logger.test.ts`

**Changes:**

- Add `timestampISO()` helper returning `2026-06-24T14:30:01Z` format (ISO 8601 UTC without milliseconds)
- Prefix every line with timestamp in `log()` — affects both console and file
- Import `writeLogLine` from `./fileLogger`
- Add `fileShouldLog()` function using `LOG_FILE_LEVEL` env var (default: `"debug"`), same priority scheme as console levels
- Call `writeLogLine(line)` only when `fileShouldLog(level)` is true

**Tests (updated `logger.test.ts`):**

- All existing tests need updated expectations: lines now start with timestamp pattern `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z` instead of bare `[level]`
- New tests for `LOG_FILE_LEVEL` filtering (verify `writeLogLine` is called or not based on level)
- New tests verifying timestamp format

---

## Step 4 — Startup integration in `index.ts`

**Files:** `server/src/index.ts`

**Changes:**

- Import `getLogDir` from `./config`, `initFileLogger` and `closeFileLogger` from `./fileLogger`
- Call `initFileLogger(getLogDir())` early in startup — before middleware and route registration, but after config is loaded
- Log the resolved log directory after init: `log("info", "startup", { logDir: resolvedDir })`
- Register `SIGTERM`/`SIGINT` handlers calling `closeFileLogger()` and `process.exit(0)` — register before `app.listen()` to avoid race condition
- Signal handlers use `console.log` directly (don't call `log()` after stream close)

**Tests:**

- Smoke test: server starts without error (existing smoke test should still pass)

---

## Step 5 — Documentation

**Files:** `docs/BACKEND.md`, `docs/AGENTS.md`

**Changes:**

- `docs/BACKEND.md`:
  - Add `logDir` to the config documentation section
  - Document `LOG_FILE_LEVEL` env var alongside existing `LOG_LEVEL`
  - Update log output examples to show timestamp prefix
  - Mention `server/src/fileLogger.ts` in the logging architecture section
- `docs/AGENTS.md`:
  - Add `logDir` config field to the relevant tables
  - Add `LOG_FILE_LEVEL` env var to the logging section
  - Mention daily log file rotation
