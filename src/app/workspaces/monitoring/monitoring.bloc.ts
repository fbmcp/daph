// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { AskPanel, explainQuestion } from '../../ai/ask-panel';
import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../../core/bloc/bloc';
import { History, historyOf, record, redo, undo } from '../../core/bloc/history';
import { DataClock } from '../../core/data-clock';
import { DetectionSettings } from '../../core/detection-settings';
import { Me } from '../../core/me';
import { thresholdsIn } from '../../overview/detection';
import { AnalyticsRepository } from '../../data/analytics.repository';
import { ChangesRepository } from '../../data/changes.repository';
import { HygieneRepository } from '../../data/hygiene.repository';
import { IncidentsRepository } from '../../data/incidents.repository';
import { MlRepository } from '../../data/ml.repository';
import { RunsRepository } from '../../data/runs.repository';
import { IncidentCreator } from '../../incidents/incident-creator';
import { buildDeepLinkQuery } from '../../incidents/incidents-model';
import type {
  MlAnomalyDetectResponse,
  MlAttributionDriver,
  MlAttributionExplainResponse,
  MlForecastPredictResponse,
  MlModelScoreResponse,
} from '../../data/models/ml';
import type { ChangeMarker } from '../../charts/time-chart';
import type { ChangeEventKind } from '../../data/models/alerts';
import type { LogPatternCluster } from '../../data/models/hygiene';
import type { EntityIncidentBadge } from '../../data/models/incidents';
import type { Row } from '../../data/models/records';
import type { FleetTerminalCard } from '../../ui/widgets/fleet-grid';
import { RequestCache } from '../../data/request-cache';
import { Look, lookOf } from '../../look/look';
import { DrillContext, drillStateEquals, INITIAL_DRILL_STATE } from '../shared/drill-context';
import { parsePowerQuery, serializePowerQuery } from '../shared/power-query';
import type { More } from '../../ui/more-rows';
import { loaded, queryRead, sameRequest } from '../shared/query-read';
import { resolveSemanticField } from '../shared/schema-introspect';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  activeFacetField,
  adaptiveMonitoringFacets,
  buildFleetCards,
  buildMonitoringAnomalyRequest,
  buildMonitoringAttributionRequest,
  buildMonitoringFleetScoreRequest,
  buildMonitoringForecastRequest,
  buildMonitoringKpis,
  buildMonitoringRangeTones,
  buildMonitoringTimeline,
  buildMonitoringVerdict,
  DEFAULT_MONITORING_CONFIG,
  facetFootnote,
  facetQuery,
  facetRows,
  FleetHealthState,
  formatMonitoringAttributionSubtitle,
  formatMonitoringAttributionTitle,
  kpiWindow,
  MonitoringConfig,
  MonitoringScope,
  resolveLatestAdvancingBatch,
} from './monitoring-model';

/** What the dashboard holds itself, with the app's own back and forward. The URL holds the scope. */
export interface MonitoringUi {
  scale: 'linear' | 'log';
  fleetFilter: 'all' | FleetHealthState;
  fleetQuery: string;
  facet: string | null;
  /** The open tab of the "Breakdown" section. */
  breakdown: BreakdownTab;
  /** The records list is open. It opens by itself for a text search or an opened row. */
  records: boolean;
}

/** The tabs of the "Breakdown" section, under the main chart: by source, category value, or clustered log patterns. */
export type BreakdownTab = 'fleet' | 'categories' | 'patterns';

export const INITIAL_MONITORING_UI: MonitoringUi = {
  scale: 'linear',
  fleetFilter: 'all',
  fleetQuery: '',
  facet: null,
  breakdown: 'fleet',
  records: false,
};

export interface MonitoringState {
  workspace: WorkspaceDef;
  config: Partial<MonitoringConfig>;
  ui: History<MonitoringUi>;
}

interface Range {
  from: number;
  to: number;
}

