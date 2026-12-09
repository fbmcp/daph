// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  buildCompanyKpis,
  buildUsaliWaterfall,
  extractPnlTotals,
} from './company-model';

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
});
