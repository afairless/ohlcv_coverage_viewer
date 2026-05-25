import { describe, it, expect } from 'vitest';
import { api } from '../../src/api/client';

describe('api client', () => {
  it('symbolSummary returns the mocked array', async () => {
    const rows = await api.symbolSummary('24w');
    expect(rows).toHaveLength(3);
    expect(rows[0].symbol).toBe('spy');
  });

  it('symbolSummary throws on 400', async () => {
    await expect(
      api.symbolSummary('99w' as unknown as '1w'),
    ).rejects.toThrow(/API 400/);
  });

  it('gapStats works', async () => {
    const rows = await api.gapStats('24w');
    expect(rows.find((r) => r.symbol === 'spy')!.longest_gap).toBe(3);
  });

  it('categories works', async () => {
    const rows = await api.categories();
    expect(rows.find((r) => r.symbol === 'spy')!.category).toBe(
      'Broad Market ETF',
    );
  });

  it('scanIntervals (no symbols) goes over GET', async () => {
    const rows = await api.scanIntervals('24w');
    expect(rows).toEqual([]);
  });

  it('scanIntervals (with symbols) goes over POST', async () => {
    const rows = await api.scanIntervals('24w', ['spy', 'qqq']);
    expect(rows).toEqual([]);
  });

  it('presence always goes over POST', async () => {
    const rows = await api.presence('24w', ['spy']);
    expect(rows).toEqual([]);
  });
});
