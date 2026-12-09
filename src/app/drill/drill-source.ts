// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { GridData } from '../charts/grid-chart';
import type { DataService } from '../core/data';
import { buildQueryRequest, toQueryGrid } from '../graphs/query-model';
import type { Engine, Plan } from './scan-budget';
import { planBreakdown } from './scan-budget';
import type { LensKind } from './lens';

export interface MatrixQueryOpts {
  workflow: string;
  workflows: readonly string[];
  untimed: boolean;
  fromIso?: string;
  toIso?: string;
  rangeSeconds: number;
  terminal?: string;
  filtersCount: number;
  dim1: string;
  dim2: string;
  rowLabel: string;
  colLabel: string;
  metricField?: string;
  agg?: string;
}

export type MatrixResult =
  | { ok: true; engine: Engine; grid: GridData | null; totalRows: number }
  | { ok: false; reason: string };

/**
 * Pure endpoint chooser for any breakdown or 2D matrix query. Untimed datasets (records, snapshots)
 * always use the query rollup path; timed workflows go through `planBreakdown` so wide scans are
 * refused before any HTTP request is sent.
 */
export function chooseDrillEndpoint(opts: {
  untimed: boolean;
  workflows: number;
  rangeSeconds: number;
  source: boolean;
  filters: number;
  lens: LensKind;
  second: boolean;
}): Plan {
  if (opts.untimed) return { ok: true, engine: 'query-rollup' };
  return planBreakdown({
    workflows: opts.workflows,
    rangeSeconds: opts.rangeSeconds,
    source: opts.source,
    filters: opts.filters,
    lens: opts.lens,
    second: opts.second,
  });
}

/**
 * Runs a 2D "then by" matrix query through the scan budget, returning uniform `GridData` or the
 * budget refusal reason without hitting `POST /api/v1/query` when the scope is too wide.
 */
export async function loadDrillMatrix(
  data: DataService,
  opts: MatrixQueryOpts,
): Promise<MatrixResult> {
  const plan = chooseDrillEndpoint({
    untimed: opts.untimed,
    workflows: opts.workflows.length || (opts.workflow ? 1 : 0),
    rangeSeconds: opts.rangeSeconds,
    source: !!opts.terminal,
    filters: opts.filtersCount,
    lens: 'dimension',
    second: true,
  });
  if (!plan.ok) return plan;

  const req = buildQueryRequest({
    workflow: opts.workflow,
    workflows: opts.workflows,
    untimed: opts.untimed,
    fromIso: opts.fromIso,
    toIso: opts.toIso,
    terminal: opts.terminal,
    filters: [],
    dim1: opts.dim1,
    dim2: opts.dim2,
    metricField: opts.metricField,
    agg: opts.agg ?? (opts.metricField ? 'avg' : 'count'),
    page: 1,
    pageSize: 200,
  });
  const res = await data.queryAnalytics(req);
  const col = res.metricColumns[0];
  return {
    ok: true,
    engine: plan.engine,
    grid: toQueryGrid(res, col, opts.rowLabel, opts.colLabel),
    totalRows: Number(res.totalRows ?? 0),
  };
}
