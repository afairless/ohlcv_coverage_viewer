// @ts-check
/**
 * Demo data generation script for Coverage Explorer.
 *
 * Generates synthetic parquet files in demo-data/ so the app can display
 * all features even when real upstream pipeline data is absent.
 *
 * Usage:  node scripts/generate-demo-data.mjs [--seed <number>]
 *
 * The script produces 20 offset parquet files (5 offsets × 4 tables) plus
 * one categories parquet file in demo-data/.
 *
 * See docs/research/demo-data-plan.md for full specification.
 */

import { readFileSync, existsSync, mkdirSync, statSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ===========================================================================
// Project root discovery
// ===========================================================================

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

// ===========================================================================
// Config loading
// ===========================================================================

function loadConfig(root) {
	const configPath = resolve(root, "server.config.json");
	const raw = readFileSync(configPath, "utf-8");
	return JSON.parse(raw);
}

// ===========================================================================
// Seeded PRNG (mulberry32)
// ===========================================================================

function mulberry32(seed) {
	return () => {
		seed |= 0;
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// ===========================================================================
// Constants — symbol definitions from plan §3
// ===========================================================================

const SYMBOLS = [
	{
		ticker: "f1",
		sector: "Finance and Insurance",
		subSector:
			"Securities, Commodity Contracts, and Other Financial Investments and Related Activities",
	},
	{
		ticker: "f2",
		sector: "Finance and Insurance",
		subSector:
			"Securities, Commodity Contracts, and Other Financial Investments and Related Activities",
	},
	{
		ticker: "f3",
		sector: "Finance and Insurance",
		subSector: "Credit Intermediation and Related Activities",
	},
	{
		ticker: "f4",
		sector: "Finance and Insurance",
		subSector: "Insurance Carriers and Related Activities",
	},
	{
		ticker: "h1",
		sector: "Health Care and Social Assistance",
		subSector: "Ambulatory Health Care Services",
	},
	{
		ticker: "h2",
		sector: "Health Care and Social Assistance",
		subSector: "Nursing and Residential Care Facilities",
	},
	{
		ticker: "h3",
		sector: "Health Care and Social Assistance",
		subSector: "Social Assistance",
	},
	{
		ticker: "h4",
		sector: "Health Care and Social Assistance",
		subSector: "Social Assistance",
	},
	{ ticker: "i1", sector: "Information", subSector: "Telecommunications" },
	{
		ticker: "i2",
		sector: "Information",
		subSector: "Data Processing, Hosting and Related Services",
	},
	{
		ticker: "i3",
		sector: "Information",
		subSector: "Publishing Industries (except Internet)",
	},
	{
		ticker: "i4",
		sector: "Information",
		subSector: "Motion Picture and Sound Recording Industries",
	},
	{
		ticker: "i5",
		sector: "Information",
		subSector: "Other Information Services",
	},
	{
		ticker: "t1",
		sector: "Transportation and Warehousing",
		subSector: "Air Transportation",
	},
	{
		ticker: "t2",
		sector: "Transportation and Warehousing",
		subSector: "Rail Transportation",
	},
	{
		ticker: "t3",
		sector: "Transportation and Warehousing",
		subSector: "Truck Transportation",
	},
	{
		ticker: "t4",
		sector: "Transportation and Warehousing",
		subSector: "Warehousing and Storage",
	},
	{
		ticker: "t5",
		sector: "Transportation and Warehousing",
		subSector: "Support Activities for Transportation",
	},
	{
		ticker: "m1",
		sector: "Manufacturing",
		subSector: "Computer and Electronic Product Manufacturing",
	},
	{
		ticker: "m2",
		sector: "Manufacturing",
		subSector: "Chemical Manufacturing",
	},
	{ ticker: "m3", sector: "Manufacturing", subSector: "Food Manufacturing" },
	{
		ticker: "m4",
		sector: "Manufacturing",
		subSector: "Machinery Manufacturing",
	},
	{
		ticker: "m5",
		sector: "Manufacturing",
		subSector: "Transportation Equipment Manufacturing",
	},
	{
		ticker: "m6",
		sector: "Manufacturing",
		subSector: "Beverage and Tobacco Product Manufacturing",
	},
	{
		ticker: "m7",
		sector: "Manufacturing",
		subSector: "Pharmaceutical and Medicine Manufacturing",
	},
];

// Plan §3.4 — coverage matrix
const COVERAGE_MATRIX = {
	f1: {
		scansPerYear: 12,
		coverageRate: 1.0,
		timeSpan: "full",
		gapPersonality: "none",
	},
	f2: {
		scansPerYear: 12,
		coverageRate: 0.95,
		timeSpan: "late",
		gapPersonality: "many-small",
	},
	f3: {
		scansPerYear: 4,
		coverageRate: 0.5,
		timeSpan: "full",
		gapPersonality: "medium",
	},
	f4: {
		scansPerYear: 1,
		coverageRate: 0.1,
		timeSpan: "full",
		gapPersonality: "sparse",
	},
	h1: {
		scansPerYear: 12,
		coverageRate: 0.0,
		timeSpan: "full",
		gapPersonality: "none",
	},
	h2: {
		scansPerYear: 12,
		coverageRate: 0.92,
		timeSpan: "early-end",
		gapPersonality: "many-small",
	},
	h3: {
		scansPerYear: 4,
		coverageRate: 0.6,
		timeSpan: "middle",
		gapPersonality: "medium",
	},
	h4: {
		scansPerYear: 1,
		coverageRate: 1.0,
		timeSpan: "late-short",
		gapPersonality: "none",
	},
	i1: {
		scansPerYear: 12,
		coverageRate: 0.98,
		timeSpan: "full",
		gapPersonality: "tiny",
	},
	i2: {
		scansPerYear: 12,
		coverageRate: 1.0,
		timeSpan: "full",
		gapPersonality: "none",
	},
	i3: {
		scansPerYear: 4,
		coverageRate: 0.4,
		timeSpan: "full",
		gapPersonality: "many-small",
	},
	i4: {
		scansPerYear: 4,
		coverageRate: 0.15,
		timeSpan: "late",
		gapPersonality: "sparse",
	},
	i5: {
		scansPerYear: 1,
		coverageRate: 0.0,
		timeSpan: "full",
		gapPersonality: "none",
	},
	t1: {
		scansPerYear: 12,
		coverageRate: 0.93,
		timeSpan: "start-gap",
		gapPersonality: "one-big-early",
	},
	t2: {
		scansPerYear: 12,
		coverageRate: 0.91,
		timeSpan: "end-gap",
		gapPersonality: "one-big-late",
	},
	t3: {
		scansPerYear: 4,
		coverageRate: 0.45,
		timeSpan: "both-gaps",
		gapPersonality: "medium",
	},
	t4: {
		scansPerYear: 4,
		coverageRate: 1.0,
		timeSpan: "middle",
		gapPersonality: "none",
	},
	t5: {
		scansPerYear: 1,
		coverageRate: 0.08,
		timeSpan: "full",
		gapPersonality: "sparse",
	},
	m1: {
		scansPerYear: 12,
		coverageRate: 1.0,
		timeSpan: "full",
		gapPersonality: "none",
	},
	m2: {
		scansPerYear: 12,
		coverageRate: 0.94,
		timeSpan: "full",
		gapPersonality: "tiny",
	},
	m3: {
		scansPerYear: 12,
		coverageRate: 0.55,
		timeSpan: "full",
		gapPersonality: "large-blocks",
	},
	m4: {
		scansPerYear: 4,
		coverageRate: 0.65,
		timeSpan: "late",
		gapPersonality: "medium",
	},
	m5: {
		scansPerYear: 4,
		coverageRate: 0.12,
		timeSpan: "full",
		gapPersonality: "sparse",
	},
	m6: {
		scansPerYear: 1,
		coverageRate: 1.0,
		timeSpan: "full",
		gapPersonality: "none",
	},
	m7: {
		scansPerYear: 1,
		coverageRate: 0.0,
		timeSpan: "full",
		gapPersonality: "none",
	},
};

// Plan §4.1 — offset directories
const OFFSETS = ["-24w", "-12w", "-4w", "3d", "4w"];

// Timeframe: 2024-01-01 → 2025-12-31 (~504 trading days)
const SPAN_START = new Date("2024-01-01");
const SPAN_END = new Date("2025-12-31");

// ===========================================================================
// Trading day generator (weekdays only)
// ===========================================================================

function generateTradingDays(start, end) {
	const days = [];
	const d = new Date(start);
	while (d <= end) {
		const day = d.getDay();
		if (day !== 0 && day !== 6) days.push(new Date(d));
		d.setDate(d.getDate() + 1);
	}
	return days;
}

// ===========================================================================
// Time span resolver
// ===========================================================================

function resolveTimeSpan(timeSpanType) {
	const start = new Date(SPAN_START);
	const end = new Date(SPAN_END);

	switch (timeSpanType) {
		case "full":
			return { start, end };
		case "late":
			return { start: new Date("2024-07-01"), end };
		case "early-end":
			return { start, end: new Date("2025-03-31") };
		case "middle":
			return { start: new Date("2024-07-01"), end: new Date("2025-06-30") };
		case "late-short":
			return { start: new Date("2024-07-01"), end: new Date("2025-03-31") };
		case "start-gap":
		case "end-gap":
		case "both-gaps":
			return { start, end };
		default:
			return { start, end };
	}
}

// ===========================================================================
// Symbol Event generator
// ===========================================================================

function generateScans(ticker, scansPerYear, timeSpan, allTradingDays, rng) {
	const spanDays = allTradingDays.filter(
		(d) => d >= timeSpan.start && d <= timeSpan.end,
	);
	if (spanDays.length === 0) return [];

	const totalScans = Math.max(1, Math.round(scansPerYear * 2));
	const interval = Math.max(1, Math.floor(spanDays.length / totalScans));
	const jitter = Math.max(1, Math.floor(interval * 0.2));

	const scans = [];
	const usedIndices = new Set();

	for (let i = 0; i < totalScans; i++) {
		const idealIdx = Math.min(i * interval, spanDays.length - 1);
		const jitterAmount = Math.floor(rng() * (jitter * 2 + 1)) - jitter;
		let idx = Math.max(
			0,
			Math.min(idealIdx + jitterAmount, spanDays.length - 1),
		);

		let attempts = 0;
		while (usedIndices.has(idx) && attempts < 50) {
			idx = Math.max(0, Math.min(idx + 1, spanDays.length - 1));
			attempts++;
		}
		usedIndices.add(idx);

		const endDate = spanDays[idx];
		scans.push({ ticker, endDate });
	}

	scans.sort((a, b) => a.endDate - b.endDate);
	return scans;
}

// ===========================================================================
// Canonical presence generator (Step 1 in plan §5.7)
// ===========================================================================

/**
 * Generates the canonical 2-year OHLCV presence pattern for a symbol.
 * Returns { presence: Map<dateStr, boolean>, timeSpan, scans: [] }.
 */
function generateCanonicalPresence(ticker, allTradingDays, rng) {
	const matrix = COVERAGE_MATRIX[ticker];
	if (!matrix) throw new Error(`Unknown ticker: ${ticker}`);

	const timeSpan = resolveTimeSpan(matrix.timeSpan);
	const spanDays = allTradingDays.filter(
		(d) => d >= timeSpan.start && d <= timeSpan.end,
	);

	const presence = new Map();

	// All trading days start as absent
	for (const d of allTradingDays) {
		presence.set(d.toISOString().slice(0, 10), false);
	}

	// None coverage → all absent
	if (matrix.coverageRate === 0.0) {
		const scans = generateScans(
			ticker,
			matrix.scansPerYear,
			timeSpan,
			allTradingDays,
			rng,
		);
		return { presence, timeSpan, scans };
	}

	// Complete coverage → all present
	if (matrix.coverageRate === 1.0) {
		for (const d of spanDays) {
			presence.set(d.toISOString().slice(0, 10), true);
		}
		const scans = generateScans(
			ticker,
			matrix.scansPerYear,
			timeSpan,
			allTradingDays,
			rng,
		);
		return { presence, timeSpan, scans };
	}

	// Start with all present, then remove gap blocks
	for (const d of spanDays) {
		presence.set(d.toISOString().slice(0, 10), true);
	}

	const targetPresent = Math.round(spanDays.length * matrix.coverageRate);
	const removeTarget = spanDays.length - targetPresent;

	if (removeTarget > 0) {
		const blocks = generateGapBlocks(
			matrix.gapPersonality,
			spanDays.length,
			removeTarget,
			rng,
		);
		let removedDays = 0;

		for (const block of blocks) {
			if (removedDays >= removeTarget) break;
			const blockLen = Math.min(block.length, removeTarget - removedDays);

			for (let i = 0; i < blockLen; i++) {
				const idx = block.start + i;
				if (idx < spanDays.length) {
					const key = spanDays[idx].toISOString().slice(0, 10);
					if (presence.get(key) === true) {
						presence.set(key, false);
						removedDays++;
					}
				}
			}
		}
	}

	const scans = generateScans(
		ticker,
		matrix.scansPerYear,
		timeSpan,
		allTradingDays,
		rng,
	);
	return { presence, timeSpan, scans };
}

/**
 * Generate gap blocks based on gap personality (plan §5.7).
 */
function generateGapBlocks(personality, totalDays, removeTarget, rng) {
	const blocks = [];
	if (removeTarget <= 0) return blocks;

	switch (personality) {
		case "none":
			return blocks;
		case "tiny":
			while (blocks.reduce((s, b) => s + b.length, 0) < removeTarget) {
				const len = Math.min(
					1 + Math.floor(rng() * 2),
					removeTarget - blocks.reduce((s, b) => s + b.length, 0),
				);
				blocks.push({
					start: Math.floor(rng() * (totalDays - len)),
					length: len,
				});
			}
			break;
		case "many-small":
			while (blocks.reduce((s, b) => s + b.length, 0) < removeTarget) {
				const len = Math.min(
					1 + Math.floor(rng() * 3),
					removeTarget - blocks.reduce((s, b) => s + b.length, 0),
				);
				blocks.push({
					start: Math.floor(rng() * (totalDays - len)),
					length: len,
				});
			}
			break;
		case "medium":
			while (blocks.reduce((s, b) => s + b.length, 0) < removeTarget) {
				const len = Math.min(
					3 + Math.floor(rng() * 8),
					removeTarget - blocks.reduce((s, b) => s + b.length, 0),
				);
				blocks.push({
					start: Math.floor(rng() * (totalDays - len)),
					length: len,
				});
			}
			break;
		case "large-blocks":
			while (blocks.reduce((s, b) => s + b.length, 0) < removeTarget) {
				const len = Math.min(
					8 + Math.floor(rng() * 5),
					removeTarget - blocks.reduce((s, b) => s + b.length, 0),
				);
				blocks.push({
					start: Math.floor(rng() * (totalDays - len)),
					length: len,
				});
			}
			break;
		case "sparse": {
			// One big block (10-30 days), rest single days
			const bigLen = Math.min(10 + Math.floor(rng() * 21), removeTarget);
			blocks.push({
				start: Math.floor(rng() * (totalDays - bigLen)),
				length: bigLen,
			});
			let remaining = removeTarget - bigLen;
			while (remaining > 0) {
				const len = Math.min(1 + Math.floor(rng() * 3), remaining);
				blocks.push({
					start: Math.floor(rng() * (totalDays - len)),
					length: len,
				});
				remaining -= len;
			}
			break;
		}
		case "one-big-early": {
			// 3-week block at start (~15 trading days), then near-perfect
			const bigLen = Math.min(15, removeTarget);
			blocks.push({ start: 0, length: bigLen });
			let remaining = removeTarget - bigLen;
			while (remaining > 0) {
				const len = Math.min(1 + Math.floor(rng() * 2), remaining);
				blocks.push({
					start: 15 + Math.floor(rng() * (totalDays - 15 - len)),
					length: len,
				});
				remaining -= len;
			}
			break;
		}
		case "one-big-late": {
			// Large block at end
			const bigLen = Math.min(15, removeTarget);
			blocks.push({ start: totalDays - bigLen, length: bigLen });
			let remaining = removeTarget - bigLen;
			while (remaining > 0) {
				const len = Math.min(1 + Math.floor(rng() * 2), remaining);
				blocks.push({
					start: Math.floor(rng() * (totalDays - bigLen - len)),
					length: len,
				});
				remaining -= len;
			}
			break;
		}
		default:
			while (blocks.reduce((s, b) => s + b.length, 0) < removeTarget) {
				blocks.push({ start: Math.floor(rng() * totalDays), length: 1 });
			}
	}

	return blocks;
}

// ===========================================================================
// Offset lookback window computation
// ===========================================================================

/**
 * Compute which trading days fall inside all lookback windows for a given offset.
 * Each Symbol Event produces a window, and all windows' days are unioned.
 */
function computeExpectedDays(scans, offsetStr, allTradingDays) {
	const daySet = new Set();
	const isPre = offsetStr.startsWith("-");
	const num = parseInt(offsetStr.match(/^-?(\d+)/)?.[1] ?? "0", 10);
	const unit = offsetStr.match(/[a-z]+$/i)?.[0] ?? "w";

	for (const scan of scans) {
		const endDate = scan.endDate;
		let windowStart, windowEnd;

		if (isPre) {
			// Pre-SymbolEvent: lookback before end_date
			windowEnd = new Date(endDate);
			windowStart = subtractDuration(endDate, num, unit);
		} else {
			// Post-SymbolEvent: look forward from end_date
			windowStart = new Date(endDate);
			windowEnd = addDuration(endDate, num, unit);
		}

		for (const d of allTradingDays) {
			if (d >= windowStart && d <= windowEnd) {
				daySet.add(d.toISOString().slice(0, 10));
			}
		}
	}

	return daySet;
}

function subtractDuration(date, num, unit) {
	const d = new Date(date);
	switch (unit) {
		case "d":
			d.setDate(d.getDate() - num);
			break;
		case "w":
			d.setDate(d.getDate() - num * 7);
			break;
		case "m":
			d.setMonth(d.getMonth() - num);
			break;
	}
	return d;
}

function addDuration(date, num, unit) {
	const d = new Date(date);
	switch (unit) {
		case "d":
			d.setDate(d.getDate() + num);
			break;
		case "w":
			d.setDate(d.getDate() + num * 7);
			break;
		case "m":
			d.setMonth(d.getMonth() + num);
			break;
	}
	return d;
}

// ===========================================================================
// DuckDB parquet writer
// ===========================================================================

/**
 * Format a value for SQL insertion.
 * Returns a SQL-safe literal string.
 */
function sqlLiteral(type, value) {
	if (value === null || value === undefined) return "NULL";
	switch (type) {
		case "DATE":
			return `'${String(value)}'::DATE`;
		case "VARCHAR":
			// Escape single quotes
			return `'${String(value).replace(/'/g, "''")}'`;
		case "INTEGER":
			return String(Number(value));
		case "DOUBLE":
			return String(Number(value));
		case "BOOLEAN":
			return value ? "true" : "false";
		default:
			return `'${String(value)}'`;
	}
}

async function writeParquet(duckdb, path, schema, rows) {
	const conn = await duckdb.connect();
	try {
		const colDefs = schema
			.map(([name, type]) => `"${name}" ${type}`)
			.join(", ");
		await conn.run(`CREATE OR REPLACE TABLE tmp (${colDefs})`);

		if (rows.length > 0) {
			// Use batch INSERT for efficiency (avoids per-row appender complexity)
			const batchSize = 500;
			for (let i = 0; i < rows.length; i += batchSize) {
				const batch = rows.slice(i, i + batchSize);
				const values = batch
					.map((row) => {
						const vals = schema
							.map(([name, type]) => sqlLiteral(type, row[name]))
							.join(", ");
						return `(${vals})`;
					})
					.join(", ");
				await conn.run(`INSERT INTO tmp VALUES ${values}`);
			}
		}

		await conn.run(`COPY tmp TO '${path}' (FORMAT PARQUET)`);
		await conn.run("DROP TABLE tmp");
	} finally {
		conn.closeSync();
	}
}

function validateFile(path) {
	if (!existsSync(path)) {
		throw new Error(`File not found after write: ${path}`);
	}
	const size = statSync(path).size;
	if (size === 0) {
		throw new Error(`File is empty: ${path}`);
	}
	const kb = (size / 1024).toFixed(1);
	console.log(`  ✓ ${path} (${kb} KB)`);
	return { path, size };
}

// ===========================================================================
// CLI args
// ===========================================================================

function parseArgs() {
	const args = process.argv.slice(2);
	let seed = 42;
	for (let i = 0; i < args.length; i++) {
		if (args[i] === "--seed" && i + 1 < args.length) {
			seed = parseInt(args[i + 1], 10);
			if (isNaN(seed)) {
				seed = 42;
			}
			i++;
		}
	}
	return { seed };
}

// ===========================================================================
// Main
// ===========================================================================

async function main() {
	const { seed } = parseArgs();
	const rng = mulberry32(seed);
	const root = findProjectRoot(__dirname);
	const config = loadConfig(root);
	const demoDir = config.demoDataDir
		? resolve(root, config.demoDataDir)
		: resolve(root, "demo-data");

	console.log(`Demo data generator (seed=${seed})`);
	console.log(`Output: ${demoDir}\n`);

	const allTradingDays = generateTradingDays(SPAN_START, SPAN_END);
	console.log(`Trading days: ${allTradingDays.length}\n`);

	// Create output directory
	mkdirSync(demoDir, { recursive: true });

	// STEP 1: Generate canonical presence and scans for all symbols
	console.log("=== Generating canonical presence ===");
	const canonicalMap = {}; // ticker → { presence, timeSpan, scans }
	const scanMap = {}; // ticker → scan[]

	for (const sym of SYMBOLS) {
		const result = generateCanonicalPresence(sym.ticker, allTradingDays, rng);
		canonicalMap[sym.ticker] = result;
		scanMap[sym.ticker] = result.scans;

		const spanDays = allTradingDays.filter(
			(d) => d >= result.timeSpan.start && d <= result.timeSpan.end,
		);
		let present = 0;
		for (const d of spanDays) {
			if (result.presence.get(d.toISOString().slice(0, 10))) present++;
		}
		const rate =
			spanDays.length > 0 ? (present / spanDays.length).toFixed(4) : "0.0000";
		const matrix = COVERAGE_MATRIX[sym.ticker];
		console.log(
			`  ${sym.ticker}: target=${matrix.coverageRate.toFixed(2)}, actual=${rate}, ` +
				`span=${spanDays.length}d, present=${present}, scans=${result.scans.length}`,
		);
	}

	// Create offset directories
	for (const offset of OFFSETS) {
		const offsetDir = offset.startsWith("-")
			? resolve(demoDir, `offset_${offset}`)
			: resolve(demoDir, `offset_${offset}`);
		mkdirSync(offsetDir, { recursive: true });
	}

	// Initialize DuckDB
	const { DuckDBInstance } = await import("@duckdb/node-api");
	const db = await DuckDBInstance.create(":memory:");

	// STEP 2: For each offset, subsample all symbols and write parquet files
	console.log("\n=== Generating offset parquet files ===");

	for (const offset of OFFSETS) {
		const offsetDir = offset.startsWith("-")
			? resolve(demoDir, `offset_${offset}`)
			: resolve(demoDir, `offset_${offset}`);
		console.log(`\nOffset: ${offset}`);

		// Collect per-symbol data for this offset
		const summaryRows = [];
		const presenceByDateRows = [];
		const scanRows = [];
		const outsideWindowRows = [];

		for (const sym of SYMBOLS) {
			const canonical = canonicalMap[sym.ticker];
			const scans = scanMap[sym.ticker];

			// Skip symbols with no scans in this append
			if (scans.length === 0) continue;

			// Compute expected days for this offset
			const expectedDays = computeExpectedDays(scans, offset, allTradingDays);
			const expectedSorted = [...expectedDays].sort();
			const totalDates = expectedSorted.length;

			// Compute presence-by-date rows
			let datesPresent = 0;
			const perScanCounts = new Map(); // scan end_date → stats

			for (const scan of scans) {
				const scanKey = scan.endDate.toISOString().slice(0, 10);
				perScanCounts.set(scanKey, { total: 0, present: 0 });
			}

			for (const dateStr of expectedSorted) {
				const ohlcvPresent = canonical.presence.get(dateStr) ?? false;
				if (ohlcvPresent) datesPresent++;

				presenceByDateRows.push({
					symbol: sym.ticker,
					date: dateStr,
					ohlcv_present: ohlcvPresent,
					download_error: false,
					end_date: null,
				});

				// Also count per-Symbol Event
				for (const scan of scans) {
					const scanKey = scan.endDate.toISOString().slice(0, 10);
					const windowStart = subtractDuration(
						scan.endDate,
						parseInt(offset.match(/^-?(\d+)/)?.[1] ?? "0", 10),
						offset.match(/[a-z]+$/i)?.[0] ?? "w",
					);
					const windowEnd = addDuration(
						scan.endDate,
						parseInt(offset.match(/^-?(\d+)/)?.[1] ?? "0", 10),
						offset.match(/[a-z]+$/i)?.[0] ?? "w",
					);
					if (
						dateStr >= windowStart.toISOString().slice(0, 10) &&
						dateStr <= windowEnd.toISOString().slice(0, 10)
					) {
						const stats = perScanCounts.get(scanKey);
						if (stats) {
							stats.total++;
							if (ohlcvPresent) stats.present++;
						}
					}
				}
			}

			// Summary row
			summaryRows.push({
				symbol: sym.ticker,
				count: totalDates,
				sum: datesPresent,
				prop: totalDates > 0 ? datesPresent / totalDates : 0,
				all_ohlcv_dates_present: totalDates > 0 && datesPresent === totalDates,
			});

			// Scan interval rows (per scan)
			for (const scan of scans) {
				const scanKey = scan.endDate.toISOString().slice(0, 10);
				const stats = perScanCounts.get(scanKey) ?? { total: 0, present: 0 };
				scanRows.push({
					symbol: sym.ticker,
					end_date: scanKey,
					total_dates: stats.total,
					total_dates_ohlcv_present: stats.present,
					all_ohlcv_dates_present:
						stats.total > 0 && stats.present === stats.total,
				});
			}

			// Outside-window dates (only for t1 and t5)
			if (sym.ticker === "t1" || sym.ticker === "t5") {
				// All canonical present dates that are NOT in the expected set
				for (const d of allTradingDays) {
					const key = d.toISOString().slice(0, 10);
					if (canonical.presence.get(key) === true && !expectedDays.has(key)) {
						outsideWindowRows.push({
							symbol: sym.ticker,
							date: key,
						});
					}
				}
			}
		}

		// Write ohlcv_prop_days_present_df.parquet
		await writeParquet(
			db,
			resolve(offsetDir, "ohlcv_prop_days_present_df.parquet"),
			[
				["symbol", "VARCHAR"],
				["count", "INTEGER"],
				["sum", "INTEGER"],
				["prop", "DOUBLE"],
				["all_ohlcv_dates_present", "BOOLEAN"],
			],
			summaryRows,
		);
		validateFile(resolve(offsetDir, "ohlcv_prop_days_present_df.parquet"));

		// Write ohlcv_present_by_date_df.parquet
		await writeParquet(
			db,
			resolve(offsetDir, "ohlcv_present_by_date_df.parquet"),
			[
				["symbol", "VARCHAR"],
				["date", "DATE"],
				["ohlcv_present", "BOOLEAN"],
				["download_error", "BOOLEAN"],
				["end_date", "DATE"],
			],
			presenceByDateRows,
		);
		validateFile(resolve(offsetDir, "ohlcv_present_by_date_df.parquet"));

		// Write ohlcv_present_by_scan_df.parquet
		await writeParquet(
			db,
			resolve(offsetDir, "ohlcv_present_by_scan_df.parquet"),
			[
				["symbol", "VARCHAR"],
				["end_date", "DATE"],
				["total_dates", "INTEGER"],
				["total_dates_ohlcv_present", "INTEGER"],
				["all_ohlcv_dates_present", "BOOLEAN"],
			],
			scanRows,
		);
		validateFile(resolve(offsetDir, "ohlcv_present_by_scan_df.parquet"));

		// Write ohlcv_with_no_scan_date_match_df.parquet
		await writeParquet(
			db,
			resolve(offsetDir, "ohlcv_with_no_scan_date_match_df.parquet"),
			[
				["symbol", "VARCHAR"],
				["date", "DATE"],
			],
			outsideWindowRows,
		);
		validateFile(
			resolve(offsetDir, "ohlcv_with_no_scan_date_match_df.parquet"),
		);
	}

	// STEP 3: Write categories parquet
	console.log("\n=== Generating categories parquet ===");
	const categoryRows = SYMBOLS.map((sym) => ({
		symbol: sym.ticker,
		industry: sym.subSector,
		exchange: "DEMO",
		sector: sym.sector,
		"sub-sector": sym.subSector,
		industry_group: sym.sector,
	}));

	await writeParquet(
		db,
		resolve(demoDir, "symbol_industry_df.parquet"),
		[
			["symbol", "VARCHAR"],
			["industry", "VARCHAR"],
			["exchange", "VARCHAR"],
			["sector", "VARCHAR"],
			["sub-sector", "VARCHAR"],
			["industry_group", "VARCHAR"],
		],
		categoryRows,
	);
	validateFile(resolve(demoDir, "symbol_industry_df.parquet"));

	// Summary
	console.log("\n=== Done ===");
	console.log(
		`Generated ${OFFSETS.length * 4 + 1} parquet files in ${demoDir}`,
	);
	console.log(`Summary rows: ${SYMBOLS.length} symbols`);
}

main().catch((err) => {
	console.error("Fatal error:", err);
	process.exit(1);
});
