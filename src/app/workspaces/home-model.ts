// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The home page's numbers, from the one overview answer that holds every workflow: no request per workspace.

import {
  AttentionItem,
  compareToUsual,
  Comparison,
  DEFAULT_THRESHOLDS,
  eventSignals,
  ruleSignals,
  TERMINAL_SHARE,
  usualDay,
} from '../overview/attention';
import type { DashboardPreset } from '../core/dataset';
import type { SummaryTotal } from '../data/models/analytics';
import type { PortfolioSummary, UpcomingItem } from '../data/models/houses';
import type { WorkflowCard } from '../overview/overview-numbers';
import { ruleWorkflowIds, type WorkspaceDef } from './shared/workspace-resolver';

/** One workspace on the home page: a headline figure, its trend, and what needs a look in it. */
export interface WorkspaceSummary {
  slug: string;
  /** Headline figure: last 24h events for live monitoring, or total stored rows otherwise; null when empty. */
  figure: number | null;
  /** Plain-language label under the figure, matched to the workspace's preset. */
  figureLabel: string;
  /** The last 24 hours against the usual day (monitoring only). */
  change: Comparison | null;
  /** The baseline days, then the last 24 hours: one value per day (monitoring only). */
  spark: number[];
  /** Healthy status badge when there are no issues. */
  okLabel: string;
  /** Tooltip for the healthy status badge. */
  okTitle: string;
  /** True when the workspace has no ingested rows yet (renders a muted pill instead of green). */
  empty: boolean;
  /** What needs a look in this workspace, worst first. */
  issues: AttentionItem[];
}

const PRESET_ROW_NOUN: Record<DashboardPreset, string> = {
  monitoring: 'events',
  hotels: 'records',
  schools: 'records',
  financial: 'market bars',
  'real-estate': 'transactions',
};

