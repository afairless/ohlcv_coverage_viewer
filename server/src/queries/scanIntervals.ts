import { query, parquetPath } from '../db';
import type { ScanIntervalRow } from '@shared/types';

export async function queryScanIntervals(
  window: string,
  symbols: string[] | null,
  parquetOverride?: string,
): Promise<ScanIntervalRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_scan_df');
  const where = symbols
    ? `WHERE symbol IN (${symbols.map((s) => `'${s}'`).join(', ')})`
    : '';
  return query<ScanIntervalRow>(`
    SELECT symbol,
           end_date::varchar               AS end_date,
           total_dates::int                AS total_dates,
           total_dates_ohlcv_present::int  AS dates_present,
           all_ohlcv_dates_present
    FROM read_parquet('${file}')
    ${where}
    ORDER BY symbol, end_date
  `);
}
