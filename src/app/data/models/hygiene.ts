// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

export interface CustomRedactionRule {
  id: string;
  name: string;
  pattern: string;
  replacement?: string | null;
  enabled: boolean;
}

export interface HygieneSettings {
  enabled: boolean;
  mode: 'mask' | 'hash' | string;
  detectors: Record<string, boolean>;
  builtInDetectors: string[];
  customRules: CustomRedactionRule[];
  eTag: string;
}

export interface SaveHygieneSettingsInput {
  enabled: boolean;
  mode: string;
  detectors: Record<string, boolean>;
  customRules: CustomRedactionRule[];
}

export interface RedactionMatch {
  rule: string;
  count: number;
}

export interface TestHygieneResult {
  redacted: string;
  matchCount: number;
  matches: RedactionMatch[];
}

export interface WorkflowRetentionOverride {
  workflowId: string;
  hotRowsDays: number;
  warmSummariesDays: number;
  runResultsDays: number;
  updatedBy: string;
  updatedAt: string;
}

export interface RetentionDefaults {
  reportRowsDays: number;
  summariesDays: number;
  runResultsDays: number;
}

export interface RetentionPolicies {
  defaults: RetentionDefaults;
  overrides: WorkflowRetentionOverride[];
}

export interface LogPatternCluster {
  id: string;
  template: string;
  count: number;
  share: number;
  baselineCount: number;
  lift?: number | null;
  isNew: boolean;
  sample: string;
  sources: string[];
  buckets: number[];
}

export interface LogPatternsResult {
  totalLines: number;
  clusters: LogPatternCluster[];
}
