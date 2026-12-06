// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type {
  AgentDto,
  OverviewRuleWindowDto,
  OverviewWorkflowDto,
  SummaryTotalDto,
} from '../api/generated/models';

/*
 * Data coverage: which sources (terminals) sent data on which days, and where it stopped. A day counts
 * as covered when at least one run produced a summary for the source that day, whether or not it
 * matched anything ("checked, nothing found" is coverage). Pure, so the page and the dashboard tile
 * read the same numbers.
 */

/** Days looked at, ending yesterday (today is still arriving). */
export const WINDOW_DAYS = 30;
/** Days without data, counted back from yesterday, from which a source is "stale" and not just late. */
export const STALE_AFTER_DAYS = 2;

export interface DayRange {
  /** First missing day, YYYY-MM-DD (UTC). */
  from: string;
  /** Last missing day. */
  to: string;
  days: number;
}

export type CoverageState = 'ok' | 'gaps' | 'stale';

export interface CoverageRow {
  terminal: string;
  /** First and last day with data in the window. */
  firstDay: string;
  lastDay: string;
  /** Days with data, and days that should have had it (first day to yesterday). */
  covered: number;
  expected: number;
  /** Days missing between the first day and now, in runs of consecutive days. */
  gaps: DayRange[];
  missingDays: number;
  /** Days since the last data, 0 when yesterday has some. */
  daysSince: number;
  state: CoverageState;
}

const MS_DAY = 86_400_000;

export function dayNumber(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / MS_DAY);
}

export function dayString(n: number): string {
  return new Date(n * MS_DAY).toISOString().slice(0, 10);
}

