// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { RequestCache } from '../../data/request-cache';
import { RulesRepository } from '../../data/rules.repository';
import {
  dailyOutcomeChart,
  durationData,
  histogramOutcomeChart,
  ruleCards,
} from '../../graphs/rules';
import type { DurationMetric, RuleChartMode } from '../../ui/widgets/rule-trend';
import { DrillContext } from './drill-context';
import { loaded, sameRequest } from './query-read';
import { ruleWorkflowIds, type WorkspaceDef } from './workspace-resolver';

/** How many buckets a rule chart asks for. */
const RULE_BUCKETS = 120;
const DAY = 86_400;

export type WorkspaceFlowsEvent =
  | { type: 'opened'; workspace: WorkspaceDef }
  | { type: 'rulePicked'; key: string }
  | { type: 'modeSet'; mode: RuleChartMode }
  | { type: 'metricSet'; metric: DurationMetric }
  | { type: 'instancesToggled' }
  | { type: 'rangePicked'; from: number; to: number }
  | { type: 'rowOpened'; row: string };

export interface WorkspaceFlowsState {
  workspace: WorkspaceDef | null;
  ruleKey: string | null;
  mode: RuleChartMode | null;
  metric: DurationMetric;
  instances: boolean;
}

/**
 * The rules of a workspace's workflows over the dashboard's range: which rule is plotted, as durations or as
 * outcomes, and whether its flows are listed. The range and the open row are the URL's (`DrillContext`).
 */
@Injectable()
export class WorkspaceFlowsBloc extends Bloc<WorkspaceFlowsEvent, WorkspaceFlowsState> {
  private readonly rules = inject(RulesRepository);
  private readonly cache = inject(RequestCache);
  private readonly drill = inject(DrillContext);

  private readonly workflowIds = computed(
    () => {
      const ws = this.state().workspace;
      return ws ? ruleWorkflowIds(ws) : [];
    },
    { equal: sameRequest },
  );
  private readonly bounds = computed(() =>
    this.drill.bounds(this.state().workspace?.defaultRange ?? 'all'),
  );
  readonly fromSec = computed(() => seconds(this.bounds().fromIso));
  readonly toSec = computed(() => seconds(this.bounds().toIso));
  readonly untimed = computed(() => this.bounds().range === 'all');

  private readonly ruleList = loaded(
    resource({
      params: () => ({
        v: this.cache.version(),
        wfs: this.workflowIds(),
        from: this.bounds().fromIso,
        to: this.bounds().toIso,
      }),
      loader: ({ params }) => this.loadRules(params),
    }),
  );

