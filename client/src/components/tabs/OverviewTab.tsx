import { useMemo } from "react";
import { useSymbolSummary } from "../../hooks/useSymbolSummary";
import { useGapStats } from "../../hooks/useGapStats";
import { useCategories } from "../../hooks/useCategories";
import { useFilterStore } from "../../store/filterStore";
import { CoverageHistogram } from "../plots/CoverageHistogram";
import { CoverageBandTreemap } from "../plots/CoverageBandTreemap";
import { YearMonthHeatmap } from "../plots/YearMonthHeatmap";
import { SymbolRankBar } from "../plots/SymbolRankBar";
import { GapHistogram } from "../plots/GapHistogram";
import { GlobalStats } from "../layout/GlobalStats";

export function OverviewTab() {
  const { data: rows, isError } = useSymbolSummary();
  const { data: gaps, isError: gapsError } = useGapStats();
  const { data: cats } = useCategories();
  const selectedCategories = useFilterStore((s) => s.selectedCategories);
  const coverageRange = useFilterStore((s) => s.coverageRange);
  const scanIntervalsRange = useFilterStore((s) => s.scanIntervalsRange);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const catMap = new Map<string, Set<string>>();
    (cats ?? []).forEach(({ symbol, sub_sector }) => {
      if (!catMap.has(symbol)) catMap.set(symbol, new Set());
      catMap.get(symbol)!.add(sub_sector);
    });
    return rows.filter((r) => {
      if (
        r.coverage_rate < coverageRange[0] ||
        r.coverage_rate > coverageRange[1]
      )
        return false;
      if (selectedCategories.length) {
        const sc = catMap.get(r.symbol);
        if (!sc || !selectedCategories.some((c) => sc.has(c))) return false;
      }
      if (
        r.scan_count < scanIntervalsRange[0] ||
        r.scan_count > scanIntervalsRange[1]
      )
        return false;
      return true;
    });
  }, [rows, cats, selectedCategories, coverageRange, scanIntervalsRange]);

  const gapSymbols = useMemo(
    () => new Set(filtered.map((r) => r.symbol)),
    [filtered],
  );
  const visibleGaps = useMemo(
    () => (gaps ?? []).filter((g) => gapSymbols.has(g.symbol)),
    [gaps, gapSymbols],
  );
  // When no sidebar filter is active the filtered set equals the universe;
  // in that case fall back to the cached, server-side aggregate by passing
  // `undefined` (avoids putting all 7k tickers on the query string).
  const ymSymbols = useMemo(() => {
    if (!rows) return undefined;
    if (filtered.length === rows.length) return undefined;
    return filtered.map((r) => r.symbol);
  }, [rows, filtered]);

  const symbolsByValue = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const g of visibleGaps) {
      const arr = m.get(g.longest_gap) ?? [];
      arr.push(g.symbol);
      m.set(g.longest_gap, arr);
    }
    return m;
  }, [visibleGaps]);

  if (isError || gapsError)
    return <div>Failed to load symbol data. Check the window selection.</div>;
  if (!rows || !gaps) return <div>Loading overview...</div>;

  return (
    <>
      <GlobalStats />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "1rem",
        }}
      >
        <CoverageHistogram rows={filtered} />
        <CoverageBandTreemap rows={filtered} />
        <YearMonthHeatmap symbols={ymSymbols} />
        <SymbolRankBar rows={filtered} gaps={visibleGaps} />
        <div style={{ gridColumn: "1 / -1" }}>
          <GapHistogram
            values={visibleGaps.map((g) => g.longest_gap)}
            symbolsByValue={symbolsByValue}
          />
        </div>
      </div>
    </>
  );
}
