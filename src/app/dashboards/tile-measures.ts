// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { MeasureTotalDto, TileAgg, TileSpec } from '../api/generated/models';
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

/** Where a value sits on a spread chart's axis, 0-100. */
export function spreadAxis(rows: readonly RankRow[]): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const r of rows) {
    for (const v of [r.value, r.low, r.high]) {
      if (v === null || v === undefined) continue;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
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
      });
  }
  return rows.sort((a, b) => b.value - a.value).slice(0, limit);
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
