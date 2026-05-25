import Plot from '../Plot';
import { useQueryClient } from '@tanstack/react-query';
import { WINDOWS, type SymbolSummaryRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

const BANDS: { label: string; lo: number; hi: number }[] = [
  { label: '0%', lo: 0, hi: 0 },
  { label: '1–25%', lo: 0.0001, hi: 0.25 },
  { label: '25–50%', lo: 0.25, hi: 0.5 },
  { label: '50–75%', lo: 0.5, hi: 0.75 },
  { label: '75–<100%', lo: 0.75, hi: 0.9999 },
  { label: '100%', lo: 1, hi: 1 },
];

function inBand(v: number, b: { lo: number; hi: number }) {
  if (b.lo === b.hi) return v === b.lo;
  return v >= b.lo && v <= b.hi;
}

export function CrossWindowHeatmap() {
  const qc = useQueryClient();
  const plotNScope = useFilterStore((s) => s.plotNScope);
  const setPlotNScope = useFilterStore((s) => s.setPlotNScope);
  const selected = useFilterStore((s) => s.selectedSymbols);

  if (plotNScope === 'selected' && selected.length === 0) {
    return (
      <div data-testid="plot-n">
        <ScopeToggle scope={plotNScope} onChange={setPlotNScope} />
        <p>No symbols selected.</p>
      </div>
    );
  }

  const z = WINDOWS.map((w) => {
    const rows = qc.getQueryData<SymbolSummaryRow[]>(['symbolSummary', w]) ?? [];
    const universe =
      plotNScope === 'selected'
        ? rows.filter((r) => selected.includes(r.symbol))
        : rows;
    return BANDS.map(
      (b) => universe.filter((r) => inBand(r.coverage_rate, b)).length,
    );
  });

  return (
    <div data-testid="plot-n">
      <ScopeToggle scope={plotNScope} onChange={setPlotNScope} />
      <Plot
        data={[
          {
            type: 'heatmap',
            x: BANDS.map((b) => b.label),
            y: [...WINDOWS],
            z,
            colorscale: 'Blues',
          },
        ]}
        layout={{
          title: { text: 'Plot N — Cross-window band counts' },
          height: 320,
          margin: { l: 60, r: 20, t: 40, b: 40 },
          // Pin both axes to categorical type — otherwise Plotly's
          // auto-detector parses '0%' and '100%' as numeric percentages
          // and collapses most of the grid into the [0, 1] range. The
          // scaleanchor keeps cells square regardless of container width.
          xaxis: { type: 'category' },
          yaxis: {
            type: 'category',
            scaleanchor: 'x',
            scaleratio: 1,
          },
        }}
        style={{ width: '100%' }}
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
