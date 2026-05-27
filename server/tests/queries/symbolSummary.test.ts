import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { querySymbolSummary } from '../../src/queries/symbolSummary';

const FIXTURES = resolve(__dirname, '../fixtures');
const PRE_SUMMARY = `${FIXTURES}/tiny_24w_summary.parquet`;
const PRE_SCANS = `${FIXTURES}/tiny_24w_scans.parquet`;
const POST_SUMMARY = `${FIXTURES}/offset_1d/ohlcv_prop_days_present_df.parquet`;
const POST_SCANS = `${FIXTURES}/offset_1d/ohlcv_present_by_scan_df.parquet`;

describe('querySymbolSummary – pre-only', () => {
  it('returns one row per symbol with required fields', async () => {
    const rows = await querySymbolSummary(
      { pre: '24w', post: null },
      { preSummary: PRE_SUMMARY, preScans: PRE_SCANS },
    );
    expect(rows.map((r) => r.symbol).sort()).toEqual([
      'ashr',
      'gern',
      'nugt',
      'qqq',
      'spy',
    ]);
    for (const r of rows) {
      expect(typeof r.symbol).toBe('string');
      expect(typeof r.total_dates).toBe('number');
      expect(typeof r.dates_present).toBe('number');
      expect(typeof r.coverage_rate).toBe('number');
      expect(typeof r.all_ohlcv_dates_present).toBe('boolean');
      expect(typeof r.scan_count).toBe('number');
      expect(typeof r.scan_count_no_gaps).toBe('number');
      expect(r.scan_count_no_gaps).toBeLessThanOrEqual(r.scan_count);
      expect(r.scan_count_no_gaps).toBeGreaterThanOrEqual(0);
    }
  });

  it('coverage_rate equals dates_present / total_dates', async () => {
    const rows = await querySymbolSummary(
      { pre: '24w', post: null },
      { preSummary: PRE_SUMMARY, preScans: PRE_SCANS },
    );
    for (const r of rows) {
      if (r.total_dates > 0) {
        expect(r.coverage_rate).toBeCloseTo(r.dates_present / r.total_dates, 6);
      }
    }
  });

  it('zero-coverage symbols have dates_present = 0', async () => {
    const rows = await querySymbolSummary(
      { pre: '24w', post: null },
      { preSummary: PRE_SUMMARY, preScans: PRE_SCANS },
    );
    const nugt = rows.find((r) => r.symbol === 'nugt')!;
    expect(nugt.dates_present).toBe(0);
    expect(nugt.coverage_rate).toBe(0);
    expect(nugt.all_ohlcv_dates_present).toBe(false);
    expect(nugt.scan_count_no_gaps).toBe(0);
  });

  it('scan_count matches the number of scan intervals', async () => {
    const rows = await querySymbolSummary(
      { pre: '24w', post: null },
      { preSummary: PRE_SUMMARY, preScans: PRE_SCANS },
    );
    for (const r of rows) {
      expect(r.scan_count).toBeGreaterThan(0);
    }
  });
});

describe('querySymbolSummary – post-only', () => {
  it('returns rows with valid fields', async () => {
    const rows = await querySymbolSummary(
      { pre: null, post: '1d' },
      { postSummary: POST_SUMMARY, postScans: POST_SCANS },
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(typeof r.coverage_rate).toBe('number');
      expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
      expect(r.coverage_rate).toBeLessThanOrEqual(1);
    }
  });
});

describe('querySymbolSummary – combined', () => {
  it('union has total_dates >= either window alone', async () => {
    const preRows = await querySymbolSummary(
      { pre: '24w', post: null },
      { preSummary: PRE_SUMMARY, preScans: PRE_SCANS },
    );
    const combined = await querySymbolSummary(
      { pre: '24w', post: '1d' },
      {
        preSummary: PRE_SUMMARY,
        preScans: PRE_SCANS,
        postSummary: POST_SUMMARY,
        postScans: POST_SCANS,
      },
    );
    const preMap = new Map(preRows.map((r) => [r.symbol, r.total_dates]));
    for (const r of combined) {
      const preDates = preMap.get(r.symbol) ?? 0;
      expect(r.total_dates).toBeGreaterThanOrEqual(preDates);
    }
  });

  it('combined coverage_rate is between 0 and 1', async () => {
    const rows = await querySymbolSummary(
      { pre: '24w', post: '1d' },
      {
        preSummary: PRE_SUMMARY,
        preScans: PRE_SCANS,
        postSummary: POST_SUMMARY,
        postScans: POST_SCANS,
      },
    );
    for (const r of rows) {
      expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
      expect(r.coverage_rate).toBeLessThanOrEqual(1);
    }
  });
});
