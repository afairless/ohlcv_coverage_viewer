import { readdirSync, existsSync } from "fs";
import { resolve } from "path";
import { getServerConfig, getConfigBaseDir } from "./config";

// ---------------------------------------------------------------------------
// Cached runtime discovery
// ---------------------------------------------------------------------------

let _runtimeWindows: { pre: string[]; post: string[] } | null = null;

/**
 * Scans the configured ohlcvGapOutputDir for offset_* subdirectories and
 * returns sorted arrays of pre-scan and post-scan offset names.
 *
 * Results are cached after the first call. Call `clearWindowsCache()` to
 * reset (mainly for tests that switch config fixtures).
 */
export function discoverWindows(): { pre: string[]; post: string[] } {
	if (_runtimeWindows) return _runtimeWindows;

	const config = getServerConfig();
	const baseDir = getConfigBaseDir();
	const outputDir = resolve(baseDir, config.ohlcvGapOutputDir);

	const pre: string[] = [];
	const post: string[] = [];

	if (!existsSync(outputDir)) {
		_runtimeWindows = { pre, post };
		return _runtimeWindows;
	}

	for (const entry of readdirSync(outputDir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const name = entry.name;
		if (name.startsWith("offset_-")) {
			pre.push(name.slice("offset_-".length));
		} else if (name.startsWith("offset_")) {
			post.push(name.slice("offset_".length));
		}
	}

	// Sort numerically by leading digits: "1" < "2" < "12" < "24"
	const sortByNum = (a: string, b: string) => {
		const numA = parseInt(a.match(/^\d+/)?.[0] ?? "0", 10);
		const numB = parseInt(b.match(/^\d+/)?.[0] ?? "0", 10);
		if (numA !== numB) return numA - numB;
		return a.localeCompare(b);
	};

	pre.sort(sortByNum);
	post.sort(sortByNum);

	_runtimeWindows = { pre, post };
	return _runtimeWindows;
}

/**
 * Clears the cached window discovery result. Used in tests after switching
 * config to a different fixture.
 */
export function clearWindowsCache(): void {
	_runtimeWindows = null;
}