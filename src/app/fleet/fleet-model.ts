// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { SummaryTotalDto } from '../api/generated/models';
import { DEFAULT_THRESHOLDS, Thresholds } from '../overview/attention';

/*
 * The fleet health map: every terminal as one cell, colored by how far its last 24 hours are from its
 * own usual day. The rules are the Overview's terminal rule (docs/features/overview.md), so a cell is
 * red exactly when the Overview lists that terminal; "watch" is the same rule at half the distance, and
 * "quiet" is a terminal that normally sends events and sent almost none.
 */

export type FleetState = 'alert' | 'watch' | 'quiet' | 'normal';

export interface FleetCell {
  terminal: string;
  state: FleetState;
  /** Events in the last 24 hours, all workflows (or the one asked for). */
  count: number;
  /** The usual day, in the same unit. */
  usual: number;
  /** The workflow that makes it unusual, if any. */
  workflow: string | null;
  /** How many times the usual day it is now; 0 when it sent nothing. */
  ratio: number;
}

const RANK: Record<FleetState, number> = { alert: 0, watch: 1, quiet: 2, normal: 3 };

/** Events at or under this share of a busy terminal's usual day count as quiet. */
export const QUIET_SHARE = 0.1;

/** One terminal on one workflow against its usual day. */
export function cellState(count: number, usual: number, t: Thresholds): FleetState {
  const extra = count - usual;
  if (extra >= t.terminalMinExtra && (usual === 0 || count >= t.terminalRatio * usual))
    return 'alert';
  if (
    extra >= t.terminalMinExtra / 2 &&
    (usual === 0 || count >= Math.max(2, t.terminalRatio / 2) * usual)
  )
    return 'watch';
  if (usual >= t.terminalMinExtra && count <= usual * QUIET_SHARE) return 'quiet';
  return 'normal';
}

/**
 * The cells, worst first. `now24` and `baseline` are summary totals by workflow and terminal (the last 24
 * hours; and the `baselineDays` whole days before today). `thresholds` are per workflow, by id. `known` are
 * totals over all time: a terminal that sent nothing in either window still gets a (normal) cell.
 */
export function buildFleet(
  now24: readonly SummaryTotalDto[],
  baseline: readonly SummaryTotalDto[],
  baselineDays: number,
  thresholds: Readonly<Record<string, Thresholds>> = {},
  known: readonly SummaryTotalDto[] = [],
): FleetCell[] {
  const days = Math.max(1, baselineDays);
  const key = (w: string | null, t: string) => `${w ?? ''}\u0000${t}`;
  const counts = new Map<string, number>();
  const usuals = new Map<string, number>();
  const seen = new Map<string, { workflow: string | null; terminal: string }>();
  for (const r of now24) {
    if (!r.terminal) continue;
    const k = key(r.workflow, r.terminal);
    counts.set(k, (counts.get(k) ?? 0) + Number(r.matched));
    seen.set(k, { workflow: r.workflow, terminal: r.terminal });
  }
  for (const r of baseline) {
    if (!r.terminal) continue;
    const k = key(r.workflow, r.terminal);
    usuals.set(k, (usuals.get(k) ?? 0) + Number(r.matched) / days);
    seen.set(k, { workflow: r.workflow, terminal: r.terminal });
  }

  const byTerminal = new Map<string, FleetCell>();
  for (const [k, { workflow, terminal }] of seen) {
    const count = counts.get(k) ?? 0;
    const usual = usuals.get(k) ?? 0;
    const state = cellState(count, usual, (workflow && thresholds[workflow]) || DEFAULT_THRESHOLDS);
    const ratio = usual > 0 ? count / usual : count > 0 ? Number.POSITIVE_INFINITY : 0;
    const cell: FleetCell = {
      terminal,
      state,
      count,
      usual,
      workflow: state === 'normal' ? null : workflow,
      ratio,
    };
    const prev = byTerminal.get(terminal);
    if (!prev) {
      byTerminal.set(terminal, { ...cell, workflow: cell.state === 'normal' ? null : workflow });
      continue;
    }
    // Several workflows: the worst one names the cell; the numbers add up.
    const worse =
      RANK[cell.state] < RANK[prev.state] ||
      (RANK[cell.state] === RANK[prev.state] && cell.ratio > prev.ratio);
    byTerminal.set(terminal, {
      terminal,
      state: worse ? cell.state : prev.state,
      workflow: worse ? cell.workflow : prev.workflow,
      ratio: worse ? cell.ratio : prev.ratio,
      count: prev.count + cell.count,
      usual: prev.usual + cell.usual,
    });
  }
  for (const r of known) {
    if (r.terminal && !byTerminal.has(r.terminal)) {
      byTerminal.set(r.terminal, {
        terminal: r.terminal,
        state: 'normal',
        count: 0,
        usual: 0,
        workflow: null,
        ratio: 0,
      });
    }
  }
  return [...byTerminal.values()].sort(
    (a, b) =>
      RANK[a.state] - RANK[b.state] ||
      (Number.isFinite(b.ratio) ? b.ratio : 1e9) - (Number.isFinite(a.ratio) ? a.ratio : 1e9) ||
      a.terminal.localeCompare(b.terminal, undefined, { numeric: true }),
  );
}

export interface FleetSummary {
  total: number;
  alert: number;
  watch: number;
  quiet: number;
  normal: number;
}

export function fleetSummary(cells: readonly FleetCell[]): FleetSummary {
  const s: FleetSummary = { total: cells.length, alert: 0, watch: 0, quiet: 0, normal: 0 };
  for (const c of cells) s[c.state]++;
  return s;
}

// ---------- Per-terminal detail for the overview ----------

const DAY_MS = 86_400_000;

/** A summary's day ("2026-12-07" or a full timestamp) as the epoch ms of its UTC midnight; NaN when absent. */
function dayStart(day: string | null): number {
  if (!day) return NaN;
  const ms = Date.parse(day.length === 10 ? `${day}T00:00:00Z` : day);
  return Math.floor(ms / DAY_MS) * DAY_MS;
}

/**
 * Events per terminal per day, for the sparklines: `days` slots starting at `firstDay` (epoch ms of a UTC
 * midnight). Rows without a day (a source that was down) and days outside the window are left out, so a
 * missing day is 0.
 */
export function dailyByTerminal(
  rows: readonly SummaryTotalDto[],
  firstDay: number,
  days: number,
): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const r of rows) {
    if (!r.terminal) continue;
    const i = Math.round((dayStart(r.day) - firstDay) / DAY_MS);
    if (!(i >= 0 && i < days)) continue;
    const list = out.get(r.terminal) ?? new Array<number>(days).fill(0);
    list[i] += Number(r.matched);
    out.set(r.terminal, list);
  }
  return out;
}

/** The newest event time per terminal, from summary totals; terminals without one are left out. */
export function lastSeenByTerminal(rows: readonly SummaryTotalDto[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of rows) {
    if (!r.terminal || !r.lastTs) continue;
    const prev = out.get(r.terminal);
    if (!prev || Date.parse(r.lastTs) > Date.parse(prev)) out.set(r.terminal, r.lastTs);
  }
  return out;
}

/** How long ago, short: "just now", "12 min ago", "5 h ago", "3 days ago"; "—" when unknown. */
export function sinceText(ts: string | null | undefined, now: number = Date.now()): string {
  const t = ts ? Date.parse(ts) : NaN;
  if (!Number.isFinite(t)) return '—';
  const min = Math.max(0, Math.floor((now - t) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

/** The last 24 hours against the usual day: "+240%", "−95%", "±0%", "new" (none usual), "—" (nothing at all). */
export function changeText(c: Pick<FleetCell, 'count' | 'usual'>): string {
  if (c.usual <= 0) return c.count > 0 ? 'new' : '—';
  const pctChange = Math.round((c.count / c.usual - 1) * 100);
  if (pctChange === 0) return '±0%';
  return pctChange > 0 ? `+${pctChange.toLocaleString('en-US')}%` : `−${Math.abs(pctChange)}%`;
}

/** The cells in one state (or all, for null) whose terminal or workflow contains `query`, case ignored. */
export function filterCells(
  cells: readonly FleetCell[],
  state: FleetState | null,
  query = '',
): FleetCell[] {
  const q = query.trim().toLowerCase();
  return cells.filter(
    (c) =>
      (!state || c.state === state) &&
      (!q || c.terminal.toLowerCase().includes(q) || (c.workflow ?? '').toLowerCase().includes(q)),
  );
}

/** A cell's reason in plain words, for its tooltip and detail. */
export function cellText(c: FleetCell): string {
  const n = (v: number) => Math.round(v).toLocaleString('en-US');
  switch (c.state) {
    case 'alert':
    case 'watch': {
      const how = Number.isFinite(c.ratio)
        ? `${c.ratio >= 10 ? Math.round(c.ratio) : c.ratio.toFixed(1)}× its usual day`
        : 'events where there usually are none';
      return `${c.terminal}: ${n(c.count)} events in 24 h, ${how}${c.workflow ? ` (${c.workflow})` : ''}`;
    }
    case 'quiet':
      return `${c.terminal}: ${n(c.count)} events in 24 h, usually ${n(c.usual)} a day`;
    default:
      return `${c.terminal}: ${n(c.count)} events in 24 h, as usual`;
  }
}
