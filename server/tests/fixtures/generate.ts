// npx tsx server/tests/fixtures/generate.ts
//
// Run once to create committed test fixtures. Regenerate only when the
// upstream parquet schema changes.
import { DuckDBInstance } from "@duckdb/node-api";
import { resolve } from "path";
import { mkdirSync } from "fs";

const FIXTURE_DIR = resolve(__dirname, ".");
const REAL_BASE = resolve(__dirname, "../../../../ohlcv_gaps_by_scan/output");

// Pick a small set of real symbols spanning the interesting cases:
//   spy/qqq  – broad market ETFs, near-full coverage
//   nugt     – zero-coverage symbol
//   ashr     – partial coverage (~69%)
//   gern     – partial coverage with longer history (~87%)
const SYMBOLS = `('spy','qqq','nugt','ashr','gern')`;

async function copySubset(
	conn: { run(sql: string): Promise<unknown> },
	srcDir: string,
	destDir: string,
): Promise<void> {
	mkdirSync(destDir, { recursive: true });

	const tables = [
		"ohlcv_present_by_date_df",
		"ohlcv_prop_days_present_df",
		"ohlcv_present_by_scan_df",
		"ohlcv_with_no_scan_date_match_df",
	];

	for (const table of tables) {
		await conn.run(`
      COPY (
        SELECT * FROM read_parquet('${srcDir}/${table}.parquet')
        WHERE symbol IN ${SYMBOLS}
      ) TO '${destDir}/${table}.parquet' (FORMAT PARQUET)
    `);
	}
}

async function main(): Promise<void> {
	const db = await DuckDBInstance.create(":memory:");
	const conn = await db.connect();

	// Legacy flat fixtures used by pre-existing tests (pre-SymbolEvent, 24w offset).
	// Explicitly exclude download_error so it remains column-free for the
	// backwards-compatibility fallback test. Do NOT add download_error here.
	const pre24wDir = `${REAL_BASE}/offset_-24w`;
	await conn.run(`
    COPY (
      SELECT symbol, date, ohlcv_present, month FROM read_parquet('${pre24wDir}/ohlcv_present_by_date_df.parquet')
      WHERE symbol IN ${SYMBOLS}
    ) TO '${FIXTURE_DIR}/tiny_24w_presence.parquet' (FORMAT PARQUET)
  `);
	await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${pre24wDir}/ohlcv_prop_days_present_df.parquet')
      WHERE symbol IN ${SYMBOLS}
    ) TO '${FIXTURE_DIR}/tiny_24w_summary.parquet' (FORMAT PARQUET)
  `);
	await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${pre24wDir}/ohlcv_present_by_scan_df.parquet')
      WHERE symbol IN ${SYMBOLS}
    ) TO '${FIXTURE_DIR}/tiny_24w_scans.parquet' (FORMAT PARQUET)
  `);

	// Fixture with download_error column (real data now includes this column)
	// Used by download-error timeline tests. The existing tiny_24w_presence.parquet
	// was created before download_error existed and remains column-free for the
	// backwards-compatibility fallback test. Do NOT regenerate it.
	await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${pre24wDir}/ohlcv_present_by_date_df.parquet')
      WHERE symbol IN ${SYMBOLS}
    ) TO '${FIXTURE_DIR}/tiny_24w_presence_with_error.parquet' (FORMAT PARQUET)
  `);

	// Structured fixtures for WindowConfig-aware tests
	await copySubset(
		conn,
		`${REAL_BASE}/offset_-1w`,
		`${FIXTURE_DIR}/offset_-1w`,
	);
	await copySubset(conn, `${REAL_BASE}/offset_1d`, `${FIXTURE_DIR}/offset_1d`);

	conn.closeSync();
	console.log("Fixtures written to", FIXTURE_DIR);
}

main().catch((err: unknown) => {
	console.error(err);
	process.exit(1);
});
