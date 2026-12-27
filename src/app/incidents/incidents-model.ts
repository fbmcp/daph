// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type {
  BridgeProvider,
  EvidenceKind,
  IncidentEvidence,
  IncidentEvidenceInput,
  IncidentSeverity,
  IncidentStatus,
  IncidentSummary,
  SyncState,
} from '../data/models/incidents';
import type { KpiCardItem } from '../ui/widgets/kpi-ribbon';
import {
  decodeDrillState,
  encodeDrillState,
  resolveTimeBounds,
  type DrillDimFilter,
  type DrillRange,
  type DrillState,
} from '../workspaces/shared/drill-context';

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

/** Resolved query parameters for loading live events from `fbmcp-c` for a linked evidence item. */
export interface EvidenceScope {
  workflow?: string;
  entity?: string;
  rule?: string;
  fromSec: number;
  toSec: number;
  text: string;
  filters: DrillDimFilter[];
  recordId?: string;
}

export interface ScopeEvidenceDraft {
  workflowId?: string | null;
  entity?: string | null;
  ruleId?: string | null;
  range?: Exclude<DrillRange, 'all'>;
  fromIso?: string | null;
  toIso?: string | null;
  text?: string | null;
  filters?: DrillDimFilter[];
  entityLabel?: string;
  matchCount?: number | null;
}

const SCOPE_NUM = new Intl.NumberFormat();

/** Encodes a `DrillState` into a `?a=1&b=2` deep-link string (omitting empty params). */
export function buildDeepLinkQuery(state: Partial<DrillState>): string | null {
  const encoded = encodeDrillState({
    range: state.range,
    from: state.from,
    to: state.to,
    workflows: state.workflows ?? [],
    entity: state.entity,
    filters: state.filters ?? [],
    compare: state.compare ?? false,
    row: state.row,
    q: state.q,
  });
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(encoded)) {
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : null;
}

/** Builds a canonical `IncidentEvidenceInput` representing a live set of events matching a scope filter. */
export function buildScopeEvidence(draft: ScopeEvidenceDraft): IncidentEvidenceInput {
  const workflowId = draft.workflowId?.trim() || null;
  const entity = draft.entity?.trim() || null;
  const ruleId = draft.ruleId?.trim() || null;
  const text = draft.text?.trim() || null;
  const filters = draft.filters ?? [];

  const kind: EvidenceKind = ruleId
    ? 'rule'
    : entity
      ? 'terminal'
      : workflowId
        ? 'workflow'
        : 'attention_signal';

  const parts: string[] = [];
  if (entity) parts.push(`${draft.entityLabel ?? 'Source'} ${entity}`);
  if (ruleId) parts.push(`Rule ${ruleId}`);
  if (workflowId) parts.push(workflowId);
  if (text) parts.push(`"${text}"`);
  if (!parts.length) parts.push('All monitoring events');
  if (draft.range) parts.push(`last ${draft.range}`);
  if (draft.matchCount !== null && draft.matchCount !== undefined) {
    parts.push(
      `${SCOPE_NUM.format(draft.matchCount)} ${draft.matchCount === 1 ? 'event' : 'events'}`,
    );
  }

  const deepLinkQuery = buildDeepLinkQuery({
    workflows: workflowId
      ? workflowId
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    entity: entity ?? undefined,
    from: draft.fromIso ?? undefined,
    to: draft.toIso ?? undefined,
    range: draft.fromIso && draft.toIso ? undefined : draft.range,
    filters,
    q: text ?? undefined,
  });

  return {
    kind,
    workflowId,
    entity,
    ruleId,
    timeFrom: draft.fromIso ?? null,
    timeTo: draft.toIso ?? null,
    summary: parts.join(' · '),
    deepLinkQuery,
  };
}

/**
 * Decodes an incident evidence item into concrete `fbmcp-c` query parameters so `IncidentDetail`
 * can load the live matching events table and timeline directly.
 */
export function resolveEvidenceScope(
  ev: Pick<
    IncidentEvidence,
    | 'kind'
    | 'workflowId'
    | 'entity'
    | 'ruleId'
    | 'recordId'
    | 'timeFrom'
    | 'timeTo'
    | 'deepLinkQuery'
  >,
  fallbackWorkflows: readonly string[],
  nowSec: number,
): EvidenceScope {
  const drill = decodeDrillState(parseDeepLinkQuery(ev.deepLinkQuery));
  const wfList = ev.workflowId
    ? ev.workflowId
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : drill.workflows.length
      ? drill.workflows
      : [...fallbackWorkflows];

  const entity = ev.entity?.trim() || drill.entity || undefined;
  const rule = ev.ruleId?.trim() || undefined;
  const recordId = ev.recordId?.trim() || drill.row || undefined;
  const text = drill.q ?? '';
  const filters = drill.filters ?? [];

  let fromSec: number;
  let toSec: number;
  const parsedFrom = ev.timeFrom ? Date.parse(ev.timeFrom) : NaN;
  const parsedTo = ev.timeTo ? Date.parse(ev.timeTo) : NaN;

  if (Number.isFinite(parsedFrom) && Number.isFinite(parsedTo) && parsedTo > parsedFrom) {
    fromSec = Math.floor(parsedFrom / 1000);
    toSec = Math.ceil(parsedTo / 1000);
  } else if (Number.isFinite(parsedFrom)) {
    // Single-timestamp evidence (e.g. a pinned log record): show ±15 minutes of surrounding context.
    const center = Math.floor(parsedFrom / 1000);
    fromSec = center - 900;
    toSec = center + 900;
  } else {
    const bounds = resolveTimeBounds(drill, '24h', nowSec * 1000);
    fromSec = bounds.fromIso ? Math.floor(Date.parse(bounds.fromIso) / 1000) : nowSec - 86_400;
    toSec = bounds.toIso ? Math.ceil(Date.parse(bounds.toIso) / 1000) : nowSec;
  }

  return {
    workflow: wfList.length ? wfList.join(',') : undefined,
    entity,
    rule,
    fromSec,
    toSec,
    text,
    filters,
    recordId,
  };
}

/** Stable deduplication key for an evidence item. */
export function evidenceKey(
  ev: Pick<
    IncidentEvidenceInput,
    'kind' | 'workflowId' | 'entity' | 'ruleId' | 'recordId' | 'deepLinkQuery'
  >,
): string {
  return [
    ev.kind,
    ev.workflowId ?? '',
    ev.entity ?? '',
    ev.ruleId ?? '',
    ev.recordId ?? '',
    ev.deepLinkQuery ?? '',
  ].join('|');
}
