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
import { TimeChart } from '../../charts/time-chart';
import { DataService } from '../../core/data';
import { RowDrawer } from '../../graphs/row-drawer';
import { RowsTable } from '../../graphs/rows-table';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { DrillContext, toQueryFilters } from '../shared/drill-context';
import { FacetPanel, FacetRow } from '../shared/facet-panel';
import { KpiRibbon } from '../shared/kpi-ribbon';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  buildRealEstateKpis,
  buildRealEstateTrend,
  buildValuationGrid,
  formatPropertyMoney,
  resolveRealEstateRoles,
} from './real-estate-model';

const INT = new Intl.NumberFormat();

/**
 * Dedicated Real Estate Dashboard (`preset: "real-estate"`):
 * Built for property sales registries (e.g. UK HM Land Registry Price Paid Data).
 * Supports multi-dimensional geographic drill-down (County -> District -> Town -> Postcode),
 * price-band distribution, Property Type x Tenure valuation grid, and PII-safe registry inspection.
 */
@Component({
  selector: 'app-real-estate-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DrillBreadcrumbBar,
    KpiRibbon,
    TimeChart,
    GridChart,
    FacetPanel,
    RowsTable,
    RowDrawer,
  ],
  template: `
    <app-drill-breadcrumb-bar
      [workspace]="workspace()"
      [entities]="counties()"
      [showTime]="true"
    />

    @if (roles().piiCount > 0) {
      <div class="privacy-strip" role="note">
        <span>🔒</span>
        <span>
          <strong>Privacy active:</strong> {{ roles().piiCount }} street-address fields are masked
          server-side for non-admin viewers.
        </span>
      </div>
    }

    <app-kpi-ribbon [items]="kpis()" />

    <!-- Row 1: Monthly Market Trend (~55%) + Geographic Drill-Down (~45%) -->
    <div class="row-1">
      <section class="panel trend-panel">
        <header class="p-head">
          <div>
            <h2>Market trend (monthly)</h2>
            <p class="faint sub">
              Drag to zoom or click a month to filter geographic &amp; property breakdowns.
            </p>
          </div>
          <div class="seg-mini">
            <button type="button" [class.on]="trendMode() === 'volume'" (click)="trendMode.set('volume')">
              Sales Volume
            </button>
            <button type="button" [class.on]="trendMode() === 'median'" (click)="trendMode.set('median')">
              Median Price
            </button>
          </div>
        </header>
        @if (trendChart(); as tc) {
          <app-time-chart
            [data]="tc"
            (bucketClick)="onZoom($event)"
            (rangeSelect)="onZoom($event)"
          />
        } @else if (trendQuery.isLoading()) {
          <div class="skeleton" style="height: 240px"></div>
        } @else {
          <p class="muted empty">No sales trend data in this time window.</p>
        }
      </section>

      <section class="panel geo-panel">
        <div class="geo-bar">
          <div class="tab-row">
            @for (g of geoTabs(); track g.field) {
              <button
                type="button"
                [class.on]="geoField() === g.field"
                (click)="geoField.set(g.field)"
              >
                {{ g.label }}
              </button>
            }
          </div>
          <div class="seg-mini">
            <button type="button" [class.on]="geoMetric() === 'n'" (click)="geoMetric.set('n')">
              Volume
            </button>
            <button type="button" [class.on]="geoMetric() === 'p50'" (click)="geoMetric.set('p50')">
              Median £
            </button>
          </div>
        </div>
        <app-facet-panel
          [title]="'Top ' + geoLabel() + 's'"
          subtitle="Click any location to drill down into districts, towns &amp; transactions"
          [rows]="geoRows()"
          [loading]="geoQuery.isLoading()"
          (pick)="onGeoPick($event)"
        />
      </section>
    </div>

    <!-- Row 2: 3-Column Valuation & Composition Matrix -->
    <div class="row-2">
      <app-facet-panel
        title="Price bands"
        subtitle="Click a price bracket to filter the market"
        [rows]="priceBandRows()"
        [loading]="priceBandQuery.isLoading()"
        (pick)="drill.toggleDim(roles().priceBandField, $event)"
      />

      <section class="panel grid-panel">
        <header class="p-head">
          <div>
            <h2>Median price: Type × Tenure</h2>
            <p class="faint sub">Valuation matrix across property type &amp; tenure</p>
          </div>
        </header>
        @if (valuationGrid(); as vg) {
          <app-grid-chart [data]="vg" />
        } @else if (valuationQuery.isLoading()) {
          <div class="skeleton" style="height: 190px"></div>
        } @else {
          <p class="muted empty">No valuation pairs available for this filter.</p>
        }
      </section>

      <section class="panel comp-panel">
        <div class="tab-row pad-tabs">
          @for (t of compTabs(); track t.field) {
            <button
              type="button"
              [class.on]="compField() === t.field"
              (click)="compField.set(t.field)"
            >
              {{ t.label }}
            </button>
          }
        </div>
        <app-facet-panel
          [title]="'Median price by ' + compLabel()"
          subtitle="Click any bar to cross-filter sales"
          [rows]="compRows()"
          [loading]="compQuery.isLoading()"
          (pick)="drill.toggleDim(compField(), $event)"
        />
      </section>
    </div>

    <!-- Row 3: Property Sales Ledger & Registry Drawer -->
    <section class="panel ledger-panel">
      <div class="panel-head">
        <div>
          <h2>Property sales registry</h2>
          <p class="faint sub">
            Click any sale to inspect full transaction details &amp; PII-masked street address.
          </p>
        </div>
        <input
          type="search"
          class="input small search"
          placeholder="Search postcode, town, tx ID…"
          [value]="drill.state().q ?? ''"
          (input)="drill.setSearch($any($event.target).value)"
        />
      </div>
      @if (roles().sales; as wf) {
        <app-rows-table
          [workflow]="wf.dto.id"
          [from]="fromSec()"
          [to]="toSec()"
          [untimed]="bounds().range === 'all'"
          [attrs]="ledgerAttrs()"
          [text]="drill.state().q ?? ''"
          [selected]="drill.state().row"
          (open)="drill.openRow($event)"
        />
      }
    </section>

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
      border-left: 3px solid var(--s6);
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
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }
    @media (max-width: 1120px) {
      .row-1,
      .row-2 {
        grid-template-columns: 1fr;
      }
    }
    .trend-panel,
    .grid-panel {
      padding: 14px;
    }
    .geo-panel,
    .comp-panel {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .geo-panel app-facet-panel,
    .comp-panel app-facet-panel {
      border: 0;
      box-shadow: none;
    }
    .geo-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 14px 0;
      flex-wrap: wrap;
    }
    .pad-tabs {
      padding: 10px 14px 0;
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
      font-size: 11px;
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
    .ledger-panel {
      overflow: hidden;
    }
    .search {
      width: 240px;
    }
    .empty {
      font-size: 12.5px;
      margin: 14px 0;
    }
  `,
})
export class RealEstateDashboard {
  private readonly api = inject(Api);
  private readonly data = inject(DataService);
  protected readonly drill = inject(DrillContext);

