// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type {
  QueryFilterDto,
  QueryGroupByDto,
  QueryRequestDto,
  QueryResponseDto,
} from '../api/generated/models';
import { fieldLabel, formatFieldValue, formatShare } from '../charts/format';
import type { GridData } from '../charts/grid-chart';
import type { ChartData } from '../charts/time-chart';
import type { FieldMeta } from '../core/dataset';
import { Plan, planBreakdown } from '../drill/scan-budget';

const VALID_OPS = new Set(['eq', 'neq', 'in', 'contains', 'range', 'isNull', 'notNull']);

/** Serializes active filter chips for URL query param (`flt`). */
export function encodeQueryFilters(filters: readonly QueryFilterDto[]): string | undefined {
  if (!filters.length) return undefined;
  return JSON.stringify(filters);
}

/** Parses `flt` URL param back into validated filter chips. */
export function decodeQueryFilters(raw: string | undefined): QueryFilterDto[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (f): f is QueryFilterDto =>
        !!f &&
        typeof f === 'object' &&
        typeof f.field === 'string' &&
        f.field.length > 0 &&
        typeof f.op === 'string' &&
        VALID_OPS.has(f.op),
    );
  } catch {
    return [];
  }
}

/** Encodes or parses dimension selector keys (`dim` or `wf:dim`). */
export function parseDimKey(
  key: string | undefined,
  primaryWorkflow: string,
): QueryGroupByDto | null {
  if (!key) return null;
  if (key === '@time') return { field: '@time', bucket: 'auto' };
  if (key === '@source') return { field: '@source' };
  const colon = key.indexOf(':');
  if (colon > 0) {
    const wf = key.slice(0, colon);
    const field = key.slice(colon + 1);
    return wf === primaryWorkflow ? { field } : { field, workflow: wf };
  }
  return { field: key };
}

/** Formats a dimension chip key cleanly. */
export function dimKeyOf(field: string, workflow?: string): string {
  return workflow ? `${workflow}:${field}` : field;
}

/** Builds the multi-dimensional `QueryRequestDto` from Explore workbench state. */
export function buildQueryRequest(opts: {
  workflow: string;
  workflows?: readonly string[];
  untimed: boolean;
  fromIso?: string;
  toIso?: string;
  terminal?: string;
  filters: readonly QueryFilterDto[];
  dim1?: string;
  dim2?: string;
  metricField?: string;
  agg: string;
  page?: number;
  pageSize?: number;
}): QueryRequestDto {
  const filters: QueryFilterDto[] = [...opts.filters];
  if (
    opts.terminal &&
    !filters.some((f) => f.field === '@source' && f.op === 'eq' && !f.workflow)
  ) {
    filters.unshift({ field: '@source', op: 'eq', value: opts.terminal });
  }
  const groupBy: QueryGroupByDto[] = [];
  const g1 = parseDimKey(opts.dim1, opts.workflow);
  if (g1) groupBy.push(g1);
  const g2 = parseDimKey(opts.dim2, opts.workflow);
  if (g2 && g2.field !== g1?.field) groupBy.push(g2);

  const effAgg = opts.metricField ? opts.agg || 'avg' : 'count';
  const alias = opts.metricField ? `${opts.metricField}_${effAgg}` : 'count';

  return {
    workflow: opts.workflow,
    ...(opts.workflows && opts.workflows.length > 1 ? { workflows: [...opts.workflows] } : {}),
    ...(!opts.untimed && opts.fromIso && opts.toIso
      ? { time: { from: opts.fromIso, to: opts.toIso, bucket: 'auto' } }
      : {}),
    ...(filters.length ? { filters } : {}),
    ...(groupBy.length ? { groupBy } : {}),
    metrics: [
      {
        agg: effAgg,
        field: opts.metricField || null,
        alias,
      },
      ...(opts.metricField ? [{ agg: 'count', field: null, alias: 'rows' }] : []),
    ],
    sortBy: g1?.field === '@time' && groupBy.length === 1 ? 'group0' : alias,
    desc: g1?.field === '@time' && groupBy.length === 1 ? false : true,
    page: opts.page ?? 1,
    pageSize: opts.pageSize ?? 50,
  };
}

