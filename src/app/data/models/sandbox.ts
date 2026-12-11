// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own sandbox types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

import type { JsonObject } from './workflows';

export interface SandboxArchive {
  files: number | string;
  path: string;
  size: number | string;
  status: string;
  terminal: string | null;
}

export interface SandboxCategoryRow {
  day: string;
  matched: number | string;
  name: string;
  value: string;
}

export interface SandboxCondition {
  index: number | string;
  path: string;
  probe: number | string;
  text: string;
}

export interface SandboxEvent {
  data: JsonObject;
  time: string;
  type: string;
}

export interface SandboxFile {
  error: string | null;
  extractStatus: string;
  innerArchive: string;
  parseStatus: string | null;
  path: string;
  recordsMalformed: number | string;
  recordsMatched: number | string;
  recordsSeen: number | string;
  size: number | string;
}

export interface SandboxIssue {
  message: string;
  path: string;
  severity: string;
}

export interface SandboxLine {
  failedCondition: number | string | null;
  file: string;
  innerArchive: string | null;
  line: number | string;
  ruleSteps: Array<string>;
  text: string;
  textTruncated: boolean;
  verdict: string;
}

export interface SandboxLines {
  conditions?: Array<SandboxCondition>;
  limited?: boolean;
  lines?: Array<SandboxLine>;
  malformed?: number | string;
  matched?: number | string;
  maxRecords?: number | string;
  notMatched?: number | string;
  stepOnly?: number | string;
  total?: number | string;
  truncated?: boolean;
}

export interface SandboxRuleCounters {
  dropped: number | string;
  hits: number | string;
  instances: number | string;
  kind: string;
  name: string;
  truncated: number | string;
  unkeyed: number | string;
  untimed: number | string;
}

export interface SandboxRuleSummary {
  count: number | string;
  day: string;
  durMaxMs: number | string | null;
  durMinMs: number | string | null;
  durP50Ms: number | string | null;
  durP95Ms: number | string | null;
  durSumMs: number | string;
  outcome: string;
  rule: string;
  terminal: string;
}

export interface SandboxRules {
  rules: Array<SandboxRuleCounters>;
  summary: Array<SandboxRuleSummary>;
}

export interface SandboxRun {
  archives?: Array<SandboxArchive>;
  categories?: Array<SandboxCategoryRow>;
  error?: string | null;
  files?: Array<SandboxFile>;
  rules?: null | SandboxRules;
  status?: string;
  summary?: Array<SandboxSummaryRow>;
  terminals?: Array<SandboxTerminal>;
  warnings?: Array<string>;
}

export interface SandboxRunResponse {
  configHash?: string | null;
  durationMs?: number | string;
  engineVersion?: string | null;
  events?: Array<SandboxEvent>;
  issues?: Array<SandboxIssue>;
  lines?: null | SandboxLines;
  message?: string | null;
  rows?: Array<JsonObject>;
  rowsTotal?: number | string;
  ruleRows?: Array<JsonObject>;
  ruleRowsTotal?: number | string;
  run?: null | SandboxRun;
  status?: string;
}

export interface SandboxStatus {
  agentVersions: Array<string>;
  available: boolean;
  engineVersion: string | null;
  maxDetail: number | string;
  maxRecords: number | string;
  maxUploadBytes: number | string;
  reason: string | null;
  timeoutSeconds: number | string;
}

export interface SandboxSummaryRow {
  firstTs: number | string | null;
  group: {
    [key: string]: string;
  };
  lastTs: number | string | null;
  matched: number | string;
}

export interface SandboxTerminal {
  archive: string;
  error: string | null;
  file: string | null;
  holdingArchive: string | null;
  source: string;
  terminal: string | null;
}
