import { readFileSync, existsSync, readdirSync, statSync } from "fs";
import { resolve, dirname, basename } from "path";
import { homedir } from "os";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

export interface ServerConfig {
	ohlcvGapOutputDir: string | string[];
	categoriesParquet: string;
	clientDistDir?: string;
	demoDataDir?: string;
	logDir?: string;
	host: string;
	port: number;
}

const REQUIRED_KEYS: (keyof ServerConfig)[] = [
	"ohlcvGapOutputDir",
	"categoriesParquet",
	"host",
	"port",
];

const OPTIONAL_PATH_KEYS: (keyof ServerConfig)[] = [
	"ohlcvGapOutputDir",
	"categoriesParquet",
];

// ---------------------------------------------------------------------------
// Marker-file project root discovery
// ---------------------------------------------------------------------------

function findProjectRoot(startDir: string): string {
	let current = dirname(startDir); // start from parent – startDir itself is not the root

	// Safety limit to avoid infinite loop
	const MAX_UP = 20;
	for (let i = 0; i < MAX_UP; i++) {
		// Look for both package.json AND server.config.json to distinguish
		// the workspace root from nested server/package.json.
		if (
			existsSync(resolve(current, "package.json")) &&
			existsSync(resolve(current, "server.config.json"))
		) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) break; // filesystem root
		current = parent;
	}

	throw new Error(
		`Could not find project root (package.json + server.config.json) walking up from ${startDir}`,
	);
}

// ---------------------------------------------------------------------------
// Comment stripping (JSONC format)
// ---------------------------------------------------------------------------

function stripJsoncComments(raw: string): string {
	// Remove single-line comments (// … \n)
	// Keep \n so line numbers in parse errors are roughly preserved.
	let result = "";
	let i = 0;
	const len = raw.length;

	while (i < len) {
		const ch = raw[i];
		const next = i + 1 < len ? raw[i + 1] : "";

		if (ch === "/" && next === "/") {
			// Skip to end of line
			i += 2;
			while (i < len && raw[i] !== "\n") i++;
			continue;
		}

		if (ch === "/" && next === "*") {
			// Skip block comment
			i += 2;
			while (i < len - 1 && !(raw[i] === "*" && raw[i + 1] === "/")) i++;
			i += 2; // skip */
			continue;
		}

		result += ch;
		i++;
	}

	return result;
}

// ---------------------------------------------------------------------------
// Load & validate
// ---------------------------------------------------------------------------

let _config: ServerConfig | null = null;
let _configBaseDir: string = "";

// Normalized dataset paths — resolved, validated, deduplicated
let _datasetPaths: { name: string; path: string }[] = [];

function getConfigFilePath(): string {
	const envPath = process.env["CONFIG_PATH"];
	if (envPath) {
		return envPath.trim();
	}

	const root = findProjectRoot(__dirname);
	return resolve(root, "server.config.json");
}

