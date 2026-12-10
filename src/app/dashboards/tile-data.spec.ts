// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  categoryTrendChart,
  chartsFor,
  DAY,
  describeSpec,
  durationChart,
  percentChange,
  previousRange,
  resolveRange,
  rowSpan,
  signed,
  terminalRanking,
  totalView,
} from './tile-data';
import { SummaryTotalDto } from '../api/generated/models';

const row = (r: Partial<SummaryTotalDto>): SummaryTotalDto => ({
  workflow: null,
  day: null,
  firstTs: null,
  lastTs: null,
  terminal: null,
  matched: 0,
  runs: 1,
  ...r,
});

// Thursday 2026-12-03 15:00 UTC.
const NOW = Date.UTC(2026, 11, 3, 15) / 1000;
const TODAY = Date.UTC(2026, 11, 3) / 1000;

describe('resolveRange', () => {
  it('counts last_Nd as N calendar days including today', () => {
    expect(resolveRange({ range: 'last_7d' }, NOW)).toEqual({
      from: TODAY - 6 * DAY,
      to: NOW,
      days: 7,
      label: 'Last 7 days',
    });
    expect(resolveRange({ range: 'last_week' }, NOW).from).toBe(TODAY - 6 * DAY);
  });

  it('knows today, yesterday and hours', () => {
    expect(resolveRange({ range: 'today' }, NOW)).toMatchObject({ from: TODAY, to: NOW, days: 1 });
    expect(resolveRange({ range: 'yesterday' }, NOW)).toMatchObject({
      from: TODAY - DAY,
      to: TODAY,
      days: 1,
    });
    expect(resolveRange({ range: 'last_24h' }, NOW)).toMatchObject({
      from: NOW - 24 * 3600,
      to: NOW,
      days: null,
    });
  });

  it('uses a fixed range when there is no relative one', () => {
    const r = resolveRange({ from: '2026-10-01T00:00:00Z', to: '2026-11-01T00:00:00Z' }, NOW);
    expect(r.from).toBe(Date.UTC(2026, 9, 1) / 1000);
    expect(r.to).toBe(Date.UTC(2026, 10, 1) / 1000);
  });

  it('puts the period before right before, in whole days for day ranges', () => {
    const r = resolveRange({ range: 'last_7d' }, NOW);
    expect(previousRange(r)).toMatchObject({ from: TODAY - 13 * DAY, to: TODAY - 6 * DAY });
    const h = resolveRange({ range: 'last_24h' }, NOW);
    expect(previousRange(h)).toMatchObject({ from: NOW - 48 * 3600, to: NOW - 24 * 3600 });
  });
});

describe('views', () => {
  it('adds a total up per day, with zero days filled in', () => {
    const r = resolveRange({ range: 'last_3d' }, NOW);
    const v = totalView(
      [
        row({ day: '2026-12-01', matched: 5, runs: 1, terminal: 'T1' }),
        row({ day: '2026-12-01', matched: 2, runs: 1, terminal: 'T2' }),
        row({ day: '2026-12-03', matched: 1, runs: 1, terminal: 'T1' }),
      ],
      [row({ day: '2026-11-28', matched: 10, runs: 1 })],
      r,
    );
    expect(v.total).toBe(8);
    expect(v.previous).toBe(10);
    expect(v.days.map((d) => d.value)).toEqual([7, 0, 1]);
  });

  it('ranks terminals and gives each its change', () => {
    const rows = terminalRanking(
      [
        row({ terminal: 'T1', matched: 3, runs: 1 }),
        row({ terminal: 'T2', matched: 9, runs: 1 }),
        row({ terminal: 'T3', matched: 1, runs: 1 }),
      ],
      [row({ terminal: 'T1', matched: 7, runs: 1 })],
      2,
    );
    expect(rows).toEqual([
      { name: 'T2', value: 9, delta: 9 },
      { name: 'T1', value: 3, delta: -4 },
    ]);
  });

  it('draws category values per day, busiest first, with no Other', () => {
    const r = resolveRange({ range: 'last_2d' }, NOW);
    const c = categoryTrendChart(
      [
        { day: '2026-12-02', value: 'card', name: 'fault', matched: 9, runs: 1 },
        { day: '2026-12-02', value: 'jam', name: 'fault', matched: 2, runs: 1 },
        { day: '2026-12-03', value: 'low', name: 'fault', matched: 5, runs: 1 },
      ],
      r,
    );
    expect(c.series.map((s) => s.label)).toEqual(['card', 'low', 'jam']);
    expect([...c.series[0].counts]).toEqual([9, 0]);
    expect(c.series.some((s) => s.other)).toBe(false);
  });

  it('writes changes like people read them', () => {
    expect(percentChange(6067, 6276)).toBe('−3.3%');
    expect(percentChange(467, 376)).toBe('+24%');
    expect(percentChange(5, 0)).toBeNull();
    expect(signed(-164)).toBe('−164');
    expect(signed(150)).toBe('+150');
  });
});

