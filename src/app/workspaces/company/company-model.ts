// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { QueryResponseDto } from '../../api/generated/models';
import { ChartData } from '../../charts/time-chart';
import { WaterfallItem } from '../../charts/waterfall-chart';
import { KpiCardItem } from '../shared/kpi-ribbon';
import {
  stringSlot,
  workflowByRole,
  WorkspaceDef,
  WorkspaceWorkflow,
} from '../shared/workspace-resolver';

export interface CompanyRoles {
  pnl?: WorkspaceWorkflow;
  operations?: WorkspaceWorkflow;
  transactions?: WorkspaceWorkflow;
  entityField: string;
  currency: string;
}

export function resolveCompanyRoles(ws: WorkspaceDef): CompanyRoles {
  const pnl = workflowByRole(ws, 'pnl');
  const operations = workflowByRole(ws, 'operations');
  const transactions = workflowByRole(ws, 'transactions') ?? ws.workflows[0];
  const entityField =
    stringSlot(pnl ?? operations ?? transactions, 'entity') ?? ws.subjectField ?? 'property_id';
  const currency = ws.currency ?? 'EUR';
  return { pnl, operations, transactions, entityField, currency };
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

export function extractPnlTotals(overall: Record<string, number | string | null | undefined> | undefined): PnlTotals {
  const n = (k: string) => {
    const v = overall?.[k];
    const num = v !== null && v !== undefined ? Number(v) : 0;
    return Number.isFinite(num) ? num : 0;
  };
  const revRooms = n('rev_rooms');
  const revFb = n('rev_fb');
  const revOther = n('rev_other_operated');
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
 * (never averaging averages).
 */
export function buildCompanyKpis(t: PnlTotals, currency: string): KpiCardItem[] {
  const occ = t.roomsAvailable > 0 ? (t.roomsSold / t.roomsAvailable) * 100 : 0;
  const adr = t.roomsSold > 0 ? t.revRooms / t.roomsSold : 0;
  const revpar = t.roomsAvailable > 0 ? t.revRooms / t.roomsAvailable : 0;
  const trevpar = t.roomsAvailable > 0 ? t.totalRevenue / t.roomsAvailable : 0;
  const gopMargin = t.totalRevenue > 0 ? (t.gop / t.totalRevenue) * 100 : 0;
  const noiMargin = t.totalRevenue > 0 ? (t.noi / t.totalRevenue) * 100 : 0;

  return [
    {
      id: 'revenue',
      label: 'Total Revenue',
      value: formatCurrencyCompact(t.totalRevenue, currency),
      sub: `Rooms ${formatCurrencyCompact(t.revRooms, currency)} · F&B ${formatCurrencyCompact(t.revFb, currency)}`,
      tone: 'neutral',
      clickable: false,
    },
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
      value: `${formatCurrencyCompact(adr, currency)}`,
      delta: `RevPAR ${formatCurrencyCompact(revpar, currency)}`,
      sub: `TRevPAR ${formatCurrencyCompact(trevpar, currency)}`,
      tone: 'neutral',
      clickable: false,
    },
  ];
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

/** Shapes monthly P&L `QueryResponseDto` (grouped by `month`) into `ChartData` for `TimeChart`. */
export function buildPnlTrendChart(res: QueryResponseDto | null | undefined): ChartData | null {
  if (!res?.rows.length) return null;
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

  return {
    x,
    bucketSeconds: 30 * 86_400,
    series: [
      {
        label: 'Rooms Rev',
        colorToken: '--s1',
        counts: Float64Array.from(sorted.map((r) => Number(r.values['rev_rooms'] ?? 0))),
      },
      {
        label: 'F&B Rev',
        colorToken: '--s2',
        counts: Float64Array.from(sorted.map((r) => Number(r.values['rev_fb'] ?? 0))),
      },
      {
        label: 'Other Rev',
        colorToken: '--s3',
        counts: Float64Array.from(sorted.map((r) => Number(r.values['rev_other_operated'] ?? 0))),
      },
    ],
  };
}
