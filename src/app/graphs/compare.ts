// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { JoinColumnRequest, JoinRowDto } from '../api/generated/models';
import { fieldLabel, formatFieldValue } from '../charts/format';
import type { Dataset, FieldMeta } from '../core/dataset';
import { measureText } from './measures';

// The pure parts of comparing linked workflows by subject (docs/features/subjects.md, "Comparing"): which columns a
// question can use, and the numbers behind the answer. fbmcp-c does the join; this only reads its rows.

/** One thing to read per subject: a number (a measure's mean, a row count) or a category (a dimension value). */
export interface Column {
  /** Unique key, also the column name sent to fbmcp-c. */
  name: string;
  /** What the person picks, e.g. "score (average) · subject-scores". */
  label: string;
  /** Clean field name without workflow suffix, e.g. "paid classes" or "incidents". */
  shortLabel?: string;
  /** Singular/plural row labels when kind is 'count'. */
  one?: string;
  many?: string;
  workflow: string;
  kind: 'mean' | 'count' | 'dimension';
  field?: string;
  /** Schema metadata for formatting and units. */
  meta?: FieldMeta;
  /** Configured category display order, lowest/first to last. */
  order?: readonly string[];
  /** Numbers can be correlated and averaged; categories group. */
  numeric: boolean;
}

function cleanFieldName(field: string, fieldMeta?: Record<string, FieldMeta>): string {
  return fieldMeta?.[field]?.label?.trim()
    ? fieldLabel(field, fieldMeta)
    : field.replace(/_/g, ' ');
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
      shortLabel: words.many,
      one: words.one,
      many: words.many,
      workflow,
      kind: 'count',
      numeric: true,
    },
  ];
  const fields = Object.entries(d.fields).sort(([a], [b]) => a.localeCompare(b));
  for (const [f, role] of fields) {
    if (role === 'measure') {
      const shortLabel = cleanFieldName(f, d.fieldMeta);
      out.push({
        name: `${workflow}.mean.${f}`,
        label: `${shortLabel} (average) · ${workflow}`,
        shortLabel,
        workflow,
        kind: 'mean',
        field: f,
        meta: d.fieldMeta[f],
        numeric: true,
      });
    }
  }
  for (const [f, role] of fields) {
    if (role === 'dimension' && f !== d.subject?.field) {
      const shortLabel = cleanFieldName(f, d.fieldMeta);
      out.push({
        name: `${workflow}.dimension.${f}`,
        label: `${shortLabel} · ${workflow}`,
        shortLabel,
        workflow,
        kind: 'dimension',
        field: f,
        meta: d.fieldMeta[f],
        order: d.order[f],
        numeric: false,
      });
    }
  }
  return out;
}

const twoDecimalFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** Formats a numeric comparison value cleanly for summaries, table cells, and scale bounds. */
export function formatMetric(value: number, col?: Column): string {
  if (!Number.isFinite(value)) return '—';
  if (col?.meta?.format && col.meta.format !== 'plain') {
    return formatFieldValue(value, col.meta);
  }
  const unit = col?.meta?.unit?.trim();
  const abs = Math.abs(value);
  const formatted =
    abs > 0 && abs < 0.01 ? measureText(value) : twoDecimalFmt.format(value === 0 ? 0 : value);
  return unit ? `${formatted} ${unit}` : formatted;
}

/** Most columns `fbmcp-c`'s join endpoint accepts in one request (`SubjectJoin.MaxColumns`). */
export const MAX_JOIN_COLUMNS = 8;

