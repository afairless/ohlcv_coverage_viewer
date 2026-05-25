import type { PresenceRow, OutsideWindowRow } from '@shared/types';

export interface TimelineMatrix {
  x: string[];
  y: string[];
  z: (number | null)[][];
}

export type TimelineResolution = 'day' | 'week' | 'month' | '30day';

const MS_PER_DAY = 86_400_000;

// ISO 8601 week number using the "shift to Thursday" trick. Returns the ISO
// week year (not necessarily the calendar year) plus the 1-based week index.
function isoWeek(d: Date): { year: number; week: number } {
  const date = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    ((date.getTime() - yearStart.getTime()) / MS_PER_DAY + 1) / 7,
  );
  return { year: date.getUTCFullYear(), week };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function parseISODate(s: string): Date {
  // 'YYYY-MM-DD' as UTC midnight, so arithmetic doesn't drift by TZ offset.
  return new Date(`${s}T00:00:00Z`);
}

function formatISODate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Compute the bucket key for a given ISO date string under a resolution.
 *  `anchor` (a 'YYYY-MM-DD' date string) is required for `'30day'` and ignored
 *  otherwise; it is the earliest date in the data set. */
export function bucketDate(
  date: string,
  resolution: TimelineResolution,
  anchor?: string,
): string {
  if (resolution === 'day') return date;
  if (resolution === 'month') return date.slice(0, 7);
  if (resolution === 'week') {
    const { year, week } = isoWeek(parseISODate(date));
    return `${year}-W${pad2(week)}`;
  }
  // '30day' — anchor at the earliest observed date and emit the start of the
  // 30-day bucket as 'YYYY-MM-DD'. Anchor is required; callers compute it
  // once per matrix build.
  if (!anchor) throw new Error("bucketDate('30day') requires an anchor");
  const a = parseISODate(anchor);
  const d = parseISODate(date);
  const daysSinceAnchor = Math.floor((d.getTime() - a.getTime()) / MS_PER_DAY);
  const bucketIndex = Math.floor(daysSinceAnchor / 30);
  const start = new Date(a.getTime() + bucketIndex * 30 * MS_PER_DAY);
  return formatISODate(start);
}

function earliestDate(
  presenceRows: PresenceRow[],
  outsideRows: OutsideWindowRow[],
  includeOutside: boolean,
): string | undefined {
  let min: string | undefined;
  for (const r of presenceRows) {
    if (!min || r.date < min) min = r.date;
  }
  if (includeOutside) {
    for (const r of outsideRows) {
      if (!min || r.date < min) min = r.date;
    }
  }
  return min;
}

export function buildTimelineMatrix(
  presenceRows: PresenceRow[],
  outsideRows: OutsideWindowRow[],
  symbols: string[],
  showOutsideWindow: boolean,
  resolution: TimelineResolution = 'day',
): TimelineMatrix {
  const anchor =
    resolution === '30day'
      ? earliestDate(presenceRows, outsideRows, showOutsideWindow)
      : undefined;

  const bucket = (date: string) => bucketDate(date, resolution, anchor);

  // Track every observed bucket and three exclusive priority sets:
  //   present > absent > outside  (only outside is gated on the toggle)
  // Plotly will sort the x-axis lexicographically; YYYY-MM-DD, YYYY-MM, and
  // YYYY-Www all sort chronologically as strings, so no extra ordering work
  // is required.
  const buckets = new Set<string>();
  const presentSet = new Set<string>();
  const absentSet = new Set<string>();
  const outsideSet = new Set<string>();

  for (const r of presenceRows) {
    const b = bucket(r.date);
    buckets.add(b);
    const key = `${r.symbol}|${b}`;
    if (r.ohlcv_present) presentSet.add(key);
    else absentSet.add(key);
  }

  if (showOutsideWindow) {
    for (const r of outsideRows) {
      const b = bucket(r.date);
      buckets.add(b);
      outsideSet.add(`${r.symbol}|${b}`);
    }
  }

  const x = Array.from(buckets).sort();
  const z = symbols.map((sym) =>
    x.map((b) => {
      const key = `${sym}|${b}`;
      if (presentSet.has(key)) return 2;
      if (absentSet.has(key)) return 0;
      if (outsideSet.has(key)) return 1;
      return null;
    }),
  );

  return { x, y: symbols, z };
}
