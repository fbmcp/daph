import type { TileSpec } from '../data/dashboard-types';
import type { Workflow } from '../data/models/workflows';

/** What a workflow's rows are: things that happen, one row per thing, or values read over time. */
export type DatasetShape = 'events' | 'records' | 'measurements';

export type FieldRole = 'id' | 'dimension' | 'measure' | 'time' | 'text' | 'personal';

export type FieldFormat = 'plain' | 'currency' | 'percent' | 'integer' | 'compact' | 'durationMs';

export type FieldAgg = 'avg' | 'sum' | 'min' | 'max' | 'p50' | 'p90' | 'p95' | 'count';

export type FieldPolarity = 'higherBetter' | 'lowerBetter' | 'neutral';

/** Dedicated domain dashboard preset configured at ingestion time. */
export type DashboardPreset = 'monitoring' | 'schools' | 'hotels' | 'financial' | 'real-estate';

/** Visual severity tier for monitoring workflows. */
export type DashboardSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

/** Preset dashboard configuration stored in `dataset.dashboard`. */
export interface DatasetDashboard {
  preset: DashboardPreset;
  role?: string;
  title?: string;
  defaultRange?: '24h' | '7d' | '30d' | '90d' | '12m' | 'all';
  severity?: DashboardSeverity;
  currency?: string;
  slots: Record<string, unknown>;
}

export interface FieldMeta {
  role: FieldRole;
  label?: string;
  unit?: string;
  format?: FieldFormat;
  defaultAgg?: FieldAgg;
  polarity?: FieldPolarity;
}

/** The `dataset` section of a workflow config, as fbmcp-c returns it on the workflow list. */
export interface Dataset {
  shape: DatasetShape;
  /** A row read again is stored once (`dataset.dedupe`): exports that repeat earlier rows. */
  dedupe: boolean;
  group?: string;
  /** The fields that name one thing (`dataset.key`): a newer row with the same key replaces the old one. */
  key: string[];
  fields: Record<string, FieldRole>;
  fieldMeta: Record<string, FieldMeta>;
  sourceLabel?: string;
  /** What one row and many rows are called (`dataset.labels`), e.g. grade and grades. */
  labels?: { one: string; many: string };
  /** Who the rows are about (`dataset.subject`): the field that names one, and what one is called. */
  subject?: { field: string; label: string };
  /** The order of a dimension's values, lowest first (`dataset.order`): education levels, size bands… */
  order: Record<string, string[]>;
  /** The workflow's views: charts its owners saved (`dataset.views`, tile specs without workflow and range). */
  views: TileSpec[];
  /** Dedicated domain dashboard preset & slot bindings configured at ingestion setup (`dataset.dashboard`). */
  dashboard?: DatasetDashboard;
}

const SHAPES: readonly DatasetShape[] = ['events', 'records', 'measurements'];
const ROLES: readonly FieldRole[] = ['id', 'dimension', 'measure', 'time', 'text', 'personal'];
const FORMATS: readonly FieldFormat[] = [
  'plain',
  'currency',
  'percent',
  'integer',
  'compact',
  'durationMs',
];
const AGGS: readonly FieldAgg[] = ['avg', 'sum', 'min', 'max', 'p50', 'p90', 'p95', 'count'];
const POLARITIES: readonly FieldPolarity[] = ['higherBetter', 'lowerBetter', 'neutral'];
const PRESETS: readonly DashboardPreset[] = [
  'monitoring',
  'schools',
  'hotels',
  'financial',
  'real-estate',
];
const SEVERITIES: readonly DashboardSeverity[] = ['critical', 'high', 'medium', 'low', 'info'];
const RANGES: readonly NonNullable<DatasetDashboard['defaultRange']>[] = [
  '24h',
  '7d',
  '30d',
  '90d',
  '12m',
  'all',
];

