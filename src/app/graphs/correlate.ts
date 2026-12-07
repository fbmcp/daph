// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { RowDto, SummaryTotalDto } from '../api/generated/models';
import { formatDuration } from './rules';
import { DAY } from './view';

// The pure parts of linking workflows (docs/features/graphs.md, "Linking workflows"): the log lines around one
// line, and which sources and days two workflows were unusually high on together.

// ---------- Related lines (the row drawer) ----------

/** How far around a line to look for related lines. */
export const WINDOWS = [
  { id: '1m', label: '±1 min', seconds: 60 },
  { id: '5m', label: '±5 min', seconds: 300 },
  { id: '30m', label: '±30 min', seconds: 1800 },
] as const;

export type WindowId = (typeof WINDOWS)[number]['id'];

/** Lines asked for on each side of the line. */
export const AROUND_PAGE = 100;

/** fbmcp-c stops counting a search that checks every row here, so a total this high is not exact. */
export const MAX_COUNTED = 10_000;

/** What the related lines are: the same source, or the same value of one attribute in any workflow. */
export type RelatedBy =
  { kind: 'source'; terminal: string } | { kind: 'attr'; name: string; value: string };

/** The two half-open windows, before and after the line, as ISO times (milliseconds kept). */
export function aroundWindows(tsMs: number, seconds: number) {
  const iso = (ms: number) => new Date(ms).toISOString();
  return {
    before: { From: iso(tsMs - seconds * 1000), To: iso(tsMs) },
    after: { From: iso(tsMs), To: iso(tsMs + seconds * 1000) },
  };
}

/**
 * The pages to read of the "after" window to get the lines nearest the line. fbmcp-c lists newest first, so the
 * nearest ones are on the last pages: the last page and, when it is short, the one before it.
 */
export function lastPages(total: number, pageSize: number): number[] {
  if (total <= pageSize) return [1];
  const last = Math.ceil(total / pageSize);
  return total % pageSize === 0 ? [last] : [last - 1, last];
}

/** One related line, with its time from the line in the drawer. */
export interface RelatedLine {
  row: RowDto;
  /** Milliseconds from the line in the drawer; null when the row has no time. */
  offsetMs: number | null;
  /** The line in the drawer itself. */
  anchor: boolean;
}

/** Milliseconds since the epoch of a row's time; NaN without one. */
export function rowMs(r: RowDto): number {
  return r.ts ? Date.parse(r.ts) : NaN;
}

/**
 * The line and its related lines, oldest first, each once. `before` holds the nearest lines before it (newest
 * first, as fbmcp-c lists them) and `after` the nearest after it; only the `keep` nearest of each side stay.
 */
export function mergeAround(
  anchor: RowDto,
  before: readonly RowDto[],
  after: readonly RowDto[],
  keep = AROUND_PAGE,
): RelatedLine[] {
  const at = rowMs(anchor);
  const seen = new Set<string>([String(anchor.id)]);
  const pick = (list: readonly RowDto[]) =>
    list.filter((r) => {
      const id = String(r.id);
      if (seen.has(id) || sameLine(r, anchor)) return false;
      seen.add(id);
      return true;
    });
  const near = (list: RowDto[]) =>
    list.sort((a, b) => Math.abs(rowMs(a) - at) - Math.abs(rowMs(b) - at)).slice(0, keep);
  const rows = [...near(pick(before)), anchor, ...near(pick(after))];
  return rows
    .map((row) => {
      const ms = rowMs(row);
      return { row, offsetMs: Number.isNaN(ms) ? null : ms - at, anchor: row === anchor };
    })
    .sort(
      (a, b) =>
        (a.offsetMs ?? 0) - (b.offsetMs ?? 0) ||
        Number(b.anchor) - Number(a.anchor) ||
        Number(a.row.id) - Number(b.row.id),
    );
}

/** The same log line listed under another id (a second request): same run, file and line. */
function sameLine(a: RowDto, b: RowDto): boolean {
  return a.runId === b.runId && a.file === b.file && a.line === b.line && a.workflow === b.workflow;
}

