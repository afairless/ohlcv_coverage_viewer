import { create } from 'zustand';
import type { WindowSize } from '@shared/types';

export interface FilterState {
  window: WindowSize;
  selectedSymbols: string[];
  selectedCategories: string[];
  coverageRange: [number, number];
  dateRange: [string, string] | null;
  scanIntervalsRange: [number, number];
  gapThreshold1: number;
  gapThreshold2: number;
  topNMode: 'best' | 'worst' | null;
  topN: number;
  symbolSearch: string;
  plotNScope: 'filtered' | 'selected';

  setWindow: (w: WindowSize) => void;
  setSelectedSymbols: (s: string[]) => void;
  toggleSymbol: (s: string) => void;
  setSelectedCategories: (c: string[]) => void;
  setCoverageRange: (r: [number, number]) => void;
  setDateRange: (r: [string, string] | null) => void;
  setScanIntervalsRange: (r: [number, number]) => void;
  setGapThreshold1: (n: number) => void;
  setGapThreshold2: (n: number) => void;
  setTopNMode: (m: 'best' | 'worst' | null) => void;
  setTopN: (n: number) => void;
  setSymbolSearch: (s: string) => void;
  setPlotNScope: (s: 'filtered' | 'selected') => void;
  resetAll: () => void;
}

export const DEFAULTS = {
  window: '24w' as WindowSize,
  selectedSymbols: [] as string[],
  selectedCategories: [] as string[],
  coverageRange: [0, 1] as [number, number],
  dateRange: null as [string, string] | null,
  scanIntervalsRange: [0, Number.POSITIVE_INFINITY] as [number, number],
  gapThreshold1: 5,
  gapThreshold2: 21,
  topNMode: null as 'best' | 'worst' | null,
  topN: 20,
  symbolSearch: '',
  plotNScope: 'filtered' as 'filtered' | 'selected',
};

export const useFilterStore = create<FilterState>((set) => ({
  ...DEFAULTS,
  setWindow: (w) => set({ window: w }),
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
  resetAll: () => set({ ...DEFAULTS }),
}));
