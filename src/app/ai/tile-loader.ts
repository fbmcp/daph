// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getRowSeries } from '../api/generated/functions';
import { TileSpec } from '../api/generated/models';
import { ChartData } from '../charts/time-chart';
import { DataService } from '../core/data';
import {
  categoryRanking,
  categoryTrendChart,
  iso,
  previousRange,
  Range,
  RankRow,
  resolveRange,
  terminalRanking,
  TotalView,
  totalView,
} from './tile-data';

/** What one tile draws, read from fbmcp-c with the user's own token. */
export type TileView =
  | { kind: 'total'; range: Range; total: TotalView }
  /** Series over time. `measure` names attribute values ("avg latency"); counts of matches have none. */
  | { kind: 'chart'; range: Range; chart: ChartData; measure?: string }
  | { kind: 'rank'; range: Range; rows: RankRow[]; compared: boolean };

/**
 * Reads the data of a tile spec. The model only chose the spec; every number here comes from fbmcp-c's
 * aggregate endpoints (the same ones the classic graphs use, through the same cache).
 */
@Injectable({ providedIn: 'root' })
export class TileLoader {
  private readonly data = inject(DataService);
  private readonly api = inject(Api);

  async load(spec: TileSpec, now = Math.floor(Date.now() / 1000)): Promise<TileView> {
    const range = resolveRange(spec, now);
    const limit = Number(spec.limit ?? 10);
    const scope = {
      Workflow: spec.workflow ?? undefined,
      Terminal: spec.terminal ?? undefined,
    };
    const span = (r: Range) => ({ From: iso(r.from), To: iso(r.to) });
    const compared = spec.compare === 'previousPeriod';

    switch (spec.kind) {
      case 'total': {
        const [rows, before] = await Promise.all([
          this.data.totals({ ...scope, ...span(range), By: 'day', PageSize: 1000 }),
          compared
            ? this.data.totals({
                ...scope,
                ...span(previousRange(range)),
                By: 'day',
                PageSize: 1000,
              })
            : Promise.resolve(null),
        ]);
        return { kind: 'total', range, total: totalView(rows, before, range) };
      }
      case 'terminals': {
        const [rows, before] = await Promise.all([
          this.data.totals({ ...scope, ...span(range), By: 'terminal', PageSize: 1000 }),
          compared
            ? this.data.totals({
                ...scope,
                ...span(previousRange(range)),
                By: 'terminal',
                PageSize: 1000,
              })
            : Promise.resolve(null),
        ]);
        return { kind: 'rank', range, rows: terminalRanking(rows, before, limit), compared };
      }
      case 'categories': {
        const rows = await this.data.categories({
          Workflow: scope.Workflow,
          Name: spec.category ?? undefined,
          ...span(range),
          Max: limit,
        });
        return { kind: 'rank', range, rows: categoryRanking(rows, limit), compared: false };
      }
      case 'categoryTrend': {
        const rows = await this.data.categoryTotals({
          Workflow: scope.Workflow,
          Name: spec.category ?? undefined,
          ...span(range),
          MaxSeries: limit,
          By: 'day',
        });
        return { kind: 'chart', range, chart: categoryTrendChart(rows, range) };
      }
      case 'timeline': {
        const by = spec.by ?? undefined;
        const h = await this.data.histogram({
          ...scope,
          ...span(range),
          Text: spec.text ?? undefined,
          By: by,
          MaxSeries: by ? limit : undefined,
          Buckets: 60,
        });
        const chart: ChartData = {
          x: h.x,
          bucketSeconds: h.bucketSeconds,
          series: h.series.map((s) => ({
            label: s.key ?? (by ? 'Other' : 'Matches'),
            counts: s.counts,
            other: by !== undefined && s.key === null,
          })),
        };
        return { kind: 'chart', range, chart };
      }
      case 'attribute': {
        const agg = spec.agg ?? 'avg';
        const s = await this.api.invoke(getRowSeries, {
          ...scope,
          ...span(range),
          Text: spec.text ?? undefined,
          Attr: spec.attr ?? undefined,
          Buckets: 60,
        });
        const start = Date.parse(s.start) / 1000;
        const width = Number(s.bucketSeconds);
        const values = s[agg];
        // Buckets without a value are NaN: gaps in a line, empty cells in a heatmap.
        const measure = `${agg} ${spec.attr}`;
        const chart: ChartData = {
          x: Float64Array.from(values, (_, i) => start + i * width),
          bucketSeconds: width,
          series: values.some((v) => v !== null && v !== '')
            ? [
                {
                  label: measure,
                  counts: Float64Array.from(values, (v) =>
                    v === null || v === '' ? NaN : Number(v),
                  ),
                },
              ]
            : [],
        };
        return { kind: 'chart', range, chart, measure };
      }
    }
  }
}
