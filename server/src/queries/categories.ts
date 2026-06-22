import { timedQuery, categoriesParquetPath } from "../db";
import type { SymbolCategory } from "@shared/types";

export async function queryCategories(
	pathOverride?: string,
): Promise<SymbolCategory[]> {
	const file = pathOverride ?? categoriesParquetPath();
	// Guard: empty path means no data source available ("none" state)
	if (!file) return [];
	return timedQuery<SymbolCategory>(
		`SELECT DISTINCT LOWER(symbol) AS symbol, sector, COALESCE("sub-sector", sector) AS sub_sector FROM '${file}' ORDER BY symbol`,
		"categories.query",
	);
}