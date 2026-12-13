// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { Workflow } from '../../data/models/workflows';
import {
  DashboardPreset,
  DashboardSeverity,
  Dataset,
  DatasetDashboard,
  datasetOf,
  isRulesOnly,
  isTimed,
  sourceLabel as datasetSourceLabel,
} from '../../core/dataset';

export interface PresetMeta {
  preset: DashboardPreset;
  label: string;
  tagline: string;
  defaultEntityLabel: string;
  defaultRange: NonNullable<DatasetDashboard['defaultRange']>;
  badgeToken: string;
}

export const PRESET_META: Record<DashboardPreset, PresetMeta> = {
  monitoring: {
    preset: 'monitoring',
    label: 'Monitoring',
    tagline: 'Timed events, status timelines, and multi-level drill-down.',
    defaultEntityLabel: 'Terminal',
    defaultRange: '30d',
    badgeToken: '--s4',
  },
  schools: {
    preset: 'schools',
    label: 'Subjects',
    tagline: 'Subject-linked records and measurements, with hierarchy and PII-safe detail.',
    defaultEntityLabel: 'Subject',
    defaultRange: 'all',
    badgeToken: '--s1',
  },
  hotels: {
    preset: 'hotels',
    label: 'Entities',
    tagline: 'Multi-entity measurements and snapshots, with unit economics and segments.',
    defaultEntityLabel: 'Entity',
    defaultRange: 'all',
    badgeToken: '--s3',
  },
  financial: {
    preset: 'financial',
    label: 'Series',
    tagline: 'Time-series measurements — open, high, low, close, volume.',
    defaultEntityLabel: 'Series',
    defaultRange: '90d',
    badgeToken: '--s2',
  },
  'real-estate': {
    preset: 'real-estate',
    label: 'Transactions',
    tagline: 'Dated transaction records with a price measure and geographic hierarchy.',
    defaultEntityLabel: 'Region',
    defaultRange: 'all',
    badgeToken: '--s6',
  },
};

export interface WorkspaceWorkflow {
  dto: Workflow;
  dataset: Dataset;
  role: string;
  severity: DashboardSeverity;
  explicitPreset: boolean;
}

export interface WorkspaceDef {
  slug: string;
  title: string;
  preset: DashboardPreset;
  inferred: boolean;
  defaultRange: NonNullable<DatasetDashboard['defaultRange']>;
  currency?: string;
  entityLabel: string;
  /** What a row's source (`@source`) is called: the entity itself, or the file it came from when a subject field is the entity. */
  sourceLabel: string;
  subjectField?: string;
  /** The workflows with rows: what the pickers, the numbers and the charts are made of. */
  workflows: WorkspaceWorkflow[];
  /** The workflows that only run rules (no rows). They are not workflows to the user: only their rules show. */
  ruleSets: WorkspaceWorkflow[];
}

const SEVERITY_ORDER: Record<DashboardSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

const PRESET_ORDER: Record<DashboardPreset, number> = {
  monitoring: 0,
  hotels: 1,
  financial: 2,
  'real-estate': 3,
  schools: 4,
};

/** URL-safe slug from a workspace title. */
export function slugifyWorkspace(name: string): string {
  const s = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'workspace';
}

/**
 * Fallback preset inference for legacy workflows without `dataset.dashboard`.
 * Explicit `dataset.dashboard.preset` always wins.
 */
export function inferPreset(d: Dataset, workflowId: string): DashboardPreset {
  if (d.dashboard?.preset) return d.dashboard.preset;
  const fieldNames = new Set(Object.keys(d.fields).map((k) => k.toLowerCase()));
  // Time-series (open/high/low/close) detection
  if (
    fieldNames.has('open') &&
    fieldNames.has('high') &&
    fieldNames.has('low') &&
    fieldNames.has('close')
  ) {
    return 'financial';
  }
  // Dated transaction (price + location) detection
  if (
    (fieldNames.has('price') &&
      (fieldNames.has('postcode') ||
        fieldNames.has('property_type_name') ||
        fieldNames.has('tenure_name'))) ||
    /real[-_]?estate|ppd|property[-_]?sales/i.test(workflowId)
  ) {
    return 'real-estate';
  }
  // Multi-entity P&L / operations detection
  if (
    fieldNames.has('gop') ||
    fieldNames.has('revpar') ||
    fieldNames.has('net_operating_income') ||
    fieldNames.has('total_revenue') ||
    fieldNames.has('booking_id') ||
    /hotel|pnl|usali/i.test(workflowId)
  ) {
    return 'hotels';
  }
  // Subject-linked records/measurements
  if (d.subject || d.shape === 'records' || d.shape === 'measurements') {
    return 'schools';
  }
  if (isTimed(d)) return 'monitoring';
  return 'monitoring';
}

function inferRole(d: Dataset, preset: DashboardPreset, id: string): string {
  if (d.dashboard?.role) return d.dashboard.role;
  const lower = id.toLowerCase();
  if (preset === 'monitoring') {
    if (lower.includes('ueh') || lower.includes('crash')) return 'crashes';
    if (lower.includes('xfs') || lower.includes('dispense') || lower.includes('deposit'))
      return 'device-faults';
    if (lower.includes('reboot') || lower.includes('restart')) return 'reboots';
    if (lower.includes('warn')) return 'warnings';
    if (lower.includes('error') || lower.includes('exception')) return 'errors';
    return 'events';
  }
  if (preset === 'schools') {
    if (d.shape === 'records') return 'directory';
    if (d.shape === 'events') return 'incidents';
    if (lower.includes('wellbeing') || lower.includes('survey')) return 'survey';
    return 'assessments';
  }
  if (preset === 'hotels') {
    if (lower.includes('pnl') || lower.includes('usali')) return 'pnl';
    if (lower.includes('daily') || lower.includes('ops') || lower.includes('operation'))
      return 'operations';
    return 'transactions';
  }
  if (preset === 'real-estate') {
    return 'sales';
  }
  return 'ohlcv';
}

function inferSeverity(role: string, explicit?: DashboardSeverity): DashboardSeverity {
  if (explicit) return explicit;
  if (role === 'crashes') return 'critical';
  if (role === 'device-faults' || role === 'errors') return 'high';
  if (role === 'reboots') return 'medium';
  if (role === 'warnings') return 'low';
  return 'info';
}

/**
 * Groups workflows into dedicated Workspaces.
 * Workflows sharing `dataset.dashboard.title` assemble into one Workspace; a workflow without a title is its own
 * Workspace. `dataset.group` is only a filter label on the dashboard, never the workspace identity.
 */
