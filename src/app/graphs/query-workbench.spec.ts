// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { QueryResponseDto } from '../api/generated/models';
import {
  buildQueryRequest,
  decodeQueryFilters,
  deriveInsights,
  encodeQueryFilters,
  parseDimKey,
  toQueryGrid,
  toQueryTimeChart,
  workbenchBudget,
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

  it('enforces the scan budget on wide event scopes', () => {
    const from30 = '2026-01-01T00:00:00Z';
    const to30 = '2026-01-31T00:00:00Z';
    const to7 = '2026-01-08T00:00:00Z';

    // Untimed dataset: always allowed.
    expect(
      workbenchBudget({ untimed: true, workflows: 1, filters: 2, dim1: 'school', dim2: 'subject' })
        .ok,
    ).toBe(true);

    // 1 workflow, 1 dimension, no filters, 30d: rollup path, allowed.
    expect(
      workbenchBudget({
        untimed: false,
        workflows: 1,
        fromIso: from30,
        toIso: to30,
        filters: 0,
        dim1: 'branch',
      }),
    ).toEqual({ ok: true, engine: 'query-rollup' });

    // 2 dimensions or @time over 30d with no source: refused.
    expect(
      workbenchBudget({
        untimed: false,
        workflows: 1,
        fromIso: from30,
        toIso: to30,
        filters: 0,
        dim1: 'branch',
        dim2: '@source',
      }).ok,
    ).toBe(false);
    expect(
      workbenchBudget({
        untimed: false,
        workflows: 1,
        fromIso: from30,
        toIso: to30,
        filters: 0,
        dim1: '@time',
      }).ok,
    ).toBe(false);

    // Narrowed to 7d or one source: allowed as a scan.
    expect(
      workbenchBudget({
        untimed: false,
        workflows: 1,
        fromIso: from30,
        toIso: to7,
        filters: 0,
        dim1: 'branch',
        dim2: '@source',
      }),
    ).toEqual({ ok: true, engine: 'query-scan' });
    expect(
      workbenchBudget({
        untimed: false,
        workflows: 1,
        fromIso: from30,
        toIso: to30,
        terminal: 'ATM-007',
        filters: 1,
        dim1: 'branch',
      }),
    ).toEqual({ ok: true, engine: 'query-scan' });
  });
});
