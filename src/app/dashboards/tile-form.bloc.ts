// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Subject } from 'rxjs';
import { Bloc } from '../core/bloc/bloc';
import { Access } from '../core/access';
import { DataClock } from '../core/data-clock';
import { datasetOf, withRows } from '../core/dataset';
import { AnalyticsRepository } from '../data/analytics.repository';
import type { DashboardTile, TileKind } from '../data/dashboard-types';
import { RecordsRepository } from '../data/records.repository';
import { RulesRepository } from '../data/rules.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { dimensionOptions, measureOptions } from '../graphs/measures';
import { newestDataEnd } from '../graphs/view';
import { DashboardStore } from './dashboard-store';
import {
  CUSTOM_RANGE,
  customDays,
  customDaysLabel,
  customRange,
  defaultLimit,
  EVERY_ROW_RANGE,
  measureAggChoices,
  formLimited,
  formReady,
  formSpec,
  formPicked,
  formSplit,
  newTileId,
  olderData,
  pickedFields,
  specToForm,
  splitChoices,
  TILE_GROUPS,
  TILE_KINDS,
  TileForm,
  takesWorkflowSet,
} from './spec';
import { chartsOfSpec, defaultWidth, isStatus, resolveRange } from './tile-data';

const DAY = 86_400_000;

/** The values a grid or a linked workflow's groups can take: over subjects. */
const JOIN_AGGS = ['avg', 'median', 'min', 'max', 'n'];

const NEW_TILE: TileForm = {
  kind: 'total',
  workflow: '',
  terminal: '',
  rule: '',
  category: '',
  attr: '',
  agg: 'avg',
  range: 'last_7d',
  compare: true,
  chart: '',
};

export interface TileFormState {
  /** The tile being changed; null adds a new one. */
  tile: DashboardTile | null;
  form: TileForm;
  /** The user's own title; empty uses the one made from the choices. */
  title: string;
  busy: boolean;
  error: string | null;
}

export type TileFormEvent =
  | { type: 'opened'; tile: DashboardTile | null }
  | { type: 'titleTyped'; title: string }
  | { type: 'workflowsPicked'; workflows: string[] }
  | { type: 'fieldSet'; key: keyof TileForm; value: unknown }
  /** A rule belongs to one workflow, but the user picks only the rule. */
  | { type: 'rulePicked'; workflow: string; rule: string }
  | { type: 'kindSet'; kind: TileKind }
  | { type: 'rangePicked'; range: string; at: number }
  /** Two UTC days, both included, as the tile's time. */
  | { type: 'daysUsed'; from: string; to: string }
  | { type: 'dimensionWorkflowSet'; workflow: string }
  | { type: 'dimension2WorkflowSet'; workflow: string }
  | { type: 'addPressed' }
  | { type: 'checkEnded'; error: string | null };

/** The form with one choice changed, and the choices that no longer fit it started over. */
function applyField(form: TileForm, key: keyof TileForm, value: unknown): TileForm {
  const next = { ...form, [key]: value } as TileForm;
  // A rule, category or number belongs to one workflow; the single select replaces a set.
  if (key === 'workflow')
    Object.assign(next, { workflows: undefined, rule: '', category: '', attr: '' });
  // Each kind has its own default "how many".
  if (key === 'kind') Object.assign(next, { limit: 0 });
  // A workflow has its own fields; the chart choices depend on the value taken.
  if (key === 'workflow')
    Object.assign(next, {
      measure: '',
      dimension: '',
      dimensionWorkflow: '',
      dimension2: '',
      dimension2Workflow: '',
      chart: '',
    });
  if (key === 'measure' || key === 'measureAgg' || key === 'dimension2' || key === 'top')
    next.chart = '';
  // A grid and a top group are different views of the groups: one at a time.
  if (key === 'dimension2' && value) next.top = 0;
  // The grid's sum or percentile is not offered: it becomes the average.
  if (key === 'dimension2' && value && !JOIN_AGGS.includes(next.measureAgg ?? 'avg'))
    next.measureAgg = 'avg';
  // The second factor needs a first one; changing the first starts the second over.
  if (key === 'dimension') Object.assign(next, { dimension2: '', dimension2Workflow: '' });
  return next;
}

@Injectable()
export class TileFormBloc extends Bloc<TileFormEvent, TileFormState> {
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly analyticsRepo = inject(AnalyticsRepository);
  private readonly rulesRepo = inject(RulesRepository);
  private readonly records = inject(RecordsRepository);
  private readonly access = inject(Access);
  private readonly dashboards = inject(DashboardStore);
  private readonly clock = inject(DataClock);

