import { describe, it, expect } from 'vitest';
import {
  buildTimelineMatrix,
  bucketDate,
} from '../../src/utils/timeline';
import type { PresenceRow, OutsideWindowRow } from '@shared/types';

const p = (symbol: string, date: string, present: boolean): PresenceRow => ({
  symbol,
  date,
  ohlcv_present: present,
});

const o = (symbol: string, date: string): OutsideWindowRow => ({
  symbol,
  date,
});

describe('buildTimelineMatrix', () => {
  it('returns sorted unique dates and matching z-shape', () => {
    const presence = [
      p('spy', '2025-01-02', true),
      p('spy', '2025-01-01', false),
      p('qqq', '2025-01-02', true),
    ];
    const m = buildTimelineMatrix(presence, [], ['spy', 'qqq'], false);
    expect(m.x).toEqual(['2025-01-01', '2025-01-02']);
    expect(m.y).toEqual(['spy', 'qqq']);
    expect(m.z).toEqual([
      [0, 2],
      [null, 2],
    ]);
  });

  it('emits 1 for outside-window dates only when toggle is on', () => {
    const presence = [p('spy', '2025-01-01', true)];
    const outside = [o('spy', '2025-01-02')];
    const off = buildTimelineMatrix(presence, outside, ['spy'], false);
    expect(off.x).toEqual(['2025-01-01']);
    expect(off.z).toEqual([[2]]);

    const on = buildTimelineMatrix(presence, outside, ['spy'], true);
    expect(on.x).toEqual(['2025-01-01', '2025-01-02']);
    expect(on.z).toEqual([[2, 1]]);
  });

  it('uses null for a date that is only present in another symbol row', () => {
    const presence = [
      p('spy', '2025-01-01', true),
      p('qqq', '2025-01-02', true),
    ];
    const m = buildTimelineMatrix(presence, [], ['spy', 'qqq'], false);
    expect(m.x).toEqual(['2025-01-01', '2025-01-02']);
    expect(m.z).toEqual([
      [2, null],
      [null, 2],
    ]);
  });

  it("daily resolution explicit arg matches the default behaviour", () => {
    const presence = [
      p('spy', '2025-01-01', false),
      p('spy', '2025-01-02', true),
    ];
    const defaultBehaviour = buildTimelineMatrix(presence, [], ['spy'], false);
    const dailyExplicit = buildTimelineMatrix(
      presence,
      [],
      ['spy'],
      false,
      'day',
    );
    expect(dailyExplicit).toEqual(defaultBehaviour);
  });

  it('weekly: one present day in a week beats four absent days (priority green)', () => {
    // 2025-01-06 (Mon) through 2025-01-10 (Fri) are all ISO week 2025-W02.
    const presence = [
      p('spy', '2025-01-06', false),
      p('spy', '2025-01-07', false),
      p('spy', '2025-01-08', true),
      p('spy', '2025-01-09', false),
      p('spy', '2025-01-10', false),
    ];
    const m = buildTimelineMatrix(presence, [], ['spy'], false, 'week');
    expect(m.x).toEqual(['2025-W02']);
    expect(m.z).toEqual([[2]]);
  });

  it('weekly: a bucket with only absent days reports red', () => {
    const presence = [
      p('spy', '2025-01-06', false),
      p('spy', '2025-01-07', false),
    ];
    const m = buildTimelineMatrix(presence, [], ['spy'], false, 'week');
    expect(m.x).toEqual(['2025-W02']);
    expect(m.z).toEqual([[0]]);
  });

  it('monthly: present > absent > outside priority within a single month', () => {
    const presence = [
      p('spy', '2025-03-05', false), // absent
      p('spy', '2025-03-15', true), // present → wins
      p('qqq', '2025-03-05', false), // absent → no present anywhere
    ];
    const outside = [o('qqq', '2025-03-20')]; // gated by presence priority
    const m = buildTimelineMatrix(
      presence,
      outside,
      ['spy', 'qqq'],
      true,
      'month',
    );
    expect(m.x).toEqual(['2025-03']);
    // spy: present > absent → 2; qqq: absent > outside → 0
    expect(m.z).toEqual([[2], [0]]);
  });

  it('monthly: outside-only bucket renders gray (priority drop to outside)', () => {
    const outside = [o('spy', '2025-03-10'), o('spy', '2025-03-20')];
    const m = buildTimelineMatrix([], outside, ['spy'], true, 'month');
    expect(m.x).toEqual(['2025-03']);
    expect(m.z).toEqual([[1]]);
  });

  it('30day: 60-day span produces two buckets anchored at the earliest date', () => {
    const presence = [
      p('spy', '2025-01-01', true), // bucket 0 starts here
      p('spy', '2025-01-15', false),
      p('spy', '2025-01-30', false), // still bucket 0 (days 0..29)
      p('spy', '2025-01-31', true), // bucket 1 (day 30) — present wins
      p('spy', '2025-02-25', false), // bucket 1 (day 55)
    ];
    const m = buildTimelineMatrix(presence, [], ['spy'], false, '30day');
    expect(m.x).toEqual(['2025-01-01', '2025-01-31']);
    // bucket 0: any present → green; bucket 1: any present → green
    expect(m.z).toEqual([[2, 2]]);
  });

  it('bucketDate handles each resolution', () => {
    expect(bucketDate('2025-03-15', 'day')).toBe('2025-03-15');
    expect(bucketDate('2025-03-15', 'month')).toBe('2025-03');
    // 2025-03-15 is a Saturday in ISO week 2025-W11.
    expect(bucketDate('2025-03-15', 'week')).toBe('2025-W11');
    expect(bucketDate('2025-02-10', '30day', '2025-01-01')).toBe('2025-01-31');
  });
});
