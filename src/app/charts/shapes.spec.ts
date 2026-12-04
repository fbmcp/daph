// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { histogramBins, pieArcs } from './shapes';

describe('pieArcs', () => {
  it('gives each value its share, clockwise from the top', () => {
    const arcs = pieArcs([1, 3, 0]);
    expect(arcs.map((a) => a.share)).toEqual([0.25, 0.75, 0]);
    expect(arcs[0].d).toBe('M50 50L50 0A50 50 0 0 1 100 50Z');
    expect(arcs[1].d).toContain('0 1 1');
    expect(arcs[2].d).toBe('');
  });

  it('draws one value as a whole circle, with a hole for a donut', () => {
    const [a] = pieArcs([5], 30);
    expect(a.share).toBe(1);
    expect(a.d.match(/A/g)?.length).toBe(4);
  });
});

describe('histogramBins', () => {
  it('counts values in bands of a round width', () => {
    const bins = histogramBins([1, 2, 3, 12, 14, 27, 33, 38, 41]);
    expect(bins.map((b) => b.from)).toEqual([0, 10, 20, 30, 40]);
    expect(bins.map((b) => b.count)).toEqual([3, 2, 1, 2, 1]);
  });

  it('puts the largest value in the last band and handles one value', () => {
    expect(histogramBins([0, 5, 10]).reduce((a, b) => a + b.count, 0)).toBe(3);
    expect(histogramBins([7, 7])).toEqual([{ from: 7, to: 7, count: 2 }]);
    expect(histogramBins([NaN])).toEqual([]);
  });
});
