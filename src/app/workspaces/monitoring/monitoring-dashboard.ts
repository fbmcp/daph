// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { Api } from '../../api/generated/api';
import { queryAnalytics } from '../../api/generated/functions';
import type { RuleDto } from '../../api/generated/models';
import { DurationChart } from '../../charts/duration-chart';
import { TimeChart } from '../../charts/time-chart';
import { DataService } from '../../core/data';
import { DataClock } from '../../core/data-clock';
import { plural } from '../../core/dataset';
import { FleetSpark } from '../../fleet/fleet-spark';
import { RowDrawer } from '../../graphs/row-drawer';
import { RowsTable } from '../../graphs/rows-table';
import {
  dailyOutcomeChart,
  durationData,
  formatDuration,
  histogramOutcomeChart,
  ruleCards as buildRuleCards,
} from '../../graphs/rules';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import {
  cloneDrillState,
  DrillContext,
  DrillState,
  drillStateEquals,
  INITIAL_DRILL_STATE,
  toQueryFilters,
} from '../shared/drill-context';
import { FacetPanel, FacetRow } from '../shared/facet-panel';
import { GroupFilter } from '../shared/group-filter';
import { KpiRibbon } from '../shared/kpi-ribbon';
import { resolveSemanticField } from '../shared/schema-introspect';
import { SelectionHistory } from '../shared/selection-history';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { WorkflowPicker } from '../../ui/workflow-picker';
import {
  adaptiveMonitoringFacets,
  buildFleetCards,
  buildMonitoringKpis,
  buildMonitoringTimeline,
  buildMonitoringVerdict,
  FleetHealthState,
} from './monitoring-model';

const NUM = new Intl.NumberFormat();

interface MonitoringUiState {
  scale: 'linear' | 'log';
  fleetFilter: 'all' | FleetHealthState;
  fleetQuery: string;
  pickedFacet: string | null;
  pickedRuleKey: string | null;
  ruleChartMode: 'duration' | 'matches' | null;
  durationMetric: 'avg' | 'p95' | 'max';
}

interface MonitoringSnapshot {
  drill: DrillState;
  ui: MonitoringUiState;
}

const INITIAL_MONITORING_UI_STATE: MonitoringUiState = {
  scale: 'linear',
  fleetFilter: 'all',
  fleetQuery: '',
  pickedFacet: null,
  pickedRuleKey: null,
  ruleChartMode: null,
  durationMetric: 'p95',
};

function monitoringUiEquals(a: MonitoringUiState, b: MonitoringUiState): boolean {
  return (
    a.scale === b.scale &&
    a.fleetFilter === b.fleetFilter &&
    a.fleetQuery === b.fleetQuery &&
    a.pickedFacet === b.pickedFacet &&
    a.pickedRuleKey === b.pickedRuleKey &&
    a.ruleChartMode === b.ruleChartMode &&
    a.durationMetric === b.durationMetric
  );
}

function monitoringSnapshotEquals(a: MonitoringSnapshot, b: MonitoringSnapshot): boolean {
  return drillStateEquals(a.drill, b.drill) && monitoringUiEquals(a.ui, b.ui);
}

function cloneMonitoringSnapshot(s: MonitoringSnapshot): MonitoringSnapshot {
  return {
    drill: cloneDrillState(s.drill),
    ui: { ...s.ui },
  };
}

/**
 * Dedicated Monitoring NOC Console (`preset: "monitoring"`):
 * Designed for fleet logs & telemetry.
 * Supports multi-dimensional triage across Fleet -> Dates -> Signal -> Subsystem -> Technical Facets -> SLA Rules -> Raw Log Line.
 */
@Component({
  selector: 'app-monitoring-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DrillBreadcrumbBar,
    KpiRibbon,
    TimeChart,
    DurationChart,
    FleetSpark,
    FacetPanel,
    GroupFilter,
    RowsTable,
    RowDrawer,
    WorkflowPicker,
  ],
  template: `
    <app-drill-breadcrumb-bar
      [workspace]="workspace()"
      [entities]="terminalNames()"
      [showTime]="true"
      [showHistory]="true"
      [canBack]="history.canBack()"
      [canForward]="history.canForward()"
      [showReset]="true"
      [canReset]="canReset()"
      (back)="onHistoryBack()"
      (forward)="onHistoryForward()"
      (resetAll)="onReset()"
    />

    <!-- Workflow filter: pick a group, then one or more signals, or a saved group -->
    <div class="wf-filter" role="group" aria-label="Workflow filter">
      @if (hasGroups()) {
        <span class="faint wf-label">Groups</span>
        <app-group-filter
          [workflows]="groupItems()"
          [selected]="drill.state().workflows"
          (selectedChange)="onWorkflowsChange($event)"
          manageHref="/settings/groups"
        />
        <span class="wf-sep" aria-hidden="true"></span>
      }
      <span class="faint wf-label">Workflows</span>
      <app-workflow-picker
        [workflows]="allWfIds()"
        [selected]="drill.state().workflows"
        (selectedChange)="onWorkflowsChange($event)"
      />
      <span class="muted wf-count">
        {{
          drill.state().workflows.length
            ? drill.state().workflows.length + ' of ' + allWfIds().length
            : 'All ' + allWfIds().length
        }}
      </span>
    </div>

    <!-- Verdict banner -->
    <section class="verdict" [attr.data-tone]="verdict().tone" role="status">
      <div class="v-main">
        <span class="v-dot"></span>
        <div>
          <strong>{{ verdict().headline }}</strong>
          <p class="muted v-sub">{{ verdict().sub }}</p>
        </div>
      </div>
      <div class="v-signals">
        @for (w of workspace().workflows; track w.dto.id) {
          <button
            type="button"
            class="sig-pill mono"
            [class.on]="drill.state().workflows.includes(w.dto.id)"
            (click)="onToggleWorkflow(w.dto.id)"
          >
            {{ shortWf(w.dto.id) }}
          </button>
        }
      </div>
    </section>

    <!-- Severity KPI Ribbon -->
    <app-kpi-ribbon [items]="kpis()" (pick)="onKpiPick($event)" />

    <!-- Row 1: Multi-Signal Timeline (~58%) + Fleet Health Matrix (~42%) -->
    <div class="row-1">
      <section class="panel timeline-panel">
        <header class="p-head">
          <div>
            <h2>Multi-signal timeline</h2>
            <p class="faint sub">
              Drag to zoom into an incident window or click a bucket to slice all panels.
            </p>
          </div>
          <div class="seg-mini">
            <button type="button" [class.on]="scale() === 'linear'" (click)="setScale('linear')">
              Linear
            </button>
            <button type="button" [class.on]="scale() === 'log'" (click)="setScale('log')">
              Log
            </button>
          </div>
        </header>
        @if (timelineData(); as td) {
          <app-time-chart
            [data]="td"
            [scale]="scale()"
            (bucketClick)="onBucketClick($event)"
            (rangeSelect)="onRangeSelect($event)"
          />
        } @else if (dailyTotals.isLoading()) {
          <div class="skeleton" style="height: 240px"></div>
        } @else {
          <p class="muted empty">No events in this time window.</p>
        }
      </section>

      <section class="panel fleet-panel">
        <header class="p-head">
          <div>
            <h2>{{ plural(workspace().entityLabel) }} fleet ({{ fleetCards().length }})</h2>
            <p class="faint sub">Click any {{ workspace().entityLabel }} to isolate its logs &amp; faults.</p>
          </div>
          <input
            type="search"
            class="input small fleet-search"
            [placeholder]="'Find ' + plural(workspace().entityLabel) + '…'"
            [value]="fleetQuery()"
            (input)="setFleetQuery($any($event.target).value)"
          />
        </header>
        <div class="state-pills">
          @for (st of states; track st) {
            <button
              type="button"
              [class.on]="fleetFilter() === st"
              (click)="setFleetFilter(st)"
            >
              {{ st === 'all' ? 'All' : st }}
            </button>
          }
        </div>
        <div class="fleet-grid">
          @for (c of visibleFleet(); track c.terminal) {
            <button
              type="button"
              class="fleet-tile"
              [attr.data-state]="c.state"
              [class.active]="drill.state().entity === c.terminal"
              (click)="toggleTerminal(c.terminal)"
            >
              <div class="fleet-top">
                <span class="mono fleet-id">{{ c.terminal }}</span>
                <span class="mono fleet-ratio">
                  {{ c.ratio ? c.ratio.toFixed(1) + '×' : fmt(c.events24h) }}
                </span>
              </div>
              <div class="fleet-mid">
                <span class="mono fleet-cnt">{{ fmt(c.events24h) }}</span>
                @if (c.spark.length >= 2) {
                  <app-fleet-spark [days]="c.spark" [usual]="c.usualDay" />
                }
              </div>
              <span class="faint fleet-wf mono">
                {{ c.worstWorkflow ? shortWf(c.worstWorkflow) : 'Normal' }}
              </span>
            </button>
          } @empty {
            <p class="muted empty">No {{ plural(workspace().entityLabel) }} match this filter.</p>
          }
        </div>
      </section>
    </div>

    <!-- Row 2: 2-column Root-Cause Multi-Dimensional Explorer -->
    <div class="row-2">
      @if (subsystemField(); as sf) {
        <app-facet-panel
          [title]="sf.label"
          subtitle="Click to cross-filter fleet, timeline &amp; logs"
          [rows]="subsystemRows()"
          [loading]="subsystemQuery.isLoading()"
          (pick)="drill.toggleDim(sf.field, $event)"
        />
      }

      <section class="panel tech-panel">
        <div class="tech-tabs" role="tablist" aria-label="Technical breakdown facets">
          @for (f of techFacets(); track f.field) {
            <button
              type="button"
              role="tab"
              [class.on]="activeFacetField() === f.field"
              (click)="setPickedFacet(f.field)"
            >
              {{ f.label }}
            </button>
          }
        </div>
        <app-facet-panel
          [title]="activeFacetLabel()"
          subtitle="Adaptive technical dimension"
          [rows]="techRows()"
          [loading]="techQuery.isLoading()"
          [emptyText]="'No populated ' + activeFacetLabel() + ' values in this window.'"
          [footnote]="techFootnote()"
          (pick)="drill.toggleDim(activeFacetField(), $event)"
        />
      </section>
    </div>

    <!-- Row 2.5: Rule Measurements & Sequence Trends over Time -->
    @if (plottedRule(); as pr) {
      <section class="panel rule-chart-panel">
        <header class="p-head">
          <div>
            <h2>
              Rule trend · <span class="mono">{{ pr.rule }}</span>
              <span class="kind-pill mono">{{ pr.kind }}</span>
            </h2>
            <p class="faint sub">
              {{
                pr.description ||
                  (pr.kind === 'duration'
                    ? 'Measured duration between start and end events over time.'
                    : 'Matched sequence counts by outcome over time.')
              }}
              Click any bar or drag a range to filter the log stream below to those instances.
            </p>
          </div>
          <div class="rule-chart-controls">
            <div class="seg-mini" role="group" aria-label="Rule chart metric">
              <button
                type="button"
                [class.on]="activeRuleChartMode() === 'duration'"
                (click)="setRuleChartMode('duration')"
              >
                Duration
              </button>
              <button
                type="button"
                [class.on]="activeRuleChartMode() === 'matches'"
                (click)="setRuleChartMode('matches')"
              >
                Matches
              </button>
            </div>
            @if (activeRuleChartMode() === 'duration') {
              <div class="seg-mini" role="group" aria-label="Duration bar metric">
                <button
                  type="button"
                  [class.on]="durationMetric() === 'avg'"
                  (click)="setDurationMetric('avg')"
                >
                  Avg
                </button>
                <button
                  type="button"
                  [class.on]="durationMetric() === 'p95'"
                  (click)="setDurationMetric('p95')"
                >
                  p95
                </button>
                <button
                  type="button"
                  [class.on]="durationMetric() === 'max'"
                  (click)="setDurationMetric('max')"
                >
                  Max
                </button>
              </div>
            }
          </div>
        </header>

        <div class="rule-tabs" role="tablist" aria-label="Configured rules">
          @for (rc of ruleCards(); track rc.key) {
            <button
              type="button"
              role="tab"
              class="mono"
              [class.on]="pr.key === rc.key"
              (click)="selectPlottedRule(rc.workflow, rc.rule)"
            >
              {{ rc.rule }}
              <span class="tab-cnt">{{ fmt(rc.total) }}</span>
            </button>
          }
        </div>

        @if (activeRuleChartMode() === 'duration') {
          @if (ruleDurationChart(); as rd) {
            <app-duration-chart
              [data]="rd"
              mode="bars"
              [metric]="durationMetric()"
              [height]="220"
              (bucketClick)="onRuleBucketClick($event)"
              (rangeSelect)="onRuleRangeSelect($event)"
            />
          } @else if (ruleDurationRes.isLoading()) {
            <div class="skeleton" style="height: 220px"></div>
          } @else {
            <p class="muted empty">No timed instances for {{ pr.rule }} in this window.</p>
          }
        } @else {
          @if (ruleOutcomeChart(); as ro) {
            <app-time-chart
              [data]="ro"
              [height]="220"
              (bucketClick)="onRuleBucketClick($event)"
              (rangeSelect)="onRuleRangeSelect($event)"
            />
          } @else if (ruleOutcomeRes.isLoading()) {
            <div class="skeleton" style="height: 220px"></div>
          } @else {
            <p class="muted empty">No matched flows for {{ pr.rule }} in this window.</p>
          }
        }
      </section>
    }

    <!-- Row 3: Live Drill-Down Log Stream & Slide-Over Inspector -->
    <section class="panel log-panel">
      <div class="panel-head">
        <div>
          <h2>
            {{ activeRuleName() ? 'Flow instances · ' + activeRuleName() : 'Log stream' }}
          </h2>
          <p class="faint sub">
            Showing matching lines for all active dimensions. Click any line for raw XML trace &amp; ±5 min context.
          </p>
        </div>
        <input
          type="search"
          class="input small search"
          placeholder="Search raw log text…"
          aria-label="Search raw log text"
          [value]="drill.state().q ?? ''"
          (input)="drill.setSearch($any($event.target).value)"
        />
      </div>
      <app-rows-table
        [workflow]="rowWorkflowParam()"
        [rule]="activeRuleName()"
        [from]="fromSec()"
        [to]="toSec()"
        [terminal]="drill.state().entity"
        [sourceLabel]="plural(workspace().entityLabel)"
        [attrs]="rowAttrs()"
        [text]="drill.state().q ?? ''"
        [selected]="drill.state().row"
        (open)="drill.openRow($event)"
      />
    </section>

    @if (drill.state().row; as rid) {
      <app-row-drawer
        [rowId]="rid"
        [sourceLabel]="plural(workspace().entityLabel)"
        (closed)="drill.closeRow()"
        (openRow)="drill.openRow($event)"
        (showTerminal)="drill.setEntity($event)"
      />
    }
  `,
  styles: `
    .wf-filter {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding: 8px 14px;
      margin-bottom: 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
    }
    .wf-sep {
      width: 1px;
      height: 20px;
      background: var(--line);
      margin: 0 2px;
    }
    .wf-label {
      font-size: 12px;
    }
    .wf-count {
      font-size: 11.5px;
    }
    .verdict {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
      padding: 12px 16px;
      margin-bottom: 14px;
      border: 1px solid var(--line);
      border-left: 4px solid var(--fg-3);
      border-radius: var(--r-md);
      background: var(--surface);
    }
    .verdict[data-tone='danger'] {
      border-left-color: var(--danger);
    }
    .verdict[data-tone='warn'] {
      border-left-color: var(--warn);
    }
    .verdict[data-tone='ok'] {
      border-left-color: var(--ok);
    }
    .v-main {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .v-dot {
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--ok);
      flex-shrink: 0;
    }
    .verdict[data-tone='danger'] .v-dot {
      background: var(--danger);
    }
    .verdict[data-tone='warn'] .v-dot {
      background: var(--warn);
    }
    .v-sub {
      margin: 2px 0 0;
      font-size: 12px;
    }
    .v-signals {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .sig-pill {
      padding: 3px 8px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--bg);
      font-size: 11px;
      cursor: pointer;
    }
    .sig-pill.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .row-1 {
      display: grid;
      grid-template-columns: minmax(0, 1.38fr) minmax(0, 1fr);
      gap: 14px;
      margin-bottom: 14px;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }
    @media (max-width: 1080px) {
      .row-1,
      .row-2 {
        grid-template-columns: 1fr;
      }
    }
    .timeline-panel,
    .fleet-panel,
    .rules-panel {
      padding: 14px;
    }
    .p-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
    }
    .sub {
      margin: 2px 0 0;
      font-size: 11.5px;
    }
    .seg-mini {
      display: inline-flex;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      overflow: hidden;
    }
    .seg-mini button {
      border: 0;
      background: transparent;
      padding: 3px 8px;
      font-size: 11.5px;
      cursor: pointer;
    }
    .seg-mini button.on {
      background: var(--accent);
      color: var(--accent-fg);
    }
    .fleet-search {
      width: 130px;
    }
    .state-pills {
      display: flex;
      gap: 4px;
      margin-bottom: 10px;
    }
    .state-pills button {
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--bg);
      padding: 2px 9px;
      font-size: 11.5px;
      text-transform: capitalize;
      cursor: pointer;
    }
    .state-pills button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .fleet-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 8px;
      max-height: 240px;
      overflow-y: auto;
    }
    .fleet-tile {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 9px 10px;
      border: 1px solid var(--line);
      border-top: 3px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--bg);
      text-align: left;
      cursor: pointer;
    }
    .fleet-tile:hover {
      background: var(--hover);
    }
    .fleet-tile.active {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .fleet-tile[data-state='critical'] {
      border-top-color: var(--danger);
    }
    .fleet-tile[data-state='elevated'] {
      border-top-color: var(--warn);
    }
    .fleet-tile[data-state='quiet'] {
      border-top-style: dashed;
      border-top-color: var(--warn);
    }
    .fleet-tile[data-state='healthy'] {
      border-top-color: var(--ok);
    }
    .fleet-top,
    .fleet-mid {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .fleet-id {
      font-weight: 600;
      font-size: 12.5px;
    }
    .fleet-ratio {
      font-size: 11px;
      color: var(--fg-2);
    }
    .fleet-cnt {
      font-size: 14px;
      font-weight: 600;
    }
    .fleet-wf {
      font-size: 10.5px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tech-panel {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .tech-panel app-facet-panel {
      border: 0;
      box-shadow: none;
    }
    .tech-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 10px 14px 0;
    }
    .tech-tabs button {
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 2px 8px;
      font-size: 11px;
      cursor: pointer;
    }
    .tech-tabs button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .rule-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .rule-btn {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      text-align: left;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .rule-btn:hover {
      background: var(--hover);
    }
    .rule-btn.active {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .rule-btn.inactive {
      opacity: 0.65;
    }
    .no-flows-note {
      font-size: 11.5px;
      margin: 0 0 10px;
    }
    .r-top,
    .r-meta {
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
    }
    .r-name {
      font-weight: 600;
    }
    .r-fail.bad {
      color: var(--danger);
      font-weight: 600;
    }
    .r-fail.warn {
      color: var(--warn);
      font-weight: 600;
    }
    .r-fail.ok {
      color: var(--ok);
      font-weight: 600;
    }
    .r-bar {
      display: flex;
      height: 5px;
      border-radius: 999px;
      overflow: hidden;
      background: var(--line);
    }
    .ok-seg {
      background: var(--ok);
    }
    .warn-seg {
      background: var(--warn);
    }
    .bad-seg {
      background: var(--danger);
    }
    .other-seg {
      background: var(--fg-3);
    }
    .rule-chart-panel {
      padding: 14px;
      margin-bottom: 14px;
    }
    .kind-pill {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 7px;
      border: 1px solid var(--line);
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 500;
      color: var(--fg-2);
      vertical-align: middle;
    }
    .rule-chart-controls {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .rule-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 10px;
    }
    .rule-tabs button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 3px 9px;
      font-size: 11.5px;
      cursor: pointer;
    }
    .rule-tabs button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .rule-tabs .tab-cnt {
      opacity: 0.7;
      font-size: 10.5px;
    }
    .log-panel {
      overflow: hidden;
    }
    .search {
      width: 240px;
    }
    .empty {
      font-size: 12.5px;
      margin: 16px 0;
    }
  `,
})
export class MonitoringDashboard {
  private readonly api = inject(Api);
  private readonly data = inject(DataService);
  private readonly clock = inject(DataClock);
  protected readonly drill = inject(DrillContext);

