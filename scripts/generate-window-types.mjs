// @ts-check
/**
 * Build-time type generation script for flexible window types.
 *
 * Scans the ohlcvGapOutputDir for offset_* subdirectories, classifies them as
 * pre-scan (offset_-{name}) or post-scan (offset_{name}), and writes a
 * TypeScript file (shared/windows.generated.ts) with:
 *   - PRE_OFFSETS  — readonly array of pre-scan offset names
 *   - POST_OFFSETS — readonly array of post-scan offset names
 *   - PreOffset    — union type derived from PRE_OFFSETS
 *   - PostOffset   — union type derived from POST_OFFSETS
 *
 * Invoked before dev/build/test via package.json scripts.
 */

import { readFileSync, readdirSync, existsSync, writeFileSync, statSync } from "fs";
import { resolve, dirname, basename } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ---------------------------------------------------------------------------
// Project root discovery (mirrors config.ts logic)
// ---------------------------------------------------------------------------

/** @param {string} startDir */
function findProjectRoot(startDir) {
	let current = startDir;
	const MAX_UP = 20;
	for (let i = 0; i < MAX_UP; i++) {
		if (
			existsSync(resolve(current, "package.json")) &&
			existsSync(resolve(current, "server.config.json"))
		) {
			return current;
		}
		const parent = dirname(current);
		if (parent === current) break;
		current = parent;
	}
	throw new Error(
		`Could not find project root (package.json + server.config.json) walking up from ${startDir}`,
	);
}

// ---------------------------------------------------------------------------
// Comment stripping (JSONC format)
// ---------------------------------------------------------------------------

/** @param {string} raw */
function stripJsoncComments(raw) {
	let result = "";
	let i = 0;
	const len = raw.length;

	while (i < len) {
		const ch = raw[i];
		const next = i + 1 < len ? raw[i + 1] : "";

		if (ch === "/" && next === "/") {
			i += 2;
			while (i < len && raw[i] !== "\n") i++;
			continue;
		}

		if (ch === "/" && next === "*") {
			i += 2;
			while (i < len - 1 && !(raw[i] === "*" && raw[i + 1] === "/")) i++;
			i += 2;
			continue;
		}

		result += ch;
		i++;
	}

	return result;
}

// ---------------------------------------------------------------------------
// Load config
// ---------------------------------------------------------------------------

/** @param {string} root */
function getConfigPath(root) {
	const envPath = process.env["CONFIG_PATH"];
	if (envPath) return envPath.trim();
	return resolve(root, "server.config.json");
}

/** @param {string} root */
function loadConfig(root) {
	const configPath = getConfigPath(root);
	const raw = readFileSync(configPath, "utf-8");
	const cleaned = stripJsoncComments(raw);
	try {
		return JSON.parse(cleaned);
	} catch (err) {
		throw new Error(
			`Failed to parse config file "${configPath}": ` +
				(err instanceof Error ? err.message : String(err)),
		);
	}
}

// ---------------------------------------------------------------------------
// Scan directory for offset_* subdirectories
// ---------------------------------------------------------------------------

