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
      -- One row per missing-day run. run_trade_days counts the rows directly
      -- (rows are trading days); run_calendar_days is the inclusive calendar
      -- span between the first and last missing date in the run.
      SELECT symbol,
             COUNT(*)                                     AS run_trade_days,
             (DATE_DIFF('day', MIN(date), MAX(date)) + 1) AS run_calendar_days
      FROM labeled
      WHERE NOT ohlcv_present
      GROUP BY symbol, island_id
    )
    SELECT symbol,
           MAX(run_trade_days)::int     AS longest_gap,
           MAX(run_calendar_days)::int  AS longest_gap_calendar_days,
           COUNT(*)::int                AS n_gaps,
           AVG(run_trade_days)::double  AS mean_gap_length
    FROM absent_runs
    GROUP BY symbol
    ORDER BY symbol
  `);
}
