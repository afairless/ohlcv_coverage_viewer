import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { query, parquetPath, categoriesPath } from '../src/db';

describe('db helpers', () => {
  it('returns rows from an inline SELECT', async () => {
    const rows = await query<{ a: number; b: string }>(
      `SELECT 1::int AS a, 'x' AS b UNION ALL SELECT 2, 'y'`,
    );
    expect(rows).toEqual([
      { a: 1, b: 'x' },
      { a: 2, b: 'y' },
    ]);
  });

  it('converts Date to YYYY-MM-DD string and BigInt to number', async () => {
    const rows = await query<{ d: string; n: number }>(
      `SELECT DATE '2024-02-29' AS d, 12345::bigint AS n`,
    );
    expect(rows[0].d).toBe('2024-02-29');
    expect(typeof rows[0].n).toBe('number');
    expect(rows[0].n).toBe(12345);
  });

  it('parquetPath resolves under analysis_pipeline/manual_gaps/output', () => {
    const p = parquetPath('24w', 'ohlcv_present_by_date_df');
    expect(p).toBe(
      resolve(
        __dirname,
        '../../../manual_gaps/output/24w/ohlcv_present_by_date_df.parquet',
      ),
    );
  });

  it('categoriesPath points to the project root CSV', () => {
    expect(categoriesPath).toBe(
      resolve(__dirname, '../../symbol_categories.csv'),
    );
  });
});
