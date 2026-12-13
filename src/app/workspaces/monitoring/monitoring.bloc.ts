// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { AskPanel, explainQuestion } from '../../ai/ask-panel';
import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { History, historyOf, record, redo, undo } from '../../core/bloc/history';
import { DataClock } from '../../core/data-clock';
import { DetectionSettings } from '../../core/detection-settings';
import { thresholdsIn } from '../../overview/detection';
import { AnalyticsRepository } from '../../data/analytics.repository';
import { RequestCache } from '../../data/request-cache';
import { RulesRepository } from '../../data/rules.repository';
import {
  dailyOutcomeChart,
  durationData,
  histogramOutcomeChart,
  ruleCards,
} from '../../graphs/rules';
import type { RuleChartMode, DurationMetric } from '../../ui/widgets/rule-trend';
import { DrillContext, drillStateEquals, INITIAL_DRILL_STATE } from '../shared/drill-context';
import { loaded, queryRead, sameRequest } from '../shared/query-read';
import { resolveSemanticField } from '../shared/schema-introspect';
import { ruleWorkflowIds, WorkspaceDef } from '../shared/workspace-resolver';
import {
  activeFacetField,
  adaptiveMonitoringFacets,
  buildFleetCards,
  buildMonitoringKpis,
  buildMonitoringTimeline,
  buildMonitoringVerdict,
  DEFAULT_MONITORING_CONFIG,
  facetFootnote,
  facetQuery,
  facetRows,
  FleetHealthState,
  kpiWindow,
  MonitoringConfig,
  MonitoringScope,
  rowAttrs,
  ruleFocus,
} from './monitoring-model';

/** What the dashboard holds itself, with the app's own back and forward. The URL holds the scope. */
export interface MonitoringUi {
  scale: 'linear' | 'log';
  fleetFilter: 'all' | FleetHealthState;
  fleetQuery: string;
  facet: string | null;
  ruleKey: string | null;
  ruleChartMode: RuleChartMode | null;
  durationMetric: DurationMetric;
  /** The open tab of the "Breakdown" section. */
  breakdown: BreakdownTab;
  /** The records list is open. It opens by itself for a text search or an opened row. */
  records: boolean;
}

/** The tabs of the "Breakdown" section, under the main chart: by source, or by category value. */
export type BreakdownTab = 'fleet' | 'categories';

