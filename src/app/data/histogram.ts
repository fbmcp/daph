// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { RowHistogramDto } from '../api/generated/models';

/** A histogram with its numbers as typed arrays, ready for the chart. */
export interface Histogram {
  /** Bucket starts, epoch seconds. */
  x: Float64Array;
  bucketSeconds: number;
  total: number;
  series: { key: string | null; total: number; counts: Float64Array }[];
}

/** fbmcp-c's histogram with its numbers as typed arrays. */
export function toHistogram(h: RowHistogramDto): Histogram {
  const n = Number(h.buckets);
  const width = Number(h.bucketSeconds);
  const start = Date.parse(h.start) / 1000;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = start + i * width;
  return {
    x,
    bucketSeconds: width,
    total: Number(h.total),
    series: h.series.map((s) => ({
      key: s.key,
      total: Number(s.total),
      counts: Float64Array.from(s.counts, Number),
    })),
  };
}
