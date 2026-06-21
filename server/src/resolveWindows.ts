import { resolveDir } from "./startupSource";
import { discoverWindows } from "./windows";

/**
 * Resolve windows for the given dataset, or fall back to the first
 * available dataset when no dataset is specified.
 *
 * Mirrors the `prePath`/`postPath` pattern in `db.ts` where directory
 * resolution is centralized in a single function rather than duplicated
 * at each call site.
 */
export function resolveWindows(dataset?: string): {
	pre: string[];
	post: string[];
} {
	const dir = resolveDir(dataset);
	if (!dir) return { pre: [], post: [] };
	return discoverWindows(dir);
}