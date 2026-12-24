// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type {
  BridgeProvider,
  EvidenceKind,
  IncidentSeverity,
  IncidentStatus,
  IncidentSummary,
  SyncState,
} from '../data/models/incidents';
import type { KpiCardItem } from '../ui/widgets/kpi-ribbon';

export const INCIDENT_STATUSES: readonly IncidentStatus[] = [
  'open',
  'acknowledged',
  'investigating',
  'mitigated',
  'resolved',
  'closed',
];

export const INCIDENT_SEVERITIES: readonly IncidentSeverity[] = [
  'critical',
  'high',
  'medium',
  'low',
];

export const BRIDGE_PROVIDERS: readonly BridgeProvider[] = [
  'jira',
  'webhook',
  'servicenow',
  'pagerduty',
];

const STATUS_LABELS: Record<IncidentStatus, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  investigating: 'Investigating',
  mitigated: 'Mitigated',
  resolved: 'Resolved',
  closed: 'Closed',
};

const SEVERITY_LABELS: Record<IncidentSeverity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const PROVIDER_LABELS: Record<BridgeProvider, string> = {
  jira: 'Jira',
  webhook: 'Webhook',
  servicenow: 'ServiceNow',
  pagerduty: 'PagerDuty',
};

const SYNC_LABELS: Record<SyncState, string> = {
  synced: 'Synced',
  pending: 'Syncing',
  conflict: 'Conflict',
  failed: 'Sync failed',
};

const EVIDENCE_LABELS: Record<EvidenceKind, string> = {
  attention_signal: 'Signal',
  terminal: 'Source',
  rule: 'Rule',
  ml_anomaly: 'Anomaly',
  record: 'Log line',
  run: 'Run',
  workflow: 'Workflow',
};

export function statusLabel(s: IncidentStatus): string {
  return STATUS_LABELS[s] ?? s;
}

export function severityLabel(s: IncidentSeverity): string {
  return SEVERITY_LABELS[s] ?? s;
}

export function providerLabel(p: BridgeProvider | string): string {
  return PROVIDER_LABELS[p as BridgeProvider] ?? p;
}

export function syncStateLabel(s: SyncState): string {
  return SYNC_LABELS[s] ?? s;
}

export function evidenceKindLabel(k: EvidenceKind): string {
  return EVIDENCE_LABELS[k] ?? k;
}

export function isOpenStatus(s: IncidentStatus): boolean {
  return s !== 'resolved' && s !== 'closed';
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded < 60) return `${rounded}m`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h < 24) return m ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh ? `${d}d ${rh}h` : `${d}d`;
}

export function relativeAge(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60_000));
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

export function summaryKpis(s: IncidentSummary): KpiCardItem[] {
  const urgent = s.criticalCount + s.highCount;
  return [
    {
      id: 'open',
      label: 'Open incidents',
      value: String(s.openCount),
      tone: s.openCount > 0 ? 'warn' : 'ok',
      clickable: true,
    },
    {
      id: 'urgent',
      label: 'Critical & high',
      value: String(urgent),
      sub: s.criticalCount > 0 ? `${s.criticalCount} critical` : 'No critical',
      tone: s.criticalCount > 0 ? 'danger' : urgent > 0 ? 'warn' : 'ok',
      clickable: true,
    },
    {
      id: 'unassigned',
      label: 'Unassigned',
      value: String(s.unassignedCount),
      tone: s.unassignedCount > 0 ? 'warn' : 'neutral',
      clickable: true,
    },
    {
      id: 'mtta',
      label: 'MTTA',
      value: formatDuration(s.mttaMinutes),
      sub: 'Mean time to acknowledge',
      tone: 'neutral',
      clickable: false,
    },
    {
      id: 'mttr',
      label: 'MTTR',
      value: formatDuration(s.mttrMinutes),
      sub: 'Mean time to resolve',
      tone: 'neutral',
      clickable: false,
    },
  ];
}

export function parseDeepLinkQuery(query: string | null | undefined): Record<string, string> {
  if (!query) return {};
  const out: Record<string, string> = {};
  const clean = query.startsWith('?') ? query.slice(1) : query;
  for (const [k, v] of new URLSearchParams(clean).entries()) {
    out[k] = v;
  }
  return out;
}

export function defaultStatusMap(provider: BridgeProvider): Record<string, string> {
  if (provider === 'jira') {
    return {
      open: 'To Do',
      acknowledged: 'In Progress',
      investigating: 'In Progress',
      mitigated: 'In Review',
      resolved: 'Done',
      closed: 'Done',
    };
  }
  return {
    open: 'open',
    acknowledged: 'acknowledged',
    investigating: 'investigating',
    mitigated: 'mitigated',
    resolved: 'resolved',
    closed: 'closed',
  };
}

export function defaultSeverityMap(provider: BridgeProvider): Record<string, string> {
  if (provider === 'jira') {
    return {
      critical: 'Highest',
      high: 'High',
      medium: 'Medium',
      low: 'Low',
    };
  }
  return {
    critical: 'critical',
    high: 'high',
    medium: 'medium',
    low: 'low',
  };
}

export function validateIncidentDraft(title: string): string | null {
  const trimmed = title.trim();
  if (!trimmed) return 'Give the incident a short title.';
  if (trimmed.length > 200) return 'Keep the title under 200 characters.';
  return null;
}
