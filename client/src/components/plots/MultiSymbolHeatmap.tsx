import Plot from '../Plot';
import { usePresenceData } from '../../hooks/usePresenceData';
import { useOrderedSelectedSymbols } from '../../hooks/useOrderedSelectedSymbols';
import type { PresenceRow } from '@shared/types';

function ym(d: string): string {
  return d.slice(0, 7);
}

function aggregate(rows: PresenceRow[], symbols: string[]) {
  const monthsSet = new Set<string>();
  const counts = new Map<string, { present: number; total: number }>();
  for (const r of rows) {
    const key = `${r.symbol}|${ym(r.date)}`;
    monthsSet.add(ym(r.date));
    const c = counts.get(key) ?? { present: 0, total: 0 };
    c.total++;
    if (r.ohlcv_present) c.present++;
    counts.set(key, c);
  }
  const months = Array.from(monthsSet).sort();
  const z = symbols.map((s) =>
    months.map((m) => {
      const c = counts.get(`${s}|${m}`);
      return c ? c.present / c.total : null;
    }),
  );
  return { months, z };
}

export function MultiSymbolHeatmap() {
  const { symbols: orderedSymbols } = useOrderedSelectedSymbols();
  const { data } = usePresenceData();
  if (orderedSymbols.length <= 5) {
    return (
      <div data-testid="plot-g">
        Multi-symbol heatmap activates with more than 5 selected symbols.
      </div>
    );
  }
  if (!data) return <div data-testid="plot-g">Loading...</div>;
  const { months, z } = aggregate(data, orderedSymbols);
  return (
    <div data-testid="plot-g">
      <Plot
        data={[
          {
            type: 'heatmap',
            x: months,
            y: orderedSymbols,
            z: z as (number | null)[][],
            zmin: 0,
            zmax: 1,
            colorscale: 'YlGn',
          },
        ]}
        layout={{
          title: { text: 'Plot G — Multi-symbol monthly coverage' },
          // Reverse the y-axis so the first symbol from the table sits at the
          // top, matching the row order users see in the stats table above.
          yaxis: { autorange: 'reversed' },
          height: Math.max(240, 18 * orderedSymbols.length + 80),
          margin: { l: 80, r: 20, t: 40, b: 60 },
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}
