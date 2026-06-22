import { existsSync } from "fs";
import { timedQuery, prePath, postPath } from "../db";
import { log } from "../logger";
import type { YearMonthCoverageRow, WindowConfig } from "@shared/types";

export interface YearMonthCoverageOverride {
	preFile?: string;
	postFile?: string;
}

export async function queryYearMonthCoverage(
	config: WindowConfig,
	symbols: string[] | null = null,
	override?: YearMonthCoverageOverride,
	dataset?: string,
): Promise<YearMonthCoverageRow[]> {
	const { pre, post } = config;
	const where = symbols
		? `WHERE symbol IN (${symbols.map((s) => `'${s}'`).join(", ")})`
		: "";

	if (pre && !post) {
		const file = override?.preFile ?? prePath(pre, "ohlcv_present_by_date_df", undefined, dataset);
		if (!existsSync(file)) {
			log("debug", "parquet", { file, status: "missing", fn: "queryYearMonthCoverage" });
			return [];
		}
		return singleFile(file, where);
	}

	if (!pre && post) {
		const file =
			override?.postFile ?? postPath(post, "ohlcv_present_by_date_df", undefined, dataset);
		if (!existsSync(file)) {
			log("debug", "parquet", { file, status: "missing", fn: "queryYearMonthCoverage" });
			return [];
		}
		return singleFile(file, where);
	}

	const preFile =
		override?.preFile ?? prePath(pre!, "ohlcv_present_by_date_df", undefined, dataset);
	const postFile =
		override?.postFile ?? postPath(post!, "ohlcv_present_by_date_df", undefined, dataset);
	const preOK = existsSync(preFile);
	const postOK = existsSync(postFile);
	if (!preOK && !postOK) {
		log("debug", "parquet", { file: preFile, status: "missing", fn: "queryYearMonthCoverage" });
		return [];
	}
	if (preOK && postOK) return combinedFiles(preFile, postFile, where);
	if (preOK) return singleFile(preFile, where);
	if (postOK) return singleFile(postFile, where);
	return [];
}

function singleFile(file: string, where: string) {
	return timedQuery<YearMonthCoverageRow>(`
    SELECT strftime(date, '%Y-%m')      AS year_month,
           AVG(ohlcv_present::double)   AS coverage_rate
    FROM read_parquet('${file}')
    ${where}
    GROUP BY year_month
    ORDER BY year_month
  `, "yearMonthCoverage.singleFile");
}

function combinedFiles(preFile: string, postFile: string, where: string) {
	return timedQuery<YearMonthCoverageRow>(`
    SELECT strftime(date, '%Y-%m')    AS year_month,
           AVG(ohlcv_present::double) AS coverage_rate
    FROM (
      SELECT symbol, date, MAX(ohlcv_present::int)::boolean AS ohlcv_present
      FROM (
        SELECT symbol, date, ohlcv_present FROM read_parquet('${preFile}')
        UNION ALL
        SELECT symbol, date, ohlcv_present FROM read_parquet('${postFile}')
      ) x GROUP BY symbol, date
    ) deduped
    ${where}
    GROUP BY year_month
    ORDER BY year_month
  `, "yearMonthCoverage.combinedFiles");
}