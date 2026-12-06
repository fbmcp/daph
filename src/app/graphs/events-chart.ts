// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, linkedSignal, resource, Signal } from '@angular/core';
import { ChartData } from '../charts/time-chart';
import { usualBand, usualOfEarlierDays, UsualSeries } from '../charts/usual';
import { DataService } from '../core/data';
import { heatRows } from './heatmap';
import { DAY, dailyChart, histogramChart, isoParam, mergeHistograms } from './view';

/** About one bucket per 6 pixels of chart. */
export function bucketsFor(viewport: number): number {
  return Math.max(48, Math.min(400, Math.round((viewport - 420) / 6)));
}

/** What the Events view knows, for loading its chart. */
export interface EventsChartInputs {
  /** The range is long enough for daily summaries (and not histograms). */
  daily: Signal<boolean>;
  range: Signal<{ from: number; to: number }>;
  /** The source picked, if any. */
  t: Signal<string | undefined>;
  /** The workflows picked in the URL (none: all of them). */
  selectedWorkflows: Signal<string[]>;
  /** The workflows on the chart: the picked ones, or all of them once they are known. */
  shownWorkflows: Signal<string[] | undefined>;
  /** All workflows, more than one: a heatmap instead of one chart each. */
  heatMode: Signal<boolean>;
  /** A workflow's stable color token. */
  workflowToken: (id: string) => string;
}

/**
 * The data behind Explore's Events chart (docs/features/graphs.md): per workflow and day from the summaries on long
 * ranges, per bucket from the row histogram on short ones; the heatmap rows and their "day before" comparison; and
 * the usual band of a single workflow. Call it where a component's fields are created: it makes resources.
 */
export function eventsChart(data: DataService, d: EventsChartInputs) {
  /** Per workflow and day, from the summaries (long ranges). */
  const totals = resource({
    params: () => {
      const wfs = d.shownWorkflows();
      return d.daily() && wfs ? { wfs, t: d.t(), v: data.version(), ...d.range() } : undefined;
    },
    // One request for all the shown workflows, split by workflow on the server.
    loader: async ({ params }) => {
      const rows = await data.totals({
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        By: 'workflow,day',
      });
      return params.wfs.map((wf) => ({ label: wf, totals: rows.filter((r) => r.workflow === wf) }));
    },
  });

  /**
   * Per bucket and workflow, from the rows (short ranges). With all workflows, one request split by workflow, so every workflow
   * has its own row in the heatmap and none is lumped into "Other".
   */
  const histogram = resource({
    params: () => {
      const wfs = d.selectedWorkflows().length ? d.selectedWorkflows() : d.shownWorkflows();
      return d.daily() || !wfs ? undefined : { wfs, t: d.t(), v: data.version(), ...d.range() };
    },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        Buckets: bucketsFor(window.innerWidth),
      };
      if (params.wfs.length === 0) {
        return data.histogram({ ...base, By: 'workflow', MaxSeries: 8 });
      }
      return mergeHistograms(await data.workflowHistograms(base, params.wfs));
    },
  });

  const error = computed(() => {
    const e = d.daily() ? totals.error() : histogram.error();
    return e
      ? 'The data could not be loaded. ' + ((e as { message?: string }).message ?? '')
      : null;
  });

  const freshChart = computed<ChartData | undefined>(() => {
    let c: ChartData | undefined;
    if (d.daily()) {
      c = totals.hasValue() ? dailyChart(totals.value(), d.range()) : undefined;
    } else {
      c = histogram.hasValue() ? histogramChart(histogram.value()) : undefined;
    }
    if (!c) return undefined;
    return {
      ...c,
      series: c.series.map((s) => (s.other ? s : { ...s, colorToken: d.workflowToken(s.label) })),
    };
  });

  /** Keep the previous chart visible while the next view loads so toggling workflows never flashes a skeleton or unmounts the legend. */
  const chart = linkedSignal<ChartData | undefined, ChartData | undefined>({
    source: freshChart,
    computation: (next, prev) => next ?? prev?.value,
  });

  /**
   * Under 3 days, the heatmap compares each cell with the same time the day before (graphs/heatmap.ts), so the
   * daily rhythm does not look unusual: the same buckets, one day earlier, one request per workflow.
   */
  const dayBefore = resource({
    params: () => {
      const wfs = d.shownWorkflows();
      return d.heatMode() && !d.daily() && wfs
        ? { wfs, t: d.t(), v: data.version(), ...d.range() }
        : undefined;
    },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from - DAY),
        To: isoParam(params.to - DAY),
        Buckets: bucketsFor(window.innerWidth),
      };
      return histogramChart(mergeHistograms(await data.workflowHistograms(base, params.wfs)));
    },
  });
  const heat = computed(() => {
    const c = chart();
    if (!d.heatMode() || !c) return [];
    if (d.daily()) return heatRows(c);
    // Wait for the day before, so the cells do not flash red against the wrong usual.
    return dayBefore.hasValue() ? heatRows(c, dayBefore.value()) : [];
  });
  /**
   * Under 3 days, the usual of each bucket: the same time of day over the last week, for one workflow (a stack of
   * workflows has no one usual). One request per earlier day, with the same buckets as the chart.
   */
  const usualShort = resource({
    params: () => {
      const wfs = d.selectedWorkflows();
      return d.daily() || wfs.length !== 1
        ? undefined
        : { wf: wfs[0], t: d.t(), v: data.version(), ...d.range() };
    },
    loader: ({ params }): Promise<UsualSeries | null> => {
      const buckets = bucketsFor(window.innerWidth);
      return usualOfEarlierDays(async (shift) => {
        const h = await data.histogram({
          Workflow: params.wf,
          Terminal: params.t,
          From: isoParam(params.from - shift),
          To: isoParam(params.to - shift),
          Buckets: buckets,
        });
        return h.series[0]?.counts ?? [];
      });
    },
  });

  /**
   * The usual behind one workflow's chart (charts/usual.ts), from the days on screen, or for a range under 3 days
   * from the same time of day on earlier days. Only for one series: a stack of workflows has no one usual.
   */
  const usual = computed(() => {
    const c = chart();
    if (!c || c.series.length !== 1 || c.series[0].other) return null;
    if (d.daily()) return usualBand(c.series[0].counts);
    const u = usualShort.hasValue() ? usualShort.value() : null;
    // The earlier days must have the same buckets as the chart.
    return u && u.mid.length === c.x.length ? u : null;
  });

  const total = computed(() => {
    const c = chart();
    return c ? c.series.reduce((sum, s) => sum + s.counts.reduce((a, b) => a + b, 0), 0) : null;
  });

  return { histogram, error, freshChart, chart, heat, usual, total };
}
