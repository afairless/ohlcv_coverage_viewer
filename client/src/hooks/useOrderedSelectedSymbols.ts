import { useMemo } from 'react';
import { useFilterStore, type SymbolSortColumn } from '../store/filterStore';
import { useSymbolSummary } from './useSymbolSummary';
import { useGapStats } from './useGapStats';
import { useCategories } from './useCategories';
import { usePresenceData } from './usePresenceData';
import type {
  SymbolSummaryRow,
  GapStatsRow,
  SymbolCategory,
  PresenceRow,
} from '@shared/types';

export interface SymbolRowData {
  symbol: string;
  summary: SymbolSummaryRow | undefined;
  gap: GapStatsRow | undefined;
  categories: string[];
  firstDate: string | undefined;
  lastDate: string | undefined;
}

const SORT_KEY_FOR_NULL = Number.POSITIVE_INFINITY;

function valueFor(row: SymbolRowData, column: SymbolSortColumn): number | string {
  switch (column) {
    case 'symbol':
      return row.symbol;
    case 'category':
      return row.categories.join(', ') || '~Uncategorized';
    case 'total_days':
      return row.summary?.total_dates ?? SORT_KEY_FOR_NULL;
    case 'covered_days':
      return row.summary?.dates_present ?? SORT_KEY_FOR_NULL;
    case 'coverage_pct':
      return row.summary?.coverage_rate ?? SORT_KEY_FOR_NULL;
    case 'missing_days':
      return row.summary
        ? row.summary.total_dates - row.summary.dates_present
        : SORT_KEY_FOR_NULL;
    case 'scan_intervals':
      return row.summary?.scan_count ?? SORT_KEY_FOR_NULL;
    case 'scan_no_gaps':
      return row.summary?.scan_count_no_gaps ?? SORT_KEY_FOR_NULL;
    case 'scan_no_gaps_pct': {
      const s = row.summary;
      if (!s || s.scan_count === 0) return SORT_KEY_FOR_NULL;
      return (s.scan_count_no_gaps / s.scan_count) * 100;
    }
    case 'days_gap':
      // Fully covered symbols have no GapStatsRow but their gap is 0.
      if (row.gap) return row.gap.longest_gap;
      if (row.summary?.all_ohlcv_dates_present) return 0;
      return SORT_KEY_FOR_NULL;
    case 'first_date':
      return row.firstDate ?? '~';
    case 'last_date':
      return row.lastDate ?? '~';
  }
}

function compare(a: number | string, b: number | string): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

function buildIndex(
  summary: SymbolSummaryRow[] | undefined,
  gaps: GapStatsRow[] | undefined,
  cats: SymbolCategory[] | undefined,
  presence: PresenceRow[] | undefined,
) {
  const summaryMap = new Map((summary ?? []).map((r) => [r.symbol, r]));
  const gapMap = new Map((gaps ?? []).map((g) => [g.symbol, g]));
  const catMap = new Map<string, string[]>();
  for (const { symbol, sub_sector } of cats ?? []) {
    const arr = catMap.get(symbol) ?? [];
    arr.push(sub_sector);
    catMap.set(symbol, arr);
  }
  const extents = new Map<string, { first: string; last: string }>();
  for (const r of presence ?? []) {
    if (!r.ohlcv_present) continue;
    const cur = extents.get(r.symbol);
    if (!cur) {
      extents.set(r.symbol, { first: r.date, last: r.date });
    } else {
      if (r.date < cur.first) cur.first = r.date;
      if (r.date > cur.last) cur.last = r.date;
    }
  }
  return { summaryMap, gapMap, catMap, extents };
}

export interface OrderedSelection {
  /** Selected symbols in the active sort order, or insertion order when no sort is set. */
  symbols: string[];
  /** Per-symbol joined data, in the same order as `symbols`. */
  rows: SymbolRowData[];
}

export function useOrderedSelectedSymbols(): OrderedSelection {
  const selected = useFilterStore((s) => s.selectedSymbols);
  const sort = useFilterStore((s) => s.symbolSort);

  const { data: summary } = useSymbolSummary();
  const { data: gaps } = useGapStats();
  const { data: cats } = useCategories();
  const { data: presence } = usePresenceData();

  return useMemo(() => {
    const { summaryMap, gapMap, catMap, extents } = buildIndex(
      summary,
      gaps,
      cats,
      presence,
    );

    const rows: SymbolRowData[] = selected.map((symbol) => ({
      symbol,
      summary: summaryMap.get(symbol),
      gap: gapMap.get(symbol),
      categories: catMap.get(symbol) ?? [],
      firstDate: extents.get(symbol)?.first,
      lastDate: extents.get(symbol)?.last,
    }));

    if (!sort) return { symbols: selected, rows };

    const direction = sort.direction === 'asc' ? 1 : -1;
    const ordered = [...rows].sort(
      (a, b) => compare(valueFor(a, sort.column), valueFor(b, sort.column)) * direction,
    );
    return { symbols: ordered.map((r) => r.symbol), rows: ordered };
  }, [selected, sort, summary, gaps, cats, presence]);
}
