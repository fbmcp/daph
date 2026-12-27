// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own shape of an analytical query and its answer, and the mapping to and from fbmcp-c's DTOs.

import type { QueryFilterDto, QueryRequestDto, QueryResponseDto } from '../api/generated/models';

/** One condition on a field: one value, one of several, or a number range. */
export interface QueryFilter {
  field: string;
  op: 'eq' | 'in' | 'range';
  value?: string;
  values?: string[];
  min?: number;
  max?: number;
  workflow?: string;
}

/** `auto` lets fbmcp-c pick the bucket from the range. */
export type TimeBucket = 'auto' | 'hour' | 'day' | 'week' | 'month';

export interface QueryMetric {
  agg: 'sum' | 'avg' | 'count' | 'min' | 'max' | 'first' | 'last' | 'p50' | 'p90';
  /** Absent for a count. */
  field?: string;
  alias: string;
}

export interface AnalyticsQuery {
  workflow: string;
  /** Several workflows at once; `workflow` is then one of them. */
  workflows?: string[];
  /** UTC ISO times; the query takes both or neither. */
  from?: string;
  to?: string;
  /** The bucket of `@time`; sent only with a range. */
  timeBucket?: TimeBucket;
  filters?: QueryFilter[];
  /** `workflow` names the dataset of a field that is not the queried one's. */
  groupBy?: { field: string; bucket?: TimeBucket; workflow?: string }[];
  metrics: QueryMetric[];
  sortBy?: string;
  desc?: boolean;
  /** How many groups to read at most, however many pages that takes. */
  pageSize?: number;
}

export interface AnalyticsRow {
  keys: (string | null)[];
  count: number;
  /** A metric without a value is absent. */
  values: Record<string, number>;
}

export interface AnalyticsResult {
  rows: AnalyticsRow[];
  overall: Record<string, number>;
  totalRows: number;
  /** How many groups there are, also those that `rows` leaves out. */
  totalGroups: number;
}

/** Converts filters into `POST /api/v1/query` filters, with the entity as the first one. */
export function toQueryFilters(
  filters: readonly QueryFilter[],
  entity?: string,
  entityField = '@source',
): QueryFilterDto[] {
  const out: QueryFilterDto[] = [];
  if (entity) out.push({ field: entityField, op: 'eq', value: entity });
  for (const f of filters) {
    const workflow = f.workflow ? { workflow: f.workflow } : {};
    if (f.op === 'range') {
      out.push({
        field: f.field,
        op: 'range',
        min: f.min ?? null,
        max: f.max ?? null,
        ...workflow,
      });
    } else if (f.op === 'in' && f.values?.length) {
      out.push({ field: f.field, op: 'in', values: [...f.values], ...workflow });
    } else if (f.value !== undefined) {
      out.push({ field: f.field, op: 'eq', value: f.value, ...workflow });
    }
  }
  return out;
}

export function toQueryRequest(q: AnalyticsQuery): QueryRequestDto {
  return {
    workflow: q.workflow,
    ...(q.workflows ? { workflows: q.workflows } : {}),
    ...(q.from && q.to
      ? { time: { from: q.from, to: q.to, ...(q.timeBucket ? { bucket: q.timeBucket } : {}) } }
      : {}),
    ...(q.filters ? { filters: toQueryFilters(q.filters) } : {}),
    ...(q.groupBy ? { groupBy: q.groupBy } : {}),
    metrics: q.metrics.map((m) => ({ agg: m.agg, field: m.field ?? null, alias: m.alias })),
    ...(q.sortBy ? { sortBy: q.sortBy } : {}),
    ...(q.desc === undefined ? {} : { desc: q.desc }),
    ...(q.pageSize ? { pageSize: q.pageSize } : {}),
  };
}

function numbers(values: Record<string, number | string | null> | undefined) {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(values ?? {})) if (v !== null) out[k] = Number(v);
  return out;
}

export function toAnalyticsResult(r: QueryResponseDto): AnalyticsResult {
  return {
    rows: r.rows.map((row) => ({
      keys: [...row.keys],
      count: Number(row.count),
      values: numbers(row.values),
    })),
    overall: numbers(r.overall),
    totalRows: Number(r.totalRows),
    totalGroups: Number(r.totalGroups),
  };
}
