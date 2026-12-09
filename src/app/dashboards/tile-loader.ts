// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getRowSeries } from '../api/generated/functions';
import { GetSummaryTotals$Params } from '../api/generated/functions';
import { MeasureDistributionDto, TileSpec } from '../api/generated/models';
import { ChartData } from '../charts/time-chart';
import { DataService } from '../core/data';
import { DataClock } from '../core/data-clock';
import { dailyOutcomeChart, durationData, histogramOutcomeChart } from '../graphs/rules';
import { HeatRow, heatRows } from '../graphs/heatmap';
import { dailyChart, histogramChart, mergeHistograms } from '../graphs/view';
import { Comparison, compareToUsual, thresholdsOf } from '../overview/attention';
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
  measureAgg,
  measureDays,
  measureRanking,
  measureSort,
  measureWhat,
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
  | { kind: 'rank'; range: Range; rows: RankRow[]; compared: boolean; what?: string }
  /** How one measure's values spread (measureSpread). */
  | { kind: 'spread'; range: Range; dist: MeasureDistributionDto; measure: string }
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
  private readonly data = inject(DataService);
  private readonly clock = inject(DataClock);
  private readonly api = inject(Api);

  /** `now` defaults to the newest data's time (core/data-clock.ts), so old logs fill the tiles. */
  async load(spec: TileSpec, now = this.clock.at()): Promise<TileView> {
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
    const totals = (params: Omit<GetSummaryTotals$Params, 'Workflow'>) =>
      this.data.totalsOf(params, wfs);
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
        const page = await this.data.categories({
          Workflow: scope.Workflow,
          Name: spec.category ?? undefined,
          ...span(range),
          PageSize: limit,
        });
        return { kind: 'rank', range, rows: categoryRanking(page.items, limit), compared: false };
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
      case 'ruleOutcomes': {
        const rule = {
          Workflow: scope.Workflow,
          Rule: spec.rule ?? undefined,
          Terminal: scope.Terminal,
        };
        // Whole days come from the rule summaries; shorter ranges from the per-minute rollups.
        if (range.to - range.from >= 3 * DAY) {
          const totals = await this.data.ruleTotals({ ...rule, ...span(range), By: 'day,outcome' });
          return { kind: 'chart', range, chart: dailyOutcomeChart(totals, range) };
        }
        const h = await this.data.ruleHistogram({
          ...rule,
          ...span(range),
          By: 'outcome',
          Buckets: 60,
        });
        return { kind: 'chart', range, chart: histogramOutcomeChart(h) };
      }
      case 'ruleDurations': {
        const d = durationData(
          await this.data.ruleDurations({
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
          measure: `${spec.rule} duration (s)`,
          unit: 's',
        };
      }
      case 'attribute': {
        const agg =
          spec.agg === 'min' || spec.agg === 'max' || spec.agg === 'last' ? spec.agg : 'avg';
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
      case 'workflows': {
        // Every workflow, or only the tile's set.
        const known = (await this.data.workflows())
          .filter((w) => wfs.length < 2 || wfs.includes(w.id))
          .sort((a, b) => a.id.localeCompare(b.id));
        const ids = known.map((w) => w.id);
        const daily = range.to - range.from >= 3 * DAY;
        const t = scope.Terminal;
        // The same buckets, shifted: the day before (under 3 days), or the period before (for "× before").
        // Every read is one request for all workflows, split by workflow on the server.
        const histograms = (r: Pick<Range, 'from' | 'to'>) =>
          this.data.workflowHistograms({ Terminal: t, ...span(r), Buckets: HEAT_BUCKETS }, ids);
        const before = previousRange(range);
        const [chart, dayBefore, previousTotals] = await Promise.all([
          daily
            ? this.data.totals({ Terminal: t, ...span(range), By: 'workflow,day' }).then((rows) =>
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
            ? this.data
                .totals({ Terminal: t, ...span(before), By: 'workflow' })
                .then((rows) => ids.map((wf) => sumMatched(rows.filter((r) => r.workflow === wf))))
            : this.data
                .workflowHistograms({ Terminal: t, ...span(before), Buckets: 1 }, ids)
                .then((h) => h.map((x) => x.histogram.total)),
        ]);
        const previous = previousTotals;
        const all = heatRows(chart, dayBefore);
        const changes = new Map(
          all.map((r) => {
            const i = ids.indexOf(r.label);
            return [
              r.label,
              compareToUsual(r.total, previous[i] ?? 0, thresholdsOf(known[i]?.thresholds)),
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
      const dist = await this.data.measureDistribution({ ...base, Value: spec.value ?? undefined });
      return { kind: 'spread', range: shown, dist, measure: spec.measure ?? '' };
    }
    const limit = Number(spec.limit ?? 10);
    const agg = measureAgg(spec);
    const sort = measureSort(agg);
    // Percentiles have no sort of their own: the largest groups are read and ranked here.
    const page = await this.data.measures({
      ...base,
      Sort: sort,
      Desc: true,
      PageSize: sort === 'n' && agg !== 'n' ? Math.max(limit, 100) : limit,
    });
    return {
      kind: 'rank',
      range: shown,
      rows: measureRanking(page.items, agg, limit),
      compared: false,
      what: measureWhat(spec),
    };
  }
}
