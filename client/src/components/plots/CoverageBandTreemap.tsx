import Plot from '../Plot';
import type { SymbolSummaryRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

const BANDS: { label: string; range: [number, number] }[] = [
  { label: '0%', range: [0, 0] },
  { label: '1–25%', range: [0.0001, 0.25] },
  { label: '25–50%', range: [0.25, 0.5] },
  { label: '50–75%', range: [0.5, 0.75] },
  { label: '75–<100%', range: [0.75, 0.9999] },
  { label: '100%', range: [1, 1] },
];

function inBand(value: number, [lo, hi]: [number, number]): boolean {
  if (lo === hi) return value === lo;
  return value >= lo && value <= hi;
}

export function CoverageBandTreemap({ rows }: { rows: SymbolSummaryRow[] }) {
  const setCoverageRange = useFilterStore((s) => s.setCoverageRange);
  const counts = BANDS.map(
    (b) => rows.filter((r) => inBand(r.coverage_rate, b.range)).length,
  );
  const total = counts.reduce((a, b) => a + b, 0);
  const cellLabels = BANDS.map((b) => `${b.label} coverage`);

  return (
    <div data-testid="plot-b">
      <Plot
        data={[
          {
            type: 'treemap',
            labels: cellLabels,
            parents: cellLabels.map(() => ''),
            values: counts,
            customdata: counts.map((c) =>
              total ? `${((c / total) * 100).toFixed(1)}%` : '0.0%',
            ),
            textinfo: 'label+value',
            texttemplate:
              '<b>%{label}</b><br>%{value} symbols<br>%{customdata}',
            hovertemplate:
              '<b>%{label}</b><br>Symbols: %{value} (%{customdata} of total)<extra></extra>',
          },
        ]}
        layout={{
          title: {
            text:
              'Plot B — Share of symbols by coverage band' +
              '<br><sub>rectangle area = symbol count · label = coverage band</sub>',
          },
          height: 360,
          margin: { l: 10, r: 10, t: 70, b: 10 },
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const label = (e.points?.[0] as { label?: string } | undefined)?.label;
          const idx = cellLabels.indexOf(label ?? '');
          if (idx >= 0) setCoverageRange(BANDS[idx].range);
        }}
      />
    </div>
  );
}
