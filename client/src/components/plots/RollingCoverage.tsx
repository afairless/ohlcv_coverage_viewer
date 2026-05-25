import Plot from '../Plot';
import { useScanIntervals } from '../../hooks/useScanIntervals';
import { useCategories } from '../../hooks/useCategories';
import {
  rollingCoverageByCategory,
  UNIVERSE_LABEL,
} from '../../utils/coverageByMonth';

export function RollingCoverage() {
  const { data } = useScanIntervals();
  const { data: categories } = useCategories();
  if (!data) return <div data-testid="plot-j">Loading...</div>;

  const groups = rollingCoverageByCategory(data, categories ?? []);
  return (
    <div data-testid="plot-j">
      <Plot
        data={groups.map((g) => ({
          type: 'scatter' as const,
          mode: 'lines+markers' as const,
          name: g.name,
          x: g.months,
          y: g.coverage,
          // Universe line slightly thicker so it reads as the baseline.
          line:
            g.name === UNIVERSE_LABEL
              ? { width: 3, color: 'black' }
              : undefined,
        }))}
        layout={{
          title: {
            text:
              'Plot J — Monthly coverage: universe vs. categories' +
              '<br><sub>' +
              'one line per category in symbol_categories.csv; symbols in ' +
              'multiple categories count in each' +
              '</sub>',
          },
          height: 360,
          margin: { l: 50, r: 20, t: 70, b: 40 },
          yaxis: { title: { text: 'coverage rate' }, range: [0, 1] },
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}
