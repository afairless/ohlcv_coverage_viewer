import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../../src/index';

describe('GET /api/symbol-summary', () => {
  it('returns 400 for an invalid window', async () => {
    const res = await request(app).get('/api/symbol-summary?window=99w');
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 400 when window is missing', async () => {
    const res = await request(app).get('/api/symbol-summary');
    expect(res.status).toBe(400);
  });

  it('returns a valid SymbolSummaryRow array', async () => {
    const res = await request(app).get('/api/symbol-summary?window=1w');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(100);
    const row = res.body[0] as Record<string, unknown>;
    expect(typeof row.symbol).toBe('string');
    expect(typeof row.coverage_rate).toBe('number');
    expect(row.coverage_rate).toBeGreaterThanOrEqual(0);
    expect(row.coverage_rate).toBeLessThanOrEqual(1);
    expect(typeof row.scan_count).toBe('number');
  });

  it('returns identical data on a cache hit', async () => {
    const r1 = await request(app).get('/api/symbol-summary?window=1w');
    const r2 = await request(app).get('/api/symbol-summary?window=1w');
    expect(r1.body).toEqual(r2.body);
  });
});

describe('GET /api/year-month-coverage', () => {
  it('returns one row per YYYY-MM', async () => {
    const res = await request(app).get('/api/year-month-coverage?window=1w');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    for (const r of res.body) {
      expect(r.year_month).toMatch(/^\d{4}-\d{2}$/);
      expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
      expect(r.coverage_rate).toBeLessThanOrEqual(1);
    }
  });
});

describe('POST /api/year-month-coverage', () => {
  it('returns 400 when window is invalid', async () => {
    const res = await request(app)
      .post('/api/year-month-coverage?window=99w')
      .send({ symbols: ['spy'] });
    expect(res.status).toBe(400);
  });

  it('returns 400 when symbols is missing', async () => {
    const res = await request(app)
      .post('/api/year-month-coverage?window=1w')
      .send({});
    expect(res.status).toBe(400);
  });

  it('returns aggregate restricted to the requested symbols', async () => {
    const res = await request(app)
      .post('/api/year-month-coverage?window=1w')
      .send({ symbols: ['spy', 'qqq'] });
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    for (const r of res.body) {
      expect(r.year_month).toMatch(/^\d{4}-\d{2}$/);
      expect(r.coverage_rate).toBeGreaterThanOrEqual(0);
      expect(r.coverage_rate).toBeLessThanOrEqual(1);
    }
  });
});
