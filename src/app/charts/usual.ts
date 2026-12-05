// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The usual band behind a chart (docs/plans/data-viz-simplification.md, D6): where most days fall, so "is this
// normal?" is answered without reading numbers.

/** The usual bucket: the middle half of the buckets (`low` to `high`) and their median. */
export interface UsualBand {
  low: number;
  mid: number;
  high: number;
}

/** Fewer buckets with data than this, and there is no band: a "usual" of three days says little. */
export const USUAL_MIN_BUCKETS = 5;

/** The q-quantile (0 to 1) of sorted values, between the two nearest values. */
function quantile(sorted: readonly number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

/**
 * The usual band of one series: the 25th to the 75th percentile of its buckets, and the median. The empty buckets
 * before the first and after the last bucket with data are left out: they are time without data (logs not collected
 * yet), not quiet time. Null with fewer than USUAL_MIN_BUCKETS buckets left.
 *
 * Percentiles, not the mean: one big spike in the range moves the mean, not the middle half.
 */
export function usualBand(counts: ArrayLike<number>): UsualBand | null {
  const values = Array.from(counts, (v) => (Number.isFinite(v) ? v : 0));
  const first = values.findIndex((v) => v > 0);
  if (first < 0) return null;
  let last = values.length - 1;
  while (values[last] <= 0) last--;
  const span = values.slice(first, last + 1).sort((a, b) => a - b);
  if (span.length < USUAL_MIN_BUCKETS) return null;
  return { low: quantile(span, 0.25), mid: quantile(span, 0.5), high: quantile(span, 0.75) };
}
