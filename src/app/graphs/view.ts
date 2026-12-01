// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { SummaryTotalDto } from '../api/generated/models';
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
