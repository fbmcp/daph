// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { QueryResponseDto } from '../../api/generated/models';
import { ChartData } from '../../charts/time-chart';
import { WaterfallItem } from '../../charts/waterfall-chart';
import { KpiCardItem } from '../shared/kpi-ribbon';
import {
  hasSafeField,
  ResolvedField,
  resolveSemanticField,
  resolveSemanticFieldList,
} from '../shared/schema-introspect';
import { workflowByRole, WorkspaceDef, WorkspaceWorkflow } from '../shared/workspace-resolver';

export interface CompanyRoles {
  pnl?: WorkspaceWorkflow;
  operations?: WorkspaceWorkflow;
  transactions?: WorkspaceWorkflow;
  primaryWf?: WorkspaceWorkflow;
  entityField: ResolvedField | null;
  periodDim: ResolvedField | null;
  totalRevenue: ResolvedField | null;
  revenueStreams: ResolvedField[];
  cancelFlag: ResolvedField | null;
  segmentDims: ResolvedField[];
  riskDims: ResolvedField[];
  hasUsaliPnl: boolean;
  currency: string;
}

/**
 * Resolves all Hotels dashboard semantics purely from `dataset.dashboard.slots` + `dataset.fields`.
 * Works seamlessly on 1 flat bookings/operations file OR 3 linked USALI + Ops + Bookings files.
 */
export function resolveCompanyRoles(ws: WorkspaceDef): CompanyRoles {
  const pnl = workflowByRole(ws, 'pnl');
  const operations = workflowByRole(ws, 'operations');
  const transactions = workflowByRole(ws, 'transactions') ?? ws.workflows[0];
  const primaryWf = pnl ?? operations ?? transactions;

  const entityField = resolveSemanticField(ws, {
    slotKey: 'entity',
    preferredRole: pnl ? 'pnl' : transactions?.role,
    candidates: ['property_id', 'hotel_id', 'branch_id', 'store_id', 'property', 'hotel'],
    roleFilter: 'dimension',
    fallbackToAny: true,
  });

  const periodDim = resolveSemanticField(ws, {
    slotKey: 'period',
    preferredRole: pnl?.role,
    candidates: ['month', 'period', 'year_month'],
    roleFilter: 'dimension',
  });

  const totalRevenue = resolveSemanticField(ws, {
    slotKey: 'totalRevenue',
    preferredRole: primaryWf?.role,
    candidates: ['total_revenue', 'revenue', 'gross_revenue', 'room_revenue', 'rev_rooms'],
    roleFilter: 'measure',
    fallbackToAny: true,
  });

  const revenueStreams = resolveSemanticFieldList(ws, {
    slotKey: 'revenue',
    preferredRole: pnl?.role,
    candidates: ['rev_rooms', 'rev_fb', 'rev_other_operated', 'room_revenue', 'fb_revenue', 'other_revenue'],
    roleFilter: 'measure',
    includeRemaining: false,
    max: 4,
  });

  const cancelFlag = resolveSemanticField(ws, {
    slotKey: 'canceledFlag',
    preferredRole: transactions?.role,
    candidates: ['is_canceled', 'canceled', 'cancelled', 'cancellations'],
    roleFilter: 'measure',
  });

  const segmentDims = resolveSemanticFieldList(ws, {
    slotKey: 'segments',
    preferredRole: transactions?.role,
    candidates: [
      'market_segment',
      'distribution_channel',
      'country',
      'meal',
      'customer_type',
      'channel',
    ],
    roleFilter: 'dimension',
    exclude: [
      ...(entityField ? [entityField.field] : []),
      ...(periodDim ? [periodDim.field] : []),
    ],
    includeRemaining: true,
    max: 6,
  });

  const riskDims = resolveSemanticFieldList(ws, {
    slotKey: 'riskDimensions',
    preferredRole: transactions?.role,
    candidates: ['lead_time_band', 'deposit_type', 'reservation_status', 'booking_status'],
    roleFilter: 'dimension',
    exclude: [
      ...(entityField ? [entityField.field] : []),
      ...(periodDim ? [periodDim.field] : []),
    ],
    includeRemaining: false,
    max: 4,
  });

  const hasUsaliPnl = !!(
    pnl &&
    (hasSafeField(pnl, 'gop', 'measure') ||
      hasSafeField(pnl, 'net_operating_income', 'measure') ||
      hasSafeField(pnl, 'total_departmental_expenses', 'measure'))
  );

  return {
    pnl,
    operations,
    transactions,
    primaryWf,
    entityField,
    periodDim,
    totalRevenue,
    revenueStreams,
    cancelFlag,
    segmentDims,
    riskDims,
    hasUsaliPnl,
    currency: ws.currency ?? 'EUR',
  };
}

export interface PnlTotals {
  roomsAvailable: number;
  roomsSold: number;
  revRooms: number;
  revFb: number;
  revOther: number;
  totalRevenue: number;
  deptExpenses: number;
  deptProfit: number;
  undistributedExpenses: number;
  gop: number;
  mgmtFee: number;
  fixedTaxes: number;
  fixedInsurance: number;
  ebitda: number;
  ffeReserve: number;
  noi: number;
}

export function extractPnlTotals(
  overall: Record<string, number | string | null | undefined> | undefined,
): PnlTotals {
  const n = (k: string) => {
    const v = overall?.[k];
    const num = v !== null && v !== undefined ? Number(v) : 0;
    return Number.isFinite(num) ? num : 0;
  };
  const revRooms = n('rev_rooms') || n('room_revenue');
  const revFb = n('rev_fb') || n('fb_revenue');
  const revOther = n('rev_other_operated') || n('other_revenue');
  const totalRevenue = n('total_revenue') || revRooms + revFb + revOther;
  const deptExpenses = n('total_departmental_expenses');
  const deptProfit = n('total_departmental_profit') || totalRevenue - deptExpenses;
  const undistributedExpenses = n('total_undistributed_expenses');
  const gop = n('gop') || deptProfit - undistributedExpenses;
  const mgmtFee = n('mgmt_fee');
  const fixedTaxes = n('fixed_property_taxes');
  const fixedInsurance = n('fixed_insurance');
  const ebitda = n('ebitda') || gop - mgmtFee - fixedTaxes - fixedInsurance;
  const ffeReserve = n('ffe_reserve');
  const noi = n('net_operating_income') || ebitda - ffeReserve;

  return {
    roomsAvailable: n('rooms_available'),
    roomsSold: n('rooms_sold'),
    revRooms,
    revFb,
    revOther,
    totalRevenue,
    deptExpenses,
    deptProfit,
    undistributedExpenses,
    gop,
    mgmtFee,
    fixedTaxes,
    fixedInsurance,
    ebitda,
    ffeReserve,
    noi,
  };
}

