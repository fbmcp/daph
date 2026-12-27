// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Subject } from 'rxjs';
import type { TileFilterSpec, TileSpec } from '../data/dashboard-types';
import type { QueryFilter, QueryGroupBy, QueryRequest } from '../data/models/analytics';
import type { Workflow } from '../data/models/workflows';
import { formatFieldValue } from '../charts/format';
import { fieldWords, NONE, words } from '../look/words';
import { Bloc } from '../core/bloc/bloc';
import { Dataset, datasetOf, FieldMeta, linkedBy, personalFields } from '../core/dataset';
import type { PinOption } from '../dashboards/spec';
import { rankBarPct } from '../dashboards/tile-measures';
import { AnalyticsRepository } from '../data/analytics.repository';
import { ALL_ROWS, MAX_PAGE } from '../data/pages';
import { RequestCache } from '../data/request-cache';
import {
  aggWords,
  buildQueryRequest,
  decodeQueryFilters,
  deriveInsights,
  dimKeyOf,
  encodeQueryFilters,
  isNarrow,
  parseDimKey,
  toQueryGrid,
  toQueryTimeChart,
} from './query-model';

export const PAGE_SIZE = 50;

export interface WorkbenchDimensionOption {
  id: string;
  field: string;
  workflow?: string;
  label: string;
  isTime?: boolean;
}

export interface WorkbenchMetricOption {
  field: string;
  label: string;
  meta?: FieldMeta;
}

/** What the page gives the workbench, mostly from the URL. */
export interface WorkbenchInputs {
  workflow: string;
  workflows: readonly string[];
  allWorkflows: readonly Workflow[];
  untimed: boolean;
  /** The rows have a time to group by. */
  dated: boolean;
  /** A broad question asks first: there may be millions of rows. */
  careful: boolean;
  fromIso: string | undefined;
  toIso: string | undefined;
  terminal: string | undefined;
  sourceLabel: string;
  initialMetric: string | undefined;
  initialDim: string | undefined;
  initialDim2: string | undefined;
  initialAgg: string | undefined;
  initialFilters: string | undefined;
}

/** What the user picked here; null means "as the inputs say". */
interface Picks {
  metric: string | null;
  agg: string | null;
  dim1: string | null;
  dim2: string | null;
  filters: QueryFilter[] | null;
  draftField: string | null;
}

export interface WorkbenchState extends WorkbenchInputs, Picks {
  draftOp: string;
  draftValue: string;
  draftMin: string;
  draftMax: string;
  addingFilter: boolean;
  page: number;
  vizMode: 'auto' | 'table';
  /** The user asked a broad question to run all the same. */
  anyway: boolean;
}

export type WorkbenchEvent =
  | ({ type: 'inputsChanged' } & WorkbenchInputs)
  | { type: 'metricPicked'; field: string }
  | { type: 'aggPicked'; agg: string }
  | { type: 'dim1Picked'; dim: string }
  | { type: 'dim2Picked'; dim: string }
  | { type: 'vizModeSet'; mode: WorkbenchState['vizMode'] }
  | { type: 'filterFormToggled'; open: boolean }
  | {
      type: 'draftChanged';
      field: 'draftField' | 'draftOp' | 'draftValue' | 'draftMin' | 'draftMax';
      value: string;
    }
  | { type: 'draftApplied' }
  | { type: 'valueDrilled'; value: string | null }
  | { type: 'filterRemoved'; index: number }
  | { type: 'filtersCleared' }
  | { type: 'askedAnyway' }
  | { type: 'pageSet'; page: number };

const INITIAL: WorkbenchState = {
  workflow: '',
  workflows: [],
  allWorkflows: [],
  untimed: false,
  dated: true,
  careful: false,
  fromIso: undefined,
  toIso: undefined,
  terminal: undefined,
  sourceLabel: 'Source',
  initialMetric: undefined,
  initialDim: undefined,
  initialDim2: undefined,
  initialAgg: undefined,
  initialFilters: undefined,
  metric: null,
  agg: null,
  dim1: null,
  dim2: null,
  filters: null,
  draftField: null,
  draftOp: 'eq',
  draftValue: '',
  draftMin: '',
  draftMax: '',
  addingFilter: false,
  page: 1,
  vizMode: 'auto',
  anyway: false,
};

const datasetFor = (workflow: string, all: readonly Workflow[]): Dataset =>
  datasetOf(all.find((w) => w.id === workflow));

