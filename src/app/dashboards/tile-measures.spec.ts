// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { MeasureTotalDto } from '../api/generated/models';
import { chartOf, chartsOfSpec } from './tile-data';
import {
  measureAgg,
  measureDays,
  measureRanking,
  measureSort,
  measureWhat,
  spreadAxis,
  spreadPos,
} from './tile-measures';

const total = (
  value: string,
  n: number,
  mean: number | null,
  p90: number | null = null,
): MeasureTotalDto => ({
  value,
  n,
  mean,
  p90,
  p10: null,
  p50: null,
  min: null,
  max: null,
  sum: 0,
  invalid: 0,
  runs: 1,
});

describe('measure tiles', () => {
  it('count rows without a measure and average with one', () => {
    expect(measureAgg({})).toBe('n');
    expect(measureAgg({ measure: 'grade' })).toBe('avg');
    expect(measureWhat({ measure: 'grade', agg: 'p90' })).toBe('90th percentile of grade');
    expect(measureWhat({})).toBe('Rows');
  });

  it('rank by the value and leave out values without a number', () => {
    const rows = measureRanking(
      [total('Math', 395, 10.4), total('Portuguese', 649, 11.6), total('Art', 3, null)],
      'avg',
      10,
    );
    expect(rows.map((r) => r.name)).toEqual(['Portuguese', 'Math']);
    expect(measureRanking([total('', 686, 11)], 'n', 10)[0]).toEqual({
      name: 'All rows',
      value: 686,
      delta: null,
      low: null,
      high: null,
    });
  });

  it('keep the 10th and 90th percentiles and fit an axis around them', () => {
    const rows = measureRanking([{ ...total('Math', 395, 10.4, 16), p10: 6 }], 'avg', 10);
    expect(rows[0]).toEqual({ name: 'Math', value: 10.4, delta: null, low: 6, high: 16 });
    const axis = spreadAxis(rows);
    expect(axis).toEqual({ min: 6, max: 16 });
    expect(spreadPos(10.4, axis)).toBeCloseTo(44);
    expect(spreadAxis([{ name: 'a', value: 5, delta: null }])).toEqual({ min: 4, max: 6 });
  });

  it('sort percentiles by group size on the server', () => {
    expect(measureSort('avg')).toBe('mean');
    expect(measureSort('p90')).toBe('n');
  });

  it('offer pie and donut only for values that add up', () => {
    expect(chartsOfSpec({ kind: 'measures', title: 't', measure: 'grade' })).toEqual([
      'bar',
      'spread',
      'table',
    ]);
    expect(chartsOfSpec({ kind: 'measures', title: 't' })).toContain('donut');
    expect(chartsOfSpec({ kind: 'measures', title: 't' })).not.toContain('spread');
    expect(chartOf({ kind: 'measures', title: 't', measure: 'grade', chart: 'pie' })).toBe('bar');
    expect(chartOf({ kind: 'measureSpread', title: 't', measure: 'grade' })).toBe('histogram');
  });

  it('read whole UTC days for a range', () => {
    expect(measureDays(null)).toEqual({});
    expect(measureDays({ from: 0, to: 86_400 * 2, days: 2, label: '' })).toEqual({
      From: '1970-01-01',
      To: '1970-01-03',
    });
  });
});
