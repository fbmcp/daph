// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { groupedBarSlot, stackedSegments } from './bars';

describe('stackedSegments', () => {
  it('returns empty for all-zero buckets', () => {
    expect(stackedSegments([0, 0, 0], 200, 4)).toEqual([]);
  });

  it('guarantees at least minSegPx for tiny workflows while preserving total bar height', () => {
    // Mirrors 539,398 vs 223 vs 168 on a 250px bar.
    const segs = stackedSegments([539_398, 223, 168], 250, 4);
    expect(segs.map((s) => s.seriesIndex)).toEqual([2, 1, 0]);
    expect(segs[0].height).toBeGreaterThanOrEqual(4);
    expect(segs[1].height).toBeGreaterThanOrEqual(4);
    expect(segs[2].height).toBeCloseTo(242, 0);
    const totalHeight = segs.reduce((acc, s) => acc + s.height, 0);
    expect(totalHeight).toBeCloseTo(250, 5);
    expect(segs[0].bottom).toBe(0);
    expect(segs[1].bottom).toBeCloseTo(segs[0].height, 5);
    expect(segs[2].bottom).toBeCloseTo(segs[0].height + segs[1].height, 5);
  });

  it('divides space evenly when barHeight is smaller than nonZero * minSegPx', () => {
    const segs = stackedSegments([10, 5, 5], 6, 4);
    expect(segs.length).toBe(3);
    expect(segs.reduce((acc, s) => acc + s.height, 0)).toBeCloseTo(6, 5);
    for (const s of segs) expect(s.height).toBeCloseTo(2, 5);
  });

  it('skips zero-count series cleanly', () => {
    const segs = stackedSegments([100, 0, 50], 150, 4);
    expect(segs.map((s) => s.seriesIndex)).toEqual([2, 0]);
    expect(segs[0].bottom).toBe(0);
    expect(segs[1].bottom).toBeCloseTo(segs[0].height, 5);
  });
});

describe('groupedBarSlot', () => {
  it('places side-by-side bars symmetrically around the bucket center', () => {
    const a = groupedBarSlot(0, 3, 32, 1);
    const b = groupedBarSlot(1, 3, 32, 1);
    const c = groupedBarSlot(2, 3, 32, 1);
    expect(a.width).toBeCloseTo(10, 5);
    expect(a.offsetLeft).toBeCloseTo(-16, 5);
    expect(b.offsetLeft).toBeCloseTo(-5, 5);
    expect(c.offsetLeft).toBeCloseTo(6, 5);
  });
});
