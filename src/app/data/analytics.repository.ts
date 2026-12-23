// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  getCategoryTotals,
  GetCategoryTotals$Params,
  getMeasureDistribution,
  joinMeasures,
  GetMeasureDistribution$Params,
  getRowHistogram,
  GetRowHistogram$Params,
  getOverview,
  GetOverview$Params,
  getSummaryTotals,
  GetSummaryTotals$Params,
  listCategoryTotals,
  ListCategoryTotals$Params,
  listMeasureChanges,
  ListMeasureChanges$Params,
  listMeasuresAsOf,
  ListMeasuresAsOf$Params,
  listMeasureTotals,
  ListMeasureTotals$Params,
  queryAnalytics,
} from '../api/generated/functions';
import { Histogram, toHistogram } from './histogram';
import { DayTotal, WorkflowOverview } from './overview';
import { AnalyticsQuery, AnalyticsResult, toAnalyticsResult, toQueryRequest } from './query';
import { RequestCache } from './request-cache';
import { mergeTotals } from './totals';
import type {
  JoinDto,
  PageOfOfCategoryTotalDto,
  PageOfOfMeasureTotalDto,
  OverviewDto,
} from '../api/generated/models';
import type {
  CategorySeries,
  CategoryTotalPage,
  Join,
  JoinRequest,
  MeasureChanges,
  MeasureDistribution,
  MeasuresAsOf,
  MeasureTotalPage,
  QueryRequest,
  QueryResponse,
  SummaryTotal,
} from './models/analytics';
import type { Overview } from './models/rules';

/** Aggregates of the datasets: overview, summaries, histograms, measures, joins, categories and queries. */
@Injectable({ providedIn: 'root' })
export class AnalyticsRepository {
  private readonly api = inject(Api);
  private readonly cache = inject(RequestCache);

  /** Every workflow's Overview numbers (or one's) in one request. */
  overview(params: GetOverview$Params): Promise<Overview> {
    return this.cache.read('overview:' + JSON.stringify(params), () =>
      this.api.invoke(getOverview, params),
    );
  }

  totals(params: GetSummaryTotals$Params): Promise<SummaryTotal[]> {
    return this.cache.read('totals:' + JSON.stringify(params), () =>
      this.api.invoke(getSummaryTotals, params),
    );
  }

  /**
   * Summary totals of the picked workflows (none: all of them). fbmcp-c's summaries filter by one workflow, so
   * several are asked one at a time and added up per group (`mergeTotals`).
   */
  totalsOf(
    params: Omit<GetSummaryTotals$Params, 'Workflow'>,
    workflows: readonly string[],
  ): Promise<SummaryTotal[]> {
    if (workflows.length <= 1) return this.totals({ ...params, Workflow: workflows[0] });
    return Promise.all(workflows.map((w) => this.totals({ ...params, Workflow: w }))).then(
      mergeTotals,
    );
  }

  histogram(params: GetRowHistogram$Params): Promise<Histogram> {
    return this.cache.read('hist:' + JSON.stringify(params), () =>
      this.api.invoke(getRowHistogram, params).then(toHistogram),
    );
  }

  /**
   * One histogram per workflow, from one request split by workflow (fbmcp-c allows 200 series then). A workflow
   * without events gets an empty one, so every workflow asked for has an entry.
   */
  async workflowHistograms(
    params: Omit<GetRowHistogram$Params, 'By' | 'MaxSeries' | 'Workflow'>,
    workflows: readonly string[],
  ): Promise<{ label: string; histogram: Histogram }[]> {
    const h = await this.histogram({ ...params, By: 'workflow', MaxSeries: 200 });
    return workflows.map((label) => {
      const s = h.series.find((x) => x.key === label);
      return {
        label,
        histogram: {
          x: h.x,
          bucketSeconds: h.bucketSeconds,
          total: s?.total ?? 0,
          series: s ? [s] : [],
        },
      };
    });
  }

  /** One page of a dataset measure per value of one dimension. */
  measures(params: ListMeasureTotals$Params): Promise<MeasureTotalPage> {
    return this.cache.read('measures:' + JSON.stringify(params), () =>
      this.api.invoke(listMeasureTotals, params),
    );
  }

  /** The spread of a measure over the rows of one dimension value. */
  measureDistribution(params: GetMeasureDistribution$Params): Promise<MeasureDistribution> {
    return this.cache.read('measure-dist:' + JSON.stringify(params), () =>
      this.api.invoke(getMeasureDistribution, params),
    );
  }

