// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { Row } from '../data/models/records';
import type { Rule, RuleDurations, RuleDurationSeries, RuleTotal } from '../data/models/rules';
import { ChartData } from '../charts/time-chart';
import { Histogram } from '../data/histogram';
import { DAY, Range } from './view';

/*
 * Rules about events on boards and in the row drawer: the pure parts. A rule measures the time from a start line to an
 * end line, or a sequence of lines; fbmcp-w finds its cases, and fbmcp-c stores the counts and the lengths.
 */

/** The outcomes of a rule instance, in the order the charts stack them. */
export const OUTCOMES = ['completed', 'failed', 'timeout', 'abandoned', 'open'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** The color token of each outcome. */
export const OUTCOME_TOKEN: Record<Outcome, string> = {
  completed: '--ok',
  failed: '--danger',
  timeout: '--warn',
  abandoned: '--s-other',
  open: '--s2',
};

/** What an outcome is called where its rule has no words for it. */
export const OUTCOME_LABEL: Record<Outcome, string> = {
  completed: 'Ended',
  failed: 'Broken off',
  timeout: 'Did not end in time',
  abandoned: 'Started again before ending',
  open: 'Still going when the data ends',
};

export function isOutcome(s: string | null | undefined): s is Outcome {
  return OUTCOMES.includes(s as Outcome);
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

/** Outcome series in their fixed order and colors; outcomes with no case are left out. */
function outcomeSeries(
  counts: Map<Outcome, Float64Array>,
  labels: Partial<Record<string, string>>,
): ChartData['series'] {
  return OUTCOMES.filter((o) => counts.get(o)?.some((c) => c > 0)).map((o) => ({
    label: labels[o] ?? OUTCOME_LABEL[o],
    counts: counts.get(o)!,
    colorToken: OUTCOME_TOKEN[o],
  }));
}

/** Cases per UTC day and outcome, from totals grouped by day and outcome. */
export function dailyOutcomeChart(
  totals: readonly RuleTotal[],
  range: Range,
  labels: Partial<Record<string, string>> = {},
): ChartData {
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
  return { x, bucketSeconds: DAY, series: outcomeSeries(counts, labels) };
}

/** Cases per bucket and outcome, from a rule histogram split by outcome. */
export function histogramOutcomeChart(
  h: Histogram,
  labels: Partial<Record<string, string>> = {},
): ChartData {
  const counts = new Map<Outcome, Float64Array>();
  for (const s of h.series) {
    if (isOutcome(s.key)) counts.set(s.key, s.counts);
  }
  return { x: h.x, bucketSeconds: h.bucketSeconds, series: outcomeSeries(counts, labels) };
}

/** Duration statistics per bucket as arrays (NaN where a bucket has no case with a length), ready for a chart. */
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

export function durationData(d: RuleDurationSeries): DurationData {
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

/** The rule row columns fbmcp-w writes besides the steps and captures. */
const RULE_COLUMNS = new Set(['outcome', 'failed_step', 'end_ts', 'duration_ms', 'open_ms']);
const STEP_SUFFIXES = ['_ms', '_file', '_line', '_raw'] as const;

/** What the rows table shows for a rule row. */
export interface RuleRowSummary {
  outcome: string;
  /** The outcome in the rule's own words. */
  label: string;
  kind: 'error' | 'warn' | 'info' | 'other';
  duration: string;
  failedStep: string | null;
  captures: { key: string; value: string }[];
}

function text(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : typeof v === 'number' ? String(v) : null;
}

/** The step names of a rule row, from its config when known, else from its `<step>_ms` attributes in time order. */
export function stepNames(row: Row, rule?: Rule): string[] {
  if (rule?.steps.length) return rule.steps.map((s) => s.name);
  const attrs = (row.attrs ?? {}) as Record<string, unknown>;
  return Object.keys(attrs)
    .filter((k) => k.endsWith('_ms') && !RULE_COLUMNS.has(k))
    .map((k) => ({ name: k.slice(0, -3), ms: Number(text(attrs[k])) }))
    .sort((a, b) => a.ms - b.ms)
    .map((s) => s.name);
}

const OUTCOME_KIND: Record<string, RuleRowSummary['kind']> = {
  failed: 'error',
  timeout: 'warn',
  completed: 'info',
};
const TONE_KIND: Record<string, RuleRowSummary['kind']> = { bad: 'error', good: 'info' };

export function summarizeRuleRow(row: Row, rule?: Rule): RuleRowSummary {
  const attrs = (row.attrs ?? {}) as Record<string, unknown>;
  const outcome = text(attrs['outcome']) ?? '';
  const shown = rule?.display.outcomes[outcome];
  const steps = stepNames(row, rule);
  const stepColumns = new Set(steps.flatMap((s) => STEP_SUFFIXES.map((x) => s + x)));
  const captures = Object.entries(attrs)
    .filter(([k]) => !RULE_COLUMNS.has(k) && !stepColumns.has(k) && !/_(ms|file|line|raw)$/.test(k))
    .map(([key, v]) => ({ key, value: text(v) ?? '' }))
    .filter((c) => c.value !== '');
  return {
    outcome,
    label: shown?.label ?? (isOutcome(outcome) ? OUTCOME_LABEL[outcome] : outcome),
    kind: shown ? (TONE_KIND[shown.tone] ?? 'other') : (OUTCOME_KIND[outcome] ?? 'other'),
    // One that is still going has only its length so far.
    duration: formatDuration(text(attrs['duration_ms']) ?? text(attrs['open_ms'])),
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
export function ruleTimeline(row: Row, rule?: Rule): TimelineStep[] {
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
