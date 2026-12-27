// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import { ALL_ROWS } from '../../data/pages';
import {
  availableDispersionMeasures,
  availableMatrixPresets,
  buildCompressionSummary,
  buildDispersionSummary,
  buildHotelsKpis,
  buildHotelsVerdict,
  buildMatrixGrid,
  buildOperationsKpis,
  buildPaceSummary,
  buildPnlWaterfall,
  buildUsaliRatios,
  buildWhatChanged,
  comparisonQuery,
  compressionQuery,
  DEFAULT_HOTELS_CONFIG,
  entityRows,
  extractPnlTotals,
  matrixQuery,
  operationsQuery,
  operationsTrendQuery,
  paceQueryParams,
  profitabilitySeries,
  resolveHotelsRoles,
  summaryQuery,
  trendQuery,
  yoyScope,
} from './hotels-model';
import { resolveWorkspaces } from '../shared/workspace-resolver';

describe('hotels-model', () => {
  it('computes weighted Occupancy, ADR, RevPAR, and P&L waterfall accurately', () => {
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

    const kpis = buildHotelsKpis(totals, 'EUR');
    expect(kpis.find((k) => k.id === 'revenue')?.value).toBe('€1.00M');
    expect(kpis.find((k) => k.id === 'gop')?.delta).toBe('30.0%');
    expect(kpis.find((k) => k.id === 'occupancy')?.value).toBe('70.0%');
    expect(kpis.find((k) => k.id === 'revpar')?.value).toBe('€100.00');
    expect(kpis.find((k) => k.id === 'revpar')?.delta).toBe('RevPAR €70.00');

    const wf = buildPnlWaterfall(totals);
    expect(wf.length).toBe(9);
    expect(wf[0]!.value).toBe(1_000_000);
    expect(wf[wf.length - 1]!.value).toBe(180_000);
    expect(wf[wf.length - 1]!.pctOfRevenue).toBeCloseTo(18.0, 2);
  });

  it('adapts cleanly to a single records-only feed without P&L columns', () => {
    const dto = {
      id: 'resort-records',
      dataset: {
        group: 'Resort Group',
        sourceLabel: 'Workbook',
        dashboard: { preset: 'hotels', role: 'transactions', currency: 'USD' },
        fields: {
          entity_name: { role: 'dimension', label: 'Entity' },
          channel: { role: 'dimension', label: 'Channel' },
          room_type: { role: 'dimension', label: 'Room Type' },
          total_amount: { role: 'measure', label: 'Booking Revenue' },
          is_canceled: { role: 'measure', label: 'Cancelled' },
        },
      },
    } as unknown as WorkflowDto;

    const ws = resolveWorkspaces([dto])[0]!;

    expect(ws.entityLabel).toBe('Entity');
    const roles = resolveHotelsRoles(ws);
    expect(roles.hasPnl).toBe(false);
    expect(roles.entityField?.field).toBe('entity_name');
    expect(roles.totalRevenue?.field).toBe('total_amount');
    expect(roles.cancelFlag?.field).toBe('is_canceled');
    expect(roles.segmentDims.map((d) => d.field)).toContain('channel');

    const kpis = buildHotelsKpis(extractPnlTotals({ total_revenue: 250_000 }), 'USD', false, 1200);
    expect(kpis.map((k) => k.id)).toEqual(['revenue', 'records']);
    expect(kpis[0]!.value).toBe('$250.0k');
  });

  it('resolves non-USALI column names from mapped slots and computes YoY deltas', () => {
    const dto = {
      id: 'custom-pnl',
      dataset: {
        dashboard: {
          preset: 'hotels',
          role: 'pnl',
          title: 'Boutique Group',
          currency: 'EUR',
          slots: {
            entity: 'hotel_code',
            totalRevenue: 'gross_sales',
            roomsAvailable: 'cap_nights',
            roomsSold: 'sold_nights',
            roomRevenue: 'accomm_rev',
            gop: 'gross_op_profit',
            noi: 'bottom_line',
          },
        },
        fields: {
          hotel_code: 'dimension',
          gross_sales: 'measure',
          cap_nights: 'measure',
          sold_nights: 'measure',
          accomm_rev: 'measure',
          gross_op_profit: 'measure',
          bottom_line: 'measure',
        },
      },
    } as unknown as WorkflowDto;

    const ws = resolveWorkspaces([dto])[0]!;
    const roles = resolveHotelsRoles(ws);
    expect(roles.hasPnl).toBe(true);
    const q = summaryQuery(roles, { filters: [] });
    expect(q?.metrics).toEqual(
      expect.arrayContaining([
        { agg: 'sum', field: 'gross_sales', alias: 'total_revenue' },
        { agg: 'sum', field: 'cap_nights', alias: 'rooms_available' },
        { agg: 'sum', field: 'sold_nights', alias: 'rooms_sold' },
        { agg: 'sum', field: 'accomm_rev', alias: 'rev_rooms' },
        { agg: 'sum', field: 'gross_op_profit', alias: 'gop' },
        { agg: 'sum', field: 'bottom_line', alias: 'net_operating_income' },
      ]),
    );

    const prior = yoyScope({
      from: '2026-07-01T00:00:00.000Z',
      to: '2026-07-31T23:59:59.000Z',
      filters: [],
    });
    expect(prior?.from).toBe('2025-07-01T00:00:00.000Z');
    const curTotals = extractPnlTotals({
      total_revenue: 110_000,
      gop: 33_000,
      rooms_available: 1000,
      rooms_sold: 750,
      rev_rooms: 90_000,
    });
    const priorTotals = extractPnlTotals({
      total_revenue: 100_000,
      gop: 30_000,
      rooms_available: 1000,
      rooms_sold: 700,
      rev_rooms: 80_000,
    });
    const kpis = buildHotelsKpis(curTotals, 'EUR', true, null, undefined, priorTotals);
    expect(kpis.find((k) => k.id === 'revenue')?.delta).toBe('+10.0% YoY');
    expect(kpis.find((k) => k.id === 'occupancy')?.delta).toBe('+5.0 pp YoY');
  });

  it('builds Daily Operations KPIs and Booking Pace pickup summary from measures/asof', () => {
    const opsDto = {
      id: 'hotel-ops',
      dataset: {
        dashboard: { preset: 'hotels', role: 'operations', title: 'Hotel Mgmt' },
        fields: {
          property_id: 'dimension',
          arrivals: { role: 'measure', label: 'Arrivals' },
          cancellations: { role: 'measure', label: 'Cancellations' },
          guests_in_house: { role: 'measure', label: 'Guests In House' },
        },
      },
    } as unknown as WorkflowDto;
    const bookingsDto = {
      id: 'hotel-bookings',
      dataset: {
        dedupe: true,
        key: 'booking_id',
        dashboard: { preset: 'hotels', role: 'transactions', title: 'Hotel Mgmt' },
        fields: {
          property_id: 'dimension',
          room_revenue: 'measure',
        },
      },
    } as unknown as WorkflowDto;

    const ws = resolveWorkspaces([opsDto, bookingsDto])[0]!;
    const roles = resolveHotelsRoles(ws);
    const oq = operationsQuery(roles, { filters: [] });
    expect(oq?.workflow).toBe('hotel-ops');
    const opsKpis = buildOperationsKpis(
      {
        rows: [],
        overall: { arrivals: 42, cancellations: 5, guests_in_house: 120.5 },
        totalRows: 10,
        totalGroups: 0,
      },
      roles,
    );
    expect(opsKpis.find((k) => k.id === 'ops_arrivals')?.value).toBe('42');
    expect(opsKpis.find((k) => k.id === 'ops_guests_in_house')?.value).toBe('120.5');

    const paceReq = paceQueryParams(
      roles,
      { from: '2026-06-01T00:00:00Z', to: '2026-06-30T00:00:00Z', filters: [] },
      30,
      Date.parse('2026-06-01T00:00:00Z'),
    );
    expect(paceReq?.workflow).toBe('hotel-bookings');
    expect(paceReq?.measure).toBe('room_revenue');

    const pace = buildPaceSummary(
      {
        asOf: '2026-06-01T00:00:00Z',
        items: [{ day: '2026-06-15', value: 'OTA', n: 50, sum: 7500, mean: 150 }],
      },
      {
        asOf: '2026-05-02T00:00:00Z',
        items: [{ day: '2026-06-15', value: 'OTA', n: 35, sum: 5000, mean: 142.8 }],
      },
      30,
    );
    expect(pace?.pickupBookings).toBe(15);
    expect(pace?.pickupRevenue).toBe(2500);
    expect(pace?.pickupAdr).toBeCloseTo(2500 / 15, 2);
    expect(pace?.channelPickup[0]?.channel).toBe('OTA');
    expect(pace?.chart?.series).toHaveLength(2);
  });

  it('synthesizes executive verdict, USALI ratios, flow-through, and profitability trend', () => {
    const cur = extractPnlTotals({
      rooms_available: 1000,
      rooms_sold: 780,
      rev_rooms: 117_000,
      rev_fb: 33_000,
      total_revenue: 150_000,
      total_departmental_expenses: 60_000,
      total_undistributed_expenses: 30_000,
      gop: 60_000,
      mgmt_fee: 4_500,
      fixed_property_taxes: 3_000,
      fixed_insurance: 1_500,
      ebitda: 51_000,
      ffe_reserve: 6_000,
      net_operating_income: 45_000,
    });
    const prior = extractPnlTotals({
      rooms_available: 1000,
      rooms_sold: 700,
      rev_rooms: 98_000,
      total_revenue: 130_000,
      gop: 48_000,
    });

    const pnlDto = {
      id: 'hotel-pnl',
      dataset: {
        dashboard: { preset: 'hotels', role: 'pnl', currency: 'EUR' },
        fields: {
          property_id: 'dimension',
          month: 'dimension',
          total_revenue: 'measure',
          rev_rooms: 'measure',
          gop: 'measure',
          ebitda: 'measure',
          net_operating_income: 'measure',
        },
      },
    } as unknown as WorkflowDto;
    const roles = resolveHotelsRoles(resolveWorkspaces([pnlDto])[0]!);

    const verdict = buildHotelsVerdict(cur, roles, DEFAULT_HOTELS_CONFIG, {
      prior,
      topRisk: { key: 'OTA', value: 42, formatted: '42.0%', badge: '120' },
    });
    expect(verdict.tone).toBe('warn');
    expect(verdict.headline).toContain('RevPAR is €117.00');
    expect(verdict.headline).toContain('40.0% GOP margin');
    expect(verdict.sub).toContain('Watch OTA cancellations');

    const ratios = buildUsaliRatios(cur, 'EUR', prior);
    expect(ratios.find((r) => r.label === 'TRevPAR')?.value).toBe('€150.00');
    expect(ratios.find((r) => r.label === 'GOPPAR')?.value).toBe('€60.00');
    expect(ratios.find((r) => r.label === 'GOP Flow-Through')?.value).toBe('60.0%');

    expect(profitabilitySeries(roles).map((s) => s.field)).toEqual([
      'total_revenue',
      'gop',
      'ebitda',
      'net_operating_income',
    ]);
    const ptq = trendQuery(roles, { filters: [] }, 'profit');
    expect(ptq?.metrics.map((m) => m.field)).toContain('gop');

    const rows = entityRows({
      rows: [
        {
          keys: ['Grand'],
          count: 12,
          values: {
            rooms_available: 1000,
            rooms_sold: 800,
            rev_rooms: 120_000,
            total_revenue: 160_000,
            gop: 64_000,
            net_operating_income: 48_000,
          },
        },
      ],
      overall: {},
      totalRows: 12,
      totalGroups: 0,
    });
    expect(rows[0]?.trevpar).toBe(160);
    expect(rows[0]?.goppar).toBe(64);
  });

  it('shapes measure changes, compression radar, 2D matrices, and rate dispersion', () => {
    const txDto = {
      id: 'bookings',
      dataset: {
        dashboard: { preset: 'hotels', role: 'transactions', currency: 'EUR' },
        fields: {
          property_id: 'dimension',
          market_segment: 'dimension',
          distribution_channel: 'dimension',
          lead_time_band: 'dimension',
          deposit_type: 'dimension',
          total_revenue: 'measure',
          adr: 'measure',
          lead_time: 'measure',
          is_canceled: 'measure',
        },
      },
    } as unknown as WorkflowDto;
    const roles = resolveHotelsRoles(resolveWorkspaces([txDto])[0]!);

    const shifts = buildWhatChanged(
      {
        previous: { at: '2026-05-01T00:00:00Z', rows: 100, runId: 'r1' },
        current: { at: '2026-06-01T00:00:00Z', rows: 120, runId: 'r2' },
        items: [
          {
            dimension: 'distribution_channel',
            value: 'OTA',
            measure: 'is_canceled',
            beforeN: 50,
            beforeMean: 0.25,
            afterN: 60,
            afterMean: 0.4,
            score: 4.5,
          },
          {
            dimension: 'market_segment',
            value: 'Corporate',
            measure: 'adr',
            beforeN: 40,
            beforeMean: 180,
            afterN: 45,
            afterMean: 155,
            score: 3.2,
          },
        ],
      },
      roles,
    );
    expect(shifts).toHaveLength(2);
    expect(shifts[0]?.tone).toBe('danger');
    expect(shifts[0]?.value).toBe('OTA');
    expect(shifts[1]?.tone).toBe('warn');

    const comp = buildCompressionSummary({
      rows: [
        { keys: ['2026-07-01'], count: 1, values: { avail: 100, sold: 92, rev: 18400 } },
        { keys: ['2026-07-02'], count: 1, values: { avail: 100, sold: 40, rev: 6000 } },
      ],
      overall: {},
      totalRows: 2,
      totalGroups: 0,
    });
    expect(comp?.compressedCount).toBe(1);
    expect(comp?.softCount).toBe(1);
    expect(comp?.days[0]?.status).toBe('compressed');
    expect(comp?.days[1]?.status).toBe('soft');

    const presets = availableMatrixPresets(roles);
    expect(presets.map((p) => p.id)).toContain('segment_x_channel');
    expect(presets.map((p) => p.id)).toContain('cancel_matrix');
    const grid = buildMatrixGrid(
      {
        rows: [
          { keys: ['Online TA', 'TA/TO'], count: 40, values: { rev: 20_000 } },
          { keys: ['Direct', 'Direct'], count: 25, values: { rev: 15_000 } },
        ],
        overall: { rev: 35_000 },
        totalRows: 65,
        totalGroups: 0,
      },
      presets[0]!,
    );
    expect(grid?.rows).toContain('Online TA');
    expect(grid?.cols).toContain('TA/TO');

    const measures = availableDispersionMeasures(roles);
    expect(measures.map((m) => m.id)).toEqual(['adr', 'lead_time']);
    const disp = buildDispersionSummary(
      {
        exact: true,
        invalid: 0,
        min: 75,
        max: 420,
        mean: 165,
        n: 200,
        p10: 95,
        p25: 120,
        p50: 155,
        p75: 200,
        p90: 260,
        points: [],
        sum: 33_000,
      },
      {
        rows: [
          {
            keys: ['Direct'],
            count: 80,
            values: { min: 100, avg: 180, p50: 175, p90: 250, max: 400 },
          },
        ],
        overall: {},
        totalRows: 80,
        totalGroups: 0,
      },
    );
    expect(disp?.overall?.p50).toBe(155);
    expect(disp?.groups[0]?.key).toBe('Direct');

    // A line over time, and a grid that says what it leaves out, need every group there is.
    const all = { filters: [] };
    for (const q of [
      trendQuery(roles, all),
      compressionQuery(roles, all),
      operationsTrendQuery(roles, all),
      comparisonQuery(roles, all),
      matrixQuery(roles, all, availableMatrixPresets(roles)[0]!),
    ].filter((x) => !!x))
      expect(q.pageSize).toBe(ALL_ROWS);
  });
});
