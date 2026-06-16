import type { ScanIntervalRow, SymbolCategory } from "@shared/types";

export interface MonthlyCoverageGroup {
	/** Trace name shown in the Plotly legend. */
	name: string;
	/** Sorted 'YYYY-MM' month keys that contain at least one row for this group. */
	months: string[];
	/** Parallel to `months`; values are in [0, 1] (Σ present ÷ Σ total). */
	coverage: number[];
}

/** Universe label — the aggregate line for all symbols. */
export const UNIVERSE_LABEL = "all symbols";

interface Bucket {
	present: number;
	total: number;
}

function addToBucket(
	bucketMap: Map<string, Bucket>,
	month: string,
	row: ScanIntervalRow,
): void {
	const b = bucketMap.get(month) ?? { present: 0, total: 0 };
	b.present += row.dates_present;
	b.total += row.total_dates;
	bucketMap.set(month, b);
}

function bucketsToGroup(
	name: string,
	m: Map<string, Bucket>,
): MonthlyCoverageGroup {
	const months = [...m.keys()].sort();
	return {
		name,
		months,
		coverage: months.map((mo) => {
			const b = m.get(mo)!;
			return b.total > 0 ? b.present / b.total : 0;
		}),
	};
}

/**
 * Aggregate scan-interval rows into monthly coverage traces, one for the
 * whole universe and one per **sector** found in `categories`.
 *
 * - Symbols can belong to multiple sectors; their rows contribute to each
 *   sector's aggregate independently.
 * - The universe aggregate counts each row exactly once regardless of how
 *   many sectors its symbol has.
 * - Symbols not present in `categories` still contribute to the universe
 *   line but not to any sector line.
 * - Groups are returned in alphabetical sector order after the universe. */
export function rollingCoverageBySector(
	rows: ScanIntervalRow[],
	categories: SymbolCategory[],
): MonthlyCoverageGroup[] {
	// symbol → list of sectors (deduped)
	const symbolToSectors = new Map<string, string[]>();
	for (const { symbol, sector } of categories) {
		const arr = symbolToSectors.get(symbol) ?? [];
		if (!arr.includes(sector)) arr.push(sector);
		symbolToSectors.set(symbol, arr);
	}

	const universe = new Map<string, Bucket>();
	const perSector = new Map<string, Map<string, Bucket>>();

	for (const r of rows) {
		const month = r.end_date.slice(0, 7);
		addToBucket(universe, month, r);
		const sectors = symbolToSectors.get(r.symbol);
		if (!sectors) continue;
		for (const sec of sectors) {
			let sm = perSector.get(sec);
			if (!sm) {
				sm = new Map<string, Bucket>();
				perSector.set(sec, sm);
			}
			addToBucket(sm, month, r);
		}
	}

	const groups: MonthlyCoverageGroup[] = [
		bucketsToGroup(UNIVERSE_LABEL, universe),
	];
	for (const sec of [...perSector.keys()].sort()) {
		groups.push(bucketsToGroup(sec, perSector.get(sec)!));
	}
	return groups;
}

/**
 * Aggregate scan-interval rows into monthly coverage traces for sub-sectors
 * within a **single** sector. Returns one group per sub-sector that has at
 * least one contributing row.
 *
 * **Sub-sector skipping rule:** Rows whose symbol has a valid `sector` matching
 * the requested sector but an empty or null `sub_sector` are skipped. Such
 * symbols contribute to the sector aggregate (via `rollingCoverageBySector`)
 * but not to any sub-sector trace.
 *
 * No universe trace is included — this is only called as part of the drill-down
 * for an already-expanded sector. Groups are returned in alphabetical
 * sub-sector order.
 *
 * @returns Empty array when the sector has no symbols or no rows match. */
export function rollingCoverageBySubSectors(
	rows: ScanIntervalRow[],
	categories: SymbolCategory[],
	sector: string,
): MonthlyCoverageGroup[] {
	// symbol → sub-sector (first non-empty per symbol; skip empty/null)
	const symbolToSub = new Map<string, string>();
	for (const { symbol, sector: sec, sub_sector } of categories) {
		if (sec !== sector) continue;
		if (!sub_sector) continue;
		if (!symbolToSub.has(symbol)) {
			symbolToSub.set(symbol, sub_sector);
		}
	}

	const perSub = new Map<string, Map<string, Bucket>>();

	for (const r of rows) {
		const sub = symbolToSub.get(r.symbol);
		if (!sub) continue;
		const month = r.end_date.slice(0, 7);
		let sm = perSub.get(sub);
		if (!sm) {
			sm = new Map<string, Bucket>();
			perSub.set(sub, sm);
		}
		addToBucket(sm, month, r);
	}

	const groups: MonthlyCoverageGroup[] = [];
	for (const sub of [...perSub.keys()].sort()) {
		groups.push(bucketsToGroup(sub, perSub.get(sub)!));
	}
	return groups;
}
