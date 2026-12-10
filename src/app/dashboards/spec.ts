// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The bridge between dashboards and Explore, both ways (docs/features/dashboards.md):
// a tile opens Explore at the same scope, and a view in Explore becomes a tile ("Pin").

import { RuleDto, TileKind, TileSpec, TileSplit } from '../api/generated/models';
import { iso, isStatus, resolveRange } from './tile-data';
import { measureWhat } from './tile-measures';

/** The most workflows a tile or the filter bar may name (fbmcp-c's `TileSpecs.MaxWorkflows`). */
export const MAX_WORKFLOWS = 20;

/** Kinds whose category, number or rule belongs to one workflow's config: never a set (fbmcp-c `OneWorkflowOnly`). */
export function oneWorkflowOnly(kind: TileKind): boolean {
  return (
    kind === 'categories' ||
    kind === 'categoryTrend' ||
    kind === 'attribute' ||
    kind === 'ruleOutcomes' ||
    kind === 'ruleDurations' ||
    kind === 'measures' ||
    kind === 'measureSpread'
  );
}

/** A spec's workflows as a list: `[]` for all, `[id]` for one, or its set. The rest of the code reads only this. */
export function specWorkflows(spec: {
  workflow?: string | null;
  workflows?: readonly string[] | null;
}): string[] {
  if (spec.workflows?.length) return [...spec.workflows];
  return spec.workflow ? [spec.workflow] : [];
}

/** The spec fields for a list of workflows: none for all, `workflow` for one, `workflows` for a set. */
export function workflowFields(list: readonly string[]): Pick<TileSpec, 'workflow' | 'workflows'> {
  if (!list.length || list.length > MAX_WORKFLOWS) return {};
  return list.length === 1 ? { workflow: list[0] } : { workflows: [...list] };
}

/** The same workflows, in any order. */
export function sameWorkflows(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((w) => set.has(w));
}

/** The workflows in words: "all workflows", "monitoring-errors", "monitoring-errors, net" (up to three), or "4 workflows". */
export function workflowsText(list: readonly string[]): string {
  if (!list.length) return 'all workflows';
  return list.length <= 3 ? list.join(', ') : `${list.length} workflows`;
}

/** A route and its query parameters, for routerLink or router.navigate. */
export interface ExploreLink {
  path: string[];
  query: Record<string, string>;
}

/** Explore's presets for a tile's range; other ranges become a fixed from/to. 30d is Explore's default. */
const PRESET_OF: Record<string, string | null> = {
  last_24h: '24h',
  last_7d: '7d',
  last_30d: null,
  last_90d: '90d',
};
const RANGE_OF: Record<string, string> = {
  '24h': 'last_24h',
  '7d': 'last_7d',
  '30d': 'last_30d',
  '90d': 'last_90d',
};

/** Explore at a tile's workflow, terminal, range, and the view or tab that shows its kind of numbers. */
export function specToExplore(spec: TileSpec, now = Math.floor(Date.now() / 1000)): ExploreLink {
  // Status tiles open the page they summarize: the Overview, Runs or Settings > Agents.
  if (spec.kind === 'attention') return { path: ['/overview'], query: {} };
  if (spec.kind === 'runs') return { path: ['/settings/runs'], query: {} };
  if (spec.kind === 'agents') return { path: ['/settings/agents'], query: {} };
  const q: Record<string, string> = {};
  const wfs = specWorkflows(spec);
  if (wfs.length) q['wf'] = wfs.join(',');
  if (spec.terminal) q['t'] = spec.terminal;
  const isMeasure =
    spec.kind === 'measures' || spec.kind === 'measureSpread' || spec.kind === 'query';
  const preset = spec.range ? PRESET_OF[spec.range.trim().toLowerCase()] : undefined;
  if (preset !== undefined) {
    if (preset) q['range'] = preset;
  } else if (spec.range || (spec.from && spec.to) || !isMeasure) {
    const r = resolveRange(spec, now);
    q['from'] = iso(r.from);
    q['to'] = iso(r.to);
  }
  switch (spec.kind) {
    case 'query':
      q['view'] = 'analyze';
      if (spec.measure) q['m'] = spec.measure;
      if (spec.agg)
        q['agg'] = spec.agg === 'n' ? 'count' : spec.agg === 'median' ? 'p50' : spec.agg;
      if (spec.groupBy?.[0]) q['dim'] = spec.groupBy[0];
      else if (spec.dimension)
        q['dim'] = spec.dimensionWorkflow
          ? `${spec.dimensionWorkflow}:${spec.dimension}`
          : spec.dimension;
      if (spec.groupBy?.[1]) q['dim2'] = spec.groupBy[1];
      else if (spec.dimension2)
        q['dim2'] = spec.dimension2Workflow
          ? `${spec.dimension2Workflow}:${spec.dimension2}`
          : spec.dimension2;
      if (spec.filters?.length) q['flt'] = JSON.stringify(spec.filters);
      break;
    case 'measures':
    case 'measureSpread':
      if (spec.measure) q['m'] = spec.measure;
      if (spec.dimension) q['dim'] = spec.dimension;
      if (spec.kind === 'measureSpread' && spec.value) q['val'] = spec.value;
      break;
    case 'ruleOutcomes':
    case 'ruleDurations':
      q['view'] = 'flows';
      if (spec.rule && spec.workflow) q['rule'] = `${spec.workflow}:${spec.rule}`;
      break;
    case 'categories':
    case 'categoryTrend':
      q['tab'] = 'categories';
      if (spec.category) q['cat'] = spec.category;
      break;
    case 'attribute':
    case 'timeline':
      // The text a tile searches for only narrows the records in Explore.
      if (spec.text) {
        q['tab'] = 'rows';
        q['q'] = spec.text;
      } else if (spec.kind === 'attribute') {
        q['tab'] = 'rows';
      }
      break;
  }
  return { path: ['/explore'], query: q };
}

