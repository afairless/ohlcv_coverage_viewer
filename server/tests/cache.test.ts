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
});
