// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { ChartSnapshot } from '../data/models/reports';

/** The light theme's series colours (styles.css --s1..--s8): exports are always printed on white. */
export const SERIES = [
  '#257de0',
  '#f47230',
  '#00b894',
  '#f2a600',
  '#ee7fac',
  '#008a17',
  '#6a4ce2',
  '#ec4647',
];
const INK = '#0a0a0a';
const INK_2 = '#52525b';
const INK_3 = '#8a8a91';
const LINE = '#e7e7e5';
const FONT = 'Roboto, "Helvetica Neue", Arial, sans-serif';

/** A number for an axis or a label: 1.2k, 3.4M, or up to 2 decimals. */
export function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return Number.isInteger(v) ? v.toLocaleString('en') : v.toFixed(2).replace(/\.?0+$/, '');
}

/** Round steps for an axis from 0 (or the lowest value) to the highest. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) max = min + 1;
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

/** A chart size in points; the image is drawn `scale` times larger, so it stays sharp in print. */
export interface ImageSize {
  width: number;
  height: number;
  scale?: number;
}

/**
 * Draws a snapshot as a PNG (a data URL), on white, for the PDF and DOCX exports. A 'number' draws the number and a
 * small trend; 'bars' draws horizontal bars, one group per label; 'lines' draws one line per series. A 'table' has
 * no picture: null.
 */
export function chartImage(
  s: ChartSnapshot,
  size: ImageSize,
  doc: Document = document,
): string | null {
  if (s.shape === 'table') return null;
  const scale = size.scale ?? 3;
  const canvas = doc.createElement('canvas');
  canvas.width = Math.round(size.width * scale);
  canvas.height = Math.round(size.height * scale);
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.scale(scale, scale);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, size.width, size.height);
  g.textBaseline = 'middle';
  if (s.shape === 'number') drawNumber(g, s, size);
  else if (s.shape === 'bars') drawBars(g, s, size);
  else drawLines(g, s, size);
  return canvas.toDataURL('image/png');
}

/** How tall a chart should be for its content: bars grow with their labels. */
export function chartHeight(s: ChartSnapshot, width: number): number {
  if (s.shape === 'number') return 110;
  if (s.shape === 'bars') {
    const rows = Math.min(s.labels.length, 25);
    const groups = Math.max(1, s.series.length);
    return Math.max(80, 30 + rows * (10 + 8 * groups) + legendHeight(s));
  }
  return Math.round(width * 0.42) + legendHeight(s);
}

const legendHeight = (s: ChartSnapshot) => (s.series.length > 1 ? 20 : 0);

function fit(g: CanvasRenderingContext2D, text: string, max: number): string {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}

function legend(
  g: CanvasRenderingContext2D,
  s: ChartSnapshot,
  x: number,
  y: number,
  width: number,
): void {
  if (s.series.length < 2) return;
  g.font = `9px ${FONT}`;
  let at = x;
  s.series.forEach((series, i) => {
    const label = fit(g, series.name, 140);
    const w = 14 + g.measureText(label).width + 14;
    if (at + w > x + width) return;
    g.fillStyle = SERIES[i % SERIES.length];
    g.fillRect(at, y - 4, 9, 9);
    g.fillStyle = INK_2;
    g.textAlign = 'left';
    g.fillText(label, at + 13, y);
    at += w;
  });
}

function drawNumber(g: CanvasRenderingContext2D, s: ChartSnapshot, size: ImageSize): void {
  g.textAlign = 'left';
  g.fillStyle = INK;
  g.font = `600 34px ${FONT}`;
  g.fillText(compact(s.value ?? 0), 4, 34);
  if (s.compare) {
    g.font = `11px ${FONT}`;
    g.fillStyle = INK_2;
    g.fillText(s.compare, 4, 66);
  }
  const values = (s.series[0]?.values ?? []).map((v) => v ?? 0);
  if (values.length < 2) return;
  const x0 = size.width * 0.5;
  const w = size.width - x0 - 4;
  const top = 12;
  const h = size.height - 30;
  const max = Math.max(...values, 1);
  g.strokeStyle = SERIES[0];
  g.lineWidth = 1.6;
  g.beginPath();
  values.forEach((v, i) => {
    const x = x0 + (i / (values.length - 1)) * w;
    const y = top + h - (v / max) * h;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  });
  g.stroke();
}