/** What Explore shows, as far as a tile can hold it. */
export interface ExploreState {
  /** The picked workflows; empty means all. */
  workflows: readonly string[];
  terminal?: string;
  /** The preset (`24h`, `7d`, `30d`, `90d`) when not zoomed. */
  preset: string;
  /** A fixed range, epoch seconds, when zoomed. */
  from?: number;
  to?: number;
  view: 'events' | 'flows';
  /** The category picked in the Categories tab. */
  category?: string;
  /** The rule open in Flows. */
  rule?: { workflow: string; name: string };
}

/** One thing Explore can pin, with the tile it becomes. */
export interface PinOption {
  label: string;
  spec: TileSpec;
}

/**
 * The tiles the current Explore view can become: of all workflows, one, or the picked set
 * (docs/features/dashboards.md). A category belongs to one workflow, so with a set picked a category pins one tile per
 * workflow of the set.
 */
export function pinOptions(s: ExploreState): PinOption[] {
  // More workflows than a tile can name: the tile shows all of them.
  const wfs = s.workflows.length > MAX_WORKFLOWS ? [] : [...s.workflows];
  const one = wfs.length === 1 ? wfs[0] : undefined;
  const scope = workflowsText(wfs);
  const where = s.terminal ? ` on ${s.terminal}` : '';
  const place: Omit<TileSpec, 'kind' | 'title'> = {
    ...(s.terminal ? { terminal: s.terminal } : {}),
    ...rangeOf(s),
  };
  const base: Omit<TileSpec, 'kind' | 'title'> = { ...workflowFields(wfs), ...place };
  const spec = (kind: TileKind, title: string, extra: Partial<TileSpec> = {}): TileSpec => ({
    kind,
    title,
    ...base,
    ...extra,
  });
  if (s.view === 'flows') {
    if (!s.rule) return [];
    const ruleBase = { ...place, workflow: s.rule.workflow, rule: s.rule.name };
    return [
      {
        label: 'Flow outcomes over time',
        spec: { kind: 'ruleOutcomes', title: `${s.rule.name} outcomes${where}`, ...ruleBase },
      },
      {
        label: 'Flow duration over time',
        spec: { kind: 'ruleDurations', title: `${s.rule.name} duration${where}`, ...ruleBase },
      },
    ];
  }
  const options: PinOption[] = [
    {
      label: 'Events, with the change on the period before',
      spec: spec('total', named('Events', wfs) + where, { compare: 'previousPeriod' }),
    },
    {
      label: 'Events over time',
      spec: spec(
        'timeline',
        named('Events over time', wfs) + where,
        one ? {} : { by: 'workflow', limit: 8 },
      ),
    },
  ];
  if (!s.workflows.length) {
    // What Explore shows with all workflows: the heatmap, first.
    options.unshift({
      label: 'Every workflow against its usual',
      spec: spec('workflows', `All workflows${where}`, { limit: 10 }),
    });
  }
  if (!s.terminal) {
    options.push({
      label: 'Top sources',
      spec: spec('terminals', `Top sources · ${scope}`, {
        limit: 10,
        compare: 'previousPeriod',
      }),
    });
  }
  if (s.category) {
    const category = s.category;
    // All workflows or one: one tile. A set: one tile per workflow, since a category belongs to one workflow.
    const each: (string | undefined)[] = wfs.length > 1 ? wfs : [one];
    for (const wf of each) {
      const own: Omit<TileSpec, 'kind' | 'title'> = { ...place, ...(wf ? { workflow: wf } : {}) };
      const who = wf ?? scope;
      const prefix = wfs.length > 1 ? `${wf}: ` : '';
      options.push(
        {
          label: `${prefix}${category} values, ranked`,
          spec: {
            kind: 'categories',
            title: `Top ${category} · ${who}`,
            ...own,
            category,
            limit: 10,
          },
        },
        {
          label: `${prefix}${category} values per day`,
          spec: {
            kind: 'categoryTrend',
            title: `${category} per day · ${who}`,
            ...own,
            category,
            limit: 8,
          },
        },
      );
    }
  }
  return options;
}

