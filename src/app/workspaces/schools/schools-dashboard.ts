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
import { queryAnalytics } from '../../api/generated/functions';
import { GridChart } from '../../charts/grid-chart';
import { DataService } from '../../core/data';
import { ComparePanel } from '../../graphs/compare-panel';
import { RowDrawer } from '../../graphs/row-drawer';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { DrillContext, toQueryFilters } from '../shared/drill-context';
import { FacetPanel, FacetRow } from '../shared/facet-panel';
import { KpiRibbon } from '../shared/kpi-ribbon';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { SchoolsDossier } from './schools-dossier';
import { buildCohortGrid, buildSchoolsKpis, resolveSchoolsRoles } from './schools-model';

const NUM = new Intl.NumberFormat();

/**
 * Dedicated Subjects dashboard (`preset: "schools"`):
 * Fully schema-agnostic & feed-layout-independent: works identically whether subject data
 * arrives as 1 flat workbook/CSV or 4 linked workbooks. Never exposes workbook layout in graphics;
 * preserves full file/row provenance in the 360° Dossier and Row Drawer for auditing.
 */
@Component({
  selector: 'app-schools-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DrillBreadcrumbBar,
    KpiRibbon,
    FacetPanel,
    GridChart,
    ComparePanel,
    SchoolsDossier,
    RowDrawer,
  ],
  template: `
    <app-drill-breadcrumb-bar
      [workspace]="workspace()"
      [entities]="topHierarchyValues()"
      [showTime]="true"
    />

    @if (roles().piiCount > 0) {
      <div class="privacy-strip" role="note">
        <span>🔒</span>
        <span>
          <strong>Privacy active:</strong> {{ roles().piiCount }} personal fields are masked
          server-side for non-admin viewers and excluded from charts.
        </span>
      </div>
    }

    <app-kpi-ribbon [items]="kpis()" />

    <!-- Row 1: Performance & Cohort + Optional Safety/Wellbeing -->
    <div class="row-1" [class.single]="!hasSafetyOrSurvey()">
      <section class="panel perf-panel">
        <header class="p-head">
          <div>
            <h2>Performance &amp; cohort distribution</h2>
            <p class="faint sub">
              Cross-filter by any available dimension or compare two cohort factors.
            </p>
          </div>
          <div class="seg-mini">
            <button type="button" [class.on]="perfTab() === 'breakdown'" (click)="perfTab.set('breakdown')">
              Breakdown
            </button>
            @if (roles().cohortAxes.length >= 2) {
              <button type="button" [class.on]="perfTab() === 'heatmap'" (click)="perfTab.set('heatmap')">
                2D Cohort Grid
              </button>
            }
          </div>
        </header>

        @if (perfTab() === 'breakdown') {
          <div class="two-sub">
            @if (dim1(); as d1) {
              <app-facet-panel
                [title]="'By ' + d1.label"
                [rows]="dim1Rows()"
                [loading]="dim1Agg.isLoading()"
                (pick)="drill.toggleDim(d1.field, $event, d1.workflow.dto.id)"
              />
            }
            @if (dim2(); as d2) {
              <app-facet-panel
                [title]="'By ' + d2.label"
                [rows]="dim2Rows()"
                [loading]="dim2Agg.isLoading()"
                (pick)="drill.toggleDim(d2.field, $event, d2.workflow.dto.id)"
              />
            }
          </div>
        } @else {
          @if (cohortGrid(); as grid) {
            <app-grid-chart [data]="grid" />
          } @else if (cohortAgg.isLoading()) {
            <div class="skeleton" style="height: 220px"></div>
          } @else {
            <p class="muted empty">No 2D cohort data available for this selection.</p>
          }
        }
      </section>

      @if (hasSafetyOrSurvey()) {
        <section class="panel sw-panel">
          <header class="p-head">
            <div>
              <h2>Safety, incidents &amp; wellbeing</h2>
              <p class="faint sub">Click any category to filter the cohort.</p>
            </div>
            <div class="seg-mini">
              @if (roles().incidentDims.length) {
                <button type="button" [class.on]="activeSwTab() === 'incidents'" (click)="swTab.set('incidents')">
                  Incidents
                </button>
              }
              @if (roles().surveyMeasures.length) {
                <button type="button" [class.on]="activeSwTab() === 'wellbeing'" (click)="swTab.set('wellbeing')">
                  Wellbeing
                </button>
              }
            </div>
          </header>

          @if (activeSwTab() === 'incidents') {
            <div class="two-sub">
              @if (incDim1(); as id1) {
                <app-facet-panel
                  [title]="id1.label"
                  [rows]="inc1Rows()"
                  [loading]="inc1Agg.isLoading()"
                  (pick)="drill.toggleDim(id1.field, $event, id1.workflow.dto.id)"
                />
              }
              @if (incDim2(); as id2) {
                <app-facet-panel
                  [title]="id2.label"
                  [rows]="inc2Rows()"
                  [loading]="inc2Agg.isLoading()"
                  (pick)="drill.toggleDim(id2.field, $event, id2.workflow.dto.id)"
                />
              }
            </div>
          } @else {
            <div class="wb-bars">
              @for (b of wellbeingBars(); track b.label) {
                <div class="wb-row">
                  <span class="wb-lbl">{{ b.label }}</span>
                  <div class="wb-track">
                    <div class="wb-fill" [style.width.%]="Math.min(100, (b.value / 5) * 100)"></div>
                  </div>
                  <span class="mono wb-val">{{ b.value.toFixed(2) }}</span>
                </div>
              }
            </div>
          }
        </section>
      }
    </div>

    <!-- Row 2: Factor Impact Explorer + Priority Watchlist -->
    <div class="row-2" [class.single]="workspace().workflows.length < 2">
      @if (workspace().workflows.length >= 2) {
        <section class="panel factor-panel">
          <header class="p-head">
            <div>
              <h2>Factor impact analysis</h2>
              <p class="faint sub">
                Statistically meaningful relationships across {{ roles().subjectLabel.toLowerCase() }} indicators.
              </p>
            </div>
          </header>
          <app-compare-panel [field]="roles().subjectField" [workflows]="allDtos()" />
        </section>
      }

      <section class="panel watch-panel">
        <header class="p-head">
          <div>
            <h2>Priority &amp; at-risk watchlist</h2>
            <p class="faint sub">
              Click any {{ roles().subjectLabel.toLowerCase() }} to open their 360° dossier.
            </p>
          </div>
          <div class="seg-mini">
            @if (roles().primaryMeasure; as pm) {
              <button type="button" [class.on]="watchMode() === 'primary'" (click)="watchMode.set('primary')">
                Lowest {{ pm.label }}
              </button>
            }
            @if (roles().riskMeasure; as rm) {
              <button type="button" [class.on]="watchMode() === 'risk'" (click)="watchMode.set('risk')">
                Highest {{ rm.label }}
              </button>
            }
            @if (roles().incidents) {
              <button type="button" [class.on]="watchMode() === 'incidents'" (click)="watchMode.set('incidents')">
                Most Incidents
              </button>
            }
          </div>
        </header>

        @if (watchlistQuery.isLoading()) {
          <div class="skeleton" style="height: 200px"></div>
        } @else if (watchlistRows().length) {
          <table class="table">
            <thead>
              <tr>
                <th>{{ roles().subjectLabel }}</th>
                <th>{{ watchMetricLabel() }}</th>
                <th>Records</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (r of watchlistRows(); track r.id) {
                <tr class="clickable" (click)="openDossier.set(r.id)">
                  <td class="mono">{{ r.id }}</td>
                  <td class="mono" [class.bad]="r.flagged">{{ r.metricText }}</td>
                  <td class="mono faint">{{ r.count }}</td>
                  <td class="faint">360° ›</td>
                </tr>
              }
            </tbody>
          </table>
        } @else {
          <p class="muted empty">No flagged {{ roles().subjectLabel.toLowerCase() }}s in current slice.</p>
        }
      </section>
    </div>

    <!-- Row 3: Searchable Entity Directory -->
    <section class="panel dir-panel">
      <div class="panel-head">
        <div>
          <h2>{{ roles().subjectLabel }} directory</h2>
          <p class="faint sub">
            Click any {{ roles().subjectLabel.toLowerCase() }} ID for their 360° profile and raw audit records.
          </p>
        </div>
        <input
          type="search"
          class="input small search"
          [placeholder]="'Find ' + roles().subjectLabel + ' ID…'"
          [value]="dirQuery()"
          (input)="dirQuery.set($any($event.target).value)"
        />
      </div>
      <div class="dir-split" [class.no-side]="!subHierarchyDim()">
        @if (subHierarchyDim(); as sh) {
          <app-facet-panel
            [title]="sh.label + 's'"
            [rows]="subHierarchyRows()"
            [loading]="subHierarchyAgg.isLoading()"
            (pick)="drill.toggleDim(sh.field, $event, sh.workflow.dto.id)"
          />
        }
        <div class="dir-table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>{{ roles().subjectLabel }} ID</th>
                @if (roles().primaryMeasure; as pm) {
                  <th>Avg {{ pm.label }}</th>
                }
                <th>Records</th>
                <th>Profile</th>
              </tr>
            </thead>
            <tbody>
              @for (s of filteredDirectory(); track s.id) {
                <tr class="clickable" (click)="openDossier.set(s.id)">
                  <td class="mono">{{ s.id }}</td>
                  @if (roles().primaryMeasure) {
                    <td class="mono">{{ s.avgPrimary !== null ? s.avgPrimary.toFixed(1) : '—' }}</td>
                  }
                  <td class="mono faint">{{ s.count }}</td>
                  <td><span class="open-pill">Open 360° ›</span></td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="4" class="muted">No matching {{ roles().subjectLabel.toLowerCase() }}s.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </section>

    @if (openDossier(); as eid) {
      <app-schools-dossier
        [workspace]="workspace()"
        [subjectField]="roles().subjectField"
        [entityId]="eid"
        (closed)="openDossier.set(null)"
        (openRow)="drill.openRow($event)"
      />
    }

    @if (drill.state().row; as rid) {
      <app-row-drawer
        [rowId]="rid"
        [sourceLabel]="roles().subjectLabel"
        (closed)="drill.closeRow()"
        (openRow)="drill.openRow($event)"
      />
    }
  `,
  styles: `
    .privacy-strip {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      margin-bottom: 14px;
      border: 1px solid var(--line);
      border-left: 3px solid var(--s1);
      border-radius: var(--r-md);
      background: var(--surface);
      font-size: 12.5px;
    }
    .row-1 {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
      gap: 14px;
      margin-bottom: 14px;
    }
    .row-1.single,
    .row-2.single {
      grid-template-columns: 1fr;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }
    @media (max-width: 1080px) {
      .row-1,
      .row-2,
      .dir-split,
      .two-sub {
        grid-template-columns: 1fr;
      }
    }
    .perf-panel,
    .sw-panel,
    .factor-panel,
    .watch-panel {
      padding: 14px;
    }
    .p-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
      flex-wrap: wrap;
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
    .two-sub {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 10px;
    }
    .wb-bars {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 6px;
    }
    .wb-row {
      display: grid;
      grid-template-columns: 150px 1fr 56px;
      align-items: center;
      gap: 10px;
      font-size: 12.5px;
    }
    .wb-track {
      height: 8px;
      border-radius: 999px;
      background: var(--line);
      overflow: hidden;
    }
    .wb-fill {
      height: 100%;
      background: var(--s1);
      border-radius: 999px;
    }
    .wb-val {
      text-align: right;
      font-size: 12px;
    }
    .bad {
      color: var(--danger);
      font-weight: 600;
    }
    .dir-panel {
      overflow: hidden;
    }
    .search {
      width: 220px;
    }
    .dir-split {
      display: grid;
      grid-template-columns: 280px 1fr;
      gap: 14px;
      padding: 14px;
    }
    .dir-split.no-side {
      grid-template-columns: 1fr;
    }
    .dir-table-wrap {
      max-height: 360px;
      overflow-y: auto;
    }
    .open-pill {
      font-size: 11.5px;
      font-weight: 500;
    }
    .empty {
      font-size: 12.5px;
      margin: 14px 0;
    }
  `,
})
export class SchoolsDashboard {
  private readonly api = inject(Api);
  private readonly data = inject(DataService);
  protected readonly drill = inject(DrillContext);
  protected readonly Math = Math;