export type MonitoringEvent =
  | { type: 'opened'; workspace: WorkspaceDef; config: Partial<MonitoringConfig> }
  /** Asks the assistant what is behind the verdict; the workspace's chat opens with the answer. */
  | { type: 'explainPressed' }
  /** Opens the create-incident dialog pre-filled from the current monitoring verdict and scope. */
  | { type: 'openIncidentPressed' }
  | { type: 'fleetIncidentOpened'; card: FleetTerminalCard }
  | { type: 'incidentViewed'; incidentId: string }
  | { type: 'rowIncidentOpened'; row: Row }
  | { type: 'scaleSet'; scale: MonitoringUi['scale'] }
  | { type: 'fleetFilterSet'; filter: MonitoringUi['fleetFilter'] }
  | { type: 'fleetSearchTyped'; query: string }
  | { type: 'facetTabPicked'; field: string }
  | { type: 'breakdownTabPicked'; tab: BreakdownTab }
  | { type: 'recordsToggled' }
  | { type: 'steppedBack' }
  | { type: 'steppedForward' }
  | { type: 'resetPressed' }
  | ({ type: 'rangePicked' } & Range)
  | { type: 'workflowsPicked'; workflows: string[] }
  | { type: 'kpiPicked'; id: string }
  | { type: 'sourcePicked'; source?: string }
  | { type: 'sourceToggled'; source: string }
  | { type: 'subsystemPicked'; value: string }
  /** More values of a breakdown are wanted. */
  | { type: 'morePressed'; list: 'subsystem' | 'facet'; how: More }
  | { type: 'facetValuePicked'; value: string }
  | { type: 'searchTyped'; text: string }
  | { type: 'rowOpened'; row: string }
  | { type: 'rowClosed' }
  | { type: 'mlDriverPicked'; driver: MlAttributionDriver }
  | { type: 'mlAnomalyPicked'; ts: string }
  | { type: 'latestBatchPicked'; from: string; to: string }
  | { type: 'markersToggled' }
  | { type: 'markFormToggled'; open: boolean }
  | {
      type: 'changeMarked';
      kind: ChangeEventKind;
      title: string;
      version?: string;
      ts?: string;
    }
  | { type: 'changeRemoved'; id: string }
  | { type: 'powerQuerySubmitted'; raw: string }
  | { type: 'powerQueryNlAsked'; question: string }
  | { type: 'patternPicked'; cluster: LogPatternCluster };

const NO_WORKSPACE: WorkspaceDef = {
  slug: '',
  title: '',
  preset: 'monitoring',
  inferred: true,
  defaultRange: '30d',
  entityLabel: '',
  sourceLabel: '',
  workflows: [],
  ruleSets: [],
};

