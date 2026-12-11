// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { ScopeContext } from '../ai/assist';
import type { DashboardTile, TileSpec } from '../data/dashboard-types';
import type { ReportBlock, ReportDocument } from '../data/models/reports';
import { customDays, customRange } from '../dashboards/spec';
import { DAY, iso, resolveRange, type Range } from '../dashboards/tile-data';
import { chart, heading, paragraph } from './report-blocks';

/**
 * The periods a report can cover, counted back from the newest ingested data (DataClock), not from today: an archive
 * of last year's logs reports on last year. Each is a tile range, so every chart of the report reads the same days.
 * A report can instead cover custom dates (its `from` and `to`).
 */
export const REPORT_RANGES: { id: string; label: string }[] = [
  { id: 'last_24h', label: '24 hours' },
  { id: 'last_7d', label: '7 days' },
  { id: 'last_30d', label: '30 days' },
  { id: 'last_90d', label: '90 days' },
  { id: 'last_365d', label: '12 months' },
];

type Period = Pick<ReportDocument, 'range' | 'from' | 'to'>;

/** The days a report covers, with its relative period counted back from `at` (the newest data's end, DataClock). */
export function reportRange(r: Period, at: number): Range {
  if (r.from && r.to) return resolveRange({ range: null, from: r.from, to: r.to }, at);
  return resolveRange({ range: r.range ?? 'last_7d', from: null, to: null }, at);
}

/**
 * What the assistant is told about a report: its vertical and the exact days it covers. A relative period is sent as
 * those days, because the assistant counts "last 7 days" back from today, and the newest data may be older.
 */
export function reportScope(r: Pick<ReportDocument, 'preset'> & Period, at: number): ScopeContext {
  const s: ScopeContext = {};
  if (r.preset) s.preset = r.preset;
  const days = reportRange(r, at);
  s.from = iso(days.from);
  s.to = iso(days.to);
  return s;
}

/** A short date: "5 Dec", with the year when it is not this year (or when `year` is asked for). */
function shortDay(s: number, now: number, year = false): string {
  const d = new Date(s * 1000);
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(year || d.getUTCFullYear() !== new Date(now * 1000).getUTCFullYear()
      ? { year: 'numeric' }
      : {}),
    timeZone: 'UTC',
  });
}

/**
 * The days a report covers in words, both ends included: "29 Nov – 5 Dec 2025", or "5 Dec 2025" for one day. A
 * 24-hour period that does not start at midnight keeps its hours: "4 Dec 14:00 – 5 Dec 14:00".
 */
export function periodDates(r: Period, at: number, now = at, year = false): string {
  const days = reportRange(r, at);
  const last = Math.max(days.from, days.to - 1);
  if (days.from % DAY !== 0 && days.days === null) {
    const time = (s: number) => new Date(s * 1000).toISOString().slice(11, 16);
    return `${shortDay(days.from, now, year)} ${time(days.from)} – ${shortDay(days.to, now, year)} ${time(days.to)} UTC`;
  }
  const a = shortDay(days.from, now, year);
  const b = shortDay(last, now, year);
  return a === b ? a : `${a} – ${b}`;
}

/** Custom dates (UTC days, both included) as a report's fixed period, or null when they are not a valid range. */
export function customPeriod(from: string, to: string): Period | null {
  const fixed = customRange(from, to);
  return fixed ? { range: null, from: fixed.from, to: fixed.to } : null;
}

/** The first and last day of a report's period, for date inputs; a relative period gives the days it covers at `at`. */
export function periodDays(r: Period, at: number): { from: string; to: string } {
  const days = reportRange(r, at);
  return customDays(iso(days.from), iso(days.to));
}

/** A chart's spec on the report's period, so a chart the assistant proposed for other days matches the report. */
export function onPeriod(
  spec: TileSpec,
  r: Pick<ReportDocument, 'range' | 'from' | 'to'>,
): TileSpec {
  if (r.from && r.to) return { ...spec, range: null, from: r.from, to: r.to };
  return { ...spec, range: r.range ?? spec.range ?? 'last_7d', from: null, to: null };
}

/** The most charts placed in a section when the assistant did not name them. */
export const MAX_SECTION_CHARTS = 2;

/**
 * One written section as blocks: its heading, the text (marked as the assistant's, with what it read), then the
 * charts. `chosen` names the tiles write_section kept. When it named none (small models often forget the ids), the
 * charts it showed while writing are placed instead, at most two, so the section still carries its data.
 */
export function sectionBlocks(
  title: string,
  text: string,
  sources: string[],
  tiles: DashboardTile[],
  chosen: string[],
  r: Pick<ReportDocument, 'range' | 'from' | 'to'>,
): ReportBlock[] {
  const blocks: ReportBlock[] = [heading(title, 1)];
  if (text.trim()) blocks.push(paragraph(text.trim(), true, sources));
  const placed = chosen.length
    ? chosen.flatMap((id) => tiles.filter((t) => t.id === id))
    : tiles.slice(0, MAX_SECTION_CHARTS);
  for (const t of placed) blocks.push(chart(onPeriod(t.spec, r)));
  return blocks;
}

/** The ways a paragraph can be rewritten. */
export type RewriteHow = 'clearer' | 'shorter' | 'longer' | 'translate';

/** The instruction for a rewrite. The assistant gets no tools for it: it keeps every number as it is. */
export function rewriteAsk(how: RewriteHow, text: string, language = ''): string {
  const what: Record<RewriteHow, string> = {
    clearer: 'Rewrite this paragraph so it is clearer and easier to read.',
    shorter: 'Make this paragraph about half as long. Keep the most important numbers.',
    longer:
      'Explain this paragraph in a little more detail, without adding numbers that are not in it.',
    translate: `Translate this paragraph into ${language.trim() || 'English'}.`,
  };
  return `${what[how]}\n\n---\n${text}`;
}

/** Runs `work` over the items, at most `limit` at a time, in order of start. */
export async function inPool<T>(
  items: readonly T[],
  limit: number,
  work: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      await work(items[i], i);
    }
  });
  await Promise.all(lanes);
}

/**
 * The blocks with a section's placeholder replaced by its written blocks. A placeholder is the heading block
 * whose id is `placeholderId`, followed by its empty paragraph (a template's or the outline's), if any.
 */
export function fillSection(
  blocks: ReportBlock[],
  placeholderId: string,
  written: ReportBlock[],
): ReportBlock[] {
  const at = blocks.findIndex((b) => b.id === placeholderId);
  if (at < 0) return [...blocks, ...written];
  const next = blocks[at + 1];
  const drop = next && next.type === 'text' && !next.text?.trim() ? 2 : 1;
  return [...blocks.slice(0, at), ...written, ...blocks.slice(at + drop)];
}

/** The sections a report's headings make: each level-1 heading and the hint of the empty paragraph after it. */
export function sectionsOf(
  blocks: ReportBlock[],
): { id: string; heading: string; ask: string; empty: boolean }[] {
  const out: { id: string; heading: string; ask: string; empty: boolean }[] = [];
  blocks.forEach((b, i) => {
    if (b.type !== 'heading' || (b.level ?? 1) !== 1) return;
    const next = blocks[i + 1];
    const empty = !next || next.type === 'heading' || (next.type === 'text' && !next.text?.trim());
    out.push({
      id: b.id,
      heading: b.text ?? '',
      ask: next?.type === 'text' ? (next.title ?? '') : '',
      empty,
    });
  });
  return out;
}