/** Today's UTC date, YYYY-MM-DD. */
export function utcToday(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** The first day the window reads, for the totals request. */
export function windowStart(today: string, windowDays = WINDOW_DAYS): string {
  return dayString(dayNumber(today) - windowDays);
}

export function buildCoverage(
  totals: readonly SummaryTotalDto[],
  today: string,
  windowDays = WINDOW_DAYS,
): CoverageRow[] {
  const yesterday = dayNumber(today) - 1;
  const start = dayNumber(today) - windowDays;
  const byTerminal = new Map<string, Set<number>>();
  for (const t of totals) {
    if (!t.terminal || !t.day || !(Number(t.runs) > 0)) continue;
    const d = dayNumber(t.day);
    if (Number.isNaN(d) || d < start || d > yesterday) continue;
    let days = byTerminal.get(t.terminal);
    if (!days) byTerminal.set(t.terminal, (days = new Set()));
    days.add(d);
  }

  const rows: CoverageRow[] = [];
  for (const [terminal, days] of byTerminal) {
    const first = Math.min(...days);
    const last = Math.max(...days);
    const gaps: DayRange[] = [];
    let run: { from: number; to: number } | null = null;
    for (let d = first; d <= yesterday + 1; d++) {
      const missing = d <= yesterday && !days.has(d);
      if (missing) run = run ? { from: run.from, to: d } : { from: d, to: d };
      else if (run) {
        gaps.push({
          from: dayString(run.from),
          to: dayString(run.to),
          days: run.to - run.from + 1,
        });
        run = null;
      }
    }
    const daysSince = yesterday - last;
    // A source that is a day behind is late, not stale: its gap is not listed until it is a second day.
    const listed = gaps.filter((g) => dayNumber(g.to) < yesterday || g.days >= STALE_AFTER_DAYS);
    const state: CoverageState =
      daysSince >= STALE_AFTER_DAYS ? 'stale' : listed.length > 0 ? 'gaps' : 'ok';
    rows.push({
      terminal,
      firstDay: dayString(first),
      lastDay: dayString(last),
      covered: days.size,
      expected: yesterday - first + 1,
      gaps: listed,
      missingDays: listed.reduce((s, g) => s + g.days, 0),
      daysSince,
      state,
    });
  }
  const rank: Record<CoverageState, number> = { stale: 0, gaps: 1, ok: 2 };
  return rows.sort(
    (a, b) =>
      rank[a.state] - rank[b.state] ||
      b.daysSince - a.daysSince ||
      b.missingDays - a.missingDays ||
      a.terminal.localeCompare(b.terminal),
  );
}

export interface CoverageSummary {
  terminals: number;
  ok: number;
  gaps: number;
  stale: number;
  /** Covered days of all expected days, 0 to 1; 1 with nothing to measure. */
  share: number;
}

export function coverageSummary(rows: readonly CoverageRow[]): CoverageSummary {
  const expected = rows.reduce((s, r) => s + r.expected, 0);
  const covered = rows.reduce((s, r) => s + r.covered, 0);
  return {
    terminals: rows.length,
    ok: rows.filter((r) => r.state === 'ok').length,
    gaps: rows.filter((r) => r.state === 'gaps').length,
    stale: rows.filter((r) => r.state === 'stale').length,
    share: expected === 0 ? 1 : covered / expected,
  };
}

/** "Dec 3" or "Dec 3 – Dec 5" for a gap. */
export function gapLabel(g: DayRange): string {
  const f = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  return g.from === g.to ? f(g.from) : `${f(g.from)} – ${f(g.to)}`;
}

/** One line for a row: what is missing. */
export function coverageText(r: CoverageRow): string {
  if (r.state === 'stale')
    return `${r.terminal}: no data for ${r.daysSince} day${r.daysSince === 1 ? '' : 's'}`;
  if (r.state === 'gaps')
    return `${r.terminal}: ${r.missingDays} day${r.missingDays === 1 ? '' : 's'} missing`;
  return `${r.terminal}: complete`;
}

// ---------- Parse failures (per workflow) ----------

export interface FailureRate {
  workflow: string;
  failed: number;
  total: number;
  /** 0 to 1, or null when nothing ran. */
  rate: number | null;
  /** The same over the usual days, for comparison. */
  baselineRate: number | null;
}

function windowRate(w: OverviewRuleWindowDto[]): { failed: number; total: number } {
  let failed = 0;
  let total = 0;
  for (const r of w) {
    const f = Number(r.failed) || 0;
    failed += f;
    total += f + (Number(r.completed) || 0);
  }
  return { failed, total };
}

/** Flows that failed against flows that ran, per workflow: the last 24 hours and the usual. */
export function failureRates(workflows: readonly OverviewWorkflowDto[]): FailureRate[] {
  return workflows
    .map((w) => {
      const now = windowRate(w.rules.map((r) => r.last24h));
      const base = windowRate(w.rules.map((r) => r.baseline));
      return {
        workflow: w.workflow,
        failed: now.failed,
        total: now.total,
        rate: now.total > 0 ? now.failed / now.total : null,
        baselineRate: base.total > 0 ? base.failed / base.total : null,
      };
    })
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.workflow.localeCompare(b.workflow));
}

// ---------- Retention and storage (what agents report about themselves) ----------

export interface AgentStorage {
  agentId: string;
  name: string;
  /** Days the agent keeps archives, or null when it does not say. */
  retentionDays: number | null;
  /** Bytes its archive store holds. */
  storageBytes: number | null;
  /** Archives it holds. */
  archives: number | null;
}

function pick(o: Record<string, unknown>, ...keys: string[]): number | null {
  for (const k of keys) {
    const v = o[k];
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    if (typeof n === 'number' && Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Retention and storage come from the free-form `native` object an agent reports (keys `retentionDays`,
 * `storageBytes`, `archives`), directly or under `storage`. Nothing else in the API carries them.
 */
export function agentStorage(a: AgentDto): AgentStorage {
  const native = (a.native ?? {}) as Record<string, unknown>;
  const nested =
    native['storage'] !== null && typeof native['storage'] === 'object'
      ? (native['storage'] as Record<string, unknown>)
      : {};
  const read = (...k: string[]) => pick(nested, ...k) ?? pick(native, ...k);
  return {
    agentId: a.id,
    name: a.displayName || a.id,
    retentionDays: read('retentionDays', 'retention_days'),
    storageBytes: read('storageBytes', 'storage_bytes', 'usedBytes'),
    archives: read('archives', 'archiveCount'),
  };
}