function metricsOf(ds: Dataset): WorkbenchMetricOption[] {
  const personal = personalFields([ds]);
  const out: WorkbenchMetricOption[] = [
    { field: '', label: `Number of ${ds.labels?.many ?? 'records'}` },
  ];
  for (const [field, role] of Object.entries(ds.fields)) {
    if (role !== 'measure' || personal.has(field)) continue;
    out.push({ field, label: fieldWords(field, ds.fieldMeta), meta: ds.fieldMeta[field] });
  }
  return out;
}

function dimensionsOf(
  s: Pick<WorkbenchInputs, 'workflow' | 'allWorkflows' | 'dated' | 'sourceLabel'>,
): WorkbenchDimensionOption[] {
  const ds = datasetFor(s.workflow, s.allWorkflows);
  const personal = personalFields([ds]);
  const out: WorkbenchDimensionOption[] = [];
  if (s.dated) out.push({ id: '@time', field: '@time', label: 'Time', isTime: true });
  out.push({ id: '@source', field: '@source', label: s.sourceLabel });
  for (const [field, role] of Object.entries(ds.fields)) {
    if ((role === 'dimension' || role === 'id') && !personal.has(field)) {
      out.push({ id: field, field, label: fieldWords(field, ds.fieldMeta) });
    }
  }
  const subject = ds.subject?.field;
  if (subject) {
    for (const peer of linkedBy(s.allWorkflows, subject)) {
      if (peer.id === s.workflow) continue;
      const peerDs = datasetFor(peer.id, s.allWorkflows);
      const peerPersonal = personalFields([peerDs]);
      for (const [field, role] of Object.entries(peerDs.fields)) {
        if (role === 'dimension' && !peerPersonal.has(field)) {
          out.push({
            id: dimKeyOf(field, peer.id),
            field,
            workflow: peer.id,
            label: `${fieldWords(field, peerDs.fieldMeta)} (${words(peer.id)})`,
          });
        }
      }
    }
  }
  return out;
}

function filterableOf(ds: Dataset, sourceLabel: string): { id: string; label: string }[] {
  const personal = personalFields([ds]);
  const out = [{ id: '@source', label: sourceLabel }];
  for (const [field, role] of Object.entries(ds.fields)) {
    if (role !== 'personal' && !personal.has(field)) {
      out.push({ id: field, label: fieldWords(field, ds.fieldMeta) });
    }
  }
  return out;
}

const defaultAgg = (ds: Dataset, metric: string) =>
  metric ? (ds.fieldMeta[metric]?.defaultAgg ?? 'avg') : 'count';

// What is shown: the user's pick, else what the inputs say, else the first sensible option.
const metricOf = (s: WorkbenchState) =>
  s.metric ?? s.initialMetric ?? metricsOf(datasetFor(s.workflow, s.allWorkflows))[1]?.field ?? '';
const aggOf = (s: WorkbenchState) =>
  s.agg ?? (s.initialAgg || defaultAgg(datasetFor(s.workflow, s.allWorkflows), metricOf(s)));
// By time when there is one, else by the first field: which file a row came from says the least.
const firstDim = (s: WorkbenchState) => {
  const all = dimensionsOf(s);
  return (all.find((d) => d.id !== '@source') ?? all[0])?.id ?? '';
};
const dim1Of = (s: WorkbenchState) => s.dim1 ?? s.initialDim ?? firstDim(s);
const dim2Of = (s: WorkbenchState) => s.dim2 ?? s.initialDim2 ?? '';
const filtersOf = (s: WorkbenchState) => s.filters ?? decodeQueryFilters(s.initialFilters);
const draftFieldOf = (s: WorkbenchState) =>
  s.draftField ??
  filterableOf(datasetFor(s.workflow, s.allWorkflows), s.sourceLabel)[0]?.id ??
  '@source';

function draftFilter(s: WorkbenchState): QueryFilter | null {
  const raw = draftFieldOf(s);
  const colon = raw.indexOf(':');
  const field = colon > 0 ? raw.slice(colon + 1) : raw;
  const workflow = colon > 0 ? raw.slice(0, colon) : undefined;
  const of = workflow ? { workflow } : {};
  const op = s.draftOp as QueryFilter['op'];
  if (op === 'isNull' || op === 'notNull') return { field, op, ...of };
  if (op === 'range') {
    const min = s.draftMin.trim() ? Number(s.draftMin) : undefined;
    const max = s.draftMax.trim() ? Number(s.draftMax) : undefined;
    if (min === undefined && max === undefined) return null;
    return { field, op, min: min ?? null, max: max ?? null, ...of };
  }
  const value = s.draftValue.trim();
  return value ? { field, op, value, ...of } : null;
}

