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
  kind: string | null;
  last24h: OverviewRuleWindow;
  rule: string;
}

export interface OverviewRuleWindow {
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
  description: string | null;
  hasResults: boolean;
  inConfig: boolean;
  kind: string | null;
  name: string;
  steps: Array<RuleStep>;
  within: string | null;
  workflow: string;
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
