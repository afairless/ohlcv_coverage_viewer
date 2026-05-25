import Plot from '../Plot';
import type { SymbolSummaryRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

// Each band carries a representative position `t` in [0, 1] used to look up its
// colour on the red→yellow→green gradient. Anchoring colours to the band — not
// to the band's index among non-empty cells — keeps the colour for, say, the
// 0% band fixed at pure red whether or not zero-coverage symbols are visible.
const BANDS: { label: string; range: [number, number]; t: number }[] = [
  { label: '0%', range: [0, 0], t: 0 },
  { label: '1–25%', range: [0.0001, 0.25], t: 0.125 },
  { label: '25–50%', range: [0.25, 0.5], t: 0.375 },
  { label: '50–75%', range: [0.5, 0.75], t: 0.625 },
  { label: '75–<100%', range: [0.75, 0.9999], t: 0.875 },
  { label: '100%', range: [1, 1], t: 1 },
];

function inBand(value: number, [lo, hi]: [number, number]): boolean {
  if (lo === hi) return value === lo;
  return value >= lo && value <= hi;
}

// Piecewise-linear red → yellow → dark-green gradient. The dark-green endpoint
// (CSS "green", #008000) reads better at full saturation against text and
// avoids the eye-strain of pure lime; yellow stays at the midpoint so the ramp
// still passes through a clean "neutral" hue.
type Rgb = readonly [number, number, number];
const STOP_RED: Rgb = [255, 0, 0];
const STOP_YELLOW: Rgb = [255, 255, 0];
const STOP_GREEN: Rgb = [0, 128, 0];

function lerp(a: Rgb, b: Rgb, k: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function gradientColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r, g, b] =
    clamped < 0.5
      ? lerp(STOP_RED, STOP_YELLOW, clamped * 2)
      : lerp(STOP_YELLOW, STOP_GREEN, (clamped - 0.5) * 2);
  return `rgb(${r}, ${g}, ${b})`;
}

export function CoverageBandTreemap({ rows }: { rows: SymbolSummaryRow[] }) {
  const setCoverageRange = useFilterStore((s) => s.setCoverageRange);

  // Build a per-band record, then drop zero-count bands so Plotly doesn't draw
  // empty rectangles. Filter the colour array in lockstep so each surviving
  // cell keeps the colour assigned by its band's `t`, not by its index in the
  // slice.
  const total = rows.length;
  const cells = BANDS.map((b) => {
    const count = rows.filter((r) => inBand(r.coverage_rate, b.range)).length;
    return {
      label: `${b.label} coverage`,
      range: b.range,
      value: count,
      color: gradientColor(b.t),
      shareText: total ? `${((count / total) * 100).toFixed(1)}%` : '0.0%',
    };
  }).filter((c) => c.value > 0);

  return (
    <div data-testid="plot-b">
      <Plot
        data={[
          {
            type: 'treemap',
            labels: cells.map((c) => c.label),
            parents: cells.map(() => ''),
            values: cells.map((c) => c.value),
            customdata: cells.map((c) => c.shareText),
            marker: { colors: cells.map((c) => c.color) },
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
              '<br><sub>rectangle area = symbol count · colour = coverage band</sub>',
          },
          height: 360,
          margin: { l: 10, r: 10, t: 70, b: 10 },
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const label = (e.points?.[0] as { label?: string } | undefined)?.label;
          const hit = cells.find((c) => c.label === label);
          if (hit) setCoverageRange(hit.range);
        }}
      />
    </div>
  );
}
