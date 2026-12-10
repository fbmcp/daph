// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { RowDto } from '../api/generated/models';
import { formatDuration } from './rules';

// The pure parts of related lines (docs/features/graphs.md, "Related lines"): the records around one line.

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

/** The same record listed under another id (a second request): same run, file and line. */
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
