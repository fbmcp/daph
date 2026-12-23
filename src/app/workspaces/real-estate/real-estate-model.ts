// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { AnalyticsQuery, AnalyticsResult, QueryFilter } from '../../data/query';
import type { GridData } from '../../charts/grid-chart';
import type { ChartData } from '../../charts/time-chart';
import { personalFields } from '../../core/dataset';
import type { FacetRow } from '../../ui/widgets/facet-panel';
import { KpiCardItem } from '../../ui/widgets/kpi-ribbon';
import {
  listSlot,
  stringSlot,
  workflowByRole,
  WorkspaceDef,
  WorkspaceWorkflow,
} from '../shared/workspace-resolver';

export interface RealEstateRoles {
  sales?: WorkspaceWorkflow;
  priceField: string;
  priceBandField: string;
  propertyTypeField: string;
  tenureField: string;
  newBuildField: string;
  categoryField: string;
  geography: string[];
  currency: string;
  piiCount: number;
}

/** How many values each read asks for. */
export interface RealEstateConfig {
  countyLimit: number;
  geoLimit: number;
  bandLimit: number;
  compLimit: number;
  trendLimit: number;
  gridLimit: number;
}

export const DEFAULT_REAL_ESTATE_CONFIG: RealEstateConfig = {
  countyLimit: 120,
  geoLimit: 30,
  bandLimit: 20,
  compLimit: 20,
  trendLimit: 120,
  gridLimit: 50,
};

export function resolveRealEstateRoles(ws: WorkspaceDef): RealEstateRoles {
  const sales = workflowByRole(ws, 'sales') ?? ws.workflows[0];
  const piiCount = personalFields(ws.workflows.map((w) => w.dataset)).size;
  return {
    sales,
    priceField: stringSlot(sales, 'price', 'price') ?? 'price',
    priceBandField: stringSlot(sales, 'priceBand', 'price_band') ?? 'price_band',
    propertyTypeField:
      stringSlot(sales, 'propertyType', 'property_type_name') ?? 'property_type_name',
    tenureField: stringSlot(sales, 'tenure', 'tenure_name') ?? 'tenure_name',
    newBuildField: stringSlot(sales, 'newBuild', 'new_build_label') ?? 'new_build_label',
    categoryField: stringSlot(sales, 'category', 'ppd_category') ?? 'ppd_category',
    geography: listSlot(sales, 'geography', ['county', 'district', 'town', 'postcode']),
    currency: ws.currency ?? 'GBP',
    piiCount,
  };
}

const INT = new Intl.NumberFormat();

export function currencySymbol(currency = 'GBP'): string {
  return currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : currency === 'USD' ? '$' : currency;
}

export function formatPropertyMoney(v: number, currency = 'GBP'): string {
  const sym =
    currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : currency === 'USD' ? '$' : `${currency} `;
  const abs = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (abs >= 1_000_000_000) return `${sign}${sym}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(0)}k`;
  return `${sign}${sym}${abs.toFixed(0)}`;
}

export function buildRealEstateKpis(opts: {
  overall?: Record<string, number | string | null | undefined>;
  totalRows: number | null;
  currency: string;
}): KpiCardItem[] {
  const n = (k: string) => {
    const v = opts.overall?.[k];
    const num = v !== null && v !== undefined ? Number(v) : null;
    return num !== null && Number.isFinite(num) ? num : null;
  };
  const median = n('p50');
  const avg = n('avg');
  const sum = n('sum');
  const p90 = n('p90');
  const c = opts.currency;

  return [
    {
      id: 'median',
      label: 'Median Sale Price',
      value: median !== null ? formatPropertyMoney(median, c) : '—',
      sub: '50th percentile market price',
      tone: 'ok',
      clickable: false,
    },
    {
      id: 'avg',
      label: 'Average Sale Price',
      value: avg !== null ? formatPropertyMoney(avg, c) : '—',
      sub: 'Mean completed transaction',
      tone: 'neutral',
      clickable: false,
    },
    {
      id: 'value',
      label: 'Total Market Value',
      value: sum !== null ? formatPropertyMoney(sum, c) : '—',
      sub: 'Aggregate value transacted',
      tone: 'neutral',
      clickable: false,
    },
    {
      id: 'volume',
      label: 'Sales Volume',
      value: opts.totalRows !== null ? INT.format(opts.totalRows) : '—',
      sub: 'Completed property sales',
      tone: 'neutral',
      clickable: false,
    },
    {
      id: 'p90',
      label: 'Top Decile (p90)',
      value: p90 !== null ? formatPropertyMoney(p90, c) : '—',
      sub: '90th percentile luxury threshold',
      tone: 'neutral',
      clickable: false,
    },
  ];
}

