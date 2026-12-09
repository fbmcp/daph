// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { Api } from '../../api/generated/api';
import { listRules, queryAnalytics } from '../../api/generated/functions';
import type { RuleTotalDto } from '../../api/generated/models';
import { TimeChart } from '../../charts/time-chart';
import { DataService } from '../../core/data';
import { DataClock } from '../../core/data-clock';
import { FleetSpark } from '../../fleet/fleet-spark';
import { RowDrawer } from '../../graphs/row-drawer';
import { RowsTable } from '../../graphs/rows-table';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { DrillContext, toQueryFilters } from '../shared/drill-context';
import { FacetPanel, FacetRow } from '../shared/facet-panel';
import { KpiRibbon } from '../shared/kpi-ribbon';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  adaptiveMonitoringFacets,
  buildFleetCards,
  buildMonitoringKpis,
  buildMonitoringTimeline,
  buildMonitoringVerdict,
  FleetHealthState,
} from './monitoring-model';

const NUM = new Intl.NumberFormat();

/**
 * Dedicated Monitoring NOC Console (`preset: "monitoring"`):
 * Designed for fleet logs & telemetry (e.g. ATM Always-On 7-workflow suite).
 * Supports multi-dimensional triage across Fleet -> Dates -> Signal -> Subsystem -> Technical Facets -> SLA Rules -> Raw Log Line.
 */
