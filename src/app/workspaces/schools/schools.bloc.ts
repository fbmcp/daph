// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { figureLook, lookOf } from '../../look/look';
import type { More } from '../../ui/more-rows';
import { DrillContext } from '../shared/drill-context';
import { queryRead, sameRequest } from '../shared/query-read';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  activeFilters,
  assessmentDimQuery,
  assessmentQuery,
  buildCohortGrid,
  buildSchoolsKpis,
  cohortQuery,
  countQuery,
  DEFAULT_SCHOOLS_CONFIG,
  dimCountQuery,
  directoryQuery,
  directoryRows,
  facetRows,
  hierarchyValuesQuery,
  resolveSchoolsRoles,
  SchoolsConfig,
  SchoolsScope,
  surveyQuery,
  WatchMode,
  watchlistQuery,
  watchlistRows,
} from './schools-model';

/** What the dashboard holds itself. The scope (range, entity, filters, open row) is the URL's. */
export interface SchoolsState {
  workspace: WorkspaceDef;
  config: Partial<SchoolsConfig>;
  perfTab: 'breakdown' | 'heatmap';
  safetyTab: 'incidents' | 'wellbeing';
  watchMode: WatchMode;
  directorySearch: string;
  /** The subject whose dossier is open. */
  dossier: string | null;
}

/** The reads that can have more than the page asked for at first. */
export type SchoolsList =
  'dim1' | 'dim2' | 'incident1' | 'incident2' | 'sub' | 'watch' | 'directory';

export type SchoolsEvent =
  | { type: 'opened'; workspace: WorkspaceDef; config: Partial<SchoolsConfig> }
  | { type: 'perfTabPicked'; tab: SchoolsState['perfTab'] }
  | { type: 'safetyTabPicked'; tab: SchoolsState['safetyTab'] }
  | { type: 'watchModeSet'; mode: WatchMode }
  | { type: 'directorySearchTyped'; text: string }
  | { type: 'morePressed'; list: SchoolsList; how: More }
  | { type: 'dossierOpened'; subject: string }
  | { type: 'dossierClosed' }
  | { type: 'dimPicked'; field: string; value: string; workflow: string }
  | { type: 'rowOpened'; row: string }
  | { type: 'rowClosed' };

const NO_WORKSPACE: WorkspaceDef = {
  slug: '',
  title: '',
  preset: 'schools',
  inferred: true,
  defaultRange: 'all',
  entityLabel: '',
  sourceLabel: '',
  workflows: [],
  ruleSets: [],
};

@Injectable()
export class SchoolsBloc extends Bloc<SchoolsEvent, SchoolsState> {
  private readonly drill = inject(DrillContext);

  readonly workspace = computed(() => this.state().workspace);
  private readonly config = computed(() => ({
    ...DEFAULT_SCHOOLS_CONFIG,
    ...this.state().config,
  }));
  /** The pass mark resolves as default, then the workflow's slot, then this component's config. */
  readonly roles = computed(() => {
    const roles = resolveSchoolsRoles(this.workspace());
    const { passThreshold } = this.config();
    return passThreshold === undefined ? roles : { ...roles, passThreshold };
  });
  readonly url = this.drill.state;
  readonly workflows = computed(() => this.workspace().workflows.map((w) => w.dto));

  private readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  private readonly scope = computed<SchoolsScope>(
    () => ({
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      filters: activeFilters(this.roles(), this.url()),
    }),
    { equal: sameRequest },
  );

  readonly topDim = computed(() => this.roles().hierarchy[0] ?? null);
  readonly subDim = computed(() => this.roles().hierarchy[1] ?? null);
  readonly dim1 = computed(() => this.roles().assessmentDims[0] ?? null);
  readonly dim2 = computed(() => this.roles().assessmentDims[1] ?? null);
  readonly incidentDim1 = computed(() => this.roles().incidentDims[0] ?? null);
  readonly incidentDim2 = computed(() => this.roles().incidentDims[1] ?? null);
  readonly hasSafetyOrSurvey = computed(
    () => this.roles().incidentDims.length > 0 || this.roles().surveyMeasures.length > 0,
  );
  /** The picked tab, or the other one when the picked one has nothing to show. */
  readonly safetyTab = computed(() => {
    const tab = this.state().safetyTab;
    if (tab === 'incidents' && !this.roles().incidentDims.length) return 'wellbeing';
    if (tab === 'wellbeing' && !this.roles().surveyMeasures.length) return 'incidents';
    return tab;
  });

