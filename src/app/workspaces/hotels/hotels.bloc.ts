// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { AskPanel, explainQuestion } from '../../ai/ask-panel';
import { Bloc } from '../../core/bloc/bloc';
import { AnalyticsRepository } from '../../data/analytics.repository';
import { problemMessage } from '../../data/problem';
import { ReportDocumentsRepository } from '../../data/report-documents.repository';
import { RequestCache } from '../../data/request-cache';
import { fromTemplateWithContext, ReportTemplate, TEMPLATES } from '../../reports/report-blocks';
import { figureLook, lookOf } from '../../look/look';
import type { More } from '../../ui/more-rows';
import { DrillContext } from '../shared/drill-context';
import { queryRead, sameRequest } from '../shared/query-read';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  availableDispersionMeasures,
  availableMatrixPresets,
  buildCompressionSummary,
  buildDispersionSummary,
  buildHotelsKpis,
  buildHotelsVerdict,
  buildMatrixGrid,
  buildOperationsKpis,
  buildOperationsTrendChart,
  buildPaceSummary,
  buildPnlTrendChart,
  buildPnlWaterfall,
  buildUsaliRatios,
  buildWhatChanged,
  comparisonQuery,
  compressionQuery,
  DEFAULT_HOTELS_CONFIG,
  dispersionGroupQuery,
  entityRows,
  extractPnlTotals,
  HotelsConfig,
  HotelsScope,
  ledgerAttrs,
  matrixQuery,
  mixQuery,
  mixRows,
  operationsQuery,
  operationsTrendQuery,
  PaceLookback,
  paceQueryParams,
  paceWorkflow,
  profitabilitySeries,
  resolveHotelsRoles,
  revenueSeries,
  riskQuery,
  riskRows,
  summaryQuery,
  TrendMode,
  trendQuery,
  yoySummaryQuery,
} from './hotels-model';

export type DemandTab = 'pace' | 'compression' | 'operations';
export type CommercialTab = 'mix' | 'matrix' | 'dispersion';

/** The reads that can have more than the page asked for at first. */
export type HotelsList = 'mix' | 'risk' | 'dispersion';

export type HotelsEvent =
  | { type: 'opened'; workspace: WorkspaceDef; config: Partial<HotelsConfig> }
  | { type: 'entityPicked'; entity?: string }
  | { type: 'entityToggled'; entity: string }
  | { type: 'monthPicked'; from: number; to: number }
  | { type: 'explainPressed' }
  | { type: 'changePicked'; dimension: string; value: string }
  | { type: 'demandTabPicked'; tab: DemandTab }
  | { type: 'commercialTabPicked'; tab: CommercialTab }
  | { type: 'matrixPresetPicked'; id: string }
  | { type: 'dispersionMeasurePicked'; id: string }
  | { type: 'trendModePicked'; mode: TrendMode }
  | { type: 'mixTabPicked'; field: string }
  | { type: 'mixSegmentPicked'; value: string }
  | { type: 'riskTabPicked'; field: string }
  | { type: 'riskSegmentPicked'; value: string }
  | { type: 'paceLookbackPicked'; days: PaceLookback }
  | { type: 'reportTemplatePicked'; template: ReportTemplate }
  | { type: 'reportCreateFailed'; message: string }
  | { type: 'recordsToggled' }
  | { type: 'ledgerPicked'; workflow: string }
  | { type: 'searchTyped'; text: string }
  | { type: 'rowOpened'; row: string }
  | { type: 'morePressed'; list: HotelsList; how: More }
  | { type: 'rowClosed' };

/** What the dashboard holds itself. The scope (range, entity, filters, search, open row) is the URL's. */
export interface HotelsState {
  workspace: WorkspaceDef;
  config: Partial<HotelsConfig>;
  demandTab: DemandTab | null;
  commercialTab: CommercialTab;
  matrixPresetId: string | null;
  dispersionMeasureId: string | null;
  trendMode: TrendMode;
  mixField: string | null;
  riskField: string | null;
  paceLookback: PaceLookback;
  ledgerWorkflow: string | null;
  recordsOpen: boolean;
  reportCreating: boolean;
  reportError: string | null;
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
  demandTab: null,
  commercialTab: 'mix',
  matrixPresetId: null,
  dispersionMeasureId: null,
  trendMode: 'streams',
  mixField: null,
  riskField: null,
  paceLookback: 30,
  ledgerWorkflow: null,
  recordsOpen: false,
  reportCreating: false,
  reportError: null,
};

