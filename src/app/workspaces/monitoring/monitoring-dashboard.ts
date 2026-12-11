// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { TimeChart } from '../../charts/time-chart';
import { plural } from '../../core/dataset';
import { RowDrawer } from '../../graphs/row-drawer';
import { RowsTable } from '../../graphs/rows-table';
import { WorkflowPicker } from '../../workflow-picker/workflow-picker';
import { FacetPanel } from '../../ui/widgets/facet-panel';
import { FleetGrid } from '../../ui/widgets/fleet-grid';
import { KpiRibbon } from '../../ui/widgets/kpi-ribbon';
import { RuleTrend } from '../../ui/widgets/rule-trend';
import { VerdictBanner } from '../../ui/widgets/verdict-banner';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { GroupFilter } from '../shared/group-filter';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { MonitoringConfig } from './monitoring-model';
import { MonitoringBloc, WhyTab } from './monitoring.bloc';

/**
 * Dedicated Monitoring NOC Console (`preset: "monitoring"`):
 * Designed for fleet logs & telemetry.
 * Supports multi-dimensional triage across Fleet -> Dates -> Signal -> Subsystem -> Technical Facets -> SLA Rules -> Raw Log Line.
 */
@Component({
  selector: 'app-monitoring-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [MonitoringBloc],
  host: { class: 'dash' },
  imports: [
    DrillBreadcrumbBar,
    VerdictBanner,
    KpiRibbon,
    TimeChart,
    FleetGrid,
    FacetPanel,
    RuleTrend,
    GroupFilter,
    RowsTable,
    RowDrawer,
    WorkflowPicker,
  ],
  template: `
    <!-- The scope: range, entity, history and workflows, in one sticky line. -->
    <div class="scope">
      <app-drill-breadcrumb-bar
        [workspace]="bloc.workspace()"
        [entities]="bloc.sources()"
        [showTime]="true"
        [showHistory]="true"
        [canBack]="bloc.canBack()"
        [canForward]="bloc.canForward()"
        [showReset]="true"
        [canReset]="bloc.canReset()"
        (back)="bloc.add({ type: 'steppedBack' })"
        (forward)="bloc.add({ type: 'steppedForward' })"
        (resetAll)="bloc.add({ type: 'resetPressed' })"
      />
      <div class="wf-filter" role="group" aria-label="Workflow filter">
        @if (bloc.hasGroups()) {
          <app-group-filter
            [workflows]="bloc.groupItems()"
            [selected]="bloc.url().workflows"
            (selectedChange)="bloc.add({ type: 'workflowsPicked', workflows: $event })"
            manageHref="/settings/groups"
          />
          <span class="wf-sep" aria-hidden="true"></span>
        }
        <span class="faint wf-label">Workflows</span>
        <app-workflow-picker
          [workflows]="bloc.workflowIds()"
          [selected]="bloc.url().workflows"
          (selectedChange)="bloc.add({ type: 'workflowsPicked', workflows: $event })"
        />
        <span class="faint wf-count">
          {{
            bloc.url().workflows.length
              ? bloc.url().workflows.length + ' of ' + bloc.workflowIds().length + ' workflows'
              : 'All ' + bloc.workflowIds().length + ' workflows'
          }}
        </span>
      </div>
    </div>

    @if (bloc.failed()) {
      <div class="error-box">Some figures could not be loaded from fbmcp-c.</div>
    }

    <!-- The answer: one sentence, then the headline figures. -->
    <section class="answer" aria-label="Summary">
      <app-verdict-banner
        [tone]="bloc.verdict().tone"
        [headline]="bloc.verdict().headline"
        [sub]="bloc.verdict().sub"
      />
      <app-kpi-ribbon [items]="bloc.kpis()" (pick)="bloc.add({ type: 'kpiPicked', id: $event })" />
    </section>

    <!-- 01: the main chart, full width. -->
    <section class="block" aria-labelledby="mon-time">
      <header class="block-head">
        <div>
          <span class="eyebrow">01 · Over time</span>
          <h2 id="mon-time">Events by workflow</h2>
          <p class="muted sub">
            Drag across the chart to zoom, or click a bar to narrow everything below.
          </p>
        </div>
        <div class="seg" role="group" aria-label="Scale">
          <button
            type="button"
            [class.on]="bloc.ui().scale === 'linear'"
            (click)="bloc.add({ type: 'scaleSet', scale: 'linear' })"
          >
            Linear
          </button>
          <button
            type="button"
            [class.on]="bloc.ui().scale === 'log'"
            (click)="bloc.add({ type: 'scaleSet', scale: 'log' })"
          >
            Log
          </button>
        </div>
      </header>
      <div class="surface chart-surface">
        @if (bloc.timeline(); as td) {
          <app-time-chart
            [data]="td"
            [scale]="bloc.ui().scale"
            [legend]="true"
            (bucketClick)="bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })"
            (rangeSelect)="bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })"
          />
        } @else if (bloc.timelineLoading()) {
          <div class="skeleton" style="height: 280px"></div>
        } @else {
          <p class="muted empty">No events in this time window.</p>
        }
      </div>
    </section>

    <!-- 02: why, one view at a time. -->
    <section class="block" aria-labelledby="mon-why">
      <header class="block-head">
        <div>
          <span class="eyebrow">02 · Why</span>
          <h2 id="mon-why">What is behind it</h2>
          <p class="muted sub">{{ whyHint[bloc.why()] }}</p>
        </div>
        <div class="seg" role="tablist" aria-label="Why">
          <button
            type="button"
            role="tab"
            [class.on]="bloc.why() === 'fleet'"
            [attr.aria-selected]="bloc.why() === 'fleet'"
            (click)="bloc.add({ type: 'whyTabPicked', tab: 'fleet' })"
          >
            {{ plural(bloc.workspace().entityLabel) }}
          </button>
          <button
            type="button"
            role="tab"
            [class.on]="bloc.why() === 'breakdown'"
            [attr.aria-selected]="bloc.why() === 'breakdown'"
            (click)="bloc.add({ type: 'whyTabPicked', tab: 'breakdown' })"
          >
            Breakdown
          </button>
          @if (bloc.plottedRule()) {
            <button
              type="button"
              role="tab"
              [class.on]="bloc.why() === 'flows'"
              [attr.aria-selected]="bloc.why() === 'flows'"
              (click)="bloc.add({ type: 'whyTabPicked', tab: 'flows' })"
            >
              Flows
            </button>
          }
        </div>
      </header>

      @switch (bloc.why()) {
        @case ('fleet') {
          <app-fleet-grid
            [one]="bloc.workspace().entityLabel"
            [many]="plural(bloc.workspace().entityLabel)"
            [cards]="bloc.fleet()"
            [filter]="bloc.ui().fleetFilter"
            [query]="bloc.ui().fleetQuery"
            [selected]="bloc.url().entity"
            (filterChange)="bloc.add({ type: 'fleetFilterSet', filter: $event })"
            (queryChange)="bloc.add({ type: 'fleetSearchTyped', query: $event })"
            (pick)="bloc.add({ type: 'sourceToggled', source: $event })"
          />
        }
        @case ('breakdown') {
          <div class="breakdown">
            @if (bloc.subsystem(); as sf) {
              <app-facet-panel
                [title]="sf.label"
                subtitle="Click a value to filter everything"
                [rows]="bloc.subsystemRows()"
                [loading]="bloc.subsystemLoading()"
                (pick)="bloc.add({ type: 'subsystemPicked', value: $event })"
              />
            }
            <section class="panel tech-panel">
              <div class="tech-tabs" role="tablist" aria-label="Technical breakdown facets">
                @for (f of bloc.facets(); track f.field) {
                  <button
                    type="button"
                    role="tab"
                    [class.on]="bloc.facetField() === f.field"
                    (click)="bloc.add({ type: 'facetTabPicked', field: f.field })"
                  >
                    {{ f.label }}
                  </button>
                }
              </div>
              <app-facet-panel
                [title]="bloc.facetLabel()"
                subtitle="Click a value to filter everything"
                [rows]="bloc.facetRows()"
                [loading]="bloc.facetLoading()"
                [emptyText]="'No populated ' + bloc.facetLabel() + ' values in this window.'"
                [footnote]="bloc.facetFootnote()"
                (pick)="bloc.add({ type: 'facetValuePicked', value: $event })"
              />
            </section>
          </div>
        }
        @case ('flows') {
          @if (bloc.plottedRule(); as rule) {
            <app-rule-trend
              [rules]="bloc.ruleTabs()"
              [plotted]="rule"
              [mode]="bloc.ruleChartMode()"
              [metric]="bloc.ui().durationMetric"
              [durations]="bloc.durationChart()"
              [matches]="bloc.matchesChart()"
              [loading]="bloc.ruleChartLoading()"
              (rulePick)="bloc.add({ type: 'rulePicked', key: $event })"
              (modeChange)="bloc.add({ type: 'ruleChartModeSet', mode: $event })"
              (metricChange)="bloc.add({ type: 'durationMetricSet', metric: $event })"
              (rangePick)="bloc.add({ type: 'ruleRangePicked', from: $event.from, to: $event.to })"
            />
          }
        }
      }
    </section>

    <!-- 03: the records, folded until asked for. -->
    <section class="block" aria-labelledby="mon-rec">
      <header class="block-head">
        <div>
          <span class="eyebrow">03 · Records</span>
          <h2 id="mon-rec">
            {{ bloc.ruleName() ? 'Flow instances · ' + bloc.ruleName() : 'Matching lines' }}
          </h2>
          <p class="muted sub">
            Everything above narrows this list. Click a line for its raw trace and ±5 min of
            context.
          </p>
        </div>
        <div class="rec-actions">
          <input
            type="search"
            class="input search"
            placeholder="Search raw text…"
            aria-label="Search raw log text"
            [value]="bloc.url().q ?? ''"
            (input)="bloc.add({ type: 'searchTyped', text: $any($event.target).value })"
          />
          @if (!bloc.recordsHeld()) {
            <button
              type="button"
              class="btn"
              [attr.aria-expanded]="bloc.recordsOpen()"
              (click)="bloc.add({ type: 'recordsToggled' })"
            >
              {{ bloc.recordsOpen() ? 'Hide records' : 'Show records' }}
            </button>
          }
        </div>
      </header>
      @if (bloc.recordsOpen()) {
        <section class="panel log-panel fade-in">
          <app-rows-table
            [workflow]="bloc.rowWorkflows()"
            [rule]="bloc.ruleName()"
            [from]="bloc.fromSec()"
            [to]="bloc.toSec()"
            [terminal]="bloc.url().entity"
            [sourceLabel]="plural(bloc.workspace().entityLabel)"
            [attrs]="bloc.rowAttrs()"
            [text]="bloc.url().q ?? ''"
            [selected]="bloc.url().row"
            (open)="bloc.add({ type: 'rowOpened', row: $event })"
          />
        </section>
      }
    </section>

    @if (bloc.url().row; as rid) {
      <app-row-drawer
        [rowId]="rid"
        [sourceLabel]="plural(bloc.workspace().entityLabel)"
        (closed)="bloc.add({ type: 'rowClosed' })"
        (openRow)="bloc.add({ type: 'rowOpened', row: $event })"
        (showTerminal)="bloc.add({ type: 'sourcePicked', source: $event })"
      />
    }
  `,
  styles: `
    .wf-filter {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .wf-sep {
      width: 1px;
      height: 20px;
      background: var(--line-strong);
      margin: 0 var(--sp-1);
    }
    .wf-label,
    .wf-count {
      font-size: var(--fs-xs);
    }
    .breakdown {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-4);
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
      gap: 6px;
      padding: var(--sp-4) var(--sp-4) 0;
    }
    .tech-tabs button {
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--bg);
      padding: 3px 10px;
      font-size: var(--fs-xs);
      color: var(--fg-2);
      cursor: pointer;
    }
    .tech-tabs button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .rec-actions {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    .log-panel {
      overflow: hidden;
    }
    .search {
      width: 260px;
      border-radius: var(--r-pill);
    }
    .empty {
      font-size: var(--fs-sm);
      margin: var(--sp-4) 0;
    }
    @media (max-width: 1080px) {
      .breakdown {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 640px) {
      .search {
        width: 100%;
      }
      .rec-actions {
        width: 100%;
      }
    }
  `,
})
export class MonitoringDashboard implements OnChanges {
  protected readonly bloc = inject(MonitoringBloc);
  protected readonly plural = plural;
  protected readonly whyHint: Record<WhyTab, string> = {
    fleet: 'Each card is one source with its trend. Click one to isolate it.',
    breakdown: 'Which values carry the events. Click a value to filter everything.',
    flows: 'How the rules behave: outcomes and durations over time.',
  };

  readonly workspace = input.required<WorkspaceDef>();
  readonly config = input<Partial<MonitoringConfig>>({});

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace(), config: this.config() });
  }
}
