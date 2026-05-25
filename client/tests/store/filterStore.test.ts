import { describe, it, expect, beforeEach } from 'vitest';
import { useFilterStore, DEFAULTS } from '../../src/store/filterStore';

beforeEach(() => useFilterStore.getState().resetAll());

describe('useFilterStore', () => {
  it('starts with defaults', () => {
    expect(useFilterStore.getState().window).toBe(DEFAULTS.window);
    expect(useFilterStore.getState().coverageRange).toEqual([0, 1]);
    expect(useFilterStore.getState().selectedSymbols).toEqual([]);
  });

  it('toggleSymbol adds and removes', () => {
    const { toggleSymbol } = useFilterStore.getState();
    toggleSymbol('spy');
    expect(useFilterStore.getState().selectedSymbols).toEqual(['spy']);
    toggleSymbol('qqq');
    expect(useFilterStore.getState().selectedSymbols).toEqual(['spy', 'qqq']);
    toggleSymbol('spy');
    expect(useFilterStore.getState().selectedSymbols).toEqual(['qqq']);
  });

  it('resetAll restores defaults', () => {
    const s = useFilterStore.getState();
    s.setWindow('1w');
    s.setSelectedSymbols(['x']);
    s.setCoverageRange([0.5, 0.75]);
    s.resetAll();
    const after = useFilterStore.getState();
    expect(after.window).toBe(DEFAULTS.window);
    expect(after.selectedSymbols).toEqual([]);
    expect(after.coverageRange).toEqual([0, 1]);
  });

  it('setters update the right fields', () => {
    const s = useFilterStore.getState();
    s.setTopNMode('best');
    s.setTopN(5);
    s.setSymbolSearch('sp');
    s.setPlotNScope('selected');
    s.setScanIntervalsRange([10, 100]);
    const after = useFilterStore.getState();
    expect(after.topNMode).toBe('best');
    expect(after.topN).toBe(5);
    expect(after.symbolSearch).toBe('sp');
    expect(after.plotNScope).toBe('selected');
    expect(after.scanIntervalsRange).toEqual([10, 100]);
  });

  it('toggleSymbolSort cycles a column: asc → desc → null', () => {
    const s = useFilterStore.getState();
    expect(useFilterStore.getState().symbolSort).toBeNull();
    s.toggleSymbolSort('coverage_pct');
    expect(useFilterStore.getState().symbolSort).toEqual({
      column: 'coverage_pct',
      direction: 'asc',
    });
    s.toggleSymbolSort('coverage_pct');
    expect(useFilterStore.getState().symbolSort).toEqual({
      column: 'coverage_pct',
      direction: 'desc',
    });
    s.toggleSymbolSort('coverage_pct');
    expect(useFilterStore.getState().symbolSort).toBeNull();
  });

  it('toggleSymbolSort on a new column resets direction to asc', () => {
    const s = useFilterStore.getState();
    s.toggleSymbolSort('coverage_pct');
    s.toggleSymbolSort('coverage_pct'); // → desc
    s.toggleSymbolSort('symbol'); // different column
    expect(useFilterStore.getState().symbolSort).toEqual({
      column: 'symbol',
      direction: 'asc',
    });
  });

  it('setActiveSymbol stores the value; resetAll clears it', () => {
    const s = useFilterStore.getState();
    expect(useFilterStore.getState().activeSymbol).toBeNull();
    s.setActiveSymbol('spy');
    expect(useFilterStore.getState().activeSymbol).toBe('spy');
    s.resetAll();
    expect(useFilterStore.getState().activeSymbol).toBeNull();
  });

  it('scanIntervalsRange defaults to [0, +Infinity]', () => {
    expect(useFilterStore.getState().scanIntervalsRange[0]).toBe(0);
    expect(useFilterStore.getState().scanIntervalsRange[1]).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});
