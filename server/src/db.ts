import { DuckDBInstance, DuckDBConnection } from '@duckdb/node-api';
import { resolve } from 'path';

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

export function parquetPath(window: string, table: string): string {
  return resolve(
    __dirname,
    '../../..',
    'manual_gaps',
    'output',
    window,
    `${table}.parquet`,
  );
}

export const categoriesPath = resolve(
  __dirname,
  '../..',
  'symbol_categories.csv',
);
