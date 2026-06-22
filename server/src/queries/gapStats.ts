import { existsSync } from "fs";
import { timedQuery, prePath, postPath } from "../db";
import { log } from "../logger";
import type { GapStatsRow, WindowConfig } from "@shared/types";

export interface GapStatsOverride {
	preFile?: string;
	postFile?: string;
}

export async function queryGapStats(
	config: WindowConfig,
	override?: GapStatsOverride,
	dataset?: string,
): Promise<GapStatsRow[]> {
	const { pre, post } = config;

	if (pre && !post) {
		const file = override?.preFile ?? prePath(pre, "ohlcv_present_by_date_df", undefined, dataset);
		if (!existsSync(file)) {
			log("debug", "parquet", { file, status: "missing", fn: "queryGapStats" });
			return [];
		}
		return singleFile(file);
	}

	if (!pre && post) {
		const file =
			override?.postFile ?? postPath(post, "ohlcv_present_by_date_df", undefined, dataset);
		if (!existsSync(file)) {
			log("debug", "parquet", { file, status: "missing", fn: "queryGapStats" });
			return [];
		}
		return singleFile(file);
	}

	const preFile =
		override?.preFile ?? prePath(pre!, "ohlcv_present_by_date_df", undefined, dataset);
	const postFile =
		override?.postFile ?? postPath(post!, "ohlcv_present_by_date_df", undefined, dataset);
	const preOK = existsSync(preFile);
	const postOK = existsSync(postFile);
	if (!preOK && !postOK) {
		log("debug", "parquet", { file: preFile, status: "missing", fn: "queryGapStats" });
		return [];
	}
	if (preOK && postOK) return combinedFiles(preFile, postFile);
	if (preOK) return singleFile(preFile);
	if (postOK) return singleFile(postFile);
	return [];
}

function singleFile(file: string) {
	return timedQuery<GapStatsRow>(`
    WITH labeled AS (
      -- Gaps-and-islands: the difference of the two row numbers is constant
      -- within a run of consecutive same-value (ohlcv_present) rows. Critical
      -- subtlety — the WHERE filter must be applied AFTER the window
      -- functions; if we filter to NOT ohlcv_present first, both ROW_NUMBER()s
      -- run on the same filtered set and the island id collapses to a single
      -- value per symbol.
      SELECT symbol, date, ohlcv_present,
             ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY date) -
             ROW_NUMBER() OVER (PARTITION BY symbol, ohlcv_present ORDER BY date)
               AS island_id
      FROM read_parquet('${file}')
    ),
    absent_runs AS (
      SELECT symbol, COUNT(*) AS run_trade_days
      FROM labeled
      WHERE NOT ohlcv_present
      GROUP BY symbol, island_id
    )
    SELECT symbol,
           MAX(run_trade_days)::int    AS longest_gap,
           COUNT(*)::int               AS n_gaps,
           AVG(run_trade_days)::double AS mean_gap_length
    FROM absent_runs
    GROUP BY symbol
    ORDER BY symbol
  `, "gapStats.singleFile");
}

function combinedFiles(preFile: string, postFile: string) {
	return timedQuery<GapStatsRow>(`
    WITH merged AS (
      SELECT symbol, date, MAX(ohlcv_present::int)::boolean AS ohlcv_present
      FROM (
        SELECT symbol, date, ohlcv_present FROM read_parquet('${preFile}')
        UNION ALL
        SELECT symbol, date, ohlcv_present FROM read_parquet('${postFile}')
      ) x GROUP BY symbol, date
    ),
    labeled AS (
      SELECT symbol, date, ohlcv_present,
             ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY date) -
             ROW_NUMBER() OVER (PARTITION BY symbol, ohlcv_present ORDER BY date)
               AS island_id
      FROM merged
    ),
    absent_runs AS (
      SELECT symbol, COUNT(*) AS run_trade_days
      FROM labeled
      WHERE NOT ohlcv_present
      GROUP BY symbol, island_id
    )
    SELECT symbol,
           MAX(run_trade_days)::int    AS longest_gap,
           COUNT(*)::int               AS n_gaps,
           AVG(run_trade_days)::double AS mean_gap_length
    FROM absent_runs
    GROUP BY symbol
    ORDER BY symbol
  `, "gapStats.combinedFiles");
}
