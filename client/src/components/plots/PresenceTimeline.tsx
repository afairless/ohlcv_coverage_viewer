import { useMemo, useState } from 'react';
import Plot from '../Plot';
import { usePresenceData } from '../../hooks/usePresenceData';
import { useOutsideWindow } from '../../hooks/useOutsideWindow';
import { useFilterStore } from '../../store/filterStore';
import { useOrderedSelectedSymbols } from '../../hooks/useOrderedSelectedSymbols';
import {
  buildTimelineMatrix,
  bucketDate,
  OUTSIDE_WINDOW_Z,
  type TimelineResolution,
} from '../../utils/timeline';

const RESOLUTIONS: { value: TimelineResolution; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: '30day', label: '30-day' },
];

export function PresenceTimeline() {
  const { symbols: orderedSymbols } = useOrderedSelectedSymbols();
  const dateRange = useFilterStore((s) => s.dateRange);
  const setDateRange = useFilterStore((s) => s.setDateRange);
  const { data: presence } = usePresenceData();
  const { data: outside } = useOutsideWindow(orderedSymbols);
  const [resolution, setResolution] = useState<TimelineResolution>('day');

  // 30-day buckets need an anchor (earliest date) so the overlay rect aligns
  // with the same buckets the matrix uses. Pre-compute once per render.
  const anchorDate = useMemo(() => {
    if (resolution !== '30day') return undefined;
    let min: string | undefined;
    for (const r of presence ?? []) {
      if (!min || r.date < min) min = r.date;
    }
    for (const r of outside ?? []) {
      if (!min || r.date < min) min = r.date;
    }
    return min;
  }, [resolution, presence, outside]);

  if (orderedSymbols.length === 0) {
    return (
      <div data-testid="plot-e">Select a symbol to render the timeline.</div>
    );
  }
  if (!presence) return <div data-testid="plot-e">Loading timeline...</div>;
  if (orderedSymbols.length > 30) {
    return (
      <div data-testid="plot-e">
        Too many symbols selected ({orderedSymbols.length}) — narrow the
        selection to render the timeline.
      </div>
    );
  }

  // Outside-window dates are always shown in gray; there's no per-plot toggle.
  const matrix = buildTimelineMatrix(
    presence,
    outside ?? [],
    orderedSymbols,
    true,
    resolution,
  );

  // The Plotly x-axis is categorical (strings). Convert dateRange to the
  // active bucket so the yellow rect lines up with axis ticks at every
  // resolution.
  const overlayX = dateRange
    ? ([
        bucketDate(dateRange[0], resolution, anchorDate),
        bucketDate(dateRange[1], resolution, anchorDate),
      ] as const)
    : null;

  // Per-cell hover label. Coverage cells get a percentage; outside-window
  // cells get a plain label. Null cells inherit Plotly's default (no hover).
  const customdata = matrix.z.map((row) =>
    row.map((v) => {
      if (v === null) return '';
      if (v === OUTSIDE_WINDOW_Z) return 'outside scan window';
      return `Coverage: ${(v * 100).toFixed(0)}%`;
    }),
  );

  return (
    <div data-testid="plot-e">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '0.4rem',
          fontSize: '0.85rem',
        }}
      >
        <label>
          Resolution:{' '}
          <select
            value={resolution}
            data-testid="resolution-select"
            onChange={(e) =>
              setResolution(e.target.value as TimelineResolution)
            }
          >
            {RESOLUTIONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        {dateRange && (
          <button onClick={() => setDateRange(null)}>Clear date range</button>
        )}
      </div>
      <Plot
        data={[
          {
            type: 'heatmap',
            x: matrix.x,
            y: matrix.y,
            z: matrix.z as (number | null)[][],
            // z = -1 → gray (outside window), z in [0, 1] → coverage gradient
            // red → yellow → green. The repeated stop at 0.4999/0.5 produces
            // a sharp boundary between the gray sentinel band and the red
            // end of the gradient.
            colorscale: [
              [0, '#999999'],
              [0.4999, '#999999'],
              [0.5, 'red'],
              [0.75, 'gold'],
              [1, 'green'],
            ],
            zmin: -1,
            zmax: 1,
            showscale: false,
            customdata,
            hovertemplate: '%{y}<br>%{x}<br>%{customdata}<extra></extra>',
          },
        ]}
        layout={{
          title: {
            text:
              'Plot E — Presence / absence timeline' +
              '<br><sub>' +
              'Coverage in bucket: ' +
              '<span style="color:red">■</span> 0% · ' +
              '<span style="color:gold">■</span> 50% · ' +
              '<span style="color:green">■</span> 100% · ' +
              '<span style="color:#999">■</span> outside scan window' +
              '</sub>',
          },
          // Reverse the y-axis so the first symbol from the table sits at the
          // top of the heatmap (Plotly draws y[0] at the bottom by default).
          yaxis: { autorange: 'reversed' },
          height: Math.max(220, 30 * orderedSymbols.length + 100),
          margin: { l: 80, r: 20, t: 70, b: 60 },
          shapes: overlayX
            ? [
                {
                  type: 'rect',
                  x0: overlayX[0],
                  x1: overlayX[1],
                  y0: 0,
                  y1: 1,
                  yref: 'paper',
                  fillcolor: 'rgba(255,200,0,0.2)',
                  line: { width: 0 },
                },
              ]
            : [],
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}