/** "same time", "+2.4 s", "−3 min 10 s". */
export function formatOffset(ms: number | null): string {
  if (ms === null) return '—';
  if (ms === 0) return 'same time';
  return (ms < 0 ? '−' : '+') + formatDuration(Math.abs(ms));
}

/**
 * The attributes that can link a line to other workflows' lines: text values such as a transaction or session id.
 * Numbers (durations, counts) and long text (messages) rarely name the same thing in two workflows.
 */
export function linkableAttrs(r: RowDto): { name: string; value: string }[] {
  const out: { name: string; value: string }[] = [];
  for (const [name, v] of Object.entries((r.attrs ?? {}) as Record<string, unknown>)) {
    if (typeof v !== 'string') continue;
    const value = v.trim();
    if (!value || value.length > 64 || /^-?\d+(\.\d+)?$/.test(value)) continue;
    out.push({ name, value });
  }
  return out;
}

/** The URL key of a "related by" choice: `source`, or `attr:<name>`. */
export function relatedKey(by: RelatedBy): string {
  return by.kind === 'source' ? 'source' : `attr:${by.name}`;
}

// ---------- Together (two workflows) ----------

/** A source and day is unusual for a workflow at this many times its usual day on that source. */
export const UNUSUAL_LIFT = 2;
/** And with at least this many events, so a jump from 1 to 2 is not news. */
export const UNUSUAL_MIN = 10;

/** One source on one day, unusual for both workflows. */
export interface TogetherCell {
  terminal: string;
  /** UTC day, "2026-12-01". */
  day: string;
  a: number;
  b: number;
  /** Each workflow's events against its own usual day on that source (its median over the range). */
  liftA: number;
  liftB: number;
}

/** How two workflows' unusual source-days line up. */
export interface Together {
  /** Source-days in the range (every source either workflow has, times every day). */
  cells: number;
  /** Source-days unusual for A, for B, and for both. */
  unusualA: number;
  unusualB: number;
  both: TogetherCell[];
}

