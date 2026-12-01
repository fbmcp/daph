// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { RowDto, SummaryTotalDto } from '../api/generated/models';
import { ChartData } from '../charts/time-chart';
import { Histogram } from '../core/data';

export const DAY = 86_400;

/** Presets for the top level, when no range is picked. */
export const PRESETS = [
  { id: '24h', label: '24 hours', seconds: DAY },
  { id: '7d', label: '7 days', seconds: 7 * DAY },
  { id: '30d', label: '30 days', seconds: 30 * DAY },
  { id: '90d', label: '90 days', seconds: 90 * DAY },
] as const;

export type PresetId = (typeof PRESETS)[number]['id'];

/** Ranges this long or longer come from the summaries (per day); shorter ones from the row histogram. */
export const DAILY_FROM = 3 * DAY;

export interface Range {
  from: number;
  to: number;
}

/** The range on screen: the one in the URL, or the preset ending now. Daily ranges snap to whole UTC days. */
export function resolveRange(
  from: string | undefined,
  to: string | undefined,
  preset: string | undefined,
  now: number,
): Range {
  const f = from ? Date.parse(from) / 1000 : NaN;
  const t = to ? Date.parse(to) / 1000 : NaN;
  if (!Number.isNaN(f) && !Number.isNaN(t) && t > f) {
    return { from: f, to: t };
  }
  const p = PRESETS.find((x) => x.id === preset) ?? PRESETS[2];
  if (p.seconds >= DAILY_FROM) {
    const end = Math.ceil(now / DAY) * DAY;
    return { from: end - p.seconds, to: end };
  }
  return { from: now - p.seconds, to: now };
}

/** Daily totals as one series per group (workflow), from summaries grouped by day. */
export function dailyChart(
  groups: { label: string; totals: SummaryTotalDto[] }[],
  range: Range,
): ChartData {
  const start = Math.floor(range.from / DAY) * DAY;
  const n = Math.max(1, Math.ceil((range.to - start) / DAY));
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = start + i * DAY;
  const series = groups.map(({ label, totals }) => {
    const counts = new Float64Array(n);
    for (const row of totals) {
      if (!row.day) continue; // "Nothing found" rows have no day.
      const i = Math.floor((Date.parse(row.day + 'T00:00:00Z') / 1000 - start) / DAY);
      if (i >= 0 && i < n) counts[i] += Number(row.matched);
    }
    return { label, counts, total: counts.reduce((a, b) => a + b, 0) };
  });
  series.sort((a, b) => b.total - a.total);
  return { x, bucketSeconds: DAY, series: series.map(({ label, counts }) => ({ label, counts })) };
}

/** A row histogram as stacked series; its null-key series is "Other". */
export function histogramChart(
  h: Histogram,
  otherLabel = 'Other',
  singleLabel = 'Matches',
): ChartData {
  return {
    x: h.x,
    bucketSeconds: h.bucketSeconds,
    series: h.series.map((s) => ({
      label: s.key ?? (h.series.length === 1 ? singleLabel : otherLabel),
      counts: s.counts,
      other: s.key === null && h.series.length > 1,
    })),
  };
}

