// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { ChartData } from '../charts/time-chart';
import { heatRows } from './heatmap';
import { DAY } from './view';

const START = Date.parse('2026-11-01T00:00:00Z') / 1000;

function chart(series: Record<string, number[]>, bucketSeconds = DAY): ChartData {
  const n = Object.values(series)[0].length;
  return {
    x: Float64Array.from({ length: n }, (_, i) => START + i * bucketSeconds),
    bucketSeconds,
    series: Object.entries(series).map(([label, counts]) => ({
      label,
      counts: Float64Array.from(counts),
    })),
  };
}

describe('heatRows', () => {
  it('compares each cell with its own workflow, so a small spike counts as much as a big one', () => {
    const rows = heatRows(
      chart({
        busy: [100_000, 100_000, 101_000, 100_000],
        quiet: [500, 500, 500, 2000],
      }),
    );
    expect(rows.map((r) => r.label)).toEqual(['quiet', 'busy']);
    expect(rows[0].usual).toBe(500);
    expect(rows[0].cells.map((c) => c.level)).toEqual(['usual', 'usual', 'usual', 'high']);
    expect(rows[0].score).toBe(4);
    expect(rows[1].score).toBe(0);
    expect(rows[1].cells.every((c) => c.level === 'usual')).toBe(true);
  });

  it('gives each cell its bucket, and draws no events as empty', () => {
    const [row] = heatRows(chart({ a: [0, 10, 10] }));
    expect(row.cells[1]).toMatchObject({ from: START + DAY, to: START + 2 * DAY, value: 10 });
    expect(row.cells[0]).toMatchObject({ level: 'none', alpha: 0 });
  });

  it('takes a tile’s own events thresholds', () => {
    const c = chart({ a: [500, 500, 500, 2000] });
    expect(heatRows(c, undefined, { eventsRatio: 5 })[0].score).toBe(0);
    expect(heatRows(c, undefined, { eventsRatio: 3 })[0].score).toBe(4);
  });

  it('needs enough extra events, scaled to the bucket', () => {
    // Twice the usual day, but only 10 more: not enough for a day.
    expect(heatRows(chart({ a: [10, 10, 10, 20] }))[0].score).toBe(0);
    // An hour needs 100/24 ≈ 4.2 more: 5 → 10 is enough.
    expect(heatRows(chart({ a: [5, 5, 5, 10] }, 3600))[0].score).toBe(2);
  });

  it('leaves out the "Other" series, which mixes workflows', () => {
    const c = chart({ a: [1, 1] });
    c.series.push({ label: 'Other', counts: Float64Array.from([5, 5]), other: true });
    expect(heatRows(c).map((r) => r.label)).toEqual(['a']);
  });

  it('compares a bucket under a day with the same time the day before, so a busy afternoon is usual', () => {
    const today = chart({ a: [10, 10, 10, 100, 10, 400] }, 3600);
    const dayBefore = chart({ a: [10, 10, 10, 100, 10, 10] }, 3600);
    const [row] = heatRows(today, dayBefore);
    expect(row.cells.map((c) => c.level)).toEqual([
      'usual',
      'usual',
      'usual',
      'usual',
      'usual',
      'high',
    ]);
    // Without the day before, the busy hours would look unusual against the median.
    expect(heatRows(today)[0].cells[3].level).toBe('high');
  });

  it('leaves the empty days before the first events out of the usual', () => {
    const [row] = heatRows(chart({ a: [0, 0, 0, 0, 0, 1000, 1000, 1100] }));
    expect(row.usual).toBe(1000);
    expect(row.score).toBe(0);
  });

  it('draws stronger red the further a cell is from usual', () => {
    const [row] = heatRows(chart({ a: [1000, 1000, 1000, 2000, 8000] }));
    expect(row.cells[3].alpha).toBeCloseTo(0.4);
    expect(row.cells[4].alpha).toBe(1);
  });
});
