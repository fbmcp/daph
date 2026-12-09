// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  RowDto,
  RuleDto,
  RuleDurationsDto,
  RuleDurationSeriesDto,
  RuleTotalDto,
} from '../api/generated/models';
import { ChartData } from '../charts/time-chart';
import { Comparison, FAIL_MIN, FAIL_RATIO, SLOW_MIN, SLOW_RATIO } from '../overview/attention';
import { Histogram } from '../core/data';
import { DAY, Range } from './view';

/*
 * Rules on the Graphs page (docs/features/rules.md): the pure parts, so they can be tested without a browser.
 * A rule measures a duration (a start line to an end line) or a sequence of lines; fbmcp-w finds its instances
 * and fbmcp-c stores the counts per outcome and the duration statistics.
 */

/** The outcomes of a rule instance, in the order the charts stack them. */
export const OUTCOMES = ['completed', 'failed', 'timeout', 'abandoned'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** The color token of each outcome. */
export const OUTCOME_TOKEN: Record<Outcome, string> = {
  completed: '--ok',
  failed: '--danger',
  timeout: '--warn',
  abandoned: '--s-other',
};

export function isOutcome(s: string | null | undefined): s is Outcome {
  return OUTCOMES.includes(s as Outcome);
}

/** A rule of one workflow, as the `rule` URL parameter names it. */
export interface RulePick {
  workflow: string;
  name: string;
}

const RULE_NAME = /^[a-z][a-z0-9_-]{0,63}$/;

/**
 * Parses `rule`: `<workflow>:<name>`. Rule names have no colon, so the last colon splits them; the workflow is
 * named because two workflows may have rules of the same name.
 */
export function parseRule(rule: string | undefined): RulePick | undefined {
  if (!rule) return undefined;
  const i = rule.lastIndexOf(':');
  if (i <= 0) return undefined;
  const workflow = rule.slice(0, i);
  const name = rule.slice(i + 1);
  return RULE_NAME.test(name) ? { workflow, name } : undefined;
}

export function ruleParam(r: RulePick): string {
  return `${r.workflow}:${r.name}`;
}

/** Durations in whole milliseconds, readable: "850 ms", "1.25 s", "2 min 5 s", "1 h 3 min". */
export function formatDuration(ms: number | string | null | undefined): string {
  if (ms === null || ms === undefined || ms === '') return '—';
  const v = Number(ms);
  if (!Number.isFinite(v)) return '—';
  if (v < 1000) return `${Math.round(v)} ms`;
  if (v < 10_000) return `${+(v / 1000).toFixed(2)} s`;
  if (v < 60_000) return `${+(v / 1000).toFixed(1)} s`;
  const s = Math.round(v / 1000);
  if (s < 3600) return s % 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s / 60} min`;
  const m = Math.round(s / 60);
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

/** A compact duration for chart axes: "850ms", "1.2s", "2.5m", "1.1h". */
export function axisDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${+(ms / 1000).toFixed(1)}s`;
  if (ms < 3_600_000) return `${+(ms / 60_000).toFixed(1)}m`;
  return `${+(ms / 3_600_000).toFixed(1)}h`;
}

/** What one rule card shows: instances, outcome counts and shares, and the duration statistics. */
export interface RuleCard {
  rule: RuleDto;
  count: number;
  outcomes: { outcome: Outcome; count: number; share: number }[];
  completedShare: number | null;
  durations: RuleDurationsDto | null;
}

/**
 * One card per rule, from the rule list and two totals answers of its workflow: per rule (the durations
 * over all outcomes) and per rule and outcome. A rule without instances in the range has count 0.
 */
export function ruleCards(
  rules: readonly RuleDto[],
  perRule: readonly RuleTotalDto[],
  perOutcome: readonly RuleTotalDto[],
): RuleCard[] {
  return rules.map((rule) => {
    const total = perRule.find((t) => t.rule === rule.name);
    const count = total ? Number(total.count) : 0;
    const outcomes = OUTCOMES.map((outcome) => {
      const n = perOutcome
        .filter((t) => t.rule === rule.name && t.outcome === outcome)
        .reduce((a, t) => a + Number(t.count), 0);
      return { outcome, count: n, share: count > 0 ? n / count : 0 };
    });
    const completed = outcomes[0].count;
    return {
      rule,
      count,
      outcomes,
      completedShare: count > 0 ? completed / count : null,
      durations: total && Number(total.durations.count) > 0 ? total.durations : null,
    };
  });
}