@Injectable()
export class HotelsBloc extends Bloc<HotelsEvent, HotelsState> {
  private readonly drill = inject(DrillContext);
  private readonly analytics = inject(AnalyticsRepository);
  private readonly cache = inject(RequestCache);
  private readonly askPanel = inject(AskPanel, { optional: true });
  private readonly reportsRepo = inject(ReportDocumentsRepository, { optional: true });
  private readonly router = inject(Router, { optional: true });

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

  /* ── Demand / PMS tabs ─────────────────────────────────────────────────────── */

  readonly hasPace = computed(() => !!paceWorkflow(this.roles()));
  readonly hasCompression = computed(() => !!compressionQuery(this.roles(), this.scope()));
  readonly hasOperations = computed(() => !!operationsQuery(this.roles(), this.scope()));
  readonly hasDemandSection = computed(
    () => this.hasPace() || this.hasCompression() || this.hasOperations(),
  );
  readonly demandTab = computed<DemandTab>(() => {
    const picked = this.state().demandTab;
    if (picked === 'pace' && this.hasPace()) return 'pace';
    if (picked === 'compression' && this.hasCompression()) return 'compression';
    if (picked === 'operations' && this.hasOperations()) return 'operations';
    if (this.hasPace()) return 'pace';
    if (this.hasCompression()) return 'compression';
    return 'operations';
  });

  /* ── Commercial & Yield tabs ───────────────────────────────────────────────── */

  readonly mixDim = computed(() => {
    const dims = this.roles().segmentDims;
    return dims.find((d) => d.field === this.state().mixField) ?? dims[0] ?? null;
  });
  readonly riskDim = computed(() => {
    const dims = this.roles().riskDims;
    return dims.find((d) => d.field === this.state().riskField) ?? dims[0] ?? null;
  });
  readonly matrixPresets = computed(() => availableMatrixPresets(this.roles()));
  readonly matrixPreset = computed(() => {
    const list = this.matrixPresets();
    return list.find((p) => p.id === this.state().matrixPresetId) ?? list[0] ?? null;
  });
  readonly dispersionMeasures = computed(() => availableDispersionMeasures(this.roles()));
  readonly dispersionMeasure = computed(() => {
    const list = this.dispersionMeasures();
    return list.find((m) => m.id === this.state().dispersionMeasureId) ?? list[0] ?? null;
  });
  readonly commercialTab = computed<CommercialTab>(() => {
    const tab = this.state().commercialTab;
    if (tab === 'matrix' && this.matrixPresets().length) return 'matrix';
    if (tab === 'dispersion' && this.dispersionMeasures().length) return 'dispersion';
    return 'mix';
  });

  /* ── Financial trend mode ──────────────────────────────────────────────────── */

  readonly canShowProfitTrend = computed(() => profitabilitySeries(this.roles()).length > 1);
  readonly trendMode = computed<TrendMode>(() =>
    this.state().trendMode === 'profit' && this.canShowProfitTrend() ? 'profit' : 'streams',
  );

  /* ── Core analytical queries ───────────────────────────────────────────────── */

  private readonly summary = queryRead(() => summaryQuery(this.roles(), this.scope()));
  private readonly yoySummary = queryRead(() => yoySummaryQuery(this.roles(), this.scope()));
  private readonly operations = queryRead(() => operationsQuery(this.roles(), this.scope()));
  private readonly operationsTrend = queryRead(() =>
    this.demandTab() === 'operations' ? operationsTrendQuery(this.roles(), this.scope()) : null,
  );
  private readonly compressionRead = queryRead(() =>
    this.demandTab() === 'compression' ? compressionQuery(this.roles(), this.scope()) : null,
  );
  private readonly comparison = queryRead(() => comparisonQuery(this.roles(), this.scope()));
  private readonly trend = queryRead(() =>
    trendQuery(this.roles(), this.scope(), this.trendMode()),
  );
  private readonly mix = queryRead(() =>
    mixQuery(this.roles(), this.scope(), this.mixDim(), this.config()),
  );
  private readonly risk = queryRead(() =>
    riskQuery(this.roles(), this.scope(), this.riskDim(), this.config()),
  );
  private readonly matrixRead = queryRead(() =>
    this.commercialTab() === 'matrix'
      ? matrixQuery(this.roles(), this.scope(), this.matrixPreset())
      : null,
  );
  private readonly dispersionGroupRead = queryRead(() =>
    this.commercialTab() === 'dispersion'
      ? dispersionGroupQuery(this.roles(), this.scope(), this.dispersionMeasure(), this.mixDim())
      : null,
  );

  /** How much of each list is read, of how many. */
  readonly parts = { mix: this.mix, risk: this.risk, dispersion: this.dispersionGroupRead };

  /* ── Automated change detection (GET /api/v1/measures/changes) ─────────────── */

  private readonly changesWf = computed(
    () => this.roles().transactions?.dto.id ?? this.roles().primaryWf?.dto.id ?? null,
  );
  private readonly changesRead = resource({
    params: () => {
      const wf = this.changesWf();
      return wf ? { wf, v: this.cache.version() } : undefined;
    },
    loader: async ({ params: { wf } }) => {
      if (typeof this.analytics.measureChanges !== 'function') return null;
      try {
        return await this.analytics.measureChanges({ workflow: wf, minRows: 5, limit: 8 });
      } catch {
        return null;
      }
    },
  });
  readonly whatChanged = computed(() =>
    buildWhatChanged(
      this.changesRead.hasValue() ? this.changesRead.value() : null,
      this.roles(),
      5,
    ),
  );

  /* ── Booking pace & pickup (GET /api/v1/measures/asof) ─────────────────────── */

  readonly paceLookback = computed(() => this.state().paceLookback);
  private readonly paceReq = computed(
    () => paceQueryParams(this.roles(), this.scope(), this.paceLookback()),
    { equal: sameRequest },
  );
  private readonly paceRead = resource({
    params: () => {
      const req = this.paceReq();
      return req ? { req, v: this.cache.version() } : undefined;
    },
    loader: async ({ params: { req } }) => {
      if (typeof this.analytics.measuresAsOf !== 'function') return null;
      const base = {
        workflow: req.workflow,
        dimension: req.dimension || undefined,
        measure: req.measure || undefined,
        from: req.from,
        to: req.to,
      };
      const [current, prior] = await Promise.all([
        this.analytics.measuresAsOf({ ...base, asOf: req.currentAsOf }),
        this.analytics.measuresAsOf({ ...base, asOf: req.priorAsOf }),
      ]);
      return { current, prior, hasRevenue: !!req.measure };
    },
  });

  /* ── Rate & stay dispersion (GET /api/v1/measures/distribution) ────────────── */

  private readonly dispersionDistRead = resource({
    params: () => {
      if (this.commercialTab() !== 'dispersion') return undefined;
      const m = this.dispersionMeasure();
      const s = this.scope();
      if (!m) return undefined;
      return {
        workflow: m.workflow,
        measure: m.field,
        dimension:
          s.entity && this.roles().entityField ? this.roles().entityField!.field : undefined,
        value: s.entity || undefined,
        from: s.from,
        to: s.to,
        v: this.cache.version(),
      };
    },
    loader: async ({ params: p }) => {
      if (typeof this.analytics.measureDistribution !== 'function') return null;
      try {
        return await this.analytics.measureDistribution({
          Workflow: p.workflow,
          Measure: p.measure,
          Dimension: p.dimension,
          Value: p.value,
          From: p.from,
          To: p.to,
        });
      } catch {
        return null;
      }
    },
  });

  /* ── Executive Reports integration ─────────────────────────────────────────── */

  readonly hotelTemplates = TEMPLATES.filter((t) => t.preset === 'hotels');
  private readonly reportsList = resource({
    params: () => (this.reportsRepo ? { v: this.cache.version() } : undefined),
    loader: async () => {
      if (!this.reportsRepo) return [];
      try {
        return await this.reportsRepo.list();
      } catch {
        return [];
      }
    },
  });
  readonly recentReports = computed(() =>
    this.reportsList.hasValue()
      ? this.reportsList
          .value()
          .filter((r) => r.preset === 'hotels')
          .slice(0, 4)
      : [],
  );
  readonly reportCreating = computed(() => this.state().reportCreating);
  readonly reportError = computed(() => this.state().reportError);

  /* ── View selectors ────────────────────────────────────────────────────────── */

  private readonly totals = computed(() => extractPnlTotals(this.summary.value()?.overall));
  private readonly priorTotals = computed(() => {
    const ov = this.yoySummary.value()?.overall;
    return ov ? extractPnlTotals(ov) : null;
  });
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
      this.priorTotals(),
    );
  });
  readonly usaliRatios = computed(() =>
    this.roles().hasPnl
      ? buildUsaliRatios(this.totals(), this.roles().currency, this.priorTotals())
      : [],
  );
  readonly operationsKpis = computed(() =>
    buildOperationsKpis(this.operations.value(), this.roles()),
  );
  readonly operationsTrendLoading = this.operationsTrend.loading;
  readonly operationsTrendChart = computed(() =>
    buildOperationsTrendChart(this.operationsTrend.value(), this.roles()),
  );
  readonly compressionLoading = this.compressionRead.loading;
  readonly compression = computed(() =>
    buildCompressionSummary(this.compressionRead.value(), this.config()),
  );
  readonly paceLoading = this.paceRead.isLoading;
  readonly pace = computed(() => {
    const val = this.paceRead.hasValue() ? this.paceRead.value() : null;
    if (!val) return null;
    return buildPaceSummary(
      val.current,
      val.prior,
      this.paceLookback(),
      this.url().entity,
      val.hasRevenue,
    );
  });
  readonly waterfall = computed(() => buildPnlWaterfall(this.totals()));

  readonly trendLoading = this.trend.loading;
  readonly trendChart = computed(() =>
    buildPnlTrendChart(
      this.trend.value(),
      this.trendMode() === 'profit'
        ? profitabilitySeries(this.roles())
        : revenueSeries(this.roles()),
    ),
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
  readonly matrixLoading = this.matrixRead.loading;
  readonly matrixGrid = computed(() =>
    buildMatrixGrid(this.matrixRead.value(), this.matrixPreset()),
  );
  readonly dispersionLoading = computed(
    () => this.dispersionDistRead.isLoading() || this.dispersionGroupRead.loading(),
  );
  readonly dispersion = computed(() =>
    buildDispersionSummary(
      this.dispersionDistRead.hasValue() ? this.dispersionDistRead.value() : null,
      this.dispersionGroupRead.value(),
    ),
  );

  readonly verdict = computed(() =>
    buildHotelsVerdict(this.totals(), this.roles(), this.config(), {
      entity: this.url().entity,
      prior: this.priorTotals(),
      topRisk: this.riskRows()[0] ?? null,
      pace: this.pace(),
      topChange: this.whatChanged()[0] ?? null,
    }),
  );

  /** What "Look closer" opens for each chart: the query it was drawn with. */
  readonly looks = computed(() => {
    const pace = this.paceReq();
    const { entity: picked } = this.scope();
    const field = this.roles().entityField?.field;
    const entity = picked && field ? [{ field, op: 'eq', value: picked }] : [];
    return {
      pace: pace
        ? {
            workflows: [pace.workflow],
            metric: pace.measure ?? '',
            ...(pace.measure ? { agg: 'sum' } : {}),
            dim: '@time',
            filters: entity,
          }
        : null,
      operations: lookOf(this.operationsTrend.query()),
      mix: lookOf(this.mix.query()),
      risk: lookOf(this.risk.query()),
      matrix: lookOf(this.matrixRead.query()),
      dispersion: lookOf(this.dispersionGroupRead.query()),
      trend: lookOf(this.trend.query()),
      waterfall: figureLook(this.summary.query(), 'total_revenue'),
      scorecard: lookOf(this.comparison.query()),
    };
  });
  readonly kpiLooks = computed(() => {
    const q = this.summary.query();
    return {
      revenue: figureLook(q, 'total_revenue'),
      gop: figureLook(q, 'gop'),
      ebitda: figureLook(q, 'ebitda'),
      noi: figureLook(q, 'net_operating_income'),
      occupancy: figureLook(q, 'rooms_sold'),
      revpar: figureLook(q, 'rev_rooms') ?? figureLook(q, 'room_revenue'),
    };
  });

  /** True when a core read failed; its panel then shows no data. */
  readonly failed = computed(() =>
    [this.summary, this.comparison, this.trend, this.mix, this.risk].some((r) => r.failed()),
  );

  /** Raw ledger stays collapsed unless explicitly opened, searched, or inspecting a row. */
  readonly recordsHeld = computed(() => !!(this.url().q?.trim() || this.url().row));
  readonly recordsOpen = computed(() => this.state().recordsOpen || this.recordsHeld());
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
      case 'demandTabPicked':
        return { ...state, demandTab: event.tab };
      case 'commercialTabPicked':
        return { ...state, commercialTab: event.tab };
      case 'matrixPresetPicked':
        return { ...state, matrixPresetId: event.id };
      case 'dispersionMeasurePicked':
        return { ...state, dispersionMeasureId: event.id };
      case 'trendModePicked':
        return { ...state, trendMode: event.mode };
      case 'mixTabPicked':
        return { ...state, mixField: event.field };
      case 'riskTabPicked':
        return { ...state, riskField: event.field };
      case 'paceLookbackPicked':
        return { ...state, paceLookback: event.days };
      case 'reportTemplatePicked':
        return { ...state, reportCreating: true, reportError: null };
      case 'reportCreateFailed':
        return { ...state, reportCreating: false, reportError: event.message };
      case 'recordsToggled':
        return { ...state, recordsOpen: !state.recordsOpen };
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
      case 'explainPressed': {
        const v = this.verdict();
        void this.askPanel?.ask(explainQuestion(v.headline, v.sub));
        break;
      }
      case 'changePicked':
        this.drill.toggleDim(event.dimension, event.value);
        break;
      case 'mixSegmentPicked':
        this.toggle(this.mixDim()?.field, event.value);
        break;
      case 'riskSegmentPicked':
        this.toggle(this.riskDim()?.field, event.value);
        break;
      case 'reportTemplatePicked':
        void this.createScopedReport(event.template);
        break;
      case 'morePressed':
        this.parts[event.list].more(event.how);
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

  private async createScopedReport(template: ReportTemplate): Promise<void> {
    if (!this.reportsRepo || !this.router) return;
    try {
      const v = this.verdict();
      const b = this.bounds();
      const content = fromTemplateWithContext(template, {
        titleSuffix: this.url().entity || this.workspace().title || undefined,
        from: b.fromIso,
        to: b.toIso,
        summaryNote: `${v.headline} ${v.sub}`.trim(),
        kpis: this.kpis()
          .slice(0, 6)
          .map((k) => ({
            label: k.label,
            value: k.value,
            note: [k.delta, k.sub].filter(Boolean).join(' · ') || null,
          })),
      });
      const created = await this.reportsRepo.create(content);
      await this.router.navigate(['/reports', created.id]);
    } catch (e) {
      this.add({
        type: 'reportCreateFailed',
        message: problemMessage(e, 'The report could not be created.'),
      });
    }
  }
}

const seconds = (isoTime: string | undefined) =>
  isoTime ? Math.floor(Date.parse(isoTime) / 1000) : 0;
const iso = (sec: number) => new Date(sec * 1000).toISOString();