@Component({
  selector: 'app-monitoring-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DrillBreadcrumbBar,
    KpiRibbon,
    TimeChart,
    FleetSpark,
    FacetPanel,
    RowsTable,
    RowDrawer,
  ],
  template: `
    <app-drill-breadcrumb-bar
      [workspace]="workspace()"
      [entities]="terminalNames()"
      [showTime]="true"
    />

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
            (click)="drill.toggleWorkflow(w.dto.id)"
          >
            {{ shortWf(w.dto.id) }}
          </button>
        }
      </div>
    </section>

    <!-- Severity KPI Ribbon -->
    <app-kpi-ribbon [items]="kpis()" (pick)="onKpiPick($event)" />

    <!-- Row 1: Multi-Signal Timeline (~58%) + ATM Fleet Health Matrix (~42%) -->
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
            <button type="button" [class.on]="scale() === 'linear'" (click)="scale.set('linear')">
              Linear
            </button>
            <button type="button" [class.on]="scale() === 'log'" (click)="scale.set('log')">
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
            <h2>{{ workspace().entityLabel }} fleet ({{ fleetCards().length }})</h2>
            <p class="faint sub">Click any {{ workspace().entityLabel }} to isolate its logs &amp; faults.</p>
          </div>
          <input
            type="search"
            class="input small fleet-search"
            [placeholder]="'Find ' + workspace().entityLabel + '…'"
            [value]="fleetQuery()"
            (input)="fleetQuery.set($any($event.target).value)"
          />
        </header>
        <div class="state-pills">
          @for (st of states; track st) {
            <button
              type="button"
              [class.on]="fleetFilter() === st"
              (click)="fleetFilter.set(st)"
            >
              {{ st === 'all' ? 'All' : st }}
            </button>
          }
        </div>
        <div class="fleet-grid">
          @for (c of visibleFleet(); track c.terminal) {
            <button
              type="button"
              class="atm-tile"
              [attr.data-state]="c.state"
              [class.active]="drill.state().entity === c.terminal"
              (click)="toggleTerminal(c.terminal)"
            >
              <div class="atm-top">
                <span class="mono atm-id">{{ c.terminal }}</span>
                <span class="mono atm-ratio">
                  {{ c.ratio ? c.ratio.toFixed(1) + '×' : fmt(c.events24h) }}
                </span>
              </div>
              <div class="atm-mid">
                <span class="mono atm-cnt">{{ fmt(c.events24h) }}</span>
                @if (c.spark.length >= 2) {
                  <app-fleet-spark [days]="c.spark" [usual]="c.usualDay" />
                }
              </div>
              <span class="faint atm-wf mono">
                {{ c.worstWorkflow ? shortWf(c.worstWorkflow) : 'Normal' }}
              </span>
            </button>
          } @empty {
            <p class="muted empty">No {{ workspace().entityLabel }}s match this filter.</p>
          }
        </div>
      </section>
    </div>

    <!-- Row 2: 3-column Root-Cause Multi-Dimensional Explorer -->
    <div class="row-2">
      <app-facet-panel
        title="Subsystem (area)"
        subtitle="Click to cross-filter fleet, timeline &amp; logs"
        [rows]="subsystemRows()"
        [loading]="subsystemQuery.isLoading()"
        (pick)="drill.toggleDim('area', $event)"
      />

      <section class="panel tech-panel">
        <div class="tech-tabs" role="tablist" aria-label="Technical breakdown facets">
          @for (f of techFacets(); track f.field) {
            <button
              type="button"
              role="tab"
              [class.on]="activeFacetField() === f.field"
              (click)="pickedFacet.set(f.field)"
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
          (pick)="drill.toggleDim(activeFacetField(), $event)"
        />
      </section>

      <section class="panel rules-panel">
        <header class="p-head">
          <div>
            <h2>Business flows &amp; SLA</h2>
            <p class="faint sub">Click a flow rule to inspect its instances below.</p>
          </div>
        </header>
        @if (ruleCards().length) {
          <ul class="rule-list">
            @for (rc of ruleCards(); track rc.key) {
              <li>
                <button
                  type="button"
                  class="rule-btn"
                  [class.active]="activeRuleFocus() === rc.key"
                  (click)="toggleRule(rc.workflow, rc.rule)"
                >
                  <div class="r-top">
                    <span class="mono r-name">{{ rc.rule }}</span>
                    <span class="mono r-fail" [class.bad]="rc.failRate >= 5">
                      {{ rc.failRate.toFixed(1) }}% fail
                    </span>
                  </div>
                  <div class="r-bar">
                    <span class="ok-seg" [style.width.%]="100 - rc.failRate"></span>
                    <span class="bad-seg" [style.width.%]="rc.failRate"></span>
                  </div>
                  <div class="r-meta faint mono">
                    <span>{{ fmt(rc.total) }} runs</span>
                    <span>{{ shortWf(rc.workflow) }}</span>
                  </div>
                </button>
              </li>
            }
          </ul>
        } @else {
          <p class="muted empty">No business flow rules reported in this window.</p>
        }
      </section>
    </div>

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
        [sourceLabel]="workspace().entityLabel"
        [attrs]="rowAttrs()"
        [text]="drill.state().q ?? ''"
        [selected]="drill.state().row"
        (open)="drill.openRow($event)"
      />
    </section>

    @if (drill.state().row; as rid) {
      <app-row-drawer
        [rowId]="rid"
        [sourceLabel]="workspace().entityLabel"
        (closed)="drill.closeRow()"
        (openRow)="drill.openRow($event)"
        (showTerminal)="drill.setEntity($event)"
      />
    }
  `,
  styles: `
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
      grid-template-columns: repeat(3, minmax(0, 1fr));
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
    .atm-tile {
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
    .atm-tile:hover {
      background: var(--hover);
    }
    .atm-tile.active {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .atm-tile[data-state='critical'] {
      border-top-color: var(--danger);
    }
    .atm-tile[data-state='elevated'] {
      border-top-color: var(--warn);
    }
    .atm-tile[data-state='quiet'] {
      border-top-style: dashed;
      border-top-color: var(--warn);
    }
    .atm-tile[data-state='healthy'] {
      border-top-color: var(--ok);
    }
    .atm-top,
    .atm-mid {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .atm-id {
      font-weight: 600;
      font-size: 12.5px;
    }
    .atm-ratio {
      font-size: 11px;
      color: var(--fg-2);
    }
    .atm-cnt {
      font-size: 14px;
      font-weight: 600;
    }
    .atm-wf {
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
    .bad-seg {
      background: var(--danger);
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

  protected readonly fmt = (n: number) => NUM.format(Math.round(n));
  protected readonly states: readonly ('all' | FleetHealthState)[] = [
    'all',
    'critical',
    'elevated',
    'quiet',
    'healthy',
  ];
  protected readonly scale = signal<'linear' | 'log'>('linear');
  protected readonly fleetFilter = signal<'all' | FleetHealthState>('all');
  protected readonly fleetQuery = signal('');
  protected readonly pickedFacet = signal<string | null>(null);

  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  protected readonly fromSec = computed(() =>
    this.bounds().fromIso ? Math.floor(Date.parse(this.bounds().fromIso!) / 1000) : 0,
  );
  protected readonly toSec = computed(() =>
    this.bounds().toIso ? Math.floor(Date.parse(this.bounds().toIso!) / 1000) : 0,
  );

  protected readonly allWfIds = computed(() => this.workspace().workflows.map((w) => w.dto.id));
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

  protected readonly kpis = computed(() =>
    buildMonitoringKpis(this.workspace(), this.wsOverview(), this.drill.state().workflows),
  );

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

  // 3. Subsystem (area) & Adaptive Technical Facets via POST /api/v1/query
  private readonly primaryFacetWorkflow = computed(() => this.activeWfIds()[0] ?? '');

  protected readonly subsystemQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.primaryFacetWorkflow(),
      wfs: this.activeWfIds(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      entity: this.drill.state().entity,
      filters: this.drill.state().filters.filter((f) => f.field !== 'area'),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.wfs.length > 1 ? { workflows: params.wfs } : {}),
          time: { from: params.from ?? null, to: params.to ?? null },
          filters: toQueryFilters(params.filters, params.entity, '@source'),
          groupBy: [{ field: 'area' }],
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
    if (!res) return [];
    const activeVals = new Set(
      this.drill.state().filters.filter((f) => f.field === 'area').map((f) => f.value ?? ''),
    );
    return res.rows.map((r) => {
      const key = r.keys[0] ?? '(none)';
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
    return list[0]?.field ?? 'fault_class';
  });

  protected readonly activeFacetLabel = computed(
    () =>
      this.techFacets().find((x) => x.field === this.activeFacetField())?.label ??
      this.activeFacetField(),
  );

  protected readonly techQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.primaryFacetWorkflow(),
      wfs: this.activeWfIds(),
      field: this.activeFacetField(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      entity: this.drill.state().entity,
      filters: this.drill.state().filters.filter((f) => f.field !== this.activeFacetField()),
    }),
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
    return res.rows.map((r) => {
      const key = r.keys[0] ?? '(none)';
      const val = Number(r.values['n'] ?? r.count ?? 0);
      return {
        key,
        value: val,
        formatted: NUM.format(val),
        active: activeVals.has(key),
      };
    });
  });

  // 4. Business Flows & SLA rules
  protected readonly rulesRes = resource({
    params: () => ({
      v: this.data.version(),
      wfs: this.activeWfIds(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      entity: this.drill.state().entity,
    }),
    loader: async ({ params }) => {
      const out: { workflow: string; rule: string; totals: RuleTotalDto[] }[] = [];
      for (const wf of params.wfs.slice(0, 8)) {
        try {
          const rules = await this.api.invoke(listRules, { workflow: wf });
          for (const r of rules) {
            const totals = await this.data.ruleTotals({
              Workflow: wf,
              Rule: r.name,
              From: params.from,
              To: params.to,
              Terminal: params.entity,
              By: 'outcome',
            });
            out.push({ workflow: wf, rule: r.name, totals });
          }
        } catch {
          // Workflow without rules
        }
      }
      return out;
    },
  });

  protected readonly ruleCards = computed(() => {
    const items = this.rulesRes.value() ?? [];
    return items
      .map((item) => {
        let total = 0;
        let failed = 0;
        for (const t of item.totals) {
          const c = Number(t.count ?? 0);
          total += c;
          const o = (t.outcome ?? '').toLowerCase();
          if (o === 'failed' || o === 'timeout' || o === 'timed_out') failed += c;
        }
        return {
          key: `rule:${item.workflow}:${item.rule}`,
          workflow: item.workflow,
          rule: item.rule,
          total,
          failRate: total > 0 ? (failed / total) * 100 : 0,
        };
      })
      .sort((a, b) => b.failRate - a.failRate || b.total - a.total);
  });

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
    const map: Record<string, string> = {};
    for (const f of this.drill.state().filters) {
      if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) {
        map[f.field] = f.value;
      }
    }
    return Object.keys(map).length ? map : undefined;
  });

  protected shortWf(id: string): string {
    return id.replace(/^always-on-/, '');
  }

  protected toggleTerminal(terminal: string): void {
    this.drill.setEntity(this.drill.state().entity === terminal ? undefined : terminal);
  }

  protected toggleRule(wf: string, rule: string): void {
    const key = `rule:${wf}:${rule}`;
    this.drill.setFocus(this.drill.state().focus === key ? undefined : key);
  }

  protected onKpiPick(kpiId: string): void {
    if (!kpiId.startsWith('role:')) return;
    const role = kpiId.slice(5);
    const ids = this.workspace().workflows.filter((w) => w.role === role).map((w) => w.dto.id);
    const cur = this.drill.state().workflows;
    const same = cur.length === ids.length && ids.every((id) => cur.includes(id));
    this.drill.setWorkflows(same ? [] : ids);
  }

  protected onBucketClick(ev: { from: number; to: number }): void {
    this.drill.zoom(new Date(ev.from * 1000).toISOString(), new Date(ev.to * 1000).toISOString());
  }

  protected onRangeSelect(ev: { from: number; to: number }): void {
    this.drill.zoom(new Date(ev.from * 1000).toISOString(), new Date(ev.to * 1000).toISOString());
  }
}