  /** The checked tile, ready to add (or, when editing, to put in place of the old one, with its id). */
  readonly added = new Subject<DashboardTile>();

  readonly form = computed(() => this.state().form);
  readonly title = computed(() => this.state().title);
  readonly busy = computed(() => this.state().busy);
  readonly error = computed(() => this.state().error);

  readonly editing = computed(() => !!this.state().tile);
  readonly heading = computed(() => (this.editing() ? 'Edit tile' : 'Add a tile'));
  /** What a tile may show. Runs and agents only for those who may see them. */
  readonly groups = computed(() =>
    this.access.may('operations.read')
      ? TILE_GROUPS
      : TILE_GROUPS.map((g) => ({
          ...g,
          kinds: g.kinds.filter((k) => k.kind !== 'runs' && k.kind !== 'agents'),
        })).filter((g) => g.kinds.length > 0),
  );
  readonly kindHint = computed(
    () => TILE_KINDS.find((k) => k.kind === this.form().kind)?.hint ?? '',
  );
  readonly splits = computed(() => splitChoices(this.form().workflow));
  readonly split = computed(() => formSplit(this.form()));
  readonly limited = computed(() => formLimited(this.form()));
  readonly shownLimit = computed(() => this.form().limit || defaultLimit(this.form().kind));
  readonly limitLabel = computed(() => {
    switch (this.form().kind) {
      case 'terminals':
        return 'How many sources';
      case 'categories':
        return 'How many values';
      case 'workflows':
        return 'How many workflows';
      case 'measures':
        return 'How many groups';
      default:
        return 'At most lines';
    }
  });
  /** The picked days as text, so the closed select says which range it is. */
  readonly customLabel = computed(() => customDaysLabel(this.form().from, this.form().to));

  readonly needs = computed(() => TILE_KINDS.find((k) => k.kind === this.form().kind)?.needs);
  readonly ready = computed(() => formReady(this.form()));
  /** Status tiles (attention, runs, agents, note) have no time, terminal or chart. */
  readonly status = computed(() => isStatus(this.form().kind));
  /** Agents and notes belong to no workflow. */
  readonly hasWorkflow = computed(() => !['agents', 'note'].includes(this.form().kind));
  /** Kinds whose numbers add up across workflows take a set; a rule, category or number takes one. */
  readonly takesSet = computed(() => takesWorkflowSet(this.form().kind));
  readonly picked = computed(() => formPicked(this.form()));
  /** The workflows with rows: a workflow that only runs rules has nothing to pick but its rules. */
  readonly rowWorkflows = computed(() => withRows(this.workflows.value() ?? []));
  readonly workflowIds = computed(() => this.rowWorkflows().map((w) => w.id));
  readonly comparable = computed(
    () => this.form().kind === 'total' || this.form().kind === 'terminals',
  );
  readonly charts = computed(() => chartsOfSpec(this.spec()));
  readonly spec = computed(() => formSpec(this.form()));
  readonly missing = computed(() => {
    if (this.form().kind === 'note') return 'Write the note';
    if (this.needs() === 'rule') return 'Pick a rule';
    if (!this.form().workflow) return 'Pick a workflow';
    if (this.needs() === 'measure') return 'Pick a value and a group';
    const n = this.needs();
    return n === 'rule' ? 'Pick a rule' : n === 'category' ? 'Pick a category' : 'Pick a number';
  });
  readonly preview = computed<DashboardTile | null>(() => {
    if (!this.ready()) return null;
    const spec = { ...this.spec(), title: this.title().trim() || this.spec().title };
    return { id: 'preview', spec, width: defaultWidth(spec) };
  });
  /** Redraws the preview when the data it asks for changes, not when only the title does. */
  readonly key = computed(() => JSON.stringify({ ...this.spec(), title: '' }));

