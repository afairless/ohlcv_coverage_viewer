# File Logging — Implementation Plan

**Document date:** 2026-06-24
**Status:** Final (reviewed)

## 1. Motivation

The server currently logs exclusively to stdout/stderr via `console.log`/`console.warn`/`console.error`. While this works well for interactive development (`npm run dev` in a terminal), it has several limitations:

- **No persistence.** Logs are lost when the terminal scrolls away or the process restarts.
- **No post-mortem debugging.** If a crash or bug occurs during headless operation (e.g., E2E tests, production build), there is no record of what happened.
- **No separation of concerns.** Server logs are mixed with Vite dev-server output, test runner output, and other terminal noise.

Saving logs to a file (while keeping console output for real-time visibility) solves all of these: developers get real-time terminal feedback AND a persistent record they can grep, tail, or review after a crash.

## 2. Design Principles

1. **Console logging is preserved.** File logging is an additional output, not a replacement. Both now include ISO 8601 timestamps for consistent post-mortem analysis.
2. **Zero external dependencies.** The existing `logger.ts` uses no npm logging library; the file writer will use only Node.js built-in modules (`fs`, `path`, `os`).
3. **Daily rotation.** Each calendar day gets its own file. No log-rotate daemon, no size-based rotation, no archiving — this is a local development tool with modest log volume.
4. **Directory auto-creation.** The log directory is created on startup if it does not exist. No manual setup required.
5. **Fail-open.** If writing to the log file fails (permissions, disk full), the error is logged to the console at `warn` level but console logging continues unaffected.
6. **Separate verbosity.** A `LOG_FILE_LEVEL` environment variable controls which levels are written to the file, independently of `LOG_LEVEL` (which controls console output).

## 3. Detailed Specification

### 3.1 Config — `server.config.json` + `config.ts`

**New optional field:**

```jsonc
// server.config.json
{
  // ... existing fields ...
  "logDir": "/custom/path/to/logs"   // optional — defaults to XDG data dir
}
```

**Changes to `server/src/config.ts`:**

- Add `logDir?: string` to the `ServerConfig` interface.
- Load it from config (optional — do not add to `REQUIRED_KEYS` or `OPTIONAL_PATH_KEYS`; it is resolved at runtime, not validated against disk).
- Add a public accessor: `getLogDir(): string` — returns the config value if set, otherwise the XDG default.
- `getLogDir()` follows the same pattern as other accessors: it calls `ensureLoaded()` internally (all existing accessors do this already).

**XDG default resolution:**

- On Linux: `$XDG_DATA_HOME/coverage-explorer/logs` (typically `~/.local/share/coverage-explorer/logs`).
- If `XDG_DATA_HOME` env var is not set, fall back to `~/.local/share/coverage-explorer/logs`.
- On other platforms (macOS, Windows): use `os.homedir()` + `Library/Logs/coverage-explorer` or `AppData/Local/coverage-explorer/logs` — but since this project targets Linux, a simple `~/.local/share/` fallback is sufficient.
- Use `path.resolve()` to expand `~` — **note:** `path.resolve` does NOT expand tilde; must use `os.homedir()`.

### 3.2 File Writer — `server/src/fileLogger.ts`

A new module that manages the daily-rotated log file handle. It has a simple API:

```typescript
// server/src/fileLogger.ts

/**
 * Initialize the file logger: create directory, compute today's log path,
 * open write stream. Must be called once at server startup.
 * Safe to call multiple times — closes existing stream, reopens.
 * Returns the resolved log directory path.
 */
export function initFileLogger(logDir: string): string;

/**
 * Append a single log line to today's file.
 * If today's date has changed since the last write, rotates the file
 * (closes old stream, opens new one for the new day). On rotation,
 * writes a header line with the new date.
 * Safe to call before initFileLogger (no-op, logs a warning).
 */
export function writeLogLine(line: string): void;

/**
 * Flush and close the current log stream. Call on graceful shutdown.
 * Idempotent — safe to call multiple times.
 */
export function closeFileLogger(): void;
```

**Implementation details:**

- Uses `fs.createWriteStream()` with `{ flags: 'a' }` (append mode).
- On each `writeLogLine` call, checks if `todayStr` (YYYY-MM-DD) has changed. If so, calls `rotate()`.
- `rotate()`: `end()` the old stream, compute new file path, `createWriteStream()` for the new day, then write a header line: `<timestamp> [info] file-logger rotation new-file=server-YYYY-MM-DD.log`.
- File path: `<logDir>/server-YYYY-MM-DD.log`
- Write errors: wrap `stream.write()` in a try-catch. Also bind the `error` event on the stream. On any failure, call `console.warn(...)` (does NOT call `writeLogLine` to avoid infinite recursion).
- Uses `path.resolve(logDir)` to handle relative paths.
- Creates the directory with `fs.mkdirSync(logDir, { recursive: true })` in `initFileLogger`.
- `closeFileLogger()` nulls the stream reference internally; calls after the first are no-ops.