/** An input that changed takes the pick made over it back. */
function withInputs(state: WorkbenchState, next: WorkbenchInputs): WorkbenchState {
  const changed = (key: keyof WorkbenchInputs) => state[key] !== next[key];
  const other = changed('workflow');
  const out: WorkbenchState = { ...state, ...next, anyway: state.anyway && !other };
  if (other || changed('initialMetric')) {
    out.metric = null;
    out.agg = null;
  }
  if (changed('initialAgg')) out.agg = null;
  if (other || changed('initialDim')) out.dim1 = null;
  if (other || changed('initialDim2')) out.dim2 = null;
  if (changed('initialFilters')) out.filters = null;
  if (other) out.draftField = null;
  return out;
}

/**
 * The workbench's view model: what is picked, the query it makes, and the answer shaped for the view. The picks that
 * belong in the URL are sent out on `changes`.
 */
@Injectable()
export class QueryWorkbenchBloc extends Bloc<WorkbenchEvent, WorkbenchState> {
  private readonly cache = inject(RequestCache);
  private readonly repo = inject(AnalyticsRepository);

  readonly changes = new Subject<Record<string, string | null>>();

  // Each reads only what the request needs, so typing in the filter form asks for nothing.
  private readonly workflow = computed(() => this.state().workflow);
  private readonly workflows = computed(() => this.state().workflows);
  private readonly allWorkflows = computed(() => this.state().allWorkflows);
  private readonly untimed = computed(() => this.state().untimed);
  private readonly dated = computed(() => this.state().dated);
  private readonly sourceLabel = computed(() => this.state().sourceLabel);
  private readonly fromIso = computed(() => this.state().fromIso);
  private readonly toIso = computed(() => this.state().toIso);
  private readonly terminal = computed(() => this.state().terminal);
  private readonly initialFilters = computed(() => this.state().initialFilters);
  private readonly pickedFilters = computed(() => this.state().filters);

  readonly dataset = computed(() => datasetFor(this.workflow(), this.allWorkflows()));
  readonly metricOptions = computed(() => metricsOf(this.dataset()));
  readonly dimensionOptions = computed(() =>
    dimensionsOf({
      workflow: this.workflow(),
      allWorkflows: this.allWorkflows(),
      dated: this.dated(),
      sourceLabel: this.sourceLabel(),
    }),
  );
  readonly filterableFields = computed(() => filterableOf(this.dataset(), this.sourceLabel()));

  readonly activeMetric = computed(() => metricOf(this.state()));
  readonly activeAgg = computed(() => aggOf(this.state()));
  readonly dim1 = computed(() => dim1Of(this.state()));
  readonly dim2 = computed(() => dim2Of(this.state()));
  private readonly urlFilters = computed(() => decodeQueryFilters(this.initialFilters()));
  readonly filters = computed(() => this.pickedFilters() ?? this.urlFilters());
  readonly page = computed(() => this.state().page);
  readonly secondaryDimensions = computed(() =>
    this.dimensionOptions().filter((d) => d.id !== this.dim1()),
  );

  /** A line over time has all its points; split by a second field it comes in larger pages. */
  readonly pageSize = computed(() => {
    if (this.dim1() !== '@time') return PAGE_SIZE;
    return this.dim2() ? MAX_PAGE : ALL_ROWS;
  });
  private readonly request = computed<QueryRequest>(() =>
    buildQueryRequest({
      workflow: this.workflow(),
      workflows: this.workflows(),
      untimed: this.untimed(),
      fromIso: this.fromIso(),
      toIso: this.toIso(),
      terminal: this.terminal(),
      filters: this.filters(),
      dim1: this.dim1() || undefined,
      dim2: this.dim2() || undefined,
      metricField: this.activeMetric() || undefined,
      agg: this.activeAgg(),
      page: this.page(),
      pageSize: this.pageSize(),
    }),
  );

  /** False while a broad question on log rows waits for the user's word. */
  readonly allowed = computed(
    () =>
      !this.state().careful ||
      this.state().anyway ||
      isNarrow({
        untimed: this.untimed(),
        fromIso: this.fromIso(),
        toIso: this.toIso(),
        source: !!this.terminal() || this.filters().some((f) => f.field === '@source'),
        filters: this.filters().length,
        dim1: this.dim1(),
        dim2: this.dim2(),
      }),
  );

  readonly result = resource({
    // Nothing is asked before the inputs came.
    params: () =>
      this.workflow() && this.allowed()
        ? { v: this.cache.version(), req: this.request() }
        : undefined,
    loader: ({ params }) => this.repo.queryAnalytics(params.req),
  });

  readonly isTimeSeries = computed(
    () => this.result.value()?.groupColumns.length === 1 && this.dim1() === '@time',
  );