  readonly workspace = input.required<WorkspaceDef>();

  protected readonly trendMode = signal<'volume' | 'median'>('volume');
  protected readonly geoField = signal('county');
  protected readonly geoMetric = signal<'n' | 'p50'>('n');
  protected readonly compField = signal('property_type_name');

  protected readonly roles = computed(() => resolveRealEstateRoles(this.workspace()));
  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  protected readonly fromSec = computed(() =>
    this.bounds().fromIso ? Math.floor(Date.parse(this.bounds().fromIso!) / 1000) : 0,
  );
  protected readonly toSec = computed(() =>
    this.bounds().toIso ? Math.floor(Date.parse(this.bounds().toIso!) / 1000) : 0,
  );

  protected readonly geoTabs = computed(() => {
    const labels: Record<string, string> = {
      county: 'County',
      district: 'District',
      town: 'Town',
      postcode: 'Postcode',
    };
    return this.roles().geography.map((f) => ({ field: f, label: labels[f] ?? f }));
  });
  protected readonly geoLabel = computed(
    () => this.geoTabs().find((t) => t.field === this.geoField())?.label ?? this.geoField(),
  );

  protected readonly compTabs = computed(() => {
    const r = this.roles();
    return [
      { field: r.propertyTypeField, label: 'Type' },
      { field: r.tenureField, label: 'Tenure' },
      { field: r.newBuildField, label: 'Build' },
      { field: r.categoryField, label: 'Category' },
    ];
  });
  protected readonly compLabel = computed(
    () => this.compTabs().find((t) => t.field === this.compField())?.label ?? this.compField(),
  );