/** Produces 1–2 concise actionable insights from a `QueryResponseDto`. */
export function deriveInsights(
  res: QueryResponseDto | undefined,
  fieldMeta: Record<string, FieldMeta>,
  metricField?: string,
  agg = 'count',
): string[] {
  if (!res || !Number(res.totalRows)) return [];
  const metricCol = res.metricColumns[0];
  if (!metricCol) return [];
  const meta = metricField ? fieldMeta[metricField] : undefined;
  const label = metricField ? fieldLabel(metricField, fieldMeta) : 'Rows';
  const fmtVal = (v: number) =>
    metricField ? formatFieldValue(v, meta) : Math.round(v).toLocaleString();

  if (res.groupColumns.length === 0 || res.rows.length === 0) {
    const overall = Number(res.overall[metricCol]);
    if (!Number.isFinite(overall)) return [];
    return [
      `${Math.round(Number(res.totalRows)).toLocaleString()} matching rows · ${label} (${agg}): ${fmtVal(overall)}`,
    ];
  }

  const rows = res.rows
    .map((r) => ({
      key: r.keys.map((k) => k ?? '(empty)').join(' · '),
      val: r.values[metricCol] == null ? null : Number(r.values[metricCol]),
      count: Number(r.count),
    }))
    .filter(
      (r): r is { key: string; val: number; count: number } =>
        r.val !== null && Number.isFinite(r.val),
    );

  if (!rows.length) return [];

  const insights: string[] = [];
  const additive = agg === 'count' || agg === 'sum';
  const sorted = [...rows].sort((a, b) => b.val - a.val);
  const top = sorted[0];
  const low = sorted[sorted.length - 1];

  if (additive) {
    const total = Number(res.overall[metricCol]);
    const share = Number.isFinite(total) && total > 0 ? top.val / total : null;
    const shareStr = share !== null ? ` (${formatShare(share)} of total)` : '';
    insights.push(`Highest ${label.toLowerCase()} in "${top.key}": ${fmtVal(top.val)}${shareStr}.`);
  } else {
    insights.push(
      `Highest ${label.toLowerCase()} in "${top.key}" (${fmtVal(top.val)}) vs lowest in "${low.key}" (${fmtVal(low.val)}).`,
    );
  }

  const totalGroups = Number(res.totalGroups);
  if (totalGroups > 1 && rows.length >= 3 && additive) {
    const topTwo = sorted.slice(0, 2).reduce((acc, r) => acc + r.val, 0);
    const total = Number(res.overall[metricCol]);
    if (Number.isFinite(total) && total > 0) {
      const share2 = topTwo / total;
      if (share2 >= 0.7) {
        insights.push(
          `Concentration: the top 2 of ${totalGroups} groups account for ${formatShare(share2)} of ${label.toLowerCase()}.`,
        );
      }
    }
  }
  return insights;
}

/** Converts a 1D `@time` `QueryResponseDto` into `TimeChart`'s `ChartData`. */
export function toQueryTimeChart(
  res: QueryResponseDto,
  metricCol: string,
  metricLabel: string,
): ChartData | null {
  if (res.groupColumns[0] !== '@time' || !res.rows.length) return null;
  const pts: { t: number; v: number }[] = [];
  for (const r of res.rows) {
    const rawKey = r.keys[0];
    if (!rawKey) continue;
    const ms = rawKey.length === 7 ? Date.parse(`${rawKey}-01T00:00:00Z`) : Date.parse(rawKey);
    const v = r.values[metricCol] == null ? NaN : Number(r.values[metricCol]);
    if (!Number.isNaN(ms)) pts.push({ t: Math.floor(ms / 1000), v });
  }
  if (!pts.length) return null;
  pts.sort((a, b) => a.t - b.t);
  let bucketSeconds = 86400;
  if (pts.length >= 2) {
    const diffs = [];
    for (let i = 1; i < pts.length; i++) {
      const d = pts[i].t - pts[i - 1].t;
      if (d > 0) diffs.push(d);
    }
    if (diffs.length) bucketSeconds = Math.min(...diffs);
  }
  return {
    x: Float64Array.from(pts.map((p) => p.t)),
    bucketSeconds,
    series: [
      {
        label: metricLabel,
        counts: Float64Array.from(pts.map((p) => p.v)),
      },
    ],
  };
}

