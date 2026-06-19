import type { PresenceRow, OutsideWindowRow } from "@shared/types";

export interface TimelineMatrix {
	x: string[];
	y: string[];
	z: (number | null)[][];
}

export type TimelineResolution = "day" | "week" | "month" | "30day";

const MS_PER_DAY = 86_400_000;

// ISO 8601 week number using the "shift to Thursday" trick. Returns the ISO
// week year (not necessarily the calendar year) plus the 1-based week index.
function isoWeek(d: Date): { year: number; week: number } {
	const date = new Date(
		Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
	);
	const dayNum = date.getUTCDay() || 7;
	date.setUTCDate(date.getUTCDate() + 4 - dayNum);
	const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
	const week = Math.ceil(
		((date.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7,
	);
	return { year: date.getUTCFullYear(), week };
}

function pad2(n: number): string {
	return n < 10 ? `0${n}` : String(n);
}

function parseISODate(s: string): Date {
	// 'YYYY-MM-DD' as UTC midnight, so arithmetic doesn't drift by TZ offset.
	return new Date(`${s}T00:00:00Z`);
}

function formatISODate(d: Date): string {
	return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Compute the bucket key for a given ISO date string under a resolution.
 *  `anchor` (a 'YYYY-MM-DD' date string) is required for `'30day'` and ignored
 *  otherwise; it is the earliest date in the data set. */
export function bucketDate(
	date: string,
	resolution: TimelineResolution,
	anchor?: string,
): string {
	if (resolution === "day") return date;
	if (resolution === "month") return date.slice(0, 7);
	if (resolution === "week") {
		const { year, week } = isoWeek(parseISODate(date));
		return `${year}-W${pad2(week)}`;
	}
	// '30day' — anchor at the earliest observed date and emit the start of the
	// 30-day bucket as 'YYYY-MM-DD'. Anchor is required; callers compute it
	// once per matrix build.
	if (!anchor) throw new Error("bucketDate('30day') requires an anchor");
	const a = parseISODate(anchor);
	const d = parseISODate(date);
	const daysSinceAnchor = Math.floor((d.getTime() - a.getTime()) / MS_PER_DAY);
	const bucketIndex = Math.floor(daysSinceAnchor / 30);
	const start = new Date(a.getTime() + bucketIndex * 30 * MS_PER_DAY);
	return formatISODate(start);
}

/** Inverse of `bucketDate`: given a bucket key, return the first calendar
 *  day in that bucket as a 'YYYY-MM-DD' string. Used to render Plot E on a
 *  date-typed x-axis so it can align with Plot F. */
export function bucketStartDate(
	key: string,
	resolution: TimelineResolution,
): string {
	if (resolution === "day" || resolution === "30day") return key;
	if (resolution === "month") return `${key}-01`;
	// 'week': key is 'YYYY-Www'. Compute the Monday of that ISO week:
	//   Jan 4 is always in ISO week 1; walk back to its Monday; offset by
	//   (weekNumber - 1) * 7 days.
	const m = /^(\d{4})-W(\d{2})$/.exec(key);
	if (!m) throw new Error(`bucketStartDate: bad week key ${key}`);
	const year = Number(m[1]);
	const week = Number(m[2]);
	const jan4 = new Date(Date.UTC(year, 0, 4));
	const jan4Day = jan4.getUTCDay() || 7;
	const week1Monday = new Date(jan4.getTime() - (jan4Day - 1) * MS_PER_DAY);
	const target = new Date(week1Monday.getTime() + (week - 1) * 7 * MS_PER_DAY);
	return formatISODate(target);
}

function earliestDate(
	presenceRows: PresenceRow[],
	outsideRows: OutsideWindowRow[],
	includeOutside: boolean,
): string | undefined {
	let min: string | undefined;
	for (const r of presenceRows) {
		if (!min || r.date < min) min = r.date;
	}
	if (includeOutside) {
		for (const r of outsideRows) {
			if (!min || r.date < min) min = r.date;
		}
	}
	return min;
}

/** Sentinel z-value for buckets that contain only outside-SymbolEvent window dates.
 *  The heatmap colorscale maps this to gray. Coverage ratios live in [0, 1]. */
export const OUTSIDE_WINDOW_Z = -1;

/** Sentinel z-value for daily-resolution buckets where OHLCV data is absent
 *  due to a download error. The heatmap colorscale maps this to black. */
export const DOWNLOAD_ERROR_Z = -2;

export function buildTimelineMatrix(
	presenceRows: PresenceRow[],
	outsideRows: OutsideWindowRow[],
	symbols: string[],
	showOutsideWindow: boolean,
	resolution: TimelineResolution = "day",
): TimelineMatrix {
	const anchor =
		resolution === "30day"
			? earliestDate(presenceRows, outsideRows, showOutsideWindow)
			: undefined;

	const bucket = (date: string) => bucketDate(date, resolution, anchor);

	// Per (symbol, bucket): how many in-SymbolEvent days were present out of how many
	// in-SymbolEvent days total. Coverage = present / total ∈ [0, 1]. Outside-window
	// rows aren't part of the denominator — they only matter when the bucket
	// has no in-SymbolEvent rows at all (then we fall through to the gray sentinel).
	const buckets = new Set<string>();
	const inScanCounts = new Map<
		string,
		{ present: number; total: number; absentWithError: boolean }
	>();
	const outsideOnly = new Set<string>();

	for (const r of presenceRows) {
		const b = bucket(r.date);
		buckets.add(b);
		const key = `${r.symbol}|${b}`;
		const cur = inScanCounts.get(key) ?? {
			present: 0,
			total: 0,
			absentWithError: false,
		};
		cur.total++;
		if (r.ohlcv_present) cur.present++;
		if (resolution === "day" && r.download_error) cur.absentWithError = true;
		inScanCounts.set(key, cur);
	}

	if (showOutsideWindow) {
		for (const r of outsideRows) {
			const b = bucket(r.date);
			buckets.add(b);
			outsideOnly.add(`${r.symbol}|${b}`);
		}
	}

	const x = Array.from(buckets).sort();
	const z = symbols.map((sym) =>
		x.map((b) => {
			const key = `${sym}|${b}`;
			const inScan = inScanCounts.get(key);
			if (inScan && inScan.absentWithError) return DOWNLOAD_ERROR_Z;
			if (inScan && inScan.total > 0) return inScan.present / inScan.total;
			if (showOutsideWindow && outsideOnly.has(key)) return OUTSIDE_WINDOW_Z;
			return null;
		}),
	);

	return { x, y: symbols, z };
}
