import { useMemo } from 'react';
import { useFilterStore } from '../../store/filterStore';
import { useSymbolSummary } from '../../hooks/useSymbolSummary';
import { useGapStats } from '../../hooks/useGapStats';
import { useCategories } from '../../hooks/useCategories';
import { usePresenceData } from '../../hooks/usePresenceData';
import { PresenceTimeline } from '../plots/PresenceTimeline';
import { ScanIntervalBar } from '../plots/ScanIntervalBar';
import { MultiSymbolHeatmap } from '../plots/MultiSymbolHeatmap';
import { GapHistogram } from '../plots/GapHistogram';
import { computeGapRuns } from '../../utils/gaps';

const DASH = '—';

function num(value: number | undefined | null): string {
  return value == null ? DASH : value.toLocaleString();
}

function SymbolStatsTable() {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const { data: summary } = useSymbolSummary();
  const { data: gaps } = useGapStats();
  const { data: cats } = useCategories();
  const { data: presence } = usePresenceData();

  const summaryMap = useMemo(
    () => new Map((summary ?? []).map((r) => [r.symbol, r])),
    [summary],
  );
  const gapMap = useMemo(
    () => new Map((gaps ?? []).map((g) => [g.symbol, g])),
    [gaps],
  );
  const catMap = useMemo(() => {
    const m = new Map<string, string[]>();
    (cats ?? []).forEach(({ symbol, category }) => {
      const arr = m.get(symbol) ?? [];
      arr.push(category);
      m.set(symbol, arr);
    });
    return m;
  }, [cats]);

  // First / last OHLCV date come from the presence rows where ohlcv_present
  // is true. The presence query only fires when at least one symbol is
  // selected, so the table will show '—' for those columns until it resolves.
  const presenceExtents = useMemo(() => {
    const m = new Map<string, { first: string; last: string }>();
    for (const r of presence ?? []) {
      if (!r.ohlcv_present) continue;
      const cur = m.get(r.symbol);
      if (!cur) {
        m.set(r.symbol, { first: r.date, last: r.date });
      } else {
        if (r.date < cur.first) cur.first = r.date;
        if (r.date > cur.last) cur.last = r.date;
      }
    }
    return m;
  }, [presence]);

  if (selectedSymbols.length === 0) return null;

  const numericCellStyle: React.CSSProperties = {
    padding: '0.25rem 0.5rem',
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
  };
  const textCellStyle: React.CSSProperties = {
    padding: '0.25rem 0.5rem',
    textAlign: 'left',
  };
  const headerStyle: React.CSSProperties = {
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid #ccc',
    textAlign: 'left',
    fontWeight: 600,
    fontSize: '0.8rem',
    whiteSpace: 'nowrap',
  };

  return (
    <div data-testid="symbol-stats-table" style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', fontSize: '0.85rem' }}>
        <thead>
          <tr>
            <th style={headerStyle}>Symbol</th>
            <th style={headerStyle}>Category</th>
            <th style={{ ...headerStyle, textAlign: 'right' }}># Total Days</th>
            <th style={{ ...headerStyle, textAlign: 'right' }}>
              # Covered Days
            </th>
            <th style={{ ...headerStyle, textAlign: 'right' }}>Coverage %</th>
            <th style={{ ...headerStyle, textAlign: 'right' }}>
              # Missing Days
            </th>
            <th style={{ ...headerStyle, textAlign: 'right' }}>
              # Scan Intervals
            </th>
            <th style={{ ...headerStyle, textAlign: 'right' }}>
              Longest # Trade Days Gap
            </th>
            <th style={{ ...headerStyle, textAlign: 'right' }}>
              Longest # Calendar Days Gap
            </th>
            <th style={headerStyle}>First OHLCV Date</th>
            <th style={headerStyle}>Last OHLCV Date</th>
          </tr>
        </thead>
        <tbody>
          {selectedSymbols.map((sym) => {
            const s = summaryMap.get(sym);
            const g = gapMap.get(sym);
            const cs = catMap.get(sym) ?? [];
            const ext = presenceExtents.get(sym);

            const missing = s ? s.total_dates - s.dates_present : null;

            // A fully-covered symbol has no GapStatsRow but isn't missing
            // data; report 0 for both gap columns. A zero-coverage symbol
            // does appear in gapStats with a single large run.
            const isFullyCovered = !!s && s.all_ohlcv_dates_present;
            const tradeGap = g
              ? g.longest_gap
              : isFullyCovered
                ? 0
                : null;
            const calendarGap = g
              ? g.longest_gap_calendar_days
              : isFullyCovered
                ? 0
                : null;

            return (
              <tr
                key={sym}
                style={{ borderBottom: '1px solid #eee' }}
                data-testid={`symbol-row-${sym}`}
              >
                <td style={{ ...textCellStyle, fontWeight: 600 }}>{sym}</td>
                <td style={textCellStyle}>
                  {cs.length ? cs.join(', ') : 'Uncategorized'}
                </td>
                <td style={numericCellStyle}>{num(s?.total_dates)}</td>
                <td style={numericCellStyle}>{num(s?.dates_present)}</td>
                <td style={numericCellStyle}>
                  {s ? (s.coverage_rate * 100).toFixed(1) : DASH}
                </td>
                <td style={numericCellStyle}>{num(missing)}</td>
                <td style={numericCellStyle}>{num(s?.scan_count)}</td>
                <td style={numericCellStyle}>{num(tradeGap)}</td>
                <td style={numericCellStyle}>{num(calendarGap)}</td>
                <td style={textCellStyle}>{ext?.first ?? DASH}</td>
                <td style={textCellStyle}>{ext?.last ?? DASH}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function SymbolTab() {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const { data: presence } = usePresenceData();
  const perSymbolGapValues = useMemo(() => {
    if (!selectedSymbols.length || !presence) return [];
    const rows = presence.filter((p) => p.symbol === selectedSymbols[0]);
    return computeGapRuns(rows);
  }, [presence, selectedSymbols]);

  if (selectedSymbols.length === 0) {
    return <div>Select a symbol from the Overview tab or sidebar.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <SymbolStatsTable />
      <PresenceTimeline />
      <ScanIntervalBar />
      <MultiSymbolHeatmap />
      <GapHistogram
        testid="plot-h"
        title={`Plot H — Gap distribution for ${selectedSymbols[0]}`}
        values={perSymbolGapValues}
        showReferenceLines={false}
      />
    </div>
  );
}
