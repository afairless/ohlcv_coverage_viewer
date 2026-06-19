import { useMemo, useState } from 'react';
import { useFilterStore, type SymbolSortColumn } from '../../store/filterStore';
import {
  useOrderedSelectedSymbols,
  type SymbolRowData,
} from '../../hooks/useOrderedSelectedSymbols';
import { usePresenceData } from '../../hooks/usePresenceData';
import { useActiveSymbol } from '../../hooks/useActiveSymbol';
import { useSymbolTabDateRange } from '../../hooks/useSymbolTabDateRange';
import { PresenceTimeline } from '../plots/PresenceTimeline';
import { SymbolEventIntervalBar } from '../plots/SymbolEventIntervalBar';
import { SymbolEventCoverageScatter } from '../plots/SymbolEventCoverageScatter';
import { GapHistogram } from '../plots/GapHistogram';
import { computeGapRuns } from '../../utils/gaps';

const DASH = '—';
const ROW_HEIGHT = 28;
const HEADER_HEIGHT = 36;

const COLUMNS: {
  id: SymbolSortColumn;
  label: string;
  align: 'left' | 'right';
  render: (r: SymbolRowData) => string;
}[] = [
  {
    id: 'symbol',
    label: 'Symbol',
    align: 'left',
    render: (r) => r.symbol,
  },
  {
    id: 'category',
    label: 'Sector',
    align: 'left',
    render: (r) => (r.categories.length ? r.categories.join(', ') : 'Uncategorized'),
  },
  {
    id: 'days_gap',
    label: 'Longest # Days Gap',
    align: 'right',
    render: (r) => {
      if (r.gap) return r.gap.longest_gap.toLocaleString();
      if (r.summary?.all_ohlcv_dates_present) return '0';
      return DASH;
    },
  },
  {
    id: 'missing_days',
    label: '# Missing Days',
    align: 'right',
    render: (r) =>
      r.summary
        ? (r.summary.total_dates - r.summary.dates_present).toLocaleString()
        : DASH,
  },
  {
    id: 'coverage_pct',
    label: 'Coverage %',
    align: 'right',
    render: (r) =>
      r.summary ? (r.summary.coverage_rate * 100).toFixed(1) : DASH,
  },
  {
    id: 'covered_days',
    label: '# Covered Days',
    align: 'right',
    render: (r) =>
      r.summary ? r.summary.dates_present.toLocaleString() : DASH,
  },
  {
    id: 'total_days',
    label: '# Total Days',
    align: 'right',
    render: (r) =>
      r.summary ? r.summary.total_dates.toLocaleString() : DASH,
  },
  {
    id: 'symbol_event_count',
    label: '# Symbol Events',
    align: 'right',
    render: (r) =>
      r.summary ? r.summary.symbol_event_count.toLocaleString() : DASH,
  },
  {
    id: 'symbol_event_count_no_gaps',
    label: '# Symbol Events with No Gaps',
    align: 'right',
    render: (r) =>
      r.summary ? r.summary.symbol_event_count_no_gaps.toLocaleString() : DASH,
  },
  {
    id: 'symbol_event_no_gaps_pct',
    label: '% Symbol Events with No Gaps',
    align: 'right',
    render: (r) => {
      const s = r.summary;
      if (!s || s.symbol_event_count === 0) return DASH;
      return ((s.symbol_event_count_no_gaps / s.symbol_event_count) * 100).toFixed(1);
    },
  },
  {
    id: 'first_date',
    label: 'First OHLCV Date',
    align: 'left',
    render: (r) => r.firstDate ?? DASH,
  },
  {
    id: 'last_date',
    label: 'Last OHLCV Date',
    align: 'left',
    render: (r) => r.lastDate ?? DASH,
  },
];

function SortIndicator({ active }: { active: 'asc' | 'desc' | null }) {
  if (active === 'asc') return <span style={{ marginLeft: 4 }}>▲</span>;
  if (active === 'desc') return <span style={{ marginLeft: 4 }}>▼</span>;
  return <span style={{ marginLeft: 4, color: '#bbb' }}>↕</span>;
}