function loadConfig(): void {
	const configPath = getConfigFilePath();

	let raw: string;
	try {
		raw = readFileSync(configPath, "utf-8");
	} catch (err: unknown) {
		throw new Error(
			`Failed to read config file at "${configPath}": ` +
				(err instanceof Error ? err.message : String(err)),
		);
	}

	const cleaned = stripJsoncComments(raw);
	let parsed: Record<string, unknown>;
	try {
		parsed = JSON.parse(cleaned);
	} catch (err: unknown) {
		throw new Error(
			`Failed to parse config file "${configPath}": ` +
				(err instanceof Error ? err.message : String(err)),
		);
	}

	// Validate required keys
	for (const key of REQUIRED_KEYS) {
		const val = parsed[key];
		if (val === undefined || val === null || val === "") {
			throw new Error(
				`Config file "${configPath}" is missing required key "${key}" or it is empty.`,
			);
		}
	}

	// Resolve project root for path resolution
	const root = findProjectRoot(__dirname);

	// Normalize ohlcvGapOutputDir to string array and validate
	const rawDirs: string[] = Array.isArray(parsed["ohlcvGapOutputDir"])
		? (parsed["ohlcvGapOutputDir"] as string[])
		: [String(parsed["ohlcvGapOutputDir"])];

	const expanded: { name: string; path: string }[] = [];
	for (const dir of rawDirs) {
		expanded.push(...expandDatasetEntry(root, dir));
	}

	// Dedupe by base name across the concatenated expansion results.
	const seenNames = new Set<string>();
	const validatedPaths: { name: string; path: string }[] = [];
	for (const ds of expanded) {
		if (seenNames.has(ds.name)) {
			console.warn(
				`Duplicate dataset name "${ds.name}" from path "${ds.path}" — skipping.`,
			);
			continue;
		}
		seenNames.add(ds.name);
		validatedPaths.push(ds);
	}

	_datasetPaths = validatedPaths;

	// Warn for other optional path keys that don't exist on disk
	for (const key of OPTIONAL_PATH_KEYS) {
		if (key === "ohlcvGapOutputDir") continue; // already handled above
		const resolvedPath = resolve(root, String(parsed[key]));
		if (!existsSync(resolvedPath)) {
			console.warn(
				`Config path "${key}" resolved to "${resolvedPath}" — not found. Will fall back to demo data if available.`,
			);
		}
	}

	_config = {
		ohlcvGapOutputDir: parsed["ohlcvGapOutputDir"] as string | string[],
		categoriesParquet: String(parsed["categoriesParquet"]),
		clientDistDir:
			parsed["clientDistDir"] !== undefined
				? String(parsed["clientDistDir"])
				: undefined,
		demoDataDir:
			parsed["demoDataDir"] !== undefined
				? String(parsed["demoDataDir"])
				: undefined,
		logDir:
			parsed["logDir"] !== undefined ? String(parsed["logDir"]) : undefined,
		host: String(parsed["host"]),
		port: Number(parsed["port"]),
	};

	_configBaseDir = root;
}

function ensureLoaded(): void {
	if (!_config) {
		loadConfig();
	}
}

// ---------------------------------------------------------------------------
// Dataset discovery
// ---------------------------------------------------------------------------

/**
 * Expands a single `ohlcvGapOutputDir` config entry into dataset directories.
 *
 * Auto-detect: if the entry itself directly contains `offset_*` subdirectories
 * it is a scan directory and becomes a single dataset (existing behavior).
 * Otherwise it is treated as a parent directory: each immediate subdirectory
 * that directly contains an `offset_*` subdirectory becomes a dataset (one
 * level only, no deeper nesting), sorted by name for deterministic ordering.
 *
 * Entries that do not exist on disk, or resolve to a regular file, are skipped
 * with a warning. The isDirectory guard prevents a `readdir` ENOTDIR crash
 * when a config typo points at a file instead of a directory.
 */
function expandDatasetEntry(
	root: string,
	entry: string,
): { name: string; path: string }[] {
	const resolvedPath = resolve(root, entry);
	if (!existsSync(resolvedPath) || !statSync(resolvedPath).isDirectory()) {
		console.warn(
			`Config path "ohlcvGapOutputDir" entry "${entry}" resolved to "${resolvedPath}" — not found on disk, or is a file. Will skip this dataset.`,
		);
		return [];
	}

	if (containsOffsetDir(resolvedPath)) {
		// Scan directory — existing single-dataset behavior.
		return [{ name: basename(resolvedPath), path: resolvedPath }];
	}

	// Parent directory — discover valid dataset children exactly one level deep.
	const result: { name: string; path: string }[] = [];
	for (const child of readdirSync(resolvedPath, { withFileTypes: true })) {
		if (!child.isDirectory()) continue;
		const childPath = resolve(resolvedPath, child.name);
		if (containsOffsetDir(childPath)) {
			result.push({ name: child.name, path: childPath });
		}
	}
	result.sort((a, b) => a.name.localeCompare(b.name));
	return result;
}