  /** What the rows are called: grades, sales, records. */
  readonly many = computed(() => this.dataset().labels?.many ?? 'records');

  readonly primaryMetricLabel = computed(() => {
    const f = this.activeMetric();
    if (!f) return `Number of ${this.many()}`;
    return `${aggWords(this.activeAgg())} ${this.labelOf(f).toLowerCase()}`;
  });

  readonly insights = computed(() =>
    deriveInsights(
      this.result.value(),
      this.dataset().fieldMeta,
      this.activeMetric() || undefined,
      this.activeMetric() ? this.activeAgg() : 'count',
      this.many(),
    ),
  );

  readonly overallFormatted = computed(() => {
    const res = this.result.value();
    if (!res) return '—';
    const col = res.metricColumns[0];
    return this.formatMetricCell(res.overall[col]);
  });

  readonly timeChart = computed(() => {
    const res = this.result.value();
    if (!res) return null;
    return toQueryTimeChart(res, res.metricColumns[0], this.primaryMetricLabel());
  });

  readonly gridData = computed(() => {
    const res = this.result.value();
    if (!res || res.groupColumns.length < 2) return null;
    return toQueryGrid(
      res,
      res.metricColumns[0],
      this.labelOf(res.groupColumns[0]),
      this.labelOf(res.groupColumns[1]),
    );
  });

  readonly rankedRows = computed(() => {
    const res = this.result.value();
    if (!res || res.groupColumns.length !== 1) return [];
    const col = res.metricColumns[0];
    const items = res.rows.map((r) => {
      const rawKey = r.keys[0] ?? null;
      const val = r.values[col] == null ? null : Number(r.values[col]);
      return {
        rawKey,
        key: rawKey ?? '(empty)',
        val,
        count: Number(r.count),
      };
    });
    const maxVal = items.reduce(
      (m, x) => (x.val != null && Math.abs(x.val) > m ? Math.abs(x.val) : m),
      0,
    );
    return items.map((x) => ({
      ...x,
      pct: x.val != null && maxVal > 0 ? rankBarPct(Math.abs(x.val), maxVal) : 0,
      formatted: x.val != null ? this.formatMetricCell(x.val) : '—',
      nText: this.activeMetric() ? `${x.count.toLocaleString()} ${this.many()}` : '',
    }));
  });

  readonly tableLabelVars = computed(() => {
    const res = this.result.value();
    if (!res) return '';
    const g2 = res.groupColumns[1] ? this.labelOf(res.groupColumns[1]) : this.primaryMetricLabel();
    const v = res.groupColumns.length > 1 ? this.primaryMetricLabel() : 'Records';
    return `--label-2: "${g2.replace(/"/g, '')}"; --label-3: "${v.replace(/"/g, '')}"; --label-4: "Records"`;
  });

  readonly pinSpecs = computed<PinOption[]>(() => {
    const wf = this.workflow();
    if (!wf) return [];
    const m = this.activeMetric();
    const agg = m ? this.activeAgg() : 'n';
    const g1 = parseDimKey(this.dim1(), wf);
    const g2 = parseDimKey(this.dim2(), wf);
    const groupBy = [g1, g2].filter((g): g is QueryGroupBy => !!g).map((g) => g.field);
    const filters: TileFilterSpec[] = this.filters().map((f) => ({
      field: f.field,
      op: f.op,
      ...(f.value != null ? { value: f.value } : {}),
      ...(f.values != null ? { values: f.values } : {}),
      ...(f.min != null ? { min: f.min } : {}),
      ...(f.max != null ? { max: f.max } : {}),
      ...(f.workflow ? { workflow: f.workflow } : {}),
    }));
    const spec: TileSpec = {
      kind: 'query',
      title: `${this.primaryMetricLabel()}${g1 ? ' by ' + this.labelOf(g1.field).toLowerCase() : ''}`,
      workflow: wf,
      ...(this.workflows().length > 1
        ? { workflows: [...this.workflows()], workflow: undefined }
        : {}),
      ...(m ? { measure: m } : {}),
      agg: agg === 'count' ? 'n' : (agg as TileSpec['agg']),
      ...(groupBy.length ? { groupBy } : {}),
      ...(filters.length ? { filters } : {}),
      ...(!this.untimed() && this.fromIso() && this.toIso()
        ? { from: this.fromIso(), to: this.toIso() }
        : {}),
      chart: this.isTimeSeries()
        ? 'line'
        : groupBy.length >= 2
          ? 'heatmap'
          : groupBy.length === 1
            ? 'bar'
            : 'table',
    };
    return [{ label: spec.title, spec }];
  });

