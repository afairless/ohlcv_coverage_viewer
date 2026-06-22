import { discoverWindows } from "./windows";
import {
	getConfigBaseDir,
	getServerConfig,
	getDatasetPaths,
	getDatasetDir,
} from "./config";
import { resolve } from "path";
import { log } from "./logger";

// ---------------------------------------------------------------------------
// Internal state — mutable for test reload support
// ---------------------------------------------------------------------------

let _activeSource: "real" | "demo" | "none" = "none";
let _activeDir: string | null = null;

function compute(): void {
	const root = getConfigBaseDir();
	const datasets = getDatasetPaths();

	// Check all configured datasets for windows; first available becomes activeDir
	for (const ds of datasets) {
		const windows = discoverWindows(ds.path);
		if (windows.pre.length > 0 || windows.post.length > 0) {
			_activeSource = "real";
			_activeDir = ds.path;
			log("info", "startup", { source: "real", dataset: ds.name, dir: ds.path });
			return;
		}
	}

	// Collision detection: if any real dataset has base name "demo-data",
	// skip the synthetic demo dataset to avoid ambiguity.
	const hasDemoNameCollision = datasets.some(d => d.name === "demo-data");
	if (hasDemoNameCollision) {
		console.warn(
			'Dataset name "demo-data" conflicts with synthetic demo dataset — skipping demo fallback.',
		);
	} else {
		const cfg = getServerConfig();
		const demoDir = resolve(root, cfg.demoDataDir ?? "demo-data");
		const demoWindows = discoverWindows(demoDir);
		if (demoWindows.pre.length > 0 || demoWindows.post.length > 0) {
			_activeSource = "demo";
			_activeDir = demoDir;
			log("info", "startup", { source: "demo", dir: demoDir });
			return;
		}
	}

	_activeSource = "none";
	_activeDir = null;
	log("warn", "startup", { source: "none", note: "No data source available" });
}

// Evaluate once at import time
compute();

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * The active data source, determined at server startup.
 *
 * - `"real"`: Real pipeline data exists in `ohlcvGapOutputDir`
 * - `"demo"`: No real data, but demo data exists in `demoDataDir`
 * - `"none"`: No data source available
 */
export function getActiveSource(): "real" | "demo" | "none" {
	return _activeSource;
}

function getActiveDir(): string | null {
	return _activeDir;
}

/**
 * Resolve a directory for the given dataset, or fall back to the
 * first available dataset's directory when no dataset is specified.
 *
 * This is the only public way to get a data directory. Call sites
 * that need dataset-aware resolution must pass the dataset name;
 * call sites that want the legacy "first dataset" fallback simply
 * omit the argument.
 */
export function resolveDir(dataset?: string): string | null {
	if (dataset) return getDatasetDir(dataset);
	return getActiveDir();
}

/**
 * Re-evaluates the active source and directory.
 * Used by tests after changing CONFIG_PATH.
 */
export function reloadStartupSource(): void {
	compute();
}

// ---------------------------------------------------------------------------
// Legacy const exports (evaluated at import time — kept for backward compat)
// ---------------------------------------------------------------------------

/** @deprecated Use getActiveSource() instead. This const is frozen at import time and does not reflect config reloads. */
export const activeSource: "real" | "demo" | "none" = _activeSource;

/** @deprecated Use getActiveDir() instead. This const is frozen at import time and does not reflect config reloads. */
export const activeDir: string | null = _activeDir;
