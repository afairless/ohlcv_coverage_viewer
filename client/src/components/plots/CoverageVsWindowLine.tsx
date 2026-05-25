import Plot from '../Plot';
import { useQueryClient } from '@tanstack/react-query';
import { WINDOWS, type SymbolSummaryRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

const WEEKS: Record<(typeof WINDOWS)[number], number> = {
  '1w': 1,
  '2w': 2,
  '4w': 4,
  '12w': 12,
  '24w': 24,
};

export function CoverageVsWindowLine() {
  const qc = useQueryClient();
  const selected = useFilterStore((s) => s.selectedSymbols);

  const rowsByWindow = WINDOWS.map(
    (w) => qc.getQueryData<SymbolSummaryRow[]>(['symbolSummary', w]) ?? [],
  );

  const aggregate = {
    type: 'scatter' as const,
    mode: 'lines+markers' as const,
    name: 'all (mean)',
    x: WINDOWS.map((w) => WEEKS[w]),
    y: rowsByWindow.map((rows) =>
      rows.length
        ? rows.reduce((s, r) => s + r.coverage_rate, 0) / rows.length
        : 0,
    ),
  };

  const perSymbol = selected.map((sym) => ({
    type: 'scatter' as const,
    mode: 'lines+markers' as const,
    name: sym,
    x: WINDOWS.map((w) => WEEKS[w]),
    y: rowsByWindow.map((rows) => {
      const r = rows.find((x) => x.symbol === sym);
      return r?.coverage_rate ?? 0;
    }),
  }));

  return (
    <div data-testid="plot-m">
      <Plot
        data={[aggregate, ...perSymbol]}
        layout={{
          title: { text: 'Plot M — Coverage vs window length' },
          height: 320,
          margin: { l: 50, r: 20, t: 40, b: 40 },
          xaxis: { title: { text: 'window (weeks)' } },
          yaxis: { range: [0, 1] },
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}
