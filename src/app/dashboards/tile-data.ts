// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Pure logic of AI-mode tiles: resolve a tile spec's range, and turn fbmcp-c's answers into what a tile draws.
// The rules of a spec are fbmcp-c's (docs/features/dashboards.md in fbmcp-c); this file only reads valid specs.

import { measureAddsUp } from './tile-measures';
import {
  CategorySeriesDto,
  CategoryTotalDto,
  SummaryTotalDto,
  TileChart,
  TileKind,
  TileSpec,
} from '../api/generated/models';
import { ChartData } from '../charts/time-chart';
import { DurationData } from '../graphs/rules';

export const DAY = 86_400;

/** A resolved range: [from, to) in epoch seconds. `days` is set for whole-day ranges (today, last_Nd ...). */
export interface Range {
  from: number;
  to: number;
  days: number | null;
  label: string;
}

/**
 * Resolves a spec's range at `now` (epoch seconds), with fbmcp-query's rules, so the model and the tile mean the same
 * days: last_Nd = the N most recent UTC calendar days including today; last_Nh = the last N hours.
 */
export function resolveRange(spec: Pick<TileSpec, 'range' | 'from' | 'to'>, now: number): Range {
  if (!spec.range && spec.from && spec.to) {
    const from = Date.parse(spec.from) / 1000;
    const to = Date.parse(spec.to) / 1000;
    return { from, to, days: null, label: `${dayLabel(from)} to ${dayLabel(to - 1)}` };
  }
  const today = Math.floor(now / DAY) * DAY;
  const r = (spec.range ?? 'last_7d').trim().toLowerCase();
  if (r === 'today') return { from: today, to: now, days: 1, label: 'Today' };
  if (r === 'yesterday') return { from: today - DAY, to: today, days: 1, label: 'Yesterday' };
  const m = /^last_(\d{1,4})([dh])$/.exec(r === 'last_week' ? 'last_7d' : r);
  if (!m) return { from: today - 6 * DAY, to: now, days: 7, label: 'Last 7 days' };
  const n = Number(m[1]);
  if (m[2] === 'd') {
    return {
      from: today - (n - 1) * DAY,
      to: now,
      days: n,
      label: n === 1 ? 'Today' : `Last ${n} days`,
    };
  }
  return {
    from: now - n * 3600,
    to: now,
    days: null,
    label: n === 1 ? 'Last hour' : `Last ${n} hours`,
  };
}

/** The range of the same length just before: N whole days for day ranges, the same duration otherwise. */
export function previousRange(r: Range): Range {
  if (r.days !== null) {
    const from = r.from - r.days * DAY;
    return { from, to: r.from, days: r.days, label: 'the period before' };
  }
  const length = r.to - r.from;
  return { from: r.from - length, to: r.from, days: null, label: 'the period before' };
}

export const iso = (s: number): string => new Date(s * 1000).toISOString();

