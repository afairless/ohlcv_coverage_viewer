import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';

describe('smoke: server boots', () => {
  it('responds 200 on /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
