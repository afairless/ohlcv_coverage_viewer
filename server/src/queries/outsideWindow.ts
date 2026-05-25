import { query, parquetPath } from '../db';
import type { OutsideWindowRow } from '@shared/types';

export async function queryOutsideWindow(
  window: string,
  symbols: string[] | null,
  parquetOverride?: string,
): Promise<OutsideWindowRow[]> {
  const file =
    parquetOverride ?? parquetPath(window, 'ohlcv_with_no_scan_date_match_df');
  const where = symbols
    ? `WHERE symbol IN (${symbols.map((s) => `'${s}'`).join(', ')})`
    : '';
  return query<OutsideWindowRow>(`
    SELECT symbol, date::varchar AS date
    FROM read_parquet('${file}')
    ${where}
    ORDER BY symbol, date
  `);
}
