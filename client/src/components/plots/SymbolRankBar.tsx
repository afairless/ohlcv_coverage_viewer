import { useState } from 'react';
import Plot from '../Plot';
import type { SymbolSummaryRow, GapStatsRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

interface Props {
  rows: SymbolSummaryRow[];
  gaps: GapStatsRow[];
}

export function SymbolRankBar({ rows, gaps }: Props) {
  const [sortKey, setSortKey] = useState<'coverage' | 'gap'>('coverage');
  const [n, setN] = useState(10);
  const [mode, setMode] = useState<'best' | 'worst'>('worst');
  const toggleSymbol = useFilterStore((s) => s.toggleSymbol);

  const gapMap = new Map(gaps.map((g) => [g.symbol, g]));

  const sorted = [...rows].sort((a, b) => {
    if (sortKey === 'coverage') return a.coverage_rate - b.coverage_rate;
    return (gapMap.get(a.symbol)?.longest_gap ?? 0) -
      (gapMap.get(b.symbol)?.longest_gap ?? 0);
  });
  const slice = mode === 'worst' ? sorted.slice(0, n) : sorted.slice(-n).reverse();

  const ys = slice.map((r) => r.symbol);
  const xs = slice.map((r) =>
    sortKey === 'coverage'
      ? r.coverage_rate
      : gapMap.get(r.symbol)?.longest_gap ?? 0,
  );

  return (
    <div data-testid="plot-d">
      <div style={{ marginBottom: '0.5rem' }}>
        <label>
          Sort by{' '}
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as 'coverage' | 'gap')}
          >
            <option value="coverage">coverage rate</option>
            <option value="gap">longest gap</option>
          </select>
        </label>{' '}
        <label>
          Show{' '}
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'best' | 'worst')}
          >
            <option value="worst">worst</option>
            <option value="best">best</option>
          </select>
        </label>{' '}
        N:{' '}
        <input
          type="number"
          min={5}
          max={50}
          value={n}
          onChange={(e) => setN(Number(e.target.value) || 10)}
          style={{ width: '4em' }}
        />
      </div>
      <Plot
        data={[
          {
            type: 'bar',
            orientation: 'h',
            x: xs,
            y: ys,
            marker: { color: '#3b82f6' },
          },
        ]}
        layout={{
          title: { text: `Plot D — ${mode} ${n} by ${sortKey}` },
          height: Math.max(240, 18 * n + 60),
          margin: { l: 80, r: 20, t: 40, b: 40 },
        }}
        style={{ width: '100%' }}
        onClick={(e) => {
          const sym = (e.points?.[0] as { y?: string } | undefined)?.y;
          if (sym) toggleSymbol(sym);
        }}
      />
    </div>
  );
}
