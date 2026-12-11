// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { TileView } from '../dashboards/tile-loader';
import type { ChartSnapshot } from '../data/models/reports';

/** A snapshot keeps at most this many points per series and this many series, so a report stays small. */
export const MAX_POINTS = 240;
export const MAX_SERIES = 12;

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** A time label: the date, and the hour when the points are under a day apart. */
export function timeLabel(seconds: number, bucketSeconds: number): string {
  const iso = new Date(seconds * 1000).toISOString();
  return bucketSeconds < 86_400 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

/** How a number compares with the period before, in words: "+12% on the period before". */
export function compareWords(now: number, before: number | null): string | null {
  if (before === null) return null;
  if (before === 0) return now === 0 ? 'same as the period before' : 'none in the period before';
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0
    ? 'same as the period before'
    : `${pct > 0 ? '+' : ''}${pct}% on the period before`;
}

/** Keeps every n-th point so at most MAX_POINTS remain; the last point is always kept. */
function thin<T>(values: readonly T[]): T[] {
  if (values.length <= MAX_POINTS) return [...values];
  const step = values.length / MAX_POINTS;
  const out: T[] = [];
  for (let i = 0; i < MAX_POINTS - 1; i++) out.push(values[Math.floor(i * step)]);
  out.push(values[values.length - 1]);
  return out;
}

/**
 * The numbers a tile shows, as a small table for the report: what a finalised report keeps, and what the export
 * draws. Every number comes from the tile's own read.
 */
export function snapshotOf(view: TileView, at: Date = new Date()): ChartSnapshot {
  const stamp = at.toISOString();
  switch (view.kind) {
    case 'total':
      return {
        shape: 'number',
        value: view.total.total,
        compare: compareWords(view.total.total, view.total.previous),
        labels: thin(view.total.days.map((d) => timeLabel(d.x, 86_400))),
        series: [{ name: 'Per day', values: thin(view.total.days.map((d) => d.value)) }],
        at: stamp,
      };
    case 'chart': {
      const x = Array.from(view.chart.x);
      return {
        shape: 'lines',
        labels: thin(x.map((s) => timeLabel(s, view.chart.bucketSeconds))),
        series: view.chart.series.slice(0, MAX_SERIES).map((s) => ({
          name: s.label,
          values: thin(Array.from(s.counts, (v) => (Number.isFinite(v) ? v : null))),
        })),
        at: stamp,
      };
    }
    case 'rank':
      return {
        shape: 'bars',
        labels: view.rows.slice(0, 50).map((r) => r.name),
        series: [
          { name: view.what ?? 'Matches', values: view.rows.slice(0, 50).map((r) => r.value) },
        ],
        at: stamp,
      };
    case 'grid':
      return {
        shape: 'table',
        labels: [view.grid.rowLabel, ...view.grid.cols.slice(0, 19)],
        series: view.grid.rows.slice(0, 50).map((row, i) => ({
          name: row,
          values: view.grid.values[i].slice(0, 19),
        })),
        at: stamp,
      };
    case 'cohort':
      return {
        shape: 'bars',
        labels: view.cohort.rows.slice(0, 50).map((r) => r.name),
        series: [
          { name: 'Everyone', values: view.cohort.rows.slice(0, 50).map((r) => r.all) },
          { name: view.cohort.topLabel, values: view.cohort.rows.slice(0, 50).map((r) => r.top) },
        ],
        at: stamp,
      };
    case 'spread': {
      const d = view.dist;
      const stats: [string, number | string | null][] = [
        ['Lowest', d.min],
        ['10th percentile', d.p10],
        ['Median', d.p50],
        ['90th percentile', d.p90],
        ['Highest', d.max],
        ['Average', d.mean],
      ];
      return {
        shape: 'table',
        labels: ['', view.measure],
        series: stats.map(([name, v]) => ({ name, values: [num(v)] })),
        at: stamp,
      };
    }
    case 'heat':
      return {
        shape: 'table',
        labels: ['Workflow', 'Total', 'Usual per bucket'],
        series: view.rows.slice(0, 50).map((r) => ({ name: r.label, values: [r.total, r.usual] })),
        at: stamp,
      };
  }
}

/** A snapshot as table columns and rows, for the export's data tables and for a 'table' shape. */
export function snapshotTable(
  s: ChartSnapshot,
  fmt: (v: number | null) => string,
): { columns: string[]; rows: string[][] } {
  if (s.shape === 'table') {
    return { columns: s.labels, rows: s.series.map((r) => [r.name, ...r.values.map(fmt)]) };
  }
  if (s.shape === 'number') {
    return {
      columns: ['', 'Value'],
      rows: [['Total', fmt(s.value ?? null)], ...(s.compare ? [['Change', s.compare]] : [])],
    };
  }
  return {
    columns: ['', ...s.series.map((x) => x.name)],
    rows: s.labels.map((l, i) => [l, ...s.series.map((x) => fmt(x.values[i] ?? null))]),
  };
}
