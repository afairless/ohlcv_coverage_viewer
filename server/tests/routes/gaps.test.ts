import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/index';

describe('GET /api/gap-stats', () => {
  it('returns 400 for an invalid pre value', async () => {
    const res = await request(app).get('/api/gap-stats?pre=foo&post=null');
    expect(res.status).toBe(400);
  });

  it('returns 400 when both pre and post are null', async () => {
    const res = await request(app).get('/api/gap-stats?pre=null&post=null');
    expect(res.status).toBe(400);
  });

  it('returns an array of GapStatsRow entries for pre-only', async () => {
    const res = await request(app).get('/api/gap-stats?pre=1w&post=null');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    for (const r of res.body.slice(0, 50)) {
      expect(typeof r.symbol).toBe('string');
      expect(Number.isInteger(r.longest_gap)).toBe(true);
      expect(Number.isInteger(r.n_gaps)).toBe(true);
      expect(typeof r.mean_gap_length).toBe('number');
    }
  });

  it('returns an array for post-only', async () => {
    const res = await request(app).get('/api/gap-stats?pre=null&post=1d');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('returns an array for combined pre+post', async () => {
    const res = await request(app).get('/api/gap-stats?pre=1w&post=1d');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

describe('GET /api/presence', () => {
  it('returns 400 when symbols is missing', async () => {
    const res = await request(app).get('/api/presence?pre=1w&post=null');
    expect(res.status).toBe(400);
  });

  it('returns 400 when window config is invalid', async () => {
    const res = await request(app).get('/api/presence?pre=null&post=null&symbols=spy');
    expect(res.status).toBe(400);
  });

  it('returns only the requested symbols', async () => {
    const res = await request(app).get('/api/presence?pre=1w&post=null&symbols=spy,qqq');
    expect(res.status).toBe(200);
    const syms = [...new Set((res.body as { symbol: string }[]).map((r) => r.symbol))].sort();
    expect(syms).toEqual(['qqq', 'spy']);
  });

  it('rejects symbols with invalid characters', async () => {
    const res = await request(app).get(
      "/api/presence?pre=1w&post=null&symbols=spy';DROP TABLE",
    );
    expect(res.status).toBe(400);
  });
});

describe('GET /api/scan-intervals', () => {
  it('returns data for all symbols when symbols is omitted', async () => {
    const res = await request(app).get('/api/scan-intervals?pre=1w&post=null');
    expect(res.status).toBe(200);
    const syms = new Set((res.body as { symbol: string }[]).map((r) => r.symbol));
    expect(syms.size).toBeGreaterThan(100);
  });

  it('restricts to selected symbols when provided', async () => {
    const res = await request(app).get(
      '/api/scan-intervals?pre=1w&post=null&symbols=spy',
    );
    expect(res.status).toBe(200);
    const syms = new Set((res.body as { symbol: string }[]).map((r) => r.symbol));
    expect([...syms]).toEqual(['spy']);
  });
});

describe('GET /api/outside-window', () => {
  it('returns 200 with rows when no symbols given', async () => {
    const res = await request(app).get('/api/outside-window?pre=1w&post=null');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

describe('POST symbol-keyed endpoints', () => {
  it('POST /api/presence returns only the requested symbols', async () => {
    const res = await request(app)
      .post('/api/presence?pre=1w&post=null')
      .send({ symbols: ['spy', 'qqq'] });
    expect(res.status).toBe(200);
    const syms = [...new Set((res.body as { symbol: string }[]).map((r) => r.symbol))].sort();
    expect(syms).toEqual(['qqq', 'spy']);
  });

  it('POST /api/presence returns 400 when symbols is missing', async () => {
    const res = await request(app)
      .post('/api/presence?pre=1w&post=null')
      .send({});
    expect(res.status).toBe(400);
  });

  it('POST /api/scan-intervals filters to the requested symbols', async () => {
    const res = await request(app)
      .post('/api/scan-intervals?pre=1w&post=null')
      .send({ symbols: ['spy'] });
    expect(res.status).toBe(200);
    const syms = new Set((res.body as { symbol: string }[]).map((r) => r.symbol));
    expect([...syms]).toEqual(['spy']);
  });

  it('POST /api/outside-window returns 200 for a valid symbol set', async () => {
    const res = await request(app)
      .post('/api/outside-window?pre=1w&post=null')
      .send({ symbols: ['spy', 'qqq'] });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});
