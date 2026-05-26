import Plot from '../Plot';
import { useYearMonthCoverage } from '../../hooks/useYearMonthCoverage';
import { buildYearMonthMatrix } from '../../utils/heatmap';
import { useFilterStore } from '../../store/filterStore';
import { COVERAGE_COLORSCALE } from '../../utils/coverageGradient';

export function YearMonthHeatmap({ symbols }: { symbols?: string[] } = {}) {
  const { data } = useYearMonthCoverage(symbols);
  const setDateRange = useFilterStore((s) => s.setDateRange);
  const matrix = buildYearMonthMatrix(data ?? []);
  return (
    <div data-testid="plot-c">
      <Plot
        data={[
          {
            type: 'heatmap',
            x: matrix.months,
            y: matrix.years,
            z: matrix.z as number[][],
            zmin: 0,
            zmax: 1,
            colorscale: COVERAGE_COLORSCALE as Array<[number, string]>,
            colorbar: { title: { text: 'Proportion' } },
          },
        ]}
        layout={{
          title: { text: 'Plot C — Year × Month coverage' },
          height: 320,
          margin: { l: 50, r: 20, t: 40, b: 40 },
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const pt = e.points?.[0] as
            | { x?: string; y?: number }
            | undefined;
          if (!pt || pt.x == null || pt.y == null) return;
          const monthIndex = matrix.months.indexOf(pt.x);
          if (monthIndex < 0) return;
          const mm = String(monthIndex + 1).padStart(2, '0');
          const first = `${pt.y}-${mm}-01`;
          const lastDay = new Date(pt.y, monthIndex + 1, 0).getDate();
          const last = `${pt.y}-${mm}-${String(lastDay).padStart(2, '0')}`;
          setDateRange([first, last]);
        }}
      />
    </div>
  );
}
