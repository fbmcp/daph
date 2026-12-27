// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { GridChart } from '../../charts/grid-chart';
import { TimeChart } from '../../charts/time-chart';
import { RowDrawer } from '../../graphs/row-drawer';
import { LookButton } from '../../look/look-button';
import { RowsTable } from '../../graphs/rows-table';
import { plural } from '../../core/dataset';
import { MoreRows } from '../../ui/more-rows';
import { FacetPanel } from '../../ui/widgets/facet-panel';
import { KpiRibbon } from '../../ui/widgets/kpi-ribbon';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { RuleSections } from '../shared/rule-sections';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { RealEstateConfig } from './real-estate-model';
import { RealEstateBloc } from './real-estate.bloc';

/**
 * Dedicated Transactions dashboard (`preset: "real-estate"`):
 * Built for dated transaction registries.
 * Supports multi-dimensional geographic drill-down (Region → District → Town → Postcode),
 * price-band distribution, type × status valuation grid, and PII-safe registry inspection.
 */
@Component({
  selector: 'app-real-estate-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RealEstateBloc],
  host: { class: 'dash' },
  imports: [
    RuleSections,
    DrillBreadcrumbBar,
    KpiRibbon,
    TimeChart,
    GridChart,
    FacetPanel,
    MoreRows,
    RowsTable,
    RowDrawer,
    LookButton,
  ],
  template: `
    <div class="scope">
      <app-drill-breadcrumb-bar
        [workspace]="bloc.workspace()"
        [entities]="bloc.counties()"
        [entityLabel]="bloc.topGeoLabel()"
        [showTime]="true"
      />
    </div>

    @if (bloc.failed()) {
      <div class="error-box">Some figures could not be loaded. Try again later.</div>
    }

    @if (bloc.roles().piiCount > 0) {
      <div class="privacy-strip" role="note">
        <span>🔒</span>
        <span> Street addresses are hidden, except for administrators. </span>
      </div>
    }

    <app-kpi-ribbon [items]="bloc.kpis()" [looks]="bloc.kpiLooks()" />

    <!-- Row 1: Monthly Market Trend (~55%) + Geographic Drill-Down (~45%) -->
    <section class="block">
      <span class="eyebrow">01 · Over time</span>
      <div class="row-1">
        <section class="panel trend-panel">
          <header class="p-head">
            <div>
              <h2>Sales by month</h2>
              <p class="faint sub">Click a month, or drag over some, to see only those.</p>
            </div>
            <div class="seg-mini">
              <button
                type="button"
                [class.on]="bloc.state().trendMode === 'volume'"
                (click)="bloc.add({ type: 'trendModeSet', mode: 'volume' })"
              >
                Sales
              </button>
              <button
                type="button"
                [class.on]="bloc.state().trendMode === 'median'"
                (click)="bloc.add({ type: 'trendModeSet', mode: 'median' })"
              >
                Middle price
              </button>
            </div>
            <app-look [look]="bloc.looks().trend" />
          </header>
          @if (bloc.trendChart(); as tc) {
            <app-time-chart
              [data]="tc"
              (bucketClick)="bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })"
              (rangeSelect)="bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })"
            />
            <app-more-rows
              [shown]="bloc.parts.trend.read()"
              [total]="bloc.parts.trend.total()"
              [loading]="bloc.parts.trend.loadingMore()"
              [words]="{ first: 'The latest', what: 'months' }"
              button="Show older months"
              (more)="bloc.add({ type: 'morePressed', list: 'trend', how: 'some' })"
            />
          } @else if (bloc.trendLoading()) {
            <div class="skeleton" style="height: 240px"></div>
          } @else {
            <p class="muted empty">No sales in this period.</p>
          }
        </section>

        <section class="panel geo-panel">
          <div class="geo-bar">
            <div class="tab-row">
              @for (g of bloc.geoTabs(); track g.field) {
                <button
                  type="button"
                  [class.on]="bloc.geoField() === g.field"
                  (click)="bloc.add({ type: 'geoTabPicked', field: g.field })"
                >
                  {{ g.label }}
                </button>
              }
            </div>
            <div class="seg-mini">
              <button
                type="button"
                [class.on]="bloc.state().geoMetric === 'n'"
                (click)="bloc.add({ type: 'geoMetricSet', metric: 'n' })"
              >
                Sales
              </button>
              <button
                type="button"
                [class.on]="bloc.state().geoMetric === 'p50'"
                (click)="bloc.add({ type: 'geoMetricSet', metric: 'p50' })"
              >
                Middle price
              </button>
            </div>
          </div>
          <app-facet-panel
            [embedded]="true"
            [title]="'Top ' + plural(bloc.geoLabel()).toLowerCase()"
            subtitle="Click a place to see only its sales"
            [rows]="bloc.geoRows()"
            [loading]="bloc.geoLoading()"
            [left]="bloc.parts.geo.left()"
            [loadingMore]="bloc.parts.geo.loadingMore()"
            (more)="bloc.add({ type: 'morePressed', list: 'geo', how: $event })"
            (pick)="bloc.add({ type: 'geoPicked', value: $event })"
            ><app-look [look]="bloc.looks().geo"
          /></app-facet-panel>
        </section>
      </div>
    </section>

    <!-- Row 2: 3-Column Valuation & Composition Matrix -->
    <section class="block">
      <span class="eyebrow">02 · Prices by type</span>
      <div class="row-2">
        <app-facet-panel
          title="Price bands"
          subtitle="Click one to see only those sales"
          [rows]="bloc.bandRows()"
          [loading]="bloc.bandLoading()"
          [left]="bloc.parts.band.left()"
          [loadingMore]="bloc.parts.band.loadingMore()"
          (more)="bloc.add({ type: 'morePressed', list: 'band', how: $event })"
          (pick)="bloc.add({ type: 'priceBandPicked', value: $event })"
          ><app-look [look]="bloc.looks().band"
        /></app-facet-panel>

        <section class="panel grid-panel">
          <header class="p-head">
            <div>
              <h2>Middle price by {{ gridNames().join(' and ').toLowerCase() }}</h2>
            </div>
            <app-look [look]="bloc.looks().valuation" />
          </header>
          @if (bloc.valuationGrid(); as vg) {
            <app-grid-chart [data]="vg" />
            <app-more-rows
              [shown]="bloc.parts.valuation.read()"
              [total]="bloc.parts.valuation.total()"
              [loading]="bloc.parts.valuation.loadingMore()"
              [words]="{ what: 'prices' }"
              (more)="bloc.add({ type: 'morePressed', list: 'valuation', how: 'some' })"
            />
          } @else if (bloc.valuationLoading()) {
            <div class="skeleton" style="height: 190px"></div>
          } @else {
            <p class="muted empty">No prices for this choice.</p>
          }
        </section>

        <section class="panel comp-panel">
          <div class="tab-row pad-tabs">
            @for (t of bloc.compTabs(); track t.field) {
              <button
                type="button"
                [class.on]="bloc.compField() === t.field"
                (click)="bloc.add({ type: 'compTabPicked', field: t.field })"
              >
                {{ t.label }}
              </button>
            }
          </div>
          <app-facet-panel
            [embedded]="true"
            [title]="'Middle price by ' + bloc.compLabel().toLowerCase()"
            subtitle="Click one to see only those sales"
            [rows]="bloc.compRows()"
            [loading]="bloc.compLoading()"
            [left]="bloc.parts.comp.left()"
            [loadingMore]="bloc.parts.comp.loadingMore()"
            (more)="bloc.add({ type: 'morePressed', list: 'comp', how: $event })"
            (pick)="bloc.add({ type: 'compPicked', value: $event })"
            ><app-look [look]="bloc.looks().comp"
          /></app-facet-panel>
        </section>
      </div>
    </section>

    <!-- One section per rule of the workspace: its question and its answer for the same period. -->
    @if (expert()) {
      <app-rule-sections [workspace]="bloc.workspace()" [entityField]="bloc.topGeoField()" />
    }

    <!-- Row 3: Property Sales Ledger & Registry Drawer -->
    <section class="block">
      <span class="eyebrow">03 · All sales</span>
      <section class="panel ledger-panel">
        <div class="panel-head">
          <div>
            <h2>Every sale</h2>
            @if (!plain()) {
              <p class="faint sub">Click a sale to see all of it.</p>
            }
          </div>
          <input
            type="search"
            class="input small search"
            placeholder="Search the sales…"
            [value]="bloc.url().q ?? ''"
            (input)="bloc.add({ type: 'searchTyped', text: $any($event.target).value })"
          />
        </div>
        @if (bloc.roles().sales; as wf) {
          <app-rows-table
            [workflow]="wf.dto.id"
            [from]="bloc.fromSec()"
            [to]="bloc.toSec()"
            [untimed]="bloc.untimed()"
            [attrs]="bloc.ledgerAttrs()"
            [text]="bloc.url().q ?? ''"
            [selected]="bloc.url().row"
            [words]="saleWords"
            [fields]="plain() ? bloc.saleFields() : undefined"
            (open)="bloc.add({ type: 'rowOpened', row: $event })"
          />
        }
      </section>
    </section>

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
      border-left: 3px solid var(--s6);
      border-radius: var(--r-md);
      background: var(--surface);
      font-size: var(--fs-sm);
    }
    .row-1 {
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
      gap: var(--sp-4);
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--sp-4);
    }
    @media (max-width: 1120px) {
      .row-1,
      .row-2 {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .trend-panel,
    .grid-panel {
      padding: var(--sp-5);
    }
    .geo-panel,
    .comp-panel {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .geo-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--line);
      flex-wrap: wrap;
    }
    .pad-tabs {
      padding: 10px 14px;
      border-bottom: 1px solid var(--line);
    }
    .tab-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .tab-row button {
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 2px 8px;
      font-size: var(--fs-2xs);
      cursor: pointer;
    }
    .tab-row button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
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
    .ledger-panel {
      overflow: hidden;
    }
    .search {
      width: 240px;
    }
    .empty {
      font-size: var(--fs-sm);
      margin: 14px 0;
    }
  `,
})
export class RealEstateDashboard implements OnChanges {
  protected readonly bloc = inject(RealEstateBloc);
  protected readonly plural = plural;
  protected readonly saleWords = { one: 'sale', many: 'sales' };
  protected readonly gridNames = this.bloc.gridNames;

  readonly workspace = input.required<WorkspaceDef>();
  readonly config = input<Partial<RealEstateConfig>>({});
  /** For people who own houses: each sale in words, without the stored line behind it. */
  readonly plain = input(false);
  /** Shows what only administrators use, such as the rules. */
  readonly expert = input(true);

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace(), config: this.config() });
  }
}
