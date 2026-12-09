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
import { InfoDossier } from './info-dossier';
import { buildCohortGrid, buildInfoKpis, resolveInfoRoles } from './info-model';

const NUM = new Intl.NumberFormat();

/**
 * Dedicated Info Dashboard (`preset: "info"`):
 * Built for linked entity rosters, assessments, surveys & incidents (e.g. School 2025/26).
 * Features PII posture badges, cross-workflow 2D cohort heatmaps, statistical factor impact,
 * at-risk priority watchlist, searchable directory, and a 360° Entity Dossier.
 */
@Component({
  selector: 'app-info-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DrillBreadcrumbBar,
    KpiRibbon,
    FacetPanel,
    GridChart,
    ComparePanel,
    InfoDossier,
    RowDrawer,
  ],
  template: `
    <app-drill-breadcrumb-bar
      [workspace]="workspace()"
      [entities]="schoolNames()"
      [showTime]="false"
    />

    @if (roles().piiCount > 0) {
      <div class="privacy-strip" role="note">
        <span class="lock">🔒</span>
        <span>
          <strong>Privacy active:</strong> {{ roles().piiCount }} personal fields are masked
          server-side for non-admin viewers and excluded from charts.
        </span>
      </div>
    }

    <app-kpi-ribbon [items]="kpis()" />

    <!-- Row 1: Academic/Performance Matrix (~55%) + Safety & Wellbeing (~45%) -->
    <div class="row-1">
      <section class="panel perf-panel">
        <header class="p-head">
          <div>
            <h2>Performance &amp; cohort distribution</h2>
            <p class="faint sub">
              Cross-filter by subject, period, or compare two cohort factors simultaneously.
            </p>
          </div>
          <div class="seg-mini">
            <button type="button" [class.on]="perfTab() === 'breakdown'" (click)="perfTab.set('breakdown')">
              Breakdown
            </button>
            <button type="button" [class.on]="perfTab() === 'heatmap'" (click)="perfTab.set('heatmap')">
              2D Cohort Grid
            </button>
          </div>
        </header>

        @if (perfTab() === 'breakdown') {
          <div class="two-sub">
            <app-facet-panel
              title="By Subject"
              [rows]="subjectRows()"
              [loading]="subjectAgg.isLoading()"
              (pick)="drill.toggleDim('subject', $event, roles().assessments?.dto.id)"
            />
            <app-facet-panel
              title="By Period"
              [rows]="periodRows()"
              [loading]="periodAgg.isLoading()"
              (pick)="drill.toggleDim('period', $event, roles().assessments?.dto.id)"
            />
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

      <section class="panel sw-panel">
        <header class="p-head">
          <div>
            <h2>Safety, incidents &amp; wellbeing</h2>
            <p class="faint sub">Click any incident group or severity to filter the cohort.</p>
          </div>
          <div class="seg-mini">
            <button type="button" [class.on]="swTab() === 'incidents'" (click)="swTab.set('incidents')">
              Incidents
            </button>
            <button type="button" [class.on]="swTab() === 'wellbeing'" (click)="swTab.set('wellbeing')">
              Wellbeing
            </button>
          </div>
        </header>

        @if (swTab() === 'incidents') {
          <div class="two-sub">
            <app-facet-panel
              title="Incident Group"
              [rows]="incGroupRows()"
              [loading]="incGroupAgg.isLoading()"
              (pick)="drill.toggleDim('incident_group', $event, roles().incidents?.dto.id)"
            />
            <app-facet-panel
              title="Severity"
              [rows]="incSevRows()"
              [loading]="incSevAgg.isLoading()"
              (pick)="drill.toggleDim('severity', $event, roles().incidents?.dto.id)"
            />
          </div>
        } @else {
          @if (wellbeingBars().length) {
            <div class="wb-bars">
              @for (b of wellbeingBars(); track b.label) {
                <div class="wb-row">
                  <span class="wb-lbl">{{ b.label }}</span>
                  <div class="wb-track">
                    <div class="wb-fill" [style.width.%]="(b.value / 5) * 100"></div>
                  </div>
                  <span class="mono wb-val">{{ b.value.toFixed(2) }} / 5</span>
                </div>
              }
            </div>
          } @else {
            <p class="muted empty">No wellbeing survey data configured in this workspace.</p>
          }
        }
      </section>
    </div>

    <!-- Row 2: Factor Impact Explorer (~50%) + Priority Watchlist (~50%) -->
    <div class="row-2">
      <section class="panel factor-panel">
        <header class="p-head">
          <div>
            <h2>Cross-dataset factor impact</h2>
            <p class="faint sub">
              Statistically meaningful relationships across linked {{ roles().subjectLabel.toLowerCase() }} workflows.
            </p>
          </div>
        </header>
        @if (workspace().workflows.length >= 2) {
          <app-compare-panel [field]="roles().subjectField" [workflows]="allDtos()" />
        } @else {
          <p class="muted empty">Link two or more workflows on {{ roles().subjectField }} to compare factors.</p>
        }
      </section>

      <section class="panel watch-panel">
        <header class="p-head">
          <div>
            <h2>Priority &amp; at-risk watchlist</h2>
            <p class="faint sub">Click any {{ roles().subjectLabel.toLowerCase() }} to open their 360° dossier.</p>
          </div>
          <div class="seg-mini">
            <button type="button" [class.on]="watchMode() === 'lowGrade'" (click)="watchMode.set('lowGrade')">
              Lowest {{ roles().primaryMeasure }}
            </button>
            <button type="button" [class.on]="watchMode() === 'absences'" (click)="watchMode.set('absences')">
              Most absences
            </button>
            <button type="button" [class.on]="watchMode() === 'incidents'" (click)="watchMode.set('incidents')">
              Most incidents
            </button>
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

    <!-- Row 3: Searchable Entity Directory (Hierarchy + Finder) -->
    <section class="panel dir-panel">
      <div class="panel-head">
        <div>
          <h2>{{ roles().subjectLabel }} directory</h2>
          <p class="faint sub">Click a classroom to filter or click any {{ roles().subjectLabel.toLowerCase() }} ID for their 360° profile.</p>
        </div>
        <input
          type="search"
          class="input small search"
          [placeholder]="'Find ' + roles().subjectLabel + ' ID…'"
          [value]="dirQuery()"
          (input)="dirQuery.set($any($event.target).value)"
        />
      </div>
      <div class="dir-split">
        <app-facet-panel
          title="Classrooms"
          [rows]="classroomRows()"
          [loading]="classroomAgg.isLoading()"
          (pick)="drill.toggleDim('classroom', $event, roles().directory?.dto.id)"
        />
        <div class="dir-table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>{{ roles().subjectLabel }} ID</th>
                <th>Avg {{ roles().primaryMeasure }}</th>
                <th>Records</th>
                <th>Profile</th>
              </tr>
            </thead>
            <tbody>
              @for (s of filteredDirectory(); track s.id) {
                <tr class="clickable" (click)="openDossier.set(s.id)">
                  <td class="mono">{{ s.id }}</td>
                  <td class="mono">{{ s.avgGrade !== null ? s.avgGrade.toFixed(1) : '—' }}</td>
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
      <app-info-dossier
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
        [sourceLabel]="workspace().entityLabel"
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
      grid-template-columns: 1fr 1fr;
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
      grid-template-columns: 150px 1fr 68px;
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
export class InfoDashboard {
  private readonly api = inject(Api);
  private readonly data = inject(DataService);
  protected readonly drill = inject(DrillContext);

  readonly workspace = input.required<WorkspaceDef>();

  protected readonly perfTab = signal<'breakdown' | 'heatmap'>('breakdown');
  protected readonly swTab = signal<'incidents' | 'wellbeing'>('incidents');
  protected readonly watchMode = signal<'lowGrade' | 'absences' | 'incidents'>('lowGrade');
  protected readonly dirQuery = signal('');
  protected readonly openDossier = signal<string | null>(null);

  protected readonly roles = computed(() => resolveInfoRoles(this.workspace()));
  protected readonly allDtos = computed(() => this.workspace().workflows.map((w) => w.dto));

  private readonly schoolFilter = computed(() => {
    const ent = this.drill.state().entity;
    const dirWf = this.roles().directory?.dto.id;
    const base = toQueryFilters(this.drill.state().filters);
    if (ent && dirWf) {
      base.unshift({ field: 'school', op: 'eq', value: ent, workflow: dirWf });
    }
    return base;
  });

  // Schools list for entity selector
  protected readonly schoolsAgg = resource({
    params: () => ({ v: this.data.version(), wf: this.roles().directory?.dto.id }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          groupBy: [{ field: 'school' }],
          metrics: [{ agg: 'count', alias: 'n' }],
          pageSize: 50,
        },
      });
    },
  });

  protected readonly schoolNames = computed(
    () => (this.schoolsAgg.value()?.rows ?? []).map((r) => r.keys[0] ?? '').filter(Boolean),
  );

  // KPI summary queries
  protected readonly dirSummary = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().directory?.dto.id,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          metrics: [{ agg: 'count', alias: 'n' }],
        },
      });
    },
  });

  protected readonly assessSummary = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().assessments?.dto.id,
      pm: this.roles().primaryMeasure,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          metrics: [
            { agg: 'avg', field: params.pm, alias: 'avg_pm' },
            { agg: 'avg', field: 'absences', alias: 'avg_abs' },
          ],
        },
      });
    },
  });

  protected readonly surveySummary = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().survey?.dto.id,
      measures: this.roles().surveyMeasures,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf || !params.measures.length) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          metrics: params.measures.slice(0, 8).map((m) => ({ agg: 'avg', field: m, alias: m })),
        },
      });
    },
  });

  protected readonly incSummary = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().incidents?.dto.id,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          metrics: [{ agg: 'count', alias: 'n' }],
        },
      });
    },
  });

  protected readonly kpis = computed(() =>
    buildInfoKpis({
      roles: this.roles(),
      entityCount: this.dirSummary.value() ? Number(this.dirSummary.value()!.totalRows) : null,
      avgPrimary:
        this.assessSummary.value()?.overall?.['avg_pm'] !== undefined
          ? Number(this.assessSummary.value()!.overall['avg_pm'])
          : null,
      avgAbsences:
        this.assessSummary.value()?.overall?.['avg_abs'] !== undefined
          ? Number(this.assessSummary.value()!.overall['avg_abs'])
          : null,
      avgHealth:
        this.surveySummary.value()?.overall?.['health'] !== undefined
          ? Number(this.surveySummary.value()!.overall['health'])
          : null,
      incidentCount: this.incSummary.value() ? Number(this.incSummary.value()!.totalRows) : null,
    }),
  );

  // Breakdowns
  protected readonly subjectAgg = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().assessments?.dto.id,
      pm: this.roles().primaryMeasure,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          groupBy: [{ field: 'subject' }],
          metrics: [{ agg: 'avg', field: params.pm, alias: 'avg' }],
          sortBy: 'avg',
          desc: true,
        },
      });
    },
  });

  protected readonly periodAgg = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().assessments?.dto.id,
      pm: this.roles().primaryMeasure,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          groupBy: [{ field: 'period' }],
          metrics: [{ agg: 'avg', field: params.pm, alias: 'avg' }],
          sortBy: 'group0',
          desc: false,
        },
      });
    },
  });

  protected readonly cohortAgg = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().assessments?.dto.id,
      dirWf: this.roles().directory?.dto.id,
      pm: this.roles().primaryMeasure,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          groupBy: [
            { field: 'study_time' },
            params.dirWf
              ? { field: 'mother_education', workflow: params.dirWf }
              : { field: 'subject' },
          ],
          metrics: [{ agg: 'avg', field: params.pm, alias: 'avg' }],
          pageSize: 100,
        },
      });
    },
  });

  protected readonly cohortGrid = computed(() => {
    const assess = this.roles().assessments;
    const dir = this.roles().directory;
    return buildCohortGrid(
      this.cohortAgg.value(),
      'avg',
      'Study time',
      dir ? 'Mother education' : 'Subject',
      assess?.dataset.order['study_time'] ?? [],
      dir?.dataset.order['mother_education'] ?? [],
    );
  });

  protected readonly incGroupAgg = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().incidents?.dto.id,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          groupBy: [{ field: 'incident_group' }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'n',
          desc: true,
        },
      });
    },
  });

  protected readonly incSevAgg = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().incidents?.dto.id,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          groupBy: [{ field: 'severity' }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'n',
          desc: true,
        },
      });
    },
  });

  protected readonly classroomAgg = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().directory?.dto.id,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          groupBy: [{ field: 'classroom' }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'group0',
          desc: false,
          pageSize: 60,
        },
      });
    },
  });

  // Watchlist & Directory
  protected readonly watchlistQuery = resource({
    params: () => ({
      v: this.data.version(),
      mode: this.watchMode(),
      assessWf: this.roles().assessments?.dto.id,
      incWf: this.roles().incidents?.dto.id,
      sub: this.roles().subjectField,
      pm: this.roles().primaryMeasure,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (params.mode === 'incidents' && params.incWf) {
        return this.api.invoke(queryAnalytics, {
          body: {
            workflow: params.incWf,
            filters: params.filters,
            groupBy: [{ field: params.sub }],
            metrics: [{ agg: 'count', alias: 'm' }],
            sortBy: 'm',
            desc: true,
            pageSize: 12,
          },
        });
      }
      if (!params.assessWf) return null;
      const isAbs = params.mode === 'absences';
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.assessWf,
          filters: params.filters,
          groupBy: [{ field: params.sub }],
          metrics: [{ agg: isAbs ? 'max' : 'avg', field: isAbs ? 'absences' : params.pm, alias: 'm' }],
          sortBy: 'm',
          desc: isAbs,
          pageSize: 12,
        },
      });
    },
  });

  protected readonly directoryQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().assessments?.dto.id ?? this.roles().directory?.dto.id,
      pm: this.roles().primaryMeasure,
      hasPm: !!this.roles().assessments,
      sub: this.roles().subjectField,
      filters: this.schoolFilter(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          filters: params.filters,
          groupBy: [{ field: params.sub }],
          metrics: params.hasPm
            ? [{ agg: 'avg', field: params.pm, alias: 'avg' }]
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
    field: string,
    fixed = false,
  ): FacetRow[] {
    const active = new Set(
      this.drill.state().filters.filter((f) => f.field === field).map((f) => f.value ?? ''),
    );
    return (rows ?? []).map((r) => {
      const key = r.keys[0] ?? '(none)';
      const v = Number(r.values[metricKey] ?? r.count ?? 0);
      return {
        key,
        value: v,
        formatted: fixed ? v.toFixed(2) : NUM.format(v),
        active: active.has(key),
        badgeTone:
          field === 'severity' && key === 'High'
            ? 'danger'
            : field === 'severity' && key === 'Medium'
              ? 'warn'
              : 'neutral',
      };
    });
  }

  protected readonly subjectRows = computed(() =>
    this.toFacet(this.subjectAgg.value()?.rows, 'avg', 'subject', true),
  );
  protected readonly periodRows = computed(() =>
    this.toFacet(this.periodAgg.value()?.rows, 'avg', 'period', true),
  );
  protected readonly incGroupRows = computed(() =>
    this.toFacet(this.incGroupAgg.value()?.rows, 'n', 'incident_group'),
  );
  protected readonly incSevRows = computed(() =>
    this.toFacet(this.incSevAgg.value()?.rows, 'n', 'severity'),
  );
  protected readonly classroomRows = computed(() =>
    this.toFacet(this.classroomAgg.value()?.rows, 'n', 'classroom'),
  );

  protected readonly wellbeingBars = computed(() => {
    const ov = this.surveySummary.value()?.overall;
    if (!ov) return [];
    const labels: Record<string, string> = {
      health: 'Health status',
      family_relationship: 'Family relationship',
      free_time: 'Free time',
      going_out: 'Going out',
      workday_alcohol: 'Workday alcohol',
      weekend_alcohol: 'Weekend alcohol',
    };
    return this.roles()
      .surveyMeasures.filter((m) => ov[m] !== null && ov[m] !== undefined)
      .map((m) => ({ label: labels[m] ?? m, value: Number(ov[m]) }));
  });

  protected readonly watchMetricLabel = computed(() =>
    this.watchMode() === 'incidents'
      ? 'Incidents'
      : this.watchMode() === 'absences'
        ? 'Absences'
        : `Avg ${this.roles().primaryMeasure}`,
  );

  protected readonly watchlistRows = computed(() => {
    const mode = this.watchMode();
    const pass = this.roles().passThreshold;
    return (this.watchlistQuery.value()?.rows ?? [])
      .filter((r) => !!r.keys[0])
      .map((r) => {
        const val = Number(r.values['m'] ?? r.count ?? 0);
        return {
          id: r.keys[0]!,
          metricText: mode === 'lowGrade' ? val.toFixed(1) : NUM.format(Math.round(val)),
          flagged:
            (mode === 'lowGrade' && val < pass) ||
            (mode === 'absences' && val >= 15) ||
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
        avgGrade:
          r.values['avg'] !== undefined && r.values['avg'] !== null
            ? Number(r.values['avg'])
            : null,
        count: Number(r.count ?? 0),
      }));
  });
}
