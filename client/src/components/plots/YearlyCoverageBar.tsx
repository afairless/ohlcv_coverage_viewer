import Plot from '../Plot';
import { useScanIntervals } from '../../hooks/useScanIntervals';

export function YearlyCoverageBar() {
  const { data } = useScanIntervals();
  if (!data) return <div data-testid="plot-k">Loading...</div>;
  const byYear = new Map<string, { full: number; total: number }>();
  for (const r of data) {
    const y = r.end_date.slice(0, 4);
    const c = byYear.get(y) ?? { full: 0, total: 0 };
    c.total++;
    if (r.all_ohlcv_dates_present) c.full++;
    byYear.set(y, c);
  }
  const years = [...byYear.keys()].sort();
  const ys = years.map((y) => {
    const c = byYear.get(y)!;
    return c.total > 0 ? c.full / c.total : 0;
  });
  return (
    <div data-testid="plot-k">
      <Plot
        data={[
          {
            type: 'bar',
            x: years,
            y: ys,
            marker: { color: '#10b981' },
          },
        ]}
        layout={{
          title: { text: 'Plot K — Fully-covered intervals by year' },
          height: 320,
          margin: { l: 50, r: 20, t: 40, b: 40 },
          xaxis: { type: 'category' },
          yaxis: { range: [0, 1.05] },
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}
