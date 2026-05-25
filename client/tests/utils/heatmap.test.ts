import { describe, it, expect } from 'vitest';
import { buildYearMonthMatrix } from '../../src/utils/heatmap';

describe('buildYearMonthMatrix', () => {
  it('returns null for months not in the input', () => {
    const m = buildYearMonthMatrix([
      { year_month: '2024-01', coverage_rate: 0.5 },
      { year_month: '2024-12', coverage_rate: 0.7 },
    ]);
    expect(m.years).toEqual([2024]);
    expect(m.z[0]).toEqual([
      0.5,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      0.7,
    ]);
  });

  it('sorts years ascending', () => {
    const m = buildYearMonthMatrix([
      { year_month: '2025-03', coverage_rate: 0.1 },
      { year_month: '2023-06', coverage_rate: 0.2 },
    ]);
    expect(m.years).toEqual([2023, 2025]);
  });
});