  /** A dedupe workflow's measure per UTC day as it stood at an earlier time (booking pace). */
  measuresAsOf(params: ListMeasuresAsOf$Params): Promise<MeasuresAsOf> {
    return this.cache.read('measures-asof:' + JSON.stringify(params), () =>
      this.api.invoke(listMeasuresAsOf, params),
    );
  }

  /** Automatically scored shifts in measure means between the latest two exports of a workflow. */
  measureChanges(params: ListMeasureChanges$Params): Promise<MeasureChanges> {
    return this.cache.read('measure-changes:' + JSON.stringify(params), () =>
      this.api.invoke(listMeasureChanges, params),
    );
  }

  /**
   * Linked workflows side by side by subject: one row per subject, one value
   * per column. Reads every page, up to `maxPages` of 500 subjects.
   */
  async join(body: JoinRequest, maxPages = 20): Promise<Join> {
    const first = await this.cache.read('join:' + JSON.stringify(body), () =>
      this.api.invoke(joinMeasures, { body: { ...body, page: 1, pageSize: 500 } }),
    );
    const pages = Math.min(maxPages, Math.ceil(Number(first.total) / 500));
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, pages - 1) }, (_, i) =>
        this.cache.read('join:' + JSON.stringify(body) + ':' + (i + 2), () =>
          this.api.invoke(joinMeasures, { body: { ...body, page: i + 2, pageSize: 500 } }),
        ),
      ),
    );
    return { ...first, items: [first, ...rest].flatMap((p) => p.items) };
  }

  /**
   * The groups of a join, without its rows: the stats of each numeric column per
   * value of the dimension column `groupBy`, and over every subject.
   */
  joinGroups(body: JoinRequest): Promise<Join> {
    return this.cache.read('join-groups:' + JSON.stringify(body), () =>
      this.api.invoke(joinMeasures, { body: { ...body, page: 1, pageSize: 1 } }),
    );
  }

  /** One page of a range's category values, most matches first, with how many there are in all. */
  categories(params: ListCategoryTotals$Params): Promise<CategoryTotalPage> {
    return this.cache.read('cats:' + JSON.stringify(params), () =>
      this.api.invoke(listCategoryTotals, params),
    );
  }

  /** Category matches per value and UTC day: the chosen values, or the top ones. Nothing is folded into "Other". */
  categoryTotals(params: GetCategoryTotals$Params): Promise<CategorySeries[]> {
    return this.cache.read('catTotals:' + JSON.stringify(params), () =>
      this.api.invoke(getCategoryTotals, params),
    );
  }

  /** Unified multi-dimensional analytical query (rollup fast path or FC2 column-pruned scan). */
  queryAnalytics(body: QueryRequest): Promise<QueryResponse> {
    return this.cache.read('query:' + JSON.stringify(body), () =>
      this.api.invoke(queryAnalytics, { body }),
    );
  }

  /** An analytical query in the portal's own types. */
  query(query: AnalyticsQuery): Promise<AnalyticsResult> {
    return this.queryAnalytics(toQueryRequest(query)).then(toAnalyticsResult);
  }

  /** The Overview of the 24 hours before `at` (ISO), in the portal's own types. */
  async workflowOverviews(at: string): Promise<WorkflowOverview[]> {
    const overview = await this.overview({ at });
    return overview.workflows.map((w) => ({
      workflow: w.workflow,
      last24h: Number(w.last24h),
      days: w.days.map((d) => ({ day: d.day, matched: Number(d.matched) })),
      terminals24h: w.terminals24h.map((t) => ({ terminal: t.terminal, count: Number(t.count) })),
      terminalBaseline: w.terminalBaseline.map((t) => ({
        terminal: t.terminal,
        count: Number(t.count),
      })),
    }));
  }

  /** Summary totals by day, split by workflow and, with `byTerminal`, by terminal. */
  async dayTotals(params: {
    from?: string;
    to?: string;
    terminal?: string;
    byTerminal?: boolean;
  }): Promise<DayTotal[]> {
    const rows = await this.totals({
      By: params.byTerminal ? 'workflow,terminal,day' : 'workflow,day',
      From: params.from,
      To: params.to,
      Terminal: params.terminal,
      PageSize: 500,
    });
    return rows.map((r) => ({
      workflow: r.workflow,
      terminal: r.terminal,
      day: r.day,
      matched: Number(r.matched),
    }));
  }
}