  readonly workspace = input.required<WorkspaceDef>();
  protected readonly plural = plural;

  protected readonly fmt = (n: number) => NUM.format(Math.round(n));
  protected readonly states: readonly ('all' | FleetHealthState)[] = [
    'all',
    'critical',
    'elevated',
    'quiet',
    'healthy',
  ];
  protected readonly scale = signal<'linear' | 'log'>(INITIAL_MONITORING_UI_STATE.scale);
  protected readonly fleetFilter = signal<'all' | FleetHealthState>(
    INITIAL_MONITORING_UI_STATE.fleetFilter,
  );
  protected readonly fleetQuery = signal(INITIAL_MONITORING_UI_STATE.fleetQuery);
  protected readonly pickedFacet = signal<string | null>(INITIAL_MONITORING_UI_STATE.pickedFacet);
  protected readonly pickedRuleKey = signal<string | null>(
    INITIAL_MONITORING_UI_STATE.pickedRuleKey,
  );
  protected readonly ruleChartMode = signal<'duration' | 'matches' | null>(
    INITIAL_MONITORING_UI_STATE.ruleChartMode,
  );
  protected readonly durationMetric = signal<'avg' | 'p95' | 'max'>(
    INITIAL_MONITORING_UI_STATE.durationMetric,
  );