/** A tile's range for Explore's: a preset becomes `last_…`, a zoomed range stays fixed. */
function rangeOf(s: ExploreState): Pick<TileSpec, 'range' | 'from' | 'to'> {
  if (s.from !== undefined && s.to !== undefined) return { from: iso(s.from), to: iso(s.to) };
  return { range: RANGE_OF[s.preset] ?? 'last_30d' };
}

/** "api-errors events over time", "Events over time · all workflows", or "Events over time · a, b". */
const named = (what: string, workflows: readonly string[]) =>
  workflows.length === 1
    ? `${workflows[0]} ${what.toLowerCase()}`
    : `${what} · ${workflowsText(workflows)}`;

/** A tile id that works over plain HTTP too, where `crypto.randomUUID` is missing. */
export function newTileId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 't-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/** A starting point for a new dashboard. */
export interface Template {
  id: string;
  title: string;
  description: string;
  /** The tiles, with their widths (columns of 12). */
  tiles: { spec: TileSpec; width: number }[];
}

/**
 * The templates "New dashboard" offers, built from the workflows and their rules, so a new user gets a useful
 * dashboard in one click.
 */
export function templates(workflows: readonly string[], rules: readonly RuleDto[]): Template[] {
  const out: Template[] = [
    { id: 'blank', title: 'Blank', description: 'An empty dashboard.', tiles: [] },
    {
      id: 'operations',
      title: 'Operations',
      description: 'What needs attention, the newest runs, the agents, and a note for the team.',
      tiles: [
        { spec: { kind: 'attention', title: 'Needs attention' }, width: 8 },
        { spec: { kind: 'agents', title: 'Agents' }, width: 4 },
        { spec: { kind: 'runs', title: 'Newest runs' }, width: 8 },
        {
          spec: { kind: 'note', title: 'Note', note: 'Who to call, and what to check first.' },
          width: 4,
        },
      ],
    },
  ];
  if (workflows.length) {
    out.push({
      id: 'all',
      title: 'All workflows',
      description: 'Every workflow this week against its own usual, the most unusual first.',
      // One tile for any number of workflows, not two per workflow.
      tiles: [
        {
          spec: { kind: 'workflows', title: 'All workflows', range: 'last_7d', limit: 10 },
          width: 12,
        },
        { spec: { kind: 'attention', title: 'Needs attention' }, width: 8 },
        { spec: { kind: 'agents', title: 'Agents' }, width: 4 },
      ],
    });
  }
  for (const wf of workflows) {
    const wfRules = rules.filter((r) => r.workflow === wf && r.inConfig !== false);
    out.push({
      id: `wf:${wf}`,
      title: wf,
      description: `Events, top sources` + (wfRules.length ? ' and its flows.' : ' this week.'),
      tiles: [
        {
          spec: {
            kind: 'total',
            title: `${wf} events`,
            workflow: wf,
            range: 'last_7d',
            compare: 'previousPeriod',
          },
          width: 4,
        },
        {
          spec: { kind: 'timeline', title: `${wf} over time`, workflow: wf, range: 'last_7d' },
          width: 8,
        },
        {
          spec: {
            kind: 'terminals',
            title: `Top sources · ${wf}`,
            workflow: wf,
            range: 'last_7d',
            limit: 10,
            compare: 'previousPeriod',
          },
          width: 6,
        },
        ...wfRules.flatMap((r) => [
          {
            spec: {
              kind: 'ruleOutcomes' as const,
              title: `${r.name} outcomes`,
              workflow: wf,
              rule: r.name,
              range: 'last_7d',
            },
            width: 6,
          },
          {
            spec: {
              kind: 'ruleDurations' as const,
              title: `${r.name} duration`,
              workflow: wf,
              rule: r.name,
              range: 'last_7d',
            },
            width: 6,
          },
        ]),
      ],
    });
  }
  return out;
}

/** The groups the kinds of tile fall in, for the form's grouped list. */
export type TileGroup =
  'Events' | 'Sources' | 'Categories' | 'Numbers' | 'Measures' | 'Flows' | 'Status';