const MONTH_YEAR = new Intl.DateTimeFormat('en-GB', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

const DAY_MONTH_YEAR = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Formats a UTC date coverage span for a workspace card, e.g. "Jan 2024 – Dec 2025" or "latest 15 Mar 2026". */
export function formatDateSpan(firstMs: number | null, lastMs: number | null): string | null {
  if (lastMs === null || !Number.isFinite(lastMs)) return null;
  const last = new Date(lastMs);
  if (firstMs === null || !Number.isFinite(firstMs) || firstMs >= lastMs) {
    return `latest ${DAY_MONTH_YEAR.format(last)}`;
  }
  const first = new Date(firstMs);
  const startLabel = MONTH_YEAR.format(first);
  const endLabel = MONTH_YEAR.format(last);
  return startLabel === endLabel ? DAY_MONTH_YEAR.format(last) : `${startLabel} – ${endLabel}`;
}

function rowNounOf(ws: WorkspaceDef): string {
  const custom = new Set(
    ws.workflows.map((w) => w.dataset?.labels?.many?.trim()).filter((x): x is string => !!x),
  );
  if (custom.size === 1) return [...custom][0]!;
  return PRESET_ROW_NOUN[ws.preset] ?? 'records';
}

const RECENT_COUNT = new Intl.NumberFormat();

/**
 * Flags the worst historical spike day inside a workflow's recent `days` window when its final 24h is calm.
 * Ensures monthly/batch ingests with a mid-month outage do not appear as "No spikes" on Home.
 */
export function recentWindowSignals(
  cards: readonly WorkflowCard[],
  alreadyFlagged: ReadonlySet<string> = new Set(),
): AttentionItem[] {
  const out: AttentionItem[] = [];
  for (const c of cards) {
    if (c.timed === false || alreadyFlagged.has(c.id)) continue;
    const days = c.days ?? [];
    if (days.length < 4) continue;
    const sorted = [...days].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median =
      sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
    const peak = sorted[sorted.length - 1]!;
    const t = c.thresholds ?? DEFAULT_THRESHOLDS;
    const extra = peak - median;
    if (extra < t.eventsMinExtra) continue;
    const ratio = median > 0 ? peak / median : t.eventsRatio;
    if (median > 0 && ratio < t.eventsRatio) continue;
    out.push({
      kind: 'events',
      score: ratio * 0.9, // slightly below live final-24h spikes of the same ratio
      short: median > 0 ? `${ratio.toFixed(1)}× peak` : `${RECENT_COUNT.format(Math.round(peak))} peak`,
      text: `${c.id} spiked to ${RECENT_COUNT.format(Math.round(peak))} in one day`,
      why:
        median > 0
          ? `${ratio.toFixed(1)}× usual day (${RECENT_COUNT.format(Math.round(median))}) in recent data`
          : `${RECENT_COUNT.format(Math.round(peak))} events in one day in recent data`,
      spark: [...days, c.last24h],
      link: { path: ['/workflows', c.id] },
    });
  }
  return out;
}

/** The event and rule signals of some workflows. */
export function signalsOf(
  cards: readonly WorkflowCard[],
  terminalShare: number = TERMINAL_SHARE,
  includeEvents = true,
): AttentionItem[] {
  const flaggedWfs = new Set<string>();
  const liveEvents: AttentionItem[] = [];
  if (includeEvents) {
    for (const c of cards) {
      const items = eventSignals(c, terminalShare);
      if (items.length) {
        flaggedWfs.add(c.id);
        liveEvents.push(...items);
      }
    }
  }
  const recentEvents = includeEvents ? recentWindowSignals(cards, flaggedWfs) : [];
  return [
    ...liveEvents,
    ...recentEvents,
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

function parseTs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** A workspace's summary from its workflow cards and all-time workflow totals. */
export function summarize(
  ws: WorkspaceDef,
  cards: readonly WorkflowCard[],
  terminalShare: number = TERMINAL_SHARE,
  totals: readonly SummaryTotal[] = [],
): WorkspaceSummary {
  const isMonitoring = ws.preset === 'monitoring';
  const ids = new Set(ws.workflows.map((w) => w.dto.id));
  const mine = cards.filter((c) => ids.has(c.id));
  const mineById = new Map(mine.map((c) => [c.id, c]));
  const totalById = new Map<string, SummaryTotal>();
  for (const t of totals) {
    if (t.workflow) totalById.set(t.workflow, t);
  }

  // The rules of a rules-only workflow count here too, but it has no events to add to the figures above.
  const withRules = new Set(ruleWorkflowIds(ws));
  const issues = signalsOf(
    cards.filter((c) => withRules.has(c.id)),
    terminalShare,
    isMonitoring,
  );

  // Total stored rows and date coverage across every workflow in the workspace.
  let totalRows = 0;
  let firstMs: number | null = null;
  let lastMs: number | null = null;
  for (const w of ws.workflows) {
    const id = w.dto.id;
    const card = mineById.get(id);
    const tot = totalById.get(id);
    const dedupeRows = Number(w.dto.dedupe?.rows ?? card?.dedupe?.rows ?? 0);
    const matched = Number(tot?.matched ?? 0);
    const windowSum = card ? card.last24h + card.days.reduce((a, b) => a + b, 0) : 0;
    totalRows += dedupeRows > 0 ? dedupeRows : matched > 0 ? matched : windowSum;

    const f = parseTs(tot?.firstTs);
    if (f !== null && (firstMs === null || f < firstMs)) firstMs = f;
    const l = parseTs(tot?.lastTs) ?? parseTs(card?.lastTs);
    if (l !== null && (lastMs === null || l > lastMs)) lastMs = l;
  }

  if (isMonitoring) {
    const timed = mine.filter((c) => c.timed !== false);
    if (timed.length) {
      const days = sumAligned(timed.map((c) => c.days));
      const last24h = timed.reduce((n, c) => n + c.last24h, 0);
      const usual = usualDay(days);
      if (last24h > 0 || usual > 0) {
        return {
          slug: ws.slug,
          figure: last24h,
          figureLabel: 'events in the last 24 hours, against the usual day',
          change: compareToUsual(last24h, usual),
          spark: [...days, last24h],
          okLabel: 'No spikes',
          okTitle: 'Nothing far above its usual day in the last 24 hours',
          empty: false,
          issues,
        };
      }
    }
    if (totalRows > 0) {
      const span = formatDateSpan(firstMs, lastMs);
      return {
        slug: ws.slug,
        figure: totalRows,
        figureLabel: span ? `events · ${span}` : 'events stored',
        change: null,
        spark: [],
        okLabel: 'No spikes',
        okTitle: 'Nothing far above its usual day in the last 24 hours',
        empty: false,
        issues,
      };
    }
    return {
      slug: ws.slug,
      figure: null,
      figureLabel: '',
      change: null,
      spark: [],
      okLabel: 'No data yet',
      okTitle: 'No events ingested yet',
      empty: true,
      issues,
    };
  }

  if (totalRows > 0) {
    const noun = rowNounOf(ws);
    const span = formatDateSpan(firstMs, lastMs);
    return {
      slug: ws.slug,
      figure: totalRows,
      figureLabel: span ? `${noun} · ${span}` : `${noun} stored`,
      change: null,
      spark: [],
      okLabel: 'Up to date',
      okTitle: 'No failed runs or rule alerts',
      empty: false,
      issues,
    };
  }

  return {
    slug: ws.slug,
    figure: null,
    figureLabel: '',
    change: null,
    spark: [],
    okLabel: 'No data yet',
    okTitle: 'No data ingested yet',
    empty: true,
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

export type HeadlineMode = 'monitoring' | 'houses' | 'workspace';

/**
 * The sentence under the greeting. It claims only what Home checks (the user's houses, and spikes against the usual
 * day for monitoring workspaces), so it never uses monitoring language on non-monitoring deployments.
 */
export function headline(
  issues: number,
  workspaces: number,
  mode: HeadlineMode | boolean = 'monitoring',
): string {
  const m: HeadlineMode = typeof mode === 'boolean' ? (mode ? 'houses' : 'monitoring') : mode;
  if (!workspaces) return 'No workspaces yet. Set up data ingestion to get your first dashboard.';
  if (!issues) {
    if (m === 'monitoring') {
      return 'No spikes in the last 24 hours: nothing is far above its usual day.';
    }
    if (m === 'houses') return 'Nothing needs you today.';
    return 'Nothing needs a look today.';
  }
  const things = issues === 1 ? '1 thing needs' : `${issues} things need`;
  return `${things} a look ${m === 'monitoring' ? 'in the last 24 hours' : 'today'}.`;
}