export function formatCurrencyCompact(v: number, currency = 'EUR'): string {
  const sym = currency === 'EUR' ? '€' : currency === 'USD' ? '$' : `${currency} `;
  const sign = v < 0 ? '−' : '';
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}k`;
  return `${sign}${sym}${abs.toFixed(2)}`;
}

/**
 * Computes true portfolio-weighted executive KPIs from summed numerators & denominators
 * (never averaging averages). Adapts cleanly when USALI P&L columns are absent.
 */
export function buildCompanyKpis(
  t: PnlTotals,
  currency: string,
  hasUsaliPnl = true,
  totalRows?: number | null,
): KpiCardItem[] {
  const items: KpiCardItem[] = [
    {
      id: 'revenue',
      label: 'Total Revenue',
      value: formatCurrencyCompact(t.totalRevenue, currency),
      sub:
        t.revRooms > 0 || t.revFb > 0
          ? `Rooms ${formatCurrencyCompact(t.revRooms, currency)} · F&B ${formatCurrencyCompact(t.revFb, currency)}`
          : 'Aggregate revenue in slice',
      tone: 'neutral',
      clickable: false,
    },
  ];

  if (hasUsaliPnl) {
    const gopMargin = t.totalRevenue > 0 ? (t.gop / t.totalRevenue) * 100 : 0;
    const noiMargin = t.totalRevenue > 0 ? (t.noi / t.totalRevenue) * 100 : 0;
    items.push(
      {
        id: 'gop',
        label: 'GOP',
        value: formatCurrencyCompact(t.gop, currency),
        delta: `${gopMargin.toFixed(1)}%`,
        sub: 'Gross Operating Profit & margin',
        tone: gopMargin >= 25 ? 'ok' : gopMargin < 0 ? 'danger' : 'warn',
        clickable: false,
      },
      {
        id: 'ebitda',
        label: 'EBITDA',
        value: formatCurrencyCompact(t.ebitda, currency),
        sub: 'After management fee & fixed charges',
        tone: t.ebitda >= 0 ? 'ok' : 'danger',
        clickable: false,
      },
      {
        id: 'noi',
        label: 'Net Operating Income',
        value: formatCurrencyCompact(t.noi, currency),
        delta: `${noiMargin.toFixed(1)}%`,
        sub: 'Bottom line after FF&E reserve',
        tone: t.noi >= 0 ? 'ok' : 'danger',
        clickable: false,
      },
    );
  } else if (totalRows !== undefined && totalRows !== null) {
    items.push({
      id: 'records',
      label: 'Transactions',
      value: totalRows.toLocaleString(),
      sub: 'Records in active slice',
      tone: 'neutral',
      clickable: false,
    });
  }

  if (t.roomsAvailable > 0) {
    const occ = (t.roomsSold / t.roomsAvailable) * 100;
    const adr = t.roomsSold > 0 ? t.revRooms / t.roomsSold : 0;
    const revpar = t.revRooms / t.roomsAvailable;
    const trevpar = t.totalRevenue / t.roomsAvailable;
    items.push(
      {
        id: 'occupancy',
        label: 'Occupancy',
        value: `${occ.toFixed(1)}%`,
        sub: `${Math.round(t.roomsSold).toLocaleString()} / ${Math.round(t.roomsAvailable).toLocaleString()} room-nights`,
        tone: occ >= 65 ? 'ok' : occ < 45 ? 'warn' : 'neutral',
        clickable: false,
      },
      {
        id: 'revpar',
        label: 'ADR · RevPAR',
        value: formatCurrencyCompact(adr, currency),
        delta: `RevPAR ${formatCurrencyCompact(revpar, currency)}`,
        sub: `TRevPAR ${formatCurrencyCompact(trevpar, currency)}`,
        tone: 'neutral',
        clickable: false,
      },
    );
  }

  return items;
}

/** Builds the 9-step USALI income statement waterfall. */
export function buildUsaliWaterfall(t: PnlTotals): WaterfallItem[] {
  const pct = (v: number) => (t.totalRevenue > 0 ? (v / t.totalRevenue) * 100 : 0);
  const fixedAndMgmt = t.mgmtFee + t.fixedTaxes + t.fixedInsurance;
  return [
    { id: 'total_revenue', label: 'Total Revenue', value: t.totalRevenue, kind: 'revenue', pctOfRevenue: 100 },
    { id: 'dept_exp', label: '− Dept Expenses', value: -t.deptExpenses, kind: 'expense', pctOfRevenue: -pct(t.deptExpenses) },
    { id: 'dept_profit', label: 'Dept Profit', value: t.deptProfit, kind: 'subtotal', pctOfRevenue: pct(t.deptProfit) },
    { id: 'undist_exp', label: '− Undistributed Exp', value: -t.undistributedExpenses, kind: 'expense', pctOfRevenue: -pct(t.undistributedExpenses) },
    { id: 'gop', label: 'GOP', value: t.gop, kind: 'subtotal', pctOfRevenue: pct(t.gop) },
    { id: 'fixed_mgmt', label: '− Mgmt & Fixed', value: -fixedAndMgmt, kind: 'expense', pctOfRevenue: -pct(fixedAndMgmt) },
    { id: 'ebitda', label: 'EBITDA', value: t.ebitda, kind: 'subtotal', pctOfRevenue: pct(t.ebitda) },
    { id: 'ffe', label: '− FF&E Reserve', value: -t.ffeReserve, kind: 'expense', pctOfRevenue: -pct(t.ffeReserve) },
    { id: 'noi', label: 'Net Operating Income', value: t.noi, kind: 'total', pctOfRevenue: pct(t.noi) },
  ];
}

/** Shapes monthly trend `QueryResponseDto` into `ChartData` for any set of resolved revenue series. */
export function buildPnlTrendChart(
  res: QueryResponseDto | null | undefined,
  seriesDefs: readonly { alias: string; label: string }[],
): ChartData | null {
  if (!res?.rows.length || !seriesDefs.length) return null;
  const sorted = [...res.rows]
    .filter((r) => !!r.keys[0])
    .sort((a, b) => (a.keys[0] ?? '').localeCompare(b.keys[0] ?? ''));
  if (!sorted.length) return null;

  const x = Float64Array.from(
    sorted.map((r) => {
      const k = r.keys[0]!;
      const iso = k.length === 7 ? `${k}-01T00:00:00Z` : k.includes('T') ? k : `${k}T00:00:00Z`;
      return Math.floor(Date.parse(iso) / 1000);
    }),
  );

  const tokens = ['--s1', '--s2', '--s3', '--s4'];
  return {
    x,
    bucketSeconds: 30 * 86_400,
    series: seriesDefs.map((s, idx) => ({
      label: s.label,
      colorToken: tokens[idx % tokens.length],
      counts: Float64Array.from(sorted.map((r) => Number(r.values[s.alias] ?? 0))),
    })),
  };
}