/** The kinds of tile "Add tile" offers, in plain words, by group. */
export const TILE_KINDS: {
  kind: TileKind;
  label: string;
  group: TileGroup;
  needs?: 'rule' | 'category' | 'attr' | 'measure';
  /** What it shows, under the list. */
  hint: string;
}[] = [
  {
    kind: 'total',
    label: 'Events: one number',
    group: 'Events',
    hint: 'The events in the time, with the change on the period before.',
  },
  {
    kind: 'timeline',
    label: 'Events over time',
    group: 'Events',
    hint: 'Events over time, as one line or split by workflow, source, archive or file.',
  },
  {
    kind: 'workflows',
    label: 'Every workflow against its usual',
    group: 'Events',
    hint: 'One row per workflow, red where it is far above its own usual.',
  },
  {
    kind: 'terminals',
    label: 'Top sources, ranked',
    group: 'Sources',
    hint: 'The sources with the most events, each with its change.',
  },
  {
    kind: 'categories',
    label: 'Category values, ranked',
    group: 'Categories',
    needs: 'category',
    hint: 'The most common values of one category.',
  },
  {
    kind: 'categoryTrend',
    label: 'Category values per day',
    group: 'Categories',
    needs: 'category',
    hint: 'The top values of one category, day by day.',
  },
  {
    kind: 'attribute',
    label: 'A number from the rows, over time',
    group: 'Numbers',
    needs: 'attr',
    hint: 'The average, highest, lowest or last value of a number the rows carry.',
  },
  {
    kind: 'measures',
    label: 'A value by group',
    group: 'Measures',
    needs: 'measure',
    hint: 'A dataset value (average, total, count…) for each group of a field, such as average value by category. The field can come from a linked workflow.',
  },
  {
    kind: 'ruleOutcomes',
    label: 'Flow outcomes over time',
    group: 'Flows',
    needs: 'rule',
    hint: "A flow rule's outcomes (completed, failed, timed out…) over time.",
  },
  {
    kind: 'ruleDurations',
    label: 'Flow duration over time',
    group: 'Flows',
    needs: 'rule',
    hint: "A flow rule's p50, p95 and p99 duration over time.",
  },
  {
    kind: 'attention',
    label: 'What needs attention',
    group: 'Status',
    hint: 'The last 24 hours against the usual day.',
  },
  { kind: 'runs', label: 'Newest runs', group: 'Status', hint: 'The newest runs and their state.' },
  {
    kind: 'agents',
    label: 'Agents, online or not',
    group: 'Status',
    hint: 'Every enabled agent, and when it was last seen.',
  },
  { kind: 'note', label: 'A text note', group: 'Status', hint: 'Text for the team.' },
];

/** The groups of TILE_KINDS, in order. */
export const TILE_GROUPS: { group: TileGroup; kinds: typeof TILE_KINDS }[] = [
  'Events',
  'Sources',
  'Categories',
  'Numbers',
  'Measures',
  'Flows',
  'Status',
].map((g) => ({ group: g as TileGroup, kinds: TILE_KINDS.filter((k) => k.group === g) }));

/** What a timeline can be split by. `none` is one line; the rest are fbmcp-c's `by`. */
export type FormSplit = 'none' | Exclude<TileSplit, null>;

/** The splits of a timeline, in plain words. "Workflow" only makes sense over all workflows. */
export function splitChoices(workflow: string): { by: FormSplit; label: string }[] {
  return [
    { by: 'none', label: 'Nothing: one line' },
    ...(workflow ? [] : [{ by: 'workflow' as const, label: 'Workflow' }]),
    { by: 'terminal', label: 'Source' },
    { by: 'archive', label: 'Archive' },
    { by: 'file', label: 'File' },
  ];
}

/** The split a form shows: its own, or over all workflows by workflow, and over one workflow none. */
export function formSplit(f: Pick<TileForm, 'by' | 'workflow'>): FormSplit {
  const by = f.by || (f.workflow ? 'none' : 'workflow');
  return by === 'workflow' && f.workflow ? 'none' : by;
}

/** Kinds that show a list or several lines, so "how many" applies (fbmcp-c's `limit`, 1–20). */
export function formLimited(f: Pick<TileForm, 'kind' | 'by' | 'workflow'>): boolean {
  if (f.kind === 'timeline') return formSplit(f) !== 'none';
  return (
    f.kind === 'terminals' ||
    f.kind === 'categories' ||
    f.kind === 'workflows' ||
    f.kind === 'measures'
  );
}

/** The default "how many" of a kind, as fbmcp-c fills it in. */
export const defaultLimit = (kind: TileKind): number => (kind === 'timeline' ? 8 : 10);

/** The "how many" choices. */
export const LIMITS = [3, 5, 8, 10, 15, 20] as const;

/** What a split is called in a title. */
const SPLIT_NAMES: Record<Exclude<TileSplit, null>, string> = {
  workflow: 'workflow',
  terminal: 'source',
  archive: 'archive',
  file: 'file',
};

/** What "Open" on a tile's menu says: status tiles open their own page, the rest Explore. */
export function openLabel(kind: TileKind): string | null {
  switch (kind) {
    case 'attention':
      return 'Open the Overview';
    case 'runs':
      return 'Open Runs';
    case 'agents':
      return 'Open Agents';
    case 'note':
      return null;
    default:
      return 'Open in Explore';
  }
}

