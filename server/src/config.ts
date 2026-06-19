import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

export interface ServerConfig {
	ohlcvGapOutputDir: string;
	categoriesParquet: string;
	clientDistDir?: string;
	demoDataDir?: string;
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

	// Warn for optional path keys that don't exist on disk (e.g. demo fallback)
	for (const key of OPTIONAL_PATH_KEYS) {
		const resolvedPath = resolve(root, String(parsed[key]));
		if (!existsSync(resolvedPath)) {
			console.warn(
				`Config path "${key}" resolved to "${resolvedPath}" — not found. Will fall back to demo data if available.`,
			);
		}
	}

	_config = {
		ohlcvGapOutputDir: String(parsed["ohlcvGapOutputDir"]),
		categoriesParquet: String(parsed["categoriesParquet"]),
		clientDistDir:
			parsed["clientDistDir"] !== undefined
				? String(parsed["clientDistDir"])
				: undefined,
		demoDataDir:
			parsed["demoDataDir"] !== undefined
				? String(parsed["demoDataDir"])
				: undefined,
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
 * Resolves a pre-SymbolEvent parquet path.
 * Result: `<ohlcvGapOutputDir>/offset_-<pre>/<table>.parquet`
 */
export function prePath(pre: string, table: string): string {
	ensureLoaded();
	return resolve(
		_configBaseDir,
		_config!.ohlcvGapOutputDir,
		`offset_-${pre}`,
		`${table}.parquet`,
	);
}

/**
 * Resolves a post-SymbolEvent parquet path.
 * Result: `<ohlcvGapOutputDir>/offset_<post>/<table>.parquet`
 */
export function postPath(post: string, table: string): string {
	ensureLoaded();
	return resolve(
		_configBaseDir,
		_config!.ohlcvGapOutputDir,
		`offset_${post}`,
		`${table}.parquet`,
	);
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
 * Reloads the config from disk. Useful in tests after changing CONFIG_PATH.
 */
export function reloadConfig(): void {
	_config = null;
	ensureLoaded();
}
