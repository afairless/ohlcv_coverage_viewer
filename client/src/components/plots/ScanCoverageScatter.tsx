import Plot from '../Plot';
import { useScanIntervals } from '../../hooks/useScanIntervals';
import { useFilterStore } from '../../store/filterStore';

export function ScanCoverageScatter() {
  const { data } = useScanIntervals();
  const setSelectedSymbols = useFilterStore((s) => s.setSelectedSymbols);
  const plotIScope = useFilterStore((s) => s.plotIScope);
  const setPlotIScope = useFilterStore((s) => s.setPlotIScope);
  const selected = useFilterStore((s) => s.selectedSymbols);

  if (!data) return <div data-testid="plot-i">Loading scan scatter...</div>;

  if (plotIScope === 'selected' && selected.length === 0) {
    return (
      <div data-testid="plot-i">
        <ScopeToggle scope={plotIScope} onChange={setPlotIScope} />
        <p>No symbols selected.</p>
      </div>
    );
  }

  const rows =
    plotIScope === 'selected'
      ? data.filter((r) => selected.includes(r.symbol))
      : data;

  return (
    <div data-testid="plot-i">
      <ScopeToggle scope={plotIScope} onChange={setPlotIScope} />
      <Plot
        data={[
          {
            type: 'scattergl',
            mode: 'markers',
            x: rows.map((r) => r.end_date),
            y: rows.map((r) =>
              r.total_dates > 0 ? r.dates_present / r.total_dates : 0,
            ),
            text: rows.map((r) => r.symbol),
            marker: {
              size: 3,
              color: rows.map((r) =>
                r.all_ohlcv_dates_present ? '#10b981' : '#ef4444',
              ),
              opacity: 0.5,
            },
          },
        ]}
        layout={{
          title: {
            text:
              'Plot I — Scan coverage scatter (WebGL)' +
              '<br><sub>' +
              'each point = one scan interval · ' +
              '<span style="color:#10b981">■</span> fully covered &nbsp; ' +
              '<span style="color:#ef4444">■</span> partially covered' +
              '</sub>',
          },
          height: 380,
          margin: { l: 50, r: 20, t: 60, b: 60 },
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

function ScopeToggle({
  scope,
  onChange,
}: {
  scope: 'filtered' | 'selected';
  onChange: (s: 'filtered' | 'selected') => void;
}) {
  return (
    <div style={{ marginBottom: '0.5rem' }}>
      Scope:{' '}
      <label>
        <input
          type="radio"
          checked={scope === 'filtered'}
          onChange={() => onChange('filtered')}
        />{' '}
        All filtered
      </label>{' '}
      <label>
        <input
          type="radio"
          checked={scope === 'selected'}
          onChange={() => onChange('selected')}
        />{' '}
        Selected only
      </label>
    </div>
  );
}
