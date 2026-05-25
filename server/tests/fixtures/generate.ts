// npx tsx server/tests/fixtures/generate.ts
//
// Run once to create committed test fixtures. Regenerate only when the
// upstream parquet schema changes.
import { DuckDBInstance } from '@duckdb/node-api';
import { resolve } from 'path';

const OUTPUT_DIR = resolve(__dirname, '.');
const REAL_DIR = resolve(__dirname, '../../../../manual_gaps/output/24w');

async function main(): Promise<void> {
  const db = await DuckDBInstance.create(':memory:');
  const conn = await db.connect();

  // Pick a small set of real symbols spanning the interesting cases:
  //   spy/qqq  – broad market ETFs, near-full coverage
  //   nugt     – zero-coverage symbol
  //   ashr     – partial coverage (~69%)
  //   gern     – partial coverage with longer history (~87%)
  const symbols = `('spy','qqq','nugt','ashr','gern')`;

  await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${REAL_DIR}/ohlcv_present_by_date_df.parquet')
      WHERE symbol IN ${symbols}
    ) TO '${OUTPUT_DIR}/tiny_24w_presence.parquet' (FORMAT PARQUET)
  `);

  await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${REAL_DIR}/ohlcv_prop_days_present_df.parquet')
      WHERE symbol IN ${symbols}
    ) TO '${OUTPUT_DIR}/tiny_24w_summary.parquet' (FORMAT PARQUET)
  `);

  await conn.run(`
    COPY (
      SELECT * FROM read_parquet('${REAL_DIR}/ohlcv_present_by_scan_df.parquet')
      WHERE symbol IN ${symbols}
    ) TO '${OUTPUT_DIR}/tiny_24w_scans.parquet' (FORMAT PARQUET)
  `);

  conn.closeSync();
  console.log('Fixtures written to', OUTPUT_DIR);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