export function buildRealEstateTrend(
  res: AnalyticsResult | null | undefined,
  mode: 'volume' | 'median',
): ChartData | null {
  if (!res?.rows.length) return null;
  const sorted = [...res.rows]
    .filter((r) => !!r.keys[0] && Number.isFinite(Date.parse(r.keys[0]!)))
    .sort((a, b) => Date.parse(a.keys[0]!) - Date.parse(b.keys[0]!));
  if (!sorted.length) return null;

  return {
    x: Float64Array.from(sorted.map((r) => Math.floor(Date.parse(r.keys[0]!) / 1000))),
    bucketSeconds: 30 * 86_400,
    series: [
      {
        label: mode === 'median' ? 'Median Price' : 'Sales Volume',
        colorToken: mode === 'median' ? '--s6' : '--s1',
        counts: Float64Array.from(
          sorted.map((r) =>
            mode === 'median'
              ? Number(r.values['p50'] ?? 0)
              : Number(r.values['n'] ?? r.count ?? 0),
          ),
        ),
      },
    ],
  };
}

export function buildValuationGrid(
  res: AnalyticsResult | null | undefined,
  rowLabel: string,
  colLabel: string,
): GridData | null {
  if (!res?.rows.length) return null;
  const rowSet = new Set<string>();
  const colSet = new Set<string>();
  const map = new Map<string, { v: number | null; n: number }>();

  for (const r of res.rows) {
    const rk = r.keys[0] ?? 'Other';
    const ck = r.keys[1] ?? 'Unknown';
    rowSet.add(rk);
    colSet.add(ck);
    const val = r.values['p50'];
    map.set(`${rk}\0${ck}`, {
      v:
        val !== null && val !== undefined && Number.isFinite(Number(val))
          ? Math.round(Number(val))
          : null,
      n: Number(r.count ?? 0),
    });
  }

  const rows = [...rowSet].sort((a, b) => a.localeCompare(b));
  const cols = [...colSet].sort((a, b) => a.localeCompare(b));
  const overallRaw = res.overall?.['p50'];
  const overall =
    overallRaw !== null && overallRaw !== undefined && Number.isFinite(Number(overallRaw))
      ? Math.round(Number(overallRaw))
      : null;

  return {
    rowLabel,
    colLabel,
    rows,
    cols,
    values: rows.map((r) => cols.map((c) => map.get(`${r}\0${c}`)?.v ?? null)),
    n: rows.map((r) => cols.map((c) => map.get(`${r}\0${c}`)?.n ?? null)),
    overall,
  };
}

/** The range and the conditions every read shares. */
export interface RealEstateScope {
  from?: string;
  to?: string;
  filters: QueryFilter[];
}

export type RealEstateUrl = { entity?: string; filters: readonly QueryFilter[] };

const GEO_LABELS: Record<string, string> = {
  county: 'County',
  district: 'District',
  town: 'Town',
  postcode: 'Postcode',
};

export const primaryGeo = (roles: RealEstateRoles) => roles.geography[0] ?? 'county';

