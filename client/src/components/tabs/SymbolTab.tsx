import { useMemo } from 'react';
import { useFilterStore } from '../../store/filterStore';
import { useSymbolSummary } from '../../hooks/useSymbolSummary';
import { useGapStats } from '../../hooks/useGapStats';
import { useCategories } from '../../hooks/useCategories';
import { usePresenceData } from '../../hooks/usePresenceData';
import { PresenceTimeline } from '../plots/PresenceTimeline';
import { ScanIntervalBar } from '../plots/ScanIntervalBar';
import { MultiSymbolHeatmap } from '../plots/MultiSymbolHeatmap';
import { GapHistogram } from '../plots/GapHistogram';
import { computeGapRuns } from '../../utils/gaps';

function SymbolCard({ symbol }: { symbol: string }) {
  const { data: summary } = useSymbolSummary();
  const { data: gaps } = useGapStats();
  const { data: cats } = useCategories();
  const { data: presence } = usePresenceData();

  const row = summary?.find((r) => r.symbol === symbol);
  const gap = gaps?.find((g) => g.symbol === symbol);
  const cat =
    cats?.filter((c) => c.symbol === symbol).map((c) => c.category) ?? [];
  const symbolPresence = presence?.filter((p) => p.symbol === symbol) ?? [];
  const presentDates = symbolPresence
    .filter((p) => p.ohlcv_present)
    .map((p) => p.date)
    .sort();
  const first = presentDates[0];
  const last = presentDates[presentDates.length - 1];

  return (
    <div
      style={{
        border: '1px solid #ddd',
        borderRadius: 4,
        padding: '0.75rem',
        minWidth: 240,
      }}
    >
      <div style={{ fontWeight: 600 }}>{symbol}</div>
      <div>Category: {cat.length ? cat.join(', ') : 'Uncategorized'}</div>
      {row && (
        <>
          <div>
            Coverage: {(row.coverage_rate * 100).toFixed(1)}% (
            {row.dates_present} / {row.total_dates})
          </div>
          <div>Missing: {row.total_dates - row.dates_present}</div>
          <div>Scan intervals: {row.scan_count}</div>
        </>
      )}
      {gap && <div>Longest gap: {gap.longest_gap} days</div>}
      {first && <div>First OHLCV: {first}</div>}
      {last && <div>Last OHLCV: {last}</div>}
    </div>
  );
}

export function SymbolTab() {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const { data: presence } = usePresenceData();
  const perSymbolGapValues = useMemo(() => {
    if (!selectedSymbols.length || !presence) return [];
    const rows = presence.filter((p) => p.symbol === selectedSymbols[0]);
    return computeGapRuns(rows);
  }, [presence, selectedSymbols]);

  if (selectedSymbols.length === 0) {
    return <div>Select a symbol from the Overview tab or sidebar.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        {selectedSymbols.map((s) => (
          <SymbolCard key={s} symbol={s} />
        ))}
      </div>
      <PresenceTimeline />
      <ScanIntervalBar />
      <MultiSymbolHeatmap />
      <GapHistogram
        testid="plot-h"
        title={`Plot H — Gap distribution for ${selectedSymbols[0]}`}
        values={perSymbolGapValues}
        showReferenceLines={false}
      />
    </div>
  );
}
