import { query, prePath, postPath } from '../db';
import type { PresenceRow, WindowConfig } from '@shared/types';

export interface PresenceDataOverride {
  preFile?: string;
  postFile?: string;
}

export async function queryPresenceData(
  config: WindowConfig,
  symbols: string[],
  override?: PresenceDataOverride,
): Promise<PresenceRow[]> {
  const { pre, post } = config;
  const inList = symbols.map((s) => `'${s}'`).join(', ');

  if (pre && !post) {
    const file = override?.preFile ?? prePath(pre, 'ohlcv_present_by_date_df');
    return singleFile(file, inList);
  }

  if (!pre && post) {
    const file = override?.postFile ?? postPath(post, 'ohlcv_present_by_date_df');
    return singleFile(file, inList);
  }

  const preFile = override?.preFile ?? prePath(pre!, 'ohlcv_present_by_date_df');
  const postFile = override?.postFile ?? postPath(post!, 'ohlcv_present_by_date_df');
  return combinedFiles(preFile, postFile, inList);
}

function singleFile(file: string, inList: string) {
  return query<PresenceRow>(`
    SELECT symbol,
           date::varchar AS date,
           ohlcv_present
    FROM read_parquet('${file}')
    WHERE symbol IN (${inList})
    ORDER BY symbol, date
  `);
}

function combinedFiles(preFile: string, postFile: string, inList: string) {
  return query<PresenceRow>(`
    SELECT symbol,
           date::varchar AS date,
           MAX(ohlcv_present::int)::boolean AS ohlcv_present
    FROM (
      SELECT symbol, date, ohlcv_present FROM read_parquet('${preFile}')
      WHERE symbol IN (${inList})
      UNION ALL
      SELECT symbol, date, ohlcv_present FROM read_parquet('${postFile}')
      WHERE symbol IN (${inList})
    ) x
    GROUP BY symbol, date
    ORDER BY symbol, date
  `);
}
