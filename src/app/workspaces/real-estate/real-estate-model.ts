// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { QueryResponseDto } from '../../api/generated/models';
import type { GridData } from '../../charts/grid-chart';
import type { ChartData } from '../../charts/time-chart';
import { personalFields } from '../../core/dataset';
import { KpiCardItem } from '../shared/kpi-ribbon';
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
  res: QueryResponseDto | null | undefined,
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
            mode === 'median' ? Number(r.values['p50'] ?? 0) : Number(r.values['n'] ?? r.count ?? 0),
          ),
        ),
      },
    ],
  };
}

export function buildValuationGrid(
  res: QueryResponseDto | null | undefined,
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
      v: val !== null && val !== undefined && Number.isFinite(Number(val)) ? Math.round(Number(val)) : null,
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