function parseDashboard(raw: unknown): DatasetDashboard | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const preset =
    typeof o['preset'] === 'string' && PRESETS.includes(o['preset'] as DashboardPreset)
      ? (o['preset'] as DashboardPreset)
      : undefined;
  if (!preset) return undefined;
  const out: DatasetDashboard = {
    preset,
    slots:
      o['slots'] && typeof o['slots'] === 'object' && !Array.isArray(o['slots'])
        ? (o['slots'] as Record<string, unknown>)
        : {},
  };
  if (typeof o['role'] === 'string' && o['role'].trim()) out.role = o['role'].trim();
  if (typeof o['title'] === 'string' && o['title'].trim()) out.title = o['title'].trim();
  if (typeof o['currency'] === 'string' && o['currency'].trim())
    out.currency = o['currency'].trim();
  if (
    typeof o['defaultRange'] === 'string' &&
    RANGES.includes(o['defaultRange'] as NonNullable<DatasetDashboard['defaultRange']>)
  )
    out.defaultRange = o['defaultRange'] as NonNullable<DatasetDashboard['defaultRange']>;
  if (typeof o['severity'] === 'string' && SEVERITIES.includes(o['severity'] as DashboardSeverity))
    out.severity = o['severity'] as DashboardSeverity;
  return out;
}

function parseFields(raw: unknown): {
  fields: Record<string, FieldRole>;
  fieldMeta: Record<string, FieldMeta>;
} {
  const fields: Record<string, FieldRole> = {};
  const fieldMeta: Record<string, FieldMeta> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { fields, fieldMeta };
  for (const [name, entry] of Object.entries(raw)) {
    if (typeof entry === 'string') {
      if (ROLES.includes(entry as FieldRole)) {
        const role = entry as FieldRole;
        fields[name] = role;
        fieldMeta[name] = { role };
      }
      continue;
    }
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const obj = entry as Record<string, unknown>;
      const role =
        typeof obj['role'] === 'string' && ROLES.includes(obj['role'] as FieldRole)
          ? (obj['role'] as FieldRole)
          : undefined;
      if (!role) continue;
      fields[name] = role;
      const meta: FieldMeta = { role };
      if (typeof obj['label'] === 'string' && obj['label'].trim()) meta.label = obj['label'].trim();
      if (typeof obj['unit'] === 'string' && obj['unit'].trim()) meta.unit = obj['unit'].trim();
      if (typeof obj['format'] === 'string' && FORMATS.includes(obj['format'] as FieldFormat))
        meta.format = obj['format'] as FieldFormat;
      if (typeof obj['defaultAgg'] === 'string' && AGGS.includes(obj['defaultAgg'] as FieldAgg))
        meta.defaultAgg = obj['defaultAgg'] as FieldAgg;
      if (
        typeof obj['polarity'] === 'string' &&
        POLARITIES.includes(obj['polarity'] as FieldPolarity)
      )
        meta.polarity = obj['polarity'] as FieldPolarity;
      fieldMeta[name] = meta;
    }
  }
  return { fields, fieldMeta };
}

/** `dataset.order`: per field a list of values; anything else is left out. */
function orderOf(raw: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw))
    for (const [field, values] of Object.entries(raw))
      if (Array.isArray(values))
        out[field] = values.filter((v): v is string => typeof v === 'string');
  return out;
}

/** `dataset.key`: one field or a list of them; `@source` and `@time` name the terminal and the row's time. */
function keyOf(k: unknown): string[] {
  const list = typeof k === 'string' ? [k] : Array.isArray(k) ? k : [];
  return list
    .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    .map((f) => f.trim());
}

/** Reads a workflow's dataset. A workflow without one is a plain events workflow. */
export function datasetOf(w: Pick<Workflow, 'dataset'> | undefined): Dataset {
  const d = (w?.dataset ?? {}) as Record<string, unknown>;
  const shape = SHAPES.includes(d['shape'] as DatasetShape)
    ? (d['shape'] as DatasetShape)
    : 'events';
  const { fields, fieldMeta } = parseFields(d['fields']);
  const group = typeof d['group'] === 'string' && d['group'].trim() ? d['group'].trim() : undefined;
  const source = d['source'] as { label?: unknown } | undefined;
  const label =
    typeof source?.label === 'string' && source.label.trim() ? source.label.trim() : undefined;
  const l = d['labels'] as { one?: unknown; many?: unknown } | undefined;
  const one = typeof l?.one === 'string' ? l.one.trim() : '';
  const many = typeof l?.many === 'string' ? l.many.trim() : '';
  const sub = d['subject'] as { field?: unknown; label?: unknown } | undefined;
  const subField = typeof sub?.field === 'string' ? sub.field.trim() : '';
  const subLabel = typeof sub?.label === 'string' ? sub.label.trim() : '';
  return {
    subject: subField ? { field: subField, label: subLabel || subField } : undefined,
    labels: one && many ? { one, many } : undefined,
    shape,
    dedupe: d['dedupe'] === true,
    group,
    key: keyOf(d['key']),
    fields,
    fieldMeta,
    sourceLabel: label,
    order: orderOf(d['order']),
    views: Array.isArray(d['views'])
      ? (d['views'] as unknown[]).filter(
          (v): v is TileSpec => !!v && typeof v === 'object' && !Array.isArray(v),
        )
      : [],
    dashboard: parseDashboard(d['dashboard']),
  };
}

