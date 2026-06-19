import { describe, it, expect } from "vitest";
import {
	buildTimelineMatrix,
	bucketDate,
	bucketStartDate,
	OUTSIDE_WINDOW_Z,
	DOWNLOAD_ERROR_Z,
} from "../../src/utils/timeline";
import type { PresenceRow, OutsideWindowRow } from "@shared/types";

const p = (symbol: string, date: string, present: boolean): PresenceRow => ({
	symbol,
	date,
	ohlcv_present: present,
});

const o = (symbol: string, date: string): OutsideWindowRow => ({
	symbol,
	date,
});

describe("buildTimelineMatrix", () => {
	it("returns sorted unique dates and matching z-shape (daily 0/1)", () => {
		const presence = [
			p("spy", "2025-01-02", true),
			p("spy", "2025-01-01", false),
			p("qqq", "2025-01-02", true),
		];
		const m = buildTimelineMatrix(presence, [], ["spy", "qqq"], false);
		expect(m.x).toEqual(["2025-01-01", "2025-01-02"]);
		expect(m.y).toEqual(["spy", "qqq"]);
		// Daily resolution: one row per bucket → z is exactly 0 or 1.
		expect(m.z).toEqual([
			[0, 1],
			[null, 1],
		]);
	});

	it("outside-window cells emit the sentinel only when the toggle is on", () => {
		const presence = [p("spy", "2025-01-01", true)];
		const outside = [o("spy", "2025-01-02")];
		const off = buildTimelineMatrix(presence, outside, ["spy"], false);
		expect(off.x).toEqual(["2025-01-01"]);
		expect(off.z).toEqual([[1]]);

		const on = buildTimelineMatrix(presence, outside, ["spy"], true);
		expect(on.x).toEqual(["2025-01-01", "2025-01-02"]);
		expect(on.z).toEqual([[1, OUTSIDE_WINDOW_Z]]);
	});

	it("uses null for a date that is only present in another symbol row", () => {
		const presence = [
			p("spy", "2025-01-01", true),
			p("qqq", "2025-01-02", true),
		];
		const m = buildTimelineMatrix(presence, [], ["spy", "qqq"], false);
		expect(m.x).toEqual(["2025-01-01", "2025-01-02"]);
		expect(m.z).toEqual([
			[1, null],
			[null, 1],
		]);
	});

	it("daily resolution explicit arg matches the default behaviour", () => {
		const presence = [
			p("spy", "2025-01-01", false),
			p("spy", "2025-01-02", true),
		];
		const defaultBehaviour = buildTimelineMatrix(presence, [], ["spy"], false);
		const dailyExplicit = buildTimelineMatrix(
			presence,
			[],
			["spy"],
			false,
			"day",
		);
		expect(dailyExplicit).toEqual(defaultBehaviour);
	});

	it("weekly: a 1-of-5 bucket reports 20% coverage", () => {
		// 2025-01-06 (Mon) through 2025-01-10 (Fri) are all ISO week 2025-W02.
		const presence = [
			p("spy", "2025-01-06", false),
			p("spy", "2025-01-07", false),
			p("spy", "2025-01-08", true),
			p("spy", "2025-01-09", false),
			p("spy", "2025-01-10", false),
		];
		const m = buildTimelineMatrix(presence, [], ["spy"], false, "week");
		expect(m.x).toEqual(["2025-W02"]);
		expect(m.z[0][0]).toBeCloseTo(0.2, 10);
	});

	it("weekly: a 3-of-5 bucket reports 60% coverage", () => {
		const presence = [
			p("spy", "2025-01-06", true),
			p("spy", "2025-01-07", true),
			p("spy", "2025-01-08", false),
			p("spy", "2025-01-09", true),
			p("spy", "2025-01-10", false),
		];
		const m = buildTimelineMatrix(presence, [], ["spy"], false, "week");
		expect(m.x).toEqual(["2025-W02"]);
		expect(m.z[0][0]).toBeCloseTo(0.6, 10);
	});

	it("weekly: a bucket with only absent days reports 0", () => {
		const presence = [
			p("spy", "2025-01-06", false),
			p("spy", "2025-01-07", false),
		];
		const m = buildTimelineMatrix(presence, [], ["spy"], false, "week");
		expect(m.x).toEqual(["2025-W02"]);
		expect(m.z).toEqual([[0]]);
	});

	it("monthly: coverage ignores outside-window rows when in-SymbolEvent rows exist", () => {
		const presence = [
			p("spy", "2025-03-05", false),
			p("spy", "2025-03-15", true),
		];
		const outside = [o("spy", "2025-03-20")]; // ignored — bucket has in-SymbolEvent rows
		const m = buildTimelineMatrix(presence, outside, ["spy"], true, "month");
		expect(m.x).toEqual(["2025-03"]);
		expect(m.z[0][0]).toBeCloseTo(0.5, 10);
	});

	it("monthly: an outside-only bucket emits the sentinel", () => {
		const outside = [o("spy", "2025-03-10"), o("spy", "2025-03-20")];
		const m = buildTimelineMatrix([], outside, ["spy"], true, "month");
		expect(m.x).toEqual(["2025-03"]);
		expect(m.z).toEqual([[OUTSIDE_WINDOW_Z]]);
	});

	it("30day: 60-day span produces two buckets anchored at the earliest date", () => {
		const presence = [
			p("spy", "2025-01-01", true), // bucket 0 starts here
			p("spy", "2025-01-15", false), // bucket 0
			p("spy", "2025-01-30", false), // bucket 0 (day 29)
			p("spy", "2025-01-31", true), // bucket 1 (day 30)
			p("spy", "2025-02-25", false), // bucket 1 (day 55)
		];
		const m = buildTimelineMatrix(presence, [], ["spy"], false, "30day");
		expect(m.x).toEqual(["2025-01-01", "2025-01-31"]);
		// bucket 0: 1 of 3 present = 1/3
		expect(m.z[0][0]).toBeCloseTo(1 / 3, 10);
		// bucket 1: 1 of 2 present = 0.5
		expect(m.z[0][1]).toBeCloseTo(0.5, 10);
	});

	it("bucketStartDate inverts bucketDate at every resolution", () => {
		// day: key is already 'YYYY-MM-DD'
		expect(bucketStartDate("2025-03-15", "day")).toBe("2025-03-15");
		// month: key 'YYYY-MM' → first day of that month
		expect(bucketStartDate("2025-03", "month")).toBe("2025-03-01");
		// 30day: key is already the bucket's start date
		expect(bucketStartDate("2025-01-31", "30day")).toBe("2025-01-31");
		// week: 2025-W02's Monday is 2025-01-06
		expect(bucketStartDate("2025-W02", "week")).toBe("2025-01-06");
		// week edge: ISO 2026-W01's Monday is 2025-12-29 (ISO weeks can start in
		// the previous calendar year)
		expect(bucketStartDate("2026-W01", "week")).toBe("2025-12-29");
	});

	it("bucketDate handles each resolution", () => {
		expect(bucketDate("2025-03-15", "day")).toBe("2025-03-15");
		expect(bucketDate("2025-03-15", "month")).toBe("2025-03");
		// 2025-03-15 is a Saturday in ISO week 2025-W11.
		expect(bucketDate("2025-03-15", "week")).toBe("2025-W11");
		expect(bucketDate("2025-02-10", "30day", "2025-01-01")).toBe("2025-01-31");
	});

	describe("download_error", () => {
		const dw = (
			symbol: string,
			date: string,
			present: boolean,
			downloadError: boolean,
		): PresenceRow => ({
			symbol,
			date,
			ohlcv_present: present,
			download_error: downloadError,
		});

		it("absent + download_error=true at day resolution returns DOWNLOAD_ERROR_Z", () => {
			const presence = [dw("spy", "2025-01-01", false, true)];
			const m = buildTimelineMatrix(presence, [], ["spy"], false, "day");
			expect(m.z[0][0]).toBe(DOWNLOAD_ERROR_Z);
		});

		it("absent + download_error=false at day resolution returns 0 (red)", () => {
			const presence = [dw("spy", "2025-01-01", false, false)];
			const m = buildTimelineMatrix(presence, [], ["spy"], false, "day");
			expect(m.z[0][0]).toBe(0);
		});

		it("absent with no download_error field at day resolution returns 0 (backwards compat)", () => {
			const presence = [p("spy", "2025-01-01", false)];
			const m = buildTimelineMatrix(presence, [], ["spy"], false, "day");
			expect(m.z[0][0]).toBe(0);
		});

		it("absent + download_error=true at week resolution returns coverage ratio (unaffected)", () => {
			// One absent-with-error and one present in the same ISO week
			const presence = [
				dw("spy", "2025-01-06", false, true), // Mon, 2025-W02
				dw("spy", "2025-01-07", true, false), // Tue, 2025-W02
			];
			const m = buildTimelineMatrix(presence, [], ["spy"], false, "week");
			expect(m.x).toEqual(["2025-W02"]);
			expect(m.z[0][0]).toBeCloseTo(0.5, 10);
		});
	});
});