/** The ranges "Add tile" offers. */
export const TILE_RANGES: { range: string; label: string }[] = [
  { range: 'last_24h', label: 'Last 24 hours' },
  { range: 'today', label: 'Today' },
  { range: 'yesterday', label: 'Yesterday' },
  { range: 'last_7d', label: 'Last 7 days' },
  { range: 'last_30d', label: 'Last 30 days' },
  { range: 'last_90d', label: 'Last 90 days' },
];

/** The time choice of a measures tile that reads every row, with or without a time (no range in the spec). */
export const EVERY_ROW_RANGE = 'every';

/** The values a measures tile can take: its own agg, or over a linked workflow's subjects (no sum or percentile). */
export function measureAggChoices(linked: boolean): { agg: string; label: string }[] {
  return [
    { agg: 'avg', label: 'Average' },
    { agg: 'median', label: 'Median' },
    { agg: 'max', label: 'Highest' },
    { agg: 'min', label: 'Lowest' },
    ...(linked
      ? [{ agg: 'n', label: 'Number of subjects' }]
      : [
          { agg: 'sum', label: 'Total' },
          { agg: 'p90', label: '90th percentile' },
          { agg: 'n', label: 'Rows with a value' },
        ]),
  ];
}

/** The time choice that asks for two dates instead of a range name. */
export const CUSTOM_RANGE = 'custom';

/** UTC `YYYY-MM-DD` of epoch seconds, for `<input type="date">`. */
export const dayInput = (s: number): string => new Date(s * 1000).toISOString().slice(0, 10);

/** Epoch seconds of the start of a UTC `YYYY-MM-DD`, or NaN. */
const dayStart = (d: string): number => Date.parse(`${d}T00:00:00Z`) / 1000;

/** The longest fixed time fbmcp-c accepts, in days (`TileSpecs.MaxDays`). */
export const MAX_DAYS = 366;

/**
 * Two picked UTC days, both included, as a fixed from–to (ISO, `to` is the start of the day after). Null when a day
 * is missing, the first comes after the second, or they span more than MAX_DAYS.
 */
export function customRange(from?: string, to?: string): { from: string; to: string } | null {
  const a = dayStart(from ?? '');
  const b = dayStart(to ?? '');
  if (Number.isNaN(a) || Number.isNaN(b) || a > b) return null;
  if ((b - a) / 86_400 + 1 > MAX_DAYS) return null;
  return { from: iso(a), to: iso(b + 86_400) };
}

/**
 * Two picked UTC days as a short label for a closed select: "29 Nov – 5 Dec", with the year only when it is not
 * this year ("29 Dec 2025 – 5 Jan 2026"). Null when the days are not a valid range.
 */
export function customDaysLabel(from?: string, to?: string, now = Date.now()): string | null {
  if (!customRange(from, to)) return null;
  const year = new Date(now).getUTCFullYear();
  const fmt = (d: string) => {
    const x = new Date(`${d}T00:00:00Z`);
    return x.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      ...(x.getUTCFullYear() === year ? {} : { year: 'numeric' }),
      timeZone: 'UTC',
    });
  };
  return from === to ? fmt(from!) : `${fmt(from!)} – ${fmt(to!)}`;
}

/** The picked days of a fixed from–to, for the date inputs: the first day and the last day included. */
export function customDays(from?: string, to?: string): { from: string; to: string } {
  const a = Date.parse(from ?? '') / 1000;
  const b = Date.parse(to ?? '') / 1000;
  return {
    from: Number.isNaN(a) ? '' : dayInput(a),
    to: Number.isNaN(b) ? '' : dayInput(Math.max(a, b - 1)),
  };
}

/**
 * When the newest data ends before `rangeFrom` (nothing to show in that range): the `days` whole UTC days up to and
 * including the newest data's day, as `YYYY-MM-DD` for the date inputs. Null when the range has data, or when there
 * is no data at all.
 */
export function olderData(
  newestEnd: number | null,
  rangeFrom: number,
  days: number,
): { from: string; to: string; label: string } | null {
  if (newestEnd === null || newestEnd > rangeFrom) return null;
  const lastDay = Math.floor((newestEnd - 1) / 86_400) * 86_400;
  return {
    from: dayInput(lastDay - (days - 1) * 86_400),
    to: dayInput(lastDay),
    label: new Date(lastDay * 1000).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }),
  };
}