/**
 * True when the rows are things that happen over time: only then does "the last 24 hours against the usual day" mean
 * anything. Records and measurements are read as they are.
 */
export function isTimed(d: Dataset): boolean {
  return d.shape === 'events' && !isRulesOnly(d);
}

/** True when every row has a time, so its numbers can be drawn over it: events, and values measured at a time. */
export function isDated(d: Dataset): boolean {
  if (isRulesOnly(d)) return false;
  return (
    d.shape === 'events' || d.key.includes('@time') || Object.values(d.fields).includes('time')
  );
}

/** The dashboard role of a workflow that has rules and no rows (`dataset.dashboard.role`). */
export const RULES_ROLE = 'rules';

/**
 * True for a workflow that only runs rules: it has no rows to count, list or chart. The portal keeps it out of the
 * workflow pickers and the event numbers, and shows its rules as rules, not as part of a workflow.
 */
export function isRulesOnly(d: Dataset): boolean {
  return d.dashboard?.role === RULES_ROLE;
}

/** What to call a source: the label all picked workflows share, else "Source". */
export function sourceLabel(datasets: readonly Dataset[]): string {
  const labels = new Set(datasets.map((d) => d.sourceLabel ?? 'Source'));
  return labels.size === 1 ? [...labels][0] : 'Source';
}

/** The fields a workflow marks personal: never offered to chart or break down by. */
export function personalFields(datasets: readonly Dataset[]): Set<string> {
  const out = new Set<string>();
  for (const d of datasets)
    for (const [name, role] of Object.entries(d.fields)) if (role === 'personal') out.add(name);
  return out;
}

/** "Subject" → "Subjects", "Branch" → "Branches", "Entity" → "Entities"; a label already ending in s stays. */
export function plural(label: string): string {
  const s = label.trim();
  if (!s) return s;
  if (/s$/i.test(s)) return s;
  if (/(x|z|ch|sh)$/i.test(s)) return `${s}es`;
  if (/[^aeiou]y$/i.test(s)) return `${s.slice(0, -1)}ies`;
  return `${s}s`;
}

/** A workflow linked to others by its subject field, for the subject page. */
export interface LinkedWorkflow {
  id: string;
  label: string;
  /** What its rows are called, e.g. "score" and "scores". */
  one: string;
  many: string;
  sourceLabel: string;
}

/** The workflows whose dataset names `field` as its subject, by id. */
export function linkedBy(
  workflows: readonly Pick<Workflow, 'id' | 'dataset'>[],
  field: string,
): LinkedWorkflow[] {
  if (!field) return [];
  return workflows
    .map((w) => ({ id: w.id, d: datasetOf(w) }))
    .filter((x) => x.d.subject?.field === field)
    .map((x) => ({
      id: x.id,
      label: x.d.subject!.label,
      one: x.d.labels?.one ?? 'row',
      many: x.d.labels?.many ?? 'rows',
      sourceLabel: x.d.sourceLabel ?? 'Source',
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** The workflows that have rows: a workflow that only runs rules is left out. */
export function withRows<T extends Pick<Workflow, 'dataset'>>(list: readonly T[]): T[] {
  return list.filter((w) => !isRulesOnly(datasetOf(w)));
}

/** The workflows that only run rules. */
export function ruleOnly<T extends Pick<Workflow, 'dataset'>>(list: readonly T[]): T[] {
  return list.filter((w) => isRulesOnly(datasetOf(w)));
}