/** The UTC days of a range, "2026-12-01" …, the last one the day `to` falls in (or ends on). */
export function daysOf(range: { from: number; to: number }): string[] {
  const out: string[] = [];
  for (let d = Math.floor(range.from / DAY) * DAY; d < range.to; d += DAY) {
    out.push(new Date(d * 1000).toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Which source-days both workflows were unusually high on. Each workflow is measured against itself on each source
 * (the median of its days there), because busy sources and busy days have more of everything: raw counts would
 * make almost any two workflows look linked. A source-day missing from the summaries counts 0.
 */
export function together(
  a: readonly SummaryTotalDto[],
  b: readonly SummaryTotalDto[],
  days: readonly string[],
): Together {
  const ga = perSourceDay(a);
  const gb = perSourceDay(b);
  const terminals = new Set([...ga.keys(), ...gb.keys()]);
  const out: Together = { cells: terminals.size * days.length, unusualA: 0, unusualB: 0, both: [] };
  for (const terminal of terminals) {
    const da = ga.get(terminal);
    const db = gb.get(terminal);
    const ua = usualOf(da, days);
    const ub = usualOf(db, days);
    for (const day of days) {
      const na = da?.get(day) ?? 0;
      const nb = db?.get(day) ?? 0;
      const liftA = na / Math.max(ua, 1);
      const liftB = nb / Math.max(ub, 1);
      const highA = na >= UNUSUAL_MIN && liftA >= UNUSUAL_LIFT;
      const highB = nb >= UNUSUAL_MIN && liftB >= UNUSUAL_LIFT;
      if (highA) out.unusualA++;
      if (highB) out.unusualB++;
      if (highA && highB) out.both.push({ terminal, day, a: na, b: nb, liftA, liftB });
    }
  }
  // The strongest together first: the smaller of the two lifts, then the day (newest first).
  out.both.sort(
    (x, y) =>
      Math.min(y.liftA, y.liftB) - Math.min(x.liftA, x.liftB) ||
      y.day.localeCompare(x.day) ||
      x.terminal.localeCompare(y.terminal),
  );
  return out;
}

function perSourceDay(rows: readonly SummaryTotalDto[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (!r.day || !r.terminal) continue; // "Nothing found" rows have no day.
    let m = out.get(r.terminal);
    if (!m) out.set(r.terminal, (m = new Map()));
    m.set(r.day, (m.get(r.day) ?? 0) + Number(r.matched));
  }
  return out;
}

/** The median of a source's days, missing days as 0. */
function usualOf(byDay: Map<string, number> | undefined, days: readonly string[]): number {
  if (!byDay || !days.length) return 0;
  const v = days.map((d) => byDay.get(d) ?? 0).sort((x, y) => x - y);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/**
 * How often B was unusual when A was, against how often B was unusual otherwise. The difference is what links them:
 * if B is unusual on 50% of A's unusual source-days but on 5% of the others, they go together.
 */
export function coOccurrence(t: Together): { withA: number; otherwise: number } | null {
  if (!t.unusualA || t.cells <= t.unusualA) return null;
  const both = t.both.length;
  return {
    withA: both / t.unusualA,
    otherwise: (t.unusualB - both) / (t.cells - t.unusualA),
  };
}

// ---------- Over time ----------

/**
 * Each bucket against the same bucket the day before, as (now + 1) / (before + 1). Within a day most workflows follow
 * the time of day, so their raw counts look linked; these ratios keep only what differs from the usual rhythm.
 * Buckets with no bucket a day earlier are left out, the same ones for both workflows.
 */
export function againstDayBefore(
  x: ArrayLike<number>,
  counts: ArrayLike<number>,
  before: { x: ArrayLike<number>; counts: ArrayLike<number> },
): number[] {
  const prev = new Map<number, number>();
  for (let i = 0; i < before.x.length; i++) prev.set(before.x[i], before.counts[i] ?? 0);
  const out: number[] = [];
  for (let i = 0; i < x.length; i++) {
    const p = prev.get(x[i] - DAY);
    if (p !== undefined) out.push(((counts[i] ?? 0) + 1) / (p + 1));
  }
  return out;
}

/** Spearman's rank correlation of two equally long series: 1 = rise and fall together, −1 = opposite. */
export function spearman(x: ArrayLike<number>, y: ArrayLike<number>): number | null {
  const n = Math.min(x.length, y.length);
  if (n < 5) return null;
  const rx = ranks(x, n);
  const ry = ranks(y, n);
  const mean = (n + 1) / 2;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const a = rx[i] - mean;
    const b = ry[i] - mean;
    sxy += a * b;
    sxx += a * a;
    syy += b * b;
  }
  if (!sxx || !syy) return null; // One of them is flat.
  return sxy / Math.sqrt(sxx * syy);
}

/** Ranks 1…n, ties sharing their average rank. */
function ranks(v: ArrayLike<number>, n: number): Float64Array {
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => v[a] - v[b]);
  const out = new Float64Array(n);
  for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && v[idx[j + 1]] === v[idx[i]]) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k]] = r;
    i = j + 1;
  }
  return out;
}

/** Plain words for a correlation. */
export function strengthWord(r: number): 'strongly' | 'somewhat' | 'hardly' | 'opposite' {
  if (r <= -0.4) return 'opposite';
  if (r >= 0.7) return 'strongly';
  if (r >= 0.4) return 'somewhat';
  return 'hardly';
}

/**
 * Whether B tends to follow A (or A to follow B) by a few buckets: the shift of up to `maxLag` buckets with the best
 * correlation, when it is clearly better than none. Positive: B comes after A.
 */
export function bestLag(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  maxLag = 3,
): { lag: number; r: number } | null {
  const base = spearman(a, b);
  if (base === null) return null;
  let best = { lag: 0, r: base };
  const n = Math.min(a.length, b.length);
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    if (!lag || n - Math.abs(lag) < 8) continue;
    const xa = lag > 0 ? sliceOf(a, 0, n - lag) : sliceOf(a, -lag, n);
    const xb = lag > 0 ? sliceOf(b, lag, n) : sliceOf(b, 0, n + lag);
    const r = spearman(xa, xb);
    if (r !== null && r > best.r) best = { lag, r };
  }
  return best.lag && best.r >= 0.4 && best.r - base >= 0.1 ? best : null;
}

function sliceOf(v: ArrayLike<number>, from: number, to: number): number[] {
  return Array.from({ length: to - from }, (_, i) => v[from + i]);
}
