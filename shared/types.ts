export type WindowSize = '1w' | '2w' | '4w' | '12w' | '24w';
export const WINDOWS: WindowSize[] = ['1w', '2w', '4w', '12w', '24w'];

export interface SymbolSummaryRow {
  symbol: string;
  total_dates: number;
  dates_present: number;
  coverage_rate: number;
  all_ohlcv_dates_present: boolean;
  scan_count: number;
}

export interface GapStatsRow {
  symbol: string;
  // Longest run of consecutive missing trading days. Computed on a per-trading-
  // day table so weekends/holidays don't count.
  longest_gap: number;
  // Calendar-day span (inclusive) of the longest run of consecutive missing
  // trading days. Always >= longest_gap; the difference is the
  // weekends/holidays that fell inside the run.
  longest_gap_calendar_days: number;
  n_gaps: number;
  mean_gap_length: number;
}

export interface PresenceRow {
  symbol: string;
  date: string;
  ohlcv_present: boolean;
}

export interface ScanIntervalRow {
  symbol: string;
  end_date: string;
  total_dates: number;
  dates_present: number;
  all_ohlcv_dates_present: boolean;
}

export interface OutsideWindowRow {
  symbol: string;
  date: string;
}

export interface YearMonthCoverageRow {
  year_month: string;
  coverage_rate: number;
}

export interface SymbolCategory {
  symbol: string;
  category: string;
}

export interface GlobalStats {
  window: WindowSize;
  symbolsShown: number;
  symbolsTotal: number;
  meanCoverage: number;
  medianCoverage: number;
  zeroCount: number;
  fullCount: number;
  expectedDays: number;
  daysPresent: number;
  meanLongestGap: number;
  medianLongestGap: number;
  pctSymbolsAboveGapThreshold1: number;
  pctSymbolsAboveGapThreshold2: number;
}
