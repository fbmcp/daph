// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  deleteWorkflowRetention,
  getHygieneSettings,
  getRetentionPolicies,
  getRowPatterns,
  storeHygieneSettings,
  storeWorkflowRetention,
  testHygieneRedaction,
} from '../api/generated/functions';
import type {
  HygieneSettingsDto,
  LogPatternsResponseDto,
  RetentionPoliciesResponseDto,
  TestHygieneResponseDto,
  WorkflowRetentionDto,
} from '../api/generated/models';
import type {
  HygieneSettings,
  LogPatternsResult,
  RetentionPolicies,
  SaveHygieneSettingsInput,
  TestHygieneResult,
  WorkflowRetentionOverride,
} from './models/hygiene';
import { RequestCache } from './request-cache';

const PATTERNS_PREFIX = 'patterns:';

const mapHygiene = (d: HygieneSettingsDto): HygieneSettings => ({
  enabled: d.enabled,
  mode: d.mode,
  detectors: d.detectors ?? {},
  builtInDetectors: d.builtInDetectors ?? [],
  customRules: (d.customRules ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    pattern: r.pattern,
    replacement: r.replacement ?? null,
    enabled: r.enabled,
  })),
  eTag: d.eTag,
});

const mapRetentionOverride = (d: WorkflowRetentionDto): WorkflowRetentionOverride => ({
  workflowId: d.workflowId,
  hotRowsDays: Number(d.hotRowsDays),
  warmSummariesDays: Number(d.warmSummariesDays),
  runResultsDays: Number(d.runResultsDays),
  updatedBy: d.updatedBy,
  updatedAt: d.updatedAt,
});

const mapRetention = (d: RetentionPoliciesResponseDto): RetentionPolicies => ({
  defaults: {
    reportRowsDays: Number(d.defaults.reportRowsDays),
    summariesDays: Number(d.defaults.summariesDays),
    runResultsDays: Number(d.defaults.runResultsDays),
  },
  overrides: (d.overrides ?? []).map(mapRetentionOverride),
});

const mapTest = (d: TestHygieneResponseDto): TestHygieneResult => ({
  redacted: d.redacted,
  matchCount: Number(d.matchCount),
  matches: (d.matches ?? []).map((m) => ({ rule: m.rule, count: Number(m.count) })),
});

const mapPatterns = (d: LogPatternsResponseDto): LogPatternsResult => ({
  totalLines: Number(d.totalLines),
  clusters: (d.clusters ?? []).map((c) => ({
    id: c.id,
    template: c.template,
    count: Number(c.count),
    share: Number(c.share),
    baselineCount: Number(c.baselineCount),
    lift: c.lift === null || c.lift === undefined ? null : Number(c.lift),
    isNew: c.isNew,
    sample: c.sample,
    sources: c.sources ?? [],
    buckets: (c.buckets ?? []).map(Number),
  })),
});

export interface RowPatternsQuery {
  workflow?: string;
  from?: string;
  to?: string;
  terminal?: string;
  q?: string;
  maxClusters?: number;
  sampleLimit?: number;
}

/** PII scrubbing settings, per-workflow retention policies, and Drain log pattern clustering. */
@Injectable({ providedIn: 'root' })
export class HygieneRepository {
  private readonly api = inject(Api);
  private readonly cache = inject(RequestCache);

  async hygiene(): Promise<HygieneSettings> {
    return mapHygiene(await this.api.invoke(getHygieneSettings, {}));
  }

  async saveHygiene(
    input: SaveHygieneSettingsInput,
    ifMatch?: string,
  ): Promise<HygieneSettings> {
    return mapHygiene(
      await this.api.invoke(storeHygieneSettings, {
        'If-Match': ifMatch,
        body: {
          enabled: input.enabled,
          mode: input.mode,
          detectors: input.detectors,
          customRules: input.customRules.map((r) => ({
            id: r.id,
            name: r.name,
            pattern: r.pattern,
            replacement: r.replacement ?? null,
            enabled: r.enabled,
          })),
        },
      }),
    );
  }

  async testRedaction(sample: string, input: SaveHygieneSettingsInput): Promise<TestHygieneResult> {
    return mapTest(
      await this.api.invoke(testHygieneRedaction, {
        body: {
          sample,
          enabled: input.enabled,
          mode: input.mode,
          detectors: input.detectors,
          customRules: input.customRules.map((r) => ({
            id: r.id,
            name: r.name,
            pattern: r.pattern,
            replacement: r.replacement ?? null,
            enabled: r.enabled,
          })),
        },
      }),
    );
  }

  async retention(): Promise<RetentionPolicies> {
    return mapRetention(await this.api.invoke(getRetentionPolicies, {}));
  }

  async saveWorkflowRetention(
    workflowId: string,
    hotRowsDays: number,
    warmSummariesDays: number,
    runResultsDays: number,
  ): Promise<WorkflowRetentionOverride> {
    return mapRetentionOverride(
      await this.api.invoke(storeWorkflowRetention, {
        workflowId,
        body: { hotRowsDays, warmSummariesDays, runResultsDays },
      }),
    );
  }

  deleteWorkflowRetention(workflowId: string): Promise<void> {
    return this.api.invoke(deleteWorkflowRetention, { workflowId });
  }

  patterns(query: RowPatternsQuery): Promise<LogPatternsResult> {
    return this.cache.read(PATTERNS_PREFIX + JSON.stringify(query), async () =>
      mapPatterns(await this.api.invoke(getRowPatterns, query)),
    );
  }
}
