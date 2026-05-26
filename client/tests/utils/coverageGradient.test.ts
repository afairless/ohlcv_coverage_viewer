import { describe, it, expect } from 'vitest';
import {
  gradientColor,
  COVERAGE_COLORSCALE,
} from '../../src/utils/coverageGradient';

describe('gradientColor', () => {
  it('returns pure red at t=0', () => {
    expect(gradientColor(0)).toBe('rgb(255, 0, 0)');
  });

  it('returns pure yellow at t=0.5', () => {
    expect(gradientColor(0.5)).toBe('rgb(255, 255, 0)');
  });

  it('returns CSS dark-green at t=1', () => {
    expect(gradientColor(1)).toBe('rgb(0, 128, 0)');
  });

  it('interpolates the red→yellow half at t=0.25', () => {
    // (255, 255 * 0.5, 0) — green ramps up linearly from 0 to 255 over [0,0.5]
    expect(gradientColor(0.25)).toBe('rgb(255, 128, 0)');
  });

  it('interpolates the yellow→dark-green half at t=0.75', () => {
    // red ramps 255 → 0 and green ramps 255 → 128 over [0.5, 1]
    // at midpoint: red = 128, green = 192 (255 + (128-255)*0.5 = 191.5 → 192)
    expect(gradientColor(0.75)).toBe('rgb(128, 192, 0)');
  });

  it('clamps t < 0 to red', () => {
    expect(gradientColor(-0.5)).toBe('rgb(255, 0, 0)');
  });

  it('clamps t > 1 to dark-green', () => {
    expect(gradientColor(1.5)).toBe('rgb(0, 128, 0)');
  });
});

describe('COVERAGE_COLORSCALE', () => {
  it('has three stops at 0, 0.5, 1', () => {
    expect(COVERAGE_COLORSCALE.map((s) => s[0])).toEqual([0, 0.5, 1]);
  });

  it('matches gradientColor at each stop, so heatmaps (C, E) and per-cell colours (B, F) agree', () => {
    expect(COVERAGE_COLORSCALE[0][1]).toBe(gradientColor(0));
    expect(COVERAGE_COLORSCALE[1][1]).toBe(gradientColor(0.5));
    expect(COVERAGE_COLORSCALE[2][1]).toBe(gradientColor(1));
  });
});
