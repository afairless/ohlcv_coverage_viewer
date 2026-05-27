import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { queryYearMonthCoverage } from '../../src/queries/yearMonthCoverage';

const FIXTURES = resolve(__dirname, '../fixtures');
const PRE_PRESENCE = `${FIXTURES}/tiny_24w_presence.parquet`;
const POST_PRESENCE = `${FIXTURES}/offset_1d/ohlcv_present_by_date_df.parquet`;

describe('queryYearMonthCoverage – pre-only', () => {
  it('emits one row per observed YYYY-MM with a coverage_rate in [0, 1]', async () => {
    const rows = await queryYearMonthCoverage(
      { pre: '24w', post: null },
      null,
      { preFile: PRE_PRESENCE },
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.year_month).toMatch(/^\d{4}-\d{2}$/);
      expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
      expect(r.coverage_rate).toBeLessThanOrEqual(1);
    }
  });

  it('rows are sorted by year_month ascending', async () => {
    const rows = await queryYearMonthCoverage(
      { pre: '24w', post: null },
      null,
      { preFile: PRE_PRESENCE },
    );
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i - 1].year_month <= rows[i].year_month).toBe(true);
    }
  });

  it('symbols filter restricts the aggregate to the requested set', async () => {
    const all = await queryYearMonthCoverage(
      { pre: '24w', post: null },
      null,
      { preFile: PRE_PRESENCE },
    );
    const spyOnly = await queryYearMonthCoverage(
      { pre: '24w', post: null },
      ['spy'],
      { preFile: PRE_PRESENCE },
    );
    expect(spyOnly.length).toBeGreaterThan(0);
    // spy is ~98% covered; the all-fixture rate includes nugt (0%) so spy's
    // monthly rates should be higher (or equal) than the universe's.
    const universeRate = new Map(all.map((r) => [r.year_month, r.coverage_rate]));
    for (const r of spyOnly) {
      const u = universeRate.get(r.year_month);
      if (u !== undefined) expect(r.coverage_rate).toBeGreaterThanOrEqual(u);
    }
  });

  it('returns no rows for an unknown symbol', async () => {
    const rows = await queryYearMonthCoverage(
      { pre: '24w', post: null },
      ['__nonexistent__'],
      { preFile: PRE_PRESENCE },
    );
    expect(rows).toEqual([]);
  });
});

describe('queryYearMonthCoverage – combined', () => {
  it('combined month count >= pre-only month count', async () => {
    const preRows = await queryYearMonthCoverage(
      { pre: '24w', post: null },
      null,
      { preFile: PRE_PRESENCE },
    );
    const combined = await queryYearMonthCoverage(
      { pre: '24w', post: '1d' },
      null,
      { preFile: PRE_PRESENCE, postFile: POST_PRESENCE },
    );
    expect(combined.length).toBeGreaterThanOrEqual(preRows.length);
  });

  it('combined coverage_rate values are in [0, 1]', async () => {
    const rows = await queryYearMonthCoverage(
      { pre: '24w', post: '1d' },
      null,
      { preFile: PRE_PRESENCE, postFile: POST_PRESENCE },
    );
    for (const r of rows) {
      expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
      expect(r.coverage_rate).toBeLessThanOrEqual(1);
    }
  });
});
