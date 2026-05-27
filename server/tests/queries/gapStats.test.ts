import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { queryGapStats } from '../../src/queries/gapStats';

const FIXTURES = resolve(__dirname, '../fixtures');
const PRE_PRESENCE = `${FIXTURES}/tiny_24w_presence.parquet`;
const POST_PRESENCE = `${FIXTURES}/offset_1d/ohlcv_present_by_date_df.parquet`;

describe('queryGapStats – pre-only', () => {
  it('returns rows for symbols with at least one missing day', async () => {
    const rows = await queryGapStats({ pre: '24w', post: null }, { preFile: PRE_PRESENCE });
    const symbols = new Set(rows.map((r) => r.symbol));
    for (const s of ['spy', 'qqq', 'nugt', 'ashr', 'gern']) {
      expect(symbols.has(s)).toBe(true);
    }
  });

  it('zero-coverage symbol appears as a single large gap', async () => {
    const rows = await queryGapStats({ pre: '24w', post: null }, { preFile: PRE_PRESENCE });
    const nugt = rows.find((r) => r.symbol === 'nugt')!;
    expect(nugt.n_gaps).toBe(1);
    expect(nugt.longest_gap).toBeGreaterThan(100);
  });

  it('longest_gap >= mean_gap_length for every symbol', async () => {
    const rows = await queryGapStats({ pre: '24w', post: null }, { preFile: PRE_PRESENCE });
    for (const r of rows) {
      expect(r.longest_gap).toBeGreaterThanOrEqual(r.mean_gap_length);
    }
  });

  it('n_gaps and longest_gap are positive integers', async () => {
    const rows = await queryGapStats({ pre: '24w', post: null }, { preFile: PRE_PRESENCE });
    for (const r of rows) {
      expect(Number.isInteger(r.n_gaps)).toBe(true);
      expect(Number.isInteger(r.longest_gap)).toBe(true);
      expect(r.n_gaps).toBeGreaterThan(0);
      expect(r.longest_gap).toBeGreaterThan(0);
    }
  });

  it('spy has two separate runs in the fixture (12 and 7 trade days)', async () => {
    // Guards a regression where the gaps-and-islands SQL collapsed every
    // missing-day row into a single run per symbol. spy has two clearly
    // separated runs in the real 24w data: 2025-04-14..04-30 (12 trade days)
    // and 2026-03-23..03-31 (7 trade days).
    const rows = await queryGapStats({ pre: '24w', post: null }, { preFile: PRE_PRESENCE });
    const spy = rows.find((r) => r.symbol === 'spy')!;
    expect(spy.n_gaps).toBe(2);
    expect(spy.longest_gap).toBe(12);
  });
});

describe('queryGapStats – post-only', () => {
  it('returns rows with valid gap fields', async () => {
    const rows = await queryGapStats({ pre: null, post: '1d' }, { postFile: POST_PRESENCE });
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.longest_gap).toBeGreaterThanOrEqual(r.mean_gap_length);
      expect(Number.isInteger(r.n_gaps)).toBe(true);
    }
  });
});

describe('queryGapStats – combined', () => {
  it('combined longest_gap >= pre-only longest_gap for each symbol', async () => {
    const preRows = await queryGapStats({ pre: '24w', post: null }, { preFile: PRE_PRESENCE });
    const combined = await queryGapStats(
      { pre: '24w', post: '1d' },
      { preFile: PRE_PRESENCE, postFile: POST_PRESENCE },
    );
    const preMap = new Map(preRows.map((r) => [r.symbol, r.longest_gap]));
    for (const r of combined) {
      const preLongest = preMap.get(r.symbol) ?? 0;
      // Combined can only be >= since it includes all pre dates plus more
      expect(r.longest_gap).toBeGreaterThanOrEqual(preLongest);
    }
  });
});