/** What the "Add tile" form holds. Empty strings are "not set". */
export interface TileForm {
  kind: TileKind;
  workflow: string;
  /** Several workflows (2 or more), when `workflow` is empty; only for kinds that are not `oneWorkflowOnly`. */
  workflows?: string[];
  terminal: string;
  rule: string;
  category: string;
  attr: string;
  agg: 'avg' | 'min' | 'max' | 'last';
  range: string;
  compare: boolean;
  chart: string;
  /** For a note tile: its text. */
  note?: string;
  /** For a timeline: what to split it by; empty uses the default (formSplit). */
  by?: FormSplit | '';
  /** How many sources, values, workflows or lines; 0 or unset uses the kind's default. */
  limit?: number;
  /** For a timeline or a number: only the records that contain this text. */
  text?: string;
  /** With `range` set to `custom`: the first and the last UTC day, both included, as `YYYY-MM-DD`. */
  from?: string;
  to?: string;
  /** For measures: the dataset measure (empty counts rows), the dimension to group by (empty: all rows) and its agg. */
  measure?: string;
  dimension?: string;
  /** For measures: another workflow that has the dimension, linked by the subject both share; empty: this one. */
  dimensionWorkflow?: string;
  measureAgg?: string;
  /** For measures: a second dimension, so the tile is a grid of two factors; and the workflow that has it, if not the tile's own. */
  dimension2?: string;
  dimension2Workflow?: string;
  /** For measures: show who the best N are by the dimension, against everyone; 0 or unset: off. */
  top?: number;
}

/** Whether the form names everything its kind needs (a workflow for rules, categories and numbers). */
export function formReady(f: TileForm): boolean {
  if (f.kind === 'note') return !!f.note?.trim();
  if (f.range === CUSTOM_RANGE && !isStatus(f.kind) && !customRange(f.from, f.to)) return false;
  const needs = TILE_KINDS.find((k) => k.kind === f.kind)?.needs;
  if (!needs) return true;
  if (!f.workflow) return false;
  // A linked workflow's dimension groups a measure per subject, so both are needed.
  if (needs === 'measure') {
    if ((f.dimension2 || f.top) && !(f.measure && f.dimension)) return false;
    return !f.dimensionWorkflow || (!!f.measure && !!f.dimension);
  }
  return needs === 'rule' ? !!f.rule : needs === 'category' ? !!f.category : !!f.attr;
}

/** The tile spec the form describes, with a title made from it. */
export function formSpec(f: TileForm): TileSpec {
  if (isStatus(f.kind)) return statusSpec(f);
  const wfs = formWorkflows(f);
  const wf = wfs.length === 1 ? wfs[0] : undefined;
  const scope = workflowsText(wfs);
  const where = f.terminal ? ` on ${f.terminal}` : '';
  const spec: TileSpec = { kind: f.kind, title: '', range: f.range };
  if (f.kind === 'measures' && f.range === EVERY_ROW_RANGE) delete spec.range;
  if (f.range === CUSTOM_RANGE) {
    // A fixed from–to, like a zoomed range pinned from Explore: it reaches data of any age.
    delete spec.range;
    Object.assign(spec, customRange(f.from, f.to));
  }
  // A workflows tile shows every workflow, or a set (one would leave one row).
  if (f.kind !== 'workflows' || wfs.length > 1) Object.assign(spec, workflowFields(wfs));
  if (f.terminal) spec.terminal = f.terminal;
  if (f.chart) spec.chart = f.chart as TileSpec['chart'];
  const comparable = f.kind === 'total' || f.kind === 'terminals';
  if (comparable && f.compare) spec.compare = 'previousPeriod';
  const limit = f.limit || defaultLimit(f.kind);
  const text = f.text?.trim();
  if (text && (f.kind === 'timeline' || f.kind === 'attribute')) spec.text = text;
  const containing = text && spec.text ? ` containing “${text}”` : '';
  switch (f.kind) {
    case 'total':
      spec.title = named('Events', wfs) + where;
      break;
    case 'timeline': {
      const by = formSplit(f);
      spec.title =
        (by === 'none'
          ? named('Events over time', wfs)
          : `Events per ${SPLIT_NAMES[by]} · ${scope}`) +
        where +
        containing;
      if (by !== 'none') {
        spec.by = by;
        spec.limit = limit;
      }
      break;
    }
    case 'terminals':
      spec.title = `Top sources · ${scope}`;
      spec.limit = limit;
      break;
    case 'categories':
      spec.category = f.category;
      spec.limit = limit;
      spec.title = `Top ${f.category} · ${scope}`;
      break;
    case 'categoryTrend':
      // fbmcp-c takes no limit for it: the tile shows the top values it returns.
      spec.category = f.category;
      spec.title = `${f.category} per day · ${scope}`;
      break;
    case 'attribute':
      spec.attr = f.attr;
      spec.agg = f.agg;
      spec.title = `${f.agg} ${f.attr} · ${scope}${where}${containing}`;
      break;
    case 'ruleOutcomes':
      spec.rule = f.rule;
      spec.title = `${f.rule} outcomes${where}`;
      break;
    case 'ruleDurations':
      spec.rule = f.rule;
      spec.title = `${f.rule} duration${where}`;
      break;
    case 'measures': {
      const grid = !!f.dimension2 && !!f.dimension && !!f.measure;
      const top = !grid && !!f.top && !!f.dimension && !!f.measure ? f.top : 0;
      // A grid or a linked workflow's groups are over subjects: avg, median, min, max or n.
      const linked = (!!f.dimensionWorkflow && !!f.dimension) || grid;
      const agg = f.measure ? f.measureAgg || 'avg' : undefined;
      // Over a linked workflow's subjects there is no sum or percentile: avg, median, min, max or n.
      const kept =
        linked && agg && !['avg', 'median', 'min', 'max', 'n'].includes(agg) ? 'avg' : agg;
      if (f.measure) spec.measure = f.measure;
      if (f.dimension) spec.dimension = f.dimension;
      if (f.dimensionWorkflow && f.dimension) spec.dimensionWorkflow = f.dimensionWorkflow;
      if (grid) {
        spec.dimension2 = f.dimension2;
        if (f.dimension2Workflow) spec.dimension2Workflow = f.dimension2Workflow;
      }
      if (kept && !top) spec.agg = kept as TileSpec['agg'];
      if (top) spec.top = top;
      spec.limit = limit;
      const what =
        kept === 'n' && linked
          ? 'Subjects'
          : measureWhat({ measure: f.measure, agg: kept as TileSpec['agg'] });
      spec.title = top
        ? `Top ${top} by ${f.measure}, by ${f.dimension} · ${scope}`
        : `${what}${f.dimension ? ` by ${f.dimension}` : ''}${grid ? ` and ${f.dimension2}` : ''} · ${scope}`;
      break;
    }
    case 'workflows':
      spec.title = (wfs.length > 1 ? `Workflows · ${scope}` : 'All workflows') + where;
      spec.limit = limit;
      break;
  }
  return spec;
}

