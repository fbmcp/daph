// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import {
  buildCompanyKpis,
  buildUsaliWaterfall,
  extractPnlTotals,
  resolveCompanyRoles,
} from './company-model';
import { resolveWorkspaces } from '../shared/workspace-resolver';

describe('company-model', () => {
  it('computes weighted Occupancy, ADR, RevPAR, and USALI waterfall accurately', () => {
    const totals = extractPnlTotals({
      rooms_available: 10000,
      rooms_sold: 7000,
      rev_rooms: 700000,
      rev_fb: 200000,
      rev_other_operated: 100000,
      total_revenue: 1000000,
      total_departmental_expenses: 500000,
      total_departmental_profit: 500000,
      total_undistributed_expenses: 200000,
      gop: 300000,
      mgmt_fee: 30000,
      fixed_property_taxes: 40000,
      fixed_insurance: 10000,
      ebitda: 220000,
      ffe_reserve: 40000,
      net_operating_income: 180000,
    });

    const kpis = buildCompanyKpis(totals, 'EUR');
    expect(kpis.find((k) => k.id === 'revenue')?.value).toBe('€1.00M');
    expect(kpis.find((k) => k.id === 'gop')?.delta).toBe('30.0%');
    expect(kpis.find((k) => k.id === 'occupancy')?.value).toBe('70.0%');
    expect(kpis.find((k) => k.id === 'revpar')?.value).toBe('€100.00');
    expect(kpis.find((k) => k.id === 'revpar')?.delta).toBe('RevPAR €70.00');

    const wf = buildUsaliWaterfall(totals);
    expect(wf.length).toBe(9);
    expect(wf[0]!.value).toBe(1_000_000);
    expect(wf[wf.length - 1]!.value).toBe(180_000);
    expect(wf[wf.length - 1]!.pctOfRevenue).toBeCloseTo(18.0, 2);
  });

  it('adapts cleanly to a single bookings-only feed without USALI P&L columns', () => {
    const dto = {
      id: 'resort-bookings',
      dataset: {
        group: 'Resort Group',
        sourceLabel: 'Workbook',
        dashboard: { preset: 'hotels', role: 'transactions', currency: 'USD' },
        fields: {
          hotel_name: { role: 'dimension', label: 'Hotel' },
          channel: { role: 'dimension', label: 'Channel' },
          room_type: { role: 'dimension', label: 'Room Type' },
          total_amount: { role: 'measure', label: 'Booking Revenue' },
          is_canceled: { role: 'measure', label: 'Cancelled' },
        },
      },
    } as unknown as WorkflowDto;

    const ws = resolveWorkspaces([dto])[0]!;

    expect(ws.entityLabel).toBe('Property');
    const roles = resolveCompanyRoles(ws);
    expect(roles.hasUsaliPnl).toBe(false);
    expect(roles.entityField?.field).toBe('hotel_name');
    expect(roles.totalRevenue?.field).toBe('total_amount');
    expect(roles.cancelFlag?.field).toBe('is_canceled');
    expect(roles.segmentDims.map((d) => d.field)).toContain('channel');

    const kpis = buildCompanyKpis(
      extractPnlTotals({ total_revenue: 250_000 }),
      'USD',
      false,
      1200,
    );
    expect(kpis.map((k) => k.id)).toEqual(['revenue', 'records']);
    expect(kpis[0]!.value).toBe('$250.0k');
  });
});
