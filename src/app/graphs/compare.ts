// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { JoinColumnRequest, JoinRowDto } from '../api/generated/models';
import type { Dataset } from '../core/dataset';
import { measureText } from './measures';

// The pure parts of comparing linked workflows by subject (docs/features/subjects.md, "Comparing"): which columns a
// question can use, and the numbers behind the answer. fbmcp-c does the join; this only reads its rows.

/** One thing to read per subject: a number (a measure's mean, a row count) or a category (a dimension value). */
export interface Column {
  /** Unique key, also the column name sent to fbmcp-c. */
  name: string;
  /** What the person picks, e.g. "grade (average) · school-grades". */
  label: string;
  workflow: string;
  kind: 'mean' | 'count' | 'dimension';
  field?: string;
  /** Numbers can be correlated and averaged; categories group. */
  numeric: boolean;
}

/** The columns a workflow offers: its row count, each measure's average, each dimension except the subject. */
export function columnsOf(
  workflow: string,
  d: Dataset,
  words: { one: string; many: string },
): Column[] {
  const out: Column[] = [
    {
      name: `${workflow}.count`,
      label: `number of ${words.many} · ${workflow}`,
      workflow,
      kind: 'count',
      numeric: true,
    },
  ];
  const fields = Object.entries(d.fields).sort(([a], [b]) => a.localeCompare(b));
  for (const [f, role] of fields) {
    if (role === 'measure')
      out.push({
        name: `${workflow}.mean.${f}`,
        label: `${f} (average) · ${workflow}`,
        workflow,
        kind: 'mean',
        field: f,
        numeric: true,
      });
  }
  for (const [f, role] of fields) {
    if (role === 'dimension' && f !== d.subject?.field)
      out.push({
        name: `${workflow}.dimension.${f}`,
        label: `${f} · ${workflow}`,
        workflow,
        kind: 'dimension',
        field: f,
        numeric: false,
      });
  }
  return out;
}

/** The request's column for a picked one. */
export function toRequest(c: Column): JoinColumnRequest {
  return { name: c.name, workflow: c.workflow, kind: c.kind, field: c.field };
}

/** A subject with its two values: x may be a number or a category, y is a number. */
export interface Pair {
  subject: string;
  x: number | string;
  y: number;
}

/** How many subjects were left out and why. */
export interface Left {
  /** The join's subjects. */
  total: number;
  /** Used in the answer. */
  used: number;
  /** No value for x (not in that workflow, or the dimension is empty). */
  noX: number;
  /** No value for y. */
  noY: number;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * The subjects with a value on both sides. A row count of a workflow the subject is not in is 0 (an incident log has
 * no row for a student with no incidents), but a student with no row in a snapshot of the other workflow still counts
 * as missing: `count` is only read as 0 when the subject is known to the join, so a null count becomes 0 for y and x.
 */
export function pairs(
  items: readonly JoinRowDto[],
  x: Column,
  y: Column,
): { pairs: Pair[]; left: Left } {
  const read = (row: JoinRowDto, c: Column): number | string | null => {
    const v = (row.values as Record<string, unknown>)[c.name];
    if (c.kind === 'count') return num(v) ?? 0;
    if (c.numeric) return num(v);
    return v === null || v === undefined || v === '' ? null : String(v);
  };
  const out: Pair[] = [];
  let noX = 0;
  let noY = 0;
  for (const row of items) {
    const a = read(row, x);
    const b = read(row, y) as number | null;
    if (a === null) noX++;
    if (b === null) noY++;
    if (a !== null && b !== null) out.push({ subject: row.subject, x: a, y: b });
  }
  return { pairs: out, left: { total: items.length, used: out.length, noX, noY } };
}

/** Pearson's r of two number lists, or null with fewer than 3 pairs or no spread on a side. */
export function pearson(xs: readonly number[], ys: readonly number[]): number | null {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  return sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy);
}