/** The form a tile's spec fills, to change the tile ("Edit tile"). */
export function specToForm(spec: TileSpec): TileForm {
  const fixed = !spec.range && !!spec.from && !!spec.to;
  const days = fixed ? customDays(spec.from ?? undefined, spec.to ?? undefined) : null;
  const limit = Number(spec.limit ?? 0) || 0;
  return {
    kind: spec.kind,
    workflow: spec.workflow ?? '',
    ...(spec.workflows?.length ? { workflows: [...spec.workflows] } : {}),
    terminal: spec.terminal ?? '',
    rule: spec.rule ?? '',
    category: spec.category ?? '',
    attr: spec.attr ?? '',
    agg: spec.agg === 'min' || spec.agg === 'max' || spec.agg === 'last' ? spec.agg : 'avg',
    range: fixed
      ? CUSTOM_RANGE
      : (spec.range ?? (spec.kind === 'measures' ? EVERY_ROW_RANGE : 'last_7d')),
    ...(days ? { from: days.from, to: days.to } : {}),
    compare: spec.compare === 'previousPeriod',
    chart: spec.chart ?? '',
    note: spec.note ?? undefined,
    by: spec.kind === 'timeline' ? (spec.by ?? 'none') : '',
    limit: limit === defaultLimit(spec.kind) ? 0 : limit,
    text: spec.text ?? '',
    ...(spec.kind === 'measures'
      ? {
          measure: spec.measure ?? '',
          dimension: spec.dimension ?? '',
          dimensionWorkflow: spec.dimensionWorkflow ?? '',
          measureAgg: spec.agg ?? '',
          dimension2: spec.dimension2 ?? '',
          dimension2Workflow: spec.dimension2Workflow ?? '',
          top: Number(spec.top ?? 0) || 0,
        }
      : {}),
  };
}

/** Whether a kind's form offers the workflow picker (a set) rather than one workflow. */
export function takesWorkflowSet(kind: TileKind): boolean {
  return !oneWorkflowOnly(kind) && kind !== 'agents' && kind !== 'note';
}

/** What the form's workflow picker shows as picked: one, the set, or none for all. */
export function formPicked(f: Pick<TileForm, 'workflow' | 'workflows'>): string[] {
  return f.workflow ? [f.workflow] : [...(f.workflows ?? [])];
}

/** The form fields for the picker's choice: `workflow` for one, `workflows` for a set, neither for all. */
export function pickedFields(list: readonly string[]): Pick<TileForm, 'workflow' | 'workflows'> {
  if (list.length === 1) return { workflow: list[0], workflows: undefined };
  return { workflow: '', workflows: list.length ? [...list] : undefined };
}

/** The form's workflows as a list: a set only where the kind takes one. */
function formWorkflows(f: Pick<TileForm, 'kind' | 'workflow' | 'workflows'>): string[] {
  if (f.workflow) return [f.workflow];
  return f.workflows && f.workflows.length > 1 && !oneWorkflowOnly(f.kind) ? [...f.workflows] : [];
}

/** A status or note tile: no range, terminal or chart; attention and runs may name workflows. */
function statusSpec(f: TileForm): TileSpec {
  const wfs = f.kind === 'attention' || f.kind === 'runs' ? formWorkflows(f) : [];
  const wf = workflowFields(wfs);
  const scope = wfs.length ? ` · ${workflowsText(wfs)}` : '';
  switch (f.kind) {
    case 'attention':
      return {
        kind: 'attention',
        title: `Needs attention${scope}`,
        ...wf,
      };
    case 'runs':
      return { kind: 'runs', title: `Newest runs${scope}`, ...wf };
    case 'agents':
      return { kind: 'agents', title: 'Agents' };
    default:
      return { kind: 'note', title: 'Note', note: (f.note ?? '').trim() };
  }
}

