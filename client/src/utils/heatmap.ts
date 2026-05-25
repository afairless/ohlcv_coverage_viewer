import type { YearMonthCoverageRow } from '@shared/types';

export interface YearMonthMatrix {
  years: number[];
  months: string[];
  z: (number | null)[][];
}

export const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function buildYearMonthMatrix(
  rows: YearMonthCoverageRow[],
): YearMonthMatrix {
  const yearSet = new Set(
    rows.map((r) => parseInt(r.year_month.slice(0, 4), 10)),
  );
  const years = Array.from(yearSet).sort((a, b) => a - b);
  const lookup = new Map(rows.map((r) => [r.year_month, r.coverage_rate]));

  const z = years.map((year) =>
    Array.from({ length: 12 }, (_, i) => {
      const key = `${year}-${String(i + 1).padStart(2, '0')}`;
      return lookup.get(key) ?? null;
    }),
  );

  return { years, months: MONTH_LABELS, z };
}
