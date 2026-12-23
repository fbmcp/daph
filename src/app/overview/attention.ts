// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { Agent } from '../data/models/fleet';
import type { WorkItem } from '../data/models/runs';
import type { RuleDisplay } from '../data/models/rules';
import { formatDuration } from '../graphs/rules';
import { workState } from '../runs/status';

/**
 * What the Overview calls "needs attention". Every signal compares the
 * last 24 hours with the usual day: the average of the BASELINE_DAYS whole UTC days before today.
 * The values below are the defaults; operators change them for everyone in Settings › Detection (overview/detection.ts),
 * and fbmcp-c answers with its own copy of these defaults.
 */
export const BASELINE_DAYS = 14;
/** Events: at least twice the usual day, and at least this many more events. */
export const EVENTS_RATIO = 2;
export const EVENTS_MIN_EXTRA = 100;
/** A terminal: at least four times its usual day, and at least this many more events. */
export const TERMINAL_RATIO = 4;
export const TERMINAL_MIN_EXTRA = 200;
/** A spike is "mostly" one terminal when that terminal holds more than this share of the extra events. */
export const TERMINAL_SHARE = 0.5;
/** Flows: the failed and timed-out share at least doubles, with at least this many of them. */
export const FAIL_RATIO = 2;
export const FAIL_MIN = 20;
/** Flows: p95 at least 1.5 times the usual p95, over at least this many timed flows. */
export const SLOW_RATIO = 1.5;
export const SLOW_MIN = 20;

/** The thresholds above as one object. A workflow may override any of them (`thresholdsOf`). */
export interface Thresholds {
  eventsRatio: number;
  eventsMinExtra: number;
  terminalRatio: number;
  terminalMinExtra: number;
  failRatio: number;
  failMin: number;
  slowRatio: number;
  slowMin: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  eventsRatio: EVENTS_RATIO,
  eventsMinExtra: EVENTS_MIN_EXTRA,
  terminalRatio: TERMINAL_RATIO,
  terminalMinExtra: TERMINAL_MIN_EXTRA,
  failRatio: FAIL_RATIO,
  failMin: FAIL_MIN,
  slowRatio: SLOW_RATIO,
  slowMin: SLOW_MIN,
};

/** `base` (default: the defaults) with a workflow's own values on top; values that are not numbers are ignored. */
export function thresholdsOf(
  overrides: object | null | undefined,
  base: Thresholds = DEFAULT_THRESHOLDS,
): Thresholds {
  const out = { ...base };
  for (const [k, v] of Object.entries(overrides ?? {})) {
    if (k in out && typeof v === 'number' && Number.isFinite(v)) out[k as keyof Thresholds] = v;
  }
  return out;
}

/** What each threshold means, in plain words, and the smallest value fbmcp-c accepts. */
export const THRESHOLD_FIELDS: readonly {
  key: keyof Thresholds;
  label: string;
  hint: string;
  min: number;
}[] = [
  {
    key: 'eventsRatio',
    label: 'Events: times the usual day',
    hint: 'Flag a workflow at this many times its usual day.',
    min: 1,
  },
  {
    key: 'eventsMinExtra',
    label: 'Events: at least this many more',
    hint: 'And at least this many more events than usual.',
    min: 0,
  },
  {
    key: 'terminalRatio',
    label: 'Terminal: times its usual day',
    hint: 'Flag a terminal at this many times its own usual day.',
    min: 1,
  },
  {
    key: 'terminalMinExtra',
    label: 'Terminal: at least this many more',
    hint: 'And at least this many more events than usual.',
    min: 0,
  },
  {
    key: 'failRatio',
    label: 'Rules: times the usual problems',
    hint: 'Flag a rule when its share of problems, or the time they lasted, is this many times the usual.',
    min: 1,
  },
  {
    key: 'failMin',
    label: 'Rules: at least this many problems',
    hint: 'And at least this many problems. A rule whose every case is a problem needs only one.',
    min: 0,
  },
  {
    key: 'slowRatio',
    label: 'Rules: times the usual length',
    hint: 'Flag a rule when its slowest 5% take this many times as long as usual.',
    min: 1,
  },
  {
    key: 'slowMin',
    label: 'Rules: at least this many with a length',
    hint: 'And at least this many cases with a length.',
    min: 0,
  },
];

/** Only the thresholds `overrides` sets, by name. */
export function thresholdOverrides(overrides: object | null | undefined): Partial<Thresholds> {
  const all = thresholdsOf(overrides);
  const keys = Object.keys(overrides ?? {}) as (keyof Thresholds)[];
  return Object.fromEntries(keys.filter((k) => k in all).map((k) => [k, all[k]]));
}

