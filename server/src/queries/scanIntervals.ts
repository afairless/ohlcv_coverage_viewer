import { existsSync } from 'fs';
import { query, prePath, postPath } from '../db';
import type { ScanIntervalRow, WindowConfig } from '@shared/types';

export interface ScanIntervalsOverride {
  preFile?: string;
  postFile?: string;
}

export async function queryScanIntervals(
  config: WindowConfig,
  symbols: string[] | null,
  override?: ScanIntervalsOverride,
): Promise<ScanIntervalRow[]> {
  const { pre, post } = config;
  const where = symbols
    ? `WHERE symbol IN (${symbols.map((s) => `'${s}'`).join(', ')})`
    : '';

  if (pre && !post) {
    const file = override?.preFile ?? prePath(pre, 'ohlcv_present_by_scan_df');
    if (!existsSync(file)) return [];
    return singleFile(file, where);
  }

  if (!pre && post) {
    const file = override?.postFile ?? postPath(post, 'ohlcv_present_by_scan_df');
    if (!existsSync(file)) return [];
    return singleFile(file, where);
  }

  const preFile = override?.preFile ?? prePath(pre!, 'ohlcv_present_by_scan_df');
  const postFile = override?.postFile ?? postPath(post!, 'ohlcv_present_by_scan_df');
  const preOK = existsSync(preFile);
  const postOK = existsSync(postFile);
  if (preOK && postOK) return combinedFiles(preFile, postFile, where);
  if (preOK) return singleFile(preFile, where);
  if (postOK) return singleFile(postFile, where);
  return [];
}

function singleFile(file: string, where: string) {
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

function combinedFiles(preFile: string, postFile: string, where: string) {
  return query<ScanIntervalRow>(`
    SELECT symbol,
           end_date::varchar               AS end_date,
           total_dates::int                AS total_dates,
           total_dates_ohlcv_present::int  AS dates_present,
           all_ohlcv_dates_present
    FROM (
      SELECT symbol, end_date, total_dates, total_dates_ohlcv_present, all_ohlcv_dates_present
      FROM read_parquet('${preFile}')
      UNION ALL
      SELECT symbol, end_date, total_dates, total_dates_ohlcv_present, all_ohlcv_dates_present
      FROM read_parquet('${postFile}')
    ) x
    ${where}
    ORDER BY symbol, end_date
  `);
}