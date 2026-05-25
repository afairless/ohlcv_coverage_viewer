import { http, HttpResponse } from 'msw';
import type {
  SymbolSummaryRow,
  GapStatsRow,
  SymbolCategory,
} from '@shared/types';

export const symbolSummaryFixture: SymbolSummaryRow[] = [
  {
    symbol: 'spy',
    total_dates: 963,
    dates_present: 944,
    coverage_rate: 0.98,
    all_ohlcv_dates_present: false,
    scan_count: 278,
  },
  {
    symbol: 'qqq',
    total_dates: 963,
    dates_present: 944,
    coverage_rate: 0.98,
    all_ohlcv_dates_present: false,
    scan_count: 278,
  },
  {
    symbol: 'nugt',
    total_dates: 800,
    dates_present: 0,
    coverage_rate: 0,
    all_ohlcv_dates_present: false,
    scan_count: 316,
  },
];

export const gapStatsFixture: GapStatsRow[] = [
  {
    symbol: 'spy',
    longest_gap: 3,
    longest_gap_calendar_days: 5,
    n_gaps: 2,
    mean_gap_length: 1.5,
  },
  {
    symbol: 'qqq',
    longest_gap: 2,
    longest_gap_calendar_days: 4,
    n_gaps: 3,
    mean_gap_length: 1.2,
  },
  {
    symbol: 'nugt',
    longest_gap: 800,
    longest_gap_calendar_days: 1100,
    n_gaps: 1,
    mean_gap_length: 800,
  },
];

export const categoriesFixture: SymbolCategory[] = [
  { symbol: 'nugt', category: 'Leveraged ETF' },
  { symbol: 'spy', category: 'Broad Market ETF' },
  { symbol: 'qqq', category: 'Broad Market ETF' },
];

export const handlers = [
  http.get('/api/symbol-summary', ({ request }) => {
    const w = new URL(request.url).searchParams.get('window');
    if (!['1w', '2w', '4w', '12w', '24w'].includes(w ?? ''))
      return HttpResponse.json({ error: 'invalid window' }, { status: 400 });
    return HttpResponse.json(symbolSummaryFixture);
  }),
  http.get('/api/gap-stats', () => HttpResponse.json(gapStatsFixture)),
  http.get('/api/categories', () => HttpResponse.json(categoriesFixture)),
  http.get('/api/presence', () => HttpResponse.json([])),
  http.post('/api/presence', () => HttpResponse.json([])),
  http.get('/api/scan-intervals', () => HttpResponse.json([])),
  http.post('/api/scan-intervals', () => HttpResponse.json([])),
  http.get('/api/outside-window', () => HttpResponse.json([])),
  http.post('/api/outside-window', () => HttpResponse.json([])),
  http.get('/api/year-month-coverage', () => HttpResponse.json([])),
  http.post('/api/year-month-coverage', () => HttpResponse.json([])),
];
