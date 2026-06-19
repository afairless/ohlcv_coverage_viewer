import { existsSync } from "fs";
import { query, prePath, postPath } from "../db";
import type { OutsideWindowRow, WindowConfig } from "@shared/types";

export interface OutsideWindowOverride {
	preFile?: string;
	postFile?: string;
}

export async function queryOutsideWindow(
	config: WindowConfig,
	symbols: string[] | null,
	override?: OutsideWindowOverride,
	dataset?: string,
): Promise<OutsideWindowRow[]> {
	const { pre, post } = config;
	const where = symbols
		? `WHERE symbol IN (${symbols.map((s) => `'${s}'`).join(", ")})`
		: "";

	if (pre && !post) {
		const file =
			override?.preFile ?? prePath(pre, "ohlcv_with_no_scan_date_match_df", undefined, dataset);
		if (!existsSync(file)) return [];
		return singleFile(file, where);
	}

	if (!pre && post) {
		const file =
			override?.postFile ?? postPath(post, "ohlcv_with_no_scan_date_match_df", undefined, dataset);
		if (!existsSync(file)) return [];
		return singleFile(file, where);
	}

	const preFile =
		override?.preFile ?? prePath(pre!, "ohlcv_with_no_scan_date_match_df", undefined, dataset);
	const postFile =
		override?.postFile ?? postPath(post!, "ohlcv_with_no_scan_date_match_df", undefined, dataset);
	const preOK = existsSync(preFile);
	const postOK = existsSync(postFile);
	if (preOK && postOK) return combinedFiles(preFile, postFile, where);
	if (preOK) return singleFile(preFile, where);
	if (postOK) return singleFile(postFile, where);
	return [];
}

function singleFile(file: string, where: string) {
	return query<OutsideWindowRow>(`
    SELECT symbol, date::varchar AS date
    FROM read_parquet('${file}')
    ${where}
    ORDER BY symbol, date
  `);
}

function combinedFiles(preFile: string, postFile: string, where: string) {
	return query<OutsideWindowRow>(`
    SELECT DISTINCT symbol, date::varchar AS date
    FROM (
      SELECT symbol, date FROM read_parquet('${preFile}')
      UNION ALL
      SELECT symbol, date FROM read_parquet('${postFile}')
    ) x
    ${where}
    ORDER BY symbol, date
  `);
}
