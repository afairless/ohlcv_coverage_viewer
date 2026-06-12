import Plot from '../Plot';
import { useQueryClient } from '@tanstack/react-query';
import { PRE_WINDOW_CONFIGS, type PRE_OFFSETS, type SymbolSummaryRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

const WEEKS: Record<(typeof PRE_OFFSETS)[number], number> = {
  '1w': 1,
  '2w': 2,
  '4w': 4,
  '12w': 12,
  '24w': 24,
};

export function CoverageVsWindowLine() {
  const qc = useQueryClient();
  const selected = useFilterStore((s) => s.selectedSymbols);

  const rowsByWindow = PRE_WINDOW_CONFIGS.map(
    (cfg) => qc.getQueryData<SymbolSummaryRow[]>(['symbolSummary', cfg.pre ?? 'null', 'null']) ?? [],
  );

  const aggregate = {
    type: 'scatter' as const,
    mode: 'lines+markers' as const,
    name: 'all symbols (mean)',
    x: PRE_WINDOW_CONFIGS.map((cfg) => WEEKS[cfg.pre!]),
    y: rowsByWindow.map((rows) =>
      rows.length
        ? rows.reduce((s, r) => s + r.coverage_rate, 0) / rows.length
        : 0,
    ),
    line: { width: 3, color: 'black' },
  };

  const perSymbol = selected.map((sym) => ({
    type: 'scatter' as const,
    mode: 'lines+markers' as const,
    name: sym,
    x: PRE_WINDOW_CONFIGS.map((cfg) => WEEKS[cfg.pre!]),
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
          xaxis: { title: { text: 'Window (weeks)' } },
          yaxis: { title: { text: 'Coverage (proportion)' }, range: [0, 1.05] },
        }}
        style={{ width: '100%' }}
      />
    </div>
  );
}
