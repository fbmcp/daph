// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { ScopeContext } from '../ai/assist';
import type { DashboardTile, TileSpec } from '../data/dashboard-types';
import type { ReportBlock, ReportDocument } from '../data/models/reports';
import { chart, heading, paragraph } from './report-blocks';

/** The periods a report can cover. Each is a tile range, so every chart of the report reads the same days. */
export const REPORT_RANGES: { id: string; label: string }[] = [
  { id: 'last_24h', label: '24 hours' },
  { id: 'last_7d', label: '7 days' },
  { id: 'last_30d', label: '30 days' },
  { id: 'last_90d', label: '90 days' },
  { id: 'last_365d', label: '12 months' },
];

/** What the assistant is told about a report: its vertical and its period. */
export function reportScope(
  r: Pick<ReportDocument, 'preset' | 'range' | 'from' | 'to'>,
): ScopeContext {
  const s: ScopeContext = {};
  if (r.preset) s.preset = r.preset;
  if (r.from && r.to) {
    s.from = r.from;
    s.to = r.to;
  } else if (r.range) {
    s.range = r.range;
  }
  return s;
}

/** A chart's spec on the report's period, so a chart the assistant proposed for other days matches the report. */
export function onPeriod(
  spec: TileSpec,
  r: Pick<ReportDocument, 'range' | 'from' | 'to'>,
): TileSpec {
  if (r.from && r.to) return { ...spec, range: null, from: r.from, to: r.to };
  return { ...spec, range: r.range ?? spec.range ?? 'last_7d', from: null, to: null };
}

/**
 * One written section as blocks: its heading, the text (marked as the assistant's, with what it read), then the
 * charts it chose. `chosen` names the tiles write_section kept; when it kept none, none are added.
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
  for (const id of chosen) {
    const t = tiles.find((x) => x.id === id);
    if (t) blocks.push(chart(onPeriod(t.spec, r)));
  }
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