export function resolveWorkspaces(workflows: readonly Workflow[]): WorkspaceDef[] {
  const buckets = new Map<
    string,
    {
      title: string;
      items: WorkspaceWorkflow[];
    }
  >();

  for (const dto of workflows) {
    const d = datasetOf(dto);
    const preset = inferPreset(d, dto.id);
    const role = inferRole(d, preset, dto.id);
    const severity = inferSeverity(role, d.dashboard?.severity);
    const item: WorkspaceWorkflow = {
      dto,
      dataset: d,
      role,
      severity,
      explicitPreset: !!d.dashboard?.preset,
    };

    const title = d.dashboard?.title?.trim();
    const bucketKey = title ? `t:${title}` : `w:${dto.id}`;

    const existing = buckets.get(bucketKey);
    if (existing) existing.items.push(item);
    else buckets.set(bucketKey, { title: title ?? dto.id, items: [item] });
  }

  const usedSlugs = new Set<string>();
  const out: WorkspaceDef[] = [];

  for (const bucket of buckets.values()) {
    // Explicit preset wins over inferred; otherwise majority/first preset.
    const explicit = bucket.items.find((x) => x.explicitPreset);
    const preset = explicit
      ? explicit.dataset.dashboard!.preset
      : inferPreset(bucket.items[0]!.dataset, bucket.items[0]!.dto.id);
    const inferred = bucket.items.every((x) => !x.explicitPreset);

    const ruleSets = bucket.items
      .filter((x) => isRulesOnly(x.dataset))
      .sort((a, b) => a.dto.id.localeCompare(b.dto.id));
    // A workspace is made of workflows with rows; rules alone make none.
    const withRows = bucket.items.filter((x) => !isRulesOnly(x.dataset));
    if (!withRows.length) continue;

    // Sort monitoring workflows by severity then id; others by role/id.
    const sorted = [...withRows].sort((a, b) => {
      if (preset === 'monitoring') {
        const diff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
        if (diff !== 0) return diff;
      }
      return a.dto.id.localeCompare(b.dto.id);
    });

    const meta = PRESET_META[preset];
    const defaultRange =
      sorted.find((x) => x.dataset.dashboard?.defaultRange)?.dataset.dashboard?.defaultRange ??
      meta.defaultRange;
    const currency = sorted.find((x) => x.dataset.dashboard?.currency)?.dataset.dashboard?.currency;
    const subjectField = sorted.find((x) => x.dataset.subject?.field)?.dataset.subject?.field;
    const feedContainerLabel = /^(workbook|spreadsheet|file|csv|sheet|archive|upload|source)$/i;
    const domainSourceLabel = sorted
      .map((x) => x.dataset.sourceLabel)
      .find((lbl) => !!lbl && !feedContainerLabel.test(lbl.trim()));
    const entityLabel =
      sorted.find((x) => x.dataset.subject?.label)?.dataset.subject?.label ??
      domainSourceLabel ??
      meta.defaultEntityLabel;
    const sourceLabel = subjectField
      ? datasetSourceLabel(sorted.map((x) => x.dataset))
      : entityLabel;

    let slug = slugifyWorkspace(bucket.title);
    if (usedSlugs.has(slug)) {
      let n = 2;
      while (usedSlugs.has(`${slug}-${n}`)) n++;
      slug = `${slug}-${n}`;
    }
    usedSlugs.add(slug);

    out.push({
      slug,
      title: bucket.title,
      preset,
      inferred,
      defaultRange,
      currency,
      entityLabel,
      sourceLabel,
      subjectField,
      workflows: sorted,
      ruleSets,
    });
  }

  return out.sort((a, b) => {
    const p = PRESET_ORDER[a.preset] - PRESET_ORDER[b.preset];
    return p !== 0 ? p : a.title.localeCompare(b.title);
  });
}

/** Every workflow of a workspace that can hold rules: the ones with rows, then the ones that only run rules. */
export function ruleWorkflowIds(ws: Pick<WorkspaceDef, 'workflows' | 'ruleSets'>): string[] {
  return [...ws.workflows, ...ws.ruleSets].map((w) => w.dto.id);
}

/** Finds a workflow inside a workspace by its semantic role (falls back to first workflow). */
export function workflowByRole(ws: WorkspaceDef, role: string): WorkspaceWorkflow | undefined {
  return ws.workflows.find((w) => w.role === role);
}

/** Reads a typed string slot from a workflow's `dataset.dashboard.slots`. */
export function stringSlot(
  w: WorkspaceWorkflow | undefined,
  key: string,
  fallback?: string,
): string | undefined {
  const v = w?.dataset.dashboard?.slots?.[key];
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

/** Reads a string array slot from a workflow's `dataset.dashboard.slots`. */
export function listSlot(
  w: WorkspaceWorkflow | undefined,
  key: string,
  fallback: readonly string[] = [],
): string[] {
  const v = w?.dataset.dashboard?.slots?.[key];
  if (Array.isArray(v)) {
    const out = v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    if (out.length) return out;
  }
  return [...fallback];
}
