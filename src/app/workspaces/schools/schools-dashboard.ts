// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { GridChart } from '../../charts/grid-chart';
import { ComparePanel } from '../../graphs/compare-panel';
import { RowDrawer } from '../../graphs/row-drawer';
import { LookButton } from '../../look/look-button';
import { MoreRows } from '../../ui/more-rows';
import { FacetPanel } from '../../ui/widgets/facet-panel';
import { KpiRibbon } from '../../ui/widgets/kpi-ribbon';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { RuleSections } from '../shared/rule-sections';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { SchoolsDossier } from './schools-dossier';
import { SchoolsConfig } from './schools-model';
import { SchoolsBloc } from './schools.bloc';

/**
 * Dedicated Subjects dashboard (`preset: "schools"`):
 * Fully schema-agnostic & feed-layout-independent: works identically whether subject data
 * arrives as 1 flat workbook/CSV or 4 linked workbooks. Never exposes workbook layout in graphics;
 * preserves full file/row provenance in the 360° Dossier and Row Drawer for auditing.
 */
@Component({
  selector: 'app-schools-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SchoolsBloc],
  host: { class: 'dash' },
  imports: [
    RuleSections,
    DrillBreadcrumbBar,
    KpiRibbon,
    FacetPanel,
    MoreRows,
    GridChart,
    ComparePanel,
    SchoolsDossier,
    RowDrawer,
    LookButton,
  ],
  template: `
    <div class="scope">
      <app-drill-breadcrumb-bar
        [workspace]="bloc.workspace()"
        [entities]="bloc.topValues()"
        [entityLabel]="bloc.topDim()?.label"
        [showTime]="true"
      />
    </div>

    @if (bloc.failed()) {
      <div class="error-box">Some figures could not be loaded. Try again later.</div>
    }

    @if (bloc.roles().piiCount > 0) {
      <div class="privacy-strip" role="note">
        <span>🔒</span>
        <span>
          <strong>Privacy active:</strong> {{ bloc.roles().piiCount }} personal fields are masked
          server-side for non-admin viewers and excluded from charts.
        </span>
      </div>
    }

    <app-kpi-ribbon [items]="bloc.kpis()" [looks]="bloc.kpiLooks()" />

    <!-- Row 1: Performance & Cohort + Optional Safety/Wellbeing -->
    <section class="block">
      <span class="eyebrow">01 · Performance &amp; cohorts</span>
      <div class="row-1" [class.single]="!bloc.hasSafetyOrSurvey()">
        <section class="panel perf-panel">
          <header class="p-head">
            <div>
              <h2>Performance &amp; cohort distribution</h2>
              <p class="faint sub">
                Cross-filter by any available dimension or compare two cohort factors.
              </p>
            </div>
            <div class="seg-mini">
              <button
                type="button"
                [class.on]="bloc.state().perfTab === 'breakdown'"
                (click)="bloc.add({ type: 'perfTabPicked', tab: 'breakdown' })"
              >
                Breakdown
              </button>
              @if (bloc.roles().cohortAxes.length >= 2) {
                <button
                  type="button"
                  [class.on]="bloc.state().perfTab === 'heatmap'"
                  (click)="bloc.add({ type: 'perfTabPicked', tab: 'heatmap' })"
                >
                  2D Cohort Grid
                </button>
              }
            </div>
            @if (bloc.state().perfTab === 'heatmap') {
              <app-look [look]="bloc.looks().cohort" />
            }
          </header>

          @if (bloc.state().perfTab === 'breakdown') {
            <div class="two-sub">
              @if (bloc.dim1(); as d1) {
                <app-facet-panel
                  [title]="'By ' + d1.label"
                  [rows]="bloc.dim1Rows()"
                  [loading]="bloc.dim1Loading()"
                  [left]="bloc.parts.dim1.left()"
                  [loadingMore]="bloc.parts.dim1.loadingMore()"
                  (more)="bloc.add({ type: 'morePressed', list: 'dim1', how: $event })"
                  (pick)="
                    bloc.add({
                      type: 'dimPicked',
                      field: d1.field,
                      value: $event,
                      workflow: d1.workflow.dto.id,
                    })
                  "
                  ><app-look [look]="bloc.looks().dim1"
                /></app-facet-panel>
              }
              @if (bloc.dim2(); as d2) {
                <app-facet-panel
                  [title]="'By ' + d2.label"
                  [rows]="bloc.dim2Rows()"
                  [loading]="bloc.dim2Loading()"
                  [left]="bloc.parts.dim2.left()"
                  [loadingMore]="bloc.parts.dim2.loadingMore()"
                  (more)="bloc.add({ type: 'morePressed', list: 'dim2', how: $event })"
                  (pick)="
                    bloc.add({
                      type: 'dimPicked',
                      field: d2.field,
                      value: $event,
                      workflow: d2.workflow.dto.id,
                    })
                  "
                  ><app-look [look]="bloc.looks().dim2"
                /></app-facet-panel>
              }
            </div>
          } @else {
            @if (bloc.cohortGrid(); as grid) {
              <app-grid-chart [data]="grid" />
            } @else if (bloc.cohortLoading()) {
              <div class="skeleton" style="height: 220px"></div>
            } @else {
              <p class="muted empty">No 2D cohort data available for this selection.</p>
            }
          }
        </section>

        @if (bloc.hasSafetyOrSurvey()) {
          <section class="panel sw-panel">
            <header class="p-head">
              <div>
                <h2>Safety, incidents &amp; wellbeing</h2>
                <p class="faint sub">Click any category to filter the cohort.</p>
              </div>
              <div class="seg-mini">
                @if (bloc.roles().incidentDims.length) {
                  <button
                    type="button"
                    [class.on]="bloc.safetyTab() === 'incidents'"
                    (click)="bloc.add({ type: 'safetyTabPicked', tab: 'incidents' })"
                  >
                    Incidents
                  </button>
                }
                @if (bloc.roles().surveyMeasures.length) {
                  <button
                    type="button"
                    [class.on]="bloc.safetyTab() === 'wellbeing'"
                    (click)="bloc.add({ type: 'safetyTabPicked', tab: 'wellbeing' })"
                  >
                    Wellbeing
                  </button>
                }
              </div>
              @if (bloc.safetyTab() === 'wellbeing') {
                <app-look [look]="bloc.looks().survey" />
              }
            </header>

            @if (bloc.safetyTab() === 'incidents') {
              <div class="two-sub">
                @if (bloc.incidentDim1(); as id1) {
                  <app-facet-panel
                    [title]="id1.label"
                    [rows]="bloc.incident1Rows()"
                    [loading]="bloc.incident1Loading()"
                    [left]="bloc.parts.incident1.left()"
                    [loadingMore]="bloc.parts.incident1.loadingMore()"
                    (more)="bloc.add({ type: 'morePressed', list: 'incident1', how: $event })"
                    (pick)="
                      bloc.add({
                        type: 'dimPicked',
                        field: id1.field,
                        value: $event,
                        workflow: id1.workflow.dto.id,
                      })
                    "
                    ><app-look [look]="bloc.looks().incident1"
                  /></app-facet-panel>
                }
                @if (bloc.incidentDim2(); as id2) {
                  <app-facet-panel
                    [title]="id2.label"
                    [rows]="bloc.incident2Rows()"
                    [loading]="bloc.incident2Loading()"
                    [left]="bloc.parts.incident2.left()"
                    [loadingMore]="bloc.parts.incident2.loadingMore()"
                    (more)="bloc.add({ type: 'morePressed', list: 'incident2', how: $event })"
                    (pick)="
                      bloc.add({
                        type: 'dimPicked',
                        field: id2.field,
                        value: $event,
                        workflow: id2.workflow.dto.id,
                      })
                    "
                    ><app-look [look]="bloc.looks().incident2"
                  /></app-facet-panel>
                }
              </div>
            } @else {
              <div class="wb-bars">
                @for (b of bloc.wellbeingBars(); track b.label) {
                  <div class="wb-row">
                    <span class="wb-lbl">{{ b.label }}</span>
                    <div class="wb-track">
                      <div
                        class="wb-fill"
                        [style.width.%]="Math.min(100, (b.value / 5) * 100)"
                      ></div>
                    </div>
                    <span class="mono wb-val">{{ b.value.toFixed(2) }}</span>
                  </div>
                }
              </div>
            }
          </section>
        }
      </div>
    </section>

    <!-- Row 2: Factor Impact Explorer + Priority Watchlist -->
    <section class="block">
      <span class="eyebrow">02 · Drivers &amp; watchlist</span>
      <div class="row-2" [class.single]="bloc.workspace().workflows.length < 2">
        @if (bloc.workspace().workflows.length >= 2) {
          <section class="panel factor-panel">
            <header class="p-head">
              <div>
                <h2>Factor impact analysis</h2>
                <p class="faint sub">
                  Statistically meaningful relationships across
                  {{ bloc.roles().subjectLabel.toLowerCase() }} indicators.
                </p>
              </div>
            </header>
            <app-compare-panel [field]="bloc.roles().subjectField" [workflows]="bloc.workflows()" />
          </section>
        }

        <section class="panel watch-panel">
          <header class="p-head">
            <div>
              <h2>Priority &amp; at-risk watchlist</h2>
              <p class="faint sub">
                Click any {{ bloc.roles().subjectLabel.toLowerCase() }} to open their 360° dossier.
              </p>
            </div>
            <div class="seg-mini">
              @if (bloc.roles().primaryMeasure; as pm) {
                <button
                  type="button"
                  [class.on]="bloc.state().watchMode === 'primary'"
                  (click)="bloc.add({ type: 'watchModeSet', mode: 'primary' })"
                >
                  Lowest {{ pm.label }}
                </button>
              }
              @if (bloc.roles().riskMeasure; as rm) {
                <button
                  type="button"
                  [class.on]="bloc.state().watchMode === 'risk'"
                  (click)="bloc.add({ type: 'watchModeSet', mode: 'risk' })"
                >
                  Highest {{ rm.label }}
                </button>
              }
              @if (bloc.roles().incidents) {
                <button
                  type="button"
                  [class.on]="bloc.state().watchMode === 'incidents'"
                  (click)="bloc.add({ type: 'watchModeSet', mode: 'incidents' })"
                >
                  Most Incidents
                </button>
              }
            </div>
            <app-look [look]="bloc.looks().watch" />
          </header>

          @if (bloc.watchLoading()) {
            <div class="skeleton" style="height: 200px"></div>
          } @else if (bloc.watchRows().length) {
            <table class="table">
              <thead>
                <tr>
                  <th>{{ bloc.roles().subjectLabel }}</th>
                  <th>{{ bloc.watchLabel() }}</th>
                  <th>Records</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (r of bloc.watchRows(); track r.id) {
                  <tr
                    class="clickable"
                    (click)="bloc.add({ type: 'dossierOpened', subject: r.id })"
                  >
                    <td class="mono">{{ r.id }}</td>
                    <td class="mono" [class.bad]="r.flagged">{{ r.metricText }}</td>
                    <td class="mono faint">{{ r.count }}</td>
                    <td class="faint">360° ›</td>
                  </tr>
                }
              </tbody>
            </table>
            <app-more-rows
              [shown]="bloc.parts.watch.read()"
              [total]="bloc.parts.watch.total()"
              [loading]="bloc.parts.watch.loadingMore()"
              (more)="bloc.add({ type: 'morePressed', list: 'watch', how: 'some' })"
            />
          } @else {
            <p class="muted empty">
              No flagged {{ bloc.roles().subjectLabel.toLowerCase() }}s in current slice.
            </p>
          }
        </section>
      </div>
    </section>

    <!-- One section per rule of the workspace: its question and its answer for the same period. -->
    <app-rule-sections
      [workspace]="bloc.workspace()"
      [entityField]="bloc.topDim()?.field ?? null"
    />

    <!-- Row 3: Searchable Entity Directory -->
    <section class="block">
      <span class="eyebrow">03 · Directory</span>
      <section class="panel dir-panel">
        <div class="panel-head">
          <div>
            <h2>{{ bloc.roles().subjectLabel }} directory</h2>
            <p class="faint sub">
              Click any {{ bloc.roles().subjectLabel.toLowerCase() }} ID for their 360° profile and
              individual records.
            </p>
          </div>
          <input
            type="search"
            class="input small search"
            [placeholder]="'Find ' + bloc.roles().subjectLabel + ' ID…'"
            [value]="bloc.state().directorySearch"
            (input)="bloc.add({ type: 'directorySearchTyped', text: $any($event.target).value })"
          />
        </div>
        <div class="dir-split" [class.no-side]="!bloc.subDim()">
          @if (bloc.subDim(); as sh) {
            <app-facet-panel
              [title]="sh.label + 's'"
              [rows]="bloc.subRows()"
              [loading]="bloc.subLoading()"
              [left]="bloc.parts.sub.left()"
              [loadingMore]="bloc.parts.sub.loadingMore()"
              (more)="bloc.add({ type: 'morePressed', list: 'sub', how: $event })"
              (pick)="
                bloc.add({
                  type: 'dimPicked',
                  field: sh.field,
                  value: $event,
                  workflow: sh.workflow.dto.id,
                })
              "
              ><app-look [look]="bloc.looks().sub"
            /></app-facet-panel>
          }
          <div class="dir-table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>{{ bloc.roles().subjectLabel }} ID</th>
                  @if (bloc.roles().primaryMeasure; as pm) {
                    <th>Avg {{ pm.label }}</th>
                  }
                  <th>Records</th>
                  <th>Profile</th>
                </tr>
              </thead>
              <tbody>
                @for (s of bloc.directory(); track s.id) {
                  <tr
                    class="clickable"
                    (click)="bloc.add({ type: 'dossierOpened', subject: s.id })"
                  >
                    <td class="mono">{{ s.id }}</td>
                    @if (bloc.roles().primaryMeasure) {
                      <td class="mono">
                        {{ s.avgPrimary !== null ? s.avgPrimary.toFixed(1) : '—' }}
                      </td>
                    }
                    <td class="mono faint">{{ s.count }}</td>
                    <td><span class="open-pill">Open 360° ›</span></td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="4" class="muted">
                      No matching {{ bloc.roles().subjectLabel.toLowerCase() }}s.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
            <app-more-rows
              [shown]="bloc.parts.directory.read()"
              [total]="bloc.parts.directory.total()"
              [loading]="bloc.parts.directory.loadingMore()"
              (more)="bloc.add({ type: 'morePressed', list: 'directory', how: 'some' })"
            />
          </div>
        </div>
      </section>
    </section>

    @if (bloc.state().dossier; as eid) {
      <app-schools-dossier
        [workspace]="bloc.workspace()"
        [subjectField]="bloc.roles().subjectField"
        [entityId]="eid"
        (closed)="bloc.add({ type: 'dossierClosed' })"
        (openRow)="bloc.add({ type: 'rowOpened', row: $event })"
      />
    }

    @if (bloc.url().row; as rid) {
      <app-row-drawer
        [rowId]="rid"
        [sourceLabel]="bloc.workspace().sourceLabel"
        (closed)="bloc.add({ type: 'rowClosed' })"
        (openRow)="bloc.add({ type: 'rowOpened', row: $event })"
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
      font-size: var(--fs-sm);
    }
    .row-1 {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
      gap: var(--sp-4);
    }
    .row-1.single,
    .row-2.single {
      grid-template-columns: 1fr;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-4);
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
      padding: var(--sp-5);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-sm);
    }
    .wb-track {
      height: 8px;
      border-radius: var(--r-pill);
      background: var(--line);
      overflow: hidden;
    }
    .wb-fill {
      height: 100%;
      background: var(--s1);
      border-radius: var(--r-pill);
    }
    .wb-val {
      text-align: right;
      font-size: var(--fs-xs);
    }
    .bad {
      color: var(--danger);
      font-weight: var(--fw-strong);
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
      padding: var(--sp-5);
    }
    .dir-split.no-side {
      grid-template-columns: 1fr;
    }
    .dir-table-wrap {
      max-height: 360px;
      overflow-y: auto;
    }
    .open-pill {
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
    }
    .empty {
      font-size: var(--fs-sm);
      margin: 14px 0;
    }
  `,
})
export class SchoolsDashboard implements OnChanges {
  protected readonly bloc = inject(SchoolsBloc);
  protected readonly Math = Math;

  readonly workspace = input.required<WorkspaceDef>();
  readonly config = input<Partial<SchoolsConfig>>({});

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace(), config: this.config() });
  }
}