export const INITIAL_MONITORING_UI: MonitoringUi = {
  scale: 'linear',
  fleetFilter: 'all',
  fleetQuery: '',
  facet: null,
  ruleKey: null,
  ruleChartMode: null,
  durationMetric: 'p95',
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
  | { type: 'scaleSet'; scale: MonitoringUi['scale'] }
  | { type: 'fleetFilterSet'; filter: MonitoringUi['fleetFilter'] }
  | { type: 'fleetSearchTyped'; query: string }
  | { type: 'facetTabPicked'; field: string }
  | { type: 'ruleChartModeSet'; mode: RuleChartMode }
  | { type: 'durationMetricSet'; metric: DurationMetric }
  | { type: 'breakdownTabPicked'; tab: BreakdownTab }
  | { type: 'recordsToggled' }
  | { type: 'steppedBack' }
  | { type: 'steppedForward' }
  | { type: 'resetPressed' }
  | { type: 'rulePicked'; key: string }
  | ({ type: 'ruleRangePicked' } & Range)
  | ({ type: 'rangePicked' } & Range)
  | { type: 'workflowsPicked'; workflows: string[] }
  | { type: 'kpiPicked'; id: string }
  | { type: 'sourcePicked'; source?: string }
  | { type: 'sourceToggled'; source: string }
  | { type: 'subsystemPicked'; value: string }
  | { type: 'facetValuePicked'; value: string }
  | { type: 'searchTyped'; text: string }
  | { type: 'rowOpened'; row: string }
  | { type: 'rowClosed' };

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
  private readonly rules = inject(RulesRepository);
  private readonly cache = inject(RequestCache);
  private readonly clock = inject(DataClock);
  private readonly detection = inject(DetectionSettings);
  private readonly drill = inject(DrillContext);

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
      ruleBuckets: d.ruleBuckets,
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
  private readonly ruleWorkflowIds = computed(() => ruleWorkflowIds(this.workspace()), {
    equal: sameRequest,
  });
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
  readonly verdict = computed(() => buildMonitoringVerdict(this.workspace(), this.fleet()));
  readonly timeline = computed(() =>
    buildMonitoringTimeline(this.daily.value() ?? [], this.activeIds()),
  );
  readonly timelineLoading = this.daily.loading;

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
  readonly facetRows = computed(() =>
    facetRows(this.facetValues.value(), this.facetField(), this.url().filters),
  );
  readonly facetFootnote = computed(() =>
    facetFootnote(this.facetValues.value(), this.facetLabel()),
  );

  // Business flows and SLA rules.
  private readonly ruleList = loaded(
    resource({
      params: () => ({
        v: this.cache.version(),
        // The rules do not follow the workflow picker: a rule is not part of the workflow it runs on.
        wfs: this.ruleWorkflowIds(),
        from: this.bounds().fromIso,
        to: this.bounds().toIso,
        entity: this.url().entity,
      }),
      loader: ({ params }) => this.loadRules(params),
    }),
  );
  /** A text search or an opened row keeps the records list open, whatever the user picked. */
  readonly recordsHeld = computed(() => !!this.url().q || !!this.url().row);
  /** The records list shows: opened by the user, or held open by a search or an opened row. */
  readonly recordsOpen = computed(() => this.ui().records || this.recordsHeld());

  readonly ruleTabs = computed(() =>
    (this.ruleList.value() ?? [])
      .map((c) => {
        const failures = c.outcomes
          .filter((o) => o.outcome === 'failed' || o.outcome === 'timeout')
          .reduce((sum, o) => sum + o.count, 0);
        return {
          key: `rule:${c.rule.workflow}:${c.rule.name}`,
          workflow: c.rule.workflow,
          rule: c.rule.name,
          kind: c.rule.kind === 'duration' ? ('duration' as const) : ('sequence' as const),
          description: c.rule.description ?? null,
          total: c.count,
          failRate: c.count > 0 ? (failures / c.count) * 100 : 0,
        };
      })
      .sort(
        (a, b) =>
          (b.total > 0 ? 1 : 0) - (a.total > 0 ? 1 : 0) ||
          b.failRate - a.failRate ||
          b.total - a.total ||
          a.rule.localeCompare(b.rule),
      ),
  );

  private readonly focus = computed(() => ruleFocus(this.url().focus));
  /** The rule in the trend panel: the focused one, else the picked one, else the first. */
  readonly plottedRule = computed(() => {
    const tabs = this.ruleTabs();
    const find = (key: string | null | undefined) => tabs.find((t) => t.key === key);
    return find(this.focus()?.key) ?? find(this.ui().ruleKey) ?? tabs[0] ?? null;
  });
  readonly ruleChartMode = computed<RuleChartMode>(
    () =>
      this.ui().ruleChartMode ?? (this.plottedRule()?.kind === 'duration' ? 'duration' : 'matches'),
  );

  private readonly ruleRequest = computed(
    () => {
      const rule = this.plottedRule();
      return rule
        ? {
            Workflow: rule.workflow,
            Rule: rule.rule,
            Terminal: this.url().entity,
            From: this.bounds().fromIso,
            To: this.bounds().toIso,
          }
        : null;
    },
    { equal: sameRequest },
  );
  private readonly durations = loaded(
    resource({
      params: () => {
        const request = this.ruleRequest();
        return request && this.ruleChartMode() === 'duration'
          ? { v: this.cache.version(), request, buckets: this.config().ruleBuckets }
          : undefined;
      },
      loader: async ({ params }) => {
        const d = durationData(
          await this.rules.ruleDurations({ ...params.request, Buckets: params.buckets }),
        );
        return d.count.some((c) => c > 0) ? d : null;
      },
    }),
  );
  private readonly matches = loaded(
    resource({
      params: () => {
        const request = this.ruleRequest();
        return request && this.ruleChartMode() === 'matches'
          ? {
              v: this.cache.version(),
              request,
              buckets: this.config().ruleBuckets,
              from: this.fromSec(),
              to: this.toSec(),
              seconds: this.bounds().seconds,
            }
          : undefined;
      },
      loader: async ({ params }) => {
        // Whole days come from the rule summaries; shorter ranges from the per-minute rollups.
        const daily = params.seconds >= 3 * 86_400 && params.from > 0 && params.to > params.from;
        const chart = daily
          ? dailyOutcomeChart(
              await this.rules.ruleTotals({ ...params.request, By: 'day,outcome' }),
              { from: params.from, to: params.to },
            )
          : histogramOutcomeChart(
              await this.rules.ruleHistogram({
                ...params.request,
                By: 'outcome',
                Buckets: params.buckets,
              }),
            );
        return chart.series.length ? chart : null;
      },
    }),
  );
  readonly durationChart = computed(() => this.durations.value() ?? null);
  readonly matchesChart = computed(() => this.matches.value() ?? null);
  readonly ruleChartLoading = computed(() => this.durations.loading() || this.matches.loading());

  // The log stream.
  readonly ruleName = computed(() => this.focus()?.rule);
  readonly rowWorkflows = computed(() => this.focus()?.workflow || this.activeIds().join(','));
  readonly rowAttrs = computed(() => (this.ruleName() ? undefined : rowAttrs(this.url().filters)));

  /** True when a read failed; its panel then shows no data. */
  readonly failed = computed(() =>
    [
      this.overview,
      this.daily,
      this.fleetDaily,
      this.subsystemValues,
      this.facetValues,
      this.durations,
      this.matches,
    ].some((r) => r.failed()),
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
      case 'ruleChartModeSet':
        return set({ ruleChartMode: event.mode });
      case 'durationMetricSet':
        return set({ durationMetric: event.metric });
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
      // Picking a rule also moves the URL's focus, so it is the browser's step, not one of the app's.
      case 'rulePicked': {
        const present = { ...state.ui.present, ruleKey: event.key, ruleChartMode: null };
        return { ...state, ui: { ...state.ui, present, key: null } };
      }
      default:
        return state;
    }
  }

  /** Events that change the scope navigate; the new URL then flows back into the selectors. */
  protected override handle(event: MonitoringEvent): void {
    if (event.type === 'explainPressed') {
      const v = this.verdict();
      void this.askPanel.ask(explainQuestion(v.headline, v.sub));
      return;
    }
    // A new scope drops what was picked inside the old one.
    const picks = { filters: [], focus: undefined, row: undefined };
    switch (event.type) {
      case 'resetPressed':
        if (!drillStateEquals(this.url(), INITIAL_DRILL_STATE)) {
          this.drill.setState(INITIAL_DRILL_STATE);
        }
        break;
      case 'rulePicked':
        this.drill.setFocus(this.url().focus === event.key ? undefined : event.key);
        break;
      case 'ruleRangePicked':
        this.drill.patch({
          ...iso(event),
          focus: this.plottedRule()?.key,
          filters: [],
          row: undefined,
        });
        break;
      case 'rangePicked':
        this.drill.patch({ ...iso(event), focus: undefined, row: undefined });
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
    }
  }

  private async loadRules(params: { wfs: string[]; from?: string; to?: string; entity?: string }) {
    if (!params.wfs.length) return [];
    const only = params.wfs.length === 1 ? params.wfs[0] : undefined;
    try {
      const list = (await this.rules.rules(only)).filter((r) => params.wfs.includes(r.workflow));
      if (!list.length) return [];
      const base = { Workflow: only, Terminal: params.entity, From: params.from, To: params.to };
      const [perRule, perOutcome] = await Promise.all([
        this.rules.ruleTotals({ ...base, By: 'workflow' }),
        this.rules.ruleTotals({ ...base, By: 'workflow,outcome' }),
      ]);
      const byWorkflow = new Map<string, typeof list>();
      for (const r of list) {
        byWorkflow.set(r.workflow, [...(byWorkflow.get(r.workflow) ?? []), r]);
      }
      return [...byWorkflow].flatMap(([wf, rules]) =>
        ruleCards(
          rules,
          perRule.filter((x) => x.workflow === wf),
          perOutcome.filter((x) => x.workflow === wf),
        ),
      );
    } catch {
      // The rule panel is extra: without rule data it is left out.
      return [];
    }
  }
}

const seconds = (isoTime: string | undefined) =>
  isoTime ? Math.floor(Date.parse(isoTime) / 1000) : 0;
const iso = (range: Range) => ({
  from: new Date(range.from * 1000).toISOString(),
  to: new Date(range.to * 1000).toISOString(),
});
