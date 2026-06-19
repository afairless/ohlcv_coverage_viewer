import { useFilterStore } from '../../store/filterStore';
import { useGlobalStats } from '../../hooks/useGlobalStats';

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const int = (x: number) => x.toLocaleString();

export function GlobalStats() {
  const stats = useGlobalStats();
  const gapThreshold1 = useFilterStore((s) => s.gapThreshold1);
  const gapThreshold2 = useFilterStore((s) => s.gapThreshold2);
  const setGapThreshold1 = useFilterStore((s) => s.setGapThreshold1);
  const setGapThreshold2 = useFilterStore((s) => s.setGapThreshold2);

  if (!stats) return <div data-testid="global-stats">Loading...</div>;

  return (
    <div
      data-testid="global-stats"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '1rem',
        padding: '0.75rem 1rem',
        border: '1px solid #ddd',
        borderRadius: '4px',
        fontSize: '0.85rem',
      }}
    >
      <div>
        <div style={{ fontWeight: 600 }}>
          Pre: {stats.config.pre ?? 'off'} / Post: {stats.config.post ?? 'off'}
        </div>
        <div>
          Symbols: {int(stats.symbolsShown)} / {int(stats.symbolsTotal)}
        </div>
      </div>
      <div>
        <div style={{ fontWeight: 600 }}>Coverage</div>
        <div data-testid="mean-coverage">Mean: {pct(stats.meanCoverage)}</div>
        <div>Median: {pct(stats.medianCoverage)}</div>
        <div>Zero: {int(stats.zeroCount)}</div>
        <div>Full: {int(stats.fullCount)}</div>
      </div>
      <div>
        <div style={{ fontWeight: 600 }}>Days</div>
        <div data-testid="expected-days">Expected: {int(stats.expectedDays)}</div>
        <div>Present: {int(stats.daysPresent)}</div>
        <div data-testid="days-coverage-rate">Coverage: {pct(stats.daysCoverageRate)}</div>
      </div>
      <div>
        <div style={{ fontWeight: 600 }}>Gaps</div>
        <div>Mean longest: {stats.meanLongestGap.toFixed(1)}</div>
        <div>Median longest: {stats.medianLongestGap.toFixed(1)}</div>
        <div>
          Gap &gt;{' '}
          <input
            type="number"
            min={0}
            data-testid="gap-threshold-1"
            style={{ width: '3.5em' }}
            value={gapThreshold1}
            onChange={(e) => setGapThreshold1(Number(e.target.value) || 0)}
          />{' '}
          days:{' '}
          <span data-testid="pct-above-threshold-1">
            {pct(stats.pctSymbolsAboveGapThreshold1)}
          </span>
        </div>
        <div>
          Gap &gt;{' '}
          <input
            type="number"
            min={0}
            data-testid="gap-threshold-2"
            style={{ width: '3.5em' }}
            value={gapThreshold2}
            onChange={(e) => setGapThreshold2(Number(e.target.value) || 0)}
          />{' '}
          days:{' '}
          <span data-testid="pct-above-threshold-2">
            {pct(stats.pctSymbolsAboveGapThreshold2)}
          </span>
        </div>
      </div>
    </div>
  );
}
