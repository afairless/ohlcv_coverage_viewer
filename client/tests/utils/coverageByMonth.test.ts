import { describe, it, expect } from "vitest";
import {
	rollingCoverageBySector,
	rollingCoverageBySubSectors,
	UNIVERSE_LABEL,
} from "../../src/utils/coverageByMonth";
import type { ScanIntervalRow, SymbolCategory } from "@shared/types";

const row = (
	symbol: string,
	end_date: string,
	total_dates: number,
	dates_present: number,
): ScanIntervalRow => ({
	symbol,
	end_date,
	total_dates,
	dates_present,
	all_ohlcv_dates_present: dates_present === total_dates,
});

const cat = (
	symbol: string,
	sector: string,
	sub_sector: string,
): SymbolCategory => ({
	symbol,
	sector,
	sub_sector,
});

// ---------------------------------------------------------------------------
// rollingCoverageBySector
// ---------------------------------------------------------------------------
describe("rollingCoverageBySector", () => {
	it("emits an empty universe group when there are no rows", () => {
		const groups = rollingCoverageBySector([], []);
		expect(groups).toHaveLength(1);
		expect(groups[0]).toEqual({
			name: UNIVERSE_LABEL,
			months: [],
			coverage: [],
		});
	});

	it("aggregates one symbol in one sector", () => {
		const rows = [
			row("spy", "2025-01-15", 10, 8),
			row("spy", "2025-02-15", 10, 5),
		];
		const groups = rollingCoverageBySector(rows, [
			cat("spy", "Finance", "ETFs"),
		]);
		expect(groups.map((g) => g.name)).toEqual([UNIVERSE_LABEL, "Finance"]);
		for (const g of groups) {
			expect(g.months).toEqual(["2025-01", "2025-02"]);
			expect(g.coverage[0]).toBeCloseTo(0.8, 10);
			expect(g.coverage[1]).toBeCloseTo(0.5, 10);
		}
	});

	it("doesn't double-count the universe when a symbol has two sectors", () => {
		const rows = [row("nugt", "2025-01-15", 10, 4)];
		const groups = rollingCoverageBySector(rows, [
			cat("nugt", "Mining", "Gold Mining"),
			cat("nugt", "ETFs", "Leveraged ETF"),
		]);
		expect(groups.map((g) => g.name)).toEqual([
			UNIVERSE_LABEL,
			"ETFs",
			"Mining",
		]);
		// Universe sees one row totaling 10/4 → coverage 0.4
		expect(groups[0].coverage).toEqual([0.4]);
		// Both sector lines see the same row independently
		expect(groups[1].coverage).toEqual([0.4]);
		expect(groups[2].coverage).toEqual([0.4]);
	});

	it("symbols missing from the categories file contribute to the universe only", () => {
		const rows = [
			row("foo", "2025-01-15", 10, 9),
			row("spy", "2025-01-20", 10, 10),
		];
		const groups = rollingCoverageBySector(rows, [
			cat("spy", "Finance", "ETFs"),
		]);
		expect(groups.map((g) => g.name)).toEqual([
			UNIVERSE_LABEL,
			"Finance",
		]);
		// Universe: 19 of 20 → 0.95
		expect(groups[0].coverage[0]).toBeCloseTo(0.95, 10);
		// Sector: only spy's 10/10
		expect(groups[1].coverage[0]).toBe(1);
	});

	it("returns sectors alphabetically after the universe", () => {
		const rows = [
			row("a", "2025-01-15", 1, 1),
			row("b", "2025-01-15", 1, 1),
			row("c", "2025-01-15", 1, 1),
		];
		const groups = rollingCoverageBySector(rows, [
			cat("a", "Zeta", "Z1"),
			cat("b", "Alpha", "A1"),
			cat("c", "Mu", "M1"),
		]);
		expect(groups.map((g) => g.name)).toEqual([
			UNIVERSE_LABEL,
			"Alpha",
			"Mu",
			"Zeta",
		]);
	});

	it("handles multiple sectors with multiple symbols", () => {
		const rows = [
			row("spy", "2025-01-15", 10, 8),
			row("spy", "2025-02-15", 10, 5),
			row("qqq", "2025-01-15", 10, 7),
			row("nugt", "2025-01-15", 10, 3),
		];
		const groups = rollingCoverageBySector(rows, [
			cat("spy", "Finance", "ETFs"),
			cat("qqq", "Finance", "Tech ETFs"),
			cat("nugt", "Mining", "Gold"),
		]);
		expect(groups.map((g) => g.name)).toEqual([
			UNIVERSE_LABEL,
			"Finance",
			"Mining",
		]);
	});
});

