import { create } from "zustand";

export type SymbolSortColumn =
	| "symbol"
	| "category"
	| "total_days"
	| "covered_days"
	| "coverage_pct"
	| "missing_days"
	| "symbol_event_count"
	| "symbol_event_count_no_gaps"
	| "symbol_event_no_gaps_pct"
	| "days_gap"
	| "first_date"
	| "last_date";

export interface SymbolSortSpec {
	column: SymbolSortColumn;
	direction: "asc" | "desc";
}

export interface FilterState {
	_initialized: boolean;
	_datasetReady: boolean;
	pre: string | null;
	post: string | null;
	selectedDataset: string | null;
	selectedSymbols: string[];
	selectedCategories: string[];
	coverageRange: [number, number];
	dateRange: [string, string] | null;
	symbolEventCountRange: [number, number];
	gapThreshold1: number;
	gapThreshold2: number;
	topNMode: "highest" | "lowest" | null;
	topN: number;
	symbolSearch: string;
	plotNScope: "filtered" | "selected";
	plotIScope: "filtered" | "selected";
	symbolSort: SymbolSortSpec | null;
	// User-picked active symbol for the Symbol Explorer's per-symbol plots
	// (F, H). May go stale if the user deselects it; `useActiveSymbol`
	// transparently falls back to the first selection in that case.
	activeSymbol: string | null;

	setPre: (p: string | null) => void;
	setPost: (p: string | null) => void;
	setSelectedSymbols: (s: string[]) => void;
	toggleSymbol: (s: string) => void;
	setSelectedCategories: (c: string[]) => void;
	setCoverageRange: (r: [number, number]) => void;
	setDateRange: (r: [string, string] | null) => void;
	setSymbolEventCountRange: (r: [number, number]) => void;
	setGapThreshold1: (n: number) => void;
	setGapThreshold2: (n: number) => void;
	setTopNMode: (m: "highest" | "lowest" | null) => void;
	setTopN: (n: number) => void;
	setSymbolSearch: (s: string) => void;
	setPlotNScope: (s: "filtered" | "selected") => void;
	setPlotIScope: (s: "filtered" | "selected") => void;
	setSymbolSort: (s: SymbolSortSpec | null) => void;
	toggleSymbolSort: (column: SymbolSortColumn) => void;
	setSelectedDataset: (d: string | null) => void;
	setActiveSymbol: (s: string | null) => void;
	initializeWindows: (
		defaultPre: string | null,
		defaultPost: string | null,
	) => void;
	resetAll: () => void;
}

export const DEFAULTS = {
	selectedDataset: null as string | null,
	selectedSymbols: [] as string[],
	selectedCategories: [] as string[],
	coverageRange: [0, 1] as [number, number],
	dateRange: null as [string, string] | null,
	symbolEventCountRange: [0, Number.POSITIVE_INFINITY] as [number, number],
	gapThreshold1: 5,
	gapThreshold2: 21,
	topNMode: null as "highest" | "lowest" | null,
	topN: 20,
	symbolSearch: "",
	plotNScope: "filtered" as "filtered" | "selected",
	plotIScope: "filtered" as "filtered" | "selected",
	symbolSort: null as SymbolSortSpec | null,
	activeSymbol: null as string | null,
};

export const useFilterStore = create<FilterState>((set) => ({
	_initialized: false,
	_datasetReady: false,
	pre: null,
	post: null,
	...DEFAULTS,
	setPre: (p) =>
		set((st) => ({
			pre: p === null && st.post === null && st._initialized ? st.pre : p,
		})),
	setPost: (p) =>
		set((st) => ({
			post: p === null && st.pre === null && st._initialized ? st.post : p,
		})),
	setSelectedSymbols: (s) => set({ selectedSymbols: s }),
	toggleSymbol: (s) =>
		set((st) => ({
			selectedSymbols: st.selectedSymbols.includes(s)
				? st.selectedSymbols.filter((x) => x !== s)
				: [...st.selectedSymbols, s],
		})),
	setSelectedCategories: (c) => set({ selectedCategories: c }),
	setCoverageRange: (r) => set({ coverageRange: r }),
	setDateRange: (r) => set({ dateRange: r }),
	setSymbolEventCountRange: (r) => set({ symbolEventCountRange: r }),
	setGapThreshold1: (n) => set({ gapThreshold1: n }),
	setGapThreshold2: (n) => set({ gapThreshold2: n }),
	setTopNMode: (m) => set({ topNMode: m }),
	setTopN: (n) => set({ topN: n }),
	setSymbolSearch: (s) => set({ symbolSearch: s }),
	setPlotNScope: (s) => set({ plotNScope: s }),
	setPlotIScope: (s) => set({ plotIScope: s }),
	setSymbolSort: (s) => set({ symbolSort: s }),
	toggleSymbolSort: (column) =>
		set((st) => {
			const current = st.symbolSort;
			if (!current || current.column !== column) {
				return { symbolSort: { column, direction: "asc" } };
			}
			// asc → desc → null (back to insertion order)
			if (current.direction === "asc") {
				return { symbolSort: { column, direction: "desc" } };
			}
			return { symbolSort: null };
		}),
	setSelectedDataset: (d) =>
		set((st) => ({
			selectedDataset: d,
			_datasetReady: st.selectedDataset !== d ? false : st._datasetReady,
		})),
	setActiveSymbol: (s) => set({ activeSymbol: s }),
	initializeWindows: (defaultPre, defaultPost) =>
		set({
			pre: defaultPre,
			post: defaultPost,
			_initialized: true,
			_datasetReady: true,
		}),
	resetAll: () =>
		set((st) => ({
			...DEFAULTS,
			pre: st.pre,
			post: st.post,
			selectedDataset: st.selectedDataset,
			_initialized: true,
			_datasetReady: st._datasetReady,
		})),
}));
