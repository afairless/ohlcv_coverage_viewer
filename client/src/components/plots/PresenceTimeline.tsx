import { useState } from 'react';
import Plot from '../Plot';
import { usePresenceData } from '../../hooks/usePresenceData';
import { useOutsideWindow } from '../../hooks/useOutsideWindow';
import { useFilterStore } from '../../store/filterStore';
import { useOrderedSelectedSymbols } from '../../hooks/useOrderedSelectedSymbols';
import {
  buildTimelineMatrix,
  bucketStartDate,
  OUTSIDE_WINDOW_Z,
  type TimelineResolution,
} from '../../utils/timeline';
import { COVERAGE_COLORSCALE } from '../../utils/coverageGradient';

const RESOLUTIONS: { value: TimelineResolution; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: '30day', label: '30-day' },
];

export function PresenceTimeline({
  xRange,
}: {
  xRange: [string, string] | null;
}) {
  const { symbols: orderedSymbols } = useOrderedSelectedSymbols();
  const dateRange = useFilterStore((s) => s.dateRange);
  const setDateRange = useFilterStore((s) => s.setDateRange);
  const { data: presence } = usePresenceData();
  const { data: outside } = useOutsideWindow(orderedSymbols);
  const [resolution, setResolution] = useState<TimelineResolution>('day');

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

  // Outside-window dates are always shown in gray.
  const matrix = buildTimelineMatrix(
    presence,
    outside ?? [],
    orderedSymbols,
    true,
    resolution,
  );

  // Place each bucket at the calendar day it begins so the x-axis can be a
  // continuous date axis that lines up with Plot F's daily bars.
  const xDates = matrix.x.map((k) => bucketStartDate(k, resolution));

  // Per-cell hover string. The bucket key is carried in the same line so the
  // hover keeps the bucket-aware label (e.g. '2025-W02') even though the
  // x-axis itself is rendered on a continuous date scale.
  // (Plain const, not useMemo — useMemo would sit after the conditional
  // returns above and trip the Rules of Hooks on the empty → populated
  // transition.)
  const customdata = matrix.z.map((row) =>
    row.map((v, j) => {
      const label = matrix.x[j];
      if (v === null) return label;
      if (v === OUTSIDE_WINDOW_Z) return `${label} · outside scan window`;
      return `${label} · Coverage: ${(v * 100).toFixed(0)}%`;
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
            x: xDates,
            y: matrix.y,
            z: matrix.z as (number | null)[][],
            // Gray sentinel band (z = -1 → outside window) followed by the
            // shared red → yellow → dark-green coverage ramp. Stops 0.5,
            // 0.75, 1.0 in normalised colorscale space correspond to
            // z = 0, 0.5, 1.0 (zmin = -1, zmax = 1).
            colorscale: [
              [0, '#999999'],
              [0.4999, '#999999'],
              [0.5, COVERAGE_COLORSCALE[0][1]],
              [0.75, COVERAGE_COLORSCALE[1][1]],
              [1, COVERAGE_COLORSCALE[2][1]],
            ],
            zmin: -1,
            zmax: 1,
            showscale: false,
            customdata,
            hovertemplate: '%{y}<br>%{customdata}<extra></extra>',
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
          // First selected symbol at the top, matching the stats table order.
          yaxis: { autorange: 'reversed' },
          // Continuous date axis pinned to the shared range so Plot F lines
          // up vertically. range can be null while data is still loading;
          // Plotly will then autorange.
          xaxis: { type: 'date', range: xRange ?? undefined },
          height: Math.max(220, 30 * orderedSymbols.length + 100),
          margin: { l: 80, r: 20, t: 70, b: 60 },
          shapes: dateRange
            ? [
                {
                  type: 'rect',
                  x0: dateRange[0],
                  x1: dateRange[1],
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