/**
 * Returns true if `dir` directly contains at least one subdirectory whose
 * name starts with "offset_".
 */
function containsOffsetDir(dir: string): boolean {
	for (const child of readdirSync(dir, { withFileTypes: true })) {
		if (child.isDirectory() && child.name.startsWith("offset_")) {
			return true;
		}
	}
	return false;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Returns the resolved project root directory (where `package.json` was found).
 * Must be called after ensureLoaded().
 */
export function getConfigBaseDir(): string {
	ensureLoaded();
	return _configBaseDir;
}

/**
 * Returns the full parsed config object.
 */
export function getServerConfig(): ServerConfig {
	ensureLoaded();
	return _config!;
}

/**
 * Returns the resolved, validated dataset paths.
 * Each entry has the directory base name and the resolved absolute path.
 * Datasets with missing directories or duplicate names are excluded.
 */
export function getDatasetPaths(): { name: string; path: string }[] {
	ensureLoaded();
	return _datasetPaths;
}

/**
 * Returns the resolved absolute path for a named dataset, or null if not found.
 */
export function getDatasetDir(name: string): string | null {
	ensureLoaded();
	const found = _datasetPaths.find((d) => d.name === name);
	return found ? found.path : null;
}

/**
 * Resolves a pre-SymbolEvent parquet path against the first configured dataset.
 * Result: `<firstDatasetDir>/offset_-<pre>/<table>.parquet`
 */
export function prePath(pre: string, table: string): string {
	ensureLoaded();
	const dir =
		_datasetPaths.length > 0
			? _datasetPaths[0].path
			: // Pre-existing fallback quirk (kept): with an array config where no
			  // dataset validated, String(array) yields "path1,path2" which
			  // resolves to a nonexistent path. Harmless in practice — callers
			  // treat missing parquet files as empty data.
			  resolve(_configBaseDir, String(_config!.ohlcvGapOutputDir));
	return resolve(dir, `offset_-${pre}`, `${table}.parquet`);
}

/**
 * Resolves a post-SymbolEvent parquet path against the first configured dataset.
 * Result: `<firstDatasetDir>/offset_<post>/<table>.parquet`
 */
export function postPath(post: string, table: string): string {
	ensureLoaded();
	const dir =
		_datasetPaths.length > 0
			? _datasetPaths[0].path
			: // Pre-existing fallback quirk (kept): see prePath() above.
			  resolve(_configBaseDir, String(_config!.ohlcvGapOutputDir));
	return resolve(dir, `offset_${post}`, `${table}.parquet`);
}

/**
 * Returns the absolute path to the industry category parquet file.
 */
export function getCategoriesParquetPath(): string {
	ensureLoaded();
	return resolve(_configBaseDir, _config!.categoriesParquet);
}

/**
 * Resolves the demo data directory path.
 * Defaults to "demo-data" (relative to project root) when not set in config.
 */
export function getDemoDataDir(): string {
	ensureLoaded();
	const demoDir = _config!.demoDataDir ?? "demo-data";
	return resolve(_configBaseDir, demoDir);
}

/**
 * Returns the configured log directory path, or the XDG default.
 * XDG default: $XDG_DATA_HOME/coverage-explorer/logs
 * Fallback: ~/.local/share/coverage-explorer/logs
 */
export function getLogDir(): string {
	ensureLoaded();
	if (_config!.logDir !== undefined) {
		return resolve(_configBaseDir, _config!.logDir);
	}
	const xdgDataHome = process.env["XDG_DATA_HOME"];
	const base = xdgDataHome
		? xdgDataHome
		: resolve(homedir(), ".local", "share");
	return resolve(base, "coverage-explorer", "logs");
}

/**
 * Reloads the config from disk. Useful in tests after changing CONFIG_PATH.
 */
export function reloadConfig(): void {
	_config = null;
	ensureLoaded();
}