function drawBars(g: CanvasRenderingContext2D, s: ChartSnapshot, size: ImageSize): void {
  const labels = s.labels.slice(0, 25);
  const groups = Math.max(1, s.series.length);
  const values = s.series.flatMap((x) => x.values.slice(0, 25).map((v) => v ?? 0));
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  g.font = `10px ${FONT}`;
  const labelW = Math.min(
    size.width * 0.32,
    Math.max(...labels.map((l) => g.measureText(l).width), 20) + 8,
  );
  const valueW = 46;
  const x0 = labelW;
  const plotW = size.width - labelW - valueW;
  const barH = 8;
  const rowH = 10 + barH * groups;
  const top = 6;
  const scaleX = (v: number) => x0 + ((v - min) / (max - min || 1)) * plotW;

  labels.forEach((label, i) => {
    const y = top + i * rowH;
    g.fillStyle = INK_2;
    g.textAlign = 'right';
    g.font = `10px ${FONT}`;
    g.fillText(fit(g, label, labelW - 8), labelW - 6, y + (barH * groups) / 2);
    s.series.forEach((series, k) => {
      const v = series.values[i] ?? 0;
      const yb = y + k * barH;
      const a = scaleX(Math.min(0, v));
      const b = scaleX(Math.max(0, v));
      g.fillStyle = SERIES[k % SERIES.length];
      g.fillRect(a, yb + 1, Math.max(1, b - a), barH - 2);
      g.fillStyle = INK;
      g.textAlign = 'left';
      g.font = `9px ${FONT}`;
      g.fillText(compact(v), b + 4, yb + barH / 2);
    });
  });
  g.strokeStyle = LINE;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(scaleX(0), top - 2);
  g.lineTo(scaleX(0), top + labels.length * rowH - 4);
  g.stroke();
  legend(g, s, 0, size.height - 9, size.width);
}

function drawLines(g: CanvasRenderingContext2D, s: ChartSnapshot, size: ImageSize): void {
  const n = s.labels.length;
  const all = s.series.flatMap((x) => x.values.filter((v): v is number => v !== null));
  if (!n || !all.length) {
    g.fillStyle = INK_3;
    g.font = `11px ${FONT}`;
    g.textAlign = 'center';
    g.fillText('No data in this period', size.width / 2, size.height / 2);
    return;
  }
  const ticks = niceTicks(Math.min(0, ...all), Math.max(...all));
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  g.font = `9px ${FONT}`;
  const axisW = Math.max(...ticks.map((t) => g.measureText(compact(t)).width)) + 8;
  const left = axisW;
  const right = size.width - 6;
  const top = 8;
  const bottom = size.height - 18 - legendHeight(s);
  const x = (i: number) => left + (n === 1 ? (right - left) / 2 : (i / (n - 1)) * (right - left));
  const y = (v: number) => bottom - ((v - lo) / (hi - lo || 1)) * (bottom - top);

  g.lineWidth = 1;
  for (const t of ticks) {
    g.strokeStyle = LINE;
    g.beginPath();
    g.moveTo(left, y(t));
    g.lineTo(right, y(t));
    g.stroke();
    g.fillStyle = INK_3;
    g.textAlign = 'right';
    g.fillText(compact(t), left - 5, y(t));
  }
  // At most 6 time labels, evenly spaced, the first and the last included.
  const every = Math.max(1, Math.ceil(n / 6));
  g.textAlign = 'center';
  for (let i = 0; i < n; i += every) {
    g.fillStyle = INK_3;
    g.fillText(s.labels[i].slice(0, 16), x(i), bottom + 10);
  }

  s.series.forEach((series, k) => {
    g.strokeStyle = SERIES[k % SERIES.length];
    g.lineWidth = 1.5;
    g.beginPath();
    let open = false;
    series.values.forEach((v, i) => {
      if (v === null) {
        open = false;
        return;
      }
      if (open) g.lineTo(x(i), y(v));
      else g.moveTo(x(i), y(v));
      open = true;
    });
    g.stroke();
    if (n === 1 && series.values[0] !== null) {
      g.fillStyle = SERIES[k % SERIES.length];
      g.beginPath();
      g.arc(x(0), y(series.values[0]!), 3, 0, Math.PI * 2);
      g.fill();
    }
  });
  legend(g, s, left, size.height - 9, right - left);
}