**Edge cases:**

- Multiple log lines in the same millisecond: standard append via stream handles ordering.
- Server running across midnight: `writeLogLine` detects date change and rotates.
- `initFileLogger` called twice: close existing stream (reuse `closeFileLogger`), reopen.
- Empty `logDir` string: treat as unset, use XDG default.
- `write()` throws synchronously: caught by try-catch, logged to `console.warn`.
- `closeFileLogger()` called twice: second call is no-op (stream reference is null).

### 3.3 Integration — `server/src/logger.ts`

The `log()` function gains two changes:

1. **Timestamp prefix** on both console and file output.
2. **File-level filter** — `LOG_FILE_LEVEL` env var controls which levels reach the file, independently of `LOG_LEVEL`.

```typescript
import { writeLogLine } from "./fileLogger";

/**
 * Format an ISO 8601 timestamp (UTC) for log lines.
 * Example: "2026-06-24T14:30:01Z"
 */
function timestampISO(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

// File-specific level filter (from LOG_FILE_LEVEL env var)
const FILE_LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0, info: 1, warn: 2, error: 3,
};

function fileShouldLog(level: LogLevel): boolean {
  const raw = (process.env["LOG_FILE_LEVEL"] ?? "debug").toLowerCase();
  const env = raw as LogLevel;
  return FILE_LOG_LEVELS[level] >= (FILE_LOG_LEVELS[env] ?? 0);
}

export function log(
  level: LogLevel,
  component: string,
  kv: Record<string, unknown>,
): void {
  if (!shouldLog(level)) return;

  const ts = timestampISO();
  const line = `${ts} [${level}] ${component} ${fmt(kv)}`;

  // Console output (unchanged, but now with timestamp)
  switch (level) {
    case "error":
      console.error(line);
      break;
    case "warn":
      console.warn(line);
      break;
    case "debug":
    case "info":
    default:
      console.log(line);
      break;
  }

  // File output (new) — uses independent level filter
  if (fileShouldLog(level)) {
    writeLogLine(line);
  }
}
```

**Design rationale for calling `writeLogLine` inside `log()`:**

- Single call site means all existing log calls automatically get file output — no migration needed.
- The `logTimer` helper also benefits since it calls `log()` internally.
- No need to modify the ~40 call sites across the codebase.
- The `writeLogLine` function is a no-op (or warning) if not initialized, so startup log calls before `initFileLogger` are safe (they go to console only).

**File format:** Same as console — `ISO_TIMESTAMP [level] component key=value`. The timestamp is ISO 8601 UTC without milliseconds (e.g. `2026-06-24T14:30:01Z`). This matches the resolution of the `logTimer` durations (ms precision is in the key-value pairs).

### 3.4 Startup — `server/src/index.ts`

**Initialization sequence (early in the startup, before any routes, middleware, or `app.listen()`):**

```typescript
import { getServerConfig, getLogDir } from "./config";
import { initFileLogger } from "./fileLogger";

// ... after config is loaded ...
const logDir = getLogDir();
const resolvedDir = initFileLogger(logDir);
// The next log() call will write to the file
log("info", "startup", { logDir: resolvedDir });
```

This ensures the log file is open before any request handling begins. The first log line written to the file records where the logs are being written — a nice self-documenting property.

### 3.5 Graceful Shutdown — `server/src/index.ts`

Register signal handlers **before** `app.listen()` to avoid a race condition where a signal arrives between listen and handler registration. These must not call `log()` (would attempt to write after stream is closed). Use `console.log` directly for shutdown messages.

```typescript
import { closeFileLogger } from "./fileLogger";

process.on("SIGTERM", () => {
  closeFileLogger();
  process.exit(0);
});

process.on("SIGINT", () => {
  closeFileLogger();
  process.exit(0);
});
```

### 3.6 Testing Considerations

**Unit tests for `fileLogger.ts`** — written alongside `fileLogger.ts`, not as a separate step:

| Test | What to verify |
|------|----------------|
| `initFileLogger` creates directory | `fs.existsSync` returns true for the log dir |
| `writeLogLine` writes to correct file | File `<logDir>/server-YYYY-MM-DD.log` exists and contains the expected line |
| `writeLogLine` appends, not overwrites | Two calls produce two lines in the file |
| Daily rotation | Mock `Date` or inject `todayStr`; verify old file kept, new file created; verify rotation header line is written |
| Missing directory is created | Call `initFileLogger` with a non-existent path; verify dir created |
| Write error is caught | Make file non-writable; verify `console.warn` called; no crash |
| `closeFileLogger` flushes stream | Write a line, close, then read back; line is present |
| `closeFileLogger` is idempotent | Call twice; no crash or error |
| No-op before init | Call `writeLogLine` before `initFileLogger`; no crash, warning emitted |
| Double `initFileLogger` | Call twice; second call closes first stream and reopens; writes go to second handle |
| Empty `logDir` string | Pass `""`; falls through to XDG default |

**Unit tests for `getLogDir()` in config** — alongside Step 1:

| Test | What to verify |
|------|----------------|
| Returns XDG default when no config value | `XDG_DATA_HOME` set → `${XDG_DATA_HOME}/coverage-explorer/logs` |
| Returns XDG fallback when no `XDG_DATA_HOME` | No env var → `~/.local/share/coverage-explorer/logs` |
| Returns config value when `logDir` is set in config | Config value returned, no XDG involved |
| Callable before `ensureLoaded()` | Works the same as `getServerConfig()` — all accessors call `ensureLoaded()` |

**Integration test** (optional — deferred to a follow-up if needed): Start the server via supertest, make a few requests, then verify the log file exists and contains the expected request log lines. This is a Layer 2 (HTTP route) test.

## 4. Files Changed

| File | Change type | Description |
|------|-------------|-------------|
| `server.config.json` | Edit | Add optional `logDir` field |
| `server/src/config.ts` | Edit | Add `logDir` to `ServerConfig`, add `getLogDir()` accessor |
| `server/src/fileLogger.ts` | **New** | File writer with daily rotation, idempotent close, synchronous error handling |
| `server/src/logger.ts` | Edit | Add timestamp prefix to line format, import `writeLogLine`, add `fileShouldLog` + `LOG_FILE_LEVEL` check |
| `server/src/index.ts` | Edit | Call `initFileLogger` early in startup; register `SIGTERM`/`SIGINT` handlers **before** `app.listen()` |
| `server/tests/fileLogger.test.ts` | **New** | Unit tests for file writer (written alongside `fileLogger.ts`) |

No changes needed to:

- Query files (`queries/*.ts`) — they already call `log()` which now writes to file.
- Middleware files — `requestLogger.ts` calls `log()` which now writes to file.
- `cache.ts` — same reasoning.
- `startupSource.ts` — same reasoning.

## 5. Implementation Checklist

### Step 1 — Config: add `logDir` field

- [ ] Add `logDir?: string` to `ServerConfig` interface in `config.ts`
- [ ] Load `parsed["logDir"]` if present and assign to config object
- [ ] Add `getLogDir(): string` public accessor that returns config value or XDG default
- [ ] Add `logDir` to the example/documented fields in `server.config.json`
- [ ] Write tests for `getLogDir()`:
  - With `XDG_DATA_HOME` set, no config value → returns XDG path
  - Without `XDG_DATA_HOME`, no config value → returns `~/.local/share/...` path
  - With config value set → returns config value
  - Callable before `ensureLoaded()` (same as other accessors)
- [ ] Verify existing config tests still pass
- [ ] Commit

### Step 2 — Create `fileLogger.ts` + unit tests

- [ ] Write `initFileLogger(logDir: string): string` — create dir, compute path, open stream
- [ ] Write `writeLogLine(line: string): void` — check date, rotate if needed, write
- [ ] Write `closeFileLogger(): void` — end stream, null reference for idempotency
- [ ] Edge cases:
  - [ ] Double `initFileLogger` — reuse `closeFileLogger()`, reopen
  - [ ] Write before init — no-op, warning
  - [ ] Write error — try-catch around `write()`, `error` event on stream; log to `console.warn`
  - [ ] Empty `logDir` — delegate to XDG default
  - [ ] Rotation header line — write `<timestamp> [info] file-logger rotation new-file=server-YYYY-MM-DD.log`
- [ ] Use `fs.createWriteStream` with append mode
- [ ] Date detection: `new Date().toISOString().slice(0, 10)` → `YYYY-MM-DD`
- [ ] File path: `<logDir>/server-YYYY-MM-DD.log`
- [ ] Write full test suite covering all cases from §3.6
- [ ] Use `fs.mkdtempSync` for test isolation
- [ ] Mock `Date` or pass `todayStr` for rotation tests
- [ ] Test write error by creating a read-only directory
- [ ] Run full test suite
- [ ] Commit

