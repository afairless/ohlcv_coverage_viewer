import { query, parquetPath } from '../db';
import type { SymbolSummaryRow } from '@shared/types';

export async function querySymbolSummary(
  window: string,
  parquetOverride?: { summary?: string; scans?: string },
): Promise<SymbolSummaryRow[]> {
  const summaryFile =
    parquetOverride?.summary ?? parquetPath(window, 'ohlcv_prop_days_present_df');
  const scansFile =
    parquetOverride?.scans ?? parquetPath(window, 'ohlcv_present_by_scan_df');
  // scan_count and scan_count_no_gaps are produced in the same single
  // aggregation pass over the scan-intervals table, so adding the second
  // metric costs nothing extra at query time.
  return query<SymbolSummaryRow>(`
    SELECT p.symbol,
           p.count::int                            AS total_dates,
           p.sum::int                              AS dates_present,
           p.prop                                  AS coverage_rate,
           (p.prop = 1.0)                          AS all_ohlcv_dates_present,
           COALESCE(s.scan_count, 0)::int          AS scan_count,
           COALESCE(s.scan_count_no_gaps, 0)::int  AS scan_count_no_gaps
    FROM read_parquet('${summaryFile}') p
    LEFT JOIN (
      SELECT symbol,
             COUNT(*)                                            AS scan_count,
             COUNT(*) FILTER (WHERE all_ohlcv_dates_present)     AS scan_count_no_gaps
      FROM read_parquet('${scansFile}')
      GROUP BY symbol
    ) s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `);
}
