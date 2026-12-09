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
import { TimeChart } from '../../charts/time-chart';
import { WaterfallChart } from '../../charts/waterfall-chart';
import { DataService } from '../../core/data';
import { RowDrawer } from '../../graphs/row-drawer';
import { RowsTable } from '../../graphs/rows-table';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { DrillContext, toQueryFilters } from '../shared/drill-context';
import { FacetPanel, FacetRow } from '../shared/facet-panel';
import { KpiRibbon } from '../shared/kpi-ribbon';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  buildCompanyKpis,
  buildPnlTrendChart,
  buildUsaliWaterfall,
  extractPnlTotals,
  formatCurrencyCompact,
  resolveCompanyRoles,
} from './company-model';

const NUM = new Intl.NumberFormat();

/**
 * Dedicated Company Dashboard (`preset: "company"`):
 * Built for multi-unit executive P&L, daily operations & commercial bookings (e.g. Hotel Management USALI suite).
 * Drills seamlessly from Portfolio -> Property (CITY/RESORT) -> Month -> Channel/Segment/Lead-Time -> Booking Record.
 */
@Component({
  selector: 'app-company-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DrillBreadcrumbBar,
    KpiRibbon,
    TimeChart,
    WaterfallChart,
    FacetPanel,
    RowsTable,
    RowDrawer,
  ],
  template: `
    <app-drill-breadcrumb-bar
      [workspace]="workspace()"
      [entities]="properties()"
      [showTime]="true"
      [showCompare]="properties().length >= 2"
      compareLabel="Compare Properties"
    />

    <!-- Property Quick Switcher -->
    @if (properties().length) {
      <div class="prop-strip" role="group" aria-label="Property filter">
        <button
          type="button"
          class="prop-pill"
          [class.on]="!drill.state().entity"
          (click)="drill.setEntity(undefined)"
        >
          All Portfolio ({{ properties().length }})
        </button>
        @for (p of properties(); track p) {
          <button
            type="button"
            class="prop-pill mono"
            [class.on]="drill.state().entity === p"
            (click)="drill.setEntity(drill.state().entity === p ? undefined : p)"
          >
            {{ p }}
          </button>
        }
      </div>
    }

    <!-- Executive KPI Ribbon -->
    <app-kpi-ribbon [items]="kpis()" />

    <!-- Row 1: Revenue & Profit Trend (~56%) + USALI P&L Waterfall (~44%) -->
    <div class="row-1">
      <section class="panel trend-panel">
        <header class="p-head">
          <div>
            <h2>Revenue stream trend (monthly)</h2>
            <p class="faint sub">
              Stacked Rooms, F&amp;B &amp; Other Operated Revenue. Click a month to drill into bookings.
            </p>
          </div>
        </header>
        @if (trendChart(); as tc) {
          <app-time-chart [data]="tc" (bucketClick)="onMonthClick($event)" />
        } @else if (pnlTrend.isLoading()) {
          <div class="skeleton" style="height: 240px"></div>
        } @else {
          <p class="muted empty">No monthly P&amp;L data available in this selection.</p>
        }
      </section>

      <section class="panel wf-panel">
        <header class="p-head">
          <div>
            <h2>USALI income statement waterfall</h2>
            <p class="faint sub">Revenue → Departmental Profit → GOP → EBITDA → Net Operating Income</p>
          </div>
        </header>
        @if (pnlSummary.isLoading()) {
          <div class="skeleton" style="height: 240px"></div>
        } @else {
          <app-waterfall-chart [items]="waterfall()" [currency]="roles().currency" />
        }
      </section>
    </div>

    <!-- Row 2: 3-column Commercial Mix, Cancellation Risk & Property Comparison -->
    <div class="row-2">
      <section class="panel mix-panel">
        <div class="tab-row">
          @for (t of mixTabs; track t.field) {
            <button
              type="button"
              [class.on]="mixField() === t.field"
              (click)="mixField.set(t.field)"
            >
              {{ t.label }}
            </button>
          }
        </div>
        <app-facet-panel
          [title]="'Revenue by ' + mixLabel()"
          subtitle="Click any segment to cross-filter bookings &amp; cancellations"
          [rows]="mixRows()"
          [loading]="mixQuery.isLoading()"
          (pick)="drill.toggleDim(mixField(), $event)"
        />
      </section>

      <section class="panel cancel-panel">
        <div class="tab-row">
          @for (t of riskTabs; track t.field) {
            <button
              type="button"
              [class.on]="riskField() === t.field"
              (click)="riskField.set(t.field)"
            >
              {{ t.label }}
            </button>
          }
        </div>
        <app-facet-panel
          [title]="'Cancellation rate by ' + riskLabel()"
          subtitle="Share of bookings canceled (%) · click to slice ledger"
          [rows]="riskRows()"
          [loading]="riskQuery.isLoading()"
          (pick)="drill.toggleDim(riskField(), $event)"
        />
      </section>

      <section class="panel prop-table-panel">
        <header class="p-head">
          <div>
            <h2>Property performance</h2>
            <p class="faint sub">Weighted unit economics per business unit</p>
          </div>
        </header>
        @if (propComparison.value(); as pc) {
          <table class="table">
            <thead>
              <tr>
                <th>Property</th>
                <th>Occ</th>
                <th>ADR</th>
                <th>RevPAR</th>
                <th>GOP %</th>
                <th>NOI</th>
              </tr>
            </thead>
            <tbody>
              @for (r of propertyRows(); track r.property) {
                <tr
                  class="clickable"
                  [class.active-row]="drill.state().entity === r.property"
                  (click)="drill.setEntity(drill.state().entity === r.property ? undefined : r.property)"
                >
                  <td class="mono"><strong>{{ r.property }}</strong></td>
                  <td class="mono">{{ r.occ.toFixed(1) }}%</td>
                  <td class="mono">{{ money(r.adr) }}</td>
                  <td class="mono">{{ money(r.revpar) }}</td>
                  <td class="mono">{{ r.gopMargin.toFixed(1) }}%</td>
                  <td class="mono" [class.neg-txt]="r.noi < 0">{{ money(r.noi) }}</td>
                </tr>
              }
            </tbody>
          </table>
        } @else {
          <div class="skeleton" style="height: 160px"></div>
        }
      </section>
    </div>

    <!-- Row 3: 3-Tab Drill-Down Ledger (Bookings / Daily Ops / Monthly P&L) -->
    <section class="panel ledger-panel">
      <div class="panel-head">
        <div class="ledger-tabs">
          @if (roles().transactions) {
            <button type="button" [class.on]="ledgerTab() === 'transactions'" (click)="ledgerTab.set('transactions')">
              Bookings Ledger
            </button>
          }
          @if (roles().operations) {
            <button type="button" [class.on]="ledgerTab() === 'operations'" (click)="ledgerTab.set('operations')">
              Daily Operations
            </button>
          }
          @if (roles().pnl) {
            <button type="button" [class.on]="ledgerTab() === 'pnl'" (click)="ledgerTab.set('pnl')">
              Monthly P&amp;L
            </button>
          }
        </div>
        <input
          type="search"
          class="input small search"
          placeholder="Search booking ID, country, segment…"
          [value]="drill.state().q ?? ''"
          (input)="drill.setSearch($any($event.target).value)"
        />
      </div>
      @if (activeLedgerWorkflow(); as lwf) {
        <app-rows-table
          [workflow]="lwf"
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
    .prop-strip {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 12px;
    }
    .prop-pill {
      padding: 4px 12px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      font-size: 12px;
      cursor: pointer;
    }
    .prop-pill:hover {
      background: var(--hover);
    }
    .prop-pill.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
      font-weight: 500;
    }
    .row-1 {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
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
    .wf-panel,
    .prop-table-panel {
      padding: 14px;
    }
    .mix-panel,
    .cancel-panel {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .mix-panel app-facet-panel,
    .cancel-panel app-facet-panel {
      border: 0;
      box-shadow: none;
    }
    .tab-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 10px 14px 0;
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
      margin-bottom: 10px;
    }
    .sub {
      margin: 2px 0 0;
      font-size: 11.5px;
    }
    .active-row {
      background: var(--hover);
    }
    .neg-txt {
      color: var(--danger);
    }
    .ledger-panel {
      overflow: hidden;
    }
    .ledger-tabs {
      display: flex;
      gap: 6px;
    }
    .ledger-tabs button {
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 4px 10px;
      font-size: 12px;
      cursor: pointer;
    }
    .ledger-tabs button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
      font-weight: 500;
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
export class CompanyDashboard {
  private readonly api = inject(Api);
  private readonly data = inject(DataService);
  protected readonly drill = inject(DrillContext);

  readonly workspace = input.required<WorkspaceDef>();

  protected readonly mixTabs = [
    { field: 'market_segment', label: 'Segment' },
    { field: 'distribution_channel', label: 'Channel' },
    { field: 'country', label: 'Country' },
    { field: 'meal', label: 'Meal' },
  ];
  protected readonly riskTabs = [
    { field: 'lead_time_band', label: 'Lead Time' },
    { field: 'deposit_type', label: 'Deposit' },
    { field: 'reservation_status', label: 'Status' },
  ];
  protected readonly mixField = signal('market_segment');
  protected readonly riskField = signal('lead_time_band');
  protected readonly ledgerTab = signal<'transactions' | 'operations' | 'pnl'>('transactions');

  protected readonly roles = computed(() => resolveCompanyRoles(this.workspace()));
  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  protected readonly fromSec = computed(() =>
    this.bounds().fromIso ? Math.floor(Date.parse(this.bounds().fromIso!) / 1000) : 0,
  );
  protected readonly toSec = computed(() =>
    this.bounds().toIso ? Math.floor(Date.parse(this.bounds().toIso!) / 1000) : 0,
  );

  protected readonly mixLabel = computed(
    () => this.mixTabs.find((t) => t.field === this.mixField())?.label ?? this.mixField(),
  );
  protected readonly riskLabel = computed(
    () => this.riskTabs.find((t) => t.field === this.riskField())?.label ?? this.riskField(),
  );

  private readonly propertyFilter = computed(() => {
    const ent = this.drill.state().entity;
    const base = toQueryFilters(this.drill.state().filters);
    if (ent) base.unshift({ field: this.roles().entityField, op: 'eq', value: ent });
    return base;
  });

  // 1. Portfolio / Property P&L summary (single 16-metric query enabled by QueryValidator cap=24!)
  protected readonly pnlSummary = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().pnl?.dto.id,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      ent: this.drill.state().entity,
      entityField: this.roles().entityField,
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          ...(params.ent
            ? { filters: [{ field: params.entityField, op: 'eq', value: params.ent }] }
            : {}),
          metrics: [
            { agg: 'sum', field: 'rooms_available', alias: 'rooms_available' },
            { agg: 'sum', field: 'rooms_sold', alias: 'rooms_sold' },
            { agg: 'sum', field: 'rev_rooms', alias: 'rev_rooms' },
            { agg: 'sum', field: 'rev_fb', alias: 'rev_fb' },
            { agg: 'sum', field: 'rev_other_operated', alias: 'rev_other_operated' },
            { agg: 'sum', field: 'total_revenue', alias: 'total_revenue' },
            { agg: 'sum', field: 'total_departmental_expenses', alias: 'total_departmental_expenses' },
            { agg: 'sum', field: 'total_departmental_profit', alias: 'total_departmental_profit' },
            { agg: 'sum', field: 'total_undistributed_expenses', alias: 'total_undistributed_expenses' },
            { agg: 'sum', field: 'gop', alias: 'gop' },
            { agg: 'sum', field: 'mgmt_fee', alias: 'mgmt_fee' },
            { agg: 'sum', field: 'fixed_property_taxes', alias: 'fixed_property_taxes' },
            { agg: 'sum', field: 'fixed_insurance', alias: 'fixed_insurance' },
            { agg: 'sum', field: 'ebitda', alias: 'ebitda' },
            { agg: 'sum', field: 'ffe_reserve', alias: 'ffe_reserve' },
            { agg: 'sum', field: 'net_operating_income', alias: 'net_operating_income' },
          ],
        },
      });
    },
  });

  // 2. Per-property comparison (also supplies property switcher list)
  protected readonly propComparison = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().pnl?.dto.id ?? this.roles().operations?.dto.id,
      entityField: this.roles().entityField,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          groupBy: [{ field: params.entityField }],
          metrics: [
            { agg: 'sum', field: 'rooms_available', alias: 'rooms_available' },
            { agg: 'sum', field: 'rooms_sold', alias: 'rooms_sold' },
            { agg: 'sum', field: 'rev_rooms', alias: 'rev_rooms' },
            { agg: 'sum', field: 'total_revenue', alias: 'total_revenue' },
            { agg: 'sum', field: 'gop', alias: 'gop' },
            { agg: 'sum', field: 'net_operating_income', alias: 'net_operating_income' },
          ],
          sortBy: 'total_revenue',
          desc: true,
        },
      });
    },
  });

  // 3. Monthly Revenue Trend
  protected readonly pnlTrend = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().pnl?.dto.id,
      ent: this.drill.state().entity,
      entityField: this.roles().entityField,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          ...(params.ent
            ? { filters: [{ field: params.entityField, op: 'eq', value: params.ent }] }
            : {}),
          groupBy: [{ field: 'month' }],
          metrics: [
            { agg: 'sum', field: 'rev_rooms', alias: 'rev_rooms' },
            { agg: 'sum', field: 'rev_fb', alias: 'rev_fb' },
            { agg: 'sum', field: 'rev_other_operated', alias: 'rev_other_operated' },
          ],
          sortBy: 'group0',
          desc: false,
          pageSize: 120,
        },
      });
    },
  });

  // 4. Commercial Mix & Cancellation Risk on Bookings
  protected readonly mixQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().transactions?.dto.id,
      field: this.mixField(),
      filters: this.propertyFilter(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          groupBy: [{ field: params.field }],
          metrics: [{ agg: 'sum', field: 'total_revenue', alias: 'rev' }],
          sortBy: 'rev',
          desc: true,
          pageSize: 20,
        },
      });
    },
  });

  protected readonly riskQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().transactions?.dto.id,
      field: this.riskField(),
      filters: this.propertyFilter(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          groupBy: [{ field: params.field }],
          metrics: [{ agg: 'avg', field: 'is_canceled', alias: 'cancel_rate' }],
          sortBy: 'cancel_rate',
          desc: true,
          pageSize: 20,
        },
      });
    },
  });

  protected readonly pnlTotals = computed(() => extractPnlTotals(this.pnlSummary.value()?.overall));
  protected readonly kpis = computed(() =>
    buildCompanyKpis(this.pnlTotals(), this.roles().currency),
  );
  protected readonly waterfall = computed(() => buildUsaliWaterfall(this.pnlTotals()));
  protected readonly trendChart = computed(() => buildPnlTrendChart(this.pnlTrend.value()));

  protected readonly properties = computed(
    () => (this.propComparison.value()?.rows ?? []).map((r) => r.keys[0] ?? '').filter(Boolean),
  );

  protected readonly propertyRows = computed(() =>
    (this.propComparison.value()?.rows ?? [])
      .filter((r) => !!r.keys[0])
      .map((r) => {
        const avail = Number(r.values['rooms_available'] ?? 0);
        const sold = Number(r.values['rooms_sold'] ?? 0);
        const revRooms = Number(r.values['rev_rooms'] ?? 0);
        const rev = Number(r.values['total_revenue'] ?? 0);
        const gop = Number(r.values['gop'] ?? 0);
        const noi = Number(r.values['net_operating_income'] ?? 0);
        return {
          property: r.keys[0]!,
          occ: avail > 0 ? (sold / avail) * 100 : 0,
          adr: sold > 0 ? revRooms / sold : 0,
          revpar: avail > 0 ? revRooms / avail : 0,
          gopMargin: rev > 0 ? (gop / rev) * 100 : 0,
          noi,
        };
      }),
  );

  protected readonly mixRows = computed<FacetRow[]>(() => {
    const field = this.mixField();
    const active = new Set(
      this.drill.state().filters.filter((f) => f.field === field).map((f) => f.value ?? ''),
    );
    return (this.mixQuery.value()?.rows ?? []).map((r) => {
      const key = r.keys[0] ?? '(other)';
      const val = Number(r.values['rev'] ?? 0);
      return {
        key,
        value: val,
        formatted: formatCurrencyCompact(val, this.roles().currency),
        badge: `${NUM.format(Number(r.count ?? 0))}`,
        active: active.has(key),
      };
    });
  });

  protected readonly riskRows = computed<FacetRow[]>(() => {
    const field = this.riskField();
    const active = new Set(
      this.drill.state().filters.filter((f) => f.field === field).map((f) => f.value ?? ''),
    );
    return (this.riskQuery.value()?.rows ?? []).map((r) => {
      const key = r.keys[0] ?? '(other)';
      const pct = Number(r.values['cancel_rate'] ?? 0) * 100;
      return {
        key,
        value: pct,
        formatted: `${pct.toFixed(1)}%`,
        badge: `${NUM.format(Number(r.count ?? 0))}`,
        badgeTone: pct >= 50 ? 'danger' : pct >= 30 ? 'warn' : 'ok',
        active: active.has(key),
      };
    });
  });

  protected readonly activeLedgerWorkflow = computed(() => {
    const tab = this.ledgerTab();
    if (tab === 'operations' && this.roles().operations) return this.roles().operations!.dto.id;
    if (tab === 'pnl' && this.roles().pnl) return this.roles().pnl!.dto.id;
    return this.roles().transactions?.dto.id ?? this.roles().pnl?.dto.id ?? '';
  });

  protected readonly ledgerAttrs = computed(() => {
    const map: Record<string, string> = {};
    const ent = this.drill.state().entity;
    if (ent) map[this.roles().entityField] = ent;
    for (const f of this.drill.state().filters) {
      if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) {
        map[f.field] = f.value;
      }
    }
    return Object.keys(map).length ? map : undefined;
  });

  protected money(v: number): string {
    return formatCurrencyCompact(v, this.roles().currency);
  }

  protected onMonthClick(ev: { from: number; to: number }): void {
    this.drill.zoom(new Date(ev.from * 1000).toISOString(), new Date(ev.to * 1000).toISOString());
  }
}
