import { existsSync } from "fs";
import { query, prePath, postPath } from "../db";
import type { WindowConfig, SymbolSummaryRow } from "@shared/types";

export interface SymbolSummaryOverride {
	preSummary?: string;
	postSummary?: string;
	preScans?: string;
	postScans?: string;
}

export async function querySymbolSummary(
	config: WindowConfig,
	override?: SymbolSummaryOverride,
): Promise<SymbolSummaryRow[]> {
	const { pre, post } = config;

	if (pre && !post) {
		const summaryFile =
			override?.preSummary ?? prePath(pre, "ohlcv_prop_days_present_df");
		const scansFile =
			override?.preScans ?? prePath(pre, "ohlcv_present_by_scan_df");
		if (!existsSync(summaryFile) || !existsSync(scansFile)) return [];
		return singleFile(summaryFile, scansFile);
	}

	if (!pre && post) {
		const summaryFile =
			override?.postSummary ?? postPath(post, "ohlcv_prop_days_present_df");
		const scansFile =
			override?.postScans ?? postPath(post, "ohlcv_present_by_scan_df");
		if (!existsSync(summaryFile) || !existsSync(scansFile)) return [];
		return singleFile(summaryFile, scansFile);
	}

	// Both set — combined
	const preSummary =
		override?.preSummary ?? prePath(pre!, "ohlcv_prop_days_present_df");
	const postSummary =
		override?.postSummary ?? postPath(post!, "ohlcv_prop_days_present_df");
	const preScans =
		override?.preScans ?? prePath(pre!, "ohlcv_present_by_scan_df");
	const postScans =
		override?.postScans ?? postPath(post!, "ohlcv_present_by_scan_df");

	const preOK = existsSync(preSummary) && existsSync(preScans);
	const postOK = existsSync(postSummary) && existsSync(postScans);

	if (preOK && postOK)
		return combinedFiles(preSummary, postSummary, preScans, postScans);
	if (preOK) return singleFile(preSummary, preScans);
	if (postOK) return singleFile(postSummary, postScans);
	return [];
}

function singleFile(summaryFile: string, scansFile: string) {
	return query<SymbolSummaryRow>(`
    SELECT p.symbol,
           p.count::int                            AS total_dates,
           p.sum::int                              AS dates_present,
           p.prop                                  AS coverage_rate,
           (p.prop = 1.0)                          AS all_ohlcv_dates_present,
           COALESCE(s.scan_count, 0)::int          AS scan_count,
           COALESCE(s.scan_count_no_gaps, 0)::int  AS scan_count_no_gaps
    FROM read_parquet('${summaryFile}') p
    LEFT JOIN (
      SELECT symbol,
             COUNT(*)                                            AS scan_count,
             COUNT(*) FILTER (WHERE all_ohlcv_dates_present)    AS scan_count_no_gaps
      FROM read_parquet('${scansFile}')
      GROUP BY symbol
    ) s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `);
}

function combinedFiles(
	preSummary: string,
	postSummary: string,
	preScans: string,
	postScans: string,
) {
	return query<SymbolSummaryRow>(`
    WITH prop AS (
      SELECT COALESCE(a.symbol, b.symbol) AS symbol,
             (COALESCE(a.count, 0) + COALESCE(b.count, 0))::int AS total_dates,
             (COALESCE(a.sum, 0)   + COALESCE(b.sum, 0))::int   AS dates_present,
             (COALESCE(a.sum, 0) + COALESCE(b.sum, 0))::double /
               NULLIF((COALESCE(a.count, 0) + COALESCE(b.count, 0))::double, 0) AS coverage_rate
      FROM read_parquet('${preSummary}') a
      FULL OUTER JOIN read_parquet('${postSummary}') b ON a.symbol = b.symbol
    ),
    scans AS (
      SELECT symbol,
             COUNT(DISTINCT end_date)                                     AS scan_count,
             COUNT(DISTINCT end_date) FILTER (WHERE all_ohlcv_dates_present) AS scan_count_no_gaps
      FROM (
        SELECT symbol, end_date, all_ohlcv_dates_present FROM read_parquet('${preScans}')
        UNION ALL
        SELECT symbol, end_date, all_ohlcv_dates_present FROM read_parquet('${postScans}')
      ) x GROUP BY symbol
    )
    SELECT p.symbol,
           p.total_dates,
           p.dates_present,
           p.coverage_rate,
           (p.coverage_rate = 1.0)          AS all_ohlcv_dates_present,
           COALESCE(s.scan_count, 0)::int         AS scan_count,
           COALESCE(s.scan_count_no_gaps, 0)::int AS scan_count_no_gaps
    FROM prop p LEFT JOIN scans s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `);
}
