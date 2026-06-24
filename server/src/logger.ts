import { writeLogLine } from "./fileLogger";

export type LogLevel = "info" | "warn" | "error" | "debug";

const LOG_LEVELS: Record<LogLevel, number> = {
	debug: 0,
	info: 1,
	warn: 2,
	error: 3,
};

const FILE_LOG_LEVELS: Record<LogLevel, number> = {
	debug: 0,
	info: 1,
	warn: 2,
	error: 3,
};

function currentLevel(): number {
	const raw = (process.env["LOG_LEVEL"] ?? "debug").toLowerCase();
	const env = raw as LogLevel;
	return LOG_LEVELS[env] ?? 0;
}

function shouldLog(level: LogLevel): boolean {
	return LOG_LEVELS[level] >= currentLevel();
}

/**
 * Format an ISO 8601 timestamp (UTC) for log lines.
 * Example: "2026-06-24T14:30:01Z"
 */
function timestampISO(): string {
	return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * Returns true if the given level should be written to the log file,
 * based on the LOG_FILE_LEVEL env var (default: "debug").
 */
function fileShouldLog(level: LogLevel): boolean {
	const raw = (process.env["LOG_FILE_LEVEL"] ?? "debug").toLowerCase();
	const env = raw as LogLevel;
	const threshold = FILE_LOG_LEVELS[env] ?? 0;
	return FILE_LOG_LEVELS[level] >= threshold;
}

/**
 * Format key=value pairs into a space-separated string.
 * Values are quoted only when they contain spaces or special characters.
 */
function fmt(kv: Record<string, unknown>): string {
	return Object.entries(kv)
		.map(([k, v]) => {
			const s = v === null ? "null" : v === undefined ? "" : String(v);
			return /[\s"\\=]/.test(s) ? `${k}="${s}"` : `${k}=${s}`;
		})
		.join(" ");
}

/**
 * Log at the given level with a component tag and key=value pairs.
 *
 * Examples:
 *   log("info", "startup", { source: "real", dataset: "scans_2025" })
 *   -> "[info] startup source=real dataset=scans_2025"
 *
 *   log("error", "query", { fn: "queryGapStats", file: "/path/to/x.parquet", err: "file not found" })
 *   -> "[error] query fn=queryGapStats file=/path/to/x.parquet err="file not found""
 */
export function log(
	level: LogLevel,
	component: string,
	kv: Record<string, unknown>,
): void {
	if (!shouldLog(level)) return;

	const line = `${timestampISO()} [${level}] ${component} ${fmt(kv)}`;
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

	if (fileShouldLog(level)) {
		writeLogLine(line);
	}
}

/**
 * Convenience for logging a duration in milliseconds.
 * Returns a timed handler that you call after the operation completes.
 *
 * Usage:
 *   const done = logTimer("info", "query", { fn: "querySymbolSummary" })
 *   const result = await runQuery()
 *   done({ rows: result.length })
 *
 * Output: "[info] query fn=querySymbolSummary duration=342ms rows=7167"
 */
export function logTimer(
	level: LogLevel,
	component: string,
	kv: Record<string, unknown>,
): (extra?: Record<string, unknown>) => void {
	if (!shouldLog(level)) return () => {};
	const start = Date.now();
	return (extra?: Record<string, unknown>) => {
		const elapsed = Date.now() - start;
		log(level, component, { ...kv, ...extra, duration: `${elapsed}ms` });
	};
}
