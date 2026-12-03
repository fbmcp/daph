// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  getCategoryTotals,
  GetCategoryTotals$Params,
  getRow,
  getRowAttrs,
  GetRowAttrs$Params,
  getRowHistogram,
  GetRowHistogram$Params,
  getRowSeries,
  GetRowSeries$Params,
  getSummaryTotals,
  GetSummaryTotals$Params,
  listCategoryTotals,
  ListCategoryTotals$Params,
  listWorkflows,
  searchRows,
  SearchRows$Params,
} from '../api/generated/functions';
import {
  CategorySeriesDto,
  CategoryTotalDto,
  PageOfOfRowDto,
  RowDto,
  RowHistogramDto,
  RowSeriesDto,
  SummaryTotalDto,
  WorkflowDto,
} from '../api/generated/models';

/** A histogram with its numbers as typed arrays, ready for the chart. */
export interface Histogram {
  /** Bucket starts, epoch seconds. */
  x: Float64Array;
  bucketSeconds: number;
  total: number;
  series: { key: string | null; total: number; counts: Float64Array }[];
}

/** A numeric attribute of the rows in a range: how many numeric values it has, and their span. */
export interface RowAttr {
  attr: string;
  count: number;
  min: number;
  max: number;
}

/** A numeric field per bucket; null where a bucket has no value. */
export interface Series {
  x: Float64Array;
  bucketSeconds: number;
  total: number;
  counts: Float64Array;
  min: (number | null)[];
  max: (number | null)[];
  avg: (number | null)[];
}

/**
 * Read access to fbmcp-c for the graphs. Aggregates are cached by their exact request: histogram
 * bucket edges come from a fixed ladder aligned to the epoch, so panning back and forth hits the cache.
 */
@Injectable({ providedIn: 'root' })
export class DataService {
  private readonly api = inject(Api);
  private readonly cache = new Map<string, Promise<unknown>>();
  private static readonly MaxCached = 64;

  /** Bumped when cached aggregates may be stale (new data arrived); views that read it reload. */
  readonly version = signal(0);

  /** Forget cached aggregates, so the next read asks fbmcp-c again. */
  invalidate(): void {
    this.cache.clear();
    this.version.update((v) => v + 1);
  }

  workflows(): Promise<WorkflowDto[]> {
    return this.cached('workflows', () =>
      this.api.invoke(listWorkflows, { PageSize: 500 }).then((p) => p.items),
    );
  }

  totals(params: GetSummaryTotals$Params): Promise<SummaryTotalDto[]> {
    return this.cached('totals:' + JSON.stringify(params), () =>
      this.api.invoke(getSummaryTotals, params),
    );
  }

  histogram(params: GetRowHistogram$Params): Promise<Histogram> {
    return this.cached('hist:' + JSON.stringify(params), () =>
      this.api.invoke(getRowHistogram, params).then(toHistogram),
    );
  }

  series(params: GetRowSeries$Params): Promise<Series> {
    return this.cached('series:' + JSON.stringify(params), () =>
      this.api.invoke(getRowSeries, params).then(toSeries),
    );
  }

  attrs(params: GetRowAttrs$Params): Promise<RowAttr[]> {
    return this.cached('attrs:' + JSON.stringify(params), () =>
      this.api.invoke(getRowAttrs, params).then((list) =>
        list.map((a) => ({
          attr: a.attr,
          count: Number(a.count),
          min: Number(a.min),
          max: Number(a.max),
        })),
      ),
    );
  }

  /** The top category values of a range, most matches first. */
  categories(params: ListCategoryTotals$Params): Promise<CategoryTotalDto[]> {
    return this.cached('cats:' + JSON.stringify(params), () =>
      this.api.invoke(listCategoryTotals, params),
    );
  }

  /** Category matches per value and UTC day: the top series, and one null-value row per day for the rest. */
  categoryTotals(params: GetCategoryTotals$Params): Promise<CategorySeriesDto[]> {
    return this.cached('catTotals:' + JSON.stringify(params), () =>
      this.api.invoke(getCategoryTotals, params),
    );
  }

  rows(params: SearchRows$Params): Promise<PageOfOfRowDto> {
    return this.api.invoke(searchRows, params);
  }

  row(id: number | string): Promise<RowDto> {
    return this.api.invoke(getRow, { id: Number(id) });
  }

  private cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit) {
      // Most recently used goes last, so the oldest is evicted first.
      this.cache.delete(key);
      this.cache.set(key, hit);
      return hit as Promise<T>;
    }
    const p = load();
    this.cache.set(key, p);
    p.catch(() => this.cache.delete(key));
    if (this.cache.size > DataService.MaxCached) {
      this.cache.delete(this.cache.keys().next().value!);
    }
    return p;
  }
}

function toHistogram(h: RowHistogramDto): Histogram {
  const n = Number(h.buckets);
  const width = Number(h.bucketSeconds);
  const start = Date.parse(h.start) / 1000;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = start + i * width;
  return {
    x,
    bucketSeconds: width,
    total: Number(h.total),
    series: h.series.map((s) => ({
      key: s.key,
      total: Number(s.total),
      counts: Float64Array.from(s.counts, Number),
    })),
  };
}

function toSeries(s: RowSeriesDto): Series {
  const n = Number(s.buckets);
  const width = Number(s.bucketSeconds);
  const start = Date.parse(s.start) / 1000;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = start + i * width;
  const nums = (a: (number | string | null)[]) => a.map((v) => (v === null ? null : Number(v)));
  return {
    x,
    bucketSeconds: width,
    total: Number(s.total),
    counts: Float64Array.from(s.counts, Number),
    min: nums(s.min),
    max: nums(s.max),
    avg: nums(s.avg),
  };
}