/** One tab per geographic level, named by the dataset's own label for the field. */
export const geoTabs = (roles: RealEstateRoles) =>
  roles.geography.map((f) => ({
    field: f,
    label: roles.sales?.dataset.fieldMeta[f]?.label ?? GEO_LABELS[f] ?? f,
  }));

export const compTabs = (roles: RealEstateRoles) => [
  { field: roles.propertyTypeField, label: 'Type' },
  { field: roles.tenureField, label: 'Tenure' },
  { field: roles.newBuildField, label: 'Build' },
  { field: roles.categoryField, label: 'Category' },
];

/** The URL's filters, with its entity as a condition on the first geography level. */
export function activeFilters(roles: RealEstateRoles, url: RealEstateUrl): QueryFilter[] {
  const base = [...url.filters];
  if (url.entity) base.unshift({ field: primaryGeo(roles), op: 'eq', value: url.entity });
  return base;
}

/** A breakdown by `field` ignores the conditions on that field, so its other values stay pickable. */
function without(scope: RealEstateScope, field: string): RealEstateScope {
  return { ...scope, filters: scope.filters.filter((f) => f.field !== field) };
}

export function countiesQuery(
  roles: RealEstateRoles,
  config: RealEstateConfig,
): AnalyticsQuery | null {
  const workflow = roles.sales?.dto.id;
  if (!workflow) return null;
  return {
    workflow,
    groupBy: [{ field: primaryGeo(roles) }],
    metrics: [{ agg: 'count', alias: 'n' }],
    sortBy: 'n',
    desc: true,
    pageSize: config.countyLimit,
  };
}

export function summaryQuery(
  roles: RealEstateRoles,
  scope: RealEstateScope,
): AnalyticsQuery | null {
  const workflow = roles.sales?.dto.id;
  if (!workflow) return null;
  const field = roles.priceField;
  return {
    workflow,
    ...scope,
    metrics: [
      { agg: 'p50', field, alias: 'p50' },
      { agg: 'avg', field, alias: 'avg' },
      { agg: 'sum', field, alias: 'sum' },
      { agg: 'p90', field, alias: 'p90' },
      { agg: 'count', alias: 'n' },
    ],
  };
}

export function trendQuery(
  roles: RealEstateRoles,
  scope: RealEstateScope,
  config: RealEstateConfig,
): AnalyticsQuery | null {
  const workflow = roles.sales?.dto.id;
  if (!workflow) return null;
  return {
    workflow,
    ...scope,
    timeBucket: 'month',
    groupBy: [{ field: '@time', bucket: 'month' }],
    metrics: [
      { agg: 'count', alias: 'n' },
      { agg: 'p50', field: roles.priceField, alias: 'p50' },
    ],
    sortBy: 'group0',
    desc: false,
    pageSize: config.trendLimit,
  };
}

export function geoQuery(
  roles: RealEstateRoles,
  scope: RealEstateScope,
  field: string,
  metric: 'n' | 'p50',
  config: RealEstateConfig,
): AnalyticsQuery | null {
  const workflow = roles.sales?.dto.id;
  if (!workflow) return null;
  return {
    workflow,
    ...without(scope, field),
    groupBy: [{ field }],
    metrics: [
      { agg: 'count', alias: 'n' },
      { agg: 'p50', field: roles.priceField, alias: 'p50' },
    ],
    sortBy: metric,
    desc: true,
    pageSize: config.geoLimit,
  };
}

export function priceBandQuery(
  roles: RealEstateRoles,
  scope: RealEstateScope,
  config: RealEstateConfig,
): AnalyticsQuery | null {
  const workflow = roles.sales?.dto.id;
  if (!workflow) return null;
  return {
    workflow,
    ...without(scope, roles.priceBandField),
    groupBy: [{ field: roles.priceBandField }],
    metrics: [{ agg: 'count', alias: 'n' }],
    pageSize: config.bandLimit,
  };
}

