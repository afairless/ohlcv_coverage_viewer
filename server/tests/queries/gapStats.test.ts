import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { queryGapStats } from '../../src/queries/gapStats';

const PRESENCE = resolve(__dirname, '../fixtures/tiny_24w_presence.parquet');

describe('queryGapStats', () => {
  it('returns rows for symbols with at least one missing day', async () => {
    const rows = await queryGapStats('24w', PRESENCE);
    const symbols = new Set(rows.map((r) => r.symbol));
    // Every fixture symbol has at least some missing days.
    for (const s of ['spy', 'qqq', 'nugt', 'ashr', 'gern']) {
      expect(symbols.has(s)).toBe(true);
    }
  });

  it('zero-coverage symbol appears as a single large gap', async () => {
    const rows = await queryGapStats('24w', PRESENCE);
    const nugt = rows.find((r) => r.symbol === 'nugt')!;
    expect(nugt.n_gaps).toBe(1);
    expect(nugt.longest_gap).toBeGreaterThan(100);
  });

  it('longest_gap >= mean_gap_length for every symbol', async () => {
    const rows = await queryGapStats('24w', PRESENCE);
    for (const r of rows) {
      expect(r.longest_gap).toBeGreaterThanOrEqual(r.mean_gap_length);
    }
  });

  it('n_gaps and longest_gap are positive integers', async () => {
    const rows = await queryGapStats('24w', PRESENCE);
    for (const r of rows) {
      expect(Number.isInteger(r.n_gaps)).toBe(true);
      expect(Number.isInteger(r.longest_gap)).toBe(true);
      expect(r.n_gaps).toBeGreaterThan(0);
      expect(r.longest_gap).toBeGreaterThan(0);
    }
  });
});
