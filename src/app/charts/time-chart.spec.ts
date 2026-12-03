// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type uPlot from 'uplot';
import { describe, expect, it, vi } from 'vitest';

vi.mock('uplot', () => ({ default: {} }));

import { ChartData, dayTicks } from './time-chart';

const DAY = 86_400;

function dailyData(startIso: string, days: number): ChartData {
  const start = Date.parse(startIso) / 1000;
  const x = new Float64Array(days);
  for (let i = 0; i < days; i++) x[i] = start + i * DAY;
  return {
    x,
    bucketSeconds: DAY,
    series: [{ label: 'wf-1', counts: new Float64Array(days).fill(1) }],
  };
}

function fakePlot(cssWidth: number): uPlot {
  const dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return { bbox: { width: cssWidth * dpr } } as unknown as uPlot;
}

describe('dayTicks', () => {
  it('recomputes splits and spacing when data zooms out without rebuilding the plot', () => {
    let current = dailyData('2026-11-10T00:00:00Z', 5);
    const axis = dayTicks(() => current);
    const splitsFn = axis.splits as (u: uPlot) => number[];
    const plot = fakePlot(640);

    const initialSplits = splitsFn(plot);
    expect(initialSplits.length).toBe(5);

    // Zoom out to 90 days (same bucketSeconds, so TimeChart updates via setData without rebuild).
    current = dailyData('2026-09-01T00:00:00Z', 90);
    const zoomedOutSplits = splitsFn(plot);

    // Should span the new 90-day range, not stay stuck on the old 5 days.
    expect(zoomedOutSplits[zoomedOutSplits.length - 1]).toBe(current.x[89] + DAY / 2);
    expect(zoomedOutSplits[0]).toBeLessThan(Date.parse('2026-10-01T00:00:00Z') / 1000);

    // With 640px width and 64px per label, at most 10 labels should be emitted so none overlap.
    expect(zoomedOutSplits.length).toBeLessThanOrEqual(10);
    for (let i = 1; i < zoomedOutSplits.length; i++) {
      const daysApart = (zoomedOutSplits[i] - zoomedOutSplits[i - 1]) / DAY;
      expect(daysApart).toBeGreaterThanOrEqual(9);
    }
  });
});
