import { create } from 'zustand';
import type { PreOffset, PostOffset } from '@shared/types';

export type SymbolSortColumn =
  | 'symbol'
  | 'category'
  | 'total_days'
  | 'covered_days'
  | 'coverage_pct'
  | 'missing_days'
  | 'scan_intervals'
  | 'scan_no_gaps'
  | 'scan_no_gaps_pct'
  | 'days_gap'
  | 'first_date'
  | 'last_date';

export interface SymbolSortSpec {
  column: SymbolSortColumn;
  direction: 'asc' | 'desc';
}

export interface FilterState {
  pre: PreOffset | null;
  post: PostOffset | null;
  selectedSymbols: string[];
  selectedCategories: string[];
  coverageRange: [number, number];
  dateRange: [string, string] | null;
  scanIntervalsRange: [number, number];
  gapThreshold1: number;
  gapThreshold2: number;
  topNMode: 'highest' | 'lowest' | null;
  topN: number;
  symbolSearch: string;
  plotNScope: 'filtered' | 'selected';
  plotIScope: 'filtered' | 'selected';
  symbolSort: SymbolSortSpec | null;
  // User-picked active symbol for the Symbol Explorer's per-symbol plots
  // (F, H). May go stale if the user deselects it; `useActiveSymbol`
  // transparently falls back to the first selection in that case.
  activeSymbol: string | null;

  setPre: (p: PreOffset | null) => void;
  setPost: (p: PostOffset | null) => void;
  setSelectedSymbols: (s: string[]) => void;
  toggleSymbol: (s: string) => void;
  setSelectedCategories: (c: string[]) => void;
  setCoverageRange: (r: [number, number]) => void;
  setDateRange: (r: [string, string] | null) => void;
  setScanIntervalsRange: (r: [number, number]) => void;
  setGapThreshold1: (n: number) => void;
  setGapThreshold2: (n: number) => void;
  setTopNMode: (m: 'highest' | 'lowest' | null) => void;
  setTopN: (n: number) => void;
  setSymbolSearch: (s: string) => void;
  setPlotNScope: (s: 'filtered' | 'selected') => void;
  setPlotIScope: (s: 'filtered' | 'selected') => void;
  setSymbolSort: (s: SymbolSortSpec | null) => void;
  toggleSymbolSort: (column: SymbolSortColumn) => void;
  setActiveSymbol: (s: string | null) => void;
  resetAll: () => void;
}

export const DEFAULTS = {
  pre: '24w' as PreOffset | null,
  post: null as PostOffset | null,
  selectedSymbols: [] as string[],
  selectedCategories: [] as string[],
  coverageRange: [0, 1] as [number, number],
  dateRange: null as [string, string] | null,
  scanIntervalsRange: [0, Number.POSITIVE_INFINITY] as [number, number],
  gapThreshold1: 5,
  gapThreshold2: 21,
  topNMode: null as 'highest' | 'lowest' | null,
  topN: 20,
  symbolSearch: '',
  plotNScope: 'filtered' as 'filtered' | 'selected',
  plotIScope: 'filtered' as 'filtered' | 'selected',
  symbolSort: null as SymbolSortSpec | null,
  activeSymbol: null as string | null,
};

export const useFilterStore = create<FilterState>((set) => ({
  ...DEFAULTS,
  setPre: (p) => set((st) => ({ pre: p === null && st.post === null ? st.pre : p })),
  setPost: (p) => set((st) => ({ post: p === null && st.pre === null ? st.post : p })),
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
  setScanIntervalsRange: (r) => set({ scanIntervalsRange: r }),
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
        return { symbolSort: { column, direction: 'asc' } };
      }
      // asc → desc → null (back to insertion order)
      if (current.direction === 'asc') {
        return { symbolSort: { column, direction: 'desc' } };
      }
      return { symbolSort: null };
    }),
  setActiveSymbol: (s) => set({ activeSymbol: s }),
  resetAll: () => set({ ...DEFAULTS }),
}));
