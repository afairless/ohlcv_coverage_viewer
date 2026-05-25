import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { queryYearMonthCoverage } from '../../src/queries/yearMonthCoverage';

const PRESENCE = resolve(__dirname, '../fixtures/tiny_24w_presence.parquet');

describe('queryYearMonthCoverage', () => {
  it('emits one row per observed YYYY-MM with a coverage_rate in [0, 1]', async () => {
    const rows = await queryYearMonthCoverage('24w', PRESENCE);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.year_month).toMatch(/^\d{4}-\d{2}$/);
      expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
      expect(r.coverage_rate).toBeLessThanOrEqual(1);
    }
  });

  it('rows are sorted by year_month ascending', async () => {
    const rows = await queryYearMonthCoverage('24w', PRESENCE);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1].year_month <= rows[i].year_month).toBe(true);
    }
  });
});
