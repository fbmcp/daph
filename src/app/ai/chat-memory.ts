// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { DashboardTile } from '../data/dashboard-types';
import type { ActionProposal } from '../data/models/assistant';

/** One question and its answer. */
export interface Turn {
  question: string;
  steps: string[];
  text: string;
  tiles: DashboardTile[];
  /** Proposed CRUD actions awaiting or completed via human confirmation. */
  proposals?: ActionProposal[];
  error: string | null;
  /** What the assistant says about the user's daily limit, when they are near it. */
  notice?: string;
  done: boolean;
  /** How the user rated the answer, once they did. */
  rating?: 'up' | 'down' | null;
  /** The report the answer was added to. */
  report?: { id: string; title: string } | null;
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
  const applied = (t.proposals ?? []).filter((p) => p.status === 'applied');
  if (applied.length) {
    const summary = applied.map((p) => `${p.tool}: ${p.result?.summary || p.summary}`);
    parts.push(`[Actions applied: ${summary.join('; ')}]`);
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
    .replace(/^\s*\[(Data read|Tiles shown|Actions applied):[^\n]*$/gm, '')
    .replace(FOLLOW_UP, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The next questions the model suggests: its "Follow-up: ..." lines, at most 3. */
export function followUps(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(FOLLOW_UP)) {
    const q = m[1].replace(/^[*_"“]+|[*_"”]+$/g, '').trim();
    if (q && q.length <= 200 && !out.includes(q)) out.push(q);
  }
  return out.slice(0, 3);
}

/** At most this many questions are kept across a reload. */
export const KEPT_TURNS = 20;

/** The conversation as saved in the browser: its id and the answered questions. */
export interface SavedChat {
  id: string;
  turns: Turn[];
}

/**
 * The conversation as text for sessionStorage. Only finished questions are kept: one still streaming would come back
 * as an answer that never ends.
 */
export function serializeChat(id: string, turns: Turn[]): string {
  const done = turns.filter((t) => t.done).slice(-KEPT_TURNS);
  return JSON.stringify({ id, turns: done } satisfies SavedChat);
}

/** Reads what `serializeChat` wrote. Anything else (empty, old, damaged) is no conversation. */
export function parseChat(text: string | null): SavedChat | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as Partial<SavedChat> | null;
    if (!v || typeof v.id !== 'string' || !Array.isArray(v.turns)) return null;
    const turns = v.turns.filter(
      (t): t is Turn =>
        !!t &&
        typeof t.question === 'string' &&
        typeof t.text === 'string' &&
        Array.isArray(t.steps) &&
        Array.isArray(t.tiles) &&
        t.done === true,
    );
    return { id: v.id, turns: turns.slice(-KEPT_TURNS) };
  } catch {
    return null;
  }
}
