// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The bridge between dashboards and Explore, both ways (docs/features/dashboards.md):
// a tile opens Explore at the same scope, and a view in Explore becomes a tile ("Pin").

import { RuleDto, TileKind, TileSpec } from '../api/generated/models';
import { iso, isStatus, resolveRange } from './tile-data';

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
  if (spec.kind === 'runs') return { path: ['/runs'], query: {} };
  if (spec.kind === 'agents') return { path: ['/settings/agents'], query: {} };
  const q: Record<string, string> = {};
  if (spec.workflow) q['wf'] = spec.workflow;
  if (spec.terminal) q['t'] = spec.terminal;
  const preset = spec.range ? PRESET_OF[spec.range.trim().toLowerCase()] : undefined;
  if (preset !== undefined) {
    if (preset) q['range'] = preset;
  } else {
    const r = resolveRange(spec, now);
    q['from'] = iso(r.from);
    q['to'] = iso(r.to);
  }
  switch (spec.kind) {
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
      // The text a tile searches for only narrows the log lines in Explore.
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
 * The tiles the current Explore view can become. A tile holds one workflow or all of them, so a view of a few
 * workflows pins all of them, and the label says so.
 */
export function pinOptions(s: ExploreState): PinOption[] {
  const one = s.workflows.length === 1 ? s.workflows[0] : undefined;
  const scope = one ?? 'all workflows';
  const where = s.terminal ? ` on ${s.terminal}` : '';
  const base: Omit<TileSpec, 'kind' | 'title'> = {
    ...(one ? { workflow: one } : {}),
    ...(s.terminal ? { terminal: s.terminal } : {}),
    ...rangeOf(s),
  };
  const spec = (kind: TileKind, title: string, extra: Partial<TileSpec> = {}): TileSpec => ({
    kind,
    title,
    ...base,
    ...extra,
  });
  if (s.view === 'flows') {
    if (!s.rule) return [];
    const ruleBase = { workflow: s.rule.workflow, rule: s.rule.name };
    return [
      {
        label: 'Outcomes over time',
        spec: spec('ruleOutcomes', `${s.rule.name} outcomes${where}`, ruleBase),
      },
      {
        label: 'Duration over time',
        spec: spec('ruleDurations', `${s.rule.name} duration${where}`, ruleBase),
      },
    ];
  }
  const options: PinOption[] = [
    {
      label: 'Events, with the change on the period before',
      spec: spec('total', named('Events', one) + where, { compare: 'previousPeriod' }),
    },
    {
      label: 'Events over time',
      spec: spec(
        'timeline',
        named('Events over time', one) + where,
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
    options.push(
      {
        label: `${s.category} values, ranked`,
        spec: spec('categories', `Top ${s.category} · ${scope}`, {
          category: s.category,
          limit: 10,
        }),
      },
      {
        label: `${s.category} values per day`,
        spec: spec('categoryTrend', `${s.category} per day · ${scope}`, {
          category: s.category,
          limit: 8,
        }),
      },
    );
  }
  return options;
}

/** A tile's range for Explore's: a preset becomes `last_…`, a zoomed range stays fixed. */
function rangeOf(s: ExploreState): Pick<TileSpec, 'range' | 'from' | 'to'> {
  if (s.from !== undefined && s.to !== undefined) return { from: iso(s.from), to: iso(s.to) };
  return { range: RANGE_OF[s.preset] ?? 'last_30d' };
}

/** "api-errors events over time", or "Events over time · all workflows". */
const named = (what: string, workflow: string | undefined) =>
  workflow ? `${workflow} ${what.toLowerCase()}` : `${what} · all workflows`;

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
      // One tile for any number of workflows, not two per workflow (docs/plans/data-viz-simplification.md, D7).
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

/** The kinds of tile "Add tile" offers, in plain words. */
export const TILE_KINDS: { kind: TileKind; label: string; needs?: 'rule' | 'category' | 'attr' }[] =
  [
    { kind: 'total', label: 'Events: one number' },
    { kind: 'timeline', label: 'Events over time' },
    { kind: 'terminals', label: 'Top sources' },
    { kind: 'categories', label: 'Category values, ranked', needs: 'category' },
    { kind: 'categoryTrend', label: 'Category values per day', needs: 'category' },
    { kind: 'attribute', label: 'A number from the log lines, over time', needs: 'attr' },
    { kind: 'ruleOutcomes', label: 'Flow outcomes over time', needs: 'rule' },
    { kind: 'ruleDurations', label: 'Flow duration over time', needs: 'rule' },
    { kind: 'workflows', label: 'Every workflow against its usual' },
    { kind: 'attention', label: 'What needs attention' },
    { kind: 'runs', label: 'Newest runs' },
    { kind: 'agents', label: 'Agents, online or not' },
    { kind: 'note', label: 'A text note' },
  ];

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
  /** With `range` set to `custom`: the first and the last UTC day, both included, as `YYYY-MM-DD`. */
  from?: string;
  to?: string;
}

/** Whether the form names everything its kind needs (a workflow for rules, categories and numbers). */
export function formReady(f: TileForm): boolean {
  if (f.kind === 'note') return !!f.note?.trim();
  if (f.range === CUSTOM_RANGE && !isStatus(f.kind) && !customRange(f.from, f.to)) return false;
  const needs = TILE_KINDS.find((k) => k.kind === f.kind)?.needs;
  if (!needs) return true;
  if (!f.workflow) return false;
  return needs === 'rule' ? !!f.rule : needs === 'category' ? !!f.category : !!f.attr;
}

/** The tile spec the form describes, with a title made from it. */
export function formSpec(f: TileForm): TileSpec {
  if (isStatus(f.kind)) return statusSpec(f);
  const wf = f.workflow || undefined;
  const scope = wf ?? 'all workflows';
  const where = f.terminal ? ` on ${f.terminal}` : '';
  const spec: TileSpec = { kind: f.kind, title: '', range: f.range };
  if (f.range === CUSTOM_RANGE) {
    // A fixed from–to, like a zoomed range pinned from Explore: it reaches data of any age.
    delete spec.range;
    Object.assign(spec, customRange(f.from, f.to));
  }
  // A workflows tile shows every workflow.
  if (wf && f.kind !== 'workflows') spec.workflow = wf;
  if (f.terminal) spec.terminal = f.terminal;
  if (f.chart) spec.chart = f.chart as TileSpec['chart'];
  const comparable = f.kind === 'total' || f.kind === 'terminals';
  if (comparable && f.compare) spec.compare = 'previousPeriod';
  switch (f.kind) {
    case 'total':
      spec.title = named('Events', wf) + where;
      break;
    case 'timeline':
      spec.title = named('Events over time', wf) + where;
      if (!wf) {
        spec.by = 'workflow';
        spec.limit = 8;
      }
      break;
    case 'terminals':
      spec.title = `Top sources · ${scope}`;
      spec.limit = 10;
      break;
    case 'categories':
      spec.category = f.category;
      spec.limit = 10;
      spec.title = `Top ${f.category} · ${scope}`;
      break;
    case 'categoryTrend':
      spec.category = f.category;
      spec.limit = 8;
      spec.title = `${f.category} per day · ${scope}`;
      break;
    case 'attribute':
      spec.attr = f.attr;
      spec.agg = f.agg;
      spec.title = `${f.agg} ${f.attr} · ${scope}${where}`;
      break;
    case 'ruleOutcomes':
      spec.rule = f.rule;
      spec.title = `${f.rule} outcomes${where}`;
      break;
    case 'ruleDurations':
      spec.rule = f.rule;
      spec.title = `${f.rule} duration${where}`;
      break;
    case 'workflows':
      spec.title = `All workflows${where}`;
      spec.limit = 10;
      break;
  }
  return spec;
}

/** A status or note tile: no range, terminal or chart; attention and runs may name a workflow. */
function statusSpec(f: TileForm): TileSpec {
  const wf = f.kind === 'attention' || f.kind === 'runs' ? f.workflow || undefined : undefined;
  const scope = wf ? ` · ${wf}` : '';
  switch (f.kind) {
    case 'attention':
      return {
        kind: 'attention',
        title: `Needs attention${scope}`,
        ...(wf ? { workflow: wf } : {}),
      };
    case 'runs':
      return { kind: 'runs', title: `Newest runs${scope}`, ...(wf ? { workflow: wf } : {}) };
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
  workflow?: string;
  terminal?: string;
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
  if ((f.range || fixed) && !status) {
    if (spec.from || spec.to) kept.push('its own time');
    else if (f.range) out.range = f.range;
    else {
      delete out.range;
      out.from = f.from;
      out.to = f.to;
    }
  }
  if (
    f.workflow &&
    spec.workflow !== f.workflow &&
    spec.kind !== 'agents' &&
    spec.kind !== 'note' &&
    // It shows every workflow; Explore's heatmap is the same, and a workflow filter would leave one row.
    spec.kind !== 'workflows'
  ) {
    if (spec.workflow) kept.push(`its own workflow, ${spec.workflow}`);
    else {
      out.workflow = f.workflow;
      if (out.by === 'workflow') {
        delete out.by;
        delete out.limit;
      }
    }
  }
  const noTerminal =
    status ||
    spec.kind === 'terminals' ||
    spec.kind === 'categories' ||
    spec.kind === 'categoryTrend';
  if (f.terminal && spec.terminal !== f.terminal && !noTerminal) {
    if (spec.terminal) kept.push(`its own source, ${spec.terminal}`);
    else out.terminal = f.terminal;
  }
  return { spec: out, kept };
}

/** Whether a filter bar sets anything. */
export function hasFilters(f: DashboardFilters): boolean {
  return !!(f.range || (f.from && f.to) || f.workflow || f.terminal);
}