/** Outcome series in their fixed order and colors; outcomes with no instance are left out. */
function outcomeSeries(counts: Map<Outcome, Float64Array>): ChartData['series'] {
  return OUTCOMES.filter((o) => counts.get(o)?.some((c) => c > 0)).map((o) => ({
    label: o,
    counts: counts.get(o)!,
    colorToken: OUTCOME_TOKEN[o],
  }));
}

/** Instances per UTC day and outcome, from totals grouped by day and outcome. */
export function dailyOutcomeChart(totals: readonly RuleTotalDto[], range: Range): ChartData {
  const start = Math.floor(range.from / DAY) * DAY;
  const n = Math.max(1, Math.ceil((range.to - start) / DAY));
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = start + i * DAY;
  const counts = new Map<Outcome, Float64Array>(OUTCOMES.map((o) => [o, new Float64Array(n)]));
  for (const t of totals) {
    if (!t.day || !isOutcome(t.outcome)) continue;
    const i = Math.floor((Date.parse(t.day + 'T00:00:00Z') / 1000 - start) / DAY);
    if (i >= 0 && i < n) counts.get(t.outcome)![i] += Number(t.count);
  }
  return { x, bucketSeconds: DAY, series: outcomeSeries(counts) };
}

/** Instances per bucket and outcome, from a rule histogram split by outcome. */
export function histogramOutcomeChart(h: Histogram): ChartData {
  const counts = new Map<Outcome, Float64Array>();
  for (const s of h.series) {
    if (isOutcome(s.key)) counts.set(s.key, s.counts);
  }
  return { x: h.x, bucketSeconds: h.bucketSeconds, series: outcomeSeries(counts) };
}

/** Duration statistics per bucket as arrays (NaN where a bucket has no timed instance), ready for a chart. */
export interface DurationData {
  x: Float64Array;
  bucketSeconds: number;
  count: Float64Array;
  min: Float64Array;
  avg: Float64Array;
  max: Float64Array;
  p50: Float64Array;
  p95: Float64Array;
  p99: Float64Array;
}

export function durationData(d: RuleDurationSeriesDto): DurationData {
  const n = Number(d.buckets);
  const width = Number(d.bucketSeconds);
  const start = Date.parse(d.start) / 1000;
  const out: DurationData = {
    x: new Float64Array(n),
    bucketSeconds: width,
    count: new Float64Array(n),
    min: new Float64Array(n).fill(NaN),
    avg: new Float64Array(n).fill(NaN),
    max: new Float64Array(n).fill(NaN),
    p50: new Float64Array(n).fill(NaN),
    p95: new Float64Array(n).fill(NaN),
    p99: new Float64Array(n).fill(NaN),
  };
  const num = (v: number | string | null) => (v === null ? NaN : Number(v));
  for (let i = 0; i < n; i++) {
    out.x[i] = start + i * width;
    const p = d.points[i];
    if (!p || Number(p.count) === 0) continue;
    out.count[i] = Number(p.count);
    out.min[i] = num(p.min);
    out.avg[i] = num(p.avg);
    out.max[i] = num(p.max);
    out.p50[i] = num(p.p50);
    out.p95[i] = num(p.p95);
    out.p99[i] = num(p.p99);
  }
  return out;
}

/** A terminal's rule numbers, for the rankings. */
export interface TerminalRank {
  terminal: string;
  count: number;
  failed: number;
  p95: number | null;
}

/**
 * Per terminal: instances, failed instances and p95, from totals by terminal (durations over all outcomes)
 * and by terminal and outcome. Sorted by p95, slowest first; `byFailed` sorts by failed instances instead.
 */
