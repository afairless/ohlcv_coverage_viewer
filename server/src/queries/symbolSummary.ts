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
  return query<SymbolSummaryRow>(`
    SELECT p.symbol,
           p.total_dates,
           p.dates_present,
           p.coverage_rate,
           p.all_ohlcv_dates_present,
           COALESCE(s.scan_count, 0)::int AS scan_count
    FROM read_parquet('${summaryFile}') p
    LEFT JOIN (
      SELECT symbol, COUNT(*) AS scan_count
      FROM read_parquet('${scansFile}')
      GROUP BY symbol
    ) s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `);
}
