import type { ScanIntervalRow, SymbolCategory } from '@shared/types';

export interface MonthlyCoverageGroup {
  /** Trace name shown in the Plotly legend. */
  name: string;
  /** Sorted 'YYYY-MM' month keys that contain at least one row for this group. */
  months: string[];
  /** Parallel to `months`; values are in [0, 1] (Σ present ÷ Σ total). */
  coverage: number[];
}

/** Universe label used for the first returned group. */
export const UNIVERSE_LABEL = 'all symbols (universe)';

/** Aggregate scan-interval rows into monthly coverage traces, one for the
 *  whole universe and one per category found in `categories`.
 *
 *  - Symbols can belong to multiple categories; their rows contribute to
 *    each category's aggregate independently.
 *  - The universe aggregate counts each row exactly once regardless of how
 *    many categories its symbol has.
 *  - Symbols not present in `categories` still contribute to the universe
 *    line but not to any category line. */
export function rollingCoverageByCategory(
  rows: ScanIntervalRow[],
  categories: SymbolCategory[],
): MonthlyCoverageGroup[] {
  // symbol → list of categories (deduped)
  const symbolToCategories = new Map<string, string[]>();
  for (const { symbol, category } of categories) {
    const arr = symbolToCategories.get(symbol) ?? [];
    if (!arr.includes(category)) arr.push(category);
    symbolToCategories.set(symbol, arr);
  }

  interface Bucket {
    present: number;
    total: number;
  }
  const universe = new Map<string, Bucket>();
  const perCategory = new Map<string, Map<string, Bucket>>();

  const add = (bucketMap: Map<string, Bucket>, month: string, row: ScanIntervalRow) => {
    const b = bucketMap.get(month) ?? { present: 0, total: 0 };
    b.present += row.dates_present;
    b.total += row.total_dates;
    bucketMap.set(month, b);
  };

  for (const r of rows) {
    const month = r.end_date.slice(0, 7);
    add(universe, month, r);
    const cats = symbolToCategories.get(r.symbol);
    if (!cats) continue;
    for (const cat of cats) {
      let cm = perCategory.get(cat);
      if (!cm) {
        cm = new Map<string, Bucket>();
        perCategory.set(cat, cm);
      }
      add(cm, month, r);
    }
  }

  const toGroup = (name: string, m: Map<string, Bucket>): MonthlyCoverageGroup => {
    const months = [...m.keys()].sort();
    return {
      name,
      months,
      coverage: months.map((mo) => {
        const b = m.get(mo)!;
        return b.total > 0 ? b.present / b.total : 0;
      }),
    };
  };

  const groups: MonthlyCoverageGroup[] = [toGroup(UNIVERSE_LABEL, universe)];
  for (const cat of [...perCategory.keys()].sort()) {
    groups.push(toGroup(cat, perCategory.get(cat)!));
  }
  return groups;
}