  constructor() {
    super(INITIAL);
  }

  protected reduce(state: WorkbenchState, event: WorkbenchEvent): WorkbenchState {
    switch (event.type) {
      case 'inputsChanged': {
        const { type: _, ...inputs } = event;
        return withInputs(state, inputs);
      }
      case 'metricPicked': {
        const ds = datasetFor(state.workflow, state.allWorkflows);
        return { ...state, metric: event.field, agg: defaultAgg(ds, event.field), page: 1 };
      }
      case 'aggPicked':
        return { ...state, agg: event.agg, page: 1 };
      case 'dim1Picked':
        return {
          ...state,
          dim1: event.dim,
          dim2: dim2Of(state) === event.dim ? '' : state.dim2,
          page: 1,
        };
      case 'dim2Picked':
        return { ...state, dim2: event.dim, page: 1 };
      case 'vizModeSet':
        return { ...state, vizMode: event.mode };
      case 'filterFormToggled':
        return { ...state, addingFilter: event.open };
      case 'draftChanged':
        return { ...state, [event.field]: event.value };
      case 'draftApplied': {
        const filter = draftFilter(state);
        if (!filter) return state;
        return {
          ...state,
          filters: [...filtersOf(state), filter],
          draftValue: '',
          draftMin: '',
          draftMax: '',
          addingFilter: false,
          page: 1,
        };
      }
      case 'valueDrilled': {
        const dim1 = dim1Of(state);
        const group = parseDimKey(dim1, state.workflow);
        if (!group || group.field === '@time') return state;
        const of = group.workflow ? { workflow: group.workflow } : {};
        const filter: QueryFilter =
          event.value === null
            ? { field: group.field, op: 'isNull', ...of }
            : { field: group.field, op: 'eq', value: event.value, ...of };
        const next =
          dim2Of(state) ||
          dimensionsOf(state).find((d) => d.id !== dim1 && d.field !== '@time')?.id ||
          '';
        const split = next && next !== dim1;
        return {
          ...state,
          filters: [
            ...filtersOf(state).filter(
              (f) => !(f.field === group.field && f.workflow === group.workflow),
            ),
            filter,
          ],
          dim1: split ? next : state.dim1,
          dim2: split ? '' : state.dim2,
          page: 1,
        };
      }
      case 'filterRemoved':
        return {
          ...state,
          filters: filtersOf(state).filter((_, i) => i !== event.index),
          page: 1,
        };
      case 'filtersCleared':
        return { ...state, filters: [], page: 1 };
      case 'askedAnyway':
        return { ...state, anyway: true };
      case 'pageSet':
        return { ...state, page: event.page };
    }
  }

  protected override handle(event: WorkbenchEvent, state: WorkbenchState): void {
    switch (event.type) {
      case 'metricPicked':
        this.changes.next({ m: event.field || NONE, agg: event.field ? aggOf(state) : null });
        break;
      case 'aggPicked':
        this.changes.next({ agg: event.agg });
        break;
      case 'dim1Picked':
        this.changes.next({ dim: event.dim || NONE, dim2: dim2Of(state) || null });
        break;
      case 'dim2Picked':
        this.changes.next({ dim2: event.dim || null });
        break;
      case 'draftApplied':
        // A refused draft leaves the form open and its text in place.
        if (!state.addingFilter) this.sendFilters(state);
        break;
      case 'valueDrilled':
        this.changes.next({
          flt: encodeQueryFilters(filtersOf(state)) ?? null,
          dim: dim1Of(state) || null,
          dim2: null,
        });
        break;
      case 'filterRemoved':
        this.sendFilters(state);
        break;
      case 'filtersCleared':
        this.changes.next({ flt: null });
        break;
    }
  }

  private sendFilters(state: WorkbenchState): void {
    this.changes.next({ flt: encodeQueryFilters(filtersOf(state)) ?? null });
  }

  labelOf(field: string): string {
    const dot = field.indexOf('.');
    const clean = dot > 0 ? field.slice(dot + 1) : field;
    const colon = clean.indexOf(':');
    const finalName = colon > 0 ? clean.slice(colon + 1) : clean;
    if (finalName === '@source') return this.sourceLabel();
    if (finalName === '@time') return 'Time';
    return fieldWords(finalName, this.dataset().fieldMeta);
  }

  formatMetricCell(raw: number | string | null | undefined): string {
    if (raw == null) return '—';
    const num = Number(raw);
    const m = this.activeMetric();
    if (!m) return Number.isFinite(num) ? Math.round(num).toLocaleString() : '—';
    return formatFieldValue(num, this.dataset().fieldMeta[m]);
  }
}
