import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/index';

describe('GET /api/gap-stats', () => {
  it('returns 400 for an invalid window', async () => {
    const res = await request(app).get('/api/gap-stats?window=foo');
    expect(res.status).toBe(400);
  });

  it('returns an array of GapStatsRow entries', async () => {
    const res = await request(app).get('/api/gap-stats?window=1w');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    for (const r of res.body.slice(0, 50)) {
      expect(typeof r.symbol).toBe('string');
      expect(Number.isInteger(r.longest_gap)).toBe(true);
      expect(Number.isInteger(r.n_gaps)).toBe(true);
      expect(typeof r.mean_gap_length).toBe('number');
    }
  });
});

describe('GET /api/presence', () => {
  it('returns 400 when symbols is missing', async () => {
    const res = await request(app).get('/api/presence?window=1w');
    expect(res.status).toBe(400);
  });

  it('returns only the requested symbols', async () => {
    const res = await request(app).get('/api/presence?window=1w&symbols=spy,qqq');
    expect(res.status).toBe(200);
    const syms = [...new Set((res.body as { symbol: string }[]).map((r) => r.symbol))].sort();
    expect(syms).toEqual(['qqq', 'spy']);
  });

  it('rejects symbols with invalid characters', async () => {
    const res = await request(app).get(
      "/api/presence?window=1w&symbols=spy';DROP TABLE",
    );
    expect(res.status).toBe(400);
  });
});

describe('GET /api/scan-intervals', () => {
  it('returns data for all symbols when symbols is omitted', async () => {
    const res = await request(app).get('/api/scan-intervals?window=1w');
    expect(res.status).toBe(200);
    const syms = new Set((res.body as { symbol: string }[]).map((r) => r.symbol));
    expect(syms.size).toBeGreaterThan(100);
  });

  it('restricts to selected symbols when provided', async () => {
    const res = await request(app).get(
      '/api/scan-intervals?window=1w&symbols=spy',
    );
    expect(res.status).toBe(200);
    const syms = new Set((res.body as { symbol: string }[]).map((r) => r.symbol));
    expect([...syms]).toEqual(['spy']);
  });
});

describe('GET /api/outside-window', () => {
  it('returns 200 with rows when no symbols given', async () => {
    const res = await request(app).get('/api/outside-window?window=1w');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

describe('POST symbol-keyed endpoints', () => {
  it('POST /api/presence returns only the requested symbols', async () => {
    const res = await request(app)
      .post('/api/presence?window=1w')
      .send({ symbols: ['spy', 'qqq'] });
    expect(res.status).toBe(200);
    const syms = [...new Set((res.body as { symbol: string }[]).map((r) => r.symbol))].sort();
    expect(syms).toEqual(['qqq', 'spy']);
  });

  it('POST /api/presence returns 400 when symbols is missing', async () => {
    const res = await request(app)
      .post('/api/presence?window=1w')
      .send({});
    expect(res.status).toBe(400);
  });

  it('POST /api/scan-intervals filters to the requested symbols', async () => {
    const res = await request(app)
      .post('/api/scan-intervals?window=1w')
      .send({ symbols: ['spy'] });
    expect(res.status).toBe(200);
    const syms = new Set((res.body as { symbol: string }[]).map((r) => r.symbol));
    expect([...syms]).toEqual(['spy']);
  });

  it('POST /api/outside-window returns 200 for a valid symbol set', async () => {
    const res = await request(app)
      .post('/api/outside-window?window=1w')
      .send({ symbols: ['spy', 'qqq'] });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});
