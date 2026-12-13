// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { DrillContext } from '../shared/drill-context';
import { queryRead, sameRequest } from '../shared/query-read';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  buildHotelsKpis,
  buildPnlTrendChart,
  buildPnlWaterfall,
  comparisonQuery,
  DEFAULT_HOTELS_CONFIG,
  entityRows,
  extractPnlTotals,
  HotelsConfig,
  HotelsScope,
  ledgerAttrs,
  mixQuery,
  mixRows,
  resolveHotelsRoles,
  revenueSeries,
  riskQuery,
  riskRows,
  summaryQuery,
  trendQuery,
} from './hotels-model';

export type HotelsEvent =
  | { type: 'opened'; workspace: WorkspaceDef; config: Partial<HotelsConfig> }
  | { type: 'entityPicked'; entity?: string }
  | { type: 'entityToggled'; entity: string }
  | { type: 'monthPicked'; from: number; to: number }
  | { type: 'mixTabPicked'; field: string }
  | { type: 'mixSegmentPicked'; value: string }
  | { type: 'riskTabPicked'; field: string }
  | { type: 'riskSegmentPicked'; value: string }
  | { type: 'ledgerPicked'; workflow: string }
  | { type: 'searchTyped'; text: string }
  | { type: 'rowOpened'; row: string }
  | { type: 'rowClosed' };

/** What the dashboard holds itself. The scope (range, entity, filters, search, open row) is the URL's. */
export interface HotelsState {
  workspace: WorkspaceDef;
  config: Partial<HotelsConfig>;
  mixField: string | null;
  riskField: string | null;
  ledgerWorkflow: string | null;
}

const NO_WORKSPACE: WorkspaceDef = {
  slug: '',
  title: '',
  preset: 'hotels',
  inferred: true,
  defaultRange: 'all',
  entityLabel: '',
  sourceLabel: '',
  workflows: [],
  ruleSets: [],
};

const INITIAL_STATE: HotelsState = {
  workspace: NO_WORKSPACE,
  config: {},
  mixField: null,
  riskField: null,
  ledgerWorkflow: null,
};

@Injectable()
export class HotelsBloc extends Bloc<HotelsEvent, HotelsState> {
  private readonly drill = inject(DrillContext);

  readonly workspace = computed(() => this.state().workspace);
  private readonly config = computed(() => ({ ...DEFAULT_HOTELS_CONFIG, ...this.state().config }));
  readonly roles = computed(() => resolveHotelsRoles(this.workspace()));
  readonly url = this.drill.state;

  private readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  readonly fromSec = computed(() => seconds(this.bounds().fromIso));
  readonly toSec = computed(() => seconds(this.bounds().toIso));
  readonly untimed = computed(() => this.bounds().range === 'all');

  private readonly scope = computed<HotelsScope>(
    () => ({
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      entity: this.url().entity,
      filters: this.url().filters,
    }),
    { equal: sameRequest },
  );

  readonly mixDim = computed(() => {
    const dims = this.roles().segmentDims;
    return dims.find((d) => d.field === this.state().mixField) ?? dims[0] ?? null;
  });
  readonly riskDim = computed(() => {
    const dims = this.roles().riskDims;
    return dims.find((d) => d.field === this.state().riskField) ?? dims[0] ?? null;
  });

  private readonly summary = queryRead(() => summaryQuery(this.roles(), this.scope()));
  private readonly comparison = queryRead(() => comparisonQuery(this.roles(), this.scope()));
  private readonly trend = queryRead(() => trendQuery(this.roles(), this.scope(), this.config()));
  private readonly mix = queryRead(() =>
    mixQuery(this.roles(), this.scope(), this.mixDim(), this.config()),
  );
  private readonly risk = queryRead(() =>
    riskQuery(this.roles(), this.scope(), this.riskDim(), this.config()),
  );

  private readonly totals = computed(() => extractPnlTotals(this.summary.value()?.overall));
  readonly summaryLoading = this.summary.loading;
  readonly kpis = computed(() => {
    const res = this.summary.value();
    const roles = this.roles();
    return buildHotelsKpis(
      this.totals(),
      roles.currency,
      roles.hasPnl,
      res?.totalRows ?? null,
      this.config(),
    );
  });
  readonly waterfall = computed(() => buildPnlWaterfall(this.totals()));

  readonly trendLoading = this.trend.loading;
  readonly trendChart = computed(() =>
    buildPnlTrendChart(this.trend.value(), revenueSeries(this.roles())),
  );

  readonly entityRows = computed(() => entityRows(this.comparison.value()));
  readonly entities = computed(() => this.entityRows().map((r) => r.entity));
  readonly hasOccupancy = computed(() => this.entityRows().some((r) => r.occ > 0));

  readonly mixLoading = this.mix.loading;
  readonly mixRows = computed(() =>
    mixRows(this.mix.value(), this.roles(), this.mixDim(), this.url().filters),
  );
  readonly riskLoading = this.risk.loading;
  readonly riskRows = computed(() =>
    riskRows(this.risk.value(), this.riskDim(), this.url().filters, this.config()),
  );

  /** True when a read failed; its panel then shows no data. */
  readonly failed = computed(() =>
    [this.summary, this.comparison, this.trend, this.mix, this.risk].some((r) => r.failed()),
  );

  readonly ledgerWorkflow = computed(() => {
    const picked = this.state().ledgerWorkflow;
    if (picked && this.workspace().workflows.some((w) => w.dto.id === picked)) return picked;
    return this.roles().transactions?.dto.id ?? this.roles().primaryWf?.dto.id ?? '';
  });
  readonly ledgerAttrs = computed(() => ledgerAttrs(this.roles(), this.scope()));

  constructor() {
    super(INITIAL_STATE);
  }

  protected reduce(state: HotelsState, event: HotelsEvent): HotelsState {
    switch (event.type) {
      case 'opened': {
        const { workspace, config } = event;
        if (workspace === state.workspace && config === state.config) return state;
        return { ...state, workspace, config };
      }
      case 'mixTabPicked':
        return { ...state, mixField: event.field };
      case 'riskTabPicked':
        return { ...state, riskField: event.field };
      case 'ledgerPicked':
        return { ...state, ledgerWorkflow: event.workflow };
      default:
        return state;
    }
  }

  /** Events that change the scope navigate; the new URL then flows back into the selectors. */
  protected override handle(event: HotelsEvent): void {
    switch (event.type) {
      case 'entityPicked':
        this.drill.setEntity(event.entity);
        break;
      case 'entityToggled':
        this.drill.setEntity(this.url().entity === event.entity ? undefined : event.entity);
        break;
      case 'monthPicked':
        this.drill.zoom(iso(event.from), iso(event.to));
        break;
      case 'mixSegmentPicked':
        this.toggle(this.mixDim()?.field, event.value);
        break;
      case 'riskSegmentPicked':
        this.toggle(this.riskDim()?.field, event.value);
        break;
      case 'searchTyped':
        this.drill.setSearch(event.text);
        break;
      case 'rowOpened':
        this.drill.openRow(event.row);
        break;
      case 'rowClosed':
        this.drill.closeRow();
        break;
    }
  }

  private toggle(field: string | undefined, value: string): void {
    if (field) this.drill.toggleDim(field, value);
  }
}

const seconds = (isoTime: string | undefined) =>
  isoTime ? Math.floor(Date.parse(isoTime) / 1000) : 0;
const iso = (sec: number) => new Date(sec * 1000).toISOString();
