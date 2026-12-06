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

// ---------- Where the terminals are (public/terminals.json) ----------

/** Where one terminal is. `x` and `y` are percentages (0 to 100) of its site's floor plan. */
export interface TerminalPlace {
  site?: string;
  x?: number;
  y?: number;
}

export type TerminalMap = Record<string, TerminalPlace>;

function pct(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : undefined;
}

/**
 * Reads terminals.json: `{ "terminals": { "T-001": { "site": "Athens", "x": 12, "y": 40 } } }`. Anything else
 * in the file is ignored, so a wrong file shows the plain grid instead of breaking the page.
 */
export function parseTerminalMap(json: unknown): TerminalMap {
  const raw = (json as { terminals?: unknown } | null)?.terminals;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: TerminalMap = {};
  for (const [terminal, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null || typeof v !== 'object') continue;
    const p = v as Record<string, unknown>;
    out[terminal] = {
      site: typeof p['site'] === 'string' && p['site'].trim() ? p['site'].trim() : undefined,
      x: pct(p['x']),
      y: pct(p['y']),
    };
  }
  return out;
}

export interface PlacedCell extends FleetCell {
  x?: number;
  y?: number;
}

export interface FleetSite {
  name: string;
  cells: PlacedCell[];
  /** Whether every cell has a place on the floor plan. */
  hasPlan: boolean;
  worst: FleetState;
}

/** The part of an id before its first digit: "T-031" -> "T", "ATM-7" -> "ATM". */
export function idPrefix(terminal: string): string {
  const m = /^[A-Za-z]+/.exec(terminal);
  return m ? m[0].toUpperCase() : 'Other';
}

/** The sites in the map, or the id prefixes when nothing is mapped. Sites with the worst cells come first. */
export function groupSites(cells: readonly FleetCell[], map: TerminalMap = {}): FleetSite[] {
  const mapped = Object.keys(map).length > 0;
  const bySite = new Map<string, PlacedCell[]>();
  for (const c of cells) {
    const place = map[c.terminal];
    const name = place?.site ?? (mapped ? 'Not on the map' : 'All terminals');
    const list = bySite.get(name) ?? [];
    list.push({ ...c, x: place?.x, y: place?.y });
    bySite.set(name, list);
  }
  const sites: FleetSite[] = [...bySite.entries()].map(([name, list]) => ({
    name,
    cells: list,
    hasPlan: list.length > 0 && list.every((c) => c.x !== undefined && c.y !== undefined),
    worst: list.reduce<FleetState>((w, c) => (RANK[c.state] < RANK[w] ? c.state : w), 'normal'),
  }));
  return sites.sort(
    (a, b) =>
      RANK[a.worst] - RANK[b.worst] ||
      (a.name === 'Not on the map' ? 1 : 0) - (b.name === 'Not on the map' ? 1 : 0) ||
      a.name.localeCompare(b.name),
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