// ---------------------------------------------------------------------------
// rollingCoverageBySubSectors
// ---------------------------------------------------------------------------
describe("rollingCoverageBySubSectors", () => {
	it("returns empty array when sector has no symbols", () => {
		const rows = [row("spy", "2025-01-15", 10, 8)];
		const groups = rollingCoverageBySubSectors(rows, [], "Finance");
		expect(groups).toHaveLength(0);
	});

	it("returns sub-sector groups for a single sector", () => {
		const rows = [
			row("spy", "2025-01-15", 10, 8),
			row("qqq", "2025-01-15", 10, 7),
		];
		const groups = rollingCoverageBySubSectors(
			rows,
			[
				cat("spy", "Finance", "ETFs"),
				cat("qqq", "Finance", "Tech ETFs"),
			],
			"Finance",
		);
		expect(groups.map((g) => g.name)).toEqual(["ETFs", "Tech ETFs"]);
	});

	it("skips symbols with empty/null sub_sector", () => {
		const rows = [row("spy", "2025-01-15", 10, 8)];
		const groups = rollingCoverageBySubSectors(
			rows,
			[
				{ symbol: "spy", sector: "Finance", sub_sector: "" },
			],
			"Finance",
		);
		expect(groups).toHaveLength(0);
	});

	it("only returns groups for the requested sector", () => {
		const rows = [
			row("spy", "2025-01-15", 10, 8),
			row("nugt", "2025-01-15", 10, 3),
		];
		const groups = rollingCoverageBySubSectors(
			rows,
			[
				cat("spy", "Finance", "ETFs"),
				cat("nugt", "Mining", "Gold"),
			],
			"Finance",
		);
		expect(groups).toHaveLength(1);
		expect(groups[0].name).toBe("ETFs");
	});

	it("returns sub-sectors alphabetically", () => {
		const rows = [
			row("a", "2025-01-15", 1, 1),
			row("b", "2025-01-15", 1, 1),
			row("c", "2025-01-15", 1, 1),
		];
		const groups = rollingCoverageBySubSectors(
			rows,
			[
				cat("a", "SectorX", "Zeta"),
				cat("b", "SectorX", "Alpha"),
				cat("c", "SectorX", "Mu"),
			],
			"SectorX",
		);
		expect(groups.map((g) => g.name)).toEqual(["Alpha", "Mu", "Zeta"]);
	});

	it("correctly aggregates coverage for sub-sector groups", () => {
		const rows = [
			row("spy", "2025-01-15", 10, 8),
			row("spy", "2025-02-15", 10, 5),
			row("qqq", "2025-01-15", 10, 7),
			row("qqq", "2025-02-15", 10, 6),
		];
		const groups = rollingCoverageBySubSectors(
			rows,
			[
				cat("spy", "Finance", "ETFs"),
				cat("qqq", "Finance", "Tech ETFs"),
			],
			"Finance",
		);
		expect(groups).toHaveLength(2);
		expect(groups[0].months).toEqual(["2025-01", "2025-02"]);
		expect(groups[0].coverage[0]).toBeCloseTo(0.8, 10);
		expect(groups[0].coverage[1]).toBeCloseTo(0.5, 10);
		expect(groups[1].coverage[0]).toBeCloseTo(0.7, 10);
		expect(groups[1].coverage[1]).toBeCloseTo(0.6, 10);
	});


});