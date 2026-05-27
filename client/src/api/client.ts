import type {
  WindowConfig,
  SymbolSummaryRow,
  GapStatsRow,
  PresenceRow,
  ScanIntervalRow,
  OutsideWindowRow,
  YearMonthCoverageRow,
  SymbolCategory,
} from '@shared/types';
import { windowConfigKey } from '@shared/types';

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
  symbolSummary: (cfg: WindowConfig) =>
    get<SymbolSummaryRow[]>(`/api/symbol-summary?${windowConfigKey(cfg)}`),

  gapStats: (cfg: WindowConfig) =>
    get<GapStatsRow[]>(`/api/gap-stats?${windowConfigKey(cfg)}`),

  yearMonthCoverage: (cfg: WindowConfig, symbols?: string[]) =>
    symbols
      ? postJson<YearMonthCoverageRow[]>(
          `/api/year-month-coverage?${windowConfigKey(cfg)}`,
          { symbols },
        )
      : get<YearMonthCoverageRow[]>(`/api/year-month-coverage?${windowConfigKey(cfg)}`),

  // Symbol-keyed endpoints always go over POST. Plot A bin-clicks and Plot I
  // lasso selections can put thousands of tickers into selectedSymbols, which
  // would overrun the URL header limit Vite's dev proxy enforces.
  presence: (cfg: WindowConfig, symbols: string[]) =>
    postJson<PresenceRow[]>(`/api/presence?${windowConfigKey(cfg)}`, { symbols }),

  scanIntervals: (cfg: WindowConfig, symbols?: string[]) =>
    symbols
      ? postJson<ScanIntervalRow[]>(`/api/scan-intervals?${windowConfigKey(cfg)}`, { symbols })
      : get<ScanIntervalRow[]>(`/api/scan-intervals?${windowConfigKey(cfg)}`),

  outsideWindow: (cfg: WindowConfig, symbols?: string[]) =>
    symbols
      ? postJson<OutsideWindowRow[]>(`/api/outside-window?${windowConfigKey(cfg)}`, { symbols })
      : get<OutsideWindowRow[]>(`/api/outside-window?${windowConfigKey(cfg)}`),

  categories: () => get<SymbolCategory[]>('/api/categories'),
};
