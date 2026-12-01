// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

export interface BarSegment {
  /** Series index in ChartData.series. */
  seriesIndex: number;
  /** Offset in pixels from the bottom of the bar (0 = baseline). */
  bottom: number;
  /** Segment height in pixels. */
  height: number;
}

/**
 * Computes stacked bar segment positions (bottom-up) for one bucket, guaranteeing every non-zero
 * series at least `minSegPx` pixels of visible height while keeping the total bar height exact.
 * Series are stacked from last index (bottom) to index 0 (top), matching the legend/tooltip order.
 */
export function stackedSegments(
  counts: readonly number[],
  barHeight: number,
  minSegPx: number,
): BarSegment[] {
  let total = 0;
  let nonZero = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > 0) {
      total += counts[i];
      nonZero++;
    }
  }
  if (total <= 0 || nonZero === 0) return [];

  const clampedBar = Math.max(minSegPx, barHeight);
  const floor = Math.min(minSegPx, clampedBar / nonZero);
  const remaining = Math.max(0, clampedBar - nonZero * floor);

  const out: BarSegment[] = [];
  let y = 0;
  for (let s = counts.length - 1; s >= 0; s--) {
    const c = counts[s];
    if (c <= 0) continue;
    const h = floor + remaining * (c / total);
    out.push({ seriesIndex: s, bottom: y, height: h });
    y += h;
  }
  return out;
}

/**
 * Computes the left offset (relative to bucket center) and width for series `seriesIndex`
 * in a side-by-side grouped bar cluster of `seriesCount` series.
 */
export function groupedBarSlot(
  seriesIndex: number,
  seriesCount: number,
  groupWidth: number,
  innerGap: number,
): { offsetLeft: number; width: number } {
  const n = Math.max(1, seriesCount);
  const gap = groupWidth >= n * 4 * Math.max(1, innerGap) ? innerGap : 0;
  const width = Math.max(1, (groupWidth - gap * (n - 1)) / n);
  const totalWidth = width * n + gap * (n - 1);
  const offsetLeft = -totalWidth / 2 + seriesIndex * (width + gap);
  return { offsetLeft, width };
}