  private readonly activeFilters = computed(() => {
    const ent = this.drill.state().entity;
    const base = toQueryFilters(this.drill.state().filters);
    const primaryGeo = this.roles().geography[0] ?? 'county';
    if (ent) base.unshift({ field: primaryGeo, op: 'eq', value: ent });
    return base;
  });

  // Counties list for breadcrumb entity dropdown
  protected readonly countiesRes = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().sales?.dto.id,
      geo: this.roles().geography[0] ?? 'county',
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          groupBy: [{ field: params.geo }],
          metrics: [{ agg: 'count', alias: 'n' }],
          sortBy: 'n',
          desc: true,
          pageSize: 120,
        },
      });
    },
  });

  protected readonly counties = computed(
    () => (this.countiesRes.value()?.rows ?? []).map((r) => r.keys[0] ?? '').filter(Boolean),
  );

  // KPI summary
  protected readonly kpiQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().sales?.dto.id,
      price: this.roles().priceField,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          metrics: [
            { agg: 'p50', field: params.price, alias: 'p50' },
            { agg: 'avg', field: params.price, alias: 'avg' },
            { agg: 'sum', field: params.price, alias: 'sum' },
            { agg: 'p90', field: params.price, alias: 'p90' },
            { agg: 'count', alias: 'n' },
          ],
        },
      });
    },
  });

  protected readonly kpis = computed(() =>
    buildRealEstateKpis({
      overall: this.kpiQuery.value()?.overall,
      totalRows: this.kpiQuery.value() ? Number(this.kpiQuery.value()!.totalRows) : null,
      currency: this.roles().currency,
    }),
  );

  // Monthly Trend
  protected readonly trendQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().sales?.dto.id,
      price: this.roles().priceField,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to
            ? { time: { from: params.from, to: params.to, bucket: 'month' } }
            : {}),
          filters: params.filters,
          groupBy: [{ field: '@time', bucket: 'month' }],
          metrics: [
            { agg: 'count', alias: 'n' },
            { agg: 'p50', field: params.price, alias: 'p50' },
          ],
          sortBy: 'group0',
          desc: false,
          pageSize: 120,
        },
      });
    },
  });

  protected readonly trendChart = computed(() =>
    buildRealEstateTrend(this.trendQuery.value(), this.trendMode()),
  );

  // Geographic breakdown
  protected readonly geoQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().sales?.dto.id,
      field: this.geoField(),
      metric: this.geoMetric(),
      price: this.roles().priceField,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      filters: this.activeFilters().filter((f) => f.field !== this.geoField()),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          groupBy: [{ field: params.field }],
          metrics: [
            { agg: 'count', alias: 'n' },
            { agg: 'p50', field: params.price, alias: 'p50' },
          ],
          sortBy: params.metric,
          desc: true,
          pageSize: 30,
        },
      });
    },
  });

  protected readonly geoRows = computed<FacetRow[]>(() => {
    const field = this.geoField();
    const metric = this.geoMetric();
    const primaryGeo = this.roles().geography[0] ?? 'county';
    const active = new Set([
      ...(field === primaryGeo && this.drill.state().entity ? [this.drill.state().entity!] : []),
      ...this.drill.state().filters.filter((f) => f.field === field).map((f) => f.value ?? ''),
    ]);
    return (this.geoQuery.value()?.rows ?? []).map((r) => {
      const key = r.keys[0] ?? '(unknown)';
      const n = Number(r.values['n'] ?? r.count ?? 0);
      const p50 = Number(r.values['p50'] ?? 0);
      return {
        key,
        value: metric === 'p50' ? p50 : n,
        formatted:
          metric === 'p50' ? formatPropertyMoney(p50, this.roles().currency) : INT.format(n),
        badge:
          metric === 'p50' ? INT.format(n) : formatPropertyMoney(p50, this.roles().currency),
        active: active.has(key),
      };
    });
  });

  // Price bands
  protected readonly priceBandQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().sales?.dto.id,
      field: this.roles().priceBandField,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      filters: this.activeFilters().filter((f) => f.field !== this.roles().priceBandField),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          groupBy: [{ field: params.field }],
          metrics: [{ agg: 'count', alias: 'n' }],
          pageSize: 20,
        },
      });
    },
  });

  protected readonly priceBandRows = computed<FacetRow[]>(() => {
    const field = this.roles().priceBandField;
    const order = this.roles().sales?.dataset.order[field] ?? [];
    const rank = new Map(order.map((v, i) => [v, i]));
    const active = new Set(
      this.drill.state().filters.filter((f) => f.field === field).map((f) => f.value ?? ''),
    );
    return [...(this.priceBandQuery.value()?.rows ?? [])]
      .sort((a, b) => (rank.get(a.keys[0] ?? '') ?? 99) - (rank.get(b.keys[0] ?? '') ?? 99))
      .map((r) => {
        const key = r.keys[0] ?? 'Other';
        const n = Number(r.values['n'] ?? r.count ?? 0);
        return { key, value: n, formatted: INT.format(n), active: active.has(key) };
      });
  });

  // Valuation 2D Grid (Property Type x Tenure)
  protected readonly valuationQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().sales?.dto.id,
      r: this.roles(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      filters: this.activeFilters(),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          groupBy: [{ field: params.r.propertyTypeField }, { field: params.r.tenureField }],
          metrics: [{ agg: 'p50', field: params.r.priceField, alias: 'p50' }],
          pageSize: 50,
        },
      });
    },
  });

  protected readonly valuationGrid = computed(() =>
    buildValuationGrid(this.valuationQuery.value(), 'Property Type', 'Tenure'),
  );

  // Composition breakdown
  protected readonly compQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().sales?.dto.id,
      field: this.compField(),
      price: this.roles().priceField,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      filters: this.activeFilters().filter((f) => f.field !== this.compField()),
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          groupBy: [{ field: params.field }],
          metrics: [
            { agg: 'p50', field: params.price, alias: 'p50' },
            { agg: 'count', alias: 'n' },
          ],
          sortBy: 'p50',
          desc: true,
          pageSize: 20,
        },
      });
    },
  });

  protected readonly compRows = computed<FacetRow[]>(() => {
    const field = this.compField();
    const active = new Set(
      this.drill.state().filters.filter((f) => f.field === field).map((f) => f.value ?? ''),
    );
    return (this.compQuery.value()?.rows ?? []).map((r) => {
      const key = r.keys[0] ?? 'Unknown';
      const p50 = Number(r.values['p50'] ?? 0);
      const n = Number(r.values['n'] ?? r.count ?? 0);
      return {
        key,
        value: p50,
        formatted: formatPropertyMoney(p50, this.roles().currency),
        badge: INT.format(n),
        active: active.has(key),
      };
    });
  });

  protected readonly ledgerAttrs = computed(() => {
    const map: Record<string, string> = {};
    const ent = this.drill.state().entity;
    const primaryGeo = this.roles().geography[0] ?? 'county';
    if (ent) map[primaryGeo] = ent;
    for (const f of this.drill.state().filters) {
      if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) {
        map[f.field] = f.value;
      }
    }
    return Object.keys(map).length ? map : undefined;
  });

  protected onGeoPick(value: string): void {
    const field = this.geoField();
    const primaryGeo = this.roles().geography[0] ?? 'county';
    if (field === primaryGeo) {
      this.drill.setEntity(this.drill.state().entity === value ? undefined : value);
    } else {
      this.drill.toggleDim(field, value);
    }
  }

  protected onZoom(ev: { from: number; to: number }): void {
    this.drill.zoom(new Date(ev.from * 1000).toISOString(), new Date(ev.to * 1000).toISOString());
  }
}
