// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Pure logic of AI-mode tiles: resolve a tile spec's range, and turn fbmcp-c's answers into what a tile draws.
// The rules of a spec are fbmcp-c's (docs/features/dashboards.md in fbmcp-c); this file only reads valid specs.

import { CategorySeriesDto, CategoryTotalDto, SummaryTotalDto, TileSpec } from '../api/generated/models';
import { ChartData } from '../charts/time-chart';

export const DAY = 86_400;

/** A resolved range: [from, to) in epoch seconds. `days` is set for whole-day ranges (today, last_Nd ...). */
export interface Range {
  from: number;
  to: number;
  days: number | null;
  label: string;
}

/**
 * Resolves a spec's range at `now` (epoch seconds), with fbmcp-query's rules, so the model and the tile mean the same
 * days: last_Nd = the N most recent UTC calendar days including today; last_Nh = the last N hours.
 */
export function resolveRange(spec: Pick<TileSpec, 'range' | 'from' | 'to'>, now: number): Range {
  if (!spec.range && spec.from && spec.to) {
    const from = Date.parse(spec.from) / 1000;
    const to = Date.parse(spec.to) / 1000;
    return { from, to, days: null, label: `${dayLabel(from)} to ${dayLabel(to - 1)}` };
  }
  const today = Math.floor(now / DAY) * DAY;
  const r = (spec.range ?? 'last_7d').trim().toLowerCase();
  if (r === 'today') return { from: today, to: now, days: 1, label: 'Today' };
  if (r === 'yesterday') return { from: today - DAY, to: today, days: 1, label: 'Yesterday' };
  const m = /^last_(\d{1,4})([dh])$/.exec(r === 'last_week' ? 'last_7d' : r);
  if (!m) return { from: today - 6 * DAY, to: now, days: 7, label: 'Last 7 days' };
  const n = Number(m[1]);
  if (m[2] === 'd') {
    return { from: today - (n - 1) * DAY, to: now, days: n, label: n === 1 ? 'Today' : `Last ${n} days` };
  }
  return { from: now - n * 3600, to: now, days: null, label: n === 1 ? 'Last hour' : `Last ${n} hours` };
}

/** The range of the same length just before: N whole days for day ranges, the same duration otherwise. */
export function previousRange(r: Range): Range {
  if (r.days !== null) {
    const from = r.from - r.days * DAY;
    return { from, to: r.from, days: r.days, label: 'the period before' };
  }
  const length = r.to - r.from;
  return { from: r.from - length, to: r.from, days: null, label: 'the period before' };
}

export const iso = (s: number): string => new Date(s * 1000).toISOString();

function dayLabel(s: number): string {
  return new Date(s * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** A number tile: the total, its daily values, and the total before when compared. */
export interface TotalView {
  total: number;
  days: { x: number; value: number }[];
  previous: number | null;
}

export function totalView(rows: SummaryTotalDto[], previous: SummaryTotalDto[] | null, r: Range): TotalView {
  const byDay = new Map<number, number>();
  for (const row of rows) {
    if (!row.day) continue;
    const x = Date.parse(row.day + 'T00:00:00Z') / 1000;
    byDay.set(x, (byDay.get(x) ?? 0) + Number(row.matched));
  }
  const days: { x: number; value: number }[] = [];
  for (let x = Math.floor(r.from / DAY) * DAY; x < r.to; x += DAY) days.push({ x, value: byDay.get(x) ?? 0 });
  return {
    total: sum(rows.map((row) => Number(row.matched))),
    days,
    previous: previous === null ? null : sum(previous.map((row) => Number(row.matched))),
  };
}

/** One ranked line: a terminal or a category value, with its change when compared. */
export interface RankRow {
  name: string;
  value: number;
  delta: number | null;
}

/** Terminals by matches, most first; with `previous`, each terminal's change. */
export function terminalRanking(rows: SummaryTotalDto[], previous: SummaryTotalDto[] | null, limit: number): RankRow[] {
  const before = new Map<string, number>();
  for (const p of previous ?? []) before.set(p.terminal ?? '', Number(p.matched));
  return rows
    .filter((row) => row.terminal)
    .map((row) => ({
      name: row.terminal!,
      value: Number(row.matched),
      delta: previous === null ? null : Number(row.matched) - (before.get(row.terminal!) ?? 0),
    }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function categoryRanking(rows: CategoryTotalDto[], limit: number): RankRow[] {
  return rows
    .map((row) => ({ name: row.value, value: Number(row.matched), delta: null }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

/** Category values per UTC day as bars: the top values, and "Other" (a null value) last. */
export function categoryTrendChart(rows: CategorySeriesDto[], r: Range): ChartData {
  const start = Math.floor(r.from / DAY) * DAY;
  const n = Math.max(1, Math.ceil((r.to - start) / DAY));
  const x = Float64Array.from({ length: n }, (_, i) => start + i * DAY);
  const series = new Map<string | null, Float64Array>();
  for (const row of rows) {
    if (!row.day) continue;
    const i = Math.floor((Date.parse(row.day + 'T00:00:00Z') / 1000 - start) / DAY);
    if (i < 0 || i >= n) continue;
    const key = row.value ?? null;
    if (!series.has(key)) series.set(key, new Float64Array(n));
    series.get(key)![i] += Number(row.matched);
  }
  const keys = [...series.keys()].sort((a, b) => (a === null ? 1 : b === null ? -1 : sum(series.get(b)!) - sum(series.get(a)!)));
  return {
    x,
    bucketSeconds: DAY,
    series: keys.map((k) => ({ label: k ?? 'Other', counts: series.get(k)!, other: k === null })),
  };
}

/** The change from `before` to `now`, as text: "+24%" or "-3.3%"; null when there was nothing before. */
export function percentChange(now: number, before: number): string | null {
  if (before === 0) return null;
  const p = ((now - before) / before) * 100;
  const digits = Math.abs(p) < 10 ? 1 : 0;
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(digits)}%`;
}

/** A signed whole number with a real minus sign: "+150", "−164", "0". */
export function signed(v: number): string {
  return v > 0 ? `+${v.toLocaleString()}` : v < 0 ? `−${Math.abs(v).toLocaleString()}` : '0';
}

function sum(values: Iterable<number>): number {
  let s = 0;
  for (const v of values) s += v;
  return s;
}

/** A tile's default width in a 3-column grid. */
export function defaultWidth(spec: TileSpec): number {
  return spec.kind === 'total' ? 1 : 2;
}

/** A short text for a spec, for the model's context and the tile's tooltip. */
export function describeSpec(spec: TileSpec): string {
  const parts: string[] = [spec.kind];
  if (spec.workflow) parts.push(spec.workflow);
  if (spec.terminal) parts.push(spec.terminal);
  if (spec.category) parts.push(spec.category);
  if (spec.attr) parts.push(spec.attr);
  parts.push(spec.range ?? `${spec.from} to ${spec.to}`);
  return parts.join(' · ');
}
