import { describe, it, expect } from 'vitest';
import { computeGapRuns } from '../../src/utils/gaps';
import type { PresenceRow } from '@shared/types';

function row(date: string, present: boolean): PresenceRow {
  return { symbol: 'x', date, ohlcv_present: present };
}

describe('computeGapRuns', () => {
  it('returns [] for an empty input', () => {
    expect(computeGapRuns([])).toEqual([]);
  });

  it('returns [] when every day is present', () => {
    const r = [row('2025-01-01', true), row('2025-01-02', true)];
    expect(computeGapRuns(r)).toEqual([]);
  });

  it('counts a single trailing gap', () => {
    const r = [
      row('2025-01-01', true),
      row('2025-01-02', false),
      row('2025-01-03', false),
    ];
    expect(computeGapRuns(r)).toEqual([2]);
  });

  it('handles two distinct runs', () => {
    const r = [
      row('1', true),
      row('2', false),
      row('3', false),
      row('4', true),
      row('5', false),
    ];
    expect(computeGapRuns(r)).toEqual([2, 1]);
  });

  it('handles a leading run', () => {
    const r = [row('1', false), row('2', false), row('3', true)];
    expect(computeGapRuns(r)).toEqual([2]);
  });

  it('property: sum of runs equals total number of absent days', () => {
    for (let trial = 0; trial < 50; trial++) {
      const len = Math.floor(Math.random() * 100);
      const r: PresenceRow[] = [];
      let absent = 0;
      for (let i = 0; i < len; i++) {
        const p = Math.random() > 0.5;
        if (!p) absent++;
        r.push(row(String(i), p));
      }
      const runs = computeGapRuns(r);
      expect(runs.reduce((a, b) => a + b, 0)).toBe(absent);
    }
  });
});
