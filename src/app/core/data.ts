// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient, HttpEvent } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { Api } from '../api/generated/api';
import {
  getCategoryTotals,
  GetCategoryTotals$Params,
  getMeasureDistribution,
  joinMeasures,
  GetMeasureDistribution$Params,
  getPortalUploadStatus,
  getRow,
  getRowHistogram,
  GetRowHistogram$Params,
  getRuleDurations,
  GetRuleDurations$Params,
  getRuleHistogram,
  GetRuleHistogram$Params,
  getRuleTotals,
  GetRuleTotals$Params,
  getRun,
  getOverview,
  GetOverview$Params,
  getSummaryTotals,
  GetSummaryTotals$Params,
  listCategoryTotals,
  ListCategoryTotals$Params,
  listMeasureTotals,
  ListMeasureTotals$Params,
  listRules,
  listWorkflows,
  queryAnalytics,
  searchRows,
  SearchRows$Params,
} from '../api/generated/functions';
import {
  CategorySeriesDto,
  JoinDto,
  JoinRequest,
  MeasureDistributionDto,
  PageOfOfCategoryTotalDto,
  PageOfOfMeasureTotalDto,
  OverviewDto,
  PageOfOfRowDto,
  PortalUploadResponseDto,
  PortalUploadStatusDto,
  QueryRequestDto,
  QueryResponseDto,
  RowDto,
  RowHistogramDto,
  RuleDto,
  RuleDurationSeriesDto,
  RuleTotalDto,
  RunDto,
  SummaryTotalDto,
  WorkflowDto,
} from '../api/generated/models';
import { mergeTotals } from './totals';

/** A histogram with its numbers as typed arrays, ready for the chart. */
export interface Histogram {
  /** Bucket starts, epoch seconds. */
  x: Float64Array;
  bucketSeconds: number;
  total: number;
  series: { key: string | null; total: number; counts: Float64Array }[];
}

/**
 * Read access to fbmcp-c for the graphs. Aggregates are cached by their exact request: histogram
 * bucket edges come from a fixed ladder aligned to the epoch, so panning back and forth hits the cache.
 */
@Injectable({ providedIn: 'root' })
export class DataService {
  private readonly api = inject(Api);
  private readonly http = inject(HttpClient);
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

  /** Every workflow's Overview numbers (or one's) in one request. */
  overview(params: GetOverview$Params): Promise<OverviewDto> {
    return this.cached('overview:' + JSON.stringify(params), () =>
      this.api.invoke(getOverview, params),
    );
  }

  totals(params: GetSummaryTotals$Params): Promise<SummaryTotalDto[]> {
    return this.cached('totals:' + JSON.stringify(params), () =>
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
  ): Promise<SummaryTotalDto[]> {
    if (workflows.length <= 1) return this.totals({ ...params, Workflow: workflows[0] });
    return Promise.all(workflows.map((w) => this.totals({ ...params, Workflow: w }))).then(
      mergeTotals,
    );
  }

  histogram(params: GetRowHistogram$Params): Promise<Histogram> {
    return this.cached('hist:' + JSON.stringify(params), () =>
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

  /** One page of a dataset measure per value of one dimension (docs/features/measures.md). */
  measures(params: ListMeasureTotals$Params): Promise<PageOfOfMeasureTotalDto> {
    return this.cached('measures:' + JSON.stringify(params), () =>
      this.api.invoke(listMeasureTotals, params),
    );
  }

  /** The spread of a measure over the rows of one dimension value. */
  measureDistribution(params: GetMeasureDistribution$Params): Promise<MeasureDistributionDto> {
    return this.cached('measure-dist:' + JSON.stringify(params), () =>
      this.api.invoke(getMeasureDistribution, params),
    );
  }

  /**
   * Linked workflows side by side by subject (docs/features/measures.md in fbmcp-c): one row per subject, one value
   * per column. Reads every page, up to `maxPages` of 500 subjects.
   */
  async join(body: JoinRequest, maxPages = 20): Promise<JoinDto> {
    const first = await this.cached('join:' + JSON.stringify(body), () =>
      this.api.invoke(joinMeasures, { body: { ...body, page: 1, pageSize: 500 } }),
    );
    const pages = Math.min(maxPages, Math.ceil(Number(first.total) / 500));
    const rest = await Promise.all(
      Array.from({ length: Math.max(0, pages - 1) }, (_, i) =>
        this.cached('join:' + JSON.stringify(body) + ':' + (i + 2), () =>
          this.api.invoke(joinMeasures, { body: { ...body, page: i + 2, pageSize: 500 } }),
        ),
      ),
    );
    return { ...first, items: [first, ...rest].flatMap((p) => p.items) };
  }

  /**
   * The groups of a join, without its rows (docs/features/measures.md "Group by"): the stats of each numeric column per
   * value of the dimension column `groupBy`, and over every subject.
   */
  joinGroups(body: JoinRequest): Promise<JoinDto> {
    return this.cached('join-groups:' + JSON.stringify(body), () =>
      this.api.invoke(joinMeasures, { body: { ...body, page: 1, pageSize: 1 } }),
    );
  }

  /** One page of a range's category values, most matches first, with how many there are in all. */
  categories(params: ListCategoryTotals$Params): Promise<PageOfOfCategoryTotalDto> {
    return this.cached('cats:' + JSON.stringify(params), () =>
      this.api.invoke(listCategoryTotals, params),
    );
  }

  /** Category matches per value and UTC day: the chosen values, or the top ones. Nothing is folded into "Other". */
  categoryTotals(params: GetCategoryTotals$Params): Promise<CategorySeriesDto[]> {
    return this.cached('catTotals:' + JSON.stringify(params), () =>
      this.api.invoke(getCategoryTotals, params),
    );
  }

  /** The rules of a workflow's latest revision (or of all workflows), plus rules that only have results. */
  rules(workflow?: string): Promise<RuleDto[]> {
    return this.cached('rules:' + (workflow ?? ''), () =>
      this.api.invoke(listRules, workflow ? { workflow } : {}),
    );
  }

  /** Rule instances and durations per rule, and per day, terminal or outcome when `By` names them. */
  ruleTotals(params: GetRuleTotals$Params): Promise<RuleTotalDto[]> {
    return this.cached('ruleTotals:' + JSON.stringify(params), () =>
      this.api.invoke(getRuleTotals, params),
    );
  }

  /** Rule instances per time bucket (at least a minute wide), split by outcome or terminal. */
  ruleHistogram(params: GetRuleHistogram$Params): Promise<Histogram> {
    return this.cached('ruleHist:' + JSON.stringify(params), () =>
      this.api.invoke(getRuleHistogram, params).then(toHistogram),
    );
  }

  /** Rule duration statistics per time bucket. */
  ruleDurations(params: GetRuleDurations$Params): Promise<RuleDurationSeriesDto> {
    return this.cached('ruleDur:' + JSON.stringify(params), () =>
      this.api.invoke(getRuleDurations, params),
    );
  }

  rows(params: SearchRows$Params): Promise<PageOfOfRowDto> {
    return this.api.invoke(searchRows, params);
  }

  row(id: number | string): Promise<RowDto> {
    return this.api.invoke(getRow, { id: Number(id) });
  }

  /** Unified multi-dimensional analytical query (rollup fast path or FC2 column-pruned scan). */
  queryAnalytics(body: QueryRequestDto): Promise<QueryResponseDto> {
    return this.cached('query:' + JSON.stringify(body), () =>
      this.api.invoke(queryAnalytics, { body }),
    );
  }

  /** Checks whether universal streaming file upload is enabled on fbmcp-c. */
  portalUploadStatus(): Promise<PortalUploadStatusDto> {
    return this.api.invoke(getPortalUploadStatus).catch(() => ({
      available: false,
      reason: 'Upload status unavailable',
      maxUploadBytes: 0,
      maxFiles: 0,
    }));
  }

  /** Streams files/archives of any supported format to fbmcp-c with upload progress events. */
  uploadWorkflowFiles(
    workflowId: string,
    files: readonly File[],
    terminal?: string,
  ): Observable<HttpEvent<PortalUploadResponseDto>> {
    const form = new FormData();
    if (terminal?.trim()) {
      form.append('terminal', terminal.trim());
    }
    for (const file of files) {
      form.append('files', file, file.name);
    }
    return this.http.post<PortalUploadResponseDto>(
      `${this.api.rootUrl}/api/v1/workflows/${encodeURIComponent(workflowId)}/ingest`,
      form,
      { reportProgress: true, observe: 'events' },
    );
  }

  /** Fetches the latest state of a single ingestion run. */
  run(runId: string): Promise<RunDto> {
    return this.api.invoke(getRun, { runId }).then((d) => d.run);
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
