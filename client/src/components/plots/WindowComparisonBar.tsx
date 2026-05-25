import Plot from '../Plot';
import { useQueryClient } from '@tanstack/react-query';
import { WINDOWS, type WindowSize, type SymbolSummaryRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

export function WindowComparisonBar() {
  const qc = useQueryClient();
  const selected = useFilterStore((s) => s.selectedSymbols);
  if (selected.length === 0) {
    return (
      <div data-testid="plot-l">Select symbols to compare across windows.</div>
    );
  }
  const traces = WINDOWS.map((w) => {
    const rows =
      qc.getQueryData<SymbolSummaryRow[]>(['symbolSummary', w]) ?? [];
    const map = new Map(rows.map((r) => [r.symbol, r.coverage_rate]));
    return {
      type: 'bar' as const,
      name: w,
      x: selected,
      y: selected.map((s) => map.get(s) ?? 0),
    };
  });
  return (
    <div data-testid="plot-l">
      <Plot
        data={traces as never[]}
        layout={{
          title: { text: 'Plot L — Coverage by symbol × window' },
          height: 320,
          barmode: 'group',
          margin: { l: 50, r: 20, t: 40, b: 60 },
          yaxis: { range: [0, 1] },
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}
