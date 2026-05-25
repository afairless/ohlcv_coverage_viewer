import { useFilterStore } from '../store/filterStore';

/** The "effective" active symbol for per-symbol Symbol Explorer plots
 *  (Plot F, Plot H). Returns the user-picked `activeSymbol` when it is still
 *  in the selection; otherwise falls back to the first selected symbol; null
 *  if nothing is selected. This lets callers ignore the staleness case. */
export function useActiveSymbol(): string | null {
  const selected = useFilterStore((s) => s.selectedSymbols);
  const active = useFilterStore((s) => s.activeSymbol);
  if (active && selected.includes(active)) return active;
  return selected[0] ?? null;
}
