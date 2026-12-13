// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The home page's numbers, from the one overview answer that holds every workflow: no request per workspace.

import {
  AttentionItem,
  compareToUsual,
  Comparison,
  eventSignals,
  ruleSignals,
  TERMINAL_SHARE,
  usualDay,
} from '../overview/attention';
import type { PortfolioSummary, UpcomingItem } from '../data/models/houses';
import type { WorkflowCard } from '../overview/overview-numbers';
import { ruleWorkflowIds, type WorkspaceDef } from './shared/workspace-resolver';

/** One workspace on the home page: a headline figure, its trend, and what needs a look in it. */
export interface WorkspaceSummary {
  slug: string;
  /** Events in the last 24 hours, over the workspace's timed workflows; null when none is timed. */
  last24h: number | null;
  /** The last 24 hours against the usual day. */
  change: Comparison | null;
  /** The baseline days, then the last 24 hours: one value per day. */
  spark: number[];
  /** What needs a look in this workspace, worst first. */
  issues: AttentionItem[];
}

/** The event and rule signals of some workflows. */
export function signalsOf(
  cards: readonly WorkflowCard[],
  terminalShare: number = TERMINAL_SHARE,
): AttentionItem[] {
  return [
    ...cards.map((c) => eventSignals(c, terminalShare)),
    ...cards.flatMap((c) => c.rules.map((r) => ruleSignals(r))),
  ]
    .flat()
    .sort((a, b) => b.score - a.score || a.text.localeCompare(b.text));
}

/** Sums daily series of different lengths, aligned on their last day. */
export function sumAligned(series: readonly (readonly number[])[]): number[] {
  const n = Math.max(0, ...series.map((s) => s.length));
  const out = new Array<number>(n).fill(0);
  for (const s of series) {
    const offset = n - s.length;
    s.forEach((v, i) => (out[offset + i]! += v));
  }
  return out;
}

/** A workspace's summary from the cards of its workflows. */
export function summarize(
  ws: WorkspaceDef,
  cards: readonly WorkflowCard[],
  terminalShare: number = TERMINAL_SHARE,
): WorkspaceSummary {
  const ids = new Set(ws.workflows.map((w) => w.dto.id));
  const mine = cards.filter((c) => ids.has(c.id));
  // The rules of a rules-only workflow count here too, but it has no events to add to the figures above.
  const withRules = new Set(ruleWorkflowIds(ws));
  const issues = signalsOf(
    cards.filter((c) => withRules.has(c.id)),
    terminalShare,
  );
  const timed = mine.filter((c) => c.timed !== false);
  if (!timed.length) {
    return { slug: ws.slug, last24h: null, change: null, spark: [], issues };
  }
  const days = sumAligned(timed.map((c) => c.days));
  const last24h = timed.reduce((n, c) => n + c.last24h, 0);
  return {
    slug: ws.slug,
    last24h,
    change: compareToUsual(last24h, usualDay(days)),
    spark: [...days, last24h],
    issues,
  };
}

/** The greeting for the hour: "Good morning" before noon, and so on. */
export function greeting(hour: number): string {
  return hour < 5
    ? 'Good evening'
    : hour < 12
      ? 'Good morning'
      : hour < 18
        ? 'Good afternoon'
        : 'Good evening';
}

/**
 * A first name from a user name that holds one, such as "ada.lovelace" or "Ada Lovelace": "Ada". A single-word login
 * ("gbrandtio") is not a name, so it gives null and the greeting goes without one.
 */
export function firstName(userName: string | null): string | null {
  const parts = (userName ?? '')
    .split(/@/)[0]!
    .split(/[.\s_-]+/)
    .filter(Boolean);
  if (parts.length < 2) return null;
  const first = parts[0]!;
  return first[0]!.toUpperCase() + first.slice(1).toLowerCase();
}

/** What the user's own houses need today: overdue maintenance, and today's arrivals, departures and tasks. */
export function houseToday(s: PortfolioSummary): UpcomingItem[] {
  return s.upcoming.filter((u) => u.overdue || u.date === s.asOf);
}

/**
 * The sentence under the greeting. It claims only what Home checks (the user's houses, and spikes against the usual
 * day), so it never contradicts a dashboard that also counts sources that went quiet. `property` is for a user with
 * houses or with only property sales, for whom spikes are not the news.
 */
export function headline(issues: number, workspaces: number, property = false): string {
  if (!workspaces) return 'No workspaces yet. Set up data ingestion to get your first dashboard.';
  if (!issues) {
    return property
      ? 'Nothing needs you today.'
      : 'No spikes in the last 24 hours: nothing is far above its usual day.';
  }
  const things = issues === 1 ? '1 thing needs' : `${issues} things need`;
  return `${things} a look ${property ? 'today' : 'in the last 24 hours'}.`;
}
