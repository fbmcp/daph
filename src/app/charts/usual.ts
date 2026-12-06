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

/** The usual of every bucket of a short range: the same time of day on earlier days (one value per bucket). */
export interface UsualSeries {
  low: Float64Array;
  mid: Float64Array;
  high: Float64Array;
}

/** A bucket is usual only when this many earlier days have data for it, and so is the whole series. */
export const USUAL_MIN_DAYS = 3;

/**
 * The usual of each bucket under 3 days, from the same buckets on earlier days (`days`: each day's counts, aligned
 * with the buckets on screen). Days without any data (logs not collected yet) are left out. A bucket's band is the
 * middle half of those days, like `usualBand`. Null with fewer than USUAL_MIN_DAYS days of data.
 */
export function usualByBucket(days: readonly ArrayLike<number>[]): UsualSeries | null {
  const present = days.filter((d) => Array.from(d).some((v) => v > 0));
  if (present.length < USUAL_MIN_DAYS) return null;
  const n = Math.min(...present.map((d) => d.length));
  const out = { low: new Float64Array(n), mid: new Float64Array(n), high: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    const values = present.map((d) => (Number.isFinite(d[i]) ? d[i] : 0)).sort((a, b) => a - b);
    out.low[i] = quantile(values, 0.25);
    out.mid[i] = quantile(values, 0.5);
    out.high[i] = quantile(values, 0.75);
  }
  return out;
}

/** Adds up series of the same length, bucket by bucket (the total over outcomes or workflows). */
export function sumCounts(series: readonly ArrayLike<number>[]): Float64Array {
  const out = new Float64Array(Math.max(0, ...series.map((s) => s.length)));
  for (const s of series)
    for (let i = 0; i < s.length; i++) out[i] += Number.isFinite(s[i]) ? s[i] : 0;
  return out;
}

/** How many earlier days a short range looks back on for its usual. */
export const USUAL_LOOKBACK_DAYS = 7;

/**
 * The usual of a range under 3 days: `load(shiftSeconds)` reads the same buckets one day earlier, two days earlier,
 * and so on, up to USUAL_LOOKBACK_DAYS (one request each, in parallel). A day that fails to load is left out.
 */
export async function usualOfEarlierDays(
  load: (shiftSeconds: number) => Promise<ArrayLike<number>>,
): Promise<UsualSeries | null> {
  const shifts = Array.from({ length: USUAL_LOOKBACK_DAYS }, (_, k) => (k + 1) * 86_400);
  const days = await Promise.allSettled(shifts.map(load));
  return usualByBucket(days.flatMap((d) => (d.status === 'fulfilled' ? [d.value] : [])));
}
