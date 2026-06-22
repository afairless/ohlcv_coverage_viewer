import { existsSync } from "fs";
import { query as rawQuery, timedQuery, prePath, postPath } from "../db";
import { log } from "../logger";
import type { PresenceRow, WindowConfig } from "@shared/types";

export interface PresenceDataOverride {
	preFile?: string;
	postFile?: string;
}

/** Check whether a parquet file has a given column via DESCRIBE. */
async function hasColumn(file: string, column: string): Promise<boolean> {
	const rows = await rawQuery<{ column_name: string }>(`
    SELECT column_name
    FROM (DESCRIBE SELECT * FROM read_parquet('${file}'))
    WHERE column_name = '${column}'
  `);
	return rows.length > 0;
}

export async function queryPresenceData(
	config: WindowConfig,
	symbols: string[],
	override?: PresenceDataOverride,
	dataset?: string,
): Promise<PresenceRow[]> {
	const { pre, post } = config;
	const inList = symbols.map((s) => `'${s}'`).join(", ");

	if (pre && !post) {
		const file = override?.preFile ?? prePath(pre, "ohlcv_present_by_date_df", undefined, dataset);
		if (!existsSync(file)) {
			log("debug", "parquet", { file, status: "missing", fn: "queryPresenceData" });
			return [];
		}
		return singleFile(file, inList);
	}

	if (!pre && post) {
		const file =
			override?.postFile ?? postPath(post, "ohlcv_present_by_date_df", undefined, dataset);
		if (!existsSync(file)) {
			log("debug", "parquet", { file, status: "missing", fn: "queryPresenceData" });
			return [];
		}
		return singleFile(file, inList);
	}

	const preFile =
		override?.preFile ?? prePath(pre!, "ohlcv_present_by_date_df", undefined, dataset);
	const postFile =
		override?.postFile ?? postPath(post!, "ohlcv_present_by_date_df", undefined, dataset);

	const preOK = existsSync(preFile);
	const postOK = existsSync(postFile);
	if (!preOK && !postOK) {
		log("debug", "parquet", { file: preFile, status: "missing", fn: "queryPresenceData" });
		return [];
	}
	if (preOK && postOK) return combinedFiles(preFile, postFile, inList);
	if (preOK) return singleFile(preFile, inList);
	if (postOK) return singleFile(postFile, inList);
	return [];
}

async function singleFile(
	file: string,
	inList: string,
): Promise<PresenceRow[]> {
	const hasDownloadError = await hasColumn(file, "download_error");
	if (hasDownloadError) {
		return timedQuery<PresenceRow>(`
      SELECT symbol,
             date::varchar AS date,
             ohlcv_present,
             COALESCE(download_error, false) AND NOT ohlcv_present AS download_error
      FROM read_parquet('${file}')
      WHERE symbol IN (${inList})
      ORDER BY symbol, date
    `, "presenceData.singleFile");
	}
	return timedQuery<PresenceRow>(`
    SELECT symbol,
           date::varchar AS date,
           ohlcv_present
    FROM read_parquet('${file}')
    WHERE symbol IN (${inList})
    ORDER BY symbol, date
  `, "presenceData.singleFile");
}

async function combinedFiles(
	preFile: string,
	postFile: string,
	inList: string,
): Promise<PresenceRow[]> {
	const preHasCol = await hasColumn(preFile, "download_error");
	const postHasCol = await hasColumn(postFile, "download_error");

	if (preHasCol && postHasCol) {
		return timedQuery<PresenceRow>(`
      SELECT symbol,
             date::varchar AS date,
             MAX(ohlcv_present::int)::boolean AS ohlcv_present,
             BOOL_OR(COALESCE(download_error, false))
               AND NOT MAX(ohlcv_present::int)::boolean AS download_error
      FROM (
        SELECT symbol, date, ohlcv_present, download_error FROM read_parquet('${preFile}')
        WHERE symbol IN (${inList})
        UNION ALL
        SELECT symbol, date, ohlcv_present, download_error FROM read_parquet('${postFile}')
        WHERE symbol IN (${inList})
      ) x
      GROUP BY symbol, date
      ORDER BY symbol, date
    `, "presenceData.combinedFiles");
	}

	// Fallback: if either file lacks the column, omit download_error
	return timedQuery<PresenceRow>(`
    SELECT symbol,
           date::varchar AS date,
           MAX(ohlcv_present::int)::boolean AS ohlcv_present
    FROM (
      SELECT symbol, date, ohlcv_present FROM read_parquet('${preFile}')
      WHERE symbol IN (${inList})
      UNION ALL
      SELECT symbol, date, ohlcv_present FROM read_parquet('${postFile}')
      WHERE symbol IN (${inList})
    ) x
    GROUP BY symbol, date
    ORDER BY symbol, date
  `, "presenceData.combinedFiles");
}