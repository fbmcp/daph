// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChartData } from '../../charts/time-chart';
import type { AnalyticsQuery, AnalyticsResult, QueryFilter, QueryMetric } from '../../data/query';
import { FacetRow } from '../../ui/widgets/facet-panel';
import { WaterfallItem } from '../../charts/waterfall-chart';
import { KpiCardItem } from '../../ui/widgets/kpi-ribbon';
import {
  filterExistingMetrics,
  hasSafeField,
  ResolvedField,
  resolveSemanticField,
  resolveSemanticFieldList,
} from '../shared/schema-introspect';
import {
  stringSlot,
  workflowByRole,
  WorkspaceDef,
  WorkspaceWorkflow,
} from '../shared/workspace-resolver';

/** The Entities dashboard's tunable values. */
export interface HotelsConfig {
  /** GOP margin (%) from which GOP reads as good. */
  gopMarginGood: number;
  /** Occupancy (%) from which it reads as good, and below which it warns. */
  occupancyGood: number;
  occupancyLow: number;
  /** Cancellation rates (%) from which a segment is marked. */
  cancelRateWarn: number;
  cancelRateDanger: number;
  /** The most segments a breakdown lists. */
  segmentLimit: number;
  /** The most periods the revenue trend reads. */
  trendPeriods: number;
}

export const DEFAULT_HOTELS_CONFIG: HotelsConfig = {
  gopMarginGood: 25,
  occupancyGood: 65,
  occupancyLow: 45,
  cancelRateWarn: 30,
  cancelRateDanger: 50,
  segmentLimit: 20,
  trendPeriods: 120,
};

export interface HotelsRoles {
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
  hasPnl: boolean;
  currency: string;
}

/**
 * Resolves all Entities dashboard semantics purely from `dataset.dashboard.slots` + `dataset.fields`.
 * Works seamlessly on one flat records/operations file or three linked statement + operations + records files.
 */
