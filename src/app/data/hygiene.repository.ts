// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  deleteWorkflowRetention,
  getRetentionPolicies,
  getRowPatterns,
  storeWorkflowRetention,
} from '../api/generated/functions';
import type {
  LogPatternsResponseDto,
  RetentionPoliciesResponseDto,
  WorkflowRetentionDto,
} from '../api/generated/models';
import type {
  LogPatternsResult,
  RetentionPolicies,
  WorkflowRetentionOverride,
} from './models/hygiene';
import { RequestCache } from './request-cache';

const PATTERNS_PREFIX = 'patterns:';

const mapRetentionOverride = (d: WorkflowRetentionDto): WorkflowRetentionOverride => ({
  workflowId: d.workflowId,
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

/** Per-workflow retention policies and Drain log pattern clustering. */
@Injectable({ providedIn: 'root' })
export class HygieneRepository {
  private readonly api = inject(Api);
  private readonly cache = inject(RequestCache);

  async retention(): Promise<RetentionPolicies> {
    return mapRetention(await this.api.invoke(getRetentionPolicies, {}));
  }

  async saveWorkflowRetention(
    workflowId: string,
    runResultsDays: number,
  ): Promise<WorkflowRetentionOverride> {
    return mapRetentionOverride(
      await this.api.invoke(storeWorkflowRetention, {
        workflowId,
        body: { runResultsDays },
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