  /** One tab per rule that has flows in the range; the rules with the most failed flows come first. */
  readonly tabs = computed(() =>
    (this.ruleList.value() ?? [])
      .filter((c) => c.count > 0)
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
          failRate: (failures / c.count) * 100,
        };
      })
      .sort((a, b) => b.failRate - a.failRate || b.total - a.total || a.rule.localeCompare(b.rule)),
  );

  /** The rule in the chart: the picked one, else the first. Null hides the section. */
  readonly plotted = computed(() => {
    const tabs = this.tabs();
    return tabs.find((t) => t.key === this.state().ruleKey) ?? tabs[0] ?? null;
  });
  readonly mode = computed<RuleChartMode>(
    () => this.state().mode ?? (this.plotted()?.kind === 'duration' ? 'duration' : 'matches'),
  );
  readonly metric = computed(() => this.state().metric);
  readonly instancesOpen = computed(() => this.state().instances);

  private readonly request = computed(
    () => {
      const rule = this.plotted();
      return rule
        ? {
            Workflow: rule.workflow,
            Rule: rule.rule,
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
        const request = this.request();
        return request && this.mode() === 'duration'
          ? { v: this.cache.version(), request }
          : undefined;
      },
      loader: async ({ params }) => {
        // The durations endpoint needs a From and To: with "All" the range is the days that have flows.
        let request = params.request;
        if (!request.From || !request.To) {
          const days = daysOf(await this.rules.ruleTotals({ ...request, By: 'day' }));
          if (!days) return null;
          request = { ...request, From: iso(days.from), To: iso(days.to) };
        }
        const d = durationData(
          await this.rules.ruleDurations({ ...request, Buckets: RULE_BUCKETS }),
        );
        return d.count.some((c) => c > 0) ? d : null;
      },
    }),
  );

  private readonly matches = loaded(
    resource({
      params: () => {
        const request = this.request();
        return request && this.mode() === 'matches'
          ? { v: this.cache.version(), request, from: this.fromSec(), to: this.toSec() }
          : undefined;
      },
      loader: async ({ params }) => {
        // Whole days come from the rule summaries; shorter ranges from the per-minute rollups.
        const timed = params.from > 0 && params.to > params.from;
        const daily = !timed || params.to - params.from >= 3 * DAY;
        if (!daily) {
          const chart = histogramOutcomeChart(
            await this.rules.ruleHistogram({
              ...params.request,
              By: 'outcome',
              Buckets: RULE_BUCKETS,
            }),
          );
          return chart.series.length ? chart : null;
        }
        const totals = await this.rules.ruleTotals({ ...params.request, By: 'day,outcome' });
        const range = timed ? { from: params.from, to: params.to } : daysOf(totals);
        if (!range) return null;
        const chart = dailyOutcomeChart(totals, range);
        return chart.series.length ? chart : null;
      },
    }),
  );

  readonly durationChart = computed(() => this.durations.value() ?? null);
  readonly matchesChart = computed(() => this.matches.value() ?? null);
  readonly chartLoading = computed(() => this.durations.loading() || this.matches.loading());

  constructor() {
    super({ workspace: null, ruleKey: null, mode: null, metric: 'avg', instances: false });
  }

  protected reduce(state: WorkspaceFlowsState, event: WorkspaceFlowsEvent): WorkspaceFlowsState {
    switch (event.type) {
      case 'opened':
        return event.workspace === state.workspace
          ? state
          : { ...state, workspace: event.workspace };
      case 'rulePicked':
        return { ...state, ruleKey: event.key, mode: null };
      case 'modeSet':
        return { ...state, mode: event.mode };
      case 'metricSet':
        return { ...state, metric: event.metric };
      case 'instancesToggled':
        return { ...state, instances: !state.instances };
      default:
        return state;
    }
  }

  protected override handle(event: WorkspaceFlowsEvent): void {
    switch (event.type) {
      case 'rangePicked':
        this.drill.zoom(iso(event.from), iso(event.to));
        break;
      case 'rowOpened':
        this.drill.openRow(event.row);
        break;
    }
  }

  private async loadRules(params: { wfs: string[]; from?: string; to?: string }) {
    if (!params.wfs.length) return [];
    const only = params.wfs.length === 1 ? params.wfs[0] : undefined;
    try {
      const list = (await this.rules.rules(only)).filter((r) => params.wfs.includes(r.workflow));
      if (!list.length) return [];
      const base = { Workflow: only, From: params.from, To: params.to };
      const [perRule, perOutcome] = await Promise.all([
        this.rules.ruleTotals({ ...base, By: 'workflow' }),
        this.rules.ruleTotals({ ...base, By: 'workflow,outcome' }),
      ]);
      const byWorkflow = new Map<string, typeof list>();
      for (const r of list) byWorkflow.set(r.workflow, [...(byWorkflow.get(r.workflow) ?? []), r]);
      return [...byWorkflow].flatMap(([wf, rules]) =>
        ruleCards(
          rules,
          perRule.filter((x) => x.workflow === wf),
          perOutcome.filter((x) => x.workflow === wf),
        ),
      );
    } catch {
      // The section is extra: without rule data it is left out.
      return [];
    }
  }
}

const seconds = (isoTime: string | undefined) =>
  isoTime ? Math.floor(Date.parse(isoTime) / 1000) : 0;
const iso = (sec: number) => new Date(sec * 1000).toISOString();

/** The first to the last day that has totals, as a range of whole days; null without any. */
function daysOf(totals: readonly { day?: string | null }[]): { from: number; to: number } | null {
  const days = totals
    .map((t) => (t.day ? Date.parse(t.day + 'T00:00:00Z') / 1000 : NaN))
    .filter((d) => Number.isFinite(d));
  if (!days.length) return null;
  return { from: Math.min(...days), to: Math.max(...days) + DAY };
}
