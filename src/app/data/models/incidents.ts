// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own canonical types for Monitoring incident management (fbmcp-crud monitoring API).
// Whether backed natively or bridged to Jira / another ITSM system, daph works exclusively with these types.

export type IncidentStatus =
  | 'open'
  | 'acknowledged'
  | 'investigating'
  | 'mitigated'
  | 'resolved'
  | 'closed';

export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low';

export type IncidentMode = 'disabled' | 'native' | 'bridged';

export type BridgeProvider = 'jira' | 'webhook' | 'servicenow' | 'pagerduty';

export type SyncState = 'synced' | 'pending' | 'conflict' | 'failed';

export type SyncDirection = 'outbound_only' | 'bidirectional';

export type EvidenceKind =
  | 'attention_signal'
  | 'terminal'
  | 'rule'
  | 'ml_anomaly'
  | 'record'
  | 'run'
  | 'workflow';

export type TimelineEntryKind =
  | 'comment'
  | 'status_change'
  | 'assignment'
  | 'evidence_added'
  | 'bridge_sync';

export interface IncidentConfig {
  enabled: boolean;
  mode: IncidentMode;
  workspaceSlug: string | null;
  defaultBridgeId: string | null;
  defaultBridgeName: string | null;
  defaultBridgeProvider: BridgeProvider | null;
}

export interface IncidentConfigInput {
  workspaceSlug?: string | null;
  enabled: boolean;
  mode: IncidentMode;
  defaultBridgeId?: string | null;
}

export interface EntityIncidentBadge {
  entity: string;
  incidentId: string;
  key: string;
  externalKey?: string | null;
  severity: IncidentSeverity;
  status: IncidentStatus;
}

export interface ExternalIssueLink {
  bridgeId: string;
  provider: BridgeProvider;
  externalId: string;
  externalKey: string;
  externalUrl: string | null;
  externalStatusRaw?: string | null;
  syncState: SyncState;
  lastSyncedAt: string | null;
  lastSyncError?: string | null;
}

export interface IncidentListItem {
  id: string;
  key: string;
  workspaceSlug: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  primaryEntity?: string | null;
  primaryWorkflowId?: string | null;
  tags: string[];
  external?: ExternalIssueLink | null;
  createdAt: string;
  updatedAt: string;
}

export interface IncidentSummary {
  openCount: number;
  criticalCount: number;
  highCount: number;
  unassignedCount: number;
  mttaMinutes: number | null;
  mttrMinutes: number | null;
  activeByEntity: EntityIncidentBadge[];
  urgent: IncidentListItem[];
}

export interface IncidentEvidenceInput {
  kind: EvidenceKind;
  workflowId?: string | null;
  entity?: string | null;
  ruleId?: string | null;
  recordId?: string | null;
  timeFrom?: string | null;
  timeTo?: string | null;
  summary: string;
  deepLinkQuery?: string | null;
}

export interface IncidentEvidence extends IncidentEvidenceInput {
  id: string;
  createdAt: string;
}

export interface IncidentTimelineEntry {
  id: string;
  kind: TimelineEntryKind;
  authorUserId?: string | null;
  authorName: string;
  source: string;
  body: string;
  createdAt: string;
}

export interface IncidentDetail {
  id: string;
  key: string;
  workspaceSlug: string;
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  reporterUserId?: string | null;
  reporterName: string;
  tags: string[];
  version: number;
  external?: ExternalIssueLink | null;
  evidence: IncidentEvidence[];
  timeline: IncidentTimelineEntry[];
  createdAt: string;
  updatedAt: string;
  acknowledgedAt?: string | null;
  resolvedAt?: string | null;
}

export interface IncidentCreateInput {
  workspaceSlug: string;
  title: string;
  description?: string;
  severity: IncidentSeverity;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  tags?: string[];
  syncToBridge?: boolean;
  evidence?: IncidentEvidenceInput[];
}

export interface IncidentUpdateInput {
  version: number;
  title?: string;
  description?: string;
  severity?: IncidentSeverity;
  status?: IncidentStatus;
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  tags?: string[];
}

export interface IncidentListFilter {
  workspace?: string;
  status?: string;
  severity?: string;
  assignee?: string;
  entity?: string;
  workflowId?: string;
  q?: string;
}

export interface BridgeConnection {
  id: string;
  name: string;
  provider: BridgeProvider;
  workspaceSlug?: string | null;
  baseUrl: string;
  authType: string;
  username?: string | null;
  hasCredentials: boolean;
  projectKey?: string | null;
  issueType?: string | null;
  syncDirection: SyncDirection;
  pollingIntervalSeconds: number;
  webhookUrl?: string | null;
  enabled: boolean;
  statusMap: Record<string, string>;
  severityMap: Record<string, string>;
}

export interface BridgeConnectionInput {
  name: string;
  provider: BridgeProvider;
  workspaceSlug?: string | null;
  baseUrl: string;
  authType: string;
  username?: string | null;
  secret?: string | null;
  projectKey?: string | null;
  issueType?: string | null;
  syncDirection: SyncDirection;
  pollingIntervalSeconds: number;
  enabled: boolean;
  statusMap: Record<string, string>;
  severityMap: Record<string, string>;
}

export interface BridgeTestResult {
  ok: boolean;
  message: string;
  availableStatuses: string[];
  availablePriorities: string[];
}
