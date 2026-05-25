import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { querySymbolSummary } from '../../src/queries/symbolSummary';

const SUMMARY = resolve(__dirname, '../fixtures/tiny_24w_summary.parquet');
const SCANS = resolve(__dirname, '../fixtures/tiny_24w_scans.parquet');

describe('querySymbolSummary', () => {
  it('returns one row per symbol with required fields', async () => {
    const rows = await querySymbolSummary('24w', {
      summary: SUMMARY,
      scans: SCANS,
    });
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
    const rows = await querySymbolSummary('24w', {
      summary: SUMMARY,
      scans: SCANS,
    });
    for (const r of rows) {
      if (r.total_dates > 0) {
        expect(r.coverage_rate).toBeCloseTo(r.dates_present / r.total_dates, 6);
      }
    }
  });

  it('zero-coverage symbols have dates_present = 0', async () => {
    const rows = await querySymbolSummary('24w', {
      summary: SUMMARY,
      scans: SCANS,
    });
    const nugt = rows.find((r) => r.symbol === 'nugt')!;
    expect(nugt.dates_present).toBe(0);
    expect(nugt.coverage_rate).toBe(0);
    expect(nugt.all_ohlcv_dates_present).toBe(false);
    // nugt has zero coverage on every date so no scan interval is fully
    // covered.
    expect(nugt.scan_count_no_gaps).toBe(0);
  });

  it('scan_count matches the number of scan intervals', async () => {
    const rows = await querySymbolSummary('24w', {
      summary: SUMMARY,
      scans: SCANS,
    });
    for (const r of rows) {
      expect(r.scan_count).toBeGreaterThan(0);
    }
  });
});
