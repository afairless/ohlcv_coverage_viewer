import { describe, it, expect } from 'vitest';
import { resolve } from 'path';
import { queryPresenceData } from '../../src/queries/presenceData';

const PRESENCE = resolve(__dirname, '../fixtures/tiny_24w_presence.parquet');

describe('queryPresenceData', () => {
  it('returns only the requested symbols', async () => {
    const rows = await queryPresenceData('24w', ['spy', 'qqq'], PRESENCE);
    const syms = [...new Set(rows.map((r) => r.symbol))].sort();
    expect(syms).toEqual(['qqq', 'spy']);
  });

  it('rows are ordered by symbol then date', async () => {
    const rows = await queryPresenceData('24w', ['spy', 'qqq'], PRESENCE);
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1];
      const b = rows[i];
      if (a.symbol === b.symbol) expect(a.date <= b.date).toBe(true);
      else expect(a.symbol < b.symbol).toBe(true);
    }
  });

  it('date is a YYYY-MM-DD string, not a Date', async () => {
    const rows = await queryPresenceData('24w', ['spy'], PRESENCE);
    expect(rows.length).toBeGreaterThan(0);
    expect(typeof rows[0].date).toBe('string');
    expect(rows[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('returns no rows for an unknown symbol', async () => {
    const rows = await queryPresenceData('24w', ['__nonexistent__'], PRESENCE);
    expect(rows).toEqual([]);
  });
});