@Injectable()
export class MonitoringBloc extends Bloc<MonitoringEvent, MonitoringState> {
  private readonly analytics = inject(AnalyticsRepository);
  private readonly askPanel = inject(AskPanel);
  private readonly cache = inject(RequestCache);
  private readonly clock = inject(DataClock);
  private readonly detection = inject(DetectionSettings);
  private readonly drill = inject(DrillContext);
  private readonly ml = inject(MlRepository);
  private readonly runs = inject(RunsRepository);
  private readonly me = inject(Me, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly incidentsRepo = inject(IncidentsRepository, { optional: true });
  private readonly changesRepo = inject(ChangesRepository, { optional: true });
  private readonly hygieneRepo = inject(HygieneRepository, { optional: true });
  private readonly incidentCreator = inject(IncidentCreator);

  readonly showMarkers = signal(true);
  readonly markFormOpen = signal(false);
  readonly markSaving = signal(false);
  readonly markError = signal<string | null>(null);
  readonly canMarkChange = computed(() => this.me?.canChangeWorkflows() ?? false);

  private readonly changesVersion = signal(0);
  private readonly changeEvents = resource({
    params: () => {
      const slug = this.workspace().slug;
      const b = this.bounds();
      return slug && this.changesRepo
        ? {
            v: this.cache.version() + this.changesVersion(),
            workspace: slug,
            from: b.fromIso,
            to: b.toIso,
            entity: this.url().entity,
          }
        : undefined;
    },
    loader: ({ params }) =>
      this.changesRepo!.list({
        workspace: params.workspace,
        from: params.from,
        to: params.to,
        entity: params.entity,
      }).catch(() => []),
  });

  readonly allChangeMarkers = computed<ChangeMarker[]>(() =>
    (this.changeEvents.value() ?? [])
      .map((c) => ({
        id: c.id,
        ts: Math.floor(Date.parse(c.ts) / 1000),
        kind: c.kind,
        title: c.title,
        version: c.version,
        actor: c.actor,
        url: c.url,
      }))
      .filter((m) => Number.isFinite(m.ts)),
  );

  readonly changeMarkers = computed<ChangeMarker[]>(() =>
    this.showMarkers() ? this.allChangeMarkers() : [],
  );

  /** Default UTC timestamp for a new marker: anchored inside the active chart and query window. */
  readonly defaultMarkerTs = computed<string>(() => {
    const b = this.bounds();
    const tl = this.timeline();
    let ts = b.toIso ? Math.floor(Date.parse(b.toIso) / 1000) - 1 : this.clock.at() - 1;
    if (tl && tl.x.length > 0) {
      const chartStart = tl.x[0]!;
      const chartEnd = tl.x[tl.x.length - 1]! + tl.bucketSeconds - 60;
      if (ts > chartEnd) ts = chartEnd;
      if (ts < chartStart) ts = chartStart;
    }
    if (b.fromIso) {
      const fromSec = Math.floor(Date.parse(b.fromIso) / 1000);
      if (Number.isFinite(fromSec) && ts < fromSec) ts = fromSec;
    }
    if (b.toIso) {
      const toSec = Math.floor(Date.parse(b.toIso) / 1000) - 1;
      if (Number.isFinite(toSec) && ts > toSec) ts = toSec;
    }
    return new Date(ts * 1000).toISOString();
  });

  /** Value formatted for `<input type="datetime-local">` in UTC (`YYYY-MM-DDTHH:mm`). */
  readonly defaultMarkerInput = computed(() => this.defaultMarkerTs().slice(0, 16));

  readonly powerQueryValue = computed(() => serializePowerQuery(this.url()));
  readonly powerQueryFields = computed(() => {
    const fields = new Set<string>();
    for (const w of this.workspace().workflows) {
      for (const f of Object.keys(w.dataset.fields)) fields.add(f);
    }
    return [...fields].sort();
  });

  private readonly patternsRes = resource({
    params: () => {
      if (this.ui().breakdown !== 'patterns' || !this.hygieneRepo) return undefined;
      const ids = this.activeIds();
      if (!ids.length) return undefined;
      const b = this.bounds();
      return {
        v: this.cache.version(),
        workflow: ids.join(','),
        from: b.fromIso,
        to: b.toIso,
        terminal: this.url().entity,
        q: this.url().q,
      };
    },
    loader: ({ params }) =>
      this.hygieneRepo!.patterns({
        workflow: params.workflow,
        from: params.from,
        to: params.to,
        terminal: params.terminal,
        q: params.q,
      }).catch(() => ({ totalLines: 0, clusters: [] })),
  });
  readonly logPatterns = computed(
    () => this.patternsRes.value() ?? { totalLines: 0, clusters: [] },
  );
  readonly logPatternsLoading = computed(() => this.patternsRes.isLoading());

  private readonly incidentConfig = resource({
    params: () => {
      const slug = this.workspace().slug;
      return this.incidentsRepo?.available && slug ? slug : undefined;
    },
    loader: ({ params }) => this.incidentsRepo!.config(params).catch(() => null),
  });

  readonly incidentsEnabled = computed(
    () => !!this.incidentsRepo?.available && this.incidentConfig.value()?.enabled === true,
  );

  private readonly incidentSummary = resource({
    params: () => (this.incidentsEnabled() ? this.workspace().slug : undefined),
    loader: ({ params }) => this.incidentsRepo!.summary(params).catch(() => null),
  });

  readonly activeIncidentsByEntity = computed((): ReadonlyMap<string, EntityIncidentBadge> => {
    const map = new Map<string, EntityIncidentBadge>();
    for (const b of this.incidentSummary.value()?.activeByEntity ?? []) {
      map.set(b.entity, b);
    }
    return map;
  });

  readonly canOpenIncident = computed(
    () => this.incidentsEnabled() && (this.me?.canChangeWorkflows() ?? false),
  );

  /** Active open incident for the currently drilled-in entity (if any). */
  readonly activeScopeIncident = computed((): EntityIncidentBadge | null => {
    const entity = this.url().entity;
    if (!entity) return null;
    return this.activeIncidentsByEntity().get(entity) ?? null;
  });

  readonly workspace = computed(() => this.state().workspace);
  /** The built-in values, then the portal-wide settings (Settings › Detection), then what the dashboard is given. */
  private readonly config = computed(() => {
    const d = this.detection.values();
    return {
      ...DEFAULT_MONITORING_CONFIG,
      baseThresholds: thresholdsIn(d),
      quietMinUsual: d.quietMinUsual,
      quietShare: d.quietShare,
      subsystemLimit: d.subsystemLimit,
      facetLimit: d.facetLimit,
      ...this.state().config,
    };
  });
  readonly url = this.drill.state;
  readonly ui = computed(() => this.state().ui.present);
  readonly canBack = computed(() => this.state().ui.past.length > 0);
  readonly canForward = computed(() => this.state().ui.future.length > 0);
  readonly canReset = computed(
    () =>
      !drillStateEquals(this.url(), INITIAL_DRILL_STATE) ||
      !sameRequest(this.ui(), INITIAL_MONITORING_UI),
  );

  private readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  readonly fromSec = computed(() => seconds(this.bounds().fromIso));
  readonly toSec = computed(() => seconds(this.bounds().toIso));
  private readonly scope = computed<MonitoringScope>(
    () => ({
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      entity: this.url().entity,
      filters: this.url().filters,
    }),
    { equal: sameRequest },
  );

  readonly workflowIds = computed(() => this.workspace().workflows.map((w) => w.dto.id));
  readonly groupItems = computed(() =>
    this.workspace().workflows.map((w) => ({ id: w.dto.id, group: w.dataset.group })),
  );
  readonly hasGroups = computed(() => this.groupItems().some((w) => !!w.group?.trim()));
  private readonly activeIds = computed(() => {
    const picked = this.url().workflows;
    return picked.length
      ? picked.filter((id) => this.workflowIds().includes(id))
      : this.workflowIds();
  });

  // Overview and daily totals: the KPI cards, the timeline and the fleet.
  private readonly overview = loaded(
    resource({
      params: () => ({ v: this.cache.version(), at: this.clock.at() }),
      loader: ({ params }) =>
        this.analytics.workflowOverviews(new Date(params.at * 1000).toISOString()),
    }),
  );
  private readonly daily = loaded(
    resource({
      params: () => ({
        v: this.cache.version(),
        from: this.bounds().fromIso,
        to: this.bounds().toIso,
        terminal: this.url().entity,
      }),
      loader: ({ params }) => this.analytics.dayTotals(params),
    }),
  );
  private readonly fleetDaily = loaded(
    resource({
      params: () => ({
        v: this.cache.version(),
        from: this.bounds().fromIso,
        to: this.bounds().toIso,
      }),
      loader: ({ params }) => this.analytics.dayTotals({ ...params, byTerminal: true }),
    }),
  );
  // Scope-independent 90-day daily series anchored to DataClock so range status dots stay stable across range clicks.
  private readonly pulseDaily = loaded(
    resource({
      params: () => {
        const at = this.clock.at();
        return {
          v: this.cache.version(),
          from: new Date((at - 90 * 86_400) * 1000).toISOString(),
          to: new Date(at * 1000).toISOString(),
          terminal: this.url().entity,
        };
      },
      loader: ({ params }) => this.analytics.dayTotals(params),
    }),
  );

  private readonly workspaceOverviews = computed(() =>
    (this.overview.value() ?? []).filter((w) => this.workflowIds().includes(w.workflow)),
  );
  readonly kpis = computed(() => {
    const b = this.bounds();
    return buildMonitoringKpis(
      this.workspace(),
      this.workspaceOverviews(),
      this.url().workflows,
      this.daily.value() ?? [],
      kpiWindow(
        { from: b.fromIso, to: b.toIso, range: b.range, seconds: b.seconds, custom: b.custom },
        this.url().entity,
      ),
      this.config(),
    );
  });
  readonly fleet = computed(() => {
    const overrides = new Map(this.workspace().workflows.map((w) => [w.dto.id, w.dto.thresholds]));
    return buildFleetCards(
      this.workspaceOverviews(),
      this.fleetDaily.value() ?? [],
      this.url().workflows,
      this.config(),
      (workflow) => overrides.get(workflow),
    );
  });
  readonly sources = computed(() => this.fleet().map((c) => c.terminal));
  private readonly recentRuns = resource({
    params: () => ({ v: this.cache.version(), ids: this.workflowIds() }),
    loader: async ({ params }) => {
      if (!params.ids.length) return [];
      try {
        return (await this.runs.history(1, 50)).items;
      } catch {
        return [];
      }
    },
  });
  readonly latestBatch = computed(() =>
    resolveLatestAdvancingBatch(this.recentRuns.value() ?? [], this.workflowIds()),
  );
  private readonly baselineDaysCount = computed(() => {
    const ovs = this.workspaceOverviews();
    if (!ovs.length) return undefined;
    return Math.max(...ovs.map((o) => o.days.length));
  });
  readonly verdict = computed(() =>
    buildMonitoringVerdict(
      this.workspace(),
      this.fleet(),
      this.mlAnomalies(),
      this.baselineDaysCount(),
    ),
  );
  readonly rangeTones = computed(() =>
    buildMonitoringRangeTones(
      this.fleet(),
      this.mlPulseAnomalies(),
      this.latestBatch(),
      this.clock.at(),
    ),
  );
  readonly timeline = computed(() =>
    buildMonitoringTimeline(this.daily.value() ?? [], this.activeIds()),
  );
  readonly timelineLoading = this.daily.loading;

  // Optional fbmcp-ml statistical attribution anchored to ingested data dates (silent no-op when ML is off).
  private readonly mlAttributionReq = computed(
    () => {
      const b = this.bounds();
      return buildMonitoringAttributionRequest(
        this.workspaceOverviews(),
        this.activeIds(),
        this.fleetDaily.value() ?? [],
        { fromIso: b.fromIso, toIso: b.toIso, custom: b.custom },
      );
    },
    { equal: sameRequest },
  );
  private readonly mlAttribution = resource<
    MlAttributionExplainResponse | null,
    ReturnType<typeof buildMonitoringAttributionRequest>
  >({
    params: () => this.mlAttributionReq(),
    loader: async ({ params }) => {
      if (!params) return null;
      const st = await this.ml.status();
      if (!st.reachable) return null;
      try {
        return await this.ml.explainAttribution(params);
      } catch {
        return null;
      }
    },
  });
  readonly mlDrivers = computed(() => {
    const res = this.mlAttribution.value();
    return res?.status === 'ok' ? res.drivers : [];
  });
  readonly mlDriverTitle = computed(() => {
    const b = this.bounds();
    return formatMonitoringAttributionTitle(
      this.daily.value() ?? [],
      { fromIso: b.fromIso, toIso: b.toIso, custom: b.custom },
      this.clock.at(),
    );
  });
  readonly mlDriverSubtitle = computed(() =>
    formatMonitoringAttributionSubtitle(this.mlAttribution.value()),
  );

  // Optional fbmcp-ml seasonality-aware anomaly detection across the 90-day pulse (independent of selected range).
  private readonly mlAnomalyReq = computed(
    () => buildMonitoringAnomalyRequest(this.pulseDaily.value() ?? [], this.activeIds()),
    { equal: sameRequest },
  );
  private readonly mlAnomalyRes = loaded(
    resource<MlAnomalyDetectResponse | null, ReturnType<typeof buildMonitoringAnomalyRequest>>({
      params: () => this.mlAnomalyReq(),
      loader: async ({ params }) => {
        if (!params) return null;
        const st = await this.ml.status();
        if (!st.reachable) return null;
        try {
          return await this.ml.detectAnomalies(params);
        } catch {
          return null;
        }
      },
    }),
  );
  private readonly mlPulseAnomalies = computed(() => {
    const ent = this.mlAnomalyRes.value()?.entities[0];
    return ent?.status === 'ok' ? ent.points : [];
  });
  /** Seasonal anomalies scoped to the currently viewed time window (for timeline chips and verdict). */
  readonly mlAnomalies = computed(() => {
    const pts = this.mlPulseAnomalies();
    const from = this.fromSec();
    const to = this.toSec();
    if (!from || !to) return pts;
    return pts.filter((p) => {
      const sec = Math.floor(Date.parse(p.ts) / 1000);
      return sec >= from && sec <= to;
    });
  });

  // Optional fbmcp-ml 7-day volume forecast on the daily timeline.
  private readonly mlForecastReq = computed(
    () => buildMonitoringForecastRequest(this.daily.value() ?? [], this.activeIds()),
    { equal: sameRequest },
  );
  private readonly mlForecastRes = resource<
    MlForecastPredictResponse | null,
    ReturnType<typeof buildMonitoringForecastRequest>
  >({
    params: () => this.mlForecastReq(),
    loader: async ({ params }) => {
      if (!params) return null;
      const st = await this.ml.status();
      if (!st.reachable) return null;
      try {
        return await this.ml.predictForecast(params);
      } catch {
        return null;
      }
    },
  });
  readonly mlForecast = computed(() => {
    const ent = this.mlForecastRes.value()?.entities[0];
    return ent?.status === 'ok' ? ent.forecast : [];
  });

  // Optional fbmcp-ml fleet risk scoring when a monitoring.* supervised model has been trained.
  private readonly mlFleetScoreReq = computed(
    () => buildMonitoringFleetScoreRequest(this.fleet()),
    { equal: sameRequest },
  );
  private readonly mlRiskRes = resource<
    MlModelScoreResponse | null,
    ReturnType<typeof buildMonitoringFleetScoreRequest>
  >({
    params: () => this.mlFleetScoreReq(),
    loader: async ({ params }) => {
      if (!params) return null;
      const st = await this.ml.status();
      if (!st.reachable) return null;
      try {
        const models = await this.ml.listModels();
        const mon = models.find(
          (m) => m.metadata['vertical'] === 'monitoring' || m.model_id.startsWith('monitoring.'),
        );
        if (!mon) return null;
        return await this.ml.scoreModel(mon.model_id, params);
      } catch {
        return null;
      }
    },
  });
  readonly mlRiskScores = computed(() => {
    const res = this.mlRiskRes.value();
    return res?.status === 'ok' ? res.scores : [];
  });

  // The subsystem and technical breakdowns.
  readonly subsystem = computed(() =>
    resolveSemanticField(this.workspace(), {
      slotKey: 'subsystem',
      candidates: ['area', 'subsystem', 'service', 'category'],
      roleFilter: 'dimension',
      fallbackToAny: true,
    }),
  );
  private readonly subsystemValues = queryRead(() =>
    facetQuery(
      this.activeIds(),
      this.subsystem()?.field ?? '',
      this.scope(),
      this.config().subsystemLimit,
    ),
  );
  readonly subsystemLoading = this.subsystemValues.loading;
  readonly subsystemRows = computed(() => {
    const field = this.subsystem()?.field;
    return field ? facetRows(this.subsystemValues.value(), field, this.url().filters) : [];
  });

  readonly facets = computed(() => adaptiveMonitoringFacets(this.workspace(), this.activeIds()));
  readonly facetField = computed(() =>
    activeFacetField(this.workspace(), this.activeIds(), this.facets(), this.ui().facet),
  );
  readonly facetLabel = computed(
    () => this.facets().find((f) => f.field === this.facetField())?.label ?? this.facetField(),
  );
  private readonly facetValues = queryRead(() => {
    const field = this.facetField();
    const having = this.workspace()
      .workflows.filter((w) => this.activeIds().includes(w.dto.id) && !!w.dataset.fields[field])
      .map((w) => w.dto.id);
    return facetQuery(
      having.length ? having : this.activeIds(),
      field,
      this.scope(),
      this.config().facetLimit,
    );
  });
  readonly facetLoading = this.facetValues.loading;
  /** How much of each breakdown is read, of how many. */
  readonly parts = { subsystem: this.subsystemValues, facet: this.facetValues };
  readonly facetRows = computed(() =>
    facetRows(this.facetValues.value(), this.facetField(), this.url().filters),
  );
  readonly facetFootnote = computed(() =>
    facetFootnote(this.facetValues.value(), this.facetLabel()),
  );

  /** A text search or an opened row keeps the records list open, whatever the user picked. */
  readonly recordsHeld = computed(() => !!this.url().q || !!this.url().row);
  /** The records list shows: opened by the user, or held open by a search or an opened row. */
  readonly recordsOpen = computed(() => this.ui().records || this.recordsHeld());

  // The log stream.
  readonly rowWorkflows = computed(() => this.activeIds().join(','));

  /** What "Look closer" opens for each chart. The totals follow the picked source, not the picked values. */
  readonly looks = computed(() => ({
    timeline: this.countLook(this.activeIds(), '@time'),
    fleet: this.countLook(this.activeIds(), '@source'),
    subsystem: lookOf(this.subsystemValues.query()),
    facet: lookOf(this.facetValues.query()),
  }));
  readonly kpiLooks = computed(() => {
    const byRole = new Map<string, string[]>();
    for (const w of this.workspace().workflows)
      byRole.set(w.role, [...(byRole.get(w.role) ?? []), w.dto.id]);
    return Object.fromEntries(
      [...byRole].map(([role, ids]) => [`role:${role}`, this.countLook(ids, '@time')]),
    );
  });

  /** True when a read failed; its panel then shows no data. */
  readonly failed = computed(() =>
    [this.overview, this.daily, this.fleetDaily, this.subsystemValues, this.facetValues].some((r) =>
      r.failed(),
    ),
  );

  constructor() {
    super({ workspace: NO_WORKSPACE, config: {}, ui: historyOf(INITIAL_MONITORING_UI) });
  }

  protected reduce(state: MonitoringState, event: MonitoringEvent): MonitoringState {
    const set = (change: Partial<MonitoringUi>, key?: string): MonitoringState => {
      const ui = record(state.ui, { ...state.ui.present, ...change }, key);
      return ui === state.ui ? state : { ...state, ui };
    };
    const step = (ui: History<MonitoringUi>) => (ui === state.ui ? state : { ...state, ui });
    switch (event.type) {
      case 'opened': {
        const { workspace, config } = event;
        if (workspace === state.workspace && config === state.config) return state;
        return { ...state, workspace, config };
      }
      case 'scaleSet':
        return set({ scale: event.scale });
      case 'fleetFilterSet':
        return set({ fleetFilter: event.filter });
      case 'fleetSearchTyped':
        return set({ fleetQuery: event.query }, 'fleetQuery');
      case 'facetTabPicked':
        return set({ facet: event.field });
      case 'breakdownTabPicked':
        return set({ breakdown: event.tab });
      case 'recordsToggled':
        return set({ records: !this.recordsOpen() });
      case 'steppedBack':
        return step(undo(state.ui));
      case 'steppedForward':
        return step(redo(state.ui));
      case 'resetPressed':
        return step(record(state.ui, INITIAL_MONITORING_UI));
      default:
        return state;
    }
  }

  /** Events that change the scope navigate; the new URL then flows back into the selectors. */
  protected override handle(event: MonitoringEvent): void {
    if (event.type === 'morePressed') {
      this.parts[event.list].more(event.how);
      return;
    }
    if (event.type === 'explainPressed') {
      const v = this.verdict();
      void this.askPanel.ask(explainQuestion(v.headline, v.sub));
      return;
    }
    if (event.type === 'openIncidentPressed') {
      const ws = this.workspace();
      const v = this.verdict();
      const scope = this.url();
      const fromIso = new Date(this.fromSec() * 1000).toISOString();
      const toIso = new Date(this.toSec() * 1000).toISOString();
      const workflows = scope.workflows.length ? scope.workflows : this.activeIds();
      const severity = v.tone === 'danger' ? 'critical' : v.tone === 'warn' ? 'high' : 'medium';
      this.incidentCreator.open({
        workspaceSlug: ws.slug,
        title: v.headline,
        description: v.sub ?? '',
        severity,
        evidence: [
          {
            kind: scope.entity ? 'terminal' : 'attention_signal',
            workflowId: workflows.join(',') || null,
            entity: scope.entity ?? null,
            timeFrom: fromIso,
            timeTo: toIso,
            summary: v.headline,
            deepLinkQuery: buildDeepLinkQuery({
              ...scope,
              workflows: scope.workflows,
              from: fromIso,
              to: toIso,
            }),
          },
        ],
      });
      return;
    }
    if (event.type === 'fleetIncidentOpened') {
      const ws = this.workspace();
      const c = event.card;
      const fromIso = new Date(this.fromSec() * 1000).toISOString();
      const toIso = new Date(this.toSec() * 1000).toISOString();
      const wf = c.worstWorkflow ?? ws.workflows[0]?.dto.id ?? null;
      const ratioText = c.ratio !== null ? `${c.ratio.toFixed(1)}× usual` : c.state;
      const title = `${ws.entityLabel} ${c.terminal}: ${ratioText} (${c.events24h} events / 24h)`;
      this.incidentCreator.open({
        workspaceSlug: ws.slug,
        title,
        severity: c.state === 'critical' ? 'critical' : 'high',
        evidence: [
          {
            kind: 'terminal',
            workflowId: wf,
            entity: c.terminal,
            timeFrom: fromIso,
            timeTo: toIso,
            summary: title,
            deepLinkQuery: buildDeepLinkQuery({
              entity: c.terminal,
              workflows: wf ? [wf] : [],
              from: fromIso,
              to: toIso,
            }),
          },
        ],
      });
      return;
    }
    if (event.type === 'incidentViewed') {
      void this.router?.navigate(['/w', this.workspace().slug, 'incidents', event.incidentId]);
      return;
    }
    if (event.type === 'rowIncidentOpened') {
      const ws = this.workspace();
      const r = event.row;
      const snippet = (r.raw || '').slice(0, 120);
      this.incidentCreator.open({
        workspaceSlug: ws.slug,
        title: `${r.terminal ? `${r.terminal}: ` : ''}${r.workflow} event #${r.id}`,
        description: r.raw ?? '',
        severity: 'high',
        evidence: [
          {
            kind: 'record',
            workflowId: r.workflow,
            entity: r.terminal ?? null,
            recordId: String(r.id),
            timeFrom: r.ts ?? null,
            summary: snippet || `Row #${r.id}`,
            deepLinkQuery: buildDeepLinkQuery({
              workflows: r.workflow ? [r.workflow] : [],
              entity: r.terminal ?? undefined,
              row: String(r.id),
            }),
          },
        ],
      });
      return;
    }
    // A new scope drops what was picked inside the old one.
    const picks = { filters: [], row: undefined };
    switch (event.type) {
      case 'resetPressed':
        if (!drillStateEquals(this.url(), INITIAL_DRILL_STATE)) {
          this.drill.setState(INITIAL_DRILL_STATE);
        }
        break;
      case 'rangePicked':
        this.drill.patch({ ...iso(event), row: undefined });
        break;
      case 'workflowsPicked':
        this.drill.setWorkflows(event.workflows);
        break;
      case 'kpiPicked': {
        if (!event.id.startsWith('role:')) break;
        const ids = this.workspace()
          .workflows.filter((w) => w.role === event.id.slice(5))
          .map((w) => w.dto.id);
        const current = this.url().workflows;
        const same = current.length === ids.length && ids.every((id) => current.includes(id));
        this.drill.patch({ workflows: same ? [] : ids, ...picks });
        break;
      }
      case 'sourcePicked':
        this.drill.setEntity(event.source);
        break;
      case 'sourceToggled':
        this.drill.setEntity(this.url().entity === event.source ? undefined : event.source);
        break;
      case 'subsystemPicked': {
        const field = this.subsystem()?.field;
        if (field) this.drill.toggleDim(field, event.value);
        break;
      }
      case 'facetValuePicked':
        this.drill.toggleDim(this.facetField(), event.value);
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
      case 'mlDriverPicked': {
        const { workflow, terminal } = event.driver.dimensions;
        if (workflow && terminal) {
          this.drill.patch({ workflows: [workflow], entity: terminal, ...picks });
        } else if (terminal) {
          this.drill.setEntity(this.url().entity === terminal ? undefined : terminal);
        } else if (workflow) {
          this.drill.setWorkflows([workflow]);
        }
        break;
      }
      case 'mlAnomalyPicked': {
        const start = Math.floor(Date.parse(event.ts) / 1000);
        if (Number.isFinite(start)) {
          this.drill.patch({ ...iso({ from: start, to: start + 86_400 }), row: undefined });
        }
        break;
      }
      case 'latestBatchPicked':
        this.drill.patch({ from: event.from, to: event.to, row: undefined });
        break;
      case 'markersToggled':
        this.showMarkers.update((v) => !v);
        break;
      case 'markFormToggled':
        this.markError.set(null);
        this.markFormOpen.set(event.open);
        break;
      case 'changeMarked': {
        const ws = this.workspace().slug;
        if (!ws || !this.changesRepo) break;
        this.markSaving.set(true);
        this.markError.set(null);
        void this.changesRepo
          .create({
            workspace: ws,
            kind: event.kind,
            title: event.title.trim(),
            version: event.version?.trim() || null,
            ts: event.ts || this.defaultMarkerTs(),
            workflowIds: this.url().workflows.length ? this.url().workflows : null,
            entity: this.url().entity ?? null,
          })
          .then(() => {
            this.markSaving.set(false);
            this.markFormOpen.set(false);
            this.showMarkers.set(true);
            this.changesVersion.update((v) => v + 1);
          })
          .catch(() => {
            this.markSaving.set(false);
            this.markError.set('Could not save change marker.');
          });
        break;
      }
      case 'changeRemoved': {
        if (!this.changesRepo) break;
        void this.changesRepo
          .remove(event.id)
          .then(() => this.changesVersion.update((v) => v + 1))
          .catch(() => undefined);
        break;
      }
      case 'powerQuerySubmitted': {
        const parsed = parsePowerQuery(event.raw);
        this.drill.patch({
          entity: parsed.entity,
          workflows: parsed.workflows,
          filters: parsed.filters,
          q: parsed.q,
          row: undefined,
        });
        break;
      }
      case 'powerQueryNlAsked':
        void this.askPanel.ask(event.question);
        break;
      case 'patternPicked': {
        // Pick the longest literal segment (between <...> wildcards) to filter matching raw lines.
        const literals = event.cluster.template
          .split(/<[^>]+>/g)
          .map((s) => s.trim())
          .filter((s) => s.length >= 3)
          .sort((a, b) => b.length - a.length);
        const term = literals[0] ?? event.cluster.sample.slice(0, 48);
        this.drill.setSearch(term);
        break;
      }
    }
  }

  private countLook(workflows: string[], dim: string): Look | null {
    const source = this.url().entity;
    return workflows.length
      ? {
          workflows,
          metric: '',
          dim,
          filters: source ? [{ field: '@source', op: 'eq', value: source }] : [],
        }
      : null;
  }
}

const seconds = (isoTime: string | undefined) =>
  isoTime ? Math.floor(Date.parse(isoTime) / 1000) : 0;
const iso = (range: Range) => ({
  from: new Date(range.from * 1000).toISOString(),
  to: new Date(range.to * 1000).toISOString(),
});
