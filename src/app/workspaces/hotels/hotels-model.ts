// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { GridData } from '../../charts/grid-chart';
import { ChartData } from '../../charts/time-chart';
import type {
  MeasureChanges,
  MeasureDistribution,
  MeasuresAsOf,
} from '../../data/models/analytics';
import { ALL_ROWS } from '../../data/pages';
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
  listSlot,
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
  /** Occupancy (%) above which a stay date is flagged as compressed, and below which it is soft. */
  compressionHigh: number;
  compressionLow: number;
  /** The most segments a breakdown lists. */
  segmentLimit: number;
  /** The most periods the revenue trend reads. */
}

export const DEFAULT_HOTELS_CONFIG: HotelsConfig = {
  gopMarginGood: 25,
  occupancyGood: 65,
  occupancyLow: 45,
  cancelRateWarn: 30,
  cancelRateDanger: 50,
  compressionHigh: 85,
  compressionLow: 50,
  segmentLimit: 20,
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
  roomsAvailable: ResolvedField | null;
  roomsSold: ResolvedField | null;
  roomRevenue: ResolvedField | null;
  gopField: ResolvedField | null;
  ebitdaField: ResolvedField | null;
  noiField: ResolvedField | null;
  operationFlows: ResolvedField[];
  cancelFlag: ResolvedField | null;
  adrField: ResolvedField | null;
  leadTimeField: ResolvedField | null;
  losField: ResolvedField | null;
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

  const roomsAvailable = resolveSemanticField(ws, {
    slotKey: 'roomsAvailable',
    preferredRole: primaryWf?.role,
    candidates: ['rooms_available', 'available_rooms', 'capacity'],
    roleFilter: 'measure',
  });

  const roomsSold = resolveSemanticField(ws, {
    slotKey: 'roomsSold',
    preferredRole: primaryWf?.role,
    candidates: ['rooms_sold', 'occupied_rooms', 'sold_rooms'],
    roleFilter: 'measure',
  });

  const roomRevenue = resolveSemanticField(ws, {
    slotKey: 'roomRevenue',
    preferredRole: primaryWf?.role,
    candidates: ['rev_rooms', 'room_revenue'],
    roleFilter: 'measure',
  });

  const profitSlot = listSlot(pnl ?? primaryWf, 'profit');
  const gopField = resolveSemanticField(ws, {
    slotKey: 'gop',
    preferredRole: pnl?.role,
    candidates: [
      'gop',
      'gross_operating_profit',
      ...profitSlot.filter((f) => /gop|gross/i.test(f)),
    ],
    roleFilter: 'measure',
  });
  const ebitdaField = resolveSemanticField(ws, {
    slotKey: 'ebitda',
    preferredRole: pnl?.role,
    candidates: ['ebitda', ...profitSlot.filter((f) => /ebitda/i.test(f))],
    roleFilter: 'measure',
  });
  const noiField = resolveSemanticField(ws, {
    slotKey: 'noi',
    preferredRole: pnl?.role,
    candidates: [
      'net_operating_income',
      'noi',
      'net_income',
      ...profitSlot.filter((f) => /noi|net/i.test(f)),
    ],
    roleFilter: 'measure',
  });

  const operationFlows = resolveSemanticFieldList(ws, {
    slotKey: 'flows',
    preferredRole: operations?.role,
    candidates: [
      'arrivals',
      'departures',
      'new_bookings',
      'cancellations',
      'no_shows',
      'guests_in_house',
    ],
    roleFilter: 'measure',
    includeRemaining: false,
    max: 6,
  });

  const adrField = resolveSemanticField(ws, {
    slotKey: 'adr',
    preferredRole: transactions?.role ?? primaryWf?.role,
    candidates: ['adr', 'avg_daily_rate', 'average_daily_rate', 'rate', 'room_rate'],
    roleFilter: 'measure',
  });

  const leadTimeField = resolveSemanticField(ws, {
    slotKey: 'leadTime',
    preferredRole: transactions?.role,
    candidates: ['lead_time', 'booking_lead_time', 'days_before_arrival', 'lead_days'],
    roleFilter: 'measure',
  });

  const losField = resolveSemanticField(ws, {
    slotKey: 'lengthOfStay',
    preferredRole: transactions?.role,
    candidates: ['nights', 'los', 'length_of_stay', 'stay_nights', 'room_nights'],
    roleFilter: 'measure',
  });

  const hasPnl = !!(
    pnl &&
    (gopField ||
      noiField ||
      ebitdaField ||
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
    roomsAvailable,
    roomsSold,
    roomRevenue,
    gopField,
    ebitdaField,
    noiField,
    operationFlows,
    cancelFlag,
    adrField,
    leadTimeField,
    losField,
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

function formatYoyDelta(current: number, prior: number | undefined): string | undefined {
  if (prior === undefined || !Number.isFinite(prior) || prior <= 0) return undefined;
  const pct = ((current - prior) / prior) * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}% YoY`;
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
  prior?: PnlTotals | null,
): KpiCardItem[] {
  const revYoy = prior ? formatYoyDelta(t.totalRevenue, prior.totalRevenue) : undefined;
  const items: KpiCardItem[] = [
    {
      id: 'revenue',
      label: 'Total Revenue',
      value: formatCurrencyCompact(t.totalRevenue, currency),
      ...(revYoy ? { delta: revYoy } : {}),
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
    const gopYoy = prior ? formatYoyDelta(t.gop, prior.gop) : undefined;
    const goppar = t.roomsAvailable > 0 ? t.gop / t.roomsAvailable : null;
    const revDiff = prior ? t.totalRevenue - prior.totalRevenue : 0;
    const flowThrough =
      prior && Math.abs(revDiff) > 1 ? ((t.gop - prior.gop) / revDiff) * 100 : null;
    const gopSubParts = [
      goppar !== null ? `GOPPAR ${formatCurrencyCompact(goppar, currency)}` : null,
      flowThrough !== null ? `Flow-through ${flowThrough.toFixed(0)}%` : null,
    ].filter(Boolean);
    items.push(
      {
        id: 'gop',
        label: 'GOP',
        value: formatCurrencyCompact(t.gop, currency),
        delta: gopYoy ? `${gopMargin.toFixed(1)}% · ${gopYoy}` : `${gopMargin.toFixed(1)}%`,
        sub: gopSubParts.length ? gopSubParts.join(' · ') : 'Gross Operating Profit & margin',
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
    const priorOcc =
      prior && prior.roomsAvailable > 0
        ? (prior.roomsSold / prior.roomsAvailable) * 100
        : undefined;
    const priorRevpar =
      prior && prior.roomsAvailable > 0 ? prior.revRooms / prior.roomsAvailable : undefined;
    const occDelta =
      priorOcc !== undefined
        ? `${occ - priorOcc >= 0 ? '+' : ''}${(occ - priorOcc).toFixed(1)} pp YoY`
        : undefined;
    const revparYoy = priorRevpar !== undefined ? formatYoyDelta(revpar, priorRevpar) : undefined;
    items.push(
      {
        id: 'occupancy',
        label: 'Occupancy',
        value: `${occ.toFixed(1)}%`,
        ...(occDelta ? { delta: occDelta } : {}),
        sub: `${Math.round(t.roomsSold).toLocaleString()} / ${Math.round(t.roomsAvailable).toLocaleString()} room-nights`,
        tone: occ >= config.occupancyGood ? 'ok' : occ < config.occupancyLow ? 'warn' : 'neutral',
        clickable: false,
      },
      {
        id: 'revpar',
        label: 'ADR · RevPAR',
        value: formatCurrencyCompact(adr, currency),
        delta: revparYoy
          ? `RevPAR ${formatCurrencyCompact(revpar, currency)} (${revparYoy})`
          : `RevPAR ${formatCurrencyCompact(revpar, currency)}`,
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

/** Sums of the fields the primary workflow has, plus slot-mapped fields under canonical aliases. */
function sums(roles: HotelsRoles, fields: readonly string[]) {
  const metrics = filterExistingMetrics(
    roles.primaryWf,
    fields.map((field) => ({ agg: 'sum' as const, field, alias: field })),
  );
  const addSlotAlias = (rf: ResolvedField | null, alias: string) => {
    if (
      rf &&
      rf.workflow.dto.id === roles.primaryWf?.dto.id &&
      !metrics.some((m) => m.alias === alias)
    ) {
      metrics.push({ agg: 'sum', field: rf.field, alias });
    }
  };
  addSlotAlias(roles.totalRevenue, 'total_revenue');
  addSlotAlias(roles.roomsAvailable, 'rooms_available');
  addSlotAlias(roles.roomsSold, 'rooms_sold');
  addSlotAlias(roles.roomRevenue, 'rev_rooms');
  addSlotAlias(roles.gopField, 'gop');
  addSlotAlias(roles.ebitdaField, 'ebitda');
  addSlotAlias(roles.noiField, 'net_operating_income');
  return metrics;
}

/** Shifts a bounded scope back by exactly 1 calendar year for YoY / STLY comparisons. */
export function yoyScope(scope: HotelsScope): HotelsScope | null {
  if (!scope.from || !scope.to) return null;
  const fromDate = new Date(scope.from);
  const toDate = new Date(scope.to);
  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) return null;
  fromDate.setUTCFullYear(fromDate.getUTCFullYear() - 1);
  toDate.setUTCFullYear(toDate.getUTCFullYear() - 1);
  return { ...scope, from: fromDate.toISOString(), to: toDate.toISOString() };
}

/** Same-period-last-year totals for YoY deltas on the KPI ribbon. */
export function yoySummaryQuery(roles: HotelsRoles, scope: HotelsScope): AnalyticsQuery | null {
  const prior = yoyScope(scope);
  return prior ? summaryQuery(roles, prior) : null;
}

/** Daily operational flows (arrivals, departures, new bookings, cancellations, no-shows) from `operations`. */
export function operationsQuery(roles: HotelsRoles, scope: HotelsScope): AnalyticsQuery | null {
  if (!roles.operations || !roles.operationFlows.length) return null;
  const flows = roles.operationFlows.filter((f) => f.workflow.dto.id === roles.operations!.dto.id);
  if (!flows.length) return null;
  const entity =
    scope.entity &&
    roles.entityField &&
    hasSafeField(roles.operations, roles.entityField.field, 'dimension')
      ? [{ field: roles.entityField.field, op: 'eq' as const, value: scope.entity }]
      : [];
  return {
    workflow: roles.operations.dto.id,
    ...time(scope),
    ...(entity.length ? { filters: entity } : {}),
    metrics: flows.map((f) => ({
      agg: f.field === 'guests_in_house' ? ('avg' as const) : ('sum' as const),
      field: f.field,
      alias: f.field,
    })),
  };
}

export function buildOperationsKpis(
  res: AnalyticsResult | undefined,
  roles: HotelsRoles,
): KpiCardItem[] {
  if (!res?.overall || !roles.operations) return [];
  const flows = roles.operationFlows.filter((f) => f.workflow.dto.id === roles.operations!.dto.id);
  const items: KpiCardItem[] = flows
    .map((f) => {
      const val = Number(res.overall?.[f.field] ?? 0);
      if (!Number.isFinite(val)) return null;
      const isAvg = f.field === 'guests_in_house';
      const isRisk = f.field === 'cancellations' || f.field === 'no_shows';
      return {
        id: `ops_${f.field}`,
        label: f.label,
        value: isAvg ? val.toFixed(1) : Math.round(val).toLocaleString(),
        sub: isAvg ? 'Daily average' : 'Total in range',
        tone: isRisk && val > 0 ? ('warn' as const) : ('neutral' as const),
        clickable: false,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const newBookings = Number(res.overall['new_bookings']);
  const cancellations = Number(res.overall['cancellations']);
  if (
    Number.isFinite(newBookings) &&
    Number.isFinite(cancellations) &&
    (newBookings > 0 || cancellations > 0)
  ) {
    const net = newBookings - cancellations;
    items.unshift({
      id: 'ops_net_pickup',
      label: 'Net booking pickup',
      value: `${net >= 0 ? '+' : ''}${Math.round(net).toLocaleString()}`,
      sub: `${Math.round(newBookings).toLocaleString()} new − ${Math.round(cancellations).toLocaleString()} canceled`,
      tone: net < 0 ? 'danger' : 'ok',
      clickable: false,
    });
  }
  return items;
}

export type PaceLookback = 7 | 14 | 30 | 90 | 365;

export interface PaceRequestPair {
  workflow: string;
  measure: string;
  dimension: string;
  from: string;
  to: string;
  currentAsOf: string;
  priorAsOf: string;
  lookbackDays: PaceLookback;
}

/** Returns the deduped bookings workflow eligible for `GET /api/v1/measures/asof` pace queries. */
export function paceWorkflow(roles: HotelsRoles): WorkspaceWorkflow | null {
  const wf = roles.transactions;
  return wf && wf.dataset.dedupe ? wf : null;
}

/** Builds current vs. prior `asOf` query parameters for booking pace / pickup. */
export function paceQueryParams(
  roles: HotelsRoles,
  scope: HotelsScope,
  lookbackDays: PaceLookback,
  nowMs = Date.now(),
): PaceRequestPair | null {
  const wf = paceWorkflow(roles);
  if (!wf) return null;
  const revField =
    roles.roomRevenue?.workflow.dto.id === wf.dto.id
      ? roles.roomRevenue.field
      : roles.totalRevenue?.workflow.dto.id === wf.dto.id
        ? roles.totalRevenue.field
        : '';
  const now = new Date(nowMs);
  const prior = new Date(nowMs - lookbackDays * 86_400_000);
  const fromDay = scope.from
    ? scope.from.slice(0, 10)
    : new Date(nowMs - 30 * 86_400_000).toISOString().slice(0, 10);
  const toDay = scope.to
    ? scope.to.slice(0, 10)
    : new Date(nowMs + 90 * 86_400_000).toISOString().slice(0, 10);
  // Clamp to fbmcp-c's 400-day limit on /api/v1/measures/asof
  const fromMs = Date.parse(`${fromDay}T00:00:00Z`);
  const toMs = Date.parse(`${toDay}T00:00:00Z`);
  const clampedTo =
    toMs - fromMs > 399 * 86_400_000
      ? new Date(fromMs + 399 * 86_400_000).toISOString().slice(0, 10)
      : toDay;
  const channelDim = roles.segmentDims.find((d) => d.workflow.dto.id === wf.dto.id)?.field ?? '';
  return {
    workflow: wf.dto.id,
    measure: revField,
    dimension: scope.entity && roles.entityField ? roles.entityField.field : channelDim,
    from: fromDay,
    to: clampedTo,
    currentAsOf: now.toISOString(),
    priorAsOf: prior.toISOString(),
    lookbackDays,
  };
}

export interface PaceChannelRow {
  channel: string;
  currentBookings: number;
  pickupBookings: number;
  currentRevenue: number;
  pickupRevenue: number;
}

export interface PaceSummary {
  currentBookings: number;
  priorBookings: number;
  pickupBookings: number;
  currentRevenue: number;
  priorRevenue: number;
  pickupRevenue: number;
  currentAdr: number | null;
  priorAdr: number | null;
  pickupAdr: number | null;
  hasRevenue: boolean;
  channelPickup: PaceChannelRow[];
  chart: ChartData | null;
}

/** Computes net pickup, pickup ADR, channel breakdown, and a 2-series pace chart from `measures/asof`. */
export function buildPaceSummary(
  current: MeasuresAsOf | null | undefined,
  prior: MeasuresAsOf | null | undefined,
  lookbackDays: PaceLookback,
  entityFilter?: string,
  hasRevenue = true,
): PaceSummary | null {
  if (!current && !prior) return null;
  const keep = (val: string) => !entityFilter || val === entityFilter;
  const byDay = new Map<string, { curN: number; priN: number; curRev: number; priRev: number }>();
  const byVal = new Map<string, { curN: number; priN: number; curRev: number; priRev: number }>();

  let currentBookings = 0;
  let currentRevenue = 0;
  for (const item of current?.items ?? []) {
    if (!item.day || !keep(item.value)) continue;
    const n = Number(item.n) || 0;
    const sum = Number(item.sum) || 0;
    currentBookings += n;
    currentRevenue += sum;
    const cur = byDay.get(item.day) ?? { curN: 0, priN: 0, curRev: 0, priRev: 0 };
    cur.curN += n;
    cur.curRev += sum;
    byDay.set(item.day, cur);
    if (item.value) {
      const v = byVal.get(item.value) ?? { curN: 0, priN: 0, curRev: 0, priRev: 0 };
      v.curN += n;
      v.curRev += sum;
      byVal.set(item.value, v);
    }
  }

  let priorBookings = 0;
  let priorRevenue = 0;
  for (const item of prior?.items ?? []) {
    if (!item.day || !keep(item.value)) continue;
    const n = Number(item.n) || 0;
    const sum = Number(item.sum) || 0;
    priorBookings += n;
    priorRevenue += sum;
    const cur = byDay.get(item.day) ?? { curN: 0, priN: 0, curRev: 0, priRev: 0 };
    cur.priN += n;
    cur.priRev += sum;
    byDay.set(item.day, cur);
    if (item.value) {
      const v = byVal.get(item.value) ?? { curN: 0, priN: 0, curRev: 0, priRev: 0 };
      v.priN += n;
      v.priRev += sum;
      byVal.set(item.value, v);
    }
  }

  const days = [...byDay.keys()].sort();
  const chart: ChartData | null = days.length
    ? {
        x: Float64Array.from(days.map((d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 1000))),
        bucketSeconds: 86_400,
        series: [
          {
            label: 'On the books (now)',
            colorToken: '--s1',
            counts: Float64Array.from(
              days.map((d) => (hasRevenue ? byDay.get(d)!.curRev : byDay.get(d)!.curN)),
            ),
          },
          {
            label: lookbackDays === 365 ? 'STLY (−365d)' : `As of −${lookbackDays}d`,
            colorToken: '--s2',
            counts: Float64Array.from(
              days.map((d) => (hasRevenue ? byDay.get(d)!.priRev : byDay.get(d)!.priN)),
            ),
          },
        ],
      }
    : null;

  const pickupBookings = currentBookings - priorBookings;
  const pickupRevenue = currentRevenue - priorRevenue;
  const currentAdr = hasRevenue && currentBookings > 0 ? currentRevenue / currentBookings : null;
  const priorAdr = hasRevenue && priorBookings > 0 ? priorRevenue / priorBookings : null;
  const pickupAdr = hasRevenue && pickupBookings > 0 ? pickupRevenue / pickupBookings : null;

  const channelPickup: PaceChannelRow[] = [...byVal.entries()]
    .map(([channel, v]) => ({
      channel,
      currentBookings: v.curN,
      pickupBookings: v.curN - v.priN,
      currentRevenue: v.curRev,
      pickupRevenue: v.curRev - v.priRev,
    }))
    .sort(
      (a, b) =>
        Math.abs(b.pickupRevenue || b.pickupBookings) -
        Math.abs(a.pickupRevenue || a.pickupBookings),
    )
    .slice(0, 8);

  return {
    currentBookings,
    priorBookings,
    pickupBookings,
    currentRevenue,
    priorRevenue,
    pickupRevenue,
    currentAdr,
    priorAdr,
    pickupAdr,
    hasRevenue,
    channelPickup,
    chart,
  };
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
    pageSize: ALL_ROWS,
  };
}

export type TrendMode = 'streams' | 'profit';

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

/** Profitability series (Total Revenue, GOP, EBITDA, NOI) for the P&L trend toggle. */
export function profitabilitySeries(roles: HotelsRoles): RevenueSeries[] {
  if (!roles.hasPnl || !roles.primaryWf) return [];
  const wfId = roles.primaryWf.dto.id;
  const out: RevenueSeries[] = [];
  const add = (rf: ResolvedField | null, fallbackLabel: string) => {
    if (rf && rf.workflow.dto.id === wfId && !out.some((x) => x.field === rf.field)) {
      out.push({ field: rf.field, alias: rf.field, label: rf.label || fallbackLabel });
    }
  };
  add(roles.totalRevenue, 'Total Revenue');
  add(roles.gopField, 'GOP');
  add(roles.ebitdaField, 'EBITDA');
  add(roles.noiField, 'NOI');
  return out;
}

export function trendQuery(
  roles: HotelsRoles,
  scope: HotelsScope,
  mode: TrendMode = 'streams',
): AnalyticsQuery | null {
  const series = mode === 'profit' ? profitabilitySeries(roles) : revenueSeries(roles);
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
    pageSize: ALL_ROWS,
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
  trevpar: number;
  gopMargin: number;
  goppar: number;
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
      const gop = r.values['gop'] ?? 0;
      return {
        entity: r.keys[0]!,
        occ: avail > 0 ? (sold / avail) * 100 : 0,
        adr: sold > 0 ? revRooms / sold : 0,
        revpar: avail > 0 ? revRooms / avail : 0,
        trevpar: avail > 0 ? revenue / avail : 0,
        gopMargin: revenue > 0 ? (gop / revenue) * 100 : 0,
        goppar: avail > 0 ? gop / avail : 0,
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

/* ── Executive Verdict & USALI Ratios ───────────────────────────────────────── */

export interface HotelsVerdict {
  tone: 'neutral' | 'ok' | 'warn' | 'danger';
  headline: string;
  sub: string;
}

/** Synthesizes a single executive sentence for the top of the Hotels dashboard. */
export function buildHotelsVerdict(
  t: PnlTotals,
  roles: HotelsRoles,
  config: HotelsConfig,
  opts: {
    entity?: string;
    prior?: PnlTotals | null;
    topRisk?: FacetRow | null;
    pace?: PaceSummary | null;
    topChange?: WhatChangedItem | null;
  } = {},
): HotelsVerdict {
  const scopeName = opts.entity || 'Portfolio';
  const cur = roles.currency;
  const hasOcc = t.roomsAvailable > 0;
  const occ = hasOcc ? (t.roomsSold / t.roomsAvailable) * 100 : 0;
  const revpar = hasOcc ? t.revRooms / t.roomsAvailable : 0;
  const gopMargin = t.totalRevenue > 0 ? (t.gop / t.totalRevenue) * 100 : 0;

  let tone: HotelsVerdict['tone'] = 'ok';
  if (
    (roles.hasPnl && (t.gop < 0 || t.noi < 0)) ||
    (opts.topRisk && opts.topRisk.value >= config.cancelRateDanger)
  ) {
    tone = 'danger';
  } else if (
    (roles.hasPnl && gopMargin < config.gopMarginGood) ||
    (hasOcc && occ < config.occupancyLow) ||
    (opts.topRisk && opts.topRisk.value >= config.cancelRateWarn) ||
    (opts.pace && opts.pace.pickupBookings < 0)
  ) {
    tone = 'warn';
  } else if (t.totalRevenue <= 0 && !hasOcc) {
    tone = 'neutral';
  }

  const parts: string[] = [];
  if (hasOcc) {
    const revparYoy =
      opts.prior && opts.prior.roomsAvailable > 0
        ? formatYoyDelta(revpar, opts.prior.revRooms / opts.prior.roomsAvailable)
        : undefined;
    parts.push(
      `${scopeName} RevPAR is ${formatCurrencyCompact(revpar, cur)}${revparYoy ? ` (${revparYoy})` : ''} at ${occ.toFixed(1)}% occupancy`,
    );
  } else if (t.totalRevenue > 0) {
    const revYoy = opts.prior ? formatYoyDelta(t.totalRevenue, opts.prior.totalRevenue) : undefined;
    parts.push(
      `${scopeName} revenue is ${formatCurrencyCompact(t.totalRevenue, cur)}${revYoy ? ` (${revYoy})` : ''}`,
    );
  } else {
    return {
      tone: 'neutral',
      headline: `No hospitality performance data in this slice for ${scopeName}.`,
      sub: 'Expand the date range or clear filters to inspect portfolio performance.',
    };
  }

  if (roles.hasPnl && t.totalRevenue > 0) {
    parts.push(`${gopMargin.toFixed(1)}% GOP margin (${formatCurrencyCompact(t.gop, cur)})`);
  }

  const watch: string[] = [];
  if (opts.topRisk && opts.topRisk.value >= config.cancelRateWarn) {
    watch.push(`Watch ${opts.topRisk.key} cancellations (${opts.topRisk.formatted})`);
  }
  if (opts.pace && opts.pace.pickupBookings !== 0) {
    const sign = opts.pace.pickupBookings > 0 ? '+' : '';
    const pickupStr = opts.pace.hasRevenue
      ? `${sign}${formatCurrencyCompact(opts.pace.pickupRevenue, cur)} (${sign}${opts.pace.pickupBookings.toLocaleString()} bookings)`
      : `${sign}${opts.pace.pickupBookings.toLocaleString()} bookings`;
    watch.push(`OTB pickup ${pickupStr}`);
  }
  if (opts.topChange) {
    watch.push(`Latest shift: ${opts.topChange.headline}`);
  }

  return {
    tone,
    headline: `${parts.join(' with ')}.`,
    sub: watch.length ? watch.join(' · ') : 'Operating within configured hospitality targets.',
  };
}

export interface UsaliRatio {
  label: string;
  value: string;
  note: string;
  tone?: 'ok' | 'warn' | 'danger' | 'neutral';
}

/** Computes USALI cost-structure ratios and per-available-room unit economics. */
export function buildUsaliRatios(
  t: PnlTotals,
  currency: string,
  prior?: PnlTotals | null,
): UsaliRatio[] {
  if (t.totalRevenue <= 0) return [];
  const pct = (v: number) => `${((v / t.totalRevenue) * 100).toFixed(1)}%`;
  const fixedAndMgmt = t.mgmtFee + t.fixedTaxes + t.fixedInsurance;
  const out: UsaliRatio[] = [
    {
      label: 'Dept. Expenses',
      value: pct(t.deptExpenses),
      note: formatCurrencyCompact(t.deptExpenses, currency),
    },
    {
      label: 'Undistributed',
      value: pct(t.undistributedExpenses),
      note: formatCurrencyCompact(t.undistributedExpenses, currency),
    },
    {
      label: 'Mgmt & Fixed',
      value: pct(fixedAndMgmt),
      note: formatCurrencyCompact(fixedAndMgmt, currency),
    },
    {
      label: 'FF&E Reserve',
      value: pct(t.ffeReserve),
      note: formatCurrencyCompact(t.ffeReserve, currency),
    },
  ];
  if (t.roomsAvailable > 0) {
    out.push(
      {
        label: 'TRevPAR',
        value: formatCurrencyCompact(t.totalRevenue / t.roomsAvailable, currency),
        note: 'Total rev / avail room',
      },
      {
        label: 'GOPPAR',
        value: formatCurrencyCompact(t.gop / t.roomsAvailable, currency),
        note: 'GOP / avail room',
      },
    );
  }
  if (prior && Math.abs(t.totalRevenue - prior.totalRevenue) > 1) {
    const ft = ((t.gop - prior.gop) / (t.totalRevenue - prior.totalRevenue)) * 100;
    out.push({
      label: 'GOP Flow-Through',
      value: `${ft.toFixed(1)}%`,
      note: 'ΔGOP / ΔRevenue YoY',
      tone: ft >= 50 ? 'ok' : ft < 25 ? 'warn' : 'neutral',
    });
  }
  return out;
}

/* ── Automated Change Detection (GET /api/v1/measures/changes) ──────────────── */

export interface WhatChangedItem {
  dimension: string;
  value: string;
  measure: string;
  headline: string;
  detail: string;
  direction: 'up' | 'down';
  tone: 'ok' | 'warn' | 'danger' | 'neutral';
  score: number;
}

const humanField = (f: string) =>
  f
    .replace(/^rev_/, 'revenue_')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

/** Shapes `GET /api/v1/measures/changes` into clickable executive shift alerts. */
export function buildWhatChanged(
  changes: MeasureChanges | null | undefined,
  roles: HotelsRoles,
  limit = 5,
): WhatChangedItem[] {
  if (!changes?.items?.length) return [];
  const isRiskMeasure = (m: string) => /cancel|no_show|expense|cost/i.test(m);
  const isMoneyMeasure = (m: string) => /rev|adr|rate|price|gop|noi|ebitda|profit|expense/i.test(m);

  return changes.items
    .map((item): WhatChangedItem | null => {
      const before = item.beforeMean !== null ? Number(item.beforeMean) : null;
      const after = item.afterMean !== null ? Number(item.afterMean) : null;
      const score = Number(item.score) || 0;
      if (
        before === null ||
        after === null ||
        !Number.isFinite(before) ||
        !Number.isFinite(after)
      ) {
        return null;
      }
      const diff = after - before;
      if (Math.abs(diff) < 1e-6) return null;
      const direction: 'up' | 'down' = diff >= 0 ? 'up' : 'down';
      const pct = Math.abs(before) > 1e-6 ? (diff / Math.abs(before)) * 100 : null;
      const arrow = direction === 'up' ? '↑' : '↓';
      const risk = isRiskMeasure(item.measure);
      const money = isMoneyMeasure(item.measure);
      const fmtVal = (v: number) =>
        money ? formatCurrencyCompact(v, roles.currency) : v.toFixed(v >= 10 ? 1 : 2);
      const tone: WhatChangedItem['tone'] = risk
        ? direction === 'up'
          ? 'danger'
          : 'ok'
        : direction === 'down'
          ? 'warn'
          : 'ok';
      const pctText = pct !== null ? ` ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%` : '';
      return {
        dimension: item.dimension,
        value: item.value,
        measure: item.measure,
        headline: `${item.value} · ${humanField(item.measure)} ${arrow}${pctText}`,
        detail: `${fmtVal(before)} → ${fmtVal(after)}`,
        direction,
        tone,
        score,
      };
    })
    .filter((x): x is WhatChangedItem => x !== null)
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
    .slice(0, limit);
}

/* ── Daily PMS Operations Flow & Forward Compression Radar ──────────────────── */

/** Daily time-series query for PMS operational flows (arrivals, departures, cancellations, etc.). */
export function operationsTrendQuery(
  roles: HotelsRoles,
  scope: HotelsScope,
): AnalyticsQuery | null {
  if (!roles.operations || !roles.operationFlows.length) return null;
  const flows = roles.operationFlows
    .filter((f) => f.workflow.dto.id === roles.operations!.dto.id && f.field !== 'guests_in_house')
    .slice(0, 4);
  if (!flows.length) return null;
  const entity =
    scope.entity &&
    roles.entityField &&
    hasSafeField(roles.operations, roles.entityField.field, 'dimension')
      ? [{ field: roles.entityField.field, op: 'eq' as const, value: scope.entity }]
      : [];
  return {
    workflow: roles.operations.dto.id,
    ...time(scope),
    ...(entity.length ? { filters: entity } : {}),
    groupBy: [{ field: '@time', bucket: 'day' }],
    metrics: flows.map((f) => ({ agg: 'sum' as const, field: f.field, alias: f.field })),
    sortBy: 'group0',
    desc: false,
    pageSize: ALL_ROWS,
  };
}

export function buildOperationsTrendChart(
  res: AnalyticsResult | null | undefined,
  roles: HotelsRoles,
): ChartData | null {
  if (!res?.rows.length || !roles.operations) return null;
  const flows = roles.operationFlows
    .filter((f) => f.workflow.dto.id === roles.operations!.dto.id && f.field !== 'guests_in_house')
    .slice(0, 4);
  if (!flows.length) return null;
  const sorted = [...res.rows]
    .filter((r) => !!r.keys[0])
    .sort((a, b) => (a.keys[0] ?? '').localeCompare(b.keys[0] ?? ''));
  if (!sorted.length) return null;
  const tokens = ['--s1', '--s2', '--s3', '--s4'];
  return {
    x: Float64Array.from(
      sorted.map((r) => {
        const k = r.keys[0]!;
        const iso = k.includes('T') ? k : `${k}T00:00:00Z`;
        return Math.floor(Date.parse(iso) / 1000);
      }),
    ),
    bucketSeconds: 86_400,
    series: flows.map((f, idx) => ({
      label: f.label,
      colorToken: tokens[idx % tokens.length],
      counts: Float64Array.from(sorted.map((r) => Number(r.values[f.field] ?? 0))),
    })),
  };
}

export interface CompressionDay {
  day: string;
  occ: number;
  adr: number | null;
  roomsSold: number;
  roomsAvailable: number;
  status: 'compressed' | 'healthy' | 'soft';
}

export interface CompressionSummary {
  days: CompressionDay[];
  /** The days are of more than one year. */
  years: boolean;
  compressedCount: number;
  softCount: number;
  avgOcc: number;
}

/** Daily occupancy query for the Compression & Soft-Date Radar. */
export function compressionQuery(roles: HotelsRoles, scope: HotelsScope): AnalyticsQuery | null {
  const wf = roles.operations ?? roles.primaryWf;
  if (!wf) return null;
  const avail =
    roles.roomsAvailable?.workflow.dto.id === wf.dto.id
      ? roles.roomsAvailable.field
      : hasSafeField(wf, 'rooms_available', 'measure')
        ? 'rooms_available'
        : null;
  const sold =
    roles.roomsSold?.workflow.dto.id === wf.dto.id
      ? roles.roomsSold.field
      : hasSafeField(wf, 'rooms_sold', 'measure')
        ? 'rooms_sold'
        : null;
  if (!avail || !sold) return null;
  const rev =
    roles.roomRevenue?.workflow.dto.id === wf.dto.id
      ? roles.roomRevenue.field
      : hasSafeField(wf, 'room_revenue', 'measure')
        ? 'room_revenue'
        : hasSafeField(wf, 'rev_rooms', 'measure')
          ? 'rev_rooms'
          : null;
  const entity =
    scope.entity && roles.entityField && hasSafeField(wf, roles.entityField.field, 'dimension')
      ? [{ field: roles.entityField.field, op: 'eq' as const, value: scope.entity }]
      : [];
  const metrics: QueryMetric[] = [
    { agg: 'sum', field: avail, alias: 'avail' },
    { agg: 'sum', field: sold, alias: 'sold' },
    ...(rev ? [{ agg: 'sum' as const, field: rev, alias: 'rev' }] : []),
  ];
  return {
    workflow: wf.dto.id,
    ...time(scope),
    ...(entity.length ? { filters: entity } : {}),
    groupBy: [{ field: '@time', bucket: 'day' }],
    metrics,
    sortBy: 'group0',
    desc: false,
    pageSize: ALL_ROWS,
  };
}

export function buildCompressionSummary(
  res: AnalyticsResult | null | undefined,
  config: HotelsConfig = DEFAULT_HOTELS_CONFIG,
): CompressionSummary | null {
  if (!res?.rows.length) return null;
  const days: CompressionDay[] = [];
  let totalSold = 0;
  let totalAvail = 0;
  for (const r of res.rows) {
    const day = r.keys[0]?.slice(0, 10);
    const avail = r.values['avail'] ?? 0;
    const sold = r.values['sold'] ?? 0;
    if (!day || avail <= 0) continue;
    const occ = (sold / avail) * 100;
    const rev = r.values['rev'];
    const adr = rev !== undefined && sold > 0 ? rev / sold : null;
    totalSold += sold;
    totalAvail += avail;
    const status: CompressionDay['status'] =
      occ >= config.compressionHigh
        ? 'compressed'
        : occ < config.compressionLow
          ? 'soft'
          : 'healthy';
    days.push({ day, occ, adr, roomsSold: sold, roomsAvailable: avail, status });
  }
  if (!days.length) return null;
  days.sort((a, b) => a.day.localeCompare(b.day));
  return {
    days,
    years: days[0]!.day.slice(0, 4) !== days.at(-1)!.day.slice(0, 4),
    compressedCount: days.filter((d) => d.status === 'compressed').length,
    softCount: days.filter((d) => d.status === 'soft').length,
    avgOcc: totalAvail > 0 ? (totalSold / totalAvail) * 100 : 0,
  };
}

/* ── 2D Commercial & Risk Matrix (GridChart) ────────────────────────────────── */

export interface MatrixPreset {
  id: string;
  label: string;
  workflow: string;
  rowDim: ResolvedField;
  colDim: ResolvedField;
  metric: QueryMetric;
  kind: 'money' | 'pct' | 'count';
}

/** Discovers meaningful 2D analytical matrices from the workspace's resolved dimensions. */
export function availableMatrixPresets(roles: HotelsRoles): MatrixPreset[] {
  const out: MatrixPreset[] = [];
  // 1. Segment × Segment (e.g. Market Segment × Distribution Channel)
  if (roles.segmentDims.length >= 2) {
    const [d1, d2] = roles.segmentDims;
    if (d1.workflow.dto.id === d2.workflow.dto.id) {
      const rev = segmentRevenueField(roles, d1);
      out.push({
        id: 'segment_x_channel',
        label: `${d1.label} × ${d2.label}`,
        workflow: d1.workflow.dto.id,
        rowDim: d1,
        colDim: d2,
        metric: revenueMetric(rev),
        kind: rev ? 'money' : 'count',
      });
    }
  }
  // 2. Cancellation Risk Matrix (e.g. Lead-Time × Deposit Type, or Lead-Time × Channel)
  if (roles.cancelFlag) {
    const cWf = roles.cancelFlag.workflow.dto.id;
    const rDims = roles.riskDims.filter((d) => d.workflow.dto.id === cWf);
    const sDims = roles.segmentDims.filter((d) => d.workflow.dto.id === cWf);
    const d1 = rDims[0];
    const d2 = rDims[1] ?? sDims.find((d) => d.field !== d1?.field);
    if (d1 && d2) {
      out.push({
        id: 'cancel_matrix',
        label: `Cancel % · ${d1.label} × ${d2.label}`,
        workflow: cWf,
        rowDim: d1,
        colDim: d2,
        metric: { agg: 'avg', field: roles.cancelFlag.field, alias: 'val' },
        kind: 'pct',
      });
    }
  }
  // 3. Property × Primary Segment (multi-property)
  if (roles.entityField && roles.segmentDims.length >= 1) {
    const seg = roles.segmentDims[0];
    if (hasSafeField(seg.workflow, roles.entityField.field, 'dimension')) {
      const rev = segmentRevenueField(roles, seg);
      out.push({
        id: 'entity_x_segment',
        label: `${roles.entityField.label} × ${seg.label}`,
        workflow: seg.workflow.dto.id,
        rowDim: roles.entityField,
        colDim: seg,
        metric: revenueMetric(rev),
        kind: rev ? 'money' : 'count',
      });
    }
  }
  return out;
}

export function matrixQuery(
  roles: HotelsRoles,
  scope: HotelsScope,
  preset: MatrixPreset | null,
): AnalyticsQuery | null {
  if (!preset) return null;
  const alias = preset.metric.alias;
  return {
    workflow: preset.workflow,
    ...time(scope),
    filters: [...entityFilters(roles, scope), ...scope.filters],
    groupBy: [{ field: preset.rowDim.field }, { field: preset.colDim.field }],
    metrics: [preset.metric],
    sortBy: alias,
    desc: true,
    pageSize: ALL_ROWS,
  };
}

/** Shapes a 2D `POST /api/v1/query` result into `GridData` for `<app-grid-chart>`. */
export function buildMatrixGrid(
  res: AnalyticsResult | null | undefined,
  preset: MatrixPreset | null,
): GridData | null {
  if (!res?.rows.length || !preset) return null;
  const alias = preset.metric.alias;
  const rowTotals = new Map<string, number>();
  const colTotals = new Map<string, number>();
  const cellVal = new Map<string, number>();
  const cellN = new Map<string, number>();

  for (const r of res.rows) {
    const rk = r.keys[0] ?? '(other)';
    const ck = r.keys[1] ?? '(other)';
    const raw = r.values[alias];
    if (raw === undefined) continue;
    const val = preset.kind === 'pct' ? raw * 100 : raw;
    rowTotals.set(rk, (rowTotals.get(rk) ?? 0) + r.count);
    colTotals.set(ck, (colTotals.get(ck) ?? 0) + r.count);
    cellVal.set(`${rk}\0${ck}`, val);
    cellN.set(`${rk}\0${ck}`, r.count);
  }

  const allRows = [...rowTotals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const allCols = [...colTotals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const rows = allRows.slice(0, 8);
  const cols = allCols.slice(0, 8);
  if (!rows.length || !cols.length) return null;

  const overallRaw = res.overall[alias];
  const overall =
    overallRaw !== undefined ? (preset.kind === 'pct' ? overallRaw * 100 : overallRaw) : null;

  return {
    rowLabel: preset.rowDim.label,
    colLabel: preset.colDim.label,
    rows,
    cols,
    values: rows.map((rk) => cols.map((ck) => cellVal.get(`${rk}\0${ck}`) ?? null)),
    n: rows.map((rk) => cols.map((ck) => cellN.get(`${rk}\0${ck}`) ?? null)),
    overall,
    leftOut: Math.max(0, allRows.length - rows.length) + Math.max(0, allCols.length - cols.length),
  };
}

/* ── Rate & Stay Dispersion (Leakage Detector via measures/distribution + query) ─ */

export interface DispersionMeasure {
  id: string;
  label: string;
  field: string;
  workflow: string;
  kind: 'money' | 'days';
}

export function availableDispersionMeasures(roles: HotelsRoles): DispersionMeasure[] {
  const out: DispersionMeasure[] = [];
  if (roles.adrField) {
    out.push({
      id: 'adr',
      label: 'ADR spread',
      field: roles.adrField.field,
      workflow: roles.adrField.workflow.dto.id,
      kind: 'money',
    });
  } else if (
    roles.totalRevenue &&
    roles.transactions &&
    roles.totalRevenue.workflow.dto.id === roles.transactions.dto.id
  ) {
    out.push({
      id: 'rev',
      label: 'Booking value spread',
      field: roles.totalRevenue.field,
      workflow: roles.totalRevenue.workflow.dto.id,
      kind: 'money',
    });
  }
  if (roles.leadTimeField) {
    out.push({
      id: 'lead_time',
      label: 'Lead time (days)',
      field: roles.leadTimeField.field,
      workflow: roles.leadTimeField.workflow.dto.id,
      kind: 'days',
    });
  }
  if (roles.losField) {
    out.push({
      id: 'los',
      label: 'Length of stay',
      field: roles.losField.field,
      workflow: roles.losField.workflow.dto.id,
      kind: 'days',
    });
  }
  return out;
}

export function dispersionGroupQuery(
  roles: HotelsRoles,
  scope: HotelsScope,
  measure: DispersionMeasure | null,
  dim: ResolvedField | null,
): AnalyticsQuery | null {
  if (!measure || !dim || dim.workflow.dto.id !== measure.workflow) return null;
  return {
    workflow: measure.workflow,
    ...time(scope),
    filters: [...entityFilters(roles, scope), ...scope.filters],
    groupBy: [{ field: dim.field }],
    metrics: [
      { agg: 'min', field: measure.field, alias: 'min' },
      { agg: 'avg', field: measure.field, alias: 'avg' },
      { agg: 'p50', field: measure.field, alias: 'p50' },
      { agg: 'p90', field: measure.field, alias: 'p90' },
      { agg: 'max', field: measure.field, alias: 'max' },
    ],
    sortBy: 'p50',
    desc: true,
    pageSize: 12,
  };
}

export interface DispersionGroupRow {
  key: string;
  count: number;
  min: number;
  avg: number;
  p50: number;
  p90: number;
  max: number;
}

export interface DispersionSummary {
  overall: {
    n: number;
    p10: number | null;
    p25: number | null;
    p50: number | null;
    p75: number | null;
    p90: number | null;
    mean: number | null;
  } | null;
  groups: DispersionGroupRow[];
}

export function buildDispersionSummary(
  dist: MeasureDistribution | null | undefined,
  grouped: AnalyticsResult | null | undefined,
): DispersionSummary | null {
  const num = (v: number | string | null | undefined) =>
    v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;

  const overall =
    dist && Number(dist.n) > 0
      ? {
          n: Number(dist.n),
          p10: num(dist.p10),
          p25: num(dist.p25),
          p50: num(dist.p50),
          p75: num(dist.p75),
          p90: num(dist.p90),
          mean: num(dist.mean),
        }
      : null;

  const groups: DispersionGroupRow[] = (grouped?.rows ?? [])
    .filter((r) => !!r.keys[0])
    .map((r) => ({
      key: r.keys[0]!,
      count: r.count,
      min: r.values['min'] ?? 0,
      avg: r.values['avg'] ?? 0,
      p50: r.values['p50'] ?? 0,
      p90: r.values['p90'] ?? 0,
      max: r.values['max'] ?? 0,
    }));

  if (!overall && !groups.length) return null;
  return { overall, groups };
}
