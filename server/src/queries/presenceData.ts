import { query, parquetPath } from '../db';
import type { PresenceRow } from '@shared/types';

export async function queryPresenceData(
  window: string,
  symbols: string[],
  parquetOverride?: string,
): Promise<PresenceRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_date_df');
  const inList = symbols.map((s) => `'${s}'`).join(', ');
  return query<PresenceRow>(`
    SELECT symbol,
           date::varchar     AS date,
           ohlcv_present,
           end_date::varchar AS end_date
    FROM read_parquet('${file}')
    WHERE symbol IN (${inList})
    ORDER BY symbol, date
  `);
}
