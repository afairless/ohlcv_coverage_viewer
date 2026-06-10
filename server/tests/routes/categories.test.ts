import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/index';

describe('GET /api/categories', () => {
  it('returns an array of {symbol, sector, sub_sector} rows with lowercase symbols', async () => {
    const res = await request(app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    for (const row of res.body) {
      expect(typeof row.symbol).toBe('string');
      expect(row.symbol).toBe(row.symbol.toLowerCase());
      expect(typeof row.sector).toBe('string');
      expect(typeof row.sub_sector).toBe('string');
    }
  });

  it('includes spy with Finance and Insurance sector', async () => {
    const res = await request(app).get('/api/categories');
    const spy = (res.body as { symbol: string; sector: string; sub_sector: string }[]).find(
      (r) => r.symbol === 'spy',
    );
    expect(spy).toBeDefined();
    expect(spy!.sector).toBe('Finance and Insurance');
  });
});
