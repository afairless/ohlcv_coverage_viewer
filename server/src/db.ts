import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { log, logTimer } from "./logger";
import {
	prePath as cfgPrePath,
	postPath as cfgPostPath,
	getCategoriesParquetPath,
	getDatasetDir,
} from "./config";
import { resolveDir, getActiveSource } from "./startupSource";
import { resolve } from "path";

let _db: DuckDBInstance | null = null;

export async function getDB(): Promise<DuckDBInstance> {
	if (_db) return _db;
	_db = await DuckDBInstance.create(":memory:");
	return _db;
}

function normalize(value: unknown): unknown {
	if (value === null || value === undefined) return value;
	if (value instanceof Date) return value.toISOString().slice(0, 10);
	if (typeof value === "bigint") return Number(value);
	return value;
}

export async function query<T>(sql: string): Promise<T[]> {
	const db = await getDB();
	const conn: DuckDBConnection = await db.connect();
	try {
		const reader = await conn.runAndReadAll(sql);
		const rows = reader.getRowObjectsJS();
		return rows.map((row) =>
			Object.fromEntries(
				Object.entries(row).map(([k, v]) => [k, normalize(v)]),
			),
		) as T[];
	} finally {
		conn.closeSync();
	}
}

/**
/**
 * Like query(), but logs the query duration and row count.
 * Use for large queries that scan parquet files.
 *
 * When the query throws, the error and duration are logged before
 * re-throwing, so the global error handler has the full context.
 */
export async function timedQuery<T>(
  sql: string,
  label: string,
): Promise<T[]> {
  const done = logTimer("info", "query", { label });
  try {
    const rows = await query<T>(sql);
    done({ rows: (rows as unknown[]).length });
    return rows;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    done({ rows: 0, err: msg });
    throw err;
  }
}

/**
 * Resolve a pre-SymbolEvent parquet path.
 * When `baseDir` is provided (for tests), resolve against that directory.
 * When `dataset` is provided (and no baseDir), resolve against the named
 * dataset's directory. Otherwise resolve against `activeDir` from
 * startupSource. Falls back to config-based resolution when no data
 * source is available.
 */
export function prePath(
	pre: string,
	table: string,
	baseDir?: string,
	dataset?: string,
): string {
	if (baseDir) return resolve(baseDir, `offset_-${pre}`, `${table}.parquet`);
	if (dataset) {
		const dir = getDatasetDir(dataset);
		if (dir) return resolve(dir, `offset_-${pre}`, `${table}.parquet`);
	}
	const dir = resolveDir(dataset);
	if (dir) return resolve(dir, `offset_-${pre}`, `${table}.parquet`);
	return cfgPrePath(pre, table);
}

/**
 * Resolve a post-SymbolEvent parquet path.
 * When `baseDir` is provided (for tests), resolve against that directory.
 * When `dataset` is provided (and no baseDir), resolve against the named
 * dataset's directory. Otherwise resolve against `activeDir` from
 * startupSource. Falls back to config-based resolution when no data
 * source is available.
 */
export function postPath(
	post: string,
	table: string,
	baseDir?: string,
	dataset?: string,
): string {
	if (baseDir) return resolve(baseDir, `offset_${post}`, `${table}.parquet`);
	if (dataset) {
		const dir = getDatasetDir(dataset);
		if (dir) return resolve(dir, `offset_${post}`, `${table}.parquet`);
	}
	const dir = resolveDir(dataset);
	if (dir) return resolve(dir, `offset_${post}`, `${table}.parquet`);
	return cfgPostPath(post, table);
}

/**
 * Lazily resolved categories parquet path.
 * Returns the path for demo data when demo mode is active, empty string
 * when no data source is available, or the config-based path otherwise.
 *
 * ⚠️ Kept as a function (not a const) to support config reloads in tests.
 * The call site in queries/categories.ts must call it:
 * `pathOverride ?? categoriesParquetPath()`
 */
export function categoriesParquetPath(): string {
	const source = getActiveSource();
	const dir = resolveDir();

	if (source === "demo" && dir) {
		return resolve(dir, "symbol_industry_df.parquet");
	}
	if (source === "none") {
		return "";
	}
	return getCategoriesParquetPath();
}
