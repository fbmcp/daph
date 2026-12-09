import type { TileSpec, WorkflowDto } from '../api/generated/models';

/** What a workflow's rows are: things that happen, one row per thing, or values read over time. */
export type DatasetShape = 'events' | 'records' | 'measurements';

/** append: every run adds rows; snapshot: the last committed run is the whole dataset. */
export type DatasetMode = 'append' | 'snapshot';

export type FieldRole = 'id' | 'dimension' | 'measure' | 'time' | 'text' | 'personal';

/** The `dataset` section of a workflow config, as fbmcp-c returns it on the workflow list. */
export interface Dataset {
  shape: DatasetShape;
  mode: DatasetMode;
  key?: string;
  fields: Record<string, FieldRole>;
  sourceLabel?: string;
  /** What one row and many rows are called (`dataset.labels`), e.g. grade and grades. */
  labels?: { one: string; many: string };
  /** Who the rows are about (`dataset.subject`): the field that names one, and what one is called. */
  subject?: { field: string; label: string };
  /** The workflow's views: charts its owners saved (`dataset.views`, tile specs without workflow and range). */
  views: TileSpec[];
}

const SHAPES: readonly DatasetShape[] = ['events', 'records', 'measurements'];

/** Reads a workflow's dataset. A workflow without one is a plain events workflow. */
export function datasetOf(w: Pick<WorkflowDto, 'dataset'> | undefined): Dataset {
  const d = (w?.dataset ?? {}) as Record<string, unknown>;
  const shape = SHAPES.includes(d['shape'] as DatasetShape)
    ? (d['shape'] as DatasetShape)
    : 'events';
  const fields =
    d['fields'] && typeof d['fields'] === 'object'
      ? (d['fields'] as Record<string, FieldRole>)
      : {};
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
    mode: d['mode'] === 'snapshot' ? 'snapshot' : 'append',
    key: typeof d['key'] === 'string' ? d['key'] : undefined,
    fields,
    sourceLabel: label,
    views: Array.isArray(d['views'])
      ? (d['views'] as unknown[]).filter(
          (v): v is TileSpec => !!v && typeof v === 'object' && !Array.isArray(v),
        )
      : [],
  };
}

/**
 * The line under Explore's title for a snapshot workflow: when its data was replaced last and how many rows it has.
 * Null for append workflows.
 */
export function snapshotLine(
  w: Pick<WorkflowDto, 'dataset' | 'snapshot'> | undefined,
): string | null {
  if (!w || datasetOf(w).mode !== 'snapshot') return null;
  const s = w.snapshot;
  if (!s) return 'No snapshot committed yet';
  const at = new Date(s.at);
  const day = at.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const time = at.toISOString().slice(11, 16);
  const rows = Number(s.rows);
  return `Snapshot of ${day} ${time} UTC, ${rows.toLocaleString('en-US')} ${rows === 1 ? 'row' : 'rows'}`;
}

/**
 * True when the rows are things that happen over time and are added up run after run: only then does "the last 24
 * hours against the usual day" mean anything. Records, measurements and snapshots are read as they are.
 */
export function isTimed(d: Dataset): boolean {
  return d.shape === 'events' && d.mode === 'append';
}

/** What one row and many rows are called: the dataset's labels, else event and events. */
export function rowWords(datasets: readonly Dataset[]): { one: string; many: string } {
  const set = new Set(datasets.map((d) => (d.labels ? `${d.labels.one}\n${d.labels.many}` : '')));
  if (set.size !== 1) return { one: 'row', many: 'rows' };
  const [one, many] = ([...set][0] || 'event\nevents').split('\n');
  return { one, many };
}

/** True when no picked workflow holds events (records, measurements): rows per day mean nothing for them. */
export function noEvents(datasets: readonly Dataset[]): boolean {
  return datasets.length > 0 && datasets.every((d) => d.shape !== 'events');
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

/** "Student" → "Students"; a label that already ends in s stays. */
export function plural(label: string): string {
  return /s$/i.test(label) ? label : `${label}s`;
}

/** A workflow linked to others by its subject field, for the subject page. */
export interface LinkedWorkflow {
  id: string;
  label: string;
  /** What its rows are called, e.g. "grade" and "grades". */
  one: string;
  many: string;
  sourceLabel: string;
}

/** The workflows whose dataset names `field` as its subject, by id. */
export function linkedBy(
  workflows: readonly Pick<WorkflowDto, 'id' | 'dataset'>[],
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
