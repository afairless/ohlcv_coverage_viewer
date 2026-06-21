import { describe, it, expect, beforeEach } from 'vitest';
import { cached, clearCache } from '../src/cache';

describe('cached()', () => {
  beforeEach(() => clearCache());

  it('returns the same value on a second call without re-invoking the loader', async () => {
    let calls = 0;
    const load = async () => {
      calls++;
      return { n: 42 };
    };
    const a = await cached('key1', load);
    const b = await cached('key1', load);
    expect(a).toEqual({ n: 42 });
    expect(b).toEqual({ n: 42 });
    expect(calls).toBe(1);
  });

  it('keys are independent', async () => {
    let calls = 0;
    const load = async () => ++calls;
    await cached('a', load);
    await cached('b', load);
    expect(calls).toBe(2);
  });

  it('coalesces concurrent calls for the same key', async () => {
    let calls = 0;
    const load = async () => {
      // Simulate a slow query so concurrent calls overlap
      await new Promise((r) => setTimeout(r, 20));
      calls++;
      return { n: 99 };
    };
    const [a, b] = await Promise.all([
      cached('concurrent', load),
      cached('concurrent', load),
    ]);
    expect(a).toEqual({ n: 99 });
    expect(b).toEqual({ n: 99 });
    // The loader should only have been called once
    expect(calls).toBe(1);
  });

  it('allows a fresh load after a cache miss clears', async () => {
    let calls = 0;
    const load = async () => {
      calls++;
      return calls;
    };
    // First call: cache miss, load runs
    const a = await cached('fresh', load);
    expect(a).toBe(1);
    // Second call: cache hit — same value
    const b = await cached('fresh', load);
    expect(b).toBe(1);
    expect(calls).toBe(1);
    // After clearing, should load again
    clearCache();
    const c = await cached('fresh', load);
    expect(c).toBe(2);
    expect(calls).toBe(2);
  });
});