/** Splits candidate `y` columns into batches that fit alongside `x` in one join request. */
export function chunkColumns(
  candidates: readonly Column[],
  maxPerBatch = MAX_JOIN_COLUMNS - 1,
): Column[][] {
  if (!candidates.length || maxPerBatch <= 0) return [];
  const batches: Column[][] = [];
  for (let i = 0; i < candidates.length; i += maxPerBatch) {
    batches.push(candidates.slice(i, i + maxPerBatch));
  }
  return batches;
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

const hasRaw = (v: unknown): boolean => v !== null && v !== undefined && v !== '';

/**
 * The subjects with a value on both sides. A row count of a workflow the subject is not in is 0 (an incident log has
 * no row for a student with no incidents), but a student with no row in a snapshot of the other workflow still counts
 * as missing: `count` is only read as 0 when the subject is known to the join, so a null count becomes 0 for y and x.
 * When reading from a multi-column screening batch, rows whose only populated values belong to other candidate
 * columns are skipped so `left` and `pairs` match a dedicated 2-column join `[x, y]`.
 */
export function pairs(
  items: readonly JoinRowDto[],
  x: Column,
  y: Column,
): { pairs: Pair[]; left: Left } {
  const read = (vals: Record<string, unknown>, c: Column): number | string | null => {
    const v = vals[c.name];
    if (c.kind === 'count') return num(v) ?? 0;
    if (c.numeric) return num(v);
    return hasRaw(v) ? String(v) : null;
  };
  const out: Pair[] = [];
  let total = 0;
  let noX = 0;
  let noY = 0;
  for (const row of items) {
    const vals = row.values as Record<string, unknown>;
    if (!hasRaw(vals[x.name]) && !hasRaw(vals[y.name])) {
      let fromOtherColumn = false;
      for (const [k, v] of Object.entries(vals)) {
        if (k !== x.name && k !== y.name && hasRaw(v)) {
          fromOtherColumn = true;
          break;
        }
      }
      if (fromOtherColumn) continue;
    }
    total++;
    const a = read(vals, x);
    const b = read(vals, y) as number | null;
    if (a === null) noX++;
    if (b === null) noY++;
    if (a !== null && b !== null) out.push({ subject: row.subject, x: a, y: b });
  }
  return { pairs: out, left: { total, used: out.length, noX, noY } };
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
  sd: number;
  q1: number;
  median: number;
  q3: number;
  /** Share of the group whose y is above 0, 0-1 (meaningful for counts: "had an incident"). */
  shareAbove0: number;
  subjects: string[];
}

/** Overall distribution summary across all included subjects. */
export interface OverallSummary {
  n: number;
  mean: number;
  median: number;
  q1: number;
  q3: number;
  shareAbove0: number;
}

/** Shared horizontal axis range for the group plots. */
export interface Scale {
  min: number;
  max: number;
}

/** Plain-language summary of what the comparison shows. */
export interface Verdict {
  headline: string;
  detail: string;
  tone: 'neutral' | 'signal';
  caution?: string;
}

/** Whether a pair of fields has a statistically clear, noticeable relationship. */
export interface Relevance {
  /** True when the relationship is both statistically separated and practically noticeable. */
  related: boolean;
  /** Comparable strength score (>= 0) for sorting related options strongest-first. */
  score: number;
  /** Plain-language strength tier. */
  tier: 'none' | 'modest' | 'moderate' | 'strong';
}

function sampleSd(values: readonly number[], mean: number): number {
  if (values.length < 2) return 0;
  let ss = 0;
  for (const v of values) ss += (v - mean) ** 2;
  return Math.sqrt(ss / (values.length - 1));
}

function groupOf(label: string, members: readonly Pair[]): Group {
  const ys = members.map((m) => m.y).sort((a, b) => a - b);
  const mean = ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length);
  return {
    label,
    n: members.length,
    mean,
    sd: sampleSd(ys, mean),
    q1: quantile(ys, 0.25),
    median: quantile(ys, 0.5),
    q3: quantile(ys, 0.75),
    shareAbove0: ys.filter((v) => v > 0).length / Math.max(1, ys.length),
    subjects: members.map((m) => m.subject),
  };
}

function overallOf(ps: readonly Pair[]): OverallSummary | null {
  if (!ps.length) return null;
  const g = groupOf('', ps);
  return {
    n: g.n,
    mean: g.mean,
    median: g.median,
    q1: g.q1,
    q3: g.q3,
    shareAbove0: g.shareAbove0,
  };
}

function niceBound(v: number, dir: 'up' | 'down'): number {
  if (v === 0) return 0;
  if (dir === 'up' && v >= 1 && v <= 10) return Math.ceil(v);
  const sign = v < 0 ? -1 : 1;
  const abs = Math.abs(v);
  const mag = 10 ** Math.floor(Math.log10(abs));
  const norm = abs / mag;
  const steps = [1, 2, 2.5, 5, 10];
  const chosen =
    (dir === 'up' && sign > 0) || (dir === 'down' && sign < 0)
      ? (steps.find((s) => s >= norm - 1e-9) ?? 10)
      : ([...steps].reverse().find((s) => s <= norm + 1e-9) ?? 1);
  return sign * chosen * mag;
}