/**
 * The one order thresholds come from: the defaults above, the portal-wide settings (`base`, from Settings › Detection),
 * then the workflow's own, then what the component showing them is configured with.
 */
export function resolveThresholds(
  workflow: object | null | undefined,
  component: Partial<Thresholds> = {},
  base: Thresholds = DEFAULT_THRESHOLDS,
): Thresholds {
  return { ...thresholdsOf(workflow, base), ...component };
}

/** An enabled agent unseen for this long counts as offline. */
export const AGENT_STALE_SECONDS = 15 * 60;
/**
 * Where runs and agents sort among the data signals (which start at 1.5). An offline agent goes first:
 * its workflows get no new data, so the other numbers may look calmer than they are. A failed run goes
 * after the data signals: it is often retried, and the Runs page has the details.
 */
export const AGENT_SCORE = 100;
export const RUN_SCORE = 1;
/** The list stays short: the worst first, this many at most. */
export const MAX_ITEMS = 8;

/** One workflow's events: the usual days and the last 24 hours. */
export interface WorkflowNumbers {
  id: string;
  /** Events per whole UTC day, oldest first (BASELINE_DAYS of them, or fewer for a new workflow). */
  days: number[];
  last24h: number;
  /** Events per terminal in the last 24 hours (the biggest ones). */
  terminals24h: { terminal: string; count: number }[];
  /** Each terminal's events over the baseline days. */
  terminalBaseline: Record<string, number>;
  /** This workflow's thresholds; the defaults when absent. */
  thresholds?: Thresholds;
  /**
   * False when the rows are not things that happen over time (records, measurements): "more than a usual day" means
   * nothing for them, so no event or terminal signal is raised.
   */
  timed?: boolean;
}

/** What one rule found: the last 24 hours and the baseline days. */
export interface RuleNumbers {
  workflow: string;
  name: string;
  kind: string | null;
  last24h: RuleWindow;
  baseline: RuleWindow;
  baselineDays: number;
  display: RuleDisplay;
  /** The workflow's thresholds; the defaults when absent. */
  thresholds?: Thresholds;
}

export interface RuleWindow {
  count: number;
  completed: number;
  /** The ones the rule calls a problem. */
  failures: number;
  /** How long those lasted together, in milliseconds. */
  badMs: number;
  /** The cases with a length, and where the slowest 5% begin, in milliseconds. */
  timed: number;
  p95: number | null;
}

export type AttentionKind =
  | 'events'
  | 'terminal'
  | 'failures'
  | 'slow'
  | 'run'
  | 'agent'
  /** A dedupe workflow's measures changed with its last read. */
  | 'export'
  /** A dimension value far from the others. */
  | 'peer';

/** Where an item leads: a route and its query parameters. */
export interface Link {
  path: string[];
  query?: Record<string, string>;
}

