// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

export interface WorkflowRetentionOverride {
  workflowId: string;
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