export function terminalRanks(
  perTerminal: readonly RuleTotalDto[],
  perTerminalOutcome: readonly RuleTotalDto[],
  byFailed: boolean,
): TerminalRank[] {
  const failed = new Map<string, number>();
  for (const t of perTerminalOutcome) {
    if (t.terminal !== null && t.outcome === 'failed') {
      failed.set(t.terminal, (failed.get(t.terminal) ?? 0) + Number(t.count));
    }
  }
  const list = perTerminal
    .filter((t) => t.terminal !== null && Number(t.count) > 0)
    .map((t) => ({
      terminal: t.terminal!,
      count: Number(t.count),
      failed: failed.get(t.terminal!) ?? 0,
      p95: t.durations.p95 === null ? null : Number(t.durations.p95),
    }));
  return byFailed
    ? list
        .filter((r) => r.failed > 0)
        .sort((a, b) => b.failed - a.failed || a.terminal.localeCompare(b.terminal))
    : list
        .filter((r) => r.p95 !== null)
        .sort((a, b) => b.p95! - a.p95! || a.terminal.localeCompare(b.terminal));
}

/** The rule row columns fbmcp-w writes besides the steps and captures. */
const RULE_COLUMNS = new Set(['outcome', 'failed_step', 'end_ts', 'duration_ms']);
const STEP_SUFFIXES = ['_ms', '_file', '_line', '_raw'] as const;

/** What the rows table shows for a rule row. */
export interface RuleRowSummary {
  outcome: string;
  kind: 'error' | 'warn' | 'info' | 'other';
  duration: string;
  failedStep: string | null;
  captures: { key: string; value: string }[];
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : typeof v === 'number' ? String(v) : null;
}

/** The step names of a rule row, from its config when known, else from its `<step>_ms` attributes in time order. */
export function stepNames(row: RowDto, rule?: RuleDto): string[] {
  if (rule?.steps.length) return rule.steps.map((s) => s.name);
  const attrs = (row.attrs ?? {}) as Record<string, unknown>;
  return Object.keys(attrs)
    .filter((k) => k.endsWith('_ms') && k !== 'duration_ms')
    .map((k) => ({ name: k.slice(0, -3), ms: Number(text(attrs[k])) }))
    .sort((a, b) => a.ms - b.ms)
    .map((s) => s.name);
}

export function summarizeRuleRow(row: RowDto, rule?: RuleDto): RuleRowSummary {
  const attrs = (row.attrs ?? {}) as Record<string, unknown>;
  const outcome = text(attrs['outcome']) ?? '';
  const steps = stepNames(row, rule);
  const stepColumns = new Set(steps.flatMap((s) => STEP_SUFFIXES.map((x) => s + x)));
  const captures = Object.entries(attrs)
    .filter(([k]) => !RULE_COLUMNS.has(k) && !stepColumns.has(k) && !/_(ms|file|line|raw)$/.test(k))
    .map(([key, v]) => ({ key, value: text(v) ?? '' }))
    .filter((c) => c.value !== '');
  return {
    outcome,
    kind:
      outcome === 'failed'
        ? 'error'
        : outcome === 'timeout'
          ? 'warn'
          : outcome === 'completed'
            ? 'info'
            : 'other',
    duration: formatDuration(text(attrs['duration_ms'])),
    failedStep: text(attrs['failed_step']),
    captures,
  };
}

/** One step of a rule row's timeline. */
export interface TimelineStep {
  name: string;
  mode: string;
  /** Milliseconds from the first step; null when the step was not seen. */
  ms: number | null;
  /** Milliseconds from the previous seen step. */
  gap: number | null;
  file: string | null;
  line: string | null;
  raw: string | null;
  failed: boolean;
}