  private lastWorkspaceSlug: string | null = null;
  protected readonly history = new SelectionHistory<MonitoringSnapshot>(
    { drill: INITIAL_DRILL_STATE, ui: INITIAL_MONITORING_UI_STATE },
    monitoringSnapshotEquals,
    cloneMonitoringSnapshot,
  );

  protected readonly canReset = computed(
    () =>
      !drillStateEquals(this.drill.state(), INITIAL_DRILL_STATE) ||
      !monitoringUiEquals(this.currentUi(), INITIAL_MONITORING_UI_STATE),
  );

  constructor() {
    effect(() => {
      const drill = this.drill.state();
      const slug = this.workspace().slug;
      untracked(() => {
        if (this.lastWorkspaceSlug !== slug) {
          this.lastWorkspaceSlug = slug;
          this.applyUi(INITIAL_MONITORING_UI_STATE);
          this.history.reinitialize({
            drill: cloneDrillState(drill),
            ui: { ...INITIAL_MONITORING_UI_STATE },
          });
          return;
        }
        const cur = this.history.current();
        const observed: MonitoringSnapshot = {
          drill: cloneDrillState(drill),
          ui: this.currentUi(),
        };
        const onlyQChanged =
          drill.q !== cur.drill.q &&
          drillStateEquals({ ...drill, q: cur.drill.q }, cur.drill) &&
          monitoringUiEquals(observed.ui, cur.ui);
        this.history.syncExternal(observed, onlyQChanged ? 'q' : undefined);
      });
    });
  }

