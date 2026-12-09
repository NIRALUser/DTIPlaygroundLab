import { describe, it, expect } from 'vitest';
import { niceTicks, linePath, nearestIndex, extent } from 'src/qc/chart';

describe('chart geometry', () => {
  it('nice ticks cover the range', () => {
    const t = niceTicks(0.03, 4.6, 5);
    expect(t.lo).toBe(0);
    expect(t.hi).toBeGreaterThanOrEqual(4.6);
    expect(t.ticks[0]).toBe(0);
  });
  it('extent with zero and constant values', () => {
    expect(extent([[2, 3, null]], true)).toEqual([0, 3]);
    expect(extent([[null]])).toEqual([0, 1]);
    expect(extent([[5, 5]])).toEqual([4.5, 5.5]);
  });
  it('breaks lines at missing values', () => {
    expect(linePath([0, 1, 2, 3], [1, null, 2, 3], (x) => x, (y) => y)).toBe('M0.0,1.0M2.0,2.0L3.0,3.0');
  });
  it('finds the nearest x', () => {
    expect(nearestIndex([0, 1, 2, 5], 3.8)).toBe(3);
  });
});
