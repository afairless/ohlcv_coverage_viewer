import { describe, it, expect } from 'vitest';
import { windowConfigLabel } from '@shared/types';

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
