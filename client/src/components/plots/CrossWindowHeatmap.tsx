import Plot from '../Plot';
import { useQueryClient } from '@tanstack/react-query';
import { ALL_WINDOW_CONFIGS, windowConfigLabel, PRE_OFFSETS, POST_OFFSETS, type SymbolSummaryRow } from '@shared/types';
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

  const nPre  = PRE_OFFSETS.length;
  const nPost = POST_OFFSETS.length;
  // One divider after the pre-only block, then one after each combined
  // sub-group; the last also serves as the boundary before post-only.
  const dividerXs: number[] = [
    nPre - 0.5,
    ...Array.from({ length: nPre }, (_, i) => nPre + (i + 1) * nPost - 0.5),
  ];

  // z is indexed [bandIdx][windowIdx] so windows are along x and bands along y.
  // BANDS is in low → high order so 0 % ends up at the bottom and 100 % at
  // the top of the heatmap (Plotly's default bottom-up y-axis).
  const z = BANDS.map((b) =>
    ALL_WINDOW_CONFIGS.map((cfg) => {
      const rows = qc.getQueryData<SymbolSummaryRow[]>(['symbolSummary', cfg.pre ?? 'null', cfg.post ?? 'null']) ?? [];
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
            x: ALL_WINDOW_CONFIGS.map(windowConfigLabel),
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
          height: 400,
          margin: { l: 60, r: 80, t: 40, b: 80 },
          xaxis: { type: 'category', title: { text: 'Window' }, tickangle: -45 },
          yaxis: {
            type: 'category',
            automargin: true,
            title: { text: 'Coverage band' },
          },
          shapes: dividerXs.map((x) => ({
            type: 'line' as const,
            xref: 'x' as const,
            yref: 'paper' as const,
            x0: x,
            x1: x,
            y0: 0,
            y1: 1,
            line: { color: 'black', width: 2 },
          })),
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