  readonly workspace = input.required<WorkspaceDef>();

  protected readonly perfTab = signal<'breakdown' | 'heatmap'>('breakdown');
  protected readonly swTab = signal<'incidents' | 'wellbeing'>('incidents');
  protected readonly watchMode = signal<'primary' | 'risk' | 'incidents'>('primary');
  protected readonly dirQuery = signal('');
  protected readonly openDossier = signal<string | null>(null);

  protected readonly roles = computed(() => resolveSchoolsRoles(this.workspace()));
  protected readonly allDtos = computed(() => this.workspace().workflows.map((w) => w.dto));
  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  private readonly timeParam = computed(() => {
    const b = this.bounds();
    return b.fromIso || b.toIso ? { from: b.fromIso ?? null, to: b.toIso ?? null } : undefined;
  });

  protected readonly topHierarchyDim = computed(() => this.roles().hierarchy[0] ?? null);
  protected readonly subHierarchyDim = computed(() => this.roles().hierarchy[1] ?? null);
  protected readonly dim1 = computed(() => this.roles().assessmentDims[0] ?? null);
  protected readonly dim2 = computed(() => this.roles().assessmentDims[1] ?? null);
  protected readonly incDim1 = computed(() => this.roles().incidentDims[0] ?? null);
  protected readonly incDim2 = computed(() => this.roles().incidentDims[1] ?? null);

