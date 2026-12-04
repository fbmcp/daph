// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DashboardTile } from '../api/generated/models';

/** One question and its answer. */
export interface Turn {
  question: string;
  steps: string[];
  text: string;
  tiles: DashboardTile[];
  error: string | null;
  done: boolean;
}

/**
 * An earlier answer as the model sees it next time: its text, plus what it read and showed. fbmcp-assist keeps
 * nothing between questions, so without this a follow-up ("yes, show a chart") loses the workflow ids and dates.
 */
export function remembered(t: Turn): string {
  const parts = [withoutNotes(t.text)];
  if (t.steps.length) parts.push(`[Data read: ${t.steps.join('; ')}]`);
  if (t.tiles.length) {
    const tiles = t.tiles.map((x) => {
      const s = x.spec;
      const scope = [
        s.kind,
        s.workflow,
        s.category,
        s.range ?? (s.from && s.to ? `${s.from} to ${s.to}` : null),
      ];
      return `${s.title} (${scope.filter(Boolean).join(', ')})`;
    });
    parts.push(`[Tiles shown: ${tiles.join('; ')}]`);
  }
  return parts.filter(Boolean).join('\n').slice(0, 8000);
}

const FOLLOW_UP = /^\s*(?:[-*>]\s*)?\**follow[- ]up\**:\**\s*(.+?)\s*$/gim;

/**
 * The answer without lines that copy the portal's own notes ([Data read: ...], [Tiles shown: ...]) and without the
 * "Follow-up: ..." lines, which the chat shows as buttons instead.
 */
export function withoutNotes(text: string): string {
  return text
    .replace(/^\s*\[(Data read|Tiles shown):[^\n]*$/gm, '')
    .replace(FOLLOW_UP, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The next questions the model suggests: its "Follow-up: ..." lines, at most 3. */
export function followUps(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(FOLLOW_UP)) {
    const q = m[1].replace(/^["“]|["”]$/g, '').trim();
    if (q && q.length <= 200 && !out.includes(q)) out.push(q);
  }
  return out.slice(0, 3);
}
