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
import { filterExistingMetrics } from '../shared/schema-introspect';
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

const USALI_METRIC_SPECS = [
  'rooms_available',
  'rooms_sold',
  'rev_rooms',
  'rev_fb',
  'rev_other_operated',
  'room_revenue',
  'fb_revenue',
  'other_revenue',
  'total_revenue',
  'total_departmental_expenses',
  'total_departmental_profit',
  'total_undistributed_expenses',
  'gop',
  'mgmt_fee',
  'fixed_property_taxes',
  'fixed_insurance',
  'ebitda',
  'ffe_reserve',
  'net_operating_income',
].map((field) => ({ agg: 'sum', field, alias: field }));

/**
 * Dedicated Hotels Dashboard (`preset: "hotels"`):
 * Schema-agnostic & feed-independent: works identically on 1 flat bookings/operations file
 * or 3 linked USALI P&L + Daily Ops + Bookings files. Optional panels hide cleanly when absent.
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

    @if (properties().length > 1) {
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

    <app-kpi-ribbon [items]="kpis()" />

    <!-- Row 1: Revenue Trend + Optional USALI P&L Waterfall -->
    <div class="row-1" [class.single]="!roles().hasUsaliPnl">
      <section class="panel trend-panel">
        <header class="p-head">
          <div>
            <h2>Revenue trend (monthly)</h2>
            <p class="faint sub">Click a month to drill into underlying bookings &amp; operations.</p>
          </div>
        </header>
        @if (trendChart(); as tc) {
          <app-time-chart [data]="tc" (bucketClick)="onMonthClick($event)" (rangeSelect)="onMonthClick($event)" />
        } @else if (pnlTrend.isLoading()) {
          <div class="skeleton" style="height: 240px"></div>
        } @else {
          <p class="muted empty">No monthly revenue data available in this selection.</p>
        }
      </section>

      @if (roles().hasUsaliPnl) {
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
      }
    </div>

    <!-- Row 2: Dynamic Commercial Mix, Cancellation Risk & Property Comparison -->
    <div class="row-2">
      @if (roles().segmentDims.length) {
        <section class="panel mix-panel">
          <div class="tab-row">
            @for (t of roles().segmentDims; track t.field) {
              <button
                type="button"
                [class.on]="activeMixDim()?.field === t.field"
                (click)="pickedMixField.set(t.field)"
              >
                {{ t.label }}
              </button>
            }
          </div>
          <app-facet-panel
            [title]="'Revenue by ' + (activeMixDim()?.label ?? '')"
            subtitle="Click any segment to cross-filter"
            [rows]="mixRows()"
            [loading]="mixQuery.isLoading()"
            (pick)="drill.toggleDim(activeMixDim()!.field, $event)"
          />
        </section>
      }

      @if (roles().cancelFlag && roles().riskDims.length) {
        <section class="panel cancel-panel">
          <div class="tab-row">
            @for (t of roles().riskDims; track t.field) {
              <button
                type="button"
                [class.on]="activeRiskDim()?.field === t.field"
                (click)="pickedRiskField.set(t.field)"
              >
                {{ t.label }}
              </button>
            }
          </div>
          <app-facet-panel
            [title]="'Cancellation rate by ' + (activeRiskDim()?.label ?? '')"
            subtitle="Share of bookings canceled (%) · click to slice ledger"
            [rows]="riskRows()"
            [loading]="riskQuery.isLoading()"
            (pick)="drill.toggleDim(activeRiskDim()!.field, $event)"
          />
        </section>
      }

      @if (roles().entityField && propertyRows().length) {
        <section class="panel prop-table-panel">
          <header class="p-head">
            <div>
              <h2>{{ roles().entityField!.label }} performance</h2>
              <p class="faint sub">Weighted unit economics per business unit</p>
            </div>
          </header>
          <table class="table">
            <thead>
              <tr>
                <th>{{ roles().entityField!.label }}</th>
                @if (hasOccupancyCol()) {
                  <th>Occ</th>
                  <th>ADR</th>
                  <th>RevPAR</th>
                }
                @if (roles().hasUsaliPnl) {
                  <th>GOP %</th>
                  <th>NOI</th>
                } @else {
                  <th>Revenue</th>
                }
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
                  @if (hasOccupancyCol()) {
                    <td class="mono">{{ r.occ.toFixed(1) }}%</td>
                    <td class="mono">{{ money(r.adr) }}</td>
                    <td class="mono">{{ money(r.revpar) }}</td>
                  }
                  @if (roles().hasUsaliPnl) {
                    <td class="mono">{{ r.gopMargin.toFixed(1) }}%</td>
                    <td class="mono" [class.neg-txt]="r.noi < 0">{{ money(r.noi) }}</td>
                  } @else {
                    <td class="mono">{{ money(r.revenue) }}</td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </section>
      }
    </div>

    <!-- Row 3: Raw Audit & Transactional Ledger -->
    <section class="panel ledger-panel">
      <div class="panel-head">
        <div class="ledger-tabs">
          @for (w of workspace().workflows; track w.dto.id) {
            <button
              type="button"
              [class.on]="activeLedgerWorkflow() === w.dto.id"
              (click)="pickedLedgerWf.set(w.dto.id)"
            >
              {{ ledgerLabel(w.role, w.dto.id) }}
            </button>
          }
        </div>
        <input
          type="search"
          class="input small search"
          placeholder="Search raw records…"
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
        [sourceLabel]="roles().entityField?.label ?? workspace().entityLabel"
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
    .row-1.single {
      grid-template-columns: 1fr;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }
    @media (max-width: 1120px) {
      .row-1 {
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
      flex-wrap: wrap;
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

  protected readonly pickedMixField = signal<string | null>(null);
  protected readonly pickedRiskField = signal<string | null>(null);
  protected readonly pickedLedgerWf = signal<string | null>(null);

  protected readonly roles = computed(() => resolveCompanyRoles(this.workspace()));
  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  protected readonly fromSec = computed(() =>
    this.bounds().fromIso ? Math.floor(Date.parse(this.bounds().fromIso!) / 1000) : 0,
  );
  protected readonly toSec = computed(() =>
    this.bounds().toIso ? Math.floor(Date.parse(this.bounds().toIso!) / 1000) : 0,
  );

  protected readonly activeMixDim = computed(() => {
    const p = this.pickedMixField();
    const list = this.roles().segmentDims;
    return (p ? list.find((d) => d.field === p) : null) ?? list[0] ?? null;
  });

  protected readonly activeRiskDim = computed(() => {
    const p = this.pickedRiskField();
    const list = this.roles().riskDims;
    return (p ? list.find((d) => d.field === p) : null) ?? list[0] ?? null;
  });

  private readonly activeFilters = computed(() => {
    const ent = this.drill.state().entity;
    const ef = this.roles().entityField;
    const base = toQueryFilters(this.drill.state().filters);
    if (ent && ef) base.unshift({ field: ef.field, op: 'eq', value: ent });
    return base;
  });

  // 1. Portfolio / Property KPI & USALI Summary (dynamically filtered to existing columns!)
  protected readonly pnlSummary = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().primaryWf,
      rev: this.roles().totalRevenue,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      ent: this.drill.state().entity,
      ef: this.roles().entityField,
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      const metrics = filterExistingMetrics(params.wf, USALI_METRIC_SPECS);
      if (params.rev && !metrics.some((m) => m.field === params.rev!.field)) {
        metrics.push({ agg: 'sum', field: params.rev.field, alias: 'total_revenue' });
      }
      if (!metrics.length) metrics.push({ agg: 'count', field: '', alias: 'n' });
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf.dto.id,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          ...(params.ent && params.ef
            ? { filters: [{ field: params.ef.field, op: 'eq', value: params.ent }] }
            : {}),
          metrics: metrics.map((m) => ({
            agg: m.agg,
            field: m.field || null,
            alias: m.alias,
          })),
        },
      });
    },
  });

  // 2. Per-property comparison (only queries metrics present on primaryWf)
  protected readonly propComparison = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().primaryWf,
      ef: this.roles().entityField,
      rev: this.roles().totalRevenue,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.wf || !params.ef) return null;
      const metrics = filterExistingMetrics(params.wf, [
        { agg: 'sum', field: 'rooms_available', alias: 'rooms_available' },
        { agg: 'sum', field: 'rooms_sold', alias: 'rooms_sold' },
        { agg: 'sum', field: 'rev_rooms', alias: 'rev_rooms' },
        { agg: 'sum', field: 'room_revenue', alias: 'room_revenue' },
        { agg: 'sum', field: 'total_revenue', alias: 'total_revenue' },
        { agg: 'sum', field: 'gop', alias: 'gop' },
        { agg: 'sum', field: 'net_operating_income', alias: 'net_operating_income' },
      ]);
      if (params.rev && !metrics.some((m) => m.field === params.rev!.field)) {
        metrics.push({ agg: 'sum', field: params.rev.field, alias: 'total_revenue' });
      }
      if (!metrics.length) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf.dto.id,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          groupBy: [{ field: params.ef.field }],
          metrics,
          sortBy: metrics[metrics.length - 1]!.alias,
          desc: true,
        },
      });
    },
  });

  // 3. Monthly Revenue Trend (works on periodDim OR @time month bucket)
  protected readonly trendSeriesDefs = computed(() => {
    const r = this.roles();
    if (r.revenueStreams.length) {
      const wfId = r.primaryWf?.dto.id;
      const sameWf = r.revenueStreams.filter((s) => s.workflow.dto.id === wfId);
      if (sameWf.length) return sameWf.map((s) => ({ field: s.field, alias: s.field, label: s.label }));
    }
    if (r.totalRevenue) {
      return [{ field: r.totalRevenue.field, alias: r.totalRevenue.field, label: r.totalRevenue.label }];
    }
    return [];
  });

  protected readonly pnlTrend = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().primaryWf,
      period: this.roles().periodDim,
      series: this.trendSeriesDefs(),
      ent: this.drill.state().entity,
      ef: this.roles().entityField,
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.wf || !params.series.length) return null;
      const usePeriodDim = params.period && params.period.workflow.dto.id === params.wf.dto.id;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf.dto.id,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          ...(params.ent && params.ef
            ? { filters: [{ field: params.ef.field, op: 'eq', value: params.ent }] }
            : {}),
          groupBy: [usePeriodDim ? { field: params.period!.field } : { field: '@time', bucket: 'month' }],
          metrics: params.series.map((s) => ({ agg: 'sum', field: s.field, alias: s.alias })),
          sortBy: 'group0',
          desc: false,
          pageSize: 120,
        },
      });
    },
  });

  // 4. Commercial Mix & Cancellation Risk
  protected readonly mixQuery = resource({
    params: () => ({
      v: this.data.version(),
      dim: this.activeMixDim(),
      rev: this.roles().totalRevenue,
      filters: this.activeFilters(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.dim) return null;
      const wf = params.dim.workflow;
      const hasRev = params.rev && params.rev.workflow.dto.id === wf.dto.id;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: wf.dto.id,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          groupBy: [{ field: params.dim.field }],
          metrics: hasRev
            ? [{ agg: 'sum', field: params.rev!.field, alias: 'rev' }]
            : [{ agg: 'count', alias: 'rev' }],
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
      dim: this.activeRiskDim(),
      cancel: this.roles().cancelFlag,
      filters: this.activeFilters(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.dim || !params.cancel) return null;
      if (params.dim.workflow.dto.id !== params.cancel.workflow.dto.id) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.dim.workflow.dto.id,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          filters: params.filters,
          groupBy: [{ field: params.dim.field }],
          metrics: [{ agg: 'avg', field: params.cancel.field, alias: 'cancel_rate' }],
          sortBy: 'cancel_rate',
          desc: true,
          pageSize: 20,
        },
      });
    },
  });

  protected readonly pnlTotals = computed(() => extractPnlTotals(this.pnlSummary.value()?.overall));
  protected readonly kpis = computed(() =>
    buildCompanyKpis(
      this.pnlTotals(),
      this.roles().currency,
      this.roles().hasUsaliPnl,
      this.pnlSummary.value() ? Number(this.pnlSummary.value()!.totalRows) : null,
    ),
  );
  protected readonly waterfall = computed(() => buildUsaliWaterfall(this.pnlTotals()));
  protected readonly trendChart = computed(() =>
    buildPnlTrendChart(this.pnlTrend.value(), this.trendSeriesDefs()),
  );

  protected readonly properties = computed(
    () => (this.propComparison.value()?.rows ?? []).map((r) => r.keys[0] ?? '').filter(Boolean),
  );

  protected readonly hasOccupancyCol = computed(() =>
    this.propertyRows().some((r) => r.occ > 0),
  );

  protected readonly propertyRows = computed(() =>
    (this.propComparison.value()?.rows ?? [])
      .filter((r) => !!r.keys[0])
      .map((r) => {
        const avail = Number(r.values['rooms_available'] ?? 0);
        const sold = Number(r.values['rooms_sold'] ?? 0);
        const revRooms = Number(r.values['rev_rooms'] ?? r.values['room_revenue'] ?? 0);
        const rev = Number(r.values['total_revenue'] ?? revRooms);
        const gop = Number(r.values['gop'] ?? 0);
        const noi = Number(r.values['net_operating_income'] ?? 0);
        return {
          property: r.keys[0]!,
          occ: avail > 0 ? (sold / avail) * 100 : 0,
          adr: sold > 0 ? revRooms / sold : 0,
          revpar: avail > 0 ? revRooms / avail : 0,
          gopMargin: rev > 0 ? (gop / rev) * 100 : 0,
          noi,
          revenue: rev,
        };
      }),
  );

  protected readonly mixRows = computed<FacetRow[]>(() => {
    const dim = this.activeMixDim();
    if (!dim) return [];
    const hasRev = this.roles().totalRevenue?.workflow.dto.id === dim.workflow.dto.id;
    const active = new Set(
      this.drill.state().filters.filter((f) => f.field === dim.field).map((f) => f.value ?? ''),
    );
    return (this.mixQuery.value()?.rows ?? []).map((r) => {
      const key = r.keys[0] ?? '(other)';
      const val = Number(r.values['rev'] ?? 0);
      return {
        key,
        value: val,
        formatted: hasRev ? formatCurrencyCompact(val, this.roles().currency) : NUM.format(val),
        badge: `${NUM.format(Number(r.count ?? 0))}`,
        active: active.has(key),
      };
    });
  });

  protected readonly riskRows = computed<FacetRow[]>(() => {
    const dim = this.activeRiskDim();
    if (!dim) return [];
    const active = new Set(
      this.drill.state().filters.filter((f) => f.field === dim.field).map((f) => f.value ?? ''),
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
    const picked = this.pickedLedgerWf();
    if (picked && this.workspace().workflows.some((w) => w.dto.id === picked)) return picked;
    return this.roles().transactions?.dto.id ?? this.roles().primaryWf?.dto.id ?? '';
  });

  protected readonly ledgerAttrs = computed(() => {
    const map: Record<string, string> = {};
    const ent = this.drill.state().entity;
    const ef = this.roles().entityField;
    if (ent && ef) map[ef.field] = ent;
    for (const f of this.drill.state().filters) {
      if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) {
        map[f.field] = f.value;
      }
    }
    return Object.keys(map).length ? map : undefined;
  });

  protected ledgerLabel(role: string, id: string): string {
    if (role === 'transactions') return 'Bookings Ledger';
    if (role === 'operations') return 'Daily Operations';
    if (role === 'pnl') return 'Monthly P&L';
    return id;
  }

  protected money(v: number): string {
    return formatCurrencyCompact(v, this.roles().currency);
  }

  protected onMonthClick(ev: { from: number; to: number }): void {
    this.drill.zoom(new Date(ev.from * 1000).toISOString(), new Date(ev.to * 1000).toISOString());
  }
}
