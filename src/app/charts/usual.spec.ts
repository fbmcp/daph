// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { usualBand } from './usual';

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