describe('rowSpan', () => {
  it('uses a fixed height as it is', () => {
    expect(rowSpan(5, 999)).toBe(5);
  });

  it('covers the content and the gap below it', () => {
    // 224 px + 16 px gap = 240 px = 6 rows of 40 px; 225 px needs one more.
    expect(rowSpan(null, 224)).toBe(6);
    expect(rowSpan(null, 225)).toBe(7);
  });
});

describe('rule tiles', () => {
  it('offer only the charts their data fits', () => {
    expect(chartsFor('ruleOutcomes')[0]).toBe('bar');
    expect(chartsFor('ruleOutcomes')).toContain('donut');
    expect(chartsFor('ruleDurations')).toEqual(['line', 'area', 'bar', 'table']);
    expect(
      describeSpec({
        kind: 'ruleDurations',
        title: 't',
        workflow: 'monitoring',
        rule: 'payment',
        range: 'last_7d',
      }),
    ).toBe('ruleDurations · monitoring · rule payment · last_7d');
  });

  it('draw durations as p50, p95 and p99 lines in seconds, with gaps', () => {
    const nan = NaN;
    const c = durationChart({
      x: Float64Array.from([0, 60]),
      bucketSeconds: 60,
      count: Float64Array.from([3, 0]),
      min: Float64Array.from([100, nan]),
      avg: Float64Array.from([900, nan]),
      max: Float64Array.from([4000, nan]),
      p50: Float64Array.from([800, nan]),
      p95: Float64Array.from([2500, nan]),
      p99: Float64Array.from([4000, nan]),
    });
    expect(c.series.map((s) => s.label)).toEqual(['p50', 'p95', 'p99']);
    expect(c.series[1].counts[0]).toBe(2.5);
    expect(Number.isNaN(c.series[1].counts[1])).toBe(true);
    expect(c.series[2].colorToken).toBe('--danger');
  });

  it('draw nothing without a timed instance', () => {
    const empty = new Float64Array(1);
    const c = durationChart({
      x: empty,
      bucketSeconds: 60,
      count: empty,
      min: empty,
      avg: empty,
      max: empty,
      p50: empty,
      p95: empty,
      p99: empty,
    });
    expect(c.series).toEqual([]);
  });
});

import { chartsOfSpec } from './tile-data';

describe('query tiles', () => {
  it('picks fitting charts for query tiles by grouping shape', () => {
    expect(chartsOfSpec({ kind: 'query', title: 'KPI', workflow: 'sales' })).toEqual([
      'number',
      'table',
    ]);
    expect(
      chartsOfSpec({ kind: 'query', title: 'Trend', workflow: 'sales', groupBy: ['@time'] })[0],
    ).toBe('line');
    expect(
      chartsOfSpec({
        kind: 'query',
        title: 'Matrix',
        workflow: 'sales',
        groupBy: ['region', 'channel'],
      }),
    ).toEqual(['heatmap', 'table']);
  });
});
