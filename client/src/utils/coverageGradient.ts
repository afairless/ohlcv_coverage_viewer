// Shared red → yellow → dark-green coverage colour ramp.
// Used by Plot B (treemap), Plot F (scan-interval bars), and any future
// coverage-keyed visual. Plot E uses Plotly's own colorscale interpolation
// instead — this util is for places that need a per-cell CSS colour.
//
// Stops are pure red at t=0, pure yellow at t=0.5, CSS "green" (#008000) at
// t=1. The dark-green endpoint reads better against text overlays than the
// pure-lime full-saturation green.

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

export function gradientColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r, g, b] =
    clamped < 0.5
      ? lerp(STOP_RED, STOP_YELLOW, clamped * 2)
      : lerp(STOP_YELLOW, STOP_GREEN, (clamped - 0.5) * 2);
  return `rgb(${r}, ${g}, ${b})`;
}

/** Plotly-format stop list of the same red → yellow → dark-green ramp. Use
 *  this for heatmaps (Plotly does the interpolation server-side); use
 *  `gradientColor` for places that need a single CSS colour per element. */
export const COVERAGE_COLORSCALE: ReadonlyArray<[number, string]> = [
  [0, 'rgb(255, 0, 0)'],
  [0.5, 'rgb(255, 255, 0)'],
  [1, 'rgb(0, 128, 0)'],
];