function SymbolStatsTable() {
  const { rows } = useOrderedSelectedSymbols();
  const sort = useFilterStore((s) => s.symbolSort);
  const toggleSymbolSort = useFilterStore((s) => s.toggleSymbolSort);
  const setSymbolSort = useFilterStore((s) => s.setSymbolSort);

  const [maxVisibleRows, setMaxVisibleRows] = useState(10);

  // Header is sticky inside the scroll container, so the visible area only
  // needs to grow with the row count up to the user-chosen cap.
  const visibleRows = Math.min(rows.length, Math.max(1, maxVisibleRows));
  const scrollMaxHeight = HEADER_HEIGHT + visibleRows * ROW_HEIGHT + 2;

  if (rows.length === 0) return null;

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          marginBottom: '0.4rem',
          fontSize: '0.85rem',
        }}
      >
        <label>
          Rows visible:{' '}
          <input
            type="number"
            min={1}
            max={Math.max(1, rows.length)}
            value={maxVisibleRows}
            onChange={(e) =>
              setMaxVisibleRows(Math.max(1, Number(e.target.value) || 1))
            }
            data-testid="rows-visible"
            style={{ width: '4em' }}
          />{' '}
          of {rows.length}
        </label>
        <button
          type="button"
          data-testid="reset-sort"
          onClick={() => setSymbolSort(null)}
          disabled={!sort}
          title="Restore insertion order"
        >
          Reset sort order
        </button>
        {sort && (
          <span style={{ color: '#666' }}>
            Sorted by <code>{sort.column}</code> ({sort.direction})
          </span>
        )}
      </div>

      <div
        data-testid="symbol-stats-table"
        style={{
          maxHeight: scrollMaxHeight,
          overflow: 'auto',
          border: '1px solid #ddd',
          borderRadius: 3,
        }}
      >
        <table
          style={{
            borderCollapse: 'collapse',
            fontSize: '0.85rem',
            width: '100%',
          }}
        >
          <thead>
            <tr>
              {COLUMNS.map((c) => {
                const active = sort?.column === c.id ? sort.direction : null;
                return (
                  <th
                    key={c.id}
                    data-testid={`th-${c.id}`}
                    onClick={() => toggleSymbolSort(c.id)}
                    style={{
                      position: 'sticky',
                      top: 0,
                      background: '#f5f5f5',
                      borderBottom: '1px solid #ccc',
                      padding: '0.4rem 0.5rem',
                      textAlign: c.align,
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                  >
                    {c.label}
                    <SortIndicator active={active} />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.symbol}
                style={{ borderBottom: '1px solid #eee', height: ROW_HEIGHT }}
                data-testid={`symbol-row-${r.symbol}`}
              >
                {COLUMNS.map((c) => (
                  <td
                    key={c.id}
                    style={{
                      padding: '0.25rem 0.5rem',
                      textAlign: c.align,
                      fontVariantNumeric: c.align === 'right'
                        ? 'tabular-nums'
                        : undefined,
                      fontWeight: c.id === 'symbol' ? 600 : undefined,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ActiveSymbolSelector() {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const setActiveSymbol = useFilterStore((s) => s.setActiveSymbol);
  const activeSymbol = useActiveSymbol();
  if (!activeSymbol || selectedSymbols.length === 0) return null;
  return (
    <label style={{ fontSize: '0.9rem' }}>
      Active symbol (Plots F & H):{' '}
      <select
        data-testid="active-symbol-select"
        value={activeSymbol}
        onChange={(e) => setActiveSymbol(e.target.value)}
      >
        {selectedSymbols.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SymbolTab() {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const activeSymbol = useActiveSymbol();
  const { data: presence } = usePresenceData();
  const xRange = useSymbolTabDateRange();
  const perSymbolGapValues = useMemo(() => {
    if (!activeSymbol || !presence) return [];
    const rows = presence.filter((p) => p.symbol === activeSymbol);
    return computeGapRuns(rows);
  }, [presence, activeSymbol]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {selectedSymbols.length === 0 ? (
        <div>Select a symbol from the Overview tab or sidebar.</div>
      ) : (
        <>
          <SymbolStatsTable />
          <PresenceTimeline xRange={xRange} />
          <ActiveSymbolSelector />
          <SymbolEventIntervalBar xRange={xRange} />
        </>
      )}
      <SymbolEventCoverageScatter xRange={xRange} />
      {selectedSymbols.length > 0 && (
        <GapHistogram
          testid="plot-h"
          title={`Plot H — Gap distribution for ${activeSymbol ?? '(none)'}`}
          values={perSymbolGapValues}
          showReferenceLines={false}
          color="#3b82f6"
        />
      )}
    </div>
  );
}