### Step 3 — Integrate into `logger.ts`

- [ ] Add `timestampISO()` helper — returns `2026-06-24T14:30:01Z` format
- [ ] Prefix every line with timestamp in `log()` — affects both console and file
- [ ] Import `writeLogLine` from `./fileLogger`
- [ ] Add `fileShouldLog()` function using `LOG_FILE_LEVEL` env var (default: `"debug"`)
- [ ] Call `writeLogLine(line)` only when `fileShouldLog(level)` is true
- [ ] Verify `logTimer` still works (it calls `log()` internally)
- [ ] Run full test suite to confirm existing tests pass (updated expectations for timestamp prefix)
- [ ] Commit

### Step 4 — Startup integration in `index.ts`

- [ ] Import `getLogDir` from `./config`, `initFileLogger` from `./fileLogger`
- [ ] Call `initFileLogger(getLogDir())` early — before middleware and route registration
- [ ] Log the resolved log directory after init
- [ ] Import `closeFileLogger` and register `SIGTERM`/`SIGINT` handlers **before** `app.listen()`
- [ ] Run full test suite
- [ ] Commit

### Step 5 — Documentation

- [ ] Update `docs/BACKEND.md` with `logDir` config docs and `LOG_FILE_LEVEL` env var
- [ ] Update `docs/AGENTS.md` if any new env vars or startup behaviour is relevant
- [ ] Update `server.config.json` schema in any documentation files
- [ ] Commit

## 6. Example Output

### Terminal (console) and log file — both now include timestamps

```
2026-06-24T14:30:01Z [info] startup source=real dataset=scans_2025 dir=/home/.../scans_1781716464
2026-06-24T14:30:01Z [info] startup host=127.0.0.1 port=3001
2026-06-24T14:30:01Z [info] startup logDir=/home/user/.local/share/coverage-explorer/logs
2026-06-24T14:30:02Z [info] request method=GET path=/api/windows status=200 duration=1ms
2026-06-24T14:30:03Z [info] request method=POST path=/api/symbol-summary status=200 duration=342ms pre=24w post=null dataset=scans_2025
2026-06-24T14:30:04Z [warn] request method=GET path=/api/gap-stats status=400 duration=2ms pre=bogus post=null
2026-06-24T14:30:05Z [error] unhandled method=GET path=/api/symbol-events pre=24w post=null err="Binder Error: ..."
```

### Directory layout after midnight

```
~/.local/share/coverage-explorer/logs/
├── server-2026-06-24.log
└── server-2026-06-25.log   ← created automatically at midnight

# First line of server-2026-06-25.log:
# 2026-06-25T00:00:00Z [info] file-logger rotation new-file=server-2026-06-25.log
```

## 7. Design Decisions (Resolved)

### 7.1 Timestamps

**Decision:** Add ISO 8601 UTC timestamps (without milliseconds) to **both console and file** output. Format: `YYYY-MM-DDTHH:mm:ssZ`.

Rationale: Timestamps in the log file are essential for post-mortem debugging (the primary motivation for file logging). Having them only in the file but not the console would create two different formats — confusing. Since we're adding them, add them everywhere for consistency.

### 7.2 File log level

**Decision:** Add `LOG_FILE_LEVEL` env var (default: `"debug"`) that independently controls which levels reach the file. `LOG_LEVEL` continues to control console output only.

Rationale: Common use case — run with `LOG_LEVEL=info` (quiet terminal) but `LOG_FILE_LEVEL=debug` (verbose file for debugging). The plan's original design had a single level gate; this was an explicitly deferred feature that is now included.

### 7.3 Log file cleanup

**Decision:** No automatic cleanup. Log files accumulate indefinitely. Clean up manually or via an external logrotate daemon.

Rationale: This is a local development tool with modest log volume. Adding cleanup logic adds complexity (config, edge cases, background timer) with minimal benefit for typical use. Can be added in a follow-up as `LOG_RETENTION_DAYS` or cleanup-on-startup.

### 7.4 Zero external dependencies

**Decision:** Confirmed. Only `fs`, `path`, `os` from Node.js built-ins. No npm logging libraries.

### 7.5 Integration point

**Decision:** Single integration point inside `log()` in `logger.ts`. All existing call sites (~40) automatically get file output. No changes to queries, middleware, cache, or startup source.

### 7.6 Fail-open behavior

**Decision:** Confirmed. File write failures are captured (try-catch on `write()`, `error` event on stream) and logged to `console.warn`. Console output continues uninterrupted.
