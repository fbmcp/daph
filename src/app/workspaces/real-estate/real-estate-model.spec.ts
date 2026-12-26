// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { AnalyticsResult } from '../../data/query';
import { plainFields } from '../../graphs/view';
import { resolveWorkspaces } from '../shared/workspace-resolver';
import {
  buildRealEstateKpis,
  buildRealEstateTrend,
  buildValuationGrid,
  formatPropertyMoney,
  compRows,
  resolveRealEstateRoles,
  saleFields,
} from './real-estate-model';

describe('real-estate-model', () => {
  const ws = resolveWorkspaces([
    {
      id: 'real-estate-uk-ppd',
      description: null,
      latestRevision: 1,
      updatedAt: '2026-12-01T00:00:00Z',
      dataset: {
        group: 'Transactions',
        shape: 'events',
        dedupe: true,
        fields: {
          price: { role: 'measure', format: 'currency', unit: 'GBP', defaultAgg: 'p50' },
          county: 'dimension',
          paon: 'personal',
          saon: 'personal',
          street: 'personal',
        },
        dashboard: {
          preset: 'real-estate',
          role: 'sales',
          currency: 'GBP',
          slots: { geography: ['county', 'district', 'town', 'postcode'] },
        },
      },
    } as never,
  ])[0]!;

  it('resolves real-estate roles, PII count, and formats GBP KPIs', () => {
    const roles = resolveRealEstateRoles(ws);
    expect(roles.piiCount).toBe(3);
    expect(roles.currency).toBe('GBP');
    expect(roles.geography).toEqual(['county', 'district', 'town', 'postcode']);

    expect(formatPropertyMoney(285000, 'GBP')).toBe('£285k');
    expect(formatPropertyMoney(298_400_000_000, 'GBP')).toBe('£298.40B');

    const kpis = buildRealEstateKpis({
      overall: { p50: 285000, avg: 342000, sum: 298_400_000_000, p90: 650000 },
      totalRows: 861999,
      currency: 'GBP',
    });
    expect(kpis[0]!.value).toBe('£285k');
    expect(kpis[3]!.value).toBe('861,999');
    expect(kpis.map((k) => k.label + k.sub).join()).not.toMatch(/median|p90|percentile|decile/i);
  });

  it('names what the register left empty', () => {
    const roles = resolveRealEstateRoles(ws);
    const res = { rows: [{ keys: ['', 'Residential'], values: { p50: 5, n: 2 }, count: 2 }] };
    const row = compRows(res as never, roles, roles.propertyTypeField, { filters: [] } as never)[0];
    expect(row).toMatchObject({ key: '', label: 'Not given' });
    expect(buildValuationGrid(res as never, 'Type', 'Usage')!.rows).toEqual(['Not given']);
  });

  it('tells of each sale in words, without what it does not have', () => {
    const fields = saleFields(resolveRealEstateRoles(ws));
    expect(fields.map((f) => f.key)).toEqual(['price', 'county']);
    expect(plainFields({ attrs: { price: '285000.00', county: '' } } as never, fields)).toEqual([
      { label: 'price', value: 'GBP 285,000' },
    ]);
  });

  it('shapes monthly trend and property-type x tenure valuation heatmap', () => {
    const trendRes = {
      rows: [
        { keys: ['2023-02-01T00:00:00Z'], values: { p50: 290000, n: 62000 }, count: 62000 },
        { keys: ['2023-01-01T00:00:00Z'], values: { p50: 280000, n: 58000 }, count: 58000 },
      ],
    } as unknown as AnalyticsResult;
    const trend = buildRealEstateTrend(trendRes, 'median');
    expect(Array.from(trend?.series[0]?.counts ?? [])).toEqual([280000, 290000]);

    const gridRes = {
      rows: [
        { keys: ['Detached', 'Freehold'], values: { p50: 450000 }, count: 12000 },
        { keys: ['Flat / Maisonette', 'Leasehold'], values: { p50: 215000 }, count: 18000 },
      ],
      overall: { p50: 285000 },
    } as unknown as AnalyticsResult;
    const grid = buildValuationGrid(gridRes, 'Property Type', 'Tenure');
    expect(grid?.rows).toEqual(['Detached', 'Flat / Maisonette']);
    expect(grid?.cols).toEqual(['Freehold', 'Leasehold']);
  });
});
