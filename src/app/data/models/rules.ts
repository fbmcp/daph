// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own rules types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

import type { JsonObject } from './workflows';

export interface Overview {
  at: string;
  baselineDays: number | string;
  workflows: Array<OverviewWorkflow>;
}

export interface OverviewDay {
  day: string;
  matched: number | string;
}

export interface OverviewRule {
  baseline: OverviewRuleWindow;
  display: RuleDisplay;
  kind: string | null;
  last24h: OverviewRuleWindow;
  rule: string;
}

export interface OverviewRuleWindow {
  /** Milliseconds spent in bad cases. */
  badMs: number | string;
  completed: number | string;
  count: number | string;
  failed: number | string;
  failures: number | string;
  p95: number | string | null;
  timed: number | string;
}

export interface OverviewTerminal {
  count: number | string;
  terminal: string;
}

export interface OverviewWorkflow {
  days: Array<OverviewDay>;
  description: string | null;
  last24h: number | string;
  lastTs: string | null;
  rules: Array<OverviewRule>;
  terminalBaseline: Array<OverviewTerminal>;
  terminals24h: Array<OverviewTerminal>;
  thresholds: null | JsonObject;
  workflow: string;
}

export interface Rule {
  /** Set for a rule about a value past its limits; null for a rule about events. */
  condition: RuleCondition | null;
  description: string | null;
  display: RuleDisplay;
  /** The fields its results can be filtered by. */
  filterFields: Array<string>;
  hasResults: boolean;
  inConfig: boolean;
  kind: string | null;
  name: string;
  steps: Array<RuleStep>;
  within: string | null;
  workflow: string;
  writesRows: boolean;
}

/** When a value is outside its limits: which value, per what, and where a case starts and ends. */
export interface RuleCondition {
  agg: string;
  bucket: string;
  by: string | null;
  end: RuleLimit | null;
  field: string | null;
  minBuckets: number | string;
  start: RuleLimit;
}

export interface RuleLimit {
  compareTo: string;
  op: string;
  value: number | string;
}

/** How a rule is worded and drawn, with every default filled in. */
export interface RuleDisplay {
  caseIsProblem: boolean;
  caseMany: string;
  caseOne: string;
  impact: RuleImpact | null;
  layout: string;
  minLengthMs: number | string | null;
  outcomes: Record<string, RuleOutcome>;
  question: string;
  show: string;
  splitBy: string | null;
}

export interface RuleImpact {
  kind: string;
  label: string;
  lastYear: boolean;
  unit: string | null;
}

export interface RuleOutcome {
  hide: boolean;
  label: string;
  tone: string;
}

/** What a rule found in a period. */
export interface RuleResult {
  from: string | null;
  groupCount: number | string;
  groups: Array<RuleGroup>;
  /** The cases, longest first. */
  items: Array<RuleCase>;
  to: string | null;
  total: RuleGroup;
  trend: Array<RuleTrendPoint>;
  trendBucket: string;
}

export interface RuleGroup {
  badMs: number | string;
  caseBuckets: number | string | null;
  cases: number | string;
  impact: RuleImpactStats | null;
  key: string | null;
  maxMs: number | string | null;
  medianMs: number | string | null;
  outcomes: Record<string, number | string>;
  totalMs: number | string;
  watchedBuckets: number | string | null;
  watchedMs: number | string | null;
}

export interface RuleImpactStats {
  before: number | string | null;
  below: number | string;
  count: number | string;
  median: number | string | null;
  medianPct: number | string | null;
  sum: number | string;
}

export interface RuleCase {
  buckets: number | string | null;
  durationMs: number | string | null;
  end: string | null;
  group: string | null;
  impact: number | string | null;
  impactFrom: number | string | null;
  missing: number | string;
  outcome: string;
  rowId: number | string | null;
  start: string;
  terminal: string | null;
  values: Record<string, string>;
  worst: number | string | null;
}

export interface RuleTrendPoint {
  cases: number | string;
  impact: number | string | null;
  medianMs: number | string | null;
  outcomes: Record<string, number | string>;
  start: string;
  totalMs: number | string;
}

/** What a rule that is not saved yet would find. */
export interface RulePreview {
  result: RuleResult;
  rule: Rule;
}

export interface RuleDurationSeries {
  bucketSeconds: number | string;
  buckets: number | string;
  points: Array<RuleDurations>;
  start: string;
}

export interface RuleDurations {
  avg: number | string | null;
  count: number | string;
  max: number | string | null;
  min: number | string | null;
  p50: number | string | null;
  p95: number | string | null;
  p99: number | string | null;
}

export interface RuleStep {
  mode: string;
  name: string;
}

export interface RuleTotal {
  count: number | string;
  day: string | null;
  durations: RuleDurations;
  firstTs: string | null;
  lastTs: string | null;
  outcome: string | null;
  rule: string;
  runs: number | string;
  terminal: string | null;
  workflow: string | null;
}
