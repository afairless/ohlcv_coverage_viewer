import { appendFileSync, mkdirSync, existsSync } from "fs";
import { resolve as resolvePath } from "path";

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let _logDir: string = "";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function todayStr(): string {
	return new Date().toISOString().slice(0, 10);
}

function timestampISO(): string {
	return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function logFilePath(dir: string, day: string): string {
	return resolvePath(dir, `server-${day}.log`);
}

// ---------------------------------------------------------------------------
// Track the last written day for rotation detection
// ---------------------------------------------------------------------------

let _lastDay: string = "";
let _initialized: boolean = false;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Initialize the file logger: create directory, compute today's log path.
 * Must be called once at server startup.
 * Safe to call multiple times — reinitializes with new directory.
 * Returns the resolved log directory path.
 */
export function initFileLogger(logDir: string): string {
	const resolvedDir = resolvePath(logDir);

	if (!existsSync(resolvedDir)) {
		mkdirSync(resolvedDir, { recursive: true });
	}

	_logDir = resolvedDir;
	_initialized = true;
	_lastDay = ""; // Force first write to create a new file

	return resolvedDir;
}

/**
 * Append a single log line to today's file.
 * If today's date has changed since the last write, rotates the file
 * (writes a rotation header and opens the new day's file).
 * Safe to call before initFileLogger (no-op, logs a warning).
 */
export function writeLogLine(line: string): void {
	if (!_initialized) {
		const ts = timestampISO();
		console.warn(
			`${ts} [warn] file-logger write-before-init: call initFileLogger first`,
		);
		return;
	}

	const currentDay = todayStr();
	const filePath = logFilePath(_logDir, currentDay);

	if (currentDay !== _lastDay) {
		// Rotation: write header line to the new file
		const ts = timestampISO();
		const header = `${ts} [info] file-logger rotation new-file=server-${currentDay}.log`;
		try {
			appendFileSync(filePath, `${header}\n`, "utf-8");
		} catch (err: unknown) {
			const msg = err instanceof Error ? err.message : String(err);
			console.warn(
				`${ts} [warn] file-logger write-error error=${msg}`,
			);
		}
		_lastDay = currentDay;
	}

	try {
		appendFileSync(filePath, `${line}\n`, "utf-8");
	} catch (err: unknown) {
		const msg = err instanceof Error ? err.message : String(err);
		console.warn(
			`${timestampISO()} [warn] file-logger write-error error=${msg}`,
		);
	}
}

/**
 * No-op for backward compatibility. Data is flushed synchronously
 * on every writeLogLine call, so there is nothing to flush on close.
 * Idempotent — safe to call multiple times.
 */
export function closeFileLogger(): void {
	_initialized = false;
}