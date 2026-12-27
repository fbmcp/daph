// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { RecordsRepository } from '../data/records.repository';
import type { TileSpec } from '../data/dashboard-types';
import type {
  MeasureDistribution,
  QueryFilter,
  QueryGroupBy,
  TotalsParams,
} from '../data/models/analytics';
import type { CohortData } from '../charts/cohort-chart';
import type { GridData } from '../charts/grid-chart';
import { ChartData } from '../charts/time-chart';
import { toQueryGrid, toQueryTimeChart } from '../graphs/query-model';
import { AnalyticsRepository } from '../data/analytics.repository';
import { ALL_ROWS } from '../data/pages';
import { RulesRepository } from '../data/rules.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { datasetOf, withRows } from '../core/dataset';
import { DataClock } from '../core/data-clock';
import { DetectionSettings } from '../core/detection-settings';
import { dailyOutcomeChart, durationData, histogramOutcomeChart } from '../graphs/rules';
import { HeatRow, heatRows } from '../graphs/heatmap';
import { dailyChart, histogramChart, mergeHistograms } from '../graphs/view';
import {
  Comparison,
  compareToUsual,
  resolveThresholds,
  thresholdOverrides,
} from '../overview/attention';
import {
  categoryRanking,
  categoryTrendChart,
  iso,
  DAY,
  durationChart,
  previousRange,
  Range,
  RankRow,
  resolveRange,
  terminalRanking,
  TotalView,
  totalView,
} from './tile-data';
import { specWorkflows } from './spec';
import {
  EVERY_ROW,
  isMeasureKind,
  crossGrid,
  MAX_GRID_COLS,
  cohortData,
  crossJoin,
  groupedAgg,
  groupedJoin,
  groupedRanking,
  groupStat,
  measureAddsUp,
  measureAgg,
  measureDays,
  measureRanking,
  measureSort,
  measureWhat,
  topJoin,
} from './tile-measures';

/** What one tile draws, read from fbmcp-c with the user's own token. */
export type TileView =
  | { kind: 'total'; range: Range; total: TotalView }
  /**
   * Series over time. `measure` names attribute values ("avg latency"); counts of matches have none. `unit` is set
   * when the values are not counts: seconds for rule durations.
   */
  | { kind: 'chart'; range: Range; chart: ChartData; measure?: string; unit?: 's' }
  /** A ranking. `what` names the values when they are not matches ("Average grade"). */
  | {
      kind: 'rank';
      range: Range;
      rows: RankRow[];
      compared: boolean;
      what?: string;
      /** Measures: false when the values do not add up (an average), so bars from zero would hide the differences. */
      additive?: boolean;
      /** Measures: the same value over every row, drawn as a reference line. */
      overall?: number | null;
      /** What each row's `n` counts: "rows" or "subjects". */
      nWhat?: string;
    }
  /** How one measure's values spread (measureSpread). */
  /** Two factors: a value per pair of dimension values (a measures tile with `dimension2`). */
  | { kind: 'grid'; range: Range; grid: GridData; what: string }
  /** The best N subjects against everyone, by one factor (a measures tile with `top`). */
  | { kind: 'cohort'; range: Range; cohort: CohortData }
  | { kind: 'spread'; range: Range; dist: MeasureDistribution; measure: string }
  /**
   * Every workflow against its own usual (the Explore heatmap): the most unusual rows, at most `limit`. `dayBefore`:
   * cells under a day are compared with the same time the day before. `more`: the rows left out.
   */
  | {
      kind: 'heat';
      range: Range;
      rows: HeatRow[];
      changes: Map<string, Comparison | null>;
      dayBefore: boolean;
      more: number;
    };

/** The cells of a workflows tile under 3 days: about one per half hour of a day. */
const HEAT_BUCKETS = 48;

const sumMatched = (rows: { matched: number | string }[]) =>
  rows.reduce((a, r) => a + Number(r.matched), 0);

/**
 * Reads the data of a tile spec. The model only chose the spec; every number here comes from fbmcp-c's
 * aggregate endpoints (the same ones the classic graphs use, through the same cache).
 */
@Injectable({ providedIn: 'root' })
export class TileLoader {
  private readonly analyticsRepo = inject(AnalyticsRepository);
  private readonly rulesRepo = inject(RulesRepository);
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly clock = inject(DataClock);
  private readonly detection = inject(DetectionSettings);
  private readonly recordsRepo = inject(RecordsRepository);

  /** What a rule calls its outcomes. */
  private async outcomeLabels(
    workflow: string | undefined,
    name: string | null | undefined,
  ): Promise<Partial<Record<string, string>>> {
    const rules = await this.rulesRepo.rules(workflow).catch(() => []);
    const rule = rules.find((r) => r.name === name);
    return Object.fromEntries(
      Object.entries(rule?.display.outcomes ?? {}).map(([o, x]) => [o, x.label]),
    );
  }

  /** `now` defaults to the newest data's time, so old logs fill the tiles. */
  async load(spec: TileSpec, now = this.clock.at()): Promise<TileView> {
    if (spec.kind === 'query') return this.loadQuery(spec, now);
    if (isMeasureKind(spec.kind)) return this.loadMeasures(spec, now);
    const range = resolveRange(spec, now);
    const limit = Number(spec.limit ?? 10);
    // One workflow, a set (comma-separated, which the row and category reads take), or all.
    const wfs = specWorkflows(spec);
    const scope = {
      Workflow: wfs.join(',') || undefined,
      Terminal: spec.terminal ?? undefined,
    };
    // Summaries are read one workflow at a time and added up: an older fbmcp-c matches `Workflow=a,b` as one id.
    const totals = (params: TotalsParams) => this.analyticsRepo.totalsOf(params, wfs);
    const span = (r: Pick<Range, 'from' | 'to'>) => ({ From: iso(r.from), To: iso(r.to) });
    const compared = spec.compare === 'previousPeriod';

    switch (spec.kind) {
      case 'total': {
        const [rows, before] = await Promise.all([
          totals({ Terminal: scope.Terminal, ...span(range), By: 'day', PageSize: 1000 }),
          compared
            ? totals({
                Terminal: scope.Terminal,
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
          totals({ Terminal: scope.Terminal, ...span(range), By: 'terminal', PageSize: 1000 }),
          compared
            ? totals({
                Terminal: scope.Terminal,
                ...span(previousRange(range)),
                By: 'terminal',
                PageSize: 1000,
              })
            : Promise.resolve(null),
        ]);
        return { kind: 'rank', range, rows: terminalRanking(rows, before, limit), compared };
      }
      case 'categories': {
        const page = await this.analyticsRepo.categories({
          Workflow: scope.Workflow,
          Name: spec.category ?? undefined,
          ...span(range),
          PageSize: limit,
        });
        return { kind: 'rank', range, rows: categoryRanking(page.items, limit), compared: false };
      }
      case 'categoryTrend': {
        const rows = await this.analyticsRepo.categoryTotals({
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
        const h = await this.analyticsRepo.histogram({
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
            label: s.key ?? (by ? 'Other' : 'Records'),
            counts: s.counts,
            other: by !== undefined && s.key === null,
          })),
        };
        return { kind: 'chart', range, chart };
      }
      case 'ruleOutcomes': {
        const rule = {
          Workflow: scope.Workflow,
          Rule: spec.rule ?? undefined,
          Terminal: scope.Terminal,
        };
        const labels = this.outcomeLabels(scope.Workflow, spec.rule);
        // Whole days come from the rule summaries; shorter ranges from the per-minute rollups.
        if (range.to - range.from >= 3 * DAY) {
          const totals = await this.rulesRepo.ruleTotals({
            ...rule,
            ...span(range),
            By: 'day,outcome',
          });
          return { kind: 'chart', range, chart: dailyOutcomeChart(totals, range, await labels) };
        }
        const h = await this.rulesRepo.ruleHistogram({
          ...rule,
          ...span(range),
          By: 'outcome',
          Buckets: 60,
        });
        return { kind: 'chart', range, chart: histogramOutcomeChart(h, await labels) };
      }
      case 'ruleDurations': {
        const d = durationData(
          await this.rulesRepo.ruleDurations({
            Workflow: scope.Workflow,
            Rule: spec.rule ?? undefined,
            Terminal: scope.Terminal,
            ...span(range),
            Buckets: 60,
          }),
        );
        return {
          kind: 'chart',
          range,
          chart: durationChart(d),
          measure: 'How long (s)',
          unit: 's',
        };
      }
      case 'attribute': {
        const agg =
          spec.agg === 'min' || spec.agg === 'max' || spec.agg === 'last' || spec.agg === 'sum'
            ? spec.agg
            : 'avg';
        const s = await this.recordsRepo.series({
          ...scope,
          ...span(range),
          Text: spec.text ?? undefined,
          Attr: spec.attr ?? undefined,
          By: spec.seriesBy ?? undefined,
          Buckets: 60,
        });
        const start = Date.parse(s.start) / 1000;
        const width = Number(s.bucketSeconds);
        const measure = `${agg} ${spec.attr}`;
        const toNums = (arr: readonly (number | string | null)[] | undefined) =>
          Float64Array.from(arr ?? [], (v) => (v === null || v === '' ? NaN : Number(v)));
        if (s.series?.length) {
          return {
            kind: 'chart',
            range,
            measure,
            chart: {
              x: Float64Array.from({ length: Number(s.buckets) }, (_, i) => start + i * width),
              bucketSeconds: width,
              series: s.series.map((ns) => ({
                label: ns.key ?? 'Other',
                counts: toNums(ns[agg]),
                other: ns.key === null,
              })),
            },
          };
        }
        const values = s[agg];
        const chart: ChartData = {
          x: Float64Array.from(values ?? [], (_, i) => start + i * width),
          bucketSeconds: width,
          series: values?.some((v) => v !== null && v !== '')
            ? [{ label: measure, counts: toNums(values) }]
            : [],
        };
        return { kind: 'chart', range, chart, measure };
      }
      case 'workflows': {
        // Every workflow, or only the tile's set.
        const known = withRows(await this.workflowsRepo.workflows())
          .filter((w) => wfs.length < 2 || wfs.includes(w.id))
          .sort((a, b) => a.id.localeCompare(b.id));
        const ids = known.map((w) => w.id);
        const daily = range.to - range.from >= 3 * DAY;
        const t = scope.Terminal;
        // The same buckets, shifted: the day before (under 3 days), or the period before (for "× before").
        // Every read is one request for all workflows, split by workflow on the server.
        const histograms = (r: Pick<Range, 'from' | 'to'>) =>
          this.analyticsRepo.workflowHistograms(
            { Terminal: t, ...span(r), Buckets: HEAT_BUCKETS },
            ids,
          );
        const before = previousRange(range);
        const [chart, dayBefore, previousTotals] = await Promise.all([
          daily
            ? this.analyticsRepo
                .totals({ Terminal: t, ...span(range), By: 'workflow,day' })
                .then((rows) =>
                  dailyChart(
                    ids.map((wf) => ({ label: wf, totals: rows.filter((r) => r.workflow === wf) })),
                    range,
                  ),
                )
            : histograms(range).then((h) => histogramChart(mergeHistograms(h))),
          daily
            ? Promise.resolve(undefined)
            : histograms({ from: range.from - DAY, to: range.to - DAY }).then((h) =>
                histogramChart(mergeHistograms(h)),
              ),
          daily
            ? this.analyticsRepo
                .totals({ Terminal: t, ...span(before), By: 'workflow' })
                .then((rows) => ids.map((wf) => sumMatched(rows.filter((r) => r.workflow === wf))))
            : this.analyticsRepo
                .workflowHistograms({ Terminal: t, ...span(before), Buckets: 1 }, ids)
                .then((h) => h.map((x) => x.histogram.total)),
        ]);
        const previous = previousTotals;
        const own = thresholdOverrides(spec.thresholds);
        const settings = this.detection.values();
        const base = this.detection.thresholds();
        const all = heatRows(chart, dayBefore, { ...base, ...own }, settings.heatMinExtraFloor);
        const changes = new Map(
          all.map((r) => {
            const i = ids.indexOf(r.label);
            return [
              r.label,
              compareToUsual(
                r.total,
                previous[i] ?? 0,
                resolveThresholds(known[i]?.thresholds, own, base),
              ),
            ];
          }),
        );
        return {
          kind: 'heat',
          range,
          rows: all.slice(0, limit),
          changes,
          dayBefore: !daily,
          more: Math.max(0, all.length - limit),
        };
      }
      default:
        // Status kinds (attention, runs, agents, note) read no range of data: StatusTile draws them.
        throw new Error(`${spec.kind} tiles have no data view`);
    }
  }

  /** The order `dataset.order` gives a dimension's values, from the workflow that has the dimension. */
  private async orderOf(
    workflow: string | null | undefined,
    field?: string | null,
  ): Promise<string[] | undefined> {
    if (!workflow || !field) return undefined;
    const w = (await this.workflowsRepo.workflows()).find((x) => x.id === workflow);
    return datasetOf(w).order[field];
  }

  /** Measures and measureSpread: one workflow's dataset, every row unless the tile has a range. */
  private async loadMeasures(spec: TileSpec, now: number): Promise<TileView> {
    const range = spec.range || (spec.from && spec.to) ? resolveRange(spec, now) : null;
    const shown = range ?? EVERY_ROW;
    const base = {
      Workflow: spec.workflow ?? undefined,
      Dimension: spec.dimension ?? undefined,
      Measure: spec.measure ?? undefined,
      ...measureDays(range),
    };
    if (spec.kind === 'measureSpread') {
      const dist = await this.analyticsRepo.measureDistribution({
        ...base,
        Value: spec.value ?? undefined,
      });
      return { kind: 'spread', range: shown, dist, measure: spec.measure ?? '' };
    }
    const limit = Number(spec.limit ?? 10);
    if (spec.top) {
      // Who the best are: the top subjects by their average, spread over the factor's values, against everyone.
      const joined = await this.analyticsRepo.joinGroups(topJoin(spec, measureDays(range)));
      return {
        kind: 'cohort',
        range: shown,
        cohort: cohortData(
          joined.groups ?? [],
          joined.cohort,
          limit,
          { factor: spec.dimension ?? '', measure: spec.measure ?? '' },
          await this.orderOf(spec.dimensionWorkflow || spec.workflow, spec.dimension),
        ),
      };
    }
    if (spec.dimension2) {
      // Two factors: fbmcp-c joins by subject and answers one cell per pair of values.
      const agg = groupedAgg(spec);
      const joined = await this.analyticsRepo.joinGroups(crossJoin(spec, measureDays(range)));
      return {
        kind: 'grid',
        range: shown,
        grid: crossGrid(
          joined.cells ?? [],
          agg === 'n' ? null : groupStat(joined.overall?.stats['value'], agg),
          agg,
          { row: spec.dimension ?? '', col: spec.dimension2 },
          { rows: limit, cols: MAX_GRID_COLS },
          {
            rows: await this.orderOf(spec.dimensionWorkflow || spec.workflow, spec.dimension),
            cols: await this.orderOf(spec.dimension2Workflow || spec.workflow, spec.dimension2),
          },
        ),
        what:
          agg === 'n' ? 'Subjects' : `${measureWhat({ measure: spec.measure, agg })} per subject`,
      };
    }
    if (spec.dimensionWorkflow) {
      // Grouped by a dimension of a linked workflow: fbmcp-c joins the two by subject.
      const agg = groupedAgg(spec);
      const joined = await this.analyticsRepo.joinGroups(groupedJoin(spec, measureDays(range)));
      return {
        kind: 'rank',
        range: shown,
        rows: groupedRanking(
          joined.groups ?? [],
          agg,
          limit,
          await this.orderOf(spec.dimensionWorkflow, spec.dimension),
        ),
        compared: false,
        additive: agg === 'n',
        overall: agg === 'n' ? null : groupStat(joined.overall?.stats['value'], agg),
        nWhat: 'subjects',
        what:
          agg === 'n' ? 'Subjects' : `${measureWhat({ measure: spec.measure, agg })} per subject`,
      };
    }
    const agg = measureAgg(spec);
    const sort = measureSort(agg);
    // Percentiles have no sort of their own: the largest groups are read and ranked here.
    const page = await this.analyticsRepo.measures({
      ...base,
      Sort: sort,
      Desc: true,
      PageSize: sort === 'n' && agg !== 'n' ? Math.max(limit, 100) : limit,
    });
    const additive = measureAddsUp(spec);
    // The same value over every row, as a reference line (an average of everyone) when values do not add up.
    const overall =
      additive || !spec.dimension
        ? null
        : (measureRanking(
            (await this.analyticsRepo.measures({ ...base, Dimension: undefined, PageSize: 1 }))
              .items,
            agg,
            1,
          )[0]?.value ?? null);
    return {
      kind: 'rank',
      range: shown,
      rows: measureRanking(
        page.items,
        agg,
        limit,
        await this.orderOf(spec.workflow, spec.dimension),
      ),
      compared: false,
      what: measureWhat(spec),
      additive,
      overall,
      nWhat: 'rows',
    };
  }

  /** Arbitrary multi-dimensional analytical query tile (`kind: 'query'`). */
  private async loadQuery(spec: TileSpec, now: number): Promise<TileView> {
    const wfs = specWorkflows(spec);
    const primary = wfs[0] ?? '';
    const hasRange = !!(spec.range || (spec.from && spec.to));
    const range = hasRange ? resolveRange(spec, now) : null;
    const shown = range ?? EVERY_ROW;
    const limit = Number(spec.limit ?? 20);
    const aggRaw = spec.agg ?? (spec.measure ? 'avg' : 'n');
    const effAgg = aggRaw === 'n' ? 'count' : aggRaw === 'median' ? 'p50' : aggRaw;
    const alias = spec.measure ? `${spec.measure}_${effAgg}` : 'count';

    const groupBy: QueryGroupBy[] = [];
    if (spec.groupBy?.length) {
      for (const f of spec.groupBy) {
        groupBy.push(f === '@time' ? { field: '@time', bucket: 'auto' } : { field: f });
      }
    } else if (spec.dimension) {
      groupBy.push({
        field: spec.dimension,
        ...(spec.dimensionWorkflow ? { workflow: spec.dimensionWorkflow } : {}),
      });
      if (spec.dimension2) {
        groupBy.push({
          field: spec.dimension2,
          ...(spec.dimension2Workflow ? { workflow: spec.dimension2Workflow } : {}),
        });
      }
    }

    const filters: QueryFilter[] = (spec.filters ?? []).map((f) => ({
      field: f.field,
      op: f.op,
      ...(f.value != null ? { value: f.value } : {}),
      ...(f.values != null ? { values: f.values } : {}),
      ...(f.min != null ? { min: f.min } : {}),
      ...(f.max != null ? { max: f.max } : {}),
      ...(f.workflow ? { workflow: f.workflow } : {}),
    }));
    if (spec.terminal && !filters.some((f) => f.field === '@source' && f.op === 'eq')) {
      filters.unshift({ field: '@source', op: 'eq', value: spec.terminal });
    }

    const res = await this.analyticsRepo.queryAnalytics({
      workflow: primary,
      ...(wfs.length > 1 ? { workflows: wfs } : {}),
      ...(range ? { time: { from: iso(range.from), to: iso(range.to), bucket: 'auto' } } : {}),
      ...(filters.length ? { filters } : {}),
      ...(groupBy.length ? { groupBy } : {}),
      metrics: [{ agg: effAgg, field: spec.measure ?? null, alias }],
      sortBy: groupBy[0]?.field === '@time' && groupBy.length === 1 ? 'group0' : alias,
      desc: groupBy[0]?.field === '@time' && groupBy.length === 1 ? false : true,
      page: 1,
      // A line over time has all its points: the oldest ones alone would hide what is new.
      pageSize:
        groupBy[0]?.field === '@time' && groupBy.length === 1
          ? ALL_ROWS
          : groupBy.length >= 2
            ? Math.max(limit * 10, 100)
            : limit,
      ...(spec.top ? { top: { limit: Number(spec.top), metric: alias, desc: true } } : {}),
    });

    const metricCol = res.metricColumns[0] ?? alias;
    const what = spec.measure ? `${spec.measure} (${effAgg})` : 'Rows';

    if (res.cohort) {
      const allMap = new Map<string, number>();
      const gi = Math.max(0, res.groupColumns.length - 1);
      for (const r of res.rows) {
        const k = r.keys[gi] ?? 'Other';
        allMap.set(k, (allMap.get(k) ?? 0) + Number(r.count));
      }
      const topMap = new Map<string, number>();
      for (const g of res.cohort.groups) {
        topMap.set(g.value ?? 'Other', Number(g.count));
      }
      const names = [...new Set([...allMap.keys(), ...topMap.keys()])];
      return {
        kind: 'cohort',
        range: shown,
        cohort: {
          rows: names
            .map((name) => ({ name, all: allMap.get(name) ?? 0, top: topMap.get(name) ?? 0 }))
            .sort((a, b) => b.top - a.top || b.all - a.all)
            .slice(0, limit),
          allTotal: Number(res.totalRows),
          topTotal: Number(res.cohort.entities),
          topLabel: `Top ${res.cohort.entities} by ${what}`,
          factor: res.groupColumns[gi] ?? '',
        },
      };
    }

    if (res.groupColumns.length === 0) {
      return {
        kind: 'total',
        range: shown,
        total: {
          total: Number(res.overall[metricCol] ?? res.totalRows),
          days: [],
          previous: null,
        },
      };
    }

    if (res.groupColumns.length === 1 && res.groupColumns[0] === '@time') {
      const chart = toQueryTimeChart(res, metricCol, what) ?? {
        x: new Float64Array(0),
        bucketSeconds: 86400,
        series: [],
      };
      return { kind: 'chart', range: shown, chart, measure: what };
    }

    if (res.groupColumns.length >= 2) {
      const grid = toQueryGrid(res, metricCol, res.groupColumns[0], res.groupColumns[1]) ?? {
        rowLabel: res.groupColumns[0],
        colLabel: res.groupColumns[1],
        rows: [],
        cols: [],
        values: [],
        n: [],
        overall: null,
      };
      return { kind: 'grid', range: shown, grid, what };
    }

    const rows: RankRow[] = res.rows
      .map((r) => ({
        name: r.keys[0] ?? '(empty)',
        value: Number(r.values[metricCol] ?? 0),
        delta: null,
        n: Number(r.count),
      }))
      .slice(0, limit);
    const additive = effAgg === 'count' || effAgg === 'sum';
    return {
      kind: 'rank',
      range: shown,
      rows,
      compared: false,
      what,
      additive,
      overall: additive || res.overall[metricCol] == null ? null : Number(res.overall[metricCol]),
      nWhat: 'rows',
    };
  }
}
