// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { QueryResponseDto } from '../api/generated/models';
import {
  buildQueryRequest,
  decodeQueryFilters,
  deriveInsights,
  encodeQueryFilters,
  isNarrow,
  parseDimKey,
  toQueryGrid,
  toQueryTimeChart,
} from './query-model';

describe('query-workbench helpers', () => {
  it('round-trips URL filter chips safely and drops malformed entries', () => {
    const raw = encodeQueryFilters([
      { field: 'region', op: 'eq', value: 'EMEA' },
      { field: 'amount', op: 'range', min: 100 },
    ]);
    expect(decodeQueryFilters(raw)).toHaveLength(2);
    expect(decodeQueryFilters('not-json')).toEqual([]);
    expect(decodeQueryFilters('[{"field":"x","op":"bad"}]')).toEqual([]);
  });

  it('builds timed and untimed QueryRequestDto and deduplicates group dimensions', () => {
    const req = buildQueryRequest({
      workflow: 'sales',
      untimed: true,
      fromIso: '2026-01-01T00:00:00Z',
      toIso: '2026-01-02T00:00:00Z',
      terminal: 'Store-1',
      filters: [{ field: 'status', op: 'eq', value: 'paid' }],
      dim1: 'region',
      dim2: 'region',
      metricField: 'revenue',
      agg: 'sum',
    });
    expect(req.time).toBeUndefined();
    expect(req.groupBy).toEqual([{ field: 'region' }]);
    expect(req.filters?.map((f) => f.field)).toEqual(['@source', 'status']);
    expect(req.metrics?.[0]).toEqual({ agg: 'sum', field: 'revenue', alias: 'revenue_sum' });
    expect(parseDimKey('customers:tier', 'sales')).toEqual({
      field: 'tier',
      workflow: 'customers',
    });
  });

  it('derives actionable insights and converts 1D time and 2D grids', () => {
    const res1d: QueryResponseDto = {
      groupColumns: ['region'],
      metricColumns: ['revenue_sum', 'rows'],
      overall: { revenue_sum: 1000, rows: 10 },
      totalRows: 10,
      totalGroups: 3,
      page: 1,
      pageSize: 50,
      engine: 'rollup',
      elapsedMs: 4,
      rows: [
        { keys: ['North'], values: { revenue_sum: 600, rows: 5 }, count: 5 },
        { keys: ['South'], values: { revenue_sum: 300, rows: 3 }, count: 3 },
        { keys: ['West'], values: { revenue_sum: 100, rows: 2 }, count: 2 },
      ],
    };
    const insights = deriveInsights(
      res1d,
      { revenue: { role: 'measure', format: 'currency', unit: '$' } },
      'revenue',
      'sum',
    );
    expect(insights[0]).toContain('"North"');
    expect(insights[0]).toContain('60%');
    expect(insights[1]).toContain('Concentration');

    const timeRes: QueryResponseDto = {
      ...res1d,
      groupColumns: ['@time'],
      rows: [
        { keys: ['2026-05-01'], values: { revenue_sum: 100 }, count: 1 },
        { keys: ['2026-05-02'], values: { revenue_sum: 200 }, count: 2 },
      ],
    };
    const tc = toQueryTimeChart(timeRes, 'revenue_sum', 'Revenue');
    expect(tc?.bucketSeconds).toBe(86400);
    expect(Array.from(tc!.series[0].counts)).toEqual([100, 200]);

    const gridRes: QueryResponseDto = {
      ...res1d,
      groupColumns: ['region', 'channel'],
      rows: [
        { keys: ['North', 'Web'], values: { revenue_sum: 400 }, count: 4 },
        { keys: ['South', 'Store'], values: { revenue_sum: 200 }, count: 2 },
      ],
    };
    const grid = toQueryGrid(gridRes, 'revenue_sum', 'Region', 'Channel');
    expect(grid?.rows).toEqual(['North', 'South']);
    expect(grid?.cols).toEqual(['Web', 'Store']);
    expect(grid?.values[0][0]).toBe(400);
  });

  it('asks before reading a long period of log rows', () => {
    const month = {
      untimed: false,
      fromIso: '2026-01-01T00:00:00Z',
      toIso: '2026-01-31T00:00:00Z',
      source: false,
      filters: 0,
      dim1: 'branch',
    };
    // A count per value comes from stored totals.
    expect(isNarrow(month)).toBe(true);
    expect(isNarrow({ ...month, dim2: '@source' })).toBe(false);
    expect(isNarrow({ ...month, dim1: '@time' })).toBe(false);
    expect(isNarrow({ ...month, filters: 1 })).toBe(false);
    // A week, or one source, answers at once.
    expect(isNarrow({ ...month, dim2: '@source', toIso: '2026-01-08T00:00:00Z' })).toBe(true);
    expect(isNarrow({ ...month, filters: 1, source: true })).toBe(true);
    expect(isNarrow({ ...month, filters: 1, untimed: true })).toBe(false);
  });
});