/**
 * The dashboard's filter bar (`range`, `from`, `to`, `wf`, `t` in the URL). Unset fields leave the tiles as they are.
 * The time is a range name, or a fixed `from`–`to` (ISO) when `range` is unset.
 */
export interface DashboardFilters {
  range?: string;
  from?: string;
  to?: string;
  /** One workflow or a set; empty or unset: each tile's own. Saved as `workflow` or `workflows` (`savedFilters`). */
  workflows?: readonly string[];
  terminal?: string;
}

/** The filter bar from a dashboard's saved filters, which name one workflow or a set. */
export function filtersFromSaved(
  saved:
    | {
        range?: string | null;
        from?: string | null;
        to?: string | null;
        workflow?: string | null;
        workflows?: readonly string[] | null;
        terminal?: string | null;
      }
    | null
    | undefined,
): DashboardFilters {
  const wfs = specWorkflows({ workflow: saved?.workflow, workflows: saved?.workflows });
  return {
    range: saved?.range || undefined,
    from: saved?.from || undefined,
    to: saved?.to || undefined,
    ...(wfs.length ? { workflows: wfs } : {}),
    terminal: saved?.terminal || undefined,
  };
}

/** The filter bar as fbmcp-c saves it: one workflow as `workflow`, a set as `workflows`. */
export function savedFilters(f: DashboardFilters) {
  const wf = workflowFields(f.workflows ?? []);
  return {
    range: f.range ?? null,
    from: f.from ?? null,
    to: f.to ?? null,
    workflow: wf.workflow ?? null,
    workflows: wf.workflows ?? null,
    terminal: f.terminal ?? null,
  };
}

/** A tile as the filter bar shows it, and what it keeps of its own (the lock's reasons). */
export interface FilteredSpec {
  spec: TileSpec;
  kept: string[];
}

/**
 * Applies the filter bar to a tile. A tile follows it unless it has its own: a fixed from–to keeps its time, a tile
 * of another workflow keeps its workflow (a rule or category belongs to one workflow), and a tile of another
 * terminal keeps its terminal. "Top sources" ignores the terminal filter, since one terminal is not a ranking;
 * so do category tiles, which fbmcp-c reads without a terminal.
 */
export function applyFilters(spec: TileSpec, f: DashboardFilters): FilteredSpec {
  const out: TileSpec = { ...spec };
  const kept: string[] = [];
  // Status tiles have no time or terminal; attention and runs may follow the workflow.
  const status = isStatus(spec.kind);
  const fixed = !f.range && !!f.from && !!f.to;
  // A measure tile without a range reads every row: records and rows without a time would vanish under a range.
  const everyRow =
    (spec.kind === 'measures' || spec.kind === 'measureSpread') &&
    !spec.range &&
    !spec.from &&
    !spec.to;
  if ((f.range || fixed) && !status) {
    if (everyRow) kept.push('every row');
    else if (spec.from || spec.to) kept.push('its own time');
    else if (f.range) out.range = f.range;
    else {
      delete out.range;
      out.from = f.from;
      out.to = f.to;
    }
  }
  const fw = f.workflows ?? [];
  const own = specWorkflows(spec);
  if (
    fw.length &&
    !sameWorkflows(own, fw) &&
    spec.kind !== 'agents' &&
    spec.kind !== 'note' &&
    // The heatmap takes a set; one workflow would leave it one row.
    (spec.kind !== 'workflows' || fw.length > 1)
  ) {
    if (own.length) {
      kept.push(
        own.length === 1
          ? `its own workflow, ${own[0]}`
          : `its own workflows, ${workflowsText(own)}`,
      );
    } else {
      delete out.workflow;
      delete out.workflows;
      // Shown only, never saved: a category or number tile of all workflows reads the set together, as Explore does.
      Object.assign(out, workflowFields(fw));
      if (out.by === 'workflow' && fw.length === 1) {
        delete out.by;
        delete out.limit;
      }
    }
  }
  const noTerminal =
    status ||
    spec.kind === 'terminals' ||
    spec.kind === 'categories' ||
    spec.kind === 'categoryTrend' ||
    spec.kind === 'measures' ||
    spec.kind === 'measureSpread';
  if (f.terminal && spec.terminal !== f.terminal && !noTerminal) {
    if (spec.terminal) kept.push(`its own source, ${spec.terminal}`);
    else out.terminal = f.terminal;
  }
  return { spec: out, kept };
}

/** Whether a filter bar sets anything. */
export function hasFilters(f: DashboardFilters): boolean {
  return !!(f.range || (f.from && f.to) || f.workflows?.length || f.terminal);
}
