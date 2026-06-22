import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

describe('cached() log output', () => {
  let lines: string[];

  beforeEach(() => {
    clearCache();
    lines = [];
    vi.spyOn(console, 'log').mockImplementation((msg) => {
      lines.push(msg);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs a miss on first call and a hit on the second', async () => {
    const load = async () => 42;
    await cached('log-key', load);
    await cached('log-key', load);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('key=log-key');
    expect(lines[0]).toContain('event=miss');
    expect(lines[1]).toContain('event=stored');
    expect(lines[2]).toContain('event=hit');
  });

  it('logs a stored event after the loader resolves', async () => {
    const load = async () => 42;
    await cached('store-key', load);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('event=miss');
    expect(lines[1]).toContain('event=stored');
  });

  it('logs coalesce for concurrent calls with the same key', async () => {
    const load = async () => {
      await new Promise((r) => setTimeout(r, 10));
      return 99;
    };
    await Promise.all([
      cached('concurrent-log', load),
      cached('concurrent-log', load),
    ]);
    const events = lines.filter((l) => l.includes('cache'));
    expect(events.length).toBeGreaterThanOrEqual(3);
    expect(events.some((l) => l.includes('event=miss'))).toBe(true);
    expect(events.some((l) => l.includes('event=coalesce'))).toBe(true);
    expect(events.some((l) => l.includes('event=stored'))).toBe(true);
  });
});
