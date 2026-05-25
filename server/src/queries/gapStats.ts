import { query, parquetPath } from '../db';
import type { GapStatsRow } from '@shared/types';

export async function queryGapStats(
  window: string,
  parquetOverride?: string,
): Promise<GapStatsRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_date_df');
  return query<GapStatsRow>(`
    WITH labeled AS (
      -- Gaps-and-islands: the difference of the two row numbers is constant
      -- within a run of consecutive same-value (ohlcv_present) rows. Critical
      -- subtlety — the WHERE filter must be applied AFTER the window
      -- functions; if we filter to NOT ohlcv_present first, both ROW_NUMBER()s
      -- run on the same filtered set and the island id collapses to a single
      -- value per symbol.
      SELECT symbol, date, ohlcv_present,
             ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY date) -
             ROW_NUMBER() OVER (PARTITION BY symbol, ohlcv_present ORDER BY date)
               AS island_id
      FROM read_parquet('${file}')
    ),
    absent_runs AS (
      SELECT symbol, COUNT(*) AS run_trade_days
      FROM labeled
      WHERE NOT ohlcv_present
      GROUP BY symbol, island_id
    )
    SELECT symbol,
           MAX(run_trade_days)::int    AS longest_gap,
           COUNT(*)::int               AS n_gaps,
           AVG(run_trade_days)::double AS mean_gap_length
    FROM absent_runs
    GROUP BY symbol
    ORDER BY symbol
  `);
}