/** A short, readable bucket width: "5 min", "1 h", "1 day". */
export function widthLabel(seconds: number): string {
  if (seconds % DAY === 0) return seconds === DAY ? '1 day' : `${seconds / DAY} days`;
  if (seconds % 3600 === 0) return `${seconds / 3600} h`;
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds} s`;
}

/** The URL form of a time: ISO 8601 without milliseconds. */
export function isoParam(seconds: number): string {
  return new Date(seconds * 1000).toISOString().replace('.000Z', 'Z');
}

/** Parses comma-separated workflow IDs from the `wf` query parameter. Empty = all workflows. */
export function parseWorkflows(wf: string | undefined): string[] {
  if (!wf) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of wf.split(',')) {
    const id = raw.trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Deterministic, deduplicated sorted list of workflow IDs across configured workflows and any
 * extra IDs seen in the URL or histogram, so every workflow gets a distinct, stable color slot.
 */
export function collectWorkflowIds(...lists: readonly (readonly string[])[]): string[] {
  const seen = new Set<string>();
  for (const list of lists) {
    for (const id of list) {
      if (id) seen.add(id);
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

/**
 * Toggles a workflow in/out of the active graph selection.
 * Returns null to mean "all workflows" (clears the `wf` query param).
 */
export function toggleWorkflow(selected: string[], all: string[], id: string): string[] | null {
  if (all.length <= 1) return null;
  const active = selected.length ? new Set(selected) : new Set(all);
  if (active.has(id)) {
    if (active.size <= 1) return null; // Closing the last one resets to all.
    active.delete(id);
  } else {
    active.add(id);
  }
  if (all.every((w) => active.has(w))) return null;
  return all.filter((w) => active.has(w));
}

/** Merges per-workflow single-series histograms (same bucket grid) into one multi-series histogram. */
export function mergeHistograms(items: { label: string; histogram: Histogram }[]): Histogram {
  if (!items.length) {
    return { x: new Float64Array(0), bucketSeconds: 60, total: 0, series: [] };
  }
  const first = items[0].histogram;
  const series = items
    .map(({ label, histogram }) => {
      const counts = new Float64Array(first.x.length);
      for (const s of histogram.series) {
        for (let i = 0; i < counts.length && i < s.counts.length; i++) counts[i] += s.counts[i];
      }
      const total = counts.reduce((a, b) => a + b, 0);
      return { key: label, total, counts };
    })
    .sort((a, b) => b.total - a.total);
  return {
    x: first.x,
    bucketSeconds: first.bucketSeconds,
    total: series.reduce((a, s) => a + s.total, 0),
    series,
  };
}

/** UTC YYYY-MM-DD for <input type="date">. */
export function dateParam(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/**
 * Picks a window showing the latest available data from unbounded summary totals.
 * - When daily summaries exist (`day` set), returns a window of `presetSeconds` ending on the last day.
 * - When summaries have `lastTs` but no `day` (workflow didn't group by event_date), returns the
 *   latest 24 hours ending at `lastTs` so the row histogram renders immediately.
 */
export function latestWindow(totals: SummaryTotalDto[], presetSeconds: number): Range | null {
  let latestDay = -Infinity;
  let latestTs = -Infinity;
  for (const row of totals) {
    if (Number(row.matched) <= 0) continue;
    if (row.day) {
      const d = Date.parse(row.day + 'T00:00:00Z') / 1000;
      if (!Number.isNaN(d) && d > latestDay) latestDay = d;
    }
    if (row.lastTs) {
      const ts = Date.parse(row.lastTs) / 1000;
      if (!Number.isNaN(ts) && ts > latestTs) latestTs = ts;
    }
  }
  if (latestDay > -Infinity) {
    const end = latestDay + DAY;
    const span = Math.max(DAY, presetSeconds);
    return { from: end - span, to: end };
  }
  if (latestTs > -Infinity) {
    const end = Math.ceil(latestTs / 60) * 60;
    return { from: end - DAY, to: end };
  }
  return null;
}

const NUMERIC_VALUE = /^\s*-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?\s*$/;
const VALID_FIELD_NAME = /^[A-Za-z0-9_.-]{1,128}$/;

export interface NumericFieldOption {
  name: string;
  source: 'fields' | 'attrs';
  /** True when both fields and attrs carry the same name with different values. */
  showSource: boolean;
  count: number;
  min: number;
  max: number;
}

function parseNumeric(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && NUMERIC_VALUE.test(v)) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Extracts chartable numeric fields and attributes from a sample of rows, sorted by frequency.
 * Skips an attribute when a field of the same name already has identical values.
 */
export function discoverNumericFields(
  rows: readonly RowDto[],
  limit = 12,
): NumericFieldOption[] {
  const buckets = new Map<
    string,
    { name: string; source: 'fields' | 'attrs'; count: number; min: number; max: number }
  >();

  const record = (name: string, source: 'fields' | 'attrs', n: number) => {
    const key = `${source}:${name}`;
    const prev = buckets.get(key);
    if (prev) {
      prev.count++;
      if (n < prev.min) prev.min = n;
      if (n > prev.max) prev.max = n;
    } else {
      buckets.set(key, { name, source, count: 1, min: n, max: n });
    }
  };

  for (const r of rows) {
    const fields = (r.fields ?? {}) as Record<string, unknown>;
    const attrs = (r.attrs ?? {}) as Record<string, unknown>;
    for (const [name, v] of Object.entries(fields)) {
      if (!VALID_FIELD_NAME.test(name)) continue;
      const n = parseNumeric(v);
      if (n !== null) record(name, 'fields', n);
    }
    for (const [name, v] of Object.entries(attrs)) {
      if (!VALID_FIELD_NAME.test(name)) continue;
      const n = parseNumeric(v);
      if (n === null) continue;
      if (name in fields && parseNumeric(fields[name]) === n) continue;
      record(name, 'attrs', n);
    }
  }

  const nameCounts = new Map<string, number>();
  for (const b of buckets.values()) {
    nameCounts.set(b.name, (nameCounts.get(b.name) ?? 0) + 1);
  }

  return Array.from(buckets.values())
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.source === b.source ? 0 : a.source === 'fields' ? -1 : 1) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit)
    .map((b) => ({
      ...b,
      showSource: (nameCounts.get(b.name) ?? 0) > 1,
    }));
}

export interface FormattedRowTime {
  date: string;
  clock: string;
  ms: string;
  full: string;
}

/** Splits an ISO UTC timestamp into date, HH:MM:SS, and optional .mmm so it never clips. */
export function formatRowTime(ts: string | null | undefined): FormattedRowTime {
  if (!ts) return { date: '—', clock: '', ms: '', full: '—' };
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?/.exec(ts);
  if (!m) return { date: ts, clock: '', ms: '', full: ts };
  const ms = m[3] ? '.' + m[3].slice(0, 3).padEnd(3, '0') : '';
  return {
    date: m[1],
    clock: m[2],
    ms,
    full: `${m[1]} ${m[2]}${ms} UTC`,
  };
}

export interface RowSummary {
  level: string;
  levelKind: 'error' | 'warn' | 'info' | 'other';
  message: string;
  pairs: { key: string; value: string }[];
  hasStructured: boolean;
}

const MESSAGE_KEYS = [
  'msg',
  'message',
  'text',
  'error',
  'err',
  'reason',
  'summary',
  'description',
  'detail',
];
const LEVEL_KEYS = ['level', 'severity', 'lvl'];
const SKIP_PAIR_KEYS = new Set(['ts', 'timestamp', 'time', 'date', 'datetime', 'event_time']);

function classifyLevel(lvl: string): RowSummary['levelKind'] {
  if (!lvl) return 'other';
  if (/^(ERR|ERROR|FATAL|CRIT|CRITICAL|ALERT|EMERG)/.test(lvl)) return 'error';
  if (/^(WARN|WARNING)/.test(lvl)) return 'warn';
  if (/^(INFO|NOTICE|DEBUG|TRACE)/.test(lvl)) return 'info';
  return 'other';
}

function scalarText(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return null;
}

/** Extracts a scannable level, primary message, and key=value preview chips from a row. */
export function summarizeRow(r: RowDto): RowSummary {
  const fields = (r.fields ?? {}) as Record<string, unknown>;
  const attrs = (r.attrs ?? {}) as Record<string, unknown>;

  let level = '';
  let levelKey = '';
  for (const k of LEVEL_KEYS) {
    const v = scalarText(attrs[k]) ?? scalarText(fields[k]);
    if (v) {
      level = v.toUpperCase();
      levelKey = k;
      break;
    }
  }

  let message = '';
  let messageKey = '';
  for (const k of MESSAGE_KEYS) {
    const v = scalarText(fields[k]) ?? scalarText(attrs[k]);
    if (v) {
      message = v;
      messageKey = k;
      break;
    }
  }

  const pairs: { key: string; value: string }[] = [];
  const seen = new Set<string>();
  const addFrom = (obj: Record<string, unknown>) => {
    for (const [k, rawVal] of Object.entries(obj)) {
      if (pairs.length >= 6) break;
      const lower = k.toLowerCase();
      if (seen.has(k) || lower === levelKey || lower === messageKey || SKIP_PAIR_KEYS.has(lower)) {
        continue;
      }
      const val = scalarText(rawVal);
      if (!val || (r.ts && val === r.ts)) continue;
      seen.add(k);
      pairs.push({ key: k, value: val });
    }
  };
  addFrom(fields);
  addFrom(attrs);

  return {
    level,
    levelKind: classifyLevel(level),
    message,
    pairs,
    hasStructured: Boolean(message || pairs.length),
  };
}

/** Resolves an optional UTC YYYY-MM-DD table filter into a 24h range, or falls back to the view range. */
export function resolveRowDateRange(
  dateYmd: string,
  fallbackFrom: number,
  fallbackTo: number,
): Range {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) {
    const start = Date.parse(`${dateYmd}T00:00:00Z`) / 1000;
    if (!Number.isNaN(start)) return { from: start, to: start + DAY };
  }
  return { from: fallbackFrom, to: fallbackTo };
}

export interface PageBounds {
  page: number;
  pages: number;
  start: number;
  end: number;
}

/** Computes clamped page index, total pages, and 1-based item range for a paginated table. */
export function pageBounds(page: number, pageSize: number, total: number): PageBounds {
  const size = Math.max(1, Math.floor(pageSize));
  const safeTotal = Math.max(0, Math.floor(total));
  const pages = Math.max(1, Math.ceil(safeTotal / size));
  const clamped = Math.min(pages, Math.max(1, Math.floor(page)));
  if (safeTotal === 0) return { page: 1, pages: 1, start: 0, end: 0 };
  const start = (clamped - 1) * size + 1;
  const end = Math.min(safeTotal, clamped * size);
  return { page: clamped, pages, start, end };
}
