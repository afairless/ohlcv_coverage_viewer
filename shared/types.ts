export {
	PRE_OFFSETS,
	POST_OFFSETS,
	type PreOffset,
	type PostOffset,
} from "./windows.generated";

// Active window selection. At least one of pre/post must be non-null.
export interface WindowConfig {
	pre: string | null;
	post: string | null;
}

// Stable string for TanStack Query cache keys and URL params.
// e.g. { pre: '24w', post: null } → "pre=24w&post=null"
export function windowConfigKey(cfg: WindowConfig): string {
	return `pre=${cfg.pre ?? "null"}&post=${cfg.post ?? "null"}`;
}

// Maps a pre-scan offset to its output directory name.
export function preDir(pre: string): string {
	return `offset_-${pre}`;
}

// Maps a post-scan offset to its output directory name.
export function postDir(post: string): string {
	return `offset_${post}`;
}

// Display label with explicit direction sigils: "-1w", "-1w,+1d", "+1d".
// "-" prefix on pre-scan offset, "+" prefix on post-scan offset.
export function windowConfigLabel(cfg: WindowConfig): string {
	if (cfg.pre && cfg.post) return `-${cfg.pre},+${cfg.post}`;
	if (cfg.pre) return `-${cfg.pre}`;
	return `+${cfg.post!}`;
}

// Response shape from GET /api/windows
export interface AvailableWindows {
	preOffsets: string[];
	postOffsets: string[];
	defaultPre: string | null;
	defaultPost: string | null;
}

/**
 * Builds all window config permutations (pre-only, combined, post-only)
 * in Plot N order from the discovered windows.
 */
export function buildAllWindowConfigs(w: AvailableWindows): WindowConfig[] {
	const preOnly = w.preOffsets.map((pre) => ({ pre, post: null }));
	const combined = w.preOffsets.flatMap((pre) =>
		w.postOffsets.map((post) => ({ pre, post })),
	);
	const postOnly = w.postOffsets.map((post) => ({ pre: null, post }));
	return [...preOnly, ...combined, ...postOnly];
}

// Returned by /api/symbol-summary
// Derived from ohlcv_prop_days_present_df JOIN ohlcv_present_by_scan_df
export interface SymbolSummaryRow {
	symbol: string;
	total_dates: number;
	dates_present: number;
	coverage_rate: number;
	all_ohlcv_dates_present: boolean;
	symbol_event_count: number;
	// Number of Symbol Events fully covered (all_ohlcv_dates_present = true).
	// Always <= symbol_event_count.
	symbol_event_count_no_gaps: number;
}

// Returned by /api/gap-stats
// Derived from ohlcv_present_by_date_df via gaps-and-islands SQL
// Only symbols with at least one missing day appear in this table.
// Symbols with dates_present === 0 will have a single large gap equal to total_dates.
// Join with SymbolSummaryRow on symbol to distinguish "all missing" from "partial gap".
export interface GapStatsRow {
	symbol: string;
	longest_gap: number; // max consecutive missing trading days
	n_gaps: number; // number of distinct missing-day runs
	mean_gap_length: number;
}

// Returned by /api/presence
export interface PresenceRow {
	symbol: string;
	date: string; // 'YYYY-MM-DD'
	ohlcv_present: boolean;
	download_error?: boolean; // optional, present when parquet column exists
}

// Returned by /api/symbol-events
export interface SymbolEventRow {
	symbol: string;
	end_date: string; // 'YYYY-MM-DD'
	total_dates: number;
	dates_present: number;
	all_ohlcv_dates_present: boolean;
}

// Returned by /api/outside-window
export interface OutsideWindowRow {
	symbol: string;
	date: string; // 'YYYY-MM-DD'
}

// Returned by /api/year-month-coverage
export interface YearMonthCoverageRow {
	year_month: string; // 'YYYY-MM'
	coverage_rate: number; // aggregate across all symbols
}

// Returned by /api/categories
export interface SymbolCategory {
	symbol: string;
	sector: string;
	sub_sector: string;
}

// Returned by GET /api/datasets
export interface DatasetsResponse {
	datasets: string[];
	default: string | null;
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
	daysCoverageRate: number;
	meanLongestGap: number;
	medianLongestGap: number;
	pctSymbolsAboveGapThreshold1: number; // threshold from filterStore.gapThreshold1
	pctSymbolsAboveGapThreshold2: number; // threshold from filterStore.gapThreshold2
}
