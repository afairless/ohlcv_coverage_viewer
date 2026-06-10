import { DuckDBInstance, type DuckDBConnection } from '@duckdb/node-api';
import { resolve } from 'path';
import type { PreOffset, PostOffset } from '@shared/types';

let _db: DuckDBInstance | null = null;

export async function getDB(): Promise<DuckDBInstance> {
  if (_db) return _db;
  _db = await DuckDBInstance.create(':memory:');
  return _db;
}

function normalize(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'bigint') return Number(value);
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

// __dirname = ohlcv_missing_viz/server/src/
// 1 up → server/  |  2 up → ohlcv_missing_viz/  |  3 up → analysis_pipeline/
export function prePath(pre: PreOffset, table: string): string {
  return resolve(
    __dirname,
    '../../..',
    'ohlcv_gaps_by_scan',
    'output',
    `offset_-${pre}`,
    `${table}.parquet`,
  );
}

export function postPath(post: PostOffset, table: string): string {
  return resolve(
    __dirname,
    '../../..',
    'ohlcv_gaps_by_scan',
    'output',
    `offset_${post}`,
    `${table}.parquet`,
  );
}

// Path to the user-editable categories file at the coverage_explorer/ root.
// 1 up → server/  |  2 up → coverage_explorer/
export const categoriesPath = resolve(
  __dirname,
  '../..',
  'symbol_categories.csv',
);

// Path to the industry parquet table (sector/sub-sector classifications).
// __dirname = ohlcv_missing_viz/server/src/
// 1 up → server/  |  2 up → ohlcv_missing_viz/  |  3 up → analysis_pipeline/  |  4 up → stock_data03/
export const categoriesParquetPath = resolve(
  __dirname,
  '../../../..',
  '2026-06-07_TI_scan_eda/output/symbol_industry_df.parquet',
);