function dayLabel(s: number): string {
  return new Date(s * 1000).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/** A number tile: the total, its daily values, and the total before when compared. */
export interface TotalView {
  total: number;
  days: { x: number; value: number }[];
  previous: number | null;
}

export function totalView(
  rows: SummaryTotalDto[],
  previous: SummaryTotalDto[] | null,
  r: Range,
): TotalView {
  const byDay = new Map<number, number>();
  for (const row of rows) {
    if (!row.day) continue;
    const x = Date.parse(row.day + 'T00:00:00Z') / 1000;
    byDay.set(x, (byDay.get(x) ?? 0) + Number(row.matched));
  }
  const days: { x: number; value: number }[] = [];
  for (let x = Math.floor(r.from / DAY) * DAY; x < r.to; x += DAY)
    days.push({ x, value: byDay.get(x) ?? 0 });
  return {
    total: sum(rows.map((row) => Number(row.matched))),
    days,
    previous: previous === null ? null : sum(previous.map((row) => Number(row.matched))),
  };
}

/** One ranked line: a terminal or a category value, with its change when compared. */
export interface RankRow {
  name: string;
  value: number;
  delta: number | null;
  /** Measures: the 10th and 90th percentiles, for the spread chart. */
  low?: number | null;
  high?: number | null;
  /** Measures: how many rows (or, for a grouped tile, subjects) the value is over, so a small group is visible. */
  n?: number | null;
}

/** Terminals by matches, most first; with `previous`, each terminal's change. */
export function terminalRanking(
  rows: SummaryTotalDto[],
  previous: SummaryTotalDto[] | null,
  limit: number,
): RankRow[] {
  const before = new Map<string, number>();
  for (const p of previous ?? []) before.set(p.terminal ?? '', Number(p.matched));
  return rows
    .filter((row) => row.terminal)
    .map((row) => ({
      name: row.terminal!,
      value: Number(row.matched),
      delta: previous === null ? null : Number(row.matched) - (before.get(row.terminal!) ?? 0),
    }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function categoryRanking(rows: CategoryTotalDto[], limit: number): RankRow[] {
  return rows
    .map((row) => ({ name: row.value, value: Number(row.matched), delta: null }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

/** Category values per UTC day as bars: the top values, busiest first. Nothing is folded into "Other". */
export function categoryTrendChart(rows: CategorySeriesDto[], r: Range): ChartData {
  const start = Math.floor(r.from / DAY) * DAY;
  const n = Math.max(1, Math.ceil((r.to - start) / DAY));
  const x = Float64Array.from({ length: n }, (_, i) => start + i * DAY);
  const series = new Map<string, Float64Array>();
  for (const row of rows) {
    if (!row.day) continue;
    const i = Math.floor((Date.parse(row.day + 'T00:00:00Z') / 1000 - start) / DAY);
    if (i < 0 || i >= n) continue;
    if (!series.has(row.value)) series.set(row.value, new Float64Array(n));
    series.get(row.value)![i] += Number(row.matched);
  }
  const keys = [...series.keys()].sort(
    (a, b) => sum(series.get(b)!) - sum(series.get(a)!) || a.localeCompare(b),
  );
  return {
    x,
    bucketSeconds: DAY,
    series: keys.map((k) => ({ label: k, counts: series.get(k)! })),
  };
}

/**
 * A rule's duration percentiles as lines in seconds: p50, p95 and p99, in the duration chart's colors. Buckets
 * without a timed instance are gaps; with none at all there are no series, so the tile says there is no data.
 */
export function durationChart(d: DurationData): ChartData {
  const timed = d.count.some((c) => c > 0);
  const lines = [
    { label: 'p50', values: d.p50, colorToken: '--fg' },
    { label: 'p95', values: d.p95, colorToken: '--s5' },
    { label: 'p99', values: d.p99, colorToken: '--danger' },
  ];
  return {
    x: d.x,
    bucketSeconds: d.bucketSeconds,
    series: timed
      ? lines.map((l) => ({
          label: l.label,
          counts: Float64Array.from(l.values, (v) => (Number.isNaN(v) ? NaN : v / 1000)),
          colorToken: l.colorToken,
        }))
      : [],
  };
}

/** The change from `before` to `now`, as text: "+24%" or "-3.3%"; null when there was nothing before. */
export function percentChange(now: number, before: number): string | null {
  if (before === 0) return null;
  const p = ((now - before) / before) * 100;
  const digits = Math.abs(p) < 10 ? 1 : 0;
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(digits)}%`;
}

/** A signed whole number with a real minus sign: "+150", "−164", "0". */
export function signed(v: number): string {
  return v > 0 ? `+${v.toLocaleString()}` : v < 0 ? `−${Math.abs(v).toLocaleString()}` : '0';
}

function sum(values: Iterable<number>): number {
  let s = 0;
  for (const v of values) s += v;
  return s;
}

/** The dashboard grid (fbmcp-c's tile rules): widths are columns of 12, heights are rows of 40 px. */
export const GRID_COLUMNS = 12;
export const ROW_PX = 40;
export const TILE_HEIGHT = { min: 4, max: 24 };
/** The space between tiles, across and down. */
export const GRID_GAP = 16;

/**
 * The grid rows (of ROW_PX) a tile spans: its fixed height, or enough for its content and the gap below it. Tiles
 * span rows like a masonry wall, so short tiles stack under each other beside a tall one: two tiles of 5 rows stacked
 * are exactly as tall as one of 10.
 */
export function rowSpan(rows: number | null, contentPx: number): number {
  return rows ?? Math.max(1, Math.ceil((contentPx + GRID_GAP) / ROW_PX));
}

/** The widths a tile snaps to: two halves sit side by side, a full tile takes the whole row. */
export const TILE_WIDTHS = [
  { cols: 3, label: '¼', name: 'Quarter' },
  { cols: 4, label: '⅓', name: 'Third' },
  { cols: 6, label: '½', name: 'Half' },
  { cols: 8, label: '⅔', name: 'Two thirds' },
  { cols: 9, label: '¾', name: 'Three quarters' },
  { cols: 12, label: 'Full row', name: 'Full row' },
] as const;

export function defaultWidth(spec: TileSpec): number {
  if (spec.kind === 'workflows') return 12;
  return spec.kind === 'total' || spec.kind === 'agents' || spec.kind === 'note' ? 4 : 6;
}

/**
 * Kinds that show the present state or a text, not a range of data: no range, terminal or chart.
 */
export function isStatus(kind: TileKind): boolean {
  return kind === 'attention' || kind === 'runs' || kind === 'agents' || kind === 'note';
}

/** A chart type a tile can draw, with its name in the tile menu. */
export type Chart = Exclude<TileChart, null>;

export const CHART_NAMES: Record<Chart, string> = {
  number: 'Number',
  bar: 'Bars',
  line: 'Line',
  area: 'Area',
  pie: 'Pie',
  donut: 'Donut',
  spread: 'Average and range',
  histogram: 'Histogram',
  heatmap: 'Heatmap',
  table: 'Table',
};

/** The charts that fit a kind's data, the usual one first (fbmcp-c's rule, docs/features/dashboards.md). */
export function chartsFor(kind: TileKind): Chart[] {
  switch (kind) {
    case 'total':
      return ['number'];
    case 'timeline':
    case 'categoryTrend':
      return ['bar', 'line', 'area', 'pie', 'donut', 'histogram', 'heatmap', 'table'];
    case 'attribute':
      return ['line', 'area', 'bar', 'histogram', 'heatmap', 'table'];
    case 'ruleOutcomes':
      return ['bar', 'line', 'area', 'pie', 'donut', 'heatmap', 'table'];
    case 'ruleDurations':
      return ['line', 'area', 'bar', 'table'];
    // Each row against its own usual: only cells read that way.
    case 'workflows':
      return ['heatmap'];
    // A ranking of dimension values; pie and donut only when the values add up (chartsOfSpec).
    case 'measures':
      return ['bar', 'spread', 'table', 'pie', 'donut'];
    case 'measureSpread':
      return ['histogram', 'table'];
    case 'query':
      return ['number', 'bar', 'line', 'area', 'pie', 'donut', 'spread', 'histogram', 'heatmap', 'table'];
    case 'attention':
    case 'runs':
    case 'agents':
    case 'note':
      return [];
    default:
      return ['bar', 'pie', 'donut', 'histogram', 'table'];
  }
}

/** The charts that fit a spec: its kind's, without pie and donut for measure values that do not add up. */
export function chartsOfSpec(spec: TileSpec): Chart[] {
  const fits = chartsFor(spec.kind);
  if (spec.kind === 'query') {
    if (spec.top) return ['bar', 'table'];
    if ((spec.groupBy?.length ?? 0) >= 2 || spec.dimension2) return ['heatmap', 'table'];
    if (spec.groupBy?.[0] === '@time') return ['line', 'bar', 'area', 'heatmap', 'table'];
    if (spec.groupBy?.length === 1 || spec.dimension) return ['bar', 'pie', 'donut', 'histogram', 'table'];
    return ['number', 'table'];
  }
  if (spec.kind !== 'measures') return fits;
  // The best N against everyone: paired bars, or a table.
  if (spec.top) return ['bar', 'table'];
  // Two factors: a grid of cells, shaded or as a table.
  if (spec.dimension2) return ['heatmap', 'table'];
  // Grouped by another workflow's dimension: the values are over subjects, so no spread; pie and donut only for the subjects' count.
  if (spec.dimensionWorkflow)
    return spec.agg === 'n'
      ? fits.filter((c) => c !== 'spread')
      : fits.filter((c) => c !== 'spread' && c !== 'pie' && c !== 'donut');
  // A count or a total has no spread; an average, extreme or percentile does not add up to a whole.
  return measureAddsUp(spec)
    ? fits.filter((c) => c !== 'spread')
    : fits.filter((c) => c !== 'pie' && c !== 'donut');
}

/** The chart a spec draws: its own, or the usual one for its kind. */
export function chartOf(spec: TileSpec): Chart {
  const fits = chartsOfSpec(spec);
  return spec.chart && fits.includes(spec.chart) ? spec.chart : (fits[0] ?? 'table');
}

/** A short text for a spec, for the model's context and the tile's tooltip. */
export function describeSpec(spec: TileSpec): string {
  const parts: string[] = [spec.kind];
  if (spec.workflows?.length) parts.push(spec.workflows.join(', '));
  else if (spec.workflow) parts.push(spec.workflow);
  if (spec.rule) parts.push(`rule ${spec.rule}`);
  if (spec.terminal) parts.push(spec.terminal);
  if (spec.category) parts.push(spec.category);
  if (spec.attr) parts.push(spec.attr);
  if (spec.measure) parts.push(spec.measure);
  if (spec.dimension)
    parts.push(`by ${spec.dimensionWorkflow ? spec.dimensionWorkflow + ' ' : ''}${spec.dimension}`);
  if (spec.groupBy?.length) parts.push(`by ${spec.groupBy.join(', ')}`);
  if (spec.top) parts.push(`top ${spec.top}`);
  if (spec.dimension2)
    parts.push(
      `and ${spec.dimension2Workflow ? spec.dimension2Workflow + ' ' : ''}${spec.dimension2}`,
    );
  if (spec.value) parts.push(spec.value);
  if (spec.kind === 'note') parts.push(`“${(spec.note ?? '').slice(0, 60)}”`);
  else if (spec.kind === 'attention') parts.push('last 24 hours');
  else if (!isStatus(spec.kind))
    parts.push(spec.range ?? (spec.from ? `${spec.from} to ${spec.to}` : 'every row'));
  if (spec.chart) parts.push(`as ${spec.chart}`);
  return parts.join(' · ');
}