  readonly workflows = resource({ loader: () => this.workflowsRepo.workflows() });
  private readonly datasetOfPicked = computed(() =>
    datasetOf(this.workflows.value()?.find((w) => w.id === this.form().workflow)),
  );
  /** The picked workflow's measure fields. */
  readonly measureChoices = computed(() => measureOptions(this.datasetOfPicked()));
  readonly subjectField = computed(() => this.datasetOfPicked().subject?.field ?? '');
  readonly subjectLabel = computed(() => this.datasetOfPicked().subject?.label ?? 'subject');
  /** Other workflows whose rows are about the same subjects (the same subject field): they can give the group. */
  readonly linkedWorkflows = computed(() => {
    const field = this.subjectField();
    if (!field || !this.form().workflow) return [] as string[];
    return (this.workflows.value() ?? [])
      .filter((w) => w.id !== this.form().workflow && datasetOf(w).subject?.field === field)
      .map((w) => w.id)
      .sort();
  });
  /** The fields to group by: this workflow's (with "All rows" and its source), or the linked workflow's dimensions. */
  readonly dimensionChoices = computed(() => {
    const other = this.form().dimensionWorkflow;
    if (!other) {
      const own = this.datasetOfPicked();
      return dimensionOptions(own, own.sourceLabel ?? 'Source');
    }
    const d = datasetOf(this.workflows.value()?.find((w) => w.id === other));
    return [
      { value: '', label: 'Pick a field' },
      ...dimensionOptions(d, d.sourceLabel ?? 'Source').filter(
        (o) => o.value && o.value !== '@source' && o.value !== d.subject?.field,
      ),
    ];
  });
  /** The fields for the grid's columns: the picked workflow's dimensions, or the linked workflow's. */
  readonly dimension2Choices = computed(() => {
    const f = this.form();
    const other = f.dimension2Workflow;
    const d = datasetOf(this.workflows.value()?.find((w) => w.id === (other || f.workflow)));
    return [
      { value: '', label: 'Nothing: one factor' },
      ...dimensionOptions(d, d.sourceLabel ?? 'Source')
        .filter((o) => o.value && o.value !== '@source')
        // The first factor is already the grid's rows.
        .filter(
          (o) =>
            o.value !== f.dimension ||
            (other || f.workflow) !== (f.dimensionWorkflow || f.workflow),
        ),
    ];
  });
  readonly measureAggs = computed(() =>
    measureAggChoices(!!this.form().dimensionWorkflow || !!this.form().dimension2),
  );
  /** The sources (terminals) of the picked workflow, most events first, over the 30 days up to its newest data. */
  readonly sources = resource({
    params: () => ({
      wfs: this.takesSet() ? this.picked() : formPicked({ workflow: this.form().workflow }),
      end: this.newest.value(),
    }),
    loader: async ({ params }) => {
      const end = Math.min(Date.now(), (params.end ?? Infinity) * 1000);
      // One workflow at a time for a set: older fbmcp-c reads `Workflow=a,b` on summaries as one id.
      const rows = await this.analyticsRepo.totalsOf(
        {
          From: new Date(end - 30 * DAY).toISOString(),
          To: new Date(end).toISOString(),
          By: 'terminal',
          PageSize: 1000,
        },
        params.wfs,
      );
      return rows
        .filter((r) => r.terminal)
        .sort((a, b) => Number(b.matched) - Number(a.matched))
        .map((r) => r.terminal!);
    },
  });
  /** Where the newest data of the picked workflow (or of all) ends: old logs can be months old. */
  private readonly newest = resource({
    params: () => ({ wf: this.form().workflow }),
    loader: ({ params }) => newestDataEnd(this.analyticsRepo, params.wf),
  });
  readonly datesOk = computed(() => !!customRange(this.form().from, this.form().to));
  /** When the picked time has no data at all, the days that have some, so old data can be reached. */
  readonly older = computed(() => {
    const end = this.newest.value();
    if (
      end === undefined ||
      this.form().range === CUSTOM_RANGE ||
      this.form().range === EVERY_ROW_RANGE
    )
      return null;
    const from = resolveRange({ range: this.form().range }, this.clock.at()).from;
    return olderData(end, from, 7);
  });
  /** Every rule, by its name: a name that two workflows share also tells which workflow it runs on. */
  readonly rules = resource({
    params: () => (this.needs() === 'rule' ? true : undefined),
    loader: async () => {
      const list = (await this.rulesRepo.rules()).filter(
        (r) => r.inConfig !== false && !r.condition,
      );
      const count = new Map<string, number>();
      for (const r of list) count.set(r.name, (count.get(r.name) ?? 0) + 1);
      return list
        .map((r) => ({
          workflow: r.workflow,
          rule: r.name,
          label: (count.get(r.name) ?? 0) > 1 ? `${r.name} (${r.workflow})` : r.name,
        }))
        .sort((a, b) => a.label.localeCompare(b.label));
    },
  });
  readonly categories = resource({
    params: () =>
      this.needs() === 'category' && this.form().workflow
        ? { wf: this.form().workflow, end: this.newest.value() }
        : undefined,
    loader: async ({ params }) => {
      // The 90 days up to the newest data, so a workflow of old logs still lists its categories.
      const end = Math.min(Date.now(), (params.end ?? Infinity) * 1000);
      // A category keeps every value, so its names are read page by page (up to 5,000 values).
      const names = new Set<string>();
      for (let page = 1; page <= 10; page++) {
        const p = await this.analyticsRepo.categories({
          Workflow: params.wf,
          From: new Date(end - 90 * DAY).toISOString(),
          To: new Date(end).toISOString(),
          Page: page,
          PageSize: 500,
        });
        p.items.forEach((c) => names.add(c.name));
        if (page * 500 >= Number(p.total)) break;
      }
      return [...names].sort();
    },
  });
  readonly attrs = resource({
    params: () => (this.needs() === 'attr' && this.form().workflow) || undefined,
    loader: async ({ params }) => (await this.records.attrs(params)).map((a) => a.attr).sort(),
  });

