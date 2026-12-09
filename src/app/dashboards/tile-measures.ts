// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type {
  JoinCellDto,
  JoinCohortDto,
  JoinGroupDto,
  JoinRequest,
  MeasureTotalDto,
  TileAgg,
  TileSpec,
} from '../api/generated/models';
import type { CohortData, CohortRow } from '../charts/cohort-chart';
import type { GridData } from '../charts/grid-chart';
import { dateParam } from '../graphs/view';
import { SOURCE_DIMENSION } from '../graphs/measures';
import type { Range, RankRow } from './tile-data';

/** Measure tiles read every row, with or without a time, unless they have a range (docs/features/dashboards.md). */
export function isMeasureKind(kind: TileSpec['kind']): boolean {
  return kind === 'measures' || kind === 'measureSpread';
}

/** A measure tile's value per dimension value: its own, or the mean (the row count without a measure). */
export function measureAgg(spec: Pick<TileSpec, 'measure' | 'agg'>): Exclude<TileAgg, null> {
  if (!spec.measure) return 'n';
  return spec.agg && spec.agg !== 'last' ? spec.agg : 'avg';
}

/** True when the values add up, so a pie or donut can show each one's share. */
export function measureAddsUp(spec: Pick<TileSpec, 'measure' | 'agg'>): boolean {
  const agg = measureAgg(spec);
  return agg === 'n' || agg === 'sum';
}

/** What the value column holds: "Rows", "Average grade", "90th percentile of grade"… */
export function measureWhat(spec: Pick<TileSpec, 'measure' | 'agg'>): string {
  const m = spec.measure ?? '';
  switch (measureAgg(spec)) {
    case 'n':
      return m ? `Rows with ${m}` : 'Rows';
    case 'sum':
      return `Total ${m}`;
    case 'min':
      return `Lowest ${m}`;
    case 'max':
      return `Highest ${m}`;
    case 'median':
      return `Median ${m}`;
    case 'p90':
      return `90th percentile of ${m}`;
    default:
      return `Average ${m}`;
  }
}

/** The dimension's name in a table head. */
export function dimensionName(spec: Pick<TileSpec, 'dimension'>, sourceLabel = 'Source'): string {
  if (!spec.dimension) return 'Rows';
  return spec.dimension === SOURCE_DIMENSION ? sourceLabel : spec.dimension;
}

/** fbmcp-c's sort for an agg. Percentiles have none: the largest groups are read and ranked here. */
export function measureSort(agg: Exclude<TileAgg, null>): string {
  switch (agg) {
    case 'avg':
      return 'mean';
    case 'sum':
    case 'min':
    case 'max':
      return agg;
    default:
      return 'n';
  }
}

function valueOf(t: MeasureTotalDto, agg: Exclude<TileAgg, null>): number | null {
  const raw =
    agg === 'n'
      ? t.n
      : agg === 'sum'
        ? t.sum
        : agg === 'min'
          ? t.min
          : agg === 'max'
            ? t.max
            : agg === 'median'
              ? t.p50
              : agg === 'p90'
                ? t.p90
                : t.mean;
  const n = raw === null || raw === undefined ? NaN : Number(raw);
  return Number.isFinite(n) ? n : null;
}

function finite(v: unknown): number | null {
  const n = v === null || v === undefined ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** The largest non-negative value in a ranking, for scaling horizontal bars. */
export function rankMax(rows: readonly RankRow[]): number {
  let max = 0;
  for (const r of rows) if (r.value > max) max = r.value;
  return max;
}

/** Width (0-100%) of a horizontal ranking bar against `max`. */
export function rankBarPct(value: number, max: number): number {
  return max > 0 && value > 0 ? Math.min(100, (100 * value) / max) : 0;
}

/** Where a value sits on a spread chart's axis, 0-100. Includes `overall` so the reference line stays on the track. */
export function spreadAxis(
  rows: readonly RankRow[],
  overall?: number | null,
): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const r of rows) {
    for (const v of [r.value, r.low, r.high]) {
      if (v === null || v === undefined) continue;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  }
  if (overall !== null && overall !== undefined && Number.isFinite(overall)) {
    min = Math.min(min, overall);
    max = Math.max(max, overall);
  }
  if (!Number.isFinite(min)) return { min: 0, max: 1 };
  return max > min ? { min, max } : { min: min - 1, max: max + 1 };
}

/** A value's place on the axis, in percent. */
export function spreadPos(v: number, axis: { min: number; max: number }): number {
  return (100 * (v - axis.min)) / (axis.max - axis.min);
}

/** Dimension values by the tile's value, highest first; values without one (no valid number) are left out. */
export function measureRanking(
  items: readonly MeasureTotalDto[],
  agg: Exclude<TileAgg, null>,
  limit: number,
  order?: readonly string[],
): RankRow[] {
  const rows: RankRow[] = [];
  for (const t of items) {
    const value = valueOf(t, agg);
    if (value !== null)
      rows.push({
        name: t.value || 'All rows',
        value,
        delta: null,
        low: finite(t.p10),
        high: finite(t.p90),
        n: finite(t.n),
      });
  }
  return topInNaturalOrder(rows, limit, order);
}

/** The value of a grouped tile's stats under its agg, or null. */
export function groupStat(
  s: JoinGroupDto['stats'][string] | undefined,
  agg: 'avg' | 'median' | 'min' | 'max' | 'n',
): number | null {
  const raw =
    agg === 'n'
      ? s?.n
      : agg === 'avg'
        ? s?.mean
        : agg === 'median'
          ? s?.median
          : agg === 'min'
            ? s?.min
            : s?.max;
  return finite(raw);
}

/**
 * Where a name sits on a scale it names: "< 2 h" 1.5, "2-5 h" 2, "5-10 h" 5, "> 10 h" 10.5, "3" 3. Null when the name
 * does not start with a number, so it has no natural place.
 */
export function ordinalKey(name: string): number | null {
  const m = /^\s*([<>≤≥]=?)?\s*(-?\d+(?:[.,]\d+)?)/.exec(name);
  if (!m) return null;
  const n = Number(m[2].replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  return m[1]?.startsWith('<') || m[1]?.startsWith('≤') ? n - 0.5 : m[1] ? n + 0.5 : n;
}

/**
 * The `limit` highest values, shown in the order of the scale when every name sits on one ("< 2 h" before "2-5 h"),
 * so a trend reads left to right; otherwise highest first.
 */
export function topInNaturalOrder(
  rows: RankRow[],
  limit: number,
  order?: readonly string[],
): RankRow[] {
  const top = [...rows].sort((a, b) => b.value - a.value).slice(0, limit);
  if (order?.length) {
    // The workflow's own order (dataset.order); values it does not list go last, by value.
    const at = (n: string) => {
      const i = order.indexOf(n);
      return i < 0 ? order.length : i;
    };
    return top.sort((a, b) => at(a.name) - at(b.name));
  }
  const keys = top.map((r) => ordinalKey(r.name));
  if (top.length < 2 || keys.some((k) => k === null)) return top;
  return top
    .map((r, i) => ({ r, k: keys[i] as number }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.r);
}

/** The agg a tile grouped by another workflow's dimension takes over its subjects: avg, median, min, max or n (the subjects). */
export function groupedAgg(spec: Pick<TileSpec, 'agg'>): 'avg' | 'median' | 'min' | 'max' | 'n' {
  const a = spec.agg;
  return a === 'median' || a === 'min' || a === 'max' || a === 'n' ? a : 'avg';
}

/** The join fbmcp-c answers a tile with `dimensionWorkflow`: each subject's average of the measure, grouped by its dimension value. */
export function groupedJoin(spec: TileSpec, days: { From?: string; To?: string }): JoinRequest {
  return {
    columns: [
      { name: 'value', workflow: spec.workflow ?? '', kind: 'mean', field: spec.measure ?? '' },
      {
        name: 'group',
        workflow: spec.dimensionWorkflow ?? '',
        kind: 'dimension',
        field: spec.dimension ?? '',
      },
    ],
    groupBy: 'group',
    from: days.From ?? null,
    to: days.To ?? null,
  };
}

/** The join fbmcp-c answers a "who are the best" tile with: the subjects ranked by their average of the measure, and the groups of everyone. */
export function topJoin(spec: TileSpec, days: { From?: string; To?: string }): JoinRequest {
  const own = spec.workflow ?? '';
  return {
    columns: [
      { name: 'value', workflow: own, kind: 'mean', field: spec.measure ?? '' },
      {
        name: 'group',
        workflow: spec.dimensionWorkflow || own,
        kind: 'dimension',
        field: spec.dimension ?? '',
      },
    ],
    groupBy: 'group',
    sort: 'value',
    desc: true,
    top: spec.top ?? 10,
    from: days.From ?? null,
    to: days.To ?? null,
  };
}

/**
 * The top group against everyone, by value of the factor. Values are the ones with the most subjects (at most
 * `limit`), in the workflow's order, else the scale their names sit on, else the most common among the top first.
 */
export function cohortData(
  groups: readonly JoinGroupDto[],
  cohort: JoinCohortDto | null | undefined,
  limit: number,
  labels: { factor: string; measure: string },
  order?: readonly string[],
): CohortData {
  const top = new Map(
    (cohort?.groups ?? []).map((g) => [g.value ?? 'No value', Number(g.subjects)]),
  );
  let rows: CohortRow[] = groups.map((g) => ({
    name: g.value ?? 'No value',
    all: Number(g.subjects),
    top: top.get(g.value ?? 'No value') ?? 0,
  }));
  rows = rows.sort((a, b) => b.all - a.all).slice(0, limit);
  const keys = rows.map((r) => ordinalKey(r.name));
  if (order?.length) {
    const at = (n: string) => (order.includes(n) ? order.indexOf(n) : order.length);
    rows.sort((a, b) => at(a.name) - at(b.name));
  } else if (rows.length > 1 && keys.every((k) => k !== null)) {
    rows = rows
      .map((r, i) => ({ r, k: keys[i] as number }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.r);
  } else {
    rows.sort((a, b) => b.top - a.top || b.all - a.all);
  }
  const allTotal = groups.reduce((a, g) => a + Number(g.subjects), 0);
  const topTotal = Number(cohort?.subjects ?? 0);
  return {
    rows,
    allTotal,
    topTotal,
    topLabel: `Top ${topTotal} by ${labels.measure}`,
    factor: labels.factor,
  };
}

/** The most columns a two-factor grid shows. */
export const MAX_GRID_COLS = 12;

/** The join fbmcp-c answers a two-factor tile with: each subject's average of the measure, and its value of both dimensions. */
export function crossJoin(spec: TileSpec, days: { From?: string; To?: string }): JoinRequest {
  const own = spec.workflow ?? '';
  return {
    columns: [
      { name: 'value', workflow: own, kind: 'mean', field: spec.measure ?? '' },
      {
        name: 'group',
        workflow: spec.dimensionWorkflow || own,
        kind: 'dimension',
        field: spec.dimension ?? '',
      },
      {
        name: 'group2',
        workflow: spec.dimension2Workflow || own,
        kind: 'dimension',
        field: spec.dimension2 ?? '',
      },
    ],
    groupBy: 'group',
    groupBy2: 'group2',
    from: days.From ?? null,
    to: days.To ?? null,
  };
}

/**
 * The cells of a two-factor tile as a grid. Rows and columns follow the scale their names sit on ("< 2 h" before
 * "2-5 h"); other names go from the lowest average to the highest, so a pattern reads as a gradient. Subjects without
 * a value for either factor are left out, and a pair nobody has is an empty cell.
 */
export function crossGrid(
  cells: readonly JoinCellDto[],
  overall: number | null,
  agg: 'avg' | 'median' | 'min' | 'max' | 'n',
  labels: { row: string; col: string },
  limits: { rows: number; cols: number } = { rows: 10, cols: MAX_GRID_COLS },
  orders: { rows?: readonly string[]; cols?: readonly string[] } = {},
): GridData {
  const all = cells
    .map((c) => ({ c, v: groupStat(c.stats['value'], agg), n: finite(c.subjects) }))
    .filter((x) => x.c.value !== null && x.c.value2 !== null);
  // A wide grid is unreadable: keep the values with the most subjects, and count what is left out.
  const biggest = (key: (x: (typeof all)[number]) => string, keep: number): Set<string> => {
    const size = new Map<string, number>();
    for (const x of all) size.set(key(x), (size.get(key(x)) ?? 0) + (x.n ?? 1));
    return new Set(
      [...size]
        .sort((a, b) => b[1] - a[1])
        .slice(0, keep)
        .map(([k]) => k),
    );
  };
  const keepRows = biggest((x) => x.c.value as string, limits.rows);
  const keepCols = biggest((x) => x.c.value2 as string, limits.cols);
  const used = all.filter(
    (x) => keepRows.has(x.c.value as string) && keepCols.has(x.c.value2 as string),
  );
  const total = new Set(all.map((x) => x.c.value)).size + new Set(all.map((x) => x.c.value2)).size;
  const order = (key: (x: (typeof used)[number]) => string, own?: readonly string[]): string[] => {
    const names = [...new Set(used.map(key))];
    if (own?.length) {
      // The workflow's own order (dataset.order); values it does not list go last.
      const at = (n: string) => (own.includes(n) ? own.indexOf(n) : own.length);
      return names.sort((a, b) => at(a) - at(b) || a.localeCompare(b));
    }
    const keys = names.map((n) => ordinalKey(n));
    if (keys.every((k) => k !== null)) {
      return names
        .map((n, i) => ({ n, k: keys[i] as number }))
        .sort((a, b) => a.k - b.k)
        .map((x) => x.n);
    }
    // Weighted mean of the cells in each line, lowest first.
    const mean = (n: string) => {
      const mine = used.filter((x) => key(x) === n && x.v !== null);
      const w = mine.reduce((a, x) => a + (x.n ?? 1), 0);
      return w ? mine.reduce((a, x) => a + (x.v as number) * (x.n ?? 1), 0) / w : 0;
    };
    return names.sort((a, b) => mean(a) - mean(b) || a.localeCompare(b));
  };
  const rows = order((x) => x.c.value as string, orders.rows);
  const cols = order((x) => x.c.value2 as string, orders.cols);
  const values: (number | null)[][] = rows.map(() => cols.map(() => null));
  const n: (number | null)[][] = rows.map(() => cols.map(() => null));
  for (const x of used) {
    const i = rows.indexOf(x.c.value as string);
    const j = cols.indexOf(x.c.value2 as string);
    values[i][j] = x.v;
    n[i][j] = x.n;
  }
  return {
    rowLabel: labels.row,
    colLabel: labels.col,
    rows,
    cols,
    values,
    n,
    overall,
    leftOut: total - rows.length - cols.length,
  };
}

/** The groups of a grouped tile by its agg over the subjects; a group with no number is left out. `n` is its subjects. */
export function groupedRanking(
  groups: readonly JoinGroupDto[],
  agg: 'avg' | 'median' | 'min' | 'max' | 'n',
  limit: number,
  order?: readonly string[],
): RankRow[] {
  const rows: RankRow[] = [];
  for (const g of groups) {
    const value = groupStat(g.stats['value'], agg);
    if (value !== null)
      rows.push({
        name: g.value ?? 'No value',
        value,
        delta: null,
        low: null,
        high: null,
        n: finite(g.subjects),
      });
  }
  return topInNaturalOrder(rows, limit, order);
}

/** The UTC days fbmcp-c reads for a range: its first day, and the day after its last. */
export function measureDays(range: Range | null): { From?: string; To?: string } {
  if (!range) return {};
  return {
    From: dateParam(range.from),
    To: dateParam(Math.max(range.from, range.to - 1) + 86_400),
  };
}

/** A measure tile with no range reads every row. */
export const EVERY_ROW: Range = { from: 0, to: 0, days: null, label: 'Every row' };
