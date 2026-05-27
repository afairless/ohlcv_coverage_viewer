import { describe, it, expect } from 'vitest';
import { windowConfigLabel, ALL_WINDOW_CONFIGS } from '@shared/types';

describe('windowConfigLabel', () => {
  it('pre-only: returns "-" prefixed pre offset', () => {
    expect(windowConfigLabel({ pre: '1w', post: null })).toBe('-1w');
    expect(windowConfigLabel({ pre: '24w', post: null })).toBe('-24w');
  });

  it('post-only: returns "+" prefixed post offset', () => {
    expect(windowConfigLabel({ pre: null, post: '1d' })).toBe('+1d');
    expect(windowConfigLabel({ pre: null, post: '1w' })).toBe('+1w');
    expect(windowConfigLabel({ pre: null, post: '2w' })).toBe('+2w');
  });

  it('combined: returns "-pre,+post"', () => {
    expect(windowConfigLabel({ pre: '1w', post: '1d' })).toBe('-1w,+1d');
    expect(windowConfigLabel({ pre: '24w', post: '2w' })).toBe('-24w,+2w');
  });
});

describe('ALL_WINDOW_CONFIGS', () => {
  it('contains exactly 35 entries', () => {
    expect(ALL_WINDOW_CONFIGS).toHaveLength(35);
  });

  it('all labels are unique — no Plotly categorical axis collapse', () => {
    const labels = ALL_WINDOW_CONFIGS.map(windowConfigLabel);
    expect(new Set(labels).size).toBe(35);
  });
});
