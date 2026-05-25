import { query, parquetPath } from '../db';
import type { YearMonthCoverageRow } from '@shared/types';

export async function queryYearMonthCoverage(
  window: string,
  parquetOverride?: string,
): Promise<YearMonthCoverageRow[]> {
  const file = parquetOverride ?? parquetPath(window, 'ohlcv_present_by_date_df');
  return query<YearMonthCoverageRow>(`
    SELECT strftime(date, '%Y-%m')      AS year_month,
           AVG(ohlcv_present::double)   AS coverage_rate
    FROM read_parquet('${file}')
    GROUP BY year_month
    ORDER BY year_month
  `);
}
