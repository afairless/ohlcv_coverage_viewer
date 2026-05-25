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

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${res.status}: POST ${path}`);
  return res.json() as Promise<T>;
}

export const api = {
  symbolSummary: (w: WindowSize) =>
    get<SymbolSummaryRow[]>(`/api/symbol-summary?window=${w}`),

  gapStats: (w: WindowSize) =>
    get<GapStatsRow[]>(`/api/gap-stats?window=${w}`),

  yearMonthCoverage: (w: WindowSize, symbols?: string[]) =>
    symbols
      ? postJson<YearMonthCoverageRow[]>(
          `/api/year-month-coverage?window=${w}`,
          { symbols },
        )
      : get<YearMonthCoverageRow[]>(`/api/year-month-coverage?window=${w}`),

  // Symbol-keyed endpoints always go over POST. Plot A bin-clicks and Plot I
  // lasso selections can put thousands of tickers into selectedSymbols, which
  // would overrun the URL header limit Vite's dev proxy enforces.
  presence: (w: WindowSize, symbols: string[]) =>
    postJson<PresenceRow[]>(`/api/presence?window=${w}`, { symbols }),

  scanIntervals: (w: WindowSize, symbols?: string[]) =>
    symbols
      ? postJson<ScanIntervalRow[]>(`/api/scan-intervals?window=${w}`, {
          symbols,
        })
      : get<ScanIntervalRow[]>(`/api/scan-intervals?window=${w}`),

  outsideWindow: (w: WindowSize, symbols?: string[]) =>
    symbols
      ? postJson<OutsideWindowRow[]>(`/api/outside-window?window=${w}`, {
          symbols,
        })
      : get<OutsideWindowRow[]>(`/api/outside-window?window=${w}`),

  categories: () => get<SymbolCategory[]>('/api/categories'),
};
