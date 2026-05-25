import Plot from '../Plot';
import { usePresenceData } from '../../hooks/usePresenceData';
import { useOutsideWindow } from '../../hooks/useOutsideWindow';
import { useFilterStore } from '../../store/filterStore';
import { useOrderedSelectedSymbols } from '../../hooks/useOrderedSelectedSymbols';
import { buildTimelineMatrix } from '../../utils/timeline';

export function PresenceTimeline() {
  const { symbols: orderedSymbols } = useOrderedSelectedSymbols();
  const dateRange = useFilterStore((s) => s.dateRange);
  const setDateRange = useFilterStore((s) => s.setDateRange);
  const { data: presence } = usePresenceData();
  const { data: outside } = useOutsideWindow(orderedSymbols);

  if (orderedSymbols.length === 0) {
    return (
      <div data-testid="plot-e">Select a symbol to render the timeline.</div>
    );
  }
  if (!presence) return <div data-testid="plot-e">Loading timeline...</div>;
  if (orderedSymbols.length > 30) {
    return (
      <div data-testid="plot-e">
        Too many symbols selected ({orderedSymbols.length}). Switch to
        Plot G (multi-symbol heatmap).
      </div>
    );
  }

  // Outside-window dates are always shown in gray; there's no per-plot toggle.
  const matrix = buildTimelineMatrix(
    presence,
    outside ?? [],
    orderedSymbols,
    true,
  );

  return (
    <div data-testid="plot-e">
      {dateRange && (
        <button onClick={() => setDateRange(null)}>Clear date range</button>
      )}
      <Plot
        data={[
          {
            type: 'heatmap',
            x: matrix.x,
            y: matrix.y,
            z: matrix.z as (number | null)[][],
            colorscale: [
              [0, 'red'],
              [0.5, '#cccccc'],
              [1, 'green'],
            ],
            zmin: 0,
            zmax: 2,
            showscale: false,
          },
        ]}
        layout={{
          title: {
            text:
              'Plot E — Presence / absence timeline' +
              '<br><sub>' +
              '<span style="color:green">■</span> OHLCV present · ' +
              '<span style="color:red">■</span> OHLCV absent · ' +
              '<span style="color:#999">■</span> outside scan window' +
              '</sub>',
          },
          // Reverse the y-axis so the first symbol from the table sits at the
          // top of the heatmap (Plotly draws y[0] at the bottom by default).
          yaxis: { autorange: 'reversed' },
          height: Math.max(220, 30 * orderedSymbols.length + 100),
          margin: { l: 80, r: 20, t: 70, b: 40 },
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