  protected readonly hasSafetyOrSurvey = computed(
    () => this.roles().incidentDims.length > 0 || this.roles().surveyMeasures.length > 0,
  );
  protected readonly activeSwTab = computed(() => {
    const t = this.swTab();
    if (t === 'incidents' && !this.roles().incidentDims.length) return 'wellbeing';
    if (t === 'wellbeing' && !this.roles().surveyMeasures.length) return 'incidents';
    return t;
  });

  private readonly activeFilters = computed(() => {
    const ent = this.drill.state().entity;
    const top = this.topHierarchyDim();
    const base = toQueryFilters(this.drill.state().filters);
    if (ent && top) {
      base.unshift({ field: top.field, op: 'eq', value: ent, workflow: top.workflow.dto.id });
    }
    return base;
  });

  protected readonly topHierarchyAgg = resource({
    params: () => ({ v: this.data.version(), dim: this.topHierarchyDim() }),
    loader: async ({ params }) => {
      if (!params.dim) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.dim.workflow.dto.id,
          groupBy: [{ field: params.dim.field }],
          metrics: [{ agg: 'count', alias: 'n' }],
          pageSize: 60,
        },
      });
    },
  });

  protected readonly topHierarchyValues = computed(
    () => (this.topHierarchyAgg.value()?.rows ?? []).map((r) => r.keys[0] ?? '').filter(Boolean),
  );

  protected readonly dirSummary = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().directory?.dto.id,
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          metrics: [{ agg: 'count', alias: 'n' }],
        },
      });
    },
  });

  protected readonly assessSummary = resource({
    params: () => ({
      v: this.data.version(),
      pm: this.roles().primaryMeasure,
      rm: this.roles().riskMeasure,
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      const wf = params.pm?.workflow.dto.id ?? params.rm?.workflow.dto.id;
      if (!wf) return null;
      const metrics: { agg: string; field: string; alias: string }[] = [];
      if (params.pm && params.pm.workflow.dto.id === wf) {
        metrics.push({ agg: 'avg', field: params.pm.field, alias: 'avg_pm' });
      }
      if (params.rm && params.rm.workflow.dto.id === wf) {
        metrics.push({ agg: 'avg', field: params.rm.field, alias: 'avg_rm' });
      }
      if (!metrics.length) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: wf,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          metrics,
        },
      });
    },
  });

  protected readonly surveySummary = resource({
    params: () => ({
      v: this.data.version(),
      measures: this.roles().surveyMeasures,
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      const first = params.measures[0];
      if (!first) return null;
      const wf = first.workflow.dto.id;
      const sameWf = params.measures.filter((m) => m.workflow.dto.id === wf).slice(0, 8);
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: wf,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          metrics: sameWf.map((m) => ({ agg: 'avg', field: m.field, alias: m.field })),
        },
      });
    },
  });

  protected readonly incSummary = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().incidents?.dto.id,
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          metrics: [{ agg: 'count', alias: 'n' }],
        },
      });
    },
  });

  protected readonly kpis = computed(() => {
    const firstSurvey = this.roles().surveyMeasures[0];
    const surveyVal =
      firstSurvey && this.surveySummary.value()?.overall?.[firstSurvey.field] !== undefined
        ? Number(this.surveySummary.value()!.overall[firstSurvey.field])
        : null;
    return buildSchoolsKpis({
      roles: this.roles(),
      entityCount: this.dirSummary.value() ? Number(this.dirSummary.value()!.totalRows) : null,
      avgPrimary:
        this.assessSummary.value()?.overall?.['avg_pm'] !== undefined
          ? Number(this.assessSummary.value()!.overall['avg_pm'])
          : null,
      avgRisk:
        this.assessSummary.value()?.overall?.['avg_rm'] !== undefined
          ? Number(this.assessSummary.value()!.overall['avg_rm'])
          : null,
      avgSurvey: surveyVal,
      incidentCount: this.incSummary.value() ? Number(this.incSummary.value()!.totalRows) : null,
    });
  });

  protected readonly dim1Agg = resource({
    params: () => ({
      v: this.data.version(),
      dim: this.dim1(),
      pm: this.roles().primaryMeasure,
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.dim) return null;
      const wf = params.pm?.workflow.dto.id ?? params.dim.workflow.dto.id;
      const cross = params.dim.workflow.dto.id !== wf ? params.dim.workflow.dto.id : undefined;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: wf,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          groupBy: [{ field: params.dim.field, ...(cross ? { workflow: cross } : {}) }],
          metrics: params.pm
            ? [{ agg: 'avg', field: params.pm.field, alias: 'v' }]
            : [{ agg: 'count', alias: 'v' }],
          sortBy: 'v',
          desc: true,
        },
      });
    },
  });

  protected readonly dim2Agg = resource({
    params: () => ({
      v: this.data.version(),
      dim: this.dim2(),
      pm: this.roles().primaryMeasure,
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.dim) return null;
      const wf = params.pm?.workflow.dto.id ?? params.dim.workflow.dto.id;
      const cross = params.dim.workflow.dto.id !== wf ? params.dim.workflow.dto.id : undefined;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: wf,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          groupBy: [{ field: params.dim.field, ...(cross ? { workflow: cross } : {}) }],
          metrics: params.pm
            ? [{ agg: 'avg', field: params.pm.field, alias: 'v' }]
            : [{ agg: 'count', alias: 'v' }],
          sortBy: 'group0',
          desc: false,
        },
      });
    },
  });

  protected readonly cohortAgg = resource({
    params: () => ({
      v: this.data.version(),
      axes: this.roles().cohortAxes,
      pm: this.roles().primaryMeasure,
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      const a1 = params.axes[0];
      const a2 = params.axes[1];
      if (!a1 || !a2) return null;
      const wf = params.pm?.workflow.dto.id ?? a1.workflow.dto.id;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: wf,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          groupBy: [
            { field: a1.field, ...(a1.workflow.dto.id !== wf ? { workflow: a1.workflow.dto.id } : {}) },
            { field: a2.field, ...(a2.workflow.dto.id !== wf ? { workflow: a2.workflow.dto.id } : {}) },
          ],
          metrics: params.pm
            ? [{ agg: 'avg', field: params.pm.field, alias: 'v' }]
            : [{ agg: 'count', alias: 'v' }],
          pageSize: 100,
        },
      });
    },
  });

  protected readonly cohortGrid = computed(() => {
    const a1 = this.roles().cohortAxes[0];
    const a2 = this.roles().cohortAxes[1];
    if (!a1 || !a2) return null;
    return buildCohortGrid(
      this.cohortAgg.value(),
      'v',
      a1.label,
      a2.label,
      a1.workflow.dataset.order[a1.field] ?? [],
      a2.workflow.dataset.order[a2.field] ?? [],
    );
  });

  protected readonly inc1Agg = resource({
    params: () => ({
      v: this.data.version(),
      dim: this.incDim1(),
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.dim) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.dim.workflow.dto.id,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          groupBy: [{ field: params.dim.field }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'n',
          desc: true,
        },
      });
    },
  });

  protected readonly inc2Agg = resource({
    params: () => ({
      v: this.data.version(),
      dim: this.incDim2(),
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.dim) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.dim.workflow.dto.id,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          groupBy: [{ field: params.dim.field }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'n',
          desc: true,
        },
      });
    },
  });

  protected readonly subHierarchyAgg = resource({
    params: () => ({
      v: this.data.version(),
      dim: this.subHierarchyDim(),
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.dim) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.dim.workflow.dto.id,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          groupBy: [{ field: params.dim.field }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'group0',
          desc: false,
          pageSize: 60,
        },
      });
    },
  });

  protected readonly watchlistQuery = resource({
    params: () => ({
      v: this.data.version(),
      mode: this.watchMode(),
      r: this.roles(),
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      const { r, mode } = params;
      if (mode === 'incidents' && r.incidents) {
        return this.api.invoke(queryAnalytics, {
          body: {
            workflow: r.incidents.dto.id,
            ...(params.time ? { time: params.time } : {}),
            filters: params.filters,
            groupBy: [{ field: r.subjectField }],
            metrics: [{ agg: 'count', alias: 'm' }],
            sortBy: 'm',
            desc: true,
            pageSize: 12,
          },
        });
      }
      if (mode === 'risk' && r.riskMeasure) {
        return this.api.invoke(queryAnalytics, {
          body: {
            workflow: r.riskMeasure.workflow.dto.id,
            ...(params.time ? { time: params.time } : {}),
            filters: params.filters,
            groupBy: [{ field: r.subjectField }],
            metrics: [{ agg: 'max', field: r.riskMeasure.field, alias: 'm' }],
            sortBy: 'm',
            desc: true,
            pageSize: 12,
          },
        });
      }
      if (!r.primaryMeasure) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: r.primaryMeasure.workflow.dto.id,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          groupBy: [{ field: r.subjectField }],
          metrics: [{ agg: 'avg', field: r.primaryMeasure.field, alias: 'm' }],
          sortBy: 'm',
          desc: false,
          pageSize: 12,
        },
      });
    },
  });

  protected readonly directoryQuery = resource({
    params: () => ({
      v: this.data.version(),
      r: this.roles(),
      time: this.timeParam(),
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      const { r } = params;
      const wf = r.primaryMeasure?.workflow.dto.id ?? r.directory?.dto.id;
      if (!wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: wf,
          ...(params.time ? { time: params.time } : {}),
          filters: params.filters,
          groupBy: [{ field: r.subjectField }],
          metrics: r.primaryMeasure
            ? [{ agg: 'avg', field: r.primaryMeasure.field, alias: 'avg' }]
            : [{ agg: 'count', alias: 'n' }],
          sortBy: 'group0',
          desc: false,
          pageSize: 120,
        },
      });
    },
  });

  private toFacet(
    rows: readonly { keys: readonly (string | null)[]; values: Record<string, unknown>; count: number | string }[] | undefined,
    metricKey: string,
    field: string | undefined,
    fixed = false,
  ): FacetRow[] {
    if (!field) return [];
    const active = new Set(
      this.drill.state().filters.filter((f) => f.field === field).map((f) => f.value ?? ''),
    );
    return (rows ?? [])
      .filter((r) => typeof r.keys[0] === 'string' && r.keys[0].trim().length > 0)
      .map((r) => {
        const key = r.keys[0]!;
        const v = Number(r.values[metricKey] ?? r.count ?? 0);
        return {
          key,
          value: v,
          formatted: fixed ? v.toFixed(2) : NUM.format(v),
          active: active.has(key),
          badgeTone:
            field.toLowerCase().includes('sev') && key === 'High'
              ? 'danger'
              : field.toLowerCase().includes('sev') && key === 'Medium'
                ? 'warn'
                : 'neutral',
        };
      });
  }

  protected readonly dim1Rows = computed(() =>
    this.toFacet(this.dim1Agg.value()?.rows, 'v', this.dim1()?.field, !!this.roles().primaryMeasure),
  );
  protected readonly dim2Rows = computed(() =>
    this.toFacet(this.dim2Agg.value()?.rows, 'v', this.dim2()?.field, !!this.roles().primaryMeasure),
  );
  protected readonly inc1Rows = computed(() =>
    this.toFacet(this.inc1Agg.value()?.rows, 'n', this.incDim1()?.field),
  );
  protected readonly inc2Rows = computed(() =>
    this.toFacet(this.inc2Agg.value()?.rows, 'n', this.incDim2()?.field),
  );
  protected readonly subHierarchyRows = computed(() =>
    this.toFacet(this.subHierarchyAgg.value()?.rows, 'n', this.subHierarchyDim()?.field),
  );

  protected readonly wellbeingBars = computed(() => {
    const ov = this.surveySummary.value()?.overall;
    if (!ov) return [];
    return this.roles()
      .surveyMeasures.filter((m) => ov[m.field] !== null && ov[m.field] !== undefined)
      .map((m) => ({ label: m.label, value: Number(ov[m.field]) }));
  });

  protected readonly watchMetricLabel = computed(() => {
    const r = this.roles();
    if (this.watchMode() === 'incidents') return 'Incidents';
    if (this.watchMode() === 'risk' && r.riskMeasure) return r.riskMeasure.label;
    return r.primaryMeasure ? `Avg ${r.primaryMeasure.label}` : 'Count';
  });

  protected readonly watchlistRows = computed(() => {
    const mode = this.watchMode();
    const pass = this.roles().passThreshold;
    return (this.watchlistQuery.value()?.rows ?? [])
      .filter((r) => !!r.keys[0])
      .map((r) => {
        const val = Number(r.values['m'] ?? r.count ?? 0);
        return {
          id: r.keys[0]!,
          metricText: mode === 'primary' ? val.toFixed(1) : NUM.format(Math.round(val)),
          flagged:
            (mode === 'primary' && val < pass) ||
            (mode === 'risk' && val >= 15) ||
            (mode === 'incidents' && val >= 3),
          count: Number(r.count ?? 0),
        };
      });
  });

  protected readonly filteredDirectory = computed(() => {
    const q = this.dirQuery().trim().toLowerCase();
    return (this.directoryQuery.value()?.rows ?? [])
      .filter((r) => !!r.keys[0] && (!q || r.keys[0]!.toLowerCase().includes(q)))
      .slice(0, 60)
      .map((r) => ({
        id: r.keys[0]!,
        avgPrimary:
          r.values['avg'] !== undefined && r.values['avg'] !== null
            ? Number(r.values['avg'])
            : null,
        count: Number(r.count ?? 0),
      }));
  });
}