/** Shared min/max axis covering every group's IQR, mean, and the overall mean. */
export function scaleFor(groups: readonly Group[], overallMean: number): Scale {
  const vals: number[] = [];
  if (Number.isFinite(overallMean)) vals.push(overallMean);
  for (const g of groups) {
    if (Number.isFinite(g.q1)) vals.push(g.q1);
    if (Number.isFinite(g.q3)) vals.push(g.q3);
    if (Number.isFinite(g.mean)) vals.push(g.mean);
  }
  if (!vals.length) return { min: 0, max: 1 };
  const rawMin = Math.min(0, ...vals);
  const rawMax = Math.max(0, ...vals);
  if (rawMax === rawMin) return { min: rawMin, max: rawMin + 1 };
  const min = rawMin >= 0 ? 0 : niceBound(rawMin, 'down');
  const max = rawMax <= 0 ? 0 : niceBound(rawMax, 'up');
  return max <= min ? { min, max: min + 1 } : { min, max };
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

function byConfiguredOrder(groups: readonly Group[], order: readonly string[]): Group[] {
  const rank = new Map(order.map((v, i) => [v, i]));
  return [...groups].sort((a, b) => {
    const ra = rank.get(a.label);
    const rb = rank.get(b.label);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return b.n - a.n || a.label.localeCompare(b.label);
  });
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

interface CategoryPair {
  hi: Group;
  lo: Group;
  d: number;
  z: number;
}

function bestCategoryPair(groups: readonly Group[]): CategoryPair | null {
  const eligible = [...groups]
    .filter((g) => g.n >= 2)
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
    .slice(0, 30);
  let best: CategoryPair | null = null;
  for (let i = 0; i < eligible.length; i++) {
    for (let j = i + 1; j < eligible.length; j++) {
      const a = eligible[i];
      const b = eligible[j];
      if (a.mean === b.mean) continue;
      const hi = a.mean > b.mean ? a : b;
      const lo = a.mean > b.mean ? b : a;
      const diff = hi.mean - lo.mean;
      const se = Math.sqrt(hi.sd ** 2 / hi.n + lo.sd ** 2 / lo.n);
      const pooledSd = Math.sqrt(
        ((hi.n - 1) * hi.sd ** 2 + (lo.n - 1) * lo.sd ** 2) / (hi.n + lo.n - 2),
      );
      const z = se === 0 ? Infinity : diff / se;
      const d = pooledSd === 0 ? Infinity : diff / pooledSd;
      if (diff > 0 && z >= 2 && d >= 0.2) {
        if (!best || d > best.d || (d === best.d && z > best.z)) {
          best = { hi, lo, d, z };
        }
      }
    }
  }
  return best;
}

function computeRelevance(
  mode: 'bands' | 'categories',
  groups: readonly Group[],
  overall: OverallSummary | null,
  r: number | null,
  bestPair: CategoryPair | null,
): { relevance: Relevance; bestPair: CategoryPair | null } {
  if (!groups.length || !overall) {
    return { relevance: { related: false, score: 0, tier: 'none' }, bestPair: null };
  }
  if (mode === 'bands') {
    const absR = r === null ? 0 : Math.abs(r);
    const n = overall.n;
    const t =
      n > 2 && absR < 1
        ? absR * Math.sqrt((n - 2) / (1 - absR * absR))
        : absR >= 1 && n >= 3
          ? Infinity
          : 0;
    const related = r !== null && absR >= 0.15 && t >= 2;
    const tier: Relevance['tier'] = !related
      ? 'none'
      : absR >= 0.5
        ? 'strong'
        : absR >= 0.3
          ? 'moderate'
          : 'modest';
    return { relevance: { related, score: related ? absR : 0, tier }, bestPair: null };
  }
  if (!bestPair) {
    return { relevance: { related: false, score: 0, tier: 'none' }, bestPair: null };
  }
  const tier: Relevance['tier'] =
    bestPair.d >= 0.8 ? 'strong' : bestPair.d >= 0.5 ? 'moderate' : 'modest';
  return {
    relevance: { related: true, score: Math.min(bestPair.d, 10), tier },
    bestPair,
  };
}

/** Builds a plain-English takeaway headline, supporting detail, and small-sample caution. */
export function buildVerdict(
  mode: 'bands' | 'categories',
  groups: readonly Group[],
  overall: OverallSummary | null,
  r: number | null,
  _x: Column,
  y: Column,
  subjectPlural = 'subjects',
  relevance?: Relevance,
  separatedPair?: CategoryPair | null,
): Verdict {
  if (!groups.length || !overall) return { headline: '', detail: '', tone: 'neutral' };
  const yUnit =
    y.kind === 'count' ? (y.many ?? y.shortLabel ?? y.label) : (y.shortLabel ?? y.field ?? y.label);
  const fmt = (v: number) => formatMetric(v, y);

  if (mode === 'bands') {
    const rel = relevance ?? computeRelevance(mode, groups, overall, r, null).relevance;
    const headline = strength(r);
    const tone: Verdict['tone'] = rel.related ? 'signal' : 'neutral';
    if (groups.length >= 2) {
      const first = groups[0];
      const last = groups[groups.length - 1];
      return {
        headline,
        detail: `Lowest band (${first.label}) averages ${fmt(first.mean)} ${yUnit} vs. ${fmt(last.mean)} in the highest band (${last.label}); overall average is ${fmt(overall.mean)}.`,
        tone,
      };
    }
    return {
      headline,
      detail: `All ${overall.n.toLocaleString()} ${subjectPlural} fall in one band (average ${fmt(overall.mean)} ${yUnit}).`,
      tone,
    };
  }

  if (groups.length === 1) {
    return {
      headline: 'Only one group',
      detail: `Every subject is in ${groups[0].label} (average ${fmt(groups[0].mean)} ${yUnit}).`,
      tone: 'neutral',
    };
  }

  const pair = separatedPair === undefined ? bestCategoryPair(groups) : separatedPair;
  let hi = pair?.hi ?? groups[0];
  let lo = pair?.lo ?? groups[0];
  if (!pair) {
    for (const g of groups) {
      if (g.mean > hi.mean) hi = g;
      if (g.mean < lo.mean) lo = g;
    }
  }

  const diff = hi.mean - lo.mean;
  const small = hi.n <= lo.n ? hi : lo;
  let caution: string | undefined;
  if (small.n < 10 || (small.n < 50 && overall.n >= 100)) {
    const pct = Math.max(1, Math.round((small.n / overall.n) * 100));
    caution = `Small group: ${small.label} has only ${small.n.toLocaleString()} ${subjectPlural} (${pct}% of total), so its average is less certain.`;
  }

  let tone: Verdict['tone'];
  let headline: string;
  if (diff === 0) {
    tone = 'neutral';
    headline =
      groups.length === 2
        ? `No difference between ${groups[0].label} and ${groups[1].label}`
        : 'No difference across groups';
  } else if (!pair) {
    tone = 'neutral';
    headline =
      groups.length === 2
        ? `Little difference between ${groups[0].label} and ${groups[1].label}`
        : 'Little difference across groups';
  } else {
    tone = 'signal';
    headline =
      groups.length === 2
        ? y.kind === 'count'
          ? `${hi.label} averages more ${yUnit} than ${lo.label}`
          : `${hi.label} has a higher average ${yUnit} than ${lo.label}`
        : `${hi.label} has the highest average ${yUnit}; ${lo.label} the lowest`;
  }

  return {
    headline,
    detail: `${hi.label} averages ${fmt(hi.mean)} ${yUnit} vs. ${fmt(lo.mean)} for ${lo.label} (overall average: ${fmt(overall.mean)}).`,
    tone,
    ...(caution ? { caution } : {}),
  };
}

/** The answer to one question. */
export interface Answer {
  mode: 'bands' | 'categories';
  groups: Group[];
  /** Pearson's r when both sides are numbers. */
  r: number | null;
  left: Left;
  overall: OverallSummary | null;
  scale: Scale;
  verdict: Verdict;
  relevance: Relevance;
}

/** Answers "does x go with y": bands and r for two numbers, groups of subjects for a category. */
export function answer(
  items: readonly JoinRowDto[],
  x: Column,
  y: Column,
  subjectPlural = 'subjects',
): Answer {
  const { pairs: ps, left } = pairs(items, x, y);
  const overall = overallOf(ps);
  if (x.numeric) {
    const groups = byBand(ps);
    const r = pearson(
      ps.map((p) => p.x as number),
      ps.map((p) => p.y),
    );
    const scale = scaleFor(groups, overall?.mean ?? 0);
    const { relevance } = computeRelevance('bands', groups, overall, r, null);
    const verdict = buildVerdict('bands', groups, overall, r, x, y, subjectPlural, relevance);
    return { mode: 'bands', groups, r, left, overall, scale, verdict, relevance };
  }
  const dated = looksLikeDates(ps.map((p) => p.x));
  const rawGroups = byCategory(dated ? ps.map((p) => ({ ...p, x: monthOf(p.x) })) : ps);
  const groups = dated
    ? inOrder(rawGroups)
    : x.order?.length
      ? byConfiguredOrder(rawGroups, x.order)
      : rawGroups;
  const scale = scaleFor(groups, overall?.mean ?? 0);
  const bestPair = bestCategoryPair(groups);
  const { relevance } = computeRelevance('categories', groups, overall, null, bestPair);
  const verdict = buildVerdict(
    'categories',
    groups,
    overall,
    null,
    x,
    y,
    subjectPlural,
    relevance,
    bestPair,
  );
  return { mode: 'categories', groups, r: null, left, overall, scale, verdict, relevance };
}
