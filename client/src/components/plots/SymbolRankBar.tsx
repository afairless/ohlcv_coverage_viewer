import { useState } from 'react';
import Plot from '../Plot';
import type { SymbolSummaryRow, GapStatsRow } from '@shared/types';
import { useFilterStore } from '../../store/filterStore';

interface Props {
  rows: SymbolSummaryRow[];
  gaps: GapStatsRow[];
}

type SortKey = 'coverage' | 'gap';
type Mode = 'largest' | 'smallest';

export function SymbolRankBar({ rows, gaps }: Props) {
  const [sortKey, setSortKey] = useState<SortKey>('coverage');
  const [n, setN] = useState(10);
  const [mode, setMode] = useState<Mode>('largest');
  const toggleSymbol = useFilterStore((s) => s.toggleSymbol);

  const gapMap = new Map(gaps.map((g) => [g.symbol, g]));

  const value = (r: SymbolSummaryRow) =>
    sortKey === 'coverage'
      ? r.coverage_rate
      : gapMap.get(r.symbol)?.longest_gap ?? 0;

  // Ascending by chosen metric.
  const sorted = [...rows].sort((a, b) => value(a) - value(b));
  // 'largest' = N largest values; 'smallest' = N smallest values.
  // Either way, keep the slice in ascending order so the horizontal bar chart
  // renders the largest value at the top and the smallest at the bottom.
  const slice = mode === 'largest' ? sorted.slice(-n) : sorted.slice(0, n);

  const ys = slice.map((r) => r.symbol);
  const xs = slice.map(value);

  return (
    <div data-testid="plot-d">
      <div style={{ marginBottom: '0.5rem' }}>
        <label>
          Sort by{' '}
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
          >
            <option value="coverage">coverage rate</option>
            <option value="gap">longest gap</option>
          </select>
        </label>{' '}
        <label>
          Show{' '}
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as Mode)}
          >
            <option value="largest">largest</option>
            <option value="smallest">smallest</option>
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