/** Converts a 2D `QueryResponseDto` into `GridData` for `<app-grid-chart>`. */
export function toQueryGrid(
  res: QueryResponseDto,
  metricCol: string,
  rowLabel: string,
  colLabel: string,
): GridData | null {
  if (res.groupColumns.length < 2 || !res.rows.length) return null;
  const rowTotals = new Map<string, number>();
  const colTotals = new Map<string, number>();
  const cellMap = new Map<string, { v: number | null; n: number }>();

  for (const r of res.rows) {
    const rk = r.keys[0] ?? '(empty)';
    const ck = r.keys[1] ?? '(empty)';
    const val = r.values[metricCol] == null ? null : Number(r.values[metricCol]);
    const cnt = Number(r.count);
    rowTotals.set(rk, (rowTotals.get(rk) ?? 0) + cnt);
    colTotals.set(ck, (colTotals.get(ck) ?? 0) + cnt);
    cellMap.set(`${rk}\u0000${ck}`, { v: val, n: cnt });
  }

  const rows = [...rowTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map((x) => x[0]);
  const cols = [...colTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map((x) => x[0]);
  const values: (number | null)[][] = [];
  const n: (number | null)[][] = [];
  for (const rk of rows) {
    const vr: (number | null)[] = [];
    const nr: (number | null)[] = [];
    for (const ck of cols) {
      const cell = cellMap.get(`${rk}\u0000${ck}`);
      vr.push(cell ? cell.v : null);
      nr.push(cell ? cell.n : null);
    }
    values.push(vr);
    n.push(nr);
  }
  const overallRaw = res.overall[metricCol];
  return {
    rowLabel,
    colLabel,
    rows,
    cols,
    values,
    n,
    overall: overallRaw == null ? null : Number(overallRaw),
    leftOut: Math.max(0, rowTotals.size - rows.length) + Math.max(0, colTotals.size - cols.length),
  };
}

/**
 * Decides whether the slicer's query may run on fbmcp-c (drill/scan-budget.ts). Untimed datasets
 * (records, snapshots) are small tables and always allowed; timed workflows only fire a segment
 * scan when narrowed to 7 days or one source.
 */
export function workbenchBudget(opts: {
  untimed: boolean;
  workflows: number;
  fromIso?: string;
  toIso?: string;
  terminal?: string;
  filters: number;
  dim1?: string;
  dim2?: string;
}): Plan {
  if (opts.untimed) return { ok: true, engine: 'query-rollup' };
  const fromMs = opts.fromIso ? Date.parse(opts.fromIso) : NaN;
  const toMs = opts.toIso ? Date.parse(opts.toIso) : NaN;
  const rangeSeconds =
    Number.isFinite(fromMs) && Number.isFinite(toMs) && toMs > fromMs
      ? (toMs - fromMs) / 1000
      : 30 * 86_400;
  // Grouping by @time or two dimensions forces a segment scan on fbmcp-c, not a rollup.
  const second = !!opts.dim2 || opts.dim1 === '@time';
  return planBreakdown({
    workflows: opts.workflows,
    rangeSeconds,
    source: !!opts.terminal,
    filters: opts.filters,
    lens: 'dimension',
    second,
  });
}
