import type { PresenceRow, OutsideWindowRow } from '@shared/types';

export interface TimelineMatrix {
  x: string[];
  y: string[];
  z: (number | null)[][];
}

export function buildTimelineMatrix(
  presenceRows: PresenceRow[],
  outsideRows: OutsideWindowRow[],
  symbols: string[],
  showOutsideWindow: boolean,
): TimelineMatrix {
  const dateSet = new Set<string>(presenceRows.map((r) => r.date));
  if (showOutsideWindow) outsideRows.forEach((r) => dateSet.add(r.date));
  const x = Array.from(dateSet).sort();

  const presenceMap = new Map<string, number>();
  presenceRows.forEach((r) =>
    presenceMap.set(`${r.symbol}|${r.date}`, r.ohlcv_present ? 2 : 0),
  );
  const outsideSet = new Set<string>(
    outsideRows.map((r) => `${r.symbol}|${r.date}`),
  );

  const z = symbols.map((sym) =>
    x.map((date) => {
      const key = `${sym}|${date}`;
      if (presenceMap.has(key)) return presenceMap.get(key)!;
      if (showOutsideWindow && outsideSet.has(key)) return 1;
      return null;
    }),
  );

  return { x, y: symbols, z };
}
