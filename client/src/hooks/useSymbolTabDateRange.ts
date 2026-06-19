import { useMemo } from 'react';
import { usePresenceData } from './usePresenceData';
import { useOutsideWindow } from './useOutsideWindow';
import { useSymbolEvents } from './useSymbolEvents';
import { useFilterStore } from '../store/filterStore';

/** Union of every date observed across the Symbol Explorer's per-symbol data:
 *  presence rows, outside-window rows, and scan-interval end dates. Returned
 *  as a `[min, max]` 'YYYY-MM-DD' pair so Plot E and Plot F can both pin
 *  `xaxis.range` to the same extent and stay vertically aligned regardless
 *  of which symbol is active. Returns `null` while the relevant queries are
 *  loading or every input is empty. */
export function useSymbolTabDateRange(): [string, string] | null {
  const selectedSymbols = useFilterStore((s) => s.selectedSymbols);
  const { data: presence } = usePresenceData();
  const { data: outside } = useOutsideWindow(
    selectedSymbols.length ? selectedSymbols : undefined,
  );
	const { data: symbolEvents } = useSymbolEvents(
    selectedSymbols.length ? selectedSymbols : undefined,
  );

  return useMemo(() => {
    let min: string | undefined;
    let max: string | undefined;
    const track = (d: string) => {
      if (!min || d < min) min = d;
      if (!max || d > max) max = d;
    };
    for (const r of presence ?? []) track(r.date);
    for (const r of outside ?? []) track(r.date);
    for (const r of symbolEvents ?? []) track(r.end_date);
    return min && max ? [min, max] : null;
  }, [presence, outside, symbolEvents]);
}
