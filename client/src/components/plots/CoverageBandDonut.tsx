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

export function CoverageBandDonut({ rows }: { rows: SymbolSummaryRow[] }) {
  const setCoverageRange = useFilterStore((s) => s.setCoverageRange);
  const values = BANDS.map(
    (b) => rows.filter((r) => inBand(r.coverage_rate, b.range)).length,
  );
  return (
    <div data-testid="plot-b">
      <Plot
        data={[
          {
            type: 'pie',
            hole: 0.5,
            labels: BANDS.map((b) => `${b.label} coverage`),
            values,
            textinfo: 'percent',
            hovertemplate:
              '<b>%{label}</b><br>Symbols: %{value} (%{percent} of total)<extra></extra>',
          },
        ]}
        layout={{
          title: {
            text:
              'Plot B — Share of symbols by coverage band' +
              '<br><sub>slice % = share of symbols · label = coverage band</sub>',
          },
          height: 360,
          margin: { l: 20, r: 20, t: 70, b: 20 },
          legend: { title: { text: 'Coverage band' } },
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const label = (e.points?.[0] as { label?: string } | undefined)?.label;
          const band = BANDS.find((b) => b.label === label);
          if (band) setCoverageRange(band.range);
        }}
      />
    </div>
  );
}
