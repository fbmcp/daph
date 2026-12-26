// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { JsonObject } from './workflows';

export type AlertState = 'pending' | 'firing' | 'acknowledged' | 'resolved';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertKind =
  | 'events_spike'
  | 'entity_spike'
  | 'rule_problem'
  | 'rule_duration'
  | 'ml_anomaly'
  | 'no_data'
  | 'agent_offline';

export type NotificationChannelKind =
  | 'slack'
  | 'teams'
  | 'email'
  | 'pagerduty'
  | 'opsgenie'
  | 'webhook';

export type ChangeEventKind = 'deploy' | 'config' | 'incident' | 'annotation';

export interface AlertInstance {
  id: string;
  fingerprint: string;
  workspace: string;
  workflowId?: string | null;
  kind: string;
  signalKey: string;
  entity?: string | null;
  title: string;
  summary: string;
  severity: AlertSeverity | string;
  state: AlertState | string;
  firstSeenAt: string;
  firingSince?: string | null;
  lastEvaluatedAt: string;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string | null;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  silencedBy?: string | null;
  incidentId?: string | null;
  incidentKey?: string | null;
  lastNotifiedAt?: string | null;
  snapshot?: unknown;
  updatedAt: string;
}

export interface AlertTransition {
  id: number;
  fromState?: string | null;
  toState: string;
  actor: string;
  note?: string | null;
  at: string;
}

export interface NotificationDelivery {
  id: number;
  channelId: string;
  channelName: string;
  channelKind: string;
  status: string;
  error?: string | null;
  latencyMs: number;
  at: string;
}

export interface AlertDetail {
  alert: AlertInstance;
  transitions: AlertTransition[];
  deliveries: NotificationDelivery[];
}

export interface AlertWorkspaceSummary {
  workspace: string;
  firingCritical: number;
  firingWarning: number;
  firingInfo: number;
  pending: number;
  acknowledged: number;
  silenced: number;
}

export interface AlertListFilter {
  workspace?: string;
  state?: string;
  severity?: string;
  entity?: string;
  workflowId?: string;
  q?: string;
  limit?: number;
}

export interface AlertSilence {
  id: string;
  workspace?: string | null;
  workflowIds: string[];
  entities: string[];
  ruleNames: string[];
  severities: string[];
  comment: string;
  startsAt: string;
  endsAt: string;
  createdBy: string;
  createdAt: string;
}

export interface CreateSilenceInput {
  workspace?: string | null;
  workflowIds?: string[] | null;
  entities?: string[] | null;
  ruleNames?: string[] | null;
  severities?: string[] | null;
  comment: string;
  startsAt: string;
  endsAt: string;
}

export interface NotificationChannel {
  id: string;
  name: string;
  kind: NotificationChannelKind | string;
  enabled: boolean;
  config: JsonObject;
  secretHint?: string | null;
  createdBy: string;
  updatedAt: string;
}

export interface SaveNotificationChannelInput {
  name: string;
  kind: string;
  enabled: boolean;
  config?: JsonObject | null;
  secret?: string | null;
}

export interface NotificationTestResult {
  ok: boolean;
  latencyMs: number;
  error?: string | null;
}

export interface NotificationRoute {
  id: string;
  name: string;
  enabled: boolean;
  workspace?: string | null;
  workflowIds: string[];
  severities: string[];
  channelIds: string[];
  autoCreateIncident: boolean;
  autoResolveIncident: boolean;
  repeatIntervalMin: number;
  groupWaitSec: number;
}

export interface NotificationRouteInput {
  id?: string | null;
  name: string;
  enabled: boolean;
  workspace?: string | null;
  workflowIds?: string[] | null;
  severities?: string[] | null;
  channelIds?: string[] | null;
  autoCreateIncident: boolean;
  autoResolveIncident: boolean;
  repeatIntervalMin?: number;
  groupWaitSec?: number;
}

export interface NotificationRoutesResponse {
  routes: NotificationRoute[];
  eTag: string;
}

export interface ChangeEvent {
  id: string;
  workspace: string;
  ts: string;
  kind: ChangeEventKind | string;
  title: string;
  version?: string | null;
  actor?: string | null;
  url?: string | null;
  workflowIds: string[];
  entity?: string | null;
  metadata?: unknown;
  createdAt: string;
}

export interface CreateChangeEventInput {
  workspace: string;
  ts?: string | null;
  kind: string;
  title: string;
  version?: string | null;
  actor?: string | null;
  url?: string | null;
  workflowIds?: string[] | null;
  entity?: string | null;
  metadata?: JsonObject | null;
}
