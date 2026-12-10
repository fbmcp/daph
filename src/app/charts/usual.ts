// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The usual band behind a chart: where most days fall, so "is this
// normal?" is answered without reading numbers.

/** The usual bucket: the middle half of the buckets (`low` to `high`) and their median. */
export interface UsualBand {
  low: number;
  mid: number;
  high: number;
}

/** The usual of every bucket of a short range: the same time of day on earlier days (one value per bucket). */
export interface UsualSeries {
  low: Float64Array;
  mid: Float64Array;
  high: Float64Array;
}
