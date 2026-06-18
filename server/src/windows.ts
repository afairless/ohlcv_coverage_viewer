import { readdirSync, existsSync } from "fs";

// ---------------------------------------------------------------------------
// Stateless directory scanner
// ---------------------------------------------------------------------------

/**
 * Scans the given directory for offset_* subdirectories and returns sorted
 * arrays of pre-scan and post-scan offset names.
 *
 * No caching — the startupSource module provides module-level constants
 * that are evaluated once and never change, and the directory listing is
 * cheap (~20 entries max).
 *
 * No default directory — callers must always pass an explicit baseDir.
 * This prevents a circular import with startupSource.ts (which itself
 * calls discoverWindows during source selection).
 */
export function discoverWindows(baseDir: string): {
	pre: string[];
	post: string[];
} {
	const pre: string[] = [];
	const post: string[] = [];

	if (!existsSync(baseDir)) return { pre, post };

	for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const name = entry.name;
		if (name.startsWith("offset_-")) {
			pre.push(name.slice("offset_-".length));
		} else if (name.startsWith("offset_")) {
			post.push(name.slice("offset_".length));
		}
	}

	// Sort by unit suffix first, then by numeric prefix.
	// E.g. offsets like "1d", "2d", "3d", "1w", "2w" — days group before weeks.
	const sortByUnitThenNum = (a: string, b: string) => {
		const unitA = a.match(/[a-z]+$/i)?.[0] ?? "";
		const unitB = b.match(/[a-z]+$/i)?.[0] ?? "";
		if (unitA !== unitB) return unitA.localeCompare(unitB);
		const numA = parseInt(a.match(/^\d+/)?.[0] ?? "0", 10);
		const numB = parseInt(b.match(/^\d+/)?.[0] ?? "0", 10);
		return numA - numB;
	};

	pre.sort(sortByUnitThenNum);
	post.sort(sortByUnitThenNum);

	return { pre, post };
}

/** @deprecated No caching anymore — kept for backward compatibility. */
export function clearWindowsCache(): void {
	/* no-op */
}
