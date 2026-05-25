import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  WINDOWS,
  type GapStatsRow,
  type SymbolSummaryRow,
} from '@shared/types';
import { useFilterStore } from '../../store/filterStore';
import { WindowComparisonBar } from '../plots/WindowComparisonBar';
import { CoverageVsWindowLine } from '../plots/CoverageVsWindowLine';
import { CrossWindowHeatmap } from '../plots/CrossWindowHeatmap';

function ComparisonTable({ mode }: { mode: 'coverage' | 'gap' }) {
  const qc = useQueryClient();
  const selected = useFilterStore((s) => s.selectedSymbols);
  if (!selected.length)
    return <div>Select symbols to populate the comparison table.</div>;

  const summaries = WINDOWS.map(
    (w) => qc.getQueryData<SymbolSummaryRow[]>(['symbolSummary', w]) ?? [],
  );
  const gaps = WINDOWS.map(
    (w) => qc.getQueryData<GapStatsRow[]>(['gapStats', w]) ?? [],
  );

  function cell(sym: string, idx: number): string {
    const s = summaries[idx].find((r) => r.symbol === sym);
    if (mode === 'coverage') {
      return s ? `${(s.coverage_rate * 100).toFixed(1)}%` : '—';
    }
    if (!s || s.dates_present === 0) return '—';
    const g = gaps[idx].find((x) => x.symbol === sym);
    if (!g) return '0';
    return String(g.longest_gap);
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
                style={{ padding: '0.25rem 0.5rem', textAlign: 'right' }}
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
  const [mode, setMode] = useState<'coverage' | 'gap'>('coverage');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <WindowComparisonBar />
      <CoverageVsWindowLine />
      <CrossWindowHeatmap />
      <div>
        <label>
          Table mode:{' '}
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'coverage' | 'gap')}
          >
            <option value="coverage">Coverage</option>
            <option value="gap">Longest gap</option>
          </select>
        </label>
      </div>
      <ComparisonTable mode={mode} />
    </div>
  );
}
