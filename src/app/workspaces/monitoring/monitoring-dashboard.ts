// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { TimeChart } from '../../charts/time-chart';
import { AssistService } from '../../ai/assist';
import { plural } from '../../core/dataset';
import { RowDrawer } from '../../graphs/row-drawer';
import { LookButton } from '../../look/look-button';
import { RowsTable } from '../../graphs/rows-table';
import { WorkflowPicker } from '../../workflow-picker/workflow-picker';
import { FacetPanel } from '../../ui/widgets/facet-panel';
import { FleetGrid } from '../../ui/widgets/fleet-grid';
import { KpiRibbon } from '../../ui/widgets/kpi-ribbon';
import { LogPatternsPanel } from '../../ui/widgets/log-patterns-panel';
import { MlAttributionCard } from '../../ui/widgets/ml-attribution-card';
import { MlRiskTable } from '../../ui/widgets/ml-risk-table';
import { MlTimelineInsights } from '../../ui/widgets/ml-timeline-insights';
import { PowerQueryBar } from '../../ui/widgets/power-query-bar';
import { VerdictBanner } from '../../ui/widgets/verdict-banner';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { GroupFilter } from '../shared/group-filter';
import { RuleSections } from '../shared/rule-sections';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { MonitoringConfig } from './monitoring-model';
import { BreakdownTab, MonitoringBloc } from './monitoring.bloc';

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
    MlAttributionCard,
    MlRiskTable,
    MlTimelineInsights,
    TimeChart,
    FleetGrid,
    FacetPanel,
    LogPatternsPanel,
    PowerQueryBar,
    RuleSections,
    GroupFilter,
    RowsTable,
    RowDrawer,
    LookButton,
    WorkflowPicker,
  ],
  template: `
    <!-- The scope: when on the first line, what on the second. -->
    <div class="scope">
      <app-drill-breadcrumb-bar
        [workspace]="bloc.workspace()"
        [entities]="bloc.sources()"
        [showTime]="true"
        [showHistory]="true"
        [workflowChips]="false"
        [canBack]="bloc.canBack()"
        [canForward]="bloc.canForward()"
        [showReset]="true"
        [canReset]="bloc.canReset()"
        [latestBatch]="bloc.latestBatch()"
        [rangeTones]="bloc.rangeTones()"
        (back)="bloc.add({ type: 'steppedBack' })"
        (forward)="bloc.add({ type: 'steppedForward' })"
        (resetAll)="bloc.add({ type: 'resetPressed' })"
        (latestBatchPick)="
          bloc.add({ type: 'latestBatchPicked', from: $event.from, to: $event.to })
        "
      >
        <!-- The pickers already show the picked workflows, so the bar draws no chips for them. -->
        @if (bloc.hasGroups()) {
          <app-group-filter
            [workflows]="bloc.groupItems()"
            [selected]="bloc.url().workflows"
            (selectedChange)="bloc.add({ type: 'workflowsPicked', workflows: $event })"
          />
        }
        <app-workflow-picker
          class="pill"
          [workflows]="bloc.workflowIds()"
          [selected]="bloc.url().workflows"
          (selectedChange)="bloc.add({ type: 'workflowsPicked', workflows: $event })"
        />
      </app-drill-breadcrumb-bar>
      <app-power-query-bar
        [value]="bloc.powerQueryValue()"
        [fields]="bloc.powerQueryFields()"
        [aiEnabled]="ai()"
        (submitted)="bloc.add({ type: 'powerQuerySubmitted', raw: $event })"
        (nlAsk)="bloc.add({ type: 'powerQueryNlAsked', question: $event })"
      />
    </div>

    @if (bloc.failed()) {
      <div class="error-box">Some figures could not be loaded. Try again later.</div>
    }

    <!-- The answer: one sentence, then the headline figures. -->
    <section class="answer" aria-label="Summary">
      <app-verdict-banner
        [tone]="bloc.verdict().tone"
        [headline]="bloc.verdict().headline"
        [sub]="bloc.verdict().sub"
      />
      @if (ai() || bloc.canOpenIncident() || bloc.activeScopeIncident()) {
        <div class="verdict-actions">
          @if (ai()) {
            <button
              type="button"
              class="btn ghost small explain-verdict"
              title="Ask the assistant what is behind this"
              (click)="bloc.add({ type: 'explainPressed' })"
            >
              ✦ Explain this
            </button>
          }
          @if (bloc.activeScopeIncident(); as inc) {
            <button
              type="button"
              class="btn ghost small"
              title="View active incident for this source"
              (click)="bloc.add({ type: 'incidentViewed', incidentId: inc.incidentId })"
            >
              ● {{ inc.key }} active →
            </button>
          }
          @if (bloc.canOpenIncident()) {
            <button
              type="button"
              class="btn ghost small"
              title="Open an incident from this monitoring scope"
              (click)="bloc.add({ type: 'openIncidentPressed' })"
            >
              + Open incident
            </button>
          }
        </div>
      }
      <app-kpi-ribbon
        [items]="bloc.kpis()"
        [looks]="bloc.kpiLooks()"
        (pick)="bloc.add({ type: 'kpiPicked', id: $event })"
      />
      @if (bloc.mlDrivers().length) {
        <app-ml-attribution-card
          [title]="bloc.mlDriverTitle()"
          [subtitle]="bloc.mlDriverSubtitle()"
          [drivers]="bloc.mlDrivers()"
          (pick)="bloc.add({ type: 'mlDriverPicked', driver: $event })"
        />
      }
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
        <button
          type="button"
          class="btn ghost small"
          [class.on]="bloc.showMarkers()"
          [attr.aria-pressed]="bloc.showMarkers()"
          title="Show deployment and change markers on the timeline"
          (click)="bloc.add({ type: 'markersToggled' })"
        >
          Markers
          @if (bloc.allChangeMarkers().length) {
            ({{ bloc.allChangeMarkers().length }})
          }
        </button>
        @if (bloc.canMarkChange()) {
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'markFormToggled', open: !bloc.markFormOpen() })"
          >
            + Mark change
          </button>
        }
        <app-look [look]="bloc.looks().timeline" />
      </header>
      @if (bloc.markFormOpen()) {
        <form
          class="change-bar"
          (submit)="
            $event.preventDefault();
            submitChange(chgKind.value, chgTitle.value, chgVer.value, chgWhen.value);
            chgTitle.value = '';
            chgVer.value = ''
          "
        >
          <select #chgKind aria-label="Change kind">
            <option value="deploy">Deploy</option>
            <option value="config">Config</option>
            <option value="incident">Incident</option>
            <option value="annotation">Annotation</option>
          </select>
          <input
            #chgTitle
            type="text"
            placeholder="What changed? (e.g. v2.14.0 rollout)"
            required
          />
          <input #chgVer type="text" placeholder="Version (optional)" />
          <input
            #chgWhen
            type="datetime-local"
            [value]="bloc.defaultMarkerInput()"
            aria-label="Timestamp (UTC)"
            title="Timestamp (UTC)"
          />
          <button type="submit" class="btn primary small" [disabled]="bloc.markSaving()">
            Save marker
          </button>
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'markFormToggled', open: false })"
          >
            Cancel
          </button>
          @if (bloc.markError(); as err) {
            <span class="err">{{ err }}</span>
          }
        </form>
      }
      <div class="surface chart-surface">
        @if (bloc.timeline(); as td) {
          <app-time-chart
            [data]="td"
            [scale]="bloc.ui().scale"
            [legend]="true"
            [markers]="bloc.changeMarkers()"
            (bucketClick)="bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })"
            (rangeSelect)="bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })"
          />
        } @else if (bloc.timelineLoading()) {
          <div class="skeleton" style="height: 280px"></div>
        } @else {
          <p class="muted empty">No events in this time window.</p>
        }
      </div>
      @if (bloc.showMarkers() && bloc.allChangeMarkers().length) {
        <div class="marker-strip" aria-label="Change markers">
          @for (m of bloc.allChangeMarkers(); track m.id) {
            <span class="marker-chip" [attr.data-kind]="m.kind">
              <i class="marker-dot"></i>
              <span class="marker-title">{{ m.title }}</span>
              @if (m.version) {
                <span class="marker-meta">{{ m.version }}</span>
              }
              <span class="marker-meta">{{ formatMarkerTime(m.ts) }}</span>
              @if (bloc.canMarkChange()) {
                <button
                  type="button"
                  class="marker-del"
                  title="Delete marker"
                  aria-label="Delete marker"
                  (click)="bloc.add({ type: 'changeRemoved', id: m.id })"
                >
                  ×
                </button>
              }
            </span>
          }
        </div>
      }
      <app-ml-timeline-insights
        [anomalies]="bloc.mlAnomalies()"
        [forecast]="bloc.mlForecast()"
        (anomalyPick)="bloc.add({ type: 'mlAnomalyPicked', ts: $event })"
      />
    </section>

    <!-- 02: where the events come from, one view at a time. -->
    <section class="block" aria-labelledby="mon-breakdown">
      <header class="block-head">
        <div>
          <span class="eyebrow">02 · Breakdown</span>
          <h2 id="mon-breakdown">Where the events come from</h2>
          <p class="muted sub">{{ breakdownHint[bloc.ui().breakdown] }}</p>
        </div>
        <div class="seg" role="tablist" aria-label="Breakdown">
          <button
            type="button"
            role="tab"
            [class.on]="bloc.ui().breakdown === 'fleet'"
            [attr.aria-selected]="bloc.ui().breakdown === 'fleet'"
            (click)="bloc.add({ type: 'breakdownTabPicked', tab: 'fleet' })"
          >
            {{ plural(bloc.workspace().entityLabel) }}
          </button>
          <button
            type="button"
            role="tab"
            [class.on]="bloc.ui().breakdown === 'categories'"
            [attr.aria-selected]="bloc.ui().breakdown === 'categories'"
            (click)="bloc.add({ type: 'breakdownTabPicked', tab: 'categories' })"
          >
            Categories
          </button>
          <button
            type="button"
            role="tab"
            [class.on]="bloc.ui().breakdown === 'patterns'"
            [attr.aria-selected]="bloc.ui().breakdown === 'patterns'"
            (click)="bloc.add({ type: 'breakdownTabPicked', tab: 'patterns' })"
          >
            Patterns
          </button>
        </div>
        @if (bloc.ui().breakdown === 'fleet') {
          <app-look [look]="bloc.looks().fleet" />
        }
      </header>

      @switch (bloc.ui().breakdown) {
        @case ('fleet') {
          @if (bloc.mlRiskScores().length) {
            <app-ml-risk-table
              title="Predicted risk"
              [entityLabel]="plural(bloc.workspace().entityLabel).toLowerCase()"
              [scores]="bloc.mlRiskScores()"
              (pick)="bloc.add({ type: 'sourceToggled', source: $event.entity_id })"
            />
          }
          <app-fleet-grid
            [many]="plural(bloc.workspace().entityLabel)"
            [cards]="bloc.fleet()"
            [filter]="bloc.ui().fleetFilter"
            [query]="bloc.ui().fleetQuery"
            [selected]="bloc.url().entity"
            [activeIncidents]="bloc.activeIncidentsByEntity()"
            [canOpenIncident]="bloc.canOpenIncident()"
            (filterChange)="bloc.add({ type: 'fleetFilterSet', filter: $event })"
            (queryChange)="bloc.add({ type: 'fleetSearchTyped', query: $event })"
            (pick)="bloc.add({ type: 'sourceToggled', source: $event })"
            (openIncident)="bloc.add({ type: 'fleetIncidentOpened', card: $event })"
            (viewIncident)="bloc.add({ type: 'incidentViewed', incidentId: $event })"
          />
        }
        @case ('patterns') {
          <app-log-patterns-panel
            [totalLines]="bloc.logPatterns().totalLines"
            [clusters]="bloc.logPatterns().clusters"
            [loading]="bloc.logPatternsLoading()"
            (picked)="bloc.add({ type: 'patternPicked', cluster: $event })"
          />
        }
        @case ('categories') {
          <div class="breakdown">
            @if (bloc.subsystem(); as sf) {
              <app-facet-panel
                [title]="sf.label"
                subtitle="Click a value to filter everything"
                [rows]="bloc.subsystemRows()"
                [loading]="bloc.subsystemLoading()"
                [left]="bloc.parts.subsystem.left()"
                [loadingMore]="bloc.parts.subsystem.loadingMore()"
                (more)="bloc.add({ type: 'morePressed', list: 'subsystem', how: $event })"
                (pick)="bloc.add({ type: 'subsystemPicked', value: $event })"
                ><app-look [look]="bloc.looks().subsystem"
              /></app-facet-panel>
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
                [embedded]="true"
                [title]="bloc.facetLabel()"
                subtitle="Click a value to filter everything"
                [rows]="bloc.facetRows()"
                [loading]="bloc.facetLoading()"
                [left]="bloc.parts.facet.left()"
                [loadingMore]="bloc.parts.facet.loadingMore()"
                (more)="bloc.add({ type: 'morePressed', list: 'facet', how: $event })"
                [emptyText]="'No populated ' + bloc.facetLabel() + ' values in this window.'"
                [footnote]="bloc.facetFootnote()"
                (pick)="bloc.add({ type: 'facetValuePicked', value: $event })"
                ><app-look [look]="bloc.looks().facet"
              /></app-facet-panel>
            </section>
          </div>
        }
      }
    </section>

    <!-- One section per rule: its question and its answer for the same period. -->
    <app-rule-sections [workspace]="bloc.workspace()" entityField="@source" />

    <!-- 03: the records, folded until asked for. They come last. -->
    <section class="block" aria-labelledby="mon-rec">
      <header class="block-head">
        <div>
          <span class="eyebrow">03 · Records</span>
          <h2 id="mon-rec">The lines behind it</h2>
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
            [from]="bloc.fromSec()"
            [to]="bloc.toSec()"
            [terminal]="bloc.url().entity"
            [sourceLabel]="plural(bloc.workspace().entityLabel)"
            [filters]="bloc.url().filters"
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
        [canOpenIncident]="bloc.canOpenIncident()"
        (closed)="bloc.add({ type: 'rowClosed' })"
        (openRow)="bloc.add({ type: 'rowOpened', row: $event })"
        (showTerminal)="bloc.add({ type: 'sourcePicked', source: $event })"
        (openIncident)="bloc.add({ type: 'rowIncidentOpened', row: $event })"
      />
    }
  `,
  styles: `
    .verdict-actions {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .change-bar {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      flex-wrap: wrap;
      padding: var(--sp-3);
      margin-bottom: var(--sp-3);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--bg-2);
    }
    .change-bar input[type='text'] {
      min-width: 180px;
      flex: 1 1 200px;
    }
    .change-bar .err {
      color: var(--danger);
      font-size: var(--fs-xs);
    }
    .marker-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: var(--sp-2);
    }
    .marker-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      font-size: var(--fs-xs);
      color: var(--fg);
    }
    .marker-dot {
      width: 7px;
      height: 7px;
      transform: rotate(45deg);
      background: var(--fg-2);
      flex: none;
    }
    .marker-chip[data-kind='deploy'] .marker-dot {
      background: var(--accent);
    }
    .marker-chip[data-kind='incident'] .marker-dot {
      background: var(--danger);
    }
    .marker-chip[data-kind='config'] .marker-dot {
      background: var(--warn);
    }
    .marker-title {
      font-weight: var(--fw-medium);
    }
    .marker-meta {
      color: var(--fg-3);
      font-family: var(--ub-mono);
      font-size: var(--fs-2xs);
    }
    .marker-del {
      border: 0;
      background: transparent;
      color: var(--fg-3);
      cursor: pointer;
      padding: 0 2px;
      font-size: var(--fs-sm);
      line-height: 1;
    }
    .marker-del:hover {
      color: var(--danger);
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
    .tech-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: var(--sp-4);
      border-bottom: 1px solid var(--line);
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
  protected readonly breakdownHint: Record<BreakdownTab, string> = {
    fleet: 'Each card is one source with its recent days. Click one to isolate it.',
    categories: 'Which values carry the events. Click a value to filter everything.',
    patterns: 'Repeated log lines clustered into templates, highlighting new or spiking patterns.',
  };

  readonly workspace = input.required<WorkspaceDef>();
  /** Whether the assistant can be asked: then the verdict has "Explain this". */
  protected readonly ai = inject(AssistService).available;
  readonly config = input<Partial<MonitoringConfig>>({});

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace(), config: this.config() });
  }

  protected submitChange(kind: string, title: string, version: string, when?: string): void {
    const clean = title.trim();
    if (!clean) return;
    let ts: string | undefined;
    const rawWhen = when?.trim();
    if (rawWhen) {
      const parsed = Date.parse(rawWhen.endsWith('Z') ? rawWhen : `${rawWhen}Z`);
      if (Number.isFinite(parsed)) ts = new Date(parsed).toISOString();
    }
    this.bloc.add({
      type: 'changeMarked',
      kind: (kind as 'deploy' | 'config' | 'incident' | 'annotation') || 'deploy',
      title: clean,
      version: version.trim() || undefined,
      ts,
    });
  }

  protected formatMarkerTime(tsSec: number): string {
    return new Date(tsSec * 1000).toISOString().slice(0, 16).replace('T', ' ') + 'Z';
  }
}