/** @param {string} outputDir */
function scanWindows(outputDir) {
	/** @type {string[]} */
	const pre = [];
	/** @type {string[]} */
	const post = [];

	if (!existsSync(outputDir)) {
		return { pre, post };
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

	/** @param {string} a @param {string} b */
	const sortByNum = (a, b) => {
		const numA = parseInt(a.match(/^\d+/)?.[0] ?? "0", 10);
		const numB = parseInt(b.match(/^\d+/)?.[0] ?? "0", 10);
		if (numA !== numB) return numA - numB;
		return a.localeCompare(b);
	};

	pre.sort(sortByNum);
	post.sort(sortByNum);

	return { pre, post };
}

/**
 * Returns true if `dir` directly contains at least one subdirectory whose
 * name starts with "offset_". Mirrors config.ts's containsOffsetDir().
 * @param {string} dir
 */
function containsOffsetDir(dir) {
	for (const child of readdirSync(dir, { withFileTypes: true })) {
		if (child.isDirectory() && child.name.startsWith("offset_")) {
			return true;
		}
	}
	return false;
}

/**
 * Expands one ohlcvGapOutputDir entry into the dataset directories it
 * represents — mirrors expandDatasetEntry() in server/src/config.ts.
 *
 * Auto-detect: if the entry directly contains offset_* subdirectories it is
 * a scan directory (single dataset). Otherwise it is a parent: each immediate
 * subdirectory directly containing offset_* is a dataset (one level only).
 * The union is then scanned for windows.
 *
 * Entries that don't exist on disk, or resolve to a regular file, are skipped
 * with a warning (keeps a config typo from crashing readdir with ENOTDIR).
 * @param {string} root
 * @param {string} entry
 * @returns {string[]} resolved dataset directory paths
 */
function expandDatasetEntry(root, entry) {
	const resolved = resolve(root, entry);
	if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
		console.warn(
			`Config path "ohlcvGapOutputDir" entry "${entry}" resolved to "${resolved}" — not found on disk, or is a file. Will skip.`,
		);
		return [];
	}

	if (containsOffsetDir(resolved)) {
		return [resolved];
	}

	/** @type {string[]} */
	const result = [];
	for (const child of readdirSync(resolved, { withFileTypes: true })) {
		if (!child.isDirectory()) continue;
		const childPath = resolve(resolved, child.name);
		if (containsOffsetDir(childPath)) {
			result.push(childPath);
		}
	}
	result.sort((a, b) => basename(a).localeCompare(basename(b)));
	return result;
}

// ---------------------------------------------------------------------------
// Generate TypeScript file content
// ---------------------------------------------------------------------------

/** @param {{ pre: string[], post: string[] }} windows */
function generateTypes({ pre, post }) {
	/** @param {string} o */
	const quote = (o) => JSON.stringify(o);
	const preQuoted = pre.map(quote);
	const postQuoted = post.map(quote);

	return `// Auto-generated by scripts/generate-window-types.mjs.
// Do not edit by hand.

export const PRE_OFFSETS = [${preQuoted.join(", ")}] as const;
export const POST_OFFSETS = [${postQuoted.join(", ")}] as const;

export type PreOffset = (typeof PRE_OFFSETS)[number];
export type PostOffset = (typeof POST_OFFSETS)[number];
`;
}

// ---------------------------------------------------------------------------
// Union helper
// ---------------------------------------------------------------------------

/**
 * @param {{ pre: string[], post: string[] }} a
 * @param {{ pre: string[], post: string[] }} b
 */
function unionWindows(a, b) {
	const pre = [...new Set([...a.pre, ...b.pre])];
	const post = [...new Set([...a.post, ...b.post])];

	/** @param {string} a @param {string} b */
	const sortByNum = (a, b) => {
		const numA = parseInt(a.match(/^\d+/)?.[0] ?? "0", 10);
		const numB = parseInt(b.match(/^\d+/)?.[0] ?? "0", 10);
		if (numA !== numB) return numA - numB;
		return a.localeCompare(b);
	};

	pre.sort(sortByNum);
	post.sort(sortByNum);

	return { pre, post };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
	const root = findProjectRoot(__dirname);
	const config = loadConfig(root);

	// Normalize ohlcvGapOutputDir to array
	const realDirs = Array.isArray(config.ohlcvGapOutputDir)
		? config.ohlcvGapOutputDir
		: [config.ohlcvGapOutputDir];

	// Expand each entry (scan dir vs parent) to dataset directories, then
	// scan them all and union their windows.
	/** @type {{ pre: string[], post: string[] }} */
	let windows = { pre: [], post: [] };
	for (const dir of realDirs) {
		for (const datasetDir of expandDatasetEntry(root, dir)) {
			windows = unionWindows(windows, scanWindows(datasetDir));
		}
	}

	// Also scan demo data and union it in
	const demoDir = config.demoDataDir
		? resolve(root, config.demoDataDir)
		: resolve(root, "demo-data");
	const demoWindows = scanWindows(demoDir);
	windows = unionWindows(windows, demoWindows);

	const content = generateTypes(windows);

	const outPath = resolve(root, "shared", "windows.generated.ts");
	writeFileSync(outPath, content, "utf-8");
	console.log(`Generated ${outPath}`);
}

main();
