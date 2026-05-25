import Plot from '../Plot';
import type { SymbolSummaryRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

export function CoverageHistogram({ rows }: { rows: SymbolSummaryRow[] }) {
  const setSelectedSymbols = useFilterStore((s) => s.setSelectedSymbols);
  return (
    <div data-testid="plot-a">
      <Plot
        data={[
          {
            type: 'histogram',
            x: rows.map((r) => r.coverage_rate),
            xbins: { start: 0, end: 1.0001, size: 0.05 },
            marker: { color: '#3b82f6' },
            name: 'symbols',
          },
        ]}
        layout={{
          title: { text: 'Plot A — Coverage distribution' },
          height: 320,
          margin: { l: 50, r: 20, t: 40, b: 40 },
          xaxis: { title: { text: 'Coverage rate' }, range: [0, 1] },
          yaxis: { title: { text: 'Symbol count' } },
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const pt = e.points?.[0] as
            | { binNumber?: number; xaxis: { d2c?: unknown } }
            | undefined;
          if (!pt || typeof pt.binNumber !== 'number') return;
          const lo = pt.binNumber * 0.05;
          const hi = lo + 0.05;
          setSelectedSymbols(
            rows
              .filter((r) => r.coverage_rate >= lo && r.coverage_rate < hi)
              .map((r) => r.symbol),
          );
        }}
      />
    </div>
  );
}
