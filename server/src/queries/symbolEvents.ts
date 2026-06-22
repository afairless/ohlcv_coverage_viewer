import { existsSync } from "fs";
import { timedQuery, prePath, postPath } from "../db";
import { log } from "../logger";
import type { SymbolEventRow, WindowConfig } from "@shared/types";

export interface SymbolEventsOverride {
	preFile?: string;
	postFile?: string;
}

export async function querySymbolEvents(
	config: WindowConfig,
	symbols: string[] | null,
	override?: SymbolEventsOverride,
	dataset?: string,
): Promise<SymbolEventRow[]> {
	const { pre, post } = config;
	const where = symbols
		? `WHERE symbol IN (${symbols.map((s) => `'${s}'`).join(", ")})`
		: "";

	if (pre && !post) {
		const file = override?.preFile ?? prePath(pre, "ohlcv_present_by_scan_df", undefined, dataset);
		if (!existsSync(file)) {
			log("debug", "parquet", { file, status: "missing", fn: "querySymbolEvents" });
			return [];
		}
		return singleFile(file, where);
	}

	if (!pre && post) {
		const file =
			override?.postFile ?? postPath(post, "ohlcv_present_by_scan_df", undefined, dataset);
		if (!existsSync(file)) {
			log("debug", "parquet", { file, status: "missing", fn: "querySymbolEvents" });
			return [];
		}
		return singleFile(file, where);
	}

	const preFile =
		override?.preFile ?? prePath(pre!, "ohlcv_present_by_scan_df", undefined, dataset);
	const postFile =
		override?.postFile ?? postPath(post!, "ohlcv_present_by_scan_df", undefined, dataset);
	const preOK = existsSync(preFile);
	const postOK = existsSync(postFile);
	if (!preOK && !postOK) {
		log("debug", "parquet", { file: preFile, status: "missing", fn: "querySymbolEvents" });
		return [];
	}
	if (preOK && postOK) return combinedFiles(preFile, postFile, where);
	if (preOK) return singleFile(preFile, where);
	if (postOK) return singleFile(postFile, where);
	return [];
}

function singleFile(file: string, where: string) {
	return timedQuery<SymbolEventRow>(`
    SELECT symbol,
           end_date::varchar               AS end_date,
           total_dates::int                AS total_dates,
           total_dates_ohlcv_present::int  AS dates_present,
           all_ohlcv_dates_present
    FROM read_parquet('${file}')
    ${where}
    ORDER BY symbol, end_date
  `, "symbolEvents.singleFile");
}

function combinedFiles(preFile: string, postFile: string, where: string) {
	return timedQuery<SymbolEventRow>(`
    SELECT symbol,
           end_date::varchar               AS end_date,
           total_dates::int                AS total_dates,
           total_dates_ohlcv_present::int  AS dates_present,
           all_ohlcv_dates_present
    FROM (
      SELECT symbol, end_date, total_dates, total_dates_ohlcv_present, all_ohlcv_dates_present
      FROM read_parquet('${preFile}')
      UNION ALL
      SELECT symbol, end_date, total_dates, total_dates_ohlcv_present, all_ohlcv_dates_present
      FROM read_parquet('${postFile}')
    ) x
    ${where}
    ORDER BY symbol, end_date
  `, "symbolEvents.combinedFiles");
}