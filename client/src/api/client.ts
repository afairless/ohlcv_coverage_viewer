import type {
  WindowSize,
  SymbolSummaryRow,
  GapStatsRow,
  PresenceRow,
  ScanIntervalRow,
  OutsideWindowRow,
  YearMonthCoverageRow,
  SymbolCategory,
} from '@shared/types';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`API ${res.status}: ${path}`);
  return res.json() as Promise<T>;
}

export const api = {
  symbolSummary: (w: WindowSize) =>
    get<SymbolSummaryRow[]>(`/api/symbol-summary?window=${w}`),

  gapStats: (w: WindowSize) =>
    get<GapStatsRow[]>(`/api/gap-stats?window=${w}`),

  yearMonthCoverage: (w: WindowSize, symbols?: string[]) =>
    get<YearMonthCoverageRow[]>(
      `/api/year-month-coverage?window=${w}${
        symbols ? `&symbols=${symbols.join(',')}` : ''
      }`,
    ),

  presence: (w: WindowSize, symbols: string[]) =>
    get<PresenceRow[]>(
      `/api/presence?window=${w}&symbols=${symbols.join(',')}`,
    ),

  scanIntervals: (w: WindowSize, symbols?: string[]) =>
    get<ScanIntervalRow[]>(
      `/api/scan-intervals?window=${w}${
        symbols ? `&symbols=${symbols.join(',')}` : ''
      }`,
    ),

  outsideWindow: (w: WindowSize, symbols?: string[]) =>
    get<OutsideWindowRow[]>(
      `/api/outside-window?window=${w}${
        symbols ? `&symbols=${symbols.join(',')}` : ''
      }`,
    ),

  categories: () => get<SymbolCategory[]>('/api/categories'),
};