  constructor() {
    super({ tile: null, form: NEW_TILE, title: '', busy: false, error: null });
  }

  /** A second press while the tile is checked does nothing. */
  override add(event: TileFormEvent): void {
    if (event.type === 'addPressed' && (this.state().busy || !this.preview())) return;
    super.add(event);
  }

  protected reduce(state: TileFormState, event: TileFormEvent): TileFormState {
    const edit = (form: TileForm) => ({ ...state, form, error: null });
    switch (event.type) {
      case 'opened': {
        const { tile } = event;
        if (tile === state.tile) return state;
        if (!tile) return { ...state, tile };
        const form = specToForm(tile.spec);
        // Keep the user's own title; one made from the choices follows them again.
        const title = tile.spec.title !== formSpec(form).title ? tile.spec.title : '';
        return { ...state, tile, form, title };
      }
      case 'titleTyped':
        return { ...state, title: event.title };
      case 'workflowsPicked': {
        const picked = pickedFields(event.workflows);
        return edit({ ...state.form, ...picked, rule: '', category: '', attr: '' });
      }
      case 'fieldSet':
        return edit(applyField(state.form, event.key, event.value));
      case 'rulePicked':
        return edit({
          ...applyField(state.form, 'workflow', event.workflow),
          rule: event.rule,
        });
      case 'kindSet': {
        // The chart names differ per kind, so a picked chart starts over. A measures tile reads every row unless told.
        let form = applyField(applyField(state.form, 'kind', event.kind), 'chart', '');
        const range = form.range;
        if (event.kind === 'measures' && range !== CUSTOM_RANGE) {
          form = applyField(form, 'range', EVERY_ROW_RANGE);
        } else if (event.kind !== 'measures' && range === EVERY_ROW_RANGE) {
          form = applyField(form, 'range', 'last_7d');
        }
        return edit(form);
      }
      case 'rangePicked': {
        let form = state.form;
        if (event.range === CUSTOM_RANGE && !form.from) {
          // Start from the days the form showed, so one changed day is enough.
          const r = resolveRange({ range: form.range }, event.at);
          const days = customDays(
            new Date(r.from * 1000).toISOString(),
            new Date(r.to * 1000).toISOString(),
          );
          form = { ...form, from: days.from, to: days.to };
        }
        return edit(applyField(form, 'range', event.range));
      }
      case 'daysUsed':
        return {
          ...state,
          form: { ...state.form, range: CUSTOM_RANGE, from: event.from, to: event.to },
        };
      case 'dimensionWorkflowSet': {
        // Group by another workflow's field, or this one's: the field and the chart start over.
        const agg = state.form.measureAgg;
        const id = event.workflow;
        return {
          ...state,
          form: {
            ...state.form,
            dimensionWorkflow: id,
            dimension: '',
            dimension2: '',
            dimension2Workflow: '',
            chart: '',
            measureAgg:
              id && !['avg', 'median', 'min', 'max', 'n'].includes(agg ?? '') ? 'avg' : agg,
          },
        };
      }
      case 'dimension2WorkflowSet':
        return {
          ...state,
          form: {
            ...state.form,
            dimension2Workflow: event.workflow,
            dimension2: '',
            chart: '',
          },
        };
      case 'addPressed':
        return { ...state, busy: true, error: null };
      case 'checkEnded':
        return { ...state, busy: false, error: event.error };
    }
  }

  protected override handle(event: TileFormEvent): void {
    if (event.type === 'addPressed') void this.check();
  }

  private async check(): Promise<void> {
    const tile = this.preview()!;
    try {
      const spec = await this.dashboards.check(tile.spec);
      const old = this.state().tile;
      this.add({ type: 'checkEnded', error: null });
      this.added.next(
        old ? { ...old, spec } : { id: newTileId(), spec, width: defaultWidth(spec) },
      );
    } catch {
      const error = 'fbmcp-c did not accept this tile. Check the choices and try again.';
      this.add({ type: 'checkEnded', error });
    }
  }
}
