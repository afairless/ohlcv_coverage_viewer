import Plot from '../Plot';
import { useScanIntervals } from '../../hooks/useScanIntervals';
import { useFilterStore } from '../../store/filterStore';
import { useActiveSymbol } from '../../hooks/useActiveSymbol';
import { gradientColor } from '../../utils/coverageGradient';

export function ScanIntervalBar({
  xRange,
}: {
  xRange: [string, string] | null;
}) {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const setDateRange = useFilterStore((s) => s.setDateRange);
  const activeSymbol = useActiveSymbol();
  const { data } = useScanIntervals(
    selectedSymbols.length ? selectedSymbols : undefined,
  );
  if (!activeSymbol) {
    return (
      <div data-testid="plot-f">Select a symbol to see scan intervals.</div>
    );
  }
  if (!data) return <div data-testid="plot-f">Loading...</div>;

  const rows = data.filter((r) => r.symbol === activeSymbol);
  const ys = rows.map((r) =>
    r.total_dates > 0 ? r.dates_present / r.total_dates : 0,
  );

  return (
    <div data-testid="plot-f">
      <Plot
        data={[
          {
            type: 'scatter' as const,
            mode: 'markers',
            x: rows.map((r) => r.end_date),
            y: rows.map(() => -0.03),
            marker: {
							symbol: 'line-ns',
							size: 8,
							color: '#333',
							line: { color: '#333', width: 1.5 },
						},
            hovertemplate: 'Scan ending %{x}<extra></extra>',
            showlegend: false,
          },
          {
            type: 'bar' as const,
            x: rows.map((r) => r.end_date),
            y: ys,
            customdata: rows.map((r) => [r.dates_present, r.total_dates]),
            marker: { color: ys.map((v) => gradientColor(v)) },
            hovertemplate:
              'Scan ending %{x}<br>' +
              'Coverage: %{customdata[0]} / %{customdata[1]} trade days = %{y:.1%}' +
              '<extra></extra>',
            showlegend: false,
          },
        ]}
        layout={{
          title: {
            text:
              `Plot F — Scan interval coverage for ${activeSymbol}` +
              '<br><sub>' +
              'coverage rate = OHLCV-present trade days ÷ trade days in the scan interval &nbsp;·&nbsp; ' +
              '<span style="color:red">■</span> 0% &nbsp; ' +
              '<span style="color:gold">■</span> 50% &nbsp; ' +
              '<span style="color:green">■</span> 100%' +
              '</sub>',
          },
          height: 360,
          // Matches Plot E's margins so vertical pixel positions align.
          margin: { l: 80, r: 20, t: 70, b: 60 },
          xaxis: {
            title: { text: 'scan end_date' },
            type: 'date',
            range: xRange ?? undefined,
          },
          yaxis: { title: { text: 'coverage rate' }, range: [-0.05, 1.05], autorange: false },
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const x = (e.points?.[0] as { x?: string } | undefined)?.x;
          if (x) setDateRange([x, x]);
        }}
      />
    </div>
  );
}
