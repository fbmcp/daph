// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The pure side of the map: positions on a flat sheet, what part of it shows, and which circles get a name.

export interface GeoPoint {
  id: string;
  label: string;
  lon: number;
  lat: number;
  /** What the circle's area says. */
  size: number;
  /** Which colour step; null: too few homes for a figure. */
  step: number | null;
  tip: string;
}

/** A house of the user's, or several in one area. */
export interface GeoPin {
  id: string;
  lon: number;
  lat: number;
  label: string;
}

/** The part of the sheet that shows, in sheet units. */
export interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A city is small enough for a flat sheet: a degree of longitude is shorter by the cosine of the latitude. */
export function project(lon: number, lat: number, midLat: number): [number, number] {
  return [lon * Math.cos((midLat * Math.PI) / 180) * 1000, -lat * 1000];
}

/**
 * The view around the areas that hold nearly all homes: a few far desert areas would shrink the city to a dot. The
 * user can still move to them.
 */
export function fit(
  points: readonly { x: number; y: number; size: number }[],
  aspect: number,
): View {
  if (!points.length) return { x: 0, y: 0, w: 1, h: 1 / aspect };
  const total = points.reduce((a, p) => a + p.size, 0) || 1;
  const edge = (axis: 'x' | 'y', share: number): number => {
    let sum = 0;
    const order = [...points].sort((a, b) => a[axis] - b[axis]);
    for (const p of order) if ((sum += p.size) >= total * share) return p[axis];
    return order[order.length - 1]![axis];
  };
  const [x0, x1, y0, y1] = [edge('x', 0.01), edge('x', 0.99), edge('y', 0.01), edge('y', 0.99)];
  const pad = Math.max(x1 - x0, y1 - y0, 1) * 0.08;
  const w = Math.max(x1 - x0 + 2 * pad, (y1 - y0 + 2 * pad) * aspect);
  const h = w / aspect;
  return { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h };
}

/** The view after a zoom around its middle. */
export function zoom(v: View, by: number): View {
  const w = v.w / by;
  const h = v.h / by;
  return { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h };
}

/** A circle's radius in pixels: the area grows with the size, and a narrow map has smaller circles. */
export const radius = (size: number, max: number, width = 800): number =>
  3 +
  23 * Math.min(1, Math.max(0.45, width / 800)) * Math.sqrt(max > 0 ? Math.max(0, size) / max : 0);

/** The names to write, biggest circle first; one that would cover another name, or leave the picture, is left out. */
export function names(
  circles: readonly { id: string; label: string; x: number; y: number; r: number }[],
  width: number,
  height: number,
  most = 16,
): { id: string; label: string; x: number; y: number }[] {
  const taken: { l: number; r: number; t: number; b: number }[] = [];
  const out: { id: string; label: string; x: number; y: number }[] = [];
  for (const c of [...circles].sort((a, b) => b.r - a.r)) {
    if (out.length >= most) break;
    const half = c.label.length * 3.2 + 3;
    const y = c.y + c.r + 12;
    const box = { l: c.x - half, r: c.x + half, t: y - 11, b: y + 3 };
    if (box.l < 0 || box.r > width || box.t < 0 || box.b > height) continue;
    if (taken.some((t) => box.l < t.r && box.r > t.l && box.t < t.b && box.b > t.t)) continue;
    taken.push(box);
    out.push({ id: c.id, label: c.label, x: c.x, y });
  }
  return out;
}

/** The edges between `steps` groups of about the same number of values, each edge once. */
export function edges(values: readonly number[], steps: number): number[] {
  const v = [...values].sort((a, b) => a - b);
  if (!v.length) return [];
  const out: number[] = [];
  for (let i = 1; i < steps; i++) out.push(v[Math.floor((i * v.length) / steps)]!);
  return [...new Set(out)].filter((e) => e > v[0]!);
}

/** Which step a value is in: the number of edges at or below it. */
export const stepOf = (value: number, at: readonly number[]): number =>
  at.filter((e) => value >= e).length;