  private currentUi(): MonitoringUiState {
    return {
      scale: this.scale(),
      fleetFilter: this.fleetFilter(),
      fleetQuery: this.fleetQuery(),
      pickedFacet: this.pickedFacet(),
      pickedRuleKey: this.pickedRuleKey(),
      ruleChartMode: this.ruleChartMode(),
      durationMetric: this.durationMetric(),
    };
  }

  private applyUi(ui: MonitoringUiState): void {
    this.scale.set(ui.scale);
    this.fleetFilter.set(ui.fleetFilter);
    this.fleetQuery.set(ui.fleetQuery);
    this.pickedFacet.set(ui.pickedFacet);
    this.pickedRuleKey.set(ui.pickedRuleKey);
    this.ruleChartMode.set(ui.ruleChartMode);
    this.durationMetric.set(ui.durationMetric);
  }

  private recordUiStep(coalesceKey?: string): void {
    this.history.push(
      { drill: cloneDrillState(this.drill.state()), ui: this.currentUi() },
      coalesceKey,
    );
  }

  protected setScale(value: 'linear' | 'log'): void {
    if (this.scale() === value) return;
    this.scale.set(value);
    this.recordUiStep();
  }

  protected setFleetFilter(value: 'all' | FleetHealthState): void {
    if (this.fleetFilter() === value) return;
    this.fleetFilter.set(value);
    this.recordUiStep();
  }

  protected setFleetQuery(value: string): void {
    if (this.fleetQuery() === value) return;
    this.fleetQuery.set(value);
    this.recordUiStep('fleetQuery');
  }

  protected setPickedFacet(field: string): void {
    if (this.pickedFacet() === field) return;
    this.pickedFacet.set(field);
    this.recordUiStep();
  }

  protected setRuleChartMode(mode: 'duration' | 'matches'): void {
    if (this.ruleChartMode() === mode) return;
    this.ruleChartMode.set(mode);
    this.recordUiStep();
  }

  protected setDurationMetric(metric: 'avg' | 'p95' | 'max'): void {
    if (this.durationMetric() === metric) return;
    this.durationMetric.set(metric);
    this.recordUiStep();
  }

  protected onHistoryBack(): void {
    const snap = this.history.back();
    if (!snap) return;
    this.applyUi(snap.ui);
    if (!drillStateEquals(snap.drill, this.drill.state())) {
      this.drill.setState(snap.drill, { replaceUrl: true });
    }
  }

  protected onHistoryForward(): void {
    const snap = this.history.forward();
    if (!snap) return;
    this.applyUi(snap.ui);
    if (!drillStateEquals(snap.drill, this.drill.state())) {
      this.drill.setState(snap.drill, { replaceUrl: true });
    }
  }

  protected onReset(): void {
    if (!this.canReset()) return;
    const initial: MonitoringSnapshot = {
      drill: cloneDrillState(INITIAL_DRILL_STATE),
      ui: { ...INITIAL_MONITORING_UI_STATE },
    };
    this.history.push(initial);
    this.applyUi(initial.ui);
    if (!drillStateEquals(initial.drill, this.drill.state())) {
      this.drill.setState(initial.drill);
    }
  }

  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  protected readonly fromSec = computed(() =>
    this.bounds().fromIso ? Math.floor(Date.parse(this.bounds().fromIso!) / 1000) : 0,
  );
  protected readonly toSec = computed(() =>
    this.bounds().toIso ? Math.floor(Date.parse(this.bounds().toIso!) / 1000) : 0,
  );

  protected readonly allWfIds = computed(() => this.workspace().workflows.map((w) => w.dto.id));
  protected readonly groupItems = computed(() =>
    this.workspace().workflows.map((w) => ({ id: w.dto.id, group: w.dataset.group })),
  );
  protected readonly hasGroups = computed(() =>
    this.workspace().workflows.some((w) => !!w.dataset.group?.trim()),
  );
  protected readonly activeWfIds = computed(() => {
    const picked = this.drill.state().workflows;
    return picked.length ? picked.filter((id) => this.allWfIds().includes(id)) : this.allWfIds();
  });

  // 1. Overview (24h vs 14d baseline per workflow & terminal)
  protected readonly overview = resource({
    params: () => ({ v: this.data.version(), at: this.clock.at() }),
    loader: ({ params }) =>
      this.data.overview({ at: new Date(params.at * 1000).toISOString() }),
  });