  private readonly topValuesRead = queryRead(() =>
    hierarchyValuesQuery(this.topDim() ?? undefined),
  );
  private readonly rosterRead = queryRead(() =>
    countQuery(this.roles().directory?.dto.id, this.scope()),
  );
  private readonly assessmentRead = queryRead(() => assessmentQuery(this.roles(), this.scope()));
  private readonly surveyRead = queryRead(() =>
    surveyQuery(this.roles(), this.scope(), this.config()),
  );
  private readonly incidentRead = queryRead(() =>
    countQuery(this.roles().incidents?.dto.id, this.scope()),
  );
  private readonly dim1Read = queryRead(() =>
    assessmentDimQuery(this.roles(), this.scope(), this.dim1() ?? undefined, 'byValue'),
  );
  private readonly dim2Read = queryRead(() =>
    assessmentDimQuery(this.roles(), this.scope(), this.dim2() ?? undefined, 'byName'),
  );
  private readonly cohortRead = queryRead(() => cohortQuery(this.roles(), this.scope()));
  private readonly incident1Read = queryRead(() =>
    dimCountQuery(this.scope(), this.incidentDim1() ?? undefined, 'byValue'),
  );
  private readonly incident2Read = queryRead(() =>
    dimCountQuery(this.scope(), this.incidentDim2() ?? undefined, 'byValue'),
  );
  private readonly subRead = queryRead(() =>
    dimCountQuery(this.scope(), this.subDim() ?? undefined, 'byName', this.config().hierarchyLimit),
  );
  private readonly watchRead = queryRead(() =>
    watchlistQuery(this.roles(), this.scope(), this.state().watchMode, this.config()),
  );
  private readonly directoryRead = queryRead(() =>
    directoryQuery(this.roles(), this.scope(), this.config()),
  );

  /** How much of each list is read, of how many. */
  readonly parts = {
    dim1: this.dim1Read,
    dim2: this.dim2Read,
    incident1: this.incident1Read,
    incident2: this.incident2Read,
    sub: this.subRead,
    watch: this.watchRead,
    directory: this.directoryRead,
  };

  readonly topValues = computed(() =>
    (this.topValuesRead.value()?.rows ?? []).map((r) => r.keys[0] ?? '').filter(Boolean),
  );
  readonly kpis = computed(() => {
    const survey = this.roles().surveyMeasures[0];
    const assessment = this.assessmentRead.value()?.overall;
    return buildSchoolsKpis({
      roles: this.roles(),
      entityCount: this.rosterRead.value()?.totalRows ?? null,
      avgPrimary: assessment?.['avg_pm'] ?? null,
      avgRisk: assessment?.['avg_rm'] ?? null,
      avgSurvey: (survey && this.surveyRead.value()?.overall[survey.field]) ?? null,
      incidentCount: this.incidentRead.value()?.totalRows ?? null,
      config: this.config(),
    });
  });

  readonly dim1Loading = this.dim1Read.loading;
  readonly dim2Loading = this.dim2Read.loading;
  readonly dim1Rows = computed(() => this.assessmentRows(this.dim1Read.value(), this.dim1()));
  readonly dim2Rows = computed(() => this.assessmentRows(this.dim2Read.value(), this.dim2()));
  readonly incident1Loading = this.incident1Read.loading;
  readonly incident2Loading = this.incident2Read.loading;
  readonly incident1Rows = computed(() =>
    facetRows(this.incident1Read.value(), 'n', this.incidentDim1()?.field, this.url().filters),
  );
  readonly incident2Rows = computed(() =>
    facetRows(this.incident2Read.value(), 'n', this.incidentDim2()?.field, this.url().filters),
  );
  readonly subLoading = this.subRead.loading;
  readonly subRows = computed(() =>
    facetRows(this.subRead.value(), 'n', this.subDim()?.field, this.url().filters),
  );

  readonly cohortLoading = this.cohortRead.loading;
  readonly cohortGrid = computed(() => {
    const [a1, a2] = this.roles().cohortAxes;
    if (!a1 || !a2) return null;
    return buildCohortGrid(
      this.cohortRead.value(),
      'v',
      a1.label,
      a2.label,
      a1.workflow.dataset.order[a1.field] ?? [],
      a2.workflow.dataset.order[a2.field] ?? [],
    );
  });

  readonly wellbeingBars = computed(() => {
    const overall = this.surveyRead.value()?.overall ?? {};
    return this.roles()
      .surveyMeasures.filter((m) => overall[m.field] !== undefined)
      .map((m) => ({ label: m.label, value: overall[m.field]! }));
  });

  readonly watchLoading = this.watchRead.loading;
  readonly watchRows = computed(() =>
    watchlistRows(
      this.watchRead.value(),
      this.state().watchMode,
      this.roles().passThreshold,
      this.config(),
    ),
  );
  readonly watchLabel = computed(() => {
    const { primaryMeasure, riskMeasure } = this.roles();
    const mode = this.state().watchMode;
    if (mode === 'incidents') return 'Incidents';
    if (mode === 'risk' && riskMeasure) return riskMeasure.label;
    return primaryMeasure ? `Avg ${primaryMeasure.label}` : 'Count';
  });
  readonly directory = computed(() =>
    directoryRows(this.directoryRead.value(), this.state().directorySearch),
  );

  /** What "Look closer" opens for each chart: the query it was drawn with. */
  readonly looks = computed(() => ({
    dim1: lookOf(this.dim1Read.query()),
    dim2: lookOf(this.dim2Read.query()),
    cohort: lookOf(this.cohortRead.query()),
    incident1: lookOf(this.incident1Read.query()),
    incident2: lookOf(this.incident2Read.query()),
    survey: figureLook(this.surveyRead.query()),
    watch: lookOf(this.watchRead.query()),
    sub: lookOf(this.subRead.query()),
  }));
  readonly kpiLooks = computed(() => ({
    entities: figureLook(this.rosterRead.query()),
    primary: figureLook(this.assessmentRead.query(), 'avg_pm'),
    risk: figureLook(this.assessmentRead.query(), 'avg_rm'),
    wellbeing: figureLook(this.surveyRead.query()),
    incidents: figureLook(this.incidentRead.query()),
  }));

  /** True when a read failed; its panel then shows no data. */
  readonly failed = computed(() =>
    [
      this.topValuesRead,
      this.rosterRead,
      this.assessmentRead,
      this.surveyRead,
      this.incidentRead,
      this.dim1Read,
      this.dim2Read,
      this.cohortRead,
      this.incident1Read,
      this.incident2Read,
      this.subRead,
      this.watchRead,
      this.directoryRead,
    ].some((r) => r.failed()),
  );

  constructor() {
    super({
      workspace: NO_WORKSPACE,
      config: {},
      perfTab: 'breakdown',
      safetyTab: 'incidents',
      watchMode: 'primary',
      directorySearch: '',
      dossier: null,
    });
  }

  protected reduce(state: SchoolsState, event: SchoolsEvent): SchoolsState {
    switch (event.type) {
      case 'opened': {
        const { workspace, config } = event;
        if (workspace === state.workspace && config === state.config) return state;
        return { ...state, workspace, config };
      }
      case 'perfTabPicked':
        return { ...state, perfTab: event.tab };
      case 'safetyTabPicked':
        return { ...state, safetyTab: event.tab };
      case 'watchModeSet':
        return { ...state, watchMode: event.mode };
      case 'directorySearchTyped':
        return { ...state, directorySearch: event.text };
      case 'dossierOpened':
        return { ...state, dossier: event.subject };
      case 'dossierClosed':
        return { ...state, dossier: null };
      default:
        return state;
    }
  }

  /** Events that change the scope navigate; the new URL then flows back into the selectors. */
  protected override handle(event: SchoolsEvent): void {
    switch (event.type) {
      case 'dimPicked':
        this.drill.toggleDim(event.field, event.value, event.workflow);
        break;
      case 'morePressed':
        this.parts[event.list].more(event.how);
        break;
      case 'directorySearchTyped':
        // The search must not miss a subject that was not read.
        if (event.text.trim() && this.directoryRead.left()) this.directoryRead.more('all');
        break;
      case 'rowOpened':
        this.drill.openRow(event.row);
        break;
      case 'rowClosed':
        this.drill.closeRow();
        break;
    }
  }

  private assessmentRows(res: Parameters<typeof facetRows>[0], dim: { field: string } | null) {
    const averaged = !!this.roles().primaryMeasure;
    return facetRows(res, 'v', dim?.field, this.url().filters, averaged);
  }
}
