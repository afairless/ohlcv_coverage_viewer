export type PreOffset = '1w' | '2w' | '4w' | '12w' | '24w';
export const PRE_OFFSETS: PreOffset[] = ['1w', '2w', '4w', '12w', '24w'];

export type PostOffset = '1d' | '2d' | '3d' | '1w' | '2w';
export const POST_OFFSETS: PostOffset[] = ['1d', '2d', '3d', '1w', '2w'];

// Active window selection. At least one of pre/post must be non-null.
export interface WindowConfig {
  pre: PreOffset | null;
  post: PostOffset | null;
}

// Stable string for TanStack Query cache keys and URL params.
// e.g. { pre: '24w', post: null } → "pre=24w&post=null"
export function windowConfigKey(cfg: WindowConfig): string {
  return `pre=${cfg.pre ?? 'null'}&post=${cfg.post ?? 'null'}`;
}

// Maps a PreOffset to its output directory name.
export function preDir(pre: PreOffset): string {
  return `offset_-${pre}`;
}

// Maps a PostOffset to its output directory name.
export function postDir(post: PostOffset): string {
  return `offset_${post}`;
}

// The five pre-scan-only configs, used by the Across Windows comparison tab.
export const PRE_WINDOW_CONFIGS: WindowConfig[] = PRE_OFFSETS.map((pre) => ({
  pre,
  post: null,
}));

// Display label: "1w" (pre-only), "1w,1d" (combined), "+1d" (post-only).
// Post-only uses "+" prefix to avoid collision with same-named pre-only labels
// (e.g. pre='1w' and post='1w' would both produce "1w" without it).
export function windowConfigLabel(cfg: WindowConfig): string {
  if (cfg.pre && cfg.post) return `${cfg.pre},${cfg.post}`;
  if (cfg.pre) return cfg.pre;
  return `+${cfg.post!}`;
}

// All 35 configs: 5 pre-only, 25 pre+post, 5 post-only — in Plot N order.
export const ALL_WINDOW_CONFIGS: WindowConfig[] = [
  ...PRE_OFFSETS.map((pre) => ({ pre, post: null })),
  ...PRE_OFFSETS.flatMap((pre) => POST_OFFSETS.map((post) => ({ pre, post }))),
  ...POST_OFFSETS.map((post) => ({ pre: null, post })),
];

// Returned by /api/symbol-summary
// Derived from ohlcv_prop_days_present_df JOIN ohlcv_present_by_scan_df
export interface SymbolSummaryRow {
  symbol: string;
  total_dates: number;
  dates_present: number;
  coverage_rate: number;
  all_ohlcv_dates_present: boolean;
  scan_count: number;
  // Number of scan intervals fully covered (all_ohlcv_dates_present = true).
  // Always <= scan_count.
  scan_count_no_gaps: number;
}

// Returned by /api/gap-stats
// Derived from ohlcv_present_by_date_df via gaps-and-islands SQL
// Only symbols with at least one missing day appear in this table.
// Symbols with dates_present === 0 will have a single large gap equal to total_dates.
// Join with SymbolSummaryRow on symbol to distinguish "all missing" from "partial gap".
export interface GapStatsRow {
  symbol: string;
  longest_gap: number;       // max consecutive missing trading days
  n_gaps: number;            // number of distinct missing-day runs
  mean_gap_length: number;
}

// Returned by /api/presence
export interface PresenceRow {
  symbol: string;
  date: string;              // 'YYYY-MM-DD'
  ohlcv_present: boolean;
}

// Returned by /api/scan-intervals
export interface ScanIntervalRow {
  symbol: string;
  end_date: string;          // 'YYYY-MM-DD'
  total_dates: number;
  dates_present: number;
  all_ohlcv_dates_present: boolean;
}

// Returned by /api/outside-window
export interface OutsideWindowRow {
  symbol: string;
  date: string;              // 'YYYY-MM-DD'
}

// Returned by /api/year-month-coverage
export interface YearMonthCoverageRow {
  year_month: string;        // 'YYYY-MM'
  coverage_rate: number;     // aggregate across all symbols
}

// Returned by /api/categories
export interface SymbolCategory {
  symbol: string;
  category: string;
}

// Derived client-side by useGlobalStats; never sent over the API
export interface GlobalStats {
  config: WindowConfig;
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
  pctSymbolsAboveGapThreshold1: number;  // threshold from filterStore.gapThreshold1
  pctSymbolsAboveGapThreshold2: number;  // threshold from filterStore.gapThreshold2
}
