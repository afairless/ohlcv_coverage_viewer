import Plot from '../Plot';
import { useScanIntervals } from '../../hooks/useScanIntervals';
import { useFilterStore } from '../../store/filterStore';
import type { ScanIntervalRow } from '@shared/types';

function color(row: ScanIntervalRow): string {
  if (row.all_ohlcv_dates_present) return '#10b981';
  if (row.dates_present === 0) return '#ef4444';
  return '#f59e0b';
}

export function ScanIntervalBar() {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const setDateRange = useFilterStore((s) => s.setDateRange);
  const { data } = useScanIntervals(
    selectedSymbols.length ? selectedSymbols : undefined,
  );
  if (!selectedSymbols.length) {
    return (
      <div data-testid="plot-f">Select a symbol to see scan intervals.</div>
    );
  }
  if (!data) return <div data-testid="plot-f">Loading...</div>;
  return (
    <div data-testid="plot-f">
      <Plot
        data={selectedSymbols.map((sym) => {
          const rows = data.filter((r) => r.symbol === sym);
          return {
            type: 'bar' as const,
            name: sym,
            x: rows.map((r) => r.end_date),
            y: rows.map((r) =>
              r.total_dates > 0 ? r.dates_present / r.total_dates : 0,
            ),
            marker: { color: rows.map(color) },
          };
        })}
        layout={{
          title: { text: 'Plot F — Scan interval coverage' },
          height: 320,
          margin: { l: 50, r: 20, t: 40, b: 60 },
          barmode: 'group',
          xaxis: { title: { text: 'scan end_date' } },
          yaxis: { title: { text: 'coverage rate' }, range: [0, 1] },
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const x = (e.points?.[0] as { x?: string } | undefined)?.x;
          if (x) setDateRange([x, x]);
        }}
      />
    </div>
  );
}