  // 2. Daily summaries for timeline + fleet sparklines
  protected readonly dailyTotals = resource({
    params: () => ({
      v: this.data.version(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      entity: this.drill.state().entity,
    }),
    loader: ({ params }) =>
      this.data.totals({
        By: 'workflow,day',
        From: params.from,
        To: params.to,
        Terminal: params.entity,
        PageSize: 500,
      }),
  });

  protected readonly fleetDailyTotals = resource({
    params: () => ({
      v: this.data.version(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: ({ params }) =>
      this.data.totals({
        By: 'workflow,terminal,day',
        From: params.from,
        To: params.to,
        PageSize: 500,
      }),
  });

  protected readonly wsOverview = computed(() => {
    const ids = new Set(this.allWfIds());
    return (this.overview.value()?.workflows ?? []).filter((w) => ids.has(w.workflow));
  });

  protected readonly kpis = computed(() => {
    const b = this.bounds();
    const entity = this.drill.state().entity;
    const useLive24h = !b.custom && b.range === '24h' && !entity;
    const days = Math.max(1, Math.round(b.seconds / 86_400));
    let label: string = b.range;
    if (b.custom && b.fromIso && b.toIso) {
      const fmtDay = (ms: number) =>
        new Date(ms).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        });
      const a = Date.parse(b.fromIso);
      const c = Date.parse(b.toIso) - 1;
      label = Number.isFinite(a) && Number.isFinite(c) ? `${fmtDay(a)} – ${fmtDay(c)}` : 'custom';
    }
    return buildMonitoringKpis(
      this.workspace(),
      this.wsOverview(),
      this.drill.state().workflows,
      this.dailyTotals.value() ?? [],
      { label, days, useLive24h, entity },
    );
  });

  protected readonly fleetCards = computed(() =>
    buildFleetCards(
      this.wsOverview(),
      this.fleetDailyTotals.value() ?? [],
      this.drill.state().workflows,
    ),
  );

  protected readonly terminalNames = computed(() => this.fleetCards().map((c) => c.terminal));

  protected readonly visibleFleet = computed(() => {
    const f = this.fleetFilter();
    const q = this.fleetQuery().trim().toLowerCase();
    return this.fleetCards().filter(
      (c) => (f === 'all' || c.state === f) && (!q || c.terminal.toLowerCase().includes(q)),
    );
  });

  protected readonly verdict = computed(() =>
    buildMonitoringVerdict(this.workspace(), this.fleetCards()),
  );

  protected readonly timelineData = computed(() =>
    buildMonitoringTimeline(this.dailyTotals.value() ?? [], this.activeWfIds()),
  );

  // 3. Primary Subsystem & Adaptive Technical Facets via POST /api/v1/query
  private readonly primaryFacetWorkflow = computed(() => this.activeWfIds()[0] ?? '');

  protected readonly subsystemField = computed(() =>
    resolveSemanticField(this.workspace(), {
      slotKey: 'subsystem',
      candidates: ['area', 'subsystem', 'service', 'category'],
      roleFilter: 'dimension',
      fallbackToAny: true,
    }),
  );

  protected readonly subsystemQuery = resource({
    params: () => {
      const sf = this.subsystemField();
      const wfs = this.activeWfIds();
      return {
        v: this.data.version(),
        wf: wfs[0] ?? sf?.workflow.dto.id ?? '',
        field: sf?.field ?? '',
        wfs,
        from: this.bounds().fromIso,
        to: this.bounds().toIso,
        entity: this.drill.state().entity,
        filters: this.drill.state().filters.filter((f) => f.field !== sf?.field),
      };
    },
    loader: async ({ params }) => {
      if (!params.wf || !params.field) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.wfs.length > 1 ? { workflows: params.wfs } : {}),
          time: { from: params.from ?? null, to: params.to ?? null },
          filters: toQueryFilters(params.filters, params.entity, '@source'),
          groupBy: [{ field: params.field }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'n',
          desc: true,
          pageSize: 25,
        },
      });
    },
  });

  protected readonly subsystemRows = computed<FacetRow[]>(() => {
    const res = this.subsystemQuery.value();
    const sf = this.subsystemField();
    if (!res || !sf) return [];
    const activeVals = new Set(
      this.drill.state().filters.filter((f) => f.field === sf.field).map((f) => f.value ?? ''),
    );
    return res.rows
      .filter((r) => typeof r.keys[0] === 'string' && r.keys[0].trim().length > 0)
      .map((r) => {
        const key = r.keys[0]!;
        const val = Number(r.values['n'] ?? r.count ?? 0);
        return {
          key,
          value: val,
          formatted: NUM.format(val),
          active: activeVals.has(key),
        };
      });
  });

  protected readonly techFacets = computed(() =>
    adaptiveMonitoringFacets(this.workspace(), this.activeWfIds()),
  );

  protected readonly activeFacetField = computed(() => {
    const p = this.pickedFacet();
    const list = this.techFacets();
    if (p && list.some((x) => x.field === p)) return p;
    if (this.activeWfIds().length > 1 && list.length > 1) {
      // Prefer a dimension shared across the most active workflows over a sparse single-workflow field.
      const activeWfs = this.workspace().workflows.filter((w) =>
        this.activeWfIds().includes(w.dto.id),
      );
      let best = list[0]!;
      let bestCoverage = -1;
      for (const f of list) {
        const cov = activeWfs.filter((w) => !!w.dataset.fields[f.field]).length;
        if (cov > bestCoverage) {
          bestCoverage = cov;
          best = f;
        }
      }
      return best.field;
    }
    return list[0]?.field ?? 'fault_class';
  });

  protected readonly activeFacetLabel = computed(
    () =>
      this.techFacets().find((x) => x.field === this.activeFacetField())?.label ??
      this.activeFacetField(),
  );

  /** Only query workflows that actually define the selected technical facet field. */
  private readonly techQueryWorkflows = computed(() => {
    const field = this.activeFacetField();
    const active = this.activeWfIds();
    const matching = this.workspace()
      .workflows.filter((w) => active.includes(w.dto.id) && !!w.dataset.fields[field])
      .map((w) => w.dto.id);
    return matching.length ? matching : active;
  });

  protected readonly techQuery = resource({
    params: () => {
      const wfs = this.techQueryWorkflows();
      return {
        v: this.data.version(),
        wf: wfs[0] ?? this.primaryFacetWorkflow(),
        wfs,
        field: this.activeFacetField(),
        from: this.bounds().fromIso,
        to: this.bounds().toIso,
        entity: this.drill.state().entity,
        filters: this.drill.state().filters.filter((f) => f.field !== this.activeFacetField()),
      };
    },
    loader: async ({ params }) => {
      if (!params.wf || !params.field) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.wfs.length > 1 ? { workflows: params.wfs } : {}),
          time: { from: params.from ?? null, to: params.to ?? null },
          filters: toQueryFilters(params.filters, params.entity, '@source'),
          groupBy: [{ field: params.field }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'n',
          desc: true,
          pageSize: 30,
        },
      });
    },
  });

  protected readonly techRows = computed<FacetRow[]>(() => {
    const res = this.techQuery.value();
    if (!res) return [];
    const field = this.activeFacetField();
    const activeVals = new Set(
      this.drill.state().filters.filter((f) => f.field === field).map((f) => f.value ?? ''),
    );
    return res.rows
      .filter((r) => typeof r.keys[0] === 'string' && r.keys[0].trim().length > 0)
      .map((r) => {
        const key = r.keys[0]!;
        const val = Number(r.values['n'] ?? r.count ?? 0);
        return {
          key,
          value: val,
          formatted: NUM.format(val),
          active: activeVals.has(key),
        };
      });
  });

  protected readonly techFootnote = computed(() => {
    const res = this.techQuery.value();
    if (!res) return undefined;
    let missing = 0;
    for (const r of res.rows) {
      if (typeof r.keys[0] !== 'string' || !r.keys[0].trim()) {
        missing += Number(r.values['n'] ?? r.count ?? 0);
      }
    }
    return missing > 0
      ? `${NUM.format(missing)} events without ${this.activeFacetLabel().toLowerCase()} (not shown)`
      : undefined;
  });

  // 4. Business Flows & SLA rules (uses the same server-grouped totals as Explore > Flows)
  protected readonly rulesRes = resource({
    params: () => ({
      v: this.data.version(),
      wfs: this.activeWfIds(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      entity: this.drill.state().entity,
    }),
    loader: async ({ params }) => {
      if (!params.wfs.length) return [];
      const only = params.wfs.length === 1 ? params.wfs[0] : undefined;
      const picked = new Set(params.wfs);
      try {
        const list = (await this.data.rules(only)).filter((r) => picked.has(r.workflow));
        if (!list.length) return [];
        const base = {
          Workflow: only,
          Terminal: params.entity,
          From: params.from,
          To: params.to,
        };
        const [perRule, perOutcome] = await Promise.all([
          this.data.ruleTotals({ ...base, By: 'workflow' }),
          this.data.ruleTotals({ ...base, By: 'workflow,outcome' }),
        ]);
        const byWf = new Map<string, RuleDto[]>();
        for (const r of list) byWf.set(r.workflow, [...(byWf.get(r.workflow) ?? []), r]);
        return [...byWf].flatMap(([wf, rules]) =>
          buildRuleCards(
            rules,
            perRule.filter((x) => x.workflow === wf),
            perOutcome.filter((x) => x.workflow === wf),
          ),
        );
      } catch {
        return [];
      }
    },
  });

  protected readonly ruleCards = computed(() => {
    const items = this.rulesRes.value() ?? [];
    return items
      .map((c) => {
        const total = c.count;
        const completed = c.outcomes.find((o) => o.outcome === 'completed')?.count ?? 0;
        const failed = c.outcomes.find((o) => o.outcome === 'failed')?.count ?? 0;
        const timeout = c.outcomes.find((o) => o.outcome === 'timeout')?.count ?? 0;
        const abandoned = c.outcomes.find((o) => o.outcome === 'abandoned')?.count ?? 0;
        const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);
        const failRate = total > 0 ? ((failed + timeout) / total) * 100 : 0;
        return {
          key: `rule:${c.rule.workflow}:${c.rule.name}`,
          workflow: c.rule.workflow,
          rule: c.rule.name,
          kind: c.rule.kind === 'duration' ? ('duration' as const) : ('sequence' as const),
          description: c.rule.description ?? null,
          total,
          failedCount: failed,
          timeoutCount: timeout,
          failRate,
          completedPct: pct(completed),
          failedPct: pct(failed),
          timeoutPct: pct(timeout),
          abandonedPct: pct(abandoned),
          p95: c.durations ? formatDuration(c.durations.p95) : null,
        };
      })
      .sort(
        (a, b) =>
          (b.total > 0 ? 1 : 0) - (a.total > 0 ? 1 : 0) ||
          b.failRate - a.failRate ||
          b.total - a.total ||
          a.rule.localeCompare(b.rule),
      );
  });

  protected readonly hasActiveRules = computed(() => this.ruleCards().some((rc) => rc.total > 0));

  /** Currently plotted rule in the Rule Trend panel: follows the focused rule, a tab picked by the user, or the first active rule. */
  protected readonly plottedRule = computed(() => {
    const cards = this.ruleCards();
    if (!cards.length) return null;
    const foc = this.activeRuleFocus();
    if (foc) {
      const m = cards.find((c) => c.key === foc);
      if (m) return m;
    }
    const picked = this.pickedRuleKey();
    if (picked) {
      const m = cards.find((c) => c.key === picked);
      if (m) return m;
    }
    return cards[0] ?? null;
  });

  protected readonly activeRuleChartMode = computed<'duration' | 'matches'>(() => {
    const override = this.ruleChartMode();
    if (override) return override;
    return this.plottedRule()?.kind === 'duration' ? 'duration' : 'matches';
  });

  protected readonly ruleDurationRes = resource({
    params: () => {
      const pr = this.plottedRule();
      if (!pr || this.activeRuleChartMode() !== 'duration') return undefined;
      return {
        v: this.data.version(),
        wf: pr.workflow,
        rule: pr.rule,
        from: this.bounds().fromIso,
        to: this.bounds().toIso,
        entity: this.drill.state().entity,
      };
    },
    loader: async ({ params }) => {
      if (!params) return null;
      const series = await this.data.ruleDurations({
        Workflow: params.wf,
        Rule: params.rule,
        Terminal: params.entity,
        From: params.from,
        To: params.to,
        Buckets: 120,
      });
      const d = durationData(series);
      return d.count.some((c) => c > 0) ? d : null;
    },
  });

  protected readonly ruleDurationChart = computed(() => this.ruleDurationRes.value() ?? null);

  protected readonly ruleOutcomeRes = resource({
    params: () => {
      const pr = this.plottedRule();
      if (!pr || this.activeRuleChartMode() !== 'matches') return undefined;
      return {
        v: this.data.version(),
        wf: pr.workflow,
        rule: pr.rule,
        from: this.bounds().fromIso,
        to: this.bounds().toIso,
        fromSec: this.fromSec(),
        toSec: this.toSec(),
        seconds: this.bounds().seconds,
        entity: this.drill.state().entity,
      };
    },
    loader: async ({ params }) => {
      if (!params) return null;
      const base = {
        Workflow: params.wf,
        Rule: params.rule,
        Terminal: params.entity,
        From: params.from,
        To: params.to,
      };
      if (params.seconds >= 3 * 86_400 && params.fromSec > 0 && params.toSec > params.fromSec) {
        const totals = await this.data.ruleTotals({ ...base, By: 'day,outcome' });
        const chart = dailyOutcomeChart(totals, { from: params.fromSec, to: params.toSec });
        return chart.series.length ? chart : null;
      }
      const h = await this.data.ruleHistogram({ ...base, By: 'outcome', Buckets: 120 });
      const chart = histogramOutcomeChart(h);
      return chart.series.length ? chart : null;
    },
  });

  protected readonly ruleOutcomeChart = computed(() => this.ruleOutcomeRes.value() ?? null);

  protected selectPlottedRule(wf: string, rule: string): void {
    const key = `rule:${wf}:${rule}`;
    const nextFocus = this.drill.state().focus === key ? undefined : key;
    const nextDrill: DrillState = { ...cloneDrillState(this.drill.state()), focus: nextFocus };
    const nextUi: MonitoringUiState = {
      ...this.currentUi(),
      pickedRuleKey: key,
      ruleChartMode: null,
    };
    this.history.push({ drill: nextDrill, ui: nextUi });
    this.pickedRuleKey.set(key);
    this.ruleChartMode.set(null);
    this.drill.setFocus(nextFocus);
  }

  protected onRuleBucketClick(ev: { from: number; to: number }): void {
    const pr = this.plottedRule();
    this.drill.patch({
      from: new Date(ev.from * 1000).toISOString(),
      to: new Date(ev.to * 1000).toISOString(),
      focus: pr?.key,
      filters: [],
      row: undefined,
    });
  }

  protected onRuleRangeSelect(ev: { from: number; to: number }): void {
    const pr = this.plottedRule();
    this.drill.patch({
      from: new Date(ev.from * 1000).toISOString(),
      to: new Date(ev.to * 1000).toISOString(),
      focus: pr?.key,
      filters: [],
      row: undefined,
    });
  }

  protected readonly activeRuleFocus = computed(() => {
    const f = this.drill.state().focus;
    return f?.startsWith('rule:') ? f : null;
  });

  protected readonly activeRuleName = computed(() => {
    const f = this.activeRuleFocus();
    if (!f) return undefined;
    const parts = f.split(':');
    return parts.length >= 3 ? parts.slice(2).join(':') : undefined;
  });

  protected readonly rowWorkflowParam = computed(() => {
    const f = this.activeRuleFocus();
    if (f) {
      const wf = f.split(':')[1];
      if (wf) return wf;
    }
    return this.activeWfIds().join(',');
  });

  protected readonly rowAttrs = computed(() => {
    if (this.activeRuleName()) return undefined;
    const map: Record<string, string> = {};
    for (const f of this.drill.state().filters) {
      if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) {
        map[f.field] = f.value;
      }
    }
    return Object.keys(map).length ? map : undefined;
  });

  protected shortWf(id: string): string {
    return id;
  }

  protected toggleTerminal(terminal: string): void {
    this.drill.setEntity(this.drill.state().entity === terminal ? undefined : terminal);
  }

  protected toggleRule(wf: string, rule: string): void {
    this.selectPlottedRule(wf, rule);
  }

  protected onWorkflowsChange(workflows: string[]): void {
    this.drill.setWorkflows(workflows);
  }

  protected onToggleWorkflow(workflowId: string): void {
    const cur = this.drill.state().workflows;
    const next = cur.includes(workflowId)
      ? cur.filter((id) => id !== workflowId)
      : [...cur, workflowId];
    this.drill.patch({
      workflows: next,
      filters: [],
      focus: undefined,
      row: undefined,
    });
  }

  protected onKpiPick(kpiId: string): void {
    if (!kpiId.startsWith('role:')) return;
    const role = kpiId.slice(5);
    const ids = this.workspace().workflows.filter((w) => w.role === role).map((w) => w.dto.id);
    const cur = this.drill.state().workflows;
    const same = cur.length === ids.length && ids.every((id) => cur.includes(id));
    this.drill.patch({
      workflows: same ? [] : ids,
      filters: [],
      focus: undefined,
      row: undefined,
    });
  }

  protected onBucketClick(ev: { from: number; to: number }): void {
    this.drill.patch({
      from: new Date(ev.from * 1000).toISOString(),
      to: new Date(ev.to * 1000).toISOString(),
      focus: undefined,
      row: undefined,
    });
  }

  protected onRangeSelect(ev: { from: number; to: number }): void {
    this.drill.patch({
      from: new Date(ev.from * 1000).toISOString(),
      to: new Date(ev.to * 1000).toISOString(),
      focus: undefined,
      row: undefined,
    });
  }
}
