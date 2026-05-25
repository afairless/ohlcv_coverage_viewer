import Plot from '../Plot';
import { useScanIntervals } from '../../hooks/useScanIntervals';
import { useFilterStore } from '../../store/filterStore';
import type { ScanIntervalRow } from '@shared/types';

function monthlyTrace(rows: ScanIntervalRow[], name: string) {
  const byMonth = new Map<string, { present: number; total: number }>();
  for (const r of rows) {
    const m = r.end_date.slice(0, 7);
    const c = byMonth.get(m) ?? { present: 0, total: 0 };
    c.total += r.total_dates;
    c.present += r.dates_present;
    byMonth.set(m, c);
  }
  const months = [...byMonth.keys()].sort();
  return {
    type: 'scatter' as const,
    mode: 'lines+markers' as const,
    name,
    x: months,
    y: months.map((m) => {
      const c = byMonth.get(m)!;
      return c.total > 0 ? c.present / c.total : 0;
    }),
  };
}

export function RollingCoverage() {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const { data } = useScanIntervals();
  if (!data) return <div data-testid="plot-j">Loading...</div>;
  const traces = [monthlyTrace(data, 'all (aggregate)')];
  for (const s of selectedSymbols) {
    traces.push(monthlyTrace(data.filter((r) => r.symbol === s), s));
  }
  return (
    <div data-testid="plot-j">
      <Plot
        data={traces}
        layout={{
          title: { text: 'Plot J — Monthly rolling coverage' },
          height: 320,
          margin: { l: 50, r: 20, t: 40, b: 40 },
          yaxis: { range: [0, 1] },
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}
