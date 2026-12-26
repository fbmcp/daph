// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  analyzeRootCause,
  deleteTopologyEdge,
  getTopology,
  getTrace,
  listTraces,
  listTraceServices,
  upsertTopologyEdge,
} from '../api/generated/functions';
import type {
  RcaSuspectDto,
  RootCauseAnalysisDto,
  ServiceRedDto,
  TopologyEdgeDto,
  TopologyGraphDto,
  TraceDetailDto,
  TraceSummaryDto,
} from '../api/generated/models';
import type {
  RcaSuspect,
  RootCauseAnalysis,
  ServiceRedMetrics,
  TopologyEdge,
  TopologyGraph,
  TraceDetail,
  TraceSummary,
} from './models/traces';
import { RequestCache } from './request-cache';

const TOPO_PREFIX = 'topology:';

const mapService = (d: ServiceRedDto): ServiceRedMetrics => ({
  service: d.service,
  requestCount: Number(d.requestCount),
  errorCount: Number(d.errorCount),
  errorRate: Number(d.errorRate),
  p50Ms: Number(d.p50Ms),
  p95Ms: Number(d.p95Ms),
  p99Ms: Number(d.p99Ms),
  topOperations: d.topOperations ?? [],
});

const mapTraceSummary = (d: TraceSummaryDto): TraceSummary => ({
  traceId: d.traceId,
  rootService: d.rootService,
  rootOperation: d.rootOperation,
  startedAt: d.startedAt,
  durationMs: Number(d.durationMs),
  spanCount: Number(d.spanCount),
  errorCount: Number(d.errorCount),
  services: d.services ?? [],
});

const mapTraceDetail = (d: TraceDetailDto): TraceDetail => ({
  traceId: d.traceId,
  workspace: d.workspace,
  startedAt: d.startedAt,
  totalDurationMs: Number(d.totalDurationMs),
  errorCount: Number(d.errorCount),
  spans: (d.spans ?? []).map((s) => ({ ...s, durationMs: Number(s.durationMs) })),
  criticalPathSpanIds: d.criticalPathSpanIds ?? [],
});

const mapEdge = (d: TopologyEdgeDto): TopologyEdge => ({
  ...d,
  callCount: Number(d.callCount),
  errorCount: Number(d.errorCount),
  p95Ms: Number(d.p95Ms),
});

const mapGraph = (d: TopologyGraphDto): TopologyGraph => ({
  workspace: d.workspace,
  nodes: (d.nodes ?? []).map((n) => ({
    ...n,
    firingAlerts: Number(n.firingAlerts),
    errorRate: Number(n.errorRate),
    p95Ms: Number(n.p95Ms),
    callCount: Number(n.callCount),
  })),
  edges: (d.edges ?? []).map(mapEdge),
});

const mapSuspect = (d: RcaSuspectDto): RcaSuspect => ({
  node: d.node,
  kind: d.kind,
  confidence: Number(d.confidence),
  reason: d.reason,
  firingAlerts: Number(d.firingAlerts),
  errorRate: Number(d.errorRate),
  blastCount: Number(d.blastCount),
});

const mapRca = (d: RootCauseAnalysisDto): RootCauseAnalysis => ({
  workspace: d.workspace,
  primarySuspect: d.primarySuspect ? mapSuspect(d.primarySuspect) : null,
  summary: d.summary,
  rootCauses: (d.rootCauses ?? []).map(mapSuspect),
  symptoms: d.symptoms ?? [],
  blastRadius: d.blastRadius ?? [],
  recentChanges: d.recentChanges ?? [],
  firingAlerts: d.firingAlerts ?? [],
});

export interface TraceSearchFilter {
  workspace: string;
  service?: string;
  status?: string;
  minDurationMs?: number;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
}

/** Distributed traces, RED service metrics, topology dependency graph, and causal RCA. */
@Injectable({ providedIn: 'root' })
export class TracesRepository {
  private readonly api = inject(Api);
  private readonly cache = inject(RequestCache);

  async services(workspace: string, from?: string, to?: string): Promise<ServiceRedMetrics[]> {
    return (await this.api.invoke(listTraceServices, { workspace, from, to })).map(mapService);
  }

  async traces(filter: TraceSearchFilter): Promise<TraceSummary[]> {
    return (await this.api.invoke(listTraces, filter)).map(mapTraceSummary);
  }

  async trace(traceId: string): Promise<TraceDetail> {
    return mapTraceDetail(await this.api.invoke(getTrace, { traceId }));
  }

  topology(workspace: string, fresh = false): Promise<TopologyGraph> {
    const key = TOPO_PREFIX + workspace;
    if (fresh) this.cache.forget(key);
    return this.cache.read(key, async () => mapGraph(await this.api.invoke(getTopology, { workspace })));
  }

  async upsertEdge(
    workspace: string,
    sourceNode: string,
    sourceKind: string,
    targetNode: string,
    targetKind: string,
    relation = 'calls',
  ): Promise<TopologyEdge> {
    try {
      return mapEdge(
        await this.api.invoke(upsertTopologyEdge, {
          body: { workspace, sourceNode, sourceKind, targetNode, targetKind, relation },
        }),
      );
    } finally {
      this.cache.forgetAll(TOPO_PREFIX);
    }
  }

  async deleteEdge(id: string): Promise<void> {
    try {
      await this.api.invoke(deleteTopologyEdge, { id });
    } finally {
      this.cache.forgetAll(TOPO_PREFIX);
    }
  }

  async rca(workspace: string, focusNode?: string, windowHours = 2): Promise<RootCauseAnalysis> {
    return mapRca(await this.api.invoke(analyzeRootCause, { workspace, focusNode, windowHours }));
  }
}
