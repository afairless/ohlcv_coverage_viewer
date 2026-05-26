import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { WINDOWS, type SymbolSummaryRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';
import { WindowComparisonBar } from '../plots/WindowComparisonBar';
import { CoverageVsWindowLine } from '../plots/CoverageVsWindowLine';
import { CrossWindowHeatmap } from '../plots/CrossWindowHeatmap';

const DASH = '—';

function ComparisonTable() {
  const qc = useQueryClient();
  const selected = useFilterStore((s) => s.selectedSymbols);
  if (!selected.length)
    return <div>Select symbols to populate the comparison table.</div>;

  const summaries = WINDOWS.map(
    (w) => qc.getQueryData<SymbolSummaryRow[]>(['symbolSummary', w]) ?? [],
  );

  function cell(sym: string, idx: number): ReactNode {
    const s = summaries[idx].find((r) => r.symbol === sym);
    if (!s) return DASH;
    return (
      <>
        <div>{(s.coverage_rate * 100).toFixed(1)}%</div>
        <div style={{ fontSize: '0.75em', color: '#666' }}>
          {s.dates_present.toLocaleString()} /{' '}
          {s.total_dates.toLocaleString()}
        </div>
      </>
    );
  }

  return (
    <table style={{ borderCollapse: 'collapse' }} data-testid="comparison-table">
      <thead>
        <tr>
          <th style={{ textAlign: 'left', padding: '0.25rem 0.5rem' }}>
            Symbol
          </th>
          {WINDOWS.map((w) => (
            <th key={w} style={{ padding: '0.25rem 0.5rem' }}>
              {w}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {selected.map((sym) => (
          <tr key={sym}>
            <td style={{ padding: '0.25rem 0.5rem' }}>{sym}</td>
            {WINDOWS.map((_, i) => (
              <td
                key={i}
                style={{
                  padding: '0.25rem 0.5rem',
                  textAlign: 'right',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {cell(sym, i)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function WindowTab() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <WindowComparisonBar />
      <CoverageVsWindowLine />
      <CrossWindowHeatmap />
      <ComparisonTable />
    </div>
  );
}