/** Words for r, so "−0.04" reads as "no relation". */
export function strength(r: number | null): string {
  if (r === null) return 'Not enough spread to tell';
  const a = Math.abs(r);
  const how = a < 0.1 ? 'No' : a < 0.3 ? 'A weak' : a < 0.5 ? 'A moderate' : 'A strong';
  if (a < 0.1) return 'No relation';
  return `${how} ${r > 0 ? 'positive' : 'negative'} relation`;
}

function quantile(sorted: readonly number[], q: number): number {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** One group of subjects: a category, or a band of numbers. */
export interface Group {
  label: string;
  n: number;
  mean: number;
  q1: number;
  median: number;
  q3: number;
  /** Share of the group whose y is above 0, 0-1 (meaningful for counts: "had an incident"). */
  shareAbove0: number;
  subjects: string[];
}

function groupOf(label: string, members: readonly Pair[]): Group {
  const ys = members.map((m) => m.y).sort((a, b) => a - b);
  return {
    label,
    n: members.length,
    mean: ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length),
    q1: quantile(ys, 0.25),
    median: quantile(ys, 0.5),
    q3: quantile(ys, 0.75),
    shareAbove0: ys.filter((v) => v > 0).length / Math.max(1, ys.length),
    subjects: members.map((m) => m.subject),
  };
}

/** By category, most subjects first. A text that looks like a date is not split further; callers bucket it first. */
export function byCategory(ps: readonly Pair[]): Group[] {
  const map = new Map<string, Pair[]>();
  for (const p of ps) {
    const k = String(p.x);
    (map.get(k) ?? map.set(k, []).get(k)!).push(p);
  }
  return [...map.entries()]
    .map(([k, v]) => groupOf(k, v))
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}

/**
 * Subjects ranked by x and cut into `count` bands of (nearly) equally many subjects, lowest x first, so a band is
 * "the lowest fifth by grade". Ties on x stay in one band, so there may be fewer bands. Labels show the x range.
 */
export function byBand(ps: readonly Pair[], count = 5): Group[] {
  const sorted = [...ps].sort((a, b) => (a.x as number) - (b.x as number));
  if (!sorted.length) return [];
  const bands: Pair[][] = [];
  const size = Math.ceil(sorted.length / count);
  for (let i = 0; i < sorted.length;) {
    let end = Math.min(sorted.length, i + size);
    // Keep equal x values together.
    while (end < sorted.length && sorted[end].x === sorted[end - 1].x) end++;
    bands.push(sorted.slice(i, end));
    i = end;
  }
  return bands.map((b) => {
    const lo = measureText(b[0].x as number);
    const hi = measureText(b[b.length - 1].x as number);
    return groupOf(lo === hi ? lo : `${lo}–${hi}`, b);
  });
}

/** True when every x looks like a date or a month ("2025-08-14", "2025-08"). */
export function looksLikeDates(values: readonly (number | string)[]): boolean {
  return values.length > 0 && values.every((v) => typeof v === 'string' && /^\d{4}-\d{2}/.test(v));
}

/** The month of a date text, "2025-08". */
export function monthOf(v: number | string): string {
  return String(v).slice(0, 7);
}

/** Months in time order, not by size. */
export function inOrder(groups: readonly Group[]): Group[] {
  return [...groups].sort((a, b) => a.label.localeCompare(b.label));
}

/** The answer to one question. */
export interface Answer {
  mode: 'bands' | 'categories';
  groups: Group[];
  /** Pearson's r when both sides are numbers. */
  r: number | null;
  left: Left;
}

/** Answers "does x go with y": bands and r for two numbers, groups of subjects for a category. */
export function answer(items: readonly JoinRowDto[], x: Column, y: Column): Answer {
  const { pairs: ps, left } = pairs(items, x, y);
  if (x.numeric) {
    return {
      mode: 'bands',
      groups: byBand(ps),
      r: pearson(
        ps.map((p) => p.x as number),
        ps.map((p) => p.y),
      ),
      left,
    };
  }
  const dated = looksLikeDates(ps.map((p) => p.x));
  const groups = byCategory(dated ? ps.map((p) => ({ ...p, x: monthOf(p.x) })) : ps);
  return { mode: 'categories', groups: dated ? inOrder(groups) : groups, r: null, left };
}
