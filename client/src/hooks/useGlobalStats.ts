import { useMemo } from 'react';
import { useFilterStore } from '../store/filterStore';
import { useSymbolSummary } from './useSymbolSummary';
import { useGapStats } from './useGapStats';
import { useCategories } from './useCategories';
import type { GlobalStats } from '@shared/types';

function median(sorted: number[]): number {
  if (!sorted.length) return 0;
  const m = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

export function useGlobalStats(): GlobalStats | null {
  const pre = useFilterStore((s) => s.pre);
  const post = useFilterStore((s) => s.post);
  const selectedCategories = useFilterStore((s) => s.selectedCategories);
  const coverageRange = useFilterStore((s) => s.coverageRange);
  const scanIntervalsRange = useFilterStore((s) => s.scanIntervalsRange);
  const gapThreshold1 = useFilterStore((s) => s.gapThreshold1);
  const gapThreshold2 = useFilterStore((s) => s.gapThreshold2);

  const { data: allSymbols } = useSymbolSummary();
  const { data: gapStats } = useGapStats();
  const { data: categories } = useCategories();

  return useMemo(() => {
    if (!allSymbols || !gapStats) return null;

    const catMap = new Map<string, Set<string>>();
    categories?.forEach(({ symbol, sub_sector }) => {
      if (!catMap.has(symbol)) catMap.set(symbol, new Set());
      catMap.get(symbol)!.add(sub_sector);
    });

    const filtered = allSymbols.filter((row) => {
      if (
        row.coverage_rate < coverageRange[0] ||
        row.coverage_rate > coverageRange[1]
      )
        return false;
      if (selectedCategories.length > 0) {
        const cats = catMap.get(row.symbol);
        if (!cats || !selectedCategories.some((c) => cats.has(c))) return false;
      }
      if (
        row.scan_count < scanIntervalsRange[0] ||
        row.scan_count > scanIntervalsRange[1]
      )
        return false;
      return true;
    });

    const rates = filtered
      .map((r) => r.coverage_rate)
      .sort((a, b) => a - b);
    const meanCoverage = rates.length
      ? rates.reduce((a, b) => a + b, 0) / rates.length
      : 0;
    const medianCoverage = median(rates);
    const zeroCount = filtered.filter((r) => r.dates_present === 0).length;
    const fullCount = filtered.filter((r) => r.all_ohlcv_dates_present).length;
    const expectedDays = filtered.reduce((s, r) => s + r.total_dates, 0);
    const daysPresent = filtered.reduce((s, r) => s + r.dates_present, 0);

    const filteredSymSet = new Set(
      filtered
        .filter((r) => r.dates_present > 0 && !r.all_ohlcv_dates_present)
        .map((r) => r.symbol),
    );
    const relevantGaps = gapStats.filter((g) => filteredSymSet.has(g.symbol));
    const longestGaps = relevantGaps
      .map((g) => g.longest_gap)
      .sort((a, b) => a - b);
    const meanLongestGap = longestGaps.length
      ? longestGaps.reduce((a, b) => a + b, 0) / longestGaps.length
      : 0;
    const medianLongestGap = median(longestGaps);

    const denom = filteredSymSet.size;
    const pct1 = denom
      ? relevantGaps.filter((g) => g.longest_gap > gapThreshold1).length / denom
      : 0;
    const pct2 = denom
      ? relevantGaps.filter((g) => g.longest_gap > gapThreshold2).length / denom
      : 0;

    return {
      config: { pre, post },
      symbolsShown: filtered.length,
      symbolsTotal: allSymbols.length,
      meanCoverage,
      medianCoverage,
      zeroCount,
      fullCount,
      expectedDays,
      daysPresent,
      meanLongestGap,
      medianLongestGap,
      pctSymbolsAboveGapThreshold1: pct1,
      pctSymbolsAboveGapThreshold2: pct2,
    };
  }, [
    allSymbols,
    gapStats,
    categories,
    pre,
    post,
    selectedCategories,
    coverageRange,
    scanIntervalsRange,
    gapThreshold1,
    gapThreshold2,
  ]);
}
