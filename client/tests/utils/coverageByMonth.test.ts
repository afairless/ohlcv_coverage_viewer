import { describe, it, expect } from 'vitest';
import {
  rollingCoverageByCategory,
  UNIVERSE_LABEL,
} from '../../src/utils/coverageByMonth';
import type { ScanIntervalRow, SymbolCategory } from '@shared/types';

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

const cat = (symbol: string, sub_sector: string): SymbolCategory => ({
  symbol,
  sector: 'Test Sector',
  sub_sector,
});

describe('rollingCoverageByCategory', () => {
  it('emits an empty universe group when there are no rows', () => {
    const groups = rollingCoverageByCategory([], []);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toEqual({
      name: UNIVERSE_LABEL,
      months: [],
      coverage: [],
    });
  });

  it('aggregates one symbol in one category', () => {
    const rows = [row('spy', '2025-01-15', 10, 8), row('spy', '2025-02-15', 10, 5)];
    const groups = rollingCoverageByCategory(rows, [cat('spy', 'Broad Market ETF')]);
    expect(groups.map((g) => g.name)).toEqual([
      UNIVERSE_LABEL,
      'Broad Market ETF',
    ]);
    for (const g of groups) {
      expect(g.months).toEqual(['2025-01', '2025-02']);
      expect(g.coverage[0]).toBeCloseTo(0.8, 10);
      expect(g.coverage[1]).toBeCloseTo(0.5, 10);
    }
  });

  it("doesn't double-count the universe when a symbol has two categories", () => {
    const rows = [row('nugt', '2025-01-15', 10, 4)];
    const groups = rollingCoverageByCategory(rows, [
      cat('nugt', 'Leveraged ETF'),
      cat('nugt', 'Gold ETF'),
    ]);
    expect(groups.map((g) => g.name)).toEqual([
      UNIVERSE_LABEL,
      'Gold ETF',
      'Leveraged ETF',
    ]);
    // Universe sees one row totaling 10/4 → coverage 0.4
    expect(groups[0].coverage).toEqual([0.4]);
    // Both category lines see the same row independently
    expect(groups[1].coverage).toEqual([0.4]);
    expect(groups[2].coverage).toEqual([0.4]);
  });

  it('symbols missing from the categories file contribute to the universe only', () => {
    const rows = [row('foo', '2025-01-15', 10, 9), row('spy', '2025-01-20', 10, 10)];
    const groups = rollingCoverageByCategory(rows, [cat('spy', 'Broad Market ETF')]);
    expect(groups.map((g) => g.name)).toEqual([
      UNIVERSE_LABEL,
      'Broad Market ETF',
    ]);
    // Universe: 19 of 20 → 0.95
    expect(groups[0].coverage[0]).toBeCloseTo(0.95, 10);
    // Category: only spy's 10/10
    expect(groups[1].coverage[0]).toBe(1);
  });

  it('returns categories alphabetically after the universe', () => {
    const rows = [
      row('a', '2025-01-15', 1, 1),
      row('b', '2025-01-15', 1, 1),
      row('c', '2025-01-15', 1, 1),
    ];
    const groups = rollingCoverageByCategory(rows, [
      cat('a', 'Zeta'),
      cat('b', 'Alpha'),
      cat('c', 'Mu'),
    ]);
    expect(groups.map((g) => g.name)).toEqual([
      UNIVERSE_LABEL,
      'Alpha',
      'Mu',
      'Zeta',
    ]);
  });
});
