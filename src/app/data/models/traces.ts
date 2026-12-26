// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { AlertInstance, ChangeEvent } from './alerts';

export interface ServiceRedMetrics {
  service: string;
  requestCount: number;
  errorCount: number;
  errorRate: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  topOperations: string[];
}

export interface TraceSummary {
  traceId: string;
  rootService: string;
  rootOperation: string;
  startedAt: string;
  durationMs: number;
  spanCount: number;
  errorCount: number;
  services: string[];
}

export interface TraceSpan {
  spanId: string;
  traceId: string;
  parentSpanId?: string | null;
  service: string;
  operation: string;
  kind: string;
  status: string;
  statusMessage?: string | null;
  startedAt: string;
  durationMs: number;
  entity?: string | null;
  attributes?: unknown;
}

export interface TraceDetail {
  traceId: string;
  workspace: string;
  startedAt: string;
  totalDurationMs: number;
  errorCount: number;
  spans: TraceSpan[];
  criticalPathSpanIds: string[];
}

export interface TopologyNode {
  id: string;
  kind: string;
  health: 'healthy' | 'warning' | 'critical' | string;
  firingAlerts: number;
  errorRate: number;
  p95Ms: number;
  callCount: number;
}

export interface TopologyEdge {
  id: string;
  sourceNode: string;
  sourceKind: string;
  targetNode: string;
  targetKind: string;
  relation: string;
  origin: string;
  callCount: number;
  errorCount: number;
  p95Ms: number;
  lastSeenAt: string;
}

export interface TopologyGraph {
  workspace: string;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
}

export interface RcaSuspect {
  node: string;
  kind: string;
  confidence: number;
  reason: string;
  firingAlerts: number;
  errorRate: number;
  blastCount: number;
}

export interface RootCauseAnalysis {
  workspace: string;
  primarySuspect?: RcaSuspect | null;
  summary: string;
  rootCauses: RcaSuspect[];
  symptoms: string[];
  blastRadius: string[];
  recentChanges: ChangeEvent[];
  firingAlerts: AlertInstance[];
}