export interface AttentionItem {
  kind: AttentionKind;
  /** One sentence in plain words. */
  text: string;
  /** The same, without the workflow's name: for a line under that workflow on the Overview. */
  short: string;
  /** Why it is listed: what is usual. */
  why: string;
  /** How far from usual; the list is sorted by it, worst first. */
  score: number;
  /** Where to act on it, when there is a live page for it. */
  link?: Link;
  /** Daily values for a small chart, the last one being the last 24 hours. */
  spark?: number[];
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (share: number) => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
const times = (ratio: number) => `${ratio.toFixed(ratio < 10 ? 1 : 0)}×`;

/** The usual day: the average of the baseline days; 0 without any. */
export function usualDay(days: readonly number[]): number {
  return days.length ? days.reduce((a, b) => a + b, 0) / days.length : 0;
}

/**
 * A workflow with far more events than usual, naming the terminal that holds most of the extra; and
 * terminals far above their own usual day that are not that terminal.
 */
export function eventSignals(
  w: WorkflowNumbers,
  terminalShare: number = TERMINAL_SHARE,
): AttentionItem[] {
  const out: AttentionItem[] = [];
  if (w.timed === false) return out;
  const t = w.thresholds ?? DEFAULT_THRESHOLDS;
  const usual = usualDay(w.days);
  const extra = w.last24h - usual;
  const days = Math.max(1, w.days.length);
  let named: string | undefined;
  if (usual > 0 && w.last24h >= t.eventsRatio * usual && extra >= t.eventsMinExtra) {
    const top = w.terminals24h.reduce<{ terminal: string; extra: number } | undefined>(
      (best, x) => {
        const e = x.count - (w.terminalBaseline[x.terminal] ?? 0) / days;
        return !best || e > best.extra ? { terminal: x.terminal, extra: e } : best;
      },
      undefined,
    );
    if (top && top.extra > terminalShare * extra) named = top.terminal;
    const ratio = w.last24h / usual;
    out.push({
      kind: 'events',
      text:
        `${w.id}: ${times(ratio)} more events than usual in the last 24 hours` +
        (named ? `, mostly ${named}` : ''),
      why: `${fmt(w.last24h)} events; usually ${fmt(usual)} a day`,
      short: named
        ? `${times(ratio)} the usual events, mostly ${named}`
        : `${times(ratio)} the usual events`,
      score: ratio,
      spark: [...w.days, w.last24h],
    });
  }
  for (const tm of w.terminals24h) {
    if (tm.terminal === named) continue;
    const tUsual = (w.terminalBaseline[tm.terminal] ?? 0) / days;
    if (tm.count - tUsual < t.terminalMinExtra) continue;
    if (tUsual > 0 && tm.count < t.terminalRatio * tUsual) continue;
    const ratio = tUsual > 0 ? tm.count / tUsual : t.terminalRatio * 2;
    out.push({
      kind: 'terminal',
      text:
        tUsual > 0
          ? `${tm.terminal}: ${times(ratio)} its usual ${w.id} events`
          : `${tm.terminal}: ${w.id} events, where there usually are none`,
      why: `${fmt(tm.count)} in the last 24 hours; usually ${fmt(tUsual)} a day`,
      short:
        tUsual > 0
          ? `${tm.terminal}: ${times(ratio)} its usual events`
          : `${tm.terminal}: events, where there usually are none`,
      score: ratio,
    });
  }
  return out;
}

/** What a rule's problems are called: "no answer or asked again without an answer". */
function problemWords(d: RuleDisplay): string {
  return Object.values(d.outcomes)
    .filter((o) => o.tone === 'bad' && !o.hide)
    .map((o) => o.label.charAt(0).toLowerCase() + o.label.slice(1))
    .join(' or ');
}

/** A rule whose problems happen more often or last longer than usual, or whose cases take longer. */
export function ruleSignals(r: RuleNumbers): AttentionItem[] {
  const out: AttentionItem[] = [];
  const t = r.thresholds ?? DEFAULT_THRESHOLDS;
  const d = r.display;
  const now = r.last24h;
  const base = r.baseline;
  if (d.caseIsProblem) {
    // Every case is a problem, so a share says nothing: compare how long they lasted together.
    const usual = base.badMs / Math.max(1, r.baselineDays);
    if (now.failures > 0 && now.badMs > 0 && now.badMs >= t.failRatio * usual) {
      const cases = `${fmt(now.failures)} ${now.failures === 1 ? d.caseOne : d.caseMany}`;
      const before = usual > 0 ? `usually ${formatDuration(usual)} a day` : 'usually none';
      out.push({
        kind: 'failures',
        text: `${d.question} ${cases}, ${formatDuration(now.badMs)} in the last 24 hours`,
        why: before,
        short: `${cases}, ${formatDuration(now.badMs)} (${before})`,
        score: usual > 0 ? now.badMs / usual : t.failRatio * 2,
      });
    }
    return out;
  }
  if (now.count > 0 && now.failures > 0 && now.failures >= t.failMin) {
    const share = now.failures / now.count;
    const usual = base.count > 0 ? base.failures / base.count : 0;
    if (usual === 0 || share >= t.failRatio * usual) {
      const what = `${pct(share)} of ${d.caseMany}: ${problemWords(d)}`;
      const before = usual > 0 ? `usually ${pct(usual)}` : 'usually none';
      out.push({
        kind: 'failures',
        text: `${d.question} ${what}`,
        why: before,
        short: `${what} (${before})`,
        score: usual > 0 ? share / usual : t.failRatio * 2,
      });
    }
  }
  if (now.p95 !== null && base.p95 !== null && base.p95 > 0 && now.timed >= t.slowMin) {
    const ratio = now.p95 / base.p95;
    if (ratio >= t.slowRatio) {
      const what = `the slowest 5% of ${d.caseMany} took over ${formatDuration(now.p95)}`;
      out.push({
        kind: 'slow',
        text: `${d.question} ${what.charAt(0).toUpperCase()}${what.slice(1)}`,
        why: `usually over ${formatDuration(base.p95)}`,
        short: `${what} (usually over ${formatDuration(base.p95)})`,
        score: ratio,
      });
    }
  }
  return out;
}

/** Runs that failed or were abandoned in the last 24 hours: one item each, or one for many. */
export function runSignals(work: readonly WorkItem[], now: number): AttentionItem[] {
  const failed = work.filter(
    (w) =>
      !!w.finishedAt &&
      Date.parse(w.finishedAt) / 1000 >= now - 86_400 &&
      workState(w).tone === 'bad',
  );
  if (failed.length === 0) return [];
  if (failed.length > 2) {
    const wfs = [...new Set(failed.map((w) => w.workflowId))].sort();
    return [
      {
        kind: 'run',
        text: `${failed.length} runs failed in the last 24 hours`,
        why: `workflows ${wfs.join(', ')}`,
        short: `${failed.length} runs failed`,
        score: RUN_SCORE,
        link: { path: ['/settings/runs'] },
      },
    ];
  }
  return failed.map((w) => ({
    kind: 'run' as const,
    text: `${w.workflowId} run ${workState(w).label.toLowerCase()}`,
    why: `finished ${ago(w.finishedAt, now)}${w.claimedBy ? ` on ${w.claimedBy}` : ''}`,
    short: `run ${workState(w).label.toLowerCase()}`,
    score: RUN_SCORE,
    link: { path: ['/settings/runs', w.workId] },
  }));
}

/** Enabled agents that are offline, or that have not been seen for a while. */
export function agentSignals(
  agents: readonly Agent[],
  now: number,
  staleSeconds: number = AGENT_STALE_SECONDS,
): AttentionItem[] {
  const off = agents.filter((a) => !a.disabled && !isOnline(a, now, staleSeconds));
  if (off.length === 0) return [];
  const names = off.map((a) => a.displayName || a.id);
  return [
    {
      kind: 'agent',
      text:
        off.length === 1
          ? `Agent ${names[0]} is offline`
          : `${off.length} agents are offline: ${names.slice(0, 3).join(', ')}${off.length > 3 ? '…' : ''}`,
      why:
        off.length === 1
          ? `last seen ${ago(off[0].lastSeenAt, now)}`
          : 'their workflows get no new data',
      short: off.length === 1 ? `${names[0]} offline` : `${off.length} agents offline`,
      score: AGENT_SCORE,
      link: { path: ['/settings/agents'] },
    },
  ];
}

/** Online, and seen in the last `staleSeconds` (an agent that stopped without saying so). */
export function isOnline(
  a: Agent,
  now: number,
  staleSeconds: number = AGENT_STALE_SECONDS,
): boolean {
  if (!a.online) return false;
  if (!a.lastSeenAt) return true;
  return now - Date.parse(a.lastSeenAt) / 1000 < staleSeconds;
}

/**
 * A number against its usual value, the same way on every page:
 * "2.7×" reads alike for a workflow of 50 events and one of 5 million. Only a change past the events thresholds
 * gets a tone (and so a color); everything else stays grey, so color always means "look here".
 */
export interface Comparison {
  /** "2.7×", "1.0×", or "new" when the usual is 0. */
  label: string;
  /** `up`: at least EVENTS_RATIO times more, `down`: at most 1/EVENTS_RATIO, both by EVENTS_MIN_EXTRA or more. */
  tone: 'up' | 'down' | 'none';
  /** The exact change and the usual value, for a tooltip: "+2.4% · usually 171,835". */
  title: string;
}

export function compareToUsual(
  now: number,
  usual: number,
  t: Thresholds = DEFAULT_THRESHOLDS,
): Comparison | null {
  if (!Number.isFinite(now) || !Number.isFinite(usual) || usual < 0) return null;
  if (usual === 0) {
    if (now <= 0) return null;
    return {
      label: 'new',
      tone: now >= t.eventsMinExtra ? 'up' : 'none',
      title: `${fmt(now)}; usually none`,
    };
  }
  const ratio = now / usual;
  const diff = now - usual;
  const p = (diff / usual) * 100;
  const change = `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toFixed(Math.abs(p) < 10 ? 1 : 0)}%`;
  const tone =
    ratio >= t.eventsRatio && diff >= t.eventsMinExtra
      ? 'up'
      : ratio <= 1 / t.eventsRatio && -diff >= t.eventsMinExtra
        ? 'down'
        : 'none';
  return { label: times(ratio), tone, title: `${change} · usually ${fmt(usual)}` };
}

/** Everything that needs attention, worst first, at most `max`. */
export function attention(
  parts: readonly AttentionItem[][],
  max: number = MAX_ITEMS,
): AttentionItem[] {
  return parts
    .flat()
    .sort((a, b) => b.score - a.score || a.text.localeCompare(b.text))
    .slice(0, max);
}

/** "just now", "4 min ago", "3 h ago", "2 days ago"; "never" without a time. */
export function ago(isoTime: string | null | undefined, now: number): string {
  if (!isoTime) return 'never';
  const s = Math.max(0, now - Date.parse(isoTime) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86_400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
