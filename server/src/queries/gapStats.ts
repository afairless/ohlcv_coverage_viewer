import { query, parquetPath } from '../db';
import type { GapStatsRow } from '@shared/types';

export async function queryGapStats(
  window: string,
  parquetOverride?: string,
): Promise<GapStatsRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_date_df');
  return query<GapStatsRow>(`
    WITH gaps AS (
      SELECT symbol,
             ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY date) -
             ROW_NUMBER() OVER (PARTITION BY symbol, ohlcv_present ORDER BY date)
               AS island_id
      FROM read_parquet('${file}')
      WHERE NOT ohlcv_present
    ),
    run_lengths AS (
      SELECT symbol, COUNT(*) AS run_length
      FROM gaps
      GROUP BY symbol, island_id
    )
    SELECT symbol,
           MAX(run_length)::int    AS longest_gap,
           COUNT(*)::int           AS n_gaps,
           AVG(run_length)::double AS mean_gap_length
    FROM run_lengths
    GROUP BY symbol
    ORDER BY symbol
  `);
}
