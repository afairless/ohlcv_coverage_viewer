import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/index';

describe('GET /api/categories', () => {
  it('returns an array of {symbol, category} rows', async () => {
    const res = await request(app).get('/api/categories');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    for (const row of res.body) {
      expect(typeof row.symbol).toBe('string');
      expect(typeof row.category).toBe('string');
    }
  });

  it('includes the seeded spy → Broad Market ETF pairing', async () => {
    const res = await request(app).get('/api/categories');
    const spy = (res.body as { symbol: string; category: string }[]).find(
      (r) => r.symbol === 'spy',
    );
    expect(spy?.category).toBe('Broad Market ETF');
  });
});
