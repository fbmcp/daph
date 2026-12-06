// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { sumCounts, usualBand, usualByBucket, usualOfEarlierDays } from './usual';

describe('usualBand', () => {
  it('is the middle half of the days and their median', () => {
    expect(usualBand([10, 20, 30, 40, 50])).toEqual({ low: 20, mid: 30, high: 40 });
  });

  it('is not moved by one big spike', () => {
    const b = usualBand([100, 100, 110, 90, 100, 105, 5000])!;
    expect(b.mid).toBe(100);
    expect(b.high).toBeLessThan(110);
  });

  it('leaves out the empty days before and after the data, but keeps quiet days inside it', () => {
    expect(usualBand([0, 0, 0, 10, 0, 10, 10, 10, 0, 0])).toEqual({ low: 10, mid: 10, high: 10 });
    expect(usualBand([0, 0, 10, 0, 0, 0, 10])?.mid).toBe(0);
  });

  it('has no band with too few days or no data', () => {
    expect(usualBand([5, 5, 5, 5])).toBeNull();
    expect(usualBand([0, 0, 0, 0, 0, 0])).toBeNull();
  });
});

describe('usualByBucket', () => {
  it('takes the middle half of each bucket across the earlier days', () => {
    const u = usualByBucket([
      [10, 0],
      [20, 0],
      [30, 4],
      [40, 8],
      [50, 12],
    ]);
    expect([...u!.low]).toEqual([20, 0]);
    expect([...u!.mid]).toEqual([30, 4]);
    expect([...u!.high]).toEqual([40, 8]);
  });

  it('leaves out days without data, and gives none with fewer than 3 days of it', () => {
    expect(
      usualByBucket([
        [1, 2],
        [3, 4],
        [0, 0],
      ]),
    ).toBeNull();
    expect(usualByBucket([[1], [2], [3], [0]])?.mid[0]).toBe(2);
  });

  it('adds up series', () => {
    expect([
      ...sumCounts([
        [1, 2],
        [3, 4],
      ]),
    ]).toEqual([4, 6]);
  });

  it('loads a week of earlier days, shifted by whole days, and skips the ones that fail', async () => {
    const shifts: number[] = [];
    const u = await usualOfEarlierDays(async (shift) => {
      shifts.push(shift);
      if (shift === 86_400) throw new Error('no');
      return [shift / 86_400];
    });
    expect(shifts).toEqual([1, 2, 3, 4, 5, 6, 7].map((d) => d * 86_400));
    expect(u?.mid[0]).toBe(4.5);
  });
});
