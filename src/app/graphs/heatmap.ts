// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Explore with all workflows: one row per workflow, one cell per bucket, each cell against that workflow's own usual
// bucket. Nothing is added across workflows, and a quiet workflow's spike
// is as visible as a busy one's.

import { ChartData } from '../charts/time-chart';
import { resolveThresholds, Thresholds } from '../overview/attention';
import { DAY } from './view';

export interface HeatCell {
  /** The bucket, epoch seconds: [from, to). */
  from: number;
  to: number;
  value: number;
  /** What this bucket usually holds: the row's usual, or the same time the day before. */
  usual: number;
  /** The value against `usual`; null when it is 0. */
  ratio: number | null;
  /** `high`: past the events thresholds, scaled to the bucket. `none`: no events at all. */
  level: 'none' | 'usual' | 'high';
  /** How strong the cell is drawn, 0 to 1. */
  alpha: number;
}

export interface HeatRow {
  label: string;
  total: number;
  /** The usual bucket: the median of the row's buckets (the mean when the median is 0). */
  usual: number;
  cells: HeatCell[];
  /** The highest ratio of a `high` cell; 0 when the row has none. The rows sort by it. */
  score: number;
}

/** A score for a cell with events where the row usually has none. */
const NEW_SCORE = 100;
/** By default, a bucket shorter than a day needs at least this many extra events, so a quiet hour's few events stay grey. */
const MIN_EXTRA_FLOOR = 5;

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * A row's usual bucket: the median of the buckets from its first to its last event (the mean when that is 0).
 * Empty buckets before and after are left out: they are time without data (logs not collected yet), not quiet time,
 * and would make every busy bucket look unusual.
 */
function rowUsual(counts: number[]): number {
  const first = counts.findIndex((v) => v > 0);
  if (first < 0) return 0;
  let last = counts.length - 1;
  while (counts[last] <= 0) last--;
  const span = counts.slice(first, last + 1);
  return median(span) || span.reduce((a, b) => a + b, 0) / span.length;
}

/**
 * Each bucket as the busiest of itself and its two neighbours: a rhythm shifted by a bucket, or one quiet bucket the
 * day before, does not make a usual bucket look unusual.
 */
function nearMax(values: number[]): number[] {
  return values.map((_, i) => Math.max(...values.slice(Math.max(0, i - 1), i + 2)));
}

/**
 * One row per workflow of a chart (its "Other" series left out), the most unusual first, then by name.
 *
 * What a cell is compared with:
 * - Without `dayBefore` (days): the row's usual bucket, the median of its buckets with data (`rowUsual`).
 * - With `dayBefore` (the same buckets one day earlier, for ranges under 3 days): that bucket the day before, or
 *   its busier neighbour. Within a day the events follow a daily rhythm, so the median of the day would call every busy afternoon
 *   unusual.
 *
 * A cell is `high` when it holds at least EVENTS_RATIO times what it is compared with, and EVENTS_MIN_EXTRA more
 * events scaled to the bucket's length (at least MIN_EXTRA_FLOOR under a day): the Overview's rule for a day,
 * applied to any bucket. `thresholds` replaces those two.
 */
export function heatRows(
  c: ChartData,
  dayBefore?: ChartData,
  thresholds: Partial<Thresholds> = {},
  minExtraFloor: number = MIN_EXTRA_FLOOR,
): HeatRow[] {
  const { eventsRatio, eventsMinExtra } = resolveThresholds(null, thresholds);
  const scaled = (eventsMinExtra * c.bucketSeconds) / DAY;
  const minExtra = c.bucketSeconds >= DAY ? Math.max(1, scaled) : Math.max(minExtraFloor, scaled);
  return c.series
    .filter((s) => !s.other)
    .map((s): HeatRow => {
      const counts = Array.from(s.counts);
      const total = counts.reduce((a, b) => a + b, 0);
      const before = dayBefore?.series.find((b) => b.label === s.label && !b.other);
      const usualOf = before
        ? nearMax(counts.map((_, i) => before.counts[i] ?? 0))
        : counts.map(() => rowUsual(counts));
      const usual = median(usualOf);
      let score = 0;
      const cells = counts.map((value, i): HeatCell => {
        const from = c.x[i];
        const to = from + c.bucketSeconds;
        const usual = usualOf[i];
        if (value <= 0)
          return {
            from,
            to,
            value: 0,
            usual,
            ratio: usual > 0 ? 0 : null,
            level: 'none',
            alpha: 0,
          };
        const ratio = usual > 0 ? value / usual : null;
        const high = value - usual >= minExtra && (ratio === null || ratio >= eventsRatio);
        if (high) {
          const r = ratio ?? NEW_SCORE;
          score = Math.max(score, r);
          // 2× is clearly red; 8× and more is full strength.
          return {
            from,
            to,
            value,
            usual,
            ratio,
            level: 'high',
            alpha: 0.4 + 0.6 * Math.min(1, Math.log2(r / eventsRatio) / 2),
          };
        }
        // Around the usual: grey, darker with more events, so the row's own shape still shows.
        return {
          from,
          to,
          value,
          usual,
          ratio,
          level: 'usual',
          alpha: 0.1 + 0.35 * Math.min(1, (ratio ?? 1) / eventsRatio),
        };
      });
      return { label: s.label, total, usual, cells, score };
    })
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
}