export function resolveHotelsRoles(ws: WorkspaceDef): HotelsRoles {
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
    candidates: [
      'rev_rooms',
      'rev_fb',
      'rev_other_operated',
      'room_revenue',
      'fb_revenue',
      'other_revenue',
    ],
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
    exclude: [...(entityField ? [entityField.field] : []), ...(periodDim ? [periodDim.field] : [])],
    includeRemaining: true,
    max: 6,
  });

  const riskDims = resolveSemanticFieldList(ws, {
    slotKey: 'riskDimensions',
    preferredRole: transactions?.role,
    candidates: ['lead_time_band', 'deposit_type', 'reservation_status', 'booking_status'],
    roleFilter: 'dimension',
    exclude: [...(entityField ? [entityField.field] : []), ...(periodDim ? [periodDim.field] : [])],
    includeRemaining: false,
    max: 4,
  });

  const hasPnl = !!(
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
    hasPnl,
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

export function extractPnlTotals(overall: Record<string, number> | undefined): PnlTotals {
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
 * Computes true entity-weighted executive KPIs from summed numerators & denominators
 * (never averaging averages). Adapts cleanly when P&L columns are absent.
 */
export function buildHotelsKpis(
  t: PnlTotals,
  currency: string,
  hasPnl = true,
  totalRows?: number | null,
  config: HotelsConfig = DEFAULT_HOTELS_CONFIG,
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

  if (hasPnl) {
    const gopMargin = t.totalRevenue > 0 ? (t.gop / t.totalRevenue) * 100 : 0;
    const noiMargin = t.totalRevenue > 0 ? (t.noi / t.totalRevenue) * 100 : 0;
    items.push(
      {
        id: 'gop',
        label: 'GOP',
        value: formatCurrencyCompact(t.gop, currency),
        delta: `${gopMargin.toFixed(1)}%`,
        sub: 'Gross Operating Profit & margin',
        tone: gopMargin >= config.gopMarginGood ? 'ok' : gopMargin < 0 ? 'danger' : 'warn',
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
        tone: occ >= config.occupancyGood ? 'ok' : occ < config.occupancyLow ? 'warn' : 'neutral',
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

/** Builds the 9-step income statement waterfall. */
export function buildPnlWaterfall(t: PnlTotals): WaterfallItem[] {
  const pct = (v: number) => (t.totalRevenue > 0 ? (v / t.totalRevenue) * 100 : 0);
  const fixedAndMgmt = t.mgmtFee + t.fixedTaxes + t.fixedInsurance;
  return [
    {
      id: 'total_revenue',
      label: 'Total Revenue',
      value: t.totalRevenue,
      kind: 'revenue',
      pctOfRevenue: 100,
    },
    {
      id: 'dept_exp',
      label: '− Dept Expenses',
      value: -t.deptExpenses,
      kind: 'expense',
      pctOfRevenue: -pct(t.deptExpenses),
    },
    {
      id: 'dept_profit',
      label: 'Dept Profit',
      value: t.deptProfit,
      kind: 'subtotal',
      pctOfRevenue: pct(t.deptProfit),
    },
    {
      id: 'undist_exp',
      label: '− Undistributed Exp',
      value: -t.undistributedExpenses,
      kind: 'expense',
      pctOfRevenue: -pct(t.undistributedExpenses),
    },
    { id: 'gop', label: 'GOP', value: t.gop, kind: 'subtotal', pctOfRevenue: pct(t.gop) },
    {
      id: 'fixed_mgmt',
      label: '− Mgmt & Fixed',
      value: -fixedAndMgmt,
      kind: 'expense',
      pctOfRevenue: -pct(fixedAndMgmt),
    },
    {
      id: 'ebitda',
      label: 'EBITDA',
      value: t.ebitda,
      kind: 'subtotal',
      pctOfRevenue: pct(t.ebitda),
    },
    {
      id: 'ffe',
      label: '− FF&E Reserve',
      value: -t.ffeReserve,
      kind: 'expense',
      pctOfRevenue: -pct(t.ffeReserve),
    },
    {
      id: 'noi',
      label: 'Net Operating Income',
      value: t.noi,
      kind: 'total',
      pctOfRevenue: pct(t.noi),
    },
  ];
}

/** Shapes monthly trend `QueryResponseDto` into `ChartData` for any set of resolved revenue series. */
export function buildPnlTrendChart(
  res: AnalyticsResult | null | undefined,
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

/** What of the URL the dashboard's reads depend on. */
export interface HotelsScope {
  from?: string;
  to?: string;
  entity?: string;
  filters: QueryFilter[];
}

const time = (s: HotelsScope) => ({ from: s.from, to: s.to });

/** The entity as a filter on the field that names it; none when either is missing. */
function entityFilters(roles: HotelsRoles, scope: HotelsScope): QueryFilter[] {
  return scope.entity && roles.entityField
    ? [{ field: roles.entityField.field, op: 'eq', value: scope.entity }]
    : [];
}

const PNL_FIELDS = [
  'rooms_available',
  'rooms_sold',
  'rev_rooms',
  'rev_fb',
  'rev_other_operated',
  'room_revenue',
  'fb_revenue',
  'other_revenue',
  'total_revenue',
  'total_departmental_expenses',
  'total_departmental_profit',
  'total_undistributed_expenses',
  'gop',
  'mgmt_fee',
  'fixed_property_taxes',
  'fixed_insurance',
  'ebitda',
  'ffe_reserve',
  'net_operating_income',
];

const COMPARISON_FIELDS = [
  'rooms_available',
  'rooms_sold',
  'rev_rooms',
  'room_revenue',
  'total_revenue',
  'gop',
  'net_operating_income',
];

/** Sums of the fields the primary workflow has, plus its revenue field under `total_revenue`. */
function sums(roles: HotelsRoles, fields: readonly string[]) {
  const metrics = filterExistingMetrics(
    roles.primaryWf,
    fields.map((field) => ({ agg: 'sum' as const, field, alias: field })),
  );
  const revenue = roles.totalRevenue?.field;
  if (revenue && !metrics.some((m) => m.field === revenue)) {
    metrics.push({ agg: 'sum', field: revenue, alias: 'total_revenue' });
  }
  return metrics;
}

/** The totals behind the KPIs and the waterfall. */
export function summaryQuery(roles: HotelsRoles, scope: HotelsScope): AnalyticsQuery | null {
  if (!roles.primaryWf) return null;
  const metrics = sums(roles, PNL_FIELDS);
  const entity = entityFilters(roles, scope);
  return {
    workflow: roles.primaryWf.dto.id,
    ...time(scope),
    ...(entity.length ? { filters: entity } : {}),
    metrics: metrics.length ? metrics : [{ agg: 'count', alias: 'n' }],
  };
}

/** One row per entity, whatever entity is picked. */
export function comparisonQuery(roles: HotelsRoles, scope: HotelsScope): AnalyticsQuery | null {
  if (!roles.primaryWf || !roles.entityField) return null;
  const metrics = sums(roles, COMPARISON_FIELDS);
  if (!metrics.length) return null;
  return {
    workflow: roles.primaryWf.dto.id,
    ...time(scope),
    groupBy: [{ field: roles.entityField.field }],
    metrics,
    sortBy: metrics[metrics.length - 1]!.alias,
    desc: true,
  };
}

export interface RevenueSeries {
  field: string;
  alias: string;
  label: string;
}

/** The revenue streams of the primary workflow; without any, its total revenue. */
export function revenueSeries(roles: HotelsRoles): RevenueSeries[] {
  const streams = roles.revenueStreams.filter((s) => s.workflow.dto.id === roles.primaryWf?.dto.id);
  const fields = streams.length ? streams : roles.totalRevenue ? [roles.totalRevenue] : [];
  return fields.map((s) => ({ field: s.field, alias: s.field, label: s.label }));
}

export function trendQuery(
  roles: HotelsRoles,
  scope: HotelsScope,
  config: HotelsConfig,
): AnalyticsQuery | null {
  const series = revenueSeries(roles);
  if (!roles.primaryWf || !series.length) return null;
  const period = roles.periodDim?.workflow.dto.id === roles.primaryWf.dto.id && roles.periodDim;
  const entity = entityFilters(roles, scope);
  return {
    workflow: roles.primaryWf.dto.id,
    ...time(scope),
    ...(entity.length ? { filters: entity } : {}),
    groupBy: [period ? { field: period.field } : { field: '@time', bucket: 'month' }],
    metrics: series.map((s) => ({ agg: 'sum', field: s.field, alias: s.alias })),
    sortBy: 'group0',
    desc: false,
    pageSize: config.trendPeriods,
  };
}

/**
 * The revenue measure of the workflow a segment dimension lives in: the dashboard's own revenue field when it is
 * that workflow's, else the workflow's `totalRevenue` slot or its `total_revenue` measure. Without one the
 * breakdown counts rows.
 */
export function segmentRevenueField(roles: HotelsRoles, dim: ResolvedField): string | undefined {
  if (roles.totalRevenue?.workflow.dto.id === dim.workflow.dto.id) return roles.totalRevenue.field;
  const slot = stringSlot(dim.workflow, 'totalRevenue', 'total_revenue');
  return hasSafeField(dim.workflow, slot, 'measure') ? slot : undefined;
}

const revenueMetric = (field: string | undefined): QueryMetric =>
  field ? { agg: 'sum', field, alias: 'rev' } : { agg: 'count', alias: 'rev' };

export function mixQuery(
  roles: HotelsRoles,
  scope: HotelsScope,
  dim: ResolvedField | null,
  config: HotelsConfig,
): AnalyticsQuery | null {
  if (!dim) return null;
  return {
    workflow: dim.workflow.dto.id,
    ...time(scope),
    filters: [...entityFilters(roles, scope), ...scope.filters],
    groupBy: [{ field: dim.field }],
    metrics: [revenueMetric(segmentRevenueField(roles, dim))],
    sortBy: 'rev',
    desc: true,
    pageSize: config.segmentLimit,
  };
}

export function riskQuery(
  roles: HotelsRoles,
  scope: HotelsScope,
  dim: ResolvedField | null,
  config: HotelsConfig,
): AnalyticsQuery | null {
  const cancel = roles.cancelFlag;
  if (!dim || !cancel || dim.workflow.dto.id !== cancel.workflow.dto.id) return null;
  return {
    workflow: dim.workflow.dto.id,
    ...time(scope),
    filters: [...entityFilters(roles, scope), ...scope.filters],
    groupBy: [{ field: dim.field }],
    metrics: [{ agg: 'avg', field: cancel.field, alias: 'cancel_rate' }],
    sortBy: 'cancel_rate',
    desc: true,
    pageSize: config.segmentLimit,
  };
}

export interface EntityRow {
  entity: string;
  occ: number;
  adr: number;
  revpar: number;
  gopMargin: number;
  noi: number;
  revenue: number;
}

export function entityRows(res: AnalyticsResult | undefined): EntityRow[] {
  return (res?.rows ?? [])
    .filter((r) => !!r.keys[0])
    .map((r) => {
      const avail = r.values['rooms_available'] ?? 0;
      const sold = r.values['rooms_sold'] ?? 0;
      const revRooms = r.values['rev_rooms'] ?? r.values['room_revenue'] ?? 0;
      const revenue = r.values['total_revenue'] ?? revRooms;
      return {
        entity: r.keys[0]!,
        occ: avail > 0 ? (sold / avail) * 100 : 0,
        adr: sold > 0 ? revRooms / sold : 0,
        revpar: avail > 0 ? revRooms / avail : 0,
        gopMargin: revenue > 0 ? ((r.values['gop'] ?? 0) / revenue) * 100 : 0,
        noi: r.values['net_operating_income'] ?? 0,
        revenue,
      };
    });
}

const COUNT = new Intl.NumberFormat();

function pickedValues(filters: readonly QueryFilter[], field: string): Set<string> {
  return new Set(filters.filter((f) => f.field === field).map((f) => f.value ?? ''));
}

export function mixRows(
  res: AnalyticsResult | undefined,
  roles: HotelsRoles,
  dim: ResolvedField | null,
  filters: readonly QueryFilter[],
): FacetRow[] {
  if (!dim) return [];
  const money = !!segmentRevenueField(roles, dim);
  const active = pickedValues(filters, dim.field);
  return (res?.rows ?? []).map((r) => {
    const key = r.keys[0] ?? '(other)';
    const value = r.values['rev'] ?? 0;
    return {
      key,
      value,
      formatted: money ? formatCurrencyCompact(value, roles.currency) : COUNT.format(value),
      badge: COUNT.format(r.count),
      active: active.has(key),
    };
  });
}

export function riskRows(
  res: AnalyticsResult | undefined,
  dim: ResolvedField | null,
  filters: readonly QueryFilter[],
  config: HotelsConfig,
): FacetRow[] {
  if (!dim) return [];
  const active = pickedValues(filters, dim.field);
  return (res?.rows ?? []).map((r) => {
    const key = r.keys[0] ?? '(other)';
    const pct = (r.values['cancel_rate'] ?? 0) * 100;
    return {
      key,
      value: pct,
      formatted: `${pct.toFixed(1)}%`,
      badge: COUNT.format(r.count),
      badgeTone:
        pct >= config.cancelRateDanger ? 'danger' : pct >= config.cancelRateWarn ? 'warn' : 'ok',
      active: active.has(key),
    };
  });
}

/** The exact-match picks the records table can filter by. */
export function ledgerAttrs(
  roles: HotelsRoles,
  scope: HotelsScope,
): Record<string, string> | undefined {
  const attrs: Record<string, string> = {};
  for (const f of [...entityFilters(roles, scope), ...scope.filters]) {
    if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@'))
      attrs[f.field] = f.value;
  }
  return Object.keys(attrs).length ? attrs : undefined;
}

export function ledgerLabel(role: string, id: string): string {
  if (role === 'transactions') return 'Records Ledger';
  if (role === 'operations') return 'Daily Operations';
  if (role === 'pnl') return 'Monthly P&L';
  return id;
}