export function valuationQuery(
  roles: RealEstateRoles,
  scope: RealEstateScope,
  config: RealEstateConfig,
): AnalyticsQuery | null {
  const workflow = roles.sales?.dto.id;
  if (!workflow) return null;
  return {
    workflow,
    ...scope,
    groupBy: [{ field: roles.propertyTypeField }, { field: roles.tenureField }],
    metrics: [{ agg: 'p50', field: roles.priceField, alias: 'p50' }],
    pageSize: config.gridLimit,
  };
}

export function compQuery(
  roles: RealEstateRoles,
  scope: RealEstateScope,
  field: string,
  config: RealEstateConfig,
): AnalyticsQuery | null {
  const workflow = roles.sales?.dto.id;
  if (!workflow) return null;
  return {
    workflow,
    ...without(scope, field),
    groupBy: [{ field }],
    metrics: [
      { agg: 'p50', field: roles.priceField, alias: 'p50' },
      { agg: 'count', alias: 'n' },
    ],
    sortBy: 'p50',
    desc: true,
    pageSize: config.compLimit,
  };
}

const picked = (filters: readonly QueryFilter[], field: string) =>
  filters.filter((f) => f.field === field).map((f) => f.value ?? '');

export function geoRows(
  res: AnalyticsResult | null | undefined,
  roles: RealEstateRoles,
  field: string,
  metric: 'n' | 'p50',
  url: RealEstateUrl,
): FacetRow[] {
  const active = new Set([
    ...(field === primaryGeo(roles) && url.entity ? [url.entity] : []),
    ...picked(url.filters, field),
  ]);
  return (res?.rows ?? []).map((r) => {
    const key = r.keys[0] ?? '(unknown)';
    const n = r.values['n'] ?? r.count ?? 0;
    const p50 = r.values['p50'] ?? 0;
    const money = formatPropertyMoney(p50, roles.currency);
    return {
      key,
      value: metric === 'p50' ? p50 : n,
      formatted: metric === 'p50' ? money : INT.format(n),
      badge: metric === 'p50' ? INT.format(n) : money,
      active: active.has(key),
    };
  });
}

/** The price bands in the dataset's order. */
export function priceBandRows(
  res: AnalyticsResult | null | undefined,
  roles: RealEstateRoles,
  url: RealEstateUrl,
): FacetRow[] {
  const field = roles.priceBandField;
  const rank = new Map((roles.sales?.dataset.order[field] ?? []).map((v, i) => [v, i]));
  const active = new Set(picked(url.filters, field));
  return [...(res?.rows ?? [])]
    .sort((a, b) => (rank.get(a.keys[0] ?? '') ?? 99) - (rank.get(b.keys[0] ?? '') ?? 99))
    .map((r) => {
      const key = r.keys[0] ?? 'Other';
      const n = r.values['n'] ?? r.count ?? 0;
      return { key, value: n, formatted: INT.format(n), active: active.has(key) };
    });
}

export function compRows(
  res: AnalyticsResult | null | undefined,
  roles: RealEstateRoles,
  field: string,
  url: RealEstateUrl,
): FacetRow[] {
  const active = new Set(picked(url.filters, field));
  return (res?.rows ?? []).map((r) => {
    const key = r.keys[0] ?? 'Unknown';
    const p50 = r.values['p50'] ?? 0;
    const n = r.values['n'] ?? r.count ?? 0;
    return {
      key,
      value: p50,
      formatted: formatPropertyMoney(p50, roles.currency),
      badge: INT.format(n),
      active: active.has(key),
    };
  });
}

/** The conditions the records table can apply. */
export function ledgerAttrs(
  roles: RealEstateRoles,
  url: RealEstateUrl,
): Record<string, string> | undefined {
  const map: Record<string, string> = {};
  if (url.entity) map[primaryGeo(roles)] = url.entity;
  for (const f of url.filters) {
    if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) map[f.field] = f.value;
  }
  return Object.keys(map).length ? map : undefined;
}
