import Plot from '../Plot';
import { useQueryClient } from '@tanstack/react-query';
import { PRE_WINDOW_CONFIGS, type SymbolSummaryRow } from '@shared/types';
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

  // z is indexed [bandIdx][windowIdx] so windows are along x and bands along y.
  // BANDS is in low → high order so 0 % ends up at the bottom and 100 % at
  // the top of the heatmap (Plotly's default bottom-up y-axis).
  const z = BANDS.map((b) =>
    PRE_WINDOW_CONFIGS.map((cfg) => {
      const rows = qc.getQueryData<SymbolSummaryRow[]>(['symbolSummary', cfg.pre ?? 'null', 'null']) ?? [];
      const universe =
        plotNScope === 'selected'
          ? rows.filter((r) => selected.includes(r.symbol))
          : rows;
      return universe.filter((r) => inBand(r.coverage_rate, b)).length;
    }),
  );

  return (
    <div data-testid="plot-n">
      <ScopeToggle scope={plotNScope} onChange={setPlotNScope} />
      <Plot
        data={[
          {
            type: 'heatmap',
            x: PRE_WINDOW_CONFIGS.map((cfg) => cfg.pre),
            y: BANDS.map((b) => b.label),
            z,
            // Explicit two-stop scale: light at the bottom of the count
            // range, dark blue at the top. Doesn't rely on Plotly's named
            // colorscale orientation, which has been observed flipped.
            colorscale: [
              [0, 'rgb(247, 251, 255)'],
              [1, 'rgb(8, 48, 107)'],
            ],
            showscale: true,
            colorbar: { title: { text: 'Symbol count' } },
          },
        ]}
        layout={{
          title: { text: 'Plot N — Cross-window band counts' },
          height: 360,
          // Right margin widened so the colourbar + its title fit.
          margin: { l: 60, r: 80, t: 40, b: 40 },
          xaxis: { type: 'category', title: { text: 'Window' } },
          yaxis: {
            type: 'category',
            scaleanchor: 'x',
            scaleratio: 1,
            automargin: true,
            title: { text: 'Coverage band' },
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