/** The steps of a rule row in config order, with their times, gaps and lines; the failed step marked. */
export function ruleTimeline(row: RowDto, rule?: RuleDto): TimelineStep[] {
  const attrs = (row.attrs ?? {}) as Record<string, unknown>;
  const failedStep = text(attrs['failed_step']);
  const modes = new Map(rule?.steps.map((s) => [s.name, s.mode]) ?? []);
  let prev: number | null = null;
  return stepNames(row, rule).map((name) => {
    const msText = text(attrs[name + '_ms']);
    const ms = msText === null ? null : Number(msText);
    const gap = ms === null || prev === null ? null : ms - prev;
    if (ms !== null) prev = ms;
    return {
      name,
      mode: modes.get(name) ?? 'required',
      ms,
      gap,
      file: text(attrs[name + '_file']),
      line: text(attrs[name + '_line']),
      raw: text(attrs[name + '_raw']),
      failed: name === failedStep,
    };
  });
}

/** Flows that went wrong: failed or timed out. Abandoned flows ended with their run, not by a fault. */
export function failures(c: RuleCard): number {
  return c.outcomes
    .filter((o) => o.outcome === 'failed' || o.outcome === 'timeout')
    .reduce((a, o) => a + o.count, 0);
}

const pct = (share: number) => `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
const times = (ratio: number) => `${ratio.toFixed(ratio < 10 ? 1 : 0)}×`;

/**
 * The share of flows that went wrong against the period before, as "3.1×". Red past the Overview's thresholds
 * (FAIL_RATIO times the share before, and FAIL_MIN such flows), green when it fell as far; grey otherwise.
 */
export function compareFailures(now: RuleCard, before: RuleCard | undefined): Comparison | null {
  if (!now.count || !before?.count) return null;
  const n = failures(now);
  const b = failures(before);
  const share = n / now.count;
  const usual = b / before.count;
  if (usual === 0) {
    if (n === 0) return null;
    return {
      label: 'new',
      tone: n >= FAIL_MIN ? 'up' : 'none',
      title: `${pct(share)}; before: none`,
    };
  }
  const ratio = share / usual;
  const tone =
    ratio >= FAIL_RATIO && n >= FAIL_MIN
      ? 'up'
      : ratio <= 1 / FAIL_RATIO && b >= FAIL_MIN
        ? 'down'
        : 'none';
  return { label: times(ratio), tone, title: `${pct(share)} · before: ${pct(usual)}` };
}

/** The p95 duration against the period before, as "1.6×": red at SLOW_RATIO or more with SLOW_MIN timed flows. */
export function compareP95(now: RuleCard, before: RuleCard | undefined): Comparison | null {
  const p = now.durations?.p95;
  const q = before?.durations?.p95;
  if (p === null || p === undefined || q === null || q === undefined || Number(q) <= 0) return null;
  const ratio = Number(p) / Number(q);
  const timed = Number(now.durations!.count);
  const tone =
    ratio >= SLOW_RATIO && timed >= SLOW_MIN
      ? 'up'
      : ratio <= 1 / SLOW_RATIO && timed >= SLOW_MIN
        ? 'down'
        : 'none';
  return {
    label: times(ratio),
    tone,
    title: `${formatDuration(p)} · before: ${formatDuration(q)}`,
  };
}

/** One rule in the Flows list: its numbers, and how they compare with the period before. */
export interface RuleRow {
  card: RuleCard;
  /** The share of failed or timed out flows. */
  fails: Comparison | null;
  slow: Comparison | null;
  /** How far the worse of the two moved up; 0 when neither is red. The list sorts by it. */
  score: number;
}

function lift(c: Comparison | null): number {
  if (c?.tone !== 'up') return 0;
  return c.label === 'new' ? Infinity : parseFloat(c.label);
}

/** The rules, the ones that got worse first (the furthest first), then the busiest, then by name. */
export function ruleRows(
  cards: readonly RuleCard[],
  before: readonly RuleCard[] | null,
): RuleRow[] {
  return cards
    .map((card) => {
      const b = before?.find(
        (x) => x.rule.workflow === card.rule.workflow && x.rule.name === card.rule.name,
      );
      const fails = before ? compareFailures(card, b) : null;
      const slow = before ? compareP95(card, b) : null;
      return { card, fails, slow, score: Math.max(lift(fails), lift(slow)) };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.card.count - a.card.count ||
        a.card.rule.name.localeCompare(b.card.rule.name),
    );
}
