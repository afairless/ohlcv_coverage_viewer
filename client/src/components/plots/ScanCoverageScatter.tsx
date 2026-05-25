import Plot from '../Plot';
import { useScanIntervals } from '../../hooks/useScanIntervals';
import { useFilterStore } from '../../store/filterStore';

export function ScanCoverageScatter() {
  const { data } = useScanIntervals();
  const setSelectedSymbols = useFilterStore((s) => s.setSelectedSymbols);
  if (!data) return <div data-testid="plot-i">Loading scan scatter...</div>;
  return (
    <div data-testid="plot-i">
      <Plot
        data={[
          {
            type: 'scattergl',
            mode: 'markers',
            x: data.map((r) => r.end_date),
            y: data.map((r) =>
              r.total_dates > 0 ? r.dates_present / r.total_dates : 0,
            ),
            text: data.map((r) => r.symbol),
            marker: {
              size: 3,
              color: data.map((r) =>
                r.all_ohlcv_dates_present ? '#10b981' : '#ef4444',
              ),
              opacity: 0.5,
            },
          },
        ]}
        layout={{
          title: { text: 'Plot I — Scan coverage scatter (WebGL)' },
          height: 380,
          margin: { l: 50, r: 20, t: 40, b: 60 },
          xaxis: { title: { text: 'end_date' } },
          yaxis: { title: { text: 'coverage rate' }, range: [0, 1] },
          dragmode: 'lasso',
        }}
        style={{ width: '100%' }}
        onSelected={(e) => {
          const pts = e?.points as { text?: string }[] | undefined;
          if (!pts) return;
          const syms = [...new Set(pts.map((p) => p.text).filter(Boolean))] as string[];
          if (syms.length) setSelectedSymbols(syms);
        }}
      />
    </div>
  );
}
