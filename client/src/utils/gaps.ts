import type { PresenceRow } from '@shared/types';

export function computeGapRuns(rows: PresenceRow[]): number[] {
  const runs: number[] = [];
  let count = 0;
  for (const row of rows) {
    if (!row.ohlcv_present) {
      count++;
    } else if (count > 0) {
      runs.push(count);
      count = 0;
    }
  }
  if (count > 0) runs.push(count);
  return runs;
}
