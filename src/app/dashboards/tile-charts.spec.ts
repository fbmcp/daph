// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { ChartData } from '../charts/time-chart';
import { bucketUnit, bucketValues, rankTable, seriesSlices, seriesTable } from './tile-charts';
import { chartOf, chartsFor } from './tile-data';

const DAY = 86_400;
const data: ChartData = {
  x: Float64Array.from([0, DAY, 2 * DAY]),
  bucketSeconds: DAY,
  series: [
    { label: 'T-1', counts: Float64Array.from([1, 2, 3]) },
    { label: 'T-2', counts: Float64Array.from([10, NaN, 0]) },
  ],
};

describe('tile charts', () => {
  it('sums each series for a pie, leaving gaps out', () => {
    expect(seriesSlices(data).map((s) => [s.label, s.value])).toEqual([
      ['T-1', 6],
      ['T-2', 10],
    ]);
  });

  it('gives one value per bucket for a histogram', () => {
    expect(bucketValues(data)).toEqual([11, 2, 3]);
    expect(bucketUnit(data)).toBe('days');
  });

  it('tables series by bucket with a total column', () => {
    const t = seriesTable(data);
    expect(t.head).toEqual(['Day', 'T-1', 'T-2', 'Total']);
    expect(t.rows[1].slice(1)).toEqual(['2', '–', '2']);
  });

  it('tables a ranking with the change when compared', () => {
    expect(rankTable([{ name: 'T-9', value: 1200, delta: 0.1 }], 'Terminal', true).head).toEqual([
      'Terminal',
      'Matches',
      'Change',
    ]);
  });

  it('knows which charts fit a kind, and falls back to the usual one', () => {
    expect(chartsFor('terminals')).not.toContain('line');
    expect(chartsFor('attribute')).not.toContain('pie');
    expect(chartOf({ kind: 'timeline', title: 't', chart: 'line' })).toBe('line');
    expect(chartOf({ kind: 'terminals', title: 't', chart: 'line' })).toBe('bar');
    expect(chartOf({ kind: 'attribute', title: 't', attr: 'a' })).toBe('line');
  });
});
