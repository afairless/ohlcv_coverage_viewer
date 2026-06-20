import { describe, it, expect, beforeEach } from "vitest";
import { useFilterStore } from "../../src/store/filterStore";

beforeEach(() => {
	// Hard reset to a truly fresh uninitialized state.
	// resetAll() preserves window selection; here we want a blank slate.
	useFilterStore.setState(useFilterStore.getInitialState());
});

describe("useFilterStore", () => {
	it("starts uninitialized with null windows", () => {
		const state = useFilterStore.getState();
		expect(state._initialized).toBe(false);
		expect(state.pre).toBeNull();
		expect(state.post).toBeNull();
		expect(state.coverageRange).toEqual([0, 1]);
		expect(state.selectedSymbols).toEqual([]);
	});

	it("toggleSymbol adds and removes", () => {
		const { toggleSymbol } = useFilterStore.getState();
		toggleSymbol("spy");
		expect(useFilterStore.getState().selectedSymbols).toEqual(["spy"]);
		toggleSymbol("qqq");
		expect(useFilterStore.getState().selectedSymbols).toEqual(["spy", "qqq"]);
		toggleSymbol("spy");
		expect(useFilterStore.getState().selectedSymbols).toEqual(["qqq"]);
	});

	it("resetAll preserves window selection and re-activates queries", () => {
		const s = useFilterStore.getState();
		s.initializeWindows("4w", "1d");
		s.setSelectedSymbols(["x"]);
		s.setCoverageRange([0.5, 0.75]);
		// Change window from what initializeWindows set
		s.setPre("2w");

		s.resetAll();
		const after = useFilterStore.getState();
		// Window selection preserved, still initialized
		expect(after.pre).toBe("2w");
		expect(after.post).toBe("1d");
		expect(after._initialized).toBe(true);
		// Other defaults restored
		expect(after.selectedSymbols).toEqual([]);
		expect(after.coverageRange).toEqual([0, 1]);
		expect(after.activeSymbol).toBeNull();
	});

	it("setPre/setPost guard activates only after initialization", () => {
		const s = useFilterStore.getState();
		// Before initialization: setting both to null is allowed
		expect(s._initialized).toBe(false);
		s.setPre(null);
		expect(useFilterStore.getState().pre).toBeNull();
		s.setPost(null);
		expect(useFilterStore.getState().post).toBeNull();

		// Initialize with some values
		s.initializeWindows("24w", "1d");
		expect(useFilterStore.getState()._initialized).toBe(true);
		expect(useFilterStore.getState().pre).toBe("24w");
		expect(useFilterStore.getState().post).toBe("1d");

		// After initialization: setting one to null is allowed when the other
		// is still set
		s.setPre(null);
		expect(useFilterStore.getState().pre).toBeNull();
		expect(useFilterStore.getState().post).toBe("1d");

		// Setting post=null is blocked because both would be null
		s.setPost(null);
		expect(useFilterStore.getState().post).toBe("1d");

		// But setting post to a value works
		s.setPost("1d");
		expect(useFilterStore.getState().pre).toBeNull();
		expect(useFilterStore.getState().post).toBe("1d");
	});

	it("initializeWindows sets values and marks initialized", () => {
		const s = useFilterStore.getState();
		s.initializeWindows("4w", "1d");
		const after = useFilterStore.getState();
		expect(after.pre).toBe("4w");
		expect(after.post).toBe("1d");
		expect(after._initialized).toBe(true);
	});

	it("initializeWindows handles null defaults", () => {
		const s = useFilterStore.getState();
		s.initializeWindows(null, null);
		const after = useFilterStore.getState();
		expect(after.pre).toBeNull();
		expect(after.post).toBeNull();
		expect(after._initialized).toBe(true);
	});

	it("setters update the right fields", () => {
		const s = useFilterStore.getState();
		s.setTopNMode("highest");
		s.setTopN(5);
		s.setSymbolSearch("sp");
		s.setPlotNScope("selected");
		s.setSymbolEventCountRange([10, 100]);
		const after = useFilterStore.getState();
		expect(after.topNMode).toBe("highest");
		expect(after.topN).toBe(5);
		expect(after.symbolSearch).toBe("sp");
		expect(after.plotNScope).toBe("selected");
		expect(after.symbolEventCountRange).toEqual([10, 100]);
	});

	it("toggleSymbolSort cycles a column: asc → desc → null", () => {
		const s = useFilterStore.getState();
		expect(useFilterStore.getState().symbolSort).toBeNull();
		s.toggleSymbolSort("coverage_pct");
		expect(useFilterStore.getState().symbolSort).toEqual({
			column: "coverage_pct",
			direction: "asc",
		});
		s.toggleSymbolSort("coverage_pct");
		expect(useFilterStore.getState().symbolSort).toEqual({
			column: "coverage_pct",
			direction: "desc",
		});
		s.toggleSymbolSort("coverage_pct");
		expect(useFilterStore.getState().symbolSort).toBeNull();
	});

	it("toggleSymbolSort on a new column resets direction to asc", () => {
		const s = useFilterStore.getState();
		s.toggleSymbolSort("coverage_pct");
		s.toggleSymbolSort("coverage_pct"); // → desc
		s.toggleSymbolSort("symbol"); // different column
		expect(useFilterStore.getState().symbolSort).toEqual({
			column: "symbol",
			direction: "asc",
		});
	});

	it("setActiveSymbol stores the value; resetAll clears non-window state", () => {
		const s = useFilterStore.getState();
		expect(useFilterStore.getState().activeSymbol).toBeNull();
		s.setActiveSymbol("spy");
		expect(useFilterStore.getState().activeSymbol).toBe("spy");
		s.resetAll();
		expect(useFilterStore.getState().activeSymbol).toBeNull();
	});

	it("symbolEventCountRange defaults to [0, +Infinity]", () => {
		expect(useFilterStore.getState().symbolEventCountRange[0]).toBe(0);
		expect(useFilterStore.getState().symbolEventCountRange[1]).toBe(
			Number.POSITIVE_INFINITY,
		);
	});

	describe("_datasetReady lifecycle", () => {
		it("starts false", () => {
			expect(useFilterStore.getState()._datasetReady).toBe(false);
		});

		it("initializeWindows sets _datasetReady to true", () => {
			const s = useFilterStore.getState();
			s.initializeWindows("4w", "1d");
			expect(useFilterStore.getState()._datasetReady).toBe(true);
		});

		it("setSelectedDataset(newDs) sets _datasetReady to false when dataset changes", () => {
			const s = useFilterStore.getState();
			s.initializeWindows("4w", "1d");
			s.setSelectedDataset("scans");
			expect(useFilterStore.getState()._datasetReady).toBe(false);
		});

		it("setSelectedDataset(sameDs) does not change _datasetReady", () => {
			const s = useFilterStore.getState();
			s.initializeWindows("4w", "1d");
			s.setSelectedDataset("scans");
			// Already false from the previous set; confirm calling with same value preserves
			expect(useFilterStore.getState()._datasetReady).toBe(false);
			s.setSelectedDataset("scans");
			expect(useFilterStore.getState()._datasetReady).toBe(false);
		});

		it("resetAll preserves _datasetReady", () => {
			const s = useFilterStore.getState();
			s.initializeWindows("4w", "1d");
			expect(useFilterStore.getState()._datasetReady).toBe(true);
			s.resetAll();
			expect(useFilterStore.getState()._datasetReady).toBe(true);
		});

		it("resetAll after setSelectedDataset(newDs) keeps _datasetReady false (ordering guard)", () => {
			const s = useFilterStore.getState();
			s.initializeWindows("4w", "1d");
			s.setSelectedDataset("earnings");
			expect(useFilterStore.getState()._datasetReady).toBe(false);
			s.resetAll();
			expect(useFilterStore.getState()._datasetReady).toBe(false);
		});

		it("initializeWindows sets _datasetReady to true even with null defaults", () => {
			const s = useFilterStore.getState();
			s.initializeWindows(null, null);
			expect(useFilterStore.getState()._datasetReady).toBe(true);
		});
	});
});
