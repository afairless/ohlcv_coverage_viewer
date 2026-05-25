import { describe, it, expect } from 'vitest';
import { buildTimelineMatrix } from '../../src/utils/timeline';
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
});
