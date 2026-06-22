import { existsSync } from "fs";
import { timedQuery, prePath, postPath } from "../db";
import { log } from "../logger";
import type { WindowConfig, SymbolSummaryRow } from "@shared/types";

export interface SymbolSummaryOverride {
	preSummary?: string;
	postSummary?: string;
	preSymbolEvents?: string;
	postSymbolEvents?: string;
}

export async function querySymbolSummary(
	config: WindowConfig,
	override?: SymbolSummaryOverride,
	dataset?: string,
): Promise<SymbolSummaryRow[]> {
	const { pre, post } = config;

	if (pre && !post) {
		const summaryFile =
			override?.preSummary ?? prePath(pre, "ohlcv_prop_days_present_df", undefined, dataset);
		const symbolEventsFile =
			override?.preSymbolEvents ?? prePath(pre, "ohlcv_present_by_scan_df", undefined, dataset);
		if (!existsSync(summaryFile) || !existsSync(symbolEventsFile)) {
			log("debug", "parquet", { file: summaryFile, status: "missing", fn: "querySymbolSummary" });
			return [];
		}
		return singleFile(summaryFile, symbolEventsFile);
	}

	if (!pre && post) {
		const summaryFile =
			override?.postSummary ?? postPath(post, "ohlcv_prop_days_present_df", undefined, dataset);
		const symbolEventsFile =
			override?.postSymbolEvents ?? postPath(post, "ohlcv_present_by_scan_df", undefined, dataset);
		if (!existsSync(summaryFile) || !existsSync(symbolEventsFile)) {
			log("debug", "parquet", { file: summaryFile, status: "missing", fn: "querySymbolSummary" });
			return [];
		}
		return singleFile(summaryFile, symbolEventsFile);
	}

	// Both set — combined
	const preSummary =
		override?.preSummary ?? prePath(pre!, "ohlcv_prop_days_present_df", undefined, dataset);
	const postSummary =
		override?.postSummary ?? postPath(post!, "ohlcv_prop_days_present_df", undefined, dataset);
	const preSymbolEvents =
		override?.preSymbolEvents ?? prePath(pre!, "ohlcv_present_by_scan_df", undefined, dataset);
	const postSymbolEvents =
		override?.postSymbolEvents ?? postPath(post!, "ohlcv_present_by_scan_df", undefined, dataset);

	const preOK = existsSync(preSummary) && existsSync(preSymbolEvents);
	const postOK = existsSync(postSummary) && existsSync(postSymbolEvents);

	if (!preOK && !postOK) {
		log("debug", "parquet", { file: preSummary, status: "missing", fn: "querySymbolSummary" });
		return [];
	}
	if (preOK && postOK)
		return combinedFiles(
			preSummary,
			postSummary,
			preSymbolEvents,
			postSymbolEvents,
		);
	if (preOK) return singleFile(preSummary, preSymbolEvents);
	if (postOK) return singleFile(postSummary, postSymbolEvents);
	return [];
}

function singleFile(summaryFile: string, symbolEventsFile: string) {
	return timedQuery<SymbolSummaryRow>(`
    SELECT p.symbol,
           p.count::int                                        AS total_dates,
           p.sum::int                                          AS dates_present,
           p.prop                                              AS coverage_rate,
           (p.prop = 1.0)                                      AS all_ohlcv_dates_present,
           COALESCE(s.symbol_event_count, 0)::int              AS symbol_event_count,
           COALESCE(s.symbol_event_count_no_gaps, 0)::int      AS symbol_event_count_no_gaps
    FROM read_parquet('${summaryFile}') p
    LEFT JOIN (
      SELECT symbol,
             COUNT(*)                                               AS symbol_event_count,
             COUNT(*) FILTER (WHERE all_ohlcv_dates_present)       AS symbol_event_count_no_gaps
      FROM read_parquet('${symbolEventsFile}')
      GROUP BY symbol
    ) s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `, "symbolSummary.singleFile");
}

function combinedFiles(
	preSummary: string,
	postSummary: string,
	preSymbolEvents: string,
	postSymbolEvents: string,
) {
	return timedQuery<SymbolSummaryRow>(`
    WITH prop AS (
      SELECT COALESCE(a.symbol, b.symbol) AS symbol,
             (COALESCE(a.count, 0) + COALESCE(b.count, 0))::int AS total_dates,
             (COALESCE(a.sum, 0)   + COALESCE(b.sum, 0))::int   AS dates_present,
             (COALESCE(a.sum, 0) + COALESCE(b.sum, 0))::double /
               NULLIF((COALESCE(a.count, 0) + COALESCE(b.count, 0))::double, 0) AS coverage_rate
      FROM read_parquet('${preSummary}') a
      FULL OUTER JOIN read_parquet('${postSummary}') b ON a.symbol = b.symbol
    ),
    symbol_events AS (
      SELECT symbol,
             COUNT(DISTINCT end_date)                                           AS symbol_event_count,
             COUNT(DISTINCT end_date) FILTER (WHERE all_ohlcv_dates_present)    AS symbol_event_count_no_gaps
      FROM (
        SELECT symbol, end_date, all_ohlcv_dates_present FROM read_parquet('${preSymbolEvents}')
        UNION ALL
        SELECT symbol, end_date, all_ohlcv_dates_present FROM read_parquet('${postSymbolEvents}')
      ) x GROUP BY symbol
    )
    SELECT p.symbol,
           p.total_dates,
           p.dates_present,
           p.coverage_rate,
           (p.coverage_rate = 1.0)                AS all_ohlcv_dates_present,
           COALESCE(s.symbol_event_count, 0)::int         AS symbol_event_count,
           COALESCE(s.symbol_event_count_no_gaps, 0)::int AS symbol_event_count_no_gaps
    FROM prop p LEFT JOIN symbol_events s ON p.symbol = s.symbol
    ORDER BY p.symbol
  `, "symbolSummary.combinedFiles");
}
