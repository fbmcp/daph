// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Pure geometry for the charts that are not over time: pie slices and histogram bins.

/** One pie slice as an SVG path in a 100 × 100 box, and its share of the whole (0-1). */
export interface Arc {
  d: string;
  share: number;
}

/**
 * Pie (inner = 0) or donut slices for the values, clockwise from the top. Zero and negative values get an empty
 * path. A slice of the whole is drawn as two half circles, since one SVG arc cannot be a full circle.
 */
export function pieArcs(values: number[], inner = 0): Arc[] {
  const total = values.reduce((a, v) => a + Math.max(0, v), 0);
  const R = 50;
  const r = Math.max(0, Math.min(R - 1, inner));
  let angle = 0;
  return values.map((v) => {
    const share = total > 0 ? Math.max(0, v) / total : 0;
    if (share === 0) return { d: '', share };
    const start = angle;
    angle += share * 2 * Math.PI;
    if (share >= 0.9999) {
      const ring = `M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z`;
      const hole =
        r > 0 ? `M50 ${50 - r}A${r} ${r} 0 1 0 50 ${50 + r}A${r} ${r} 0 1 0 50 ${50 - r}Z` : '';
      return { d: ring + hole, share };
    }
    const large = share > 0.5 ? 1 : 0;
    const p = (rad: number, a: number) =>
      `${fix(50 + rad * Math.sin(a))} ${fix(50 - rad * Math.cos(a))}`;
    const d =
      r > 0
        ? `M${p(R, start)}A${R} ${R} 0 ${large} 1 ${p(R, angle)}L${p(r, angle)}A${r} ${r} 0 ${large} 0 ${p(r, start)}Z`
        : `M50 50L${p(R, start)}A${R} ${R} 0 ${large} 1 ${p(R, angle)}Z`;
    return { d, share };
  });
}

const fix = (n: number) => Math.round(n * 100) / 100;

/** A histogram band: values from `from` (inclusive) to `to` (exclusive; the last band includes `to`). */
export interface Bin {
  from: number;
  to: number;
  count: number;
}

/**
 * Bands of a round width ("nice" steps of 1, 2 or 5 × 10^n) over the values, about √n of them (5 to 12), and how
 * many values fall in each. NaN values are left out.
 */
export function histogramBins(values: number[], maxBins = 12): Bin[] {
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length === 0) return [];
  const min = Math.min(...v);
  const max = Math.max(...v);
  if (min === max) return [{ from: min, to: max, count: v.length }];
  const target = Math.max(5, Math.min(maxBins, Math.ceil(Math.sqrt(v.length))));
  const step = niceStep((max - min) / target);
  const start = Math.floor(min / step) * step;
  const n = Math.max(1, Math.ceil((max - start) / step + 1e-9));
  const bins: Bin[] = Array.from({ length: n }, (_, i) => ({
    from: start + i * step,
    to: start + (i + 1) * step,
    count: 0,
  }));
  for (const x of v) bins[Math.min(n - 1, Math.floor((x - start) / step))].count++;
  return bins;
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
