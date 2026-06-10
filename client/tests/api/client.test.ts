import { describe, it, expect } from 'vitest';
import { api } from '../../src/api/client';

describe('api client', () => {
  it('symbolSummary returns the mocked array', async () => {
    const rows = await api.symbolSummary({ pre: '24w', post: null });
    expect(rows).toHaveLength(3);
    expect(rows[0].symbol).toBe('spy');
  });

  it('symbolSummary throws on 400 for invalid config', async () => {
    await expect(
      api.symbolSummary({ pre: null, post: null }),
    ).rejects.toThrow(/API 400/);
  });

  it('gapStats works', async () => {
    const rows = await api.gapStats({ pre: '24w', post: null });
    expect(rows.find((r) => r.symbol === 'spy')!.longest_gap).toBe(3);
  });

  it('categories works', async () => {
    const rows = await api.categories();
    const spy = rows.find((r) => r.symbol === 'spy')!;
    expect(spy.sector).toBe('Finance and Insurance');
    expect(spy.sub_sector).toBe('Funds, Trusts, and Other Financial Vehicles');
  });

  it('scanIntervals (no symbols) goes over GET', async () => {
    const rows = await api.scanIntervals({ pre: '24w', post: null });
    expect(rows).toEqual([]);
  });

  it('scanIntervals (with symbols) goes over POST', async () => {
    const rows = await api.scanIntervals({ pre: '24w', post: null }, ['spy', 'qqq']);
    expect(rows).toEqual([]);
  });

  it('presence always goes over POST', async () => {
    const rows = await api.presence({ pre: '24w', post: null }, ['spy']);
    expect(rows).toEqual([]);
  });
});
