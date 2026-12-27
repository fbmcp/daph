// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnChanges,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AssistService } from '../../ai/assist';
import { GridChart } from '../../charts/grid-chart';
import { TimeChart } from '../../charts/time-chart';
import { WaterfallChart } from '../../charts/waterfall-chart';
import { plural } from '../../core/dataset';
import { RowDrawer } from '../../graphs/row-drawer';
import { LookButton } from '../../look/look-button';
import { RowsTable } from '../../graphs/rows-table';
import { MoreRows } from '../../ui/more-rows';
import { FacetPanel } from '../../ui/widgets/facet-panel';
import { KpiRibbon } from '../../ui/widgets/kpi-ribbon';
import { VerdictBanner } from '../../ui/widgets/verdict-banner';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { RuleSections } from '../shared/rule-sections';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { formatCurrencyCompact, HotelsConfig, ledgerLabel, PaceLookback } from './hotels-model';
import { HotelsBloc } from './hotels.bloc';

/**
 * Dedicated Hospitality & PMS Executive Dashboard (`preset: "hotels"`):
 * Answer-first executive pulse, forward booking pace & PMS flows, 2D commercial yield/risk matrices,
 * rate dispersion, USALI financials & property benchmarking, and one-click executive reports.
 * Raw records and data ingestion stay folded in the bottom utility strip until requested.
 */
@Component({
  selector: 'app-hotels-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HotelsBloc],
  host: { class: 'dash' },
  imports: [
    DatePipe,
    RouterLink,
    RuleSections,
    DrillBreadcrumbBar,
    VerdictBanner,
    KpiRibbon,
    TimeChart,
    WaterfallChart,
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
        [workspace]="workspace()"
        [entities]="bloc.entities()"
        [showTime]="true"
        [showCompare]="bloc.entities().length >= 2"
        [compareLabel]="'Compare ' + plural(bloc.workspace().entityLabel).toLowerCase()"
      />
    </div>

    @if (bloc.failed()) {
      <div class="error-box">Some figures could not be loaded. Try again later.</div>
    }

    @if (bloc.entities().length > 1) {
      <div class="entity-strip" role="group" aria-label="Property filter">
        <button
          type="button"
          class="entity-pill"
          [class.on]="!bloc.url().entity"
          (click)="bloc.add({ type: 'entityPicked' })"
        >
          All {{ plural(bloc.workspace().entityLabel).toLowerCase() }} ({{
            bloc.entities().length
          }})
        </button>
        @for (p of bloc.entities(); track p) {
          <button
            type="button"
            class="entity-pill mono"
            [class.on]="bloc.url().entity === p"
            (click)="bloc.add({ type: 'entityToggled', entity: p })"
          >
            {{ p }}
          </button>
        }
      </div>
    }

    <!-- 00 · Executive Pulse: Answer first, automated shifts, and USALI KPIs -->
    <section class="answer" aria-label="Executive pulse">
      <div class="verdict-row">
        <app-verdict-banner
          [tone]="bloc.verdict().tone"
          [headline]="bloc.verdict().headline"
          [sub]="bloc.verdict().sub"
        />
        @if (ai()) {
          <button
            type="button"
            class="btn ghost small explain-verdict"
            title="Ask the assistant what is behind these numbers"
            (click)="bloc.add({ type: 'explainPressed' })"
          >
            ✦ Explain this
          </button>
        }
      </div>

      @if (bloc.whatChanged().length) {
        <div class="changes-strip" role="region" aria-label="Latest export shifts">
          <span class="eyebrow changes-label">What changed</span>
          @for (c of bloc.whatChanged(); track c.dimension + c.value + c.measure) {
            <button
              type="button"
              class="change-pill"
              [class.tone-ok]="c.tone === 'ok'"
              [class.tone-warn]="c.tone === 'warn'"
              [class.tone-danger]="c.tone === 'danger'"
              [title]="c.detail + ' — click to cross-filter'"
              (click)="bloc.add({ type: 'changePicked', dimension: c.dimension, value: c.value })"
            >
              <span class="change-head">{{ c.headline }}</span>
              <span class="change-detail mono faint">{{ c.detail }}</span>
            </button>
          }
        </div>
      }

      <app-kpi-ribbon [items]="bloc.kpis()" [looks]="bloc.kpiLooks()" />
    </section>

    <!-- 01 · Demand, Pace & PMS Operations -->
    @if (bloc.hasDemandSection()) {
      <section class="block" aria-labelledby="hotels-demand">
        <header class="block-head">
          <div>
            <span class="eyebrow">01 · Demand, pace &amp; PMS</span>
            <h2 id="hotels-demand">Forward demand &amp; daily operations</h2>
            <p class="muted sub">
              On-the-books pickup, compressed vs. soft stay dates, and daily front-desk flow.
            </p>
          </div>
          <div class="seg" role="tablist" aria-label="Demand views">
            @if (bloc.hasPace()) {
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="bloc.demandTab() === 'pace'"
                [class.on]="bloc.demandTab() === 'pace'"
                (click)="bloc.add({ type: 'demandTabPicked', tab: 'pace' })"
              >
                OTB Pace &amp; Pickup
              </button>
            }
            @if (bloc.hasCompression()) {
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="bloc.demandTab() === 'compression'"
                [class.on]="bloc.demandTab() === 'compression'"
                (click)="bloc.add({ type: 'demandTabPicked', tab: 'compression' })"
              >
                Compression Radar
              </button>
            }
            @if (bloc.hasOperations()) {
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="bloc.demandTab() === 'operations'"
                [class.on]="bloc.demandTab() === 'operations'"
                (click)="bloc.add({ type: 'demandTabPicked', tab: 'operations' })"
              >
                Daily PMS Flow
              </button>
            }
          </div>
        </header>

        @if (bloc.demandTab() === 'pace') {
          <section class="panel pace-panel">
            <header class="p-head pace-head">
              <div>
                <h3>
                  On-the-books pace ({{
                    bloc.paceLookback() === 365 ? 'vs. STLY' : 'vs. −' + bloc.paceLookback() + 'd'
                  }})
                </h3>
                <p class="faint sub">
                  Current OTB reservations &amp; revenue compared with
                  {{
                    bloc.paceLookback() === 365
                      ? 'same time last year'
                      : bloc.paceLookback() + ' days earlier'
                  }}.
                </p>
              </div>
              <div class="tab-row pace-tabs" role="group" aria-label="Pace lookback">
                @for (d of paceLookbacks; track d) {
                  <button
                    type="button"
                    [class.on]="bloc.paceLookback() === d"
                    (click)="bloc.add({ type: 'paceLookbackPicked', days: d })"
                  >
                    {{ d === 365 ? 'STLY' : '−' + d + 'd' }}
                  </button>
                }
              </div>
              <app-look [look]="bloc.looks().pace" />
            </header>
            @if (bloc.pace(); as p) {
              <div class="pace-stats">
                <div class="pace-stat">
                  <span class="faint">Bookings OTB</span>
                  <strong class="mono">{{ p.currentBookings.toLocaleString() }}</strong>
                  <span
                    class="mono"
                    [class.neg-txt]="p.pickupBookings < 0"
                    [class.ok-txt]="p.pickupBookings > 0"
                  >
                    {{ p.pickupBookings >= 0 ? '+' : ''
                    }}{{ p.pickupBookings.toLocaleString() }} pickup
                  </span>
                </div>
                @if (p.hasRevenue) {
                  <div class="pace-stat">
                    <span class="faint">Revenue OTB</span>
                    <strong class="mono">{{ money(p.currentRevenue) }}</strong>
                    <span
                      class="mono"
                      [class.neg-txt]="p.pickupRevenue < 0"
                      [class.ok-txt]="p.pickupRevenue > 0"
                    >
                      {{ p.pickupRevenue >= 0 ? '+' : '' }}{{ money(p.pickupRevenue) }} pickup
                    </span>
                  </div>
                }
                @if (p.pickupAdr !== null) {
                  <div class="pace-stat">
                    <span class="faint">Pickup ADR</span>
                    <strong class="mono">{{ money(p.pickupAdr) }}</strong>
                    @if (p.currentAdr !== null) {
                      <span class="faint mono">vs. {{ money(p.currentAdr) }} OTB</span>
                    }
                  </div>
                }
              </div>
              @if (p.chart; as pc) {
                <app-time-chart [data]="pc" />
              } @else {
                <p class="muted empty">No dated snapshots in this window yet.</p>
              }
              @if (p.channelPickup.length > 1) {
                <div class="pickup-breakdown">
                  <span class="eyebrow">Pickup by segment</span>
                  <div class="pickup-grid">
                    @for (ch of p.channelPickup; track ch.channel) {
                      <div class="pickup-card">
                        <span class="pickup-name">{{ ch.channel }}</span>
                        <span
                          class="mono"
                          [class.neg-txt]="ch.pickupBookings < 0"
                          [class.ok-txt]="ch.pickupBookings > 0"
                        >
                          {{ ch.pickupBookings >= 0 ? '+' : ''
                          }}{{ ch.pickupBookings.toLocaleString() }} bkg
                        </span>
                        @if (p.hasRevenue) {
                          <span class="faint mono">
                            {{ ch.pickupRevenue >= 0 ? '+' : '' }}{{ money(ch.pickupRevenue) }}
                          </span>
                        }
                      </div>
                    }
                  </div>
                </div>
              }
            } @else if (bloc.paceLoading()) {
              <div class="skeleton" style="height: 200px"></div>
            } @else {
              <p class="muted empty">
                Pace appears once at least two booking snapshots have been ingested.
              </p>
            }
          </section>
        } @else if (bloc.demandTab() === 'compression') {
          <section class="panel pad-panel">
            @if (bloc.compressionLoading()) {
              <div class="skeleton" style="height: 200px"></div>
            } @else if (bloc.compression(); as comp) {
              <div class="comp-summary">
                <div class="comp-stat">
                  <span class="faint">Compressed (≥85%)</span>
                  <strong class="mono ok-txt">{{ comp.compressedCount }} days</strong>
                  <span class="faint">Raise BAR / restrict discounts</span>
                </div>
                <div class="comp-stat">
                  <span class="faint">Soft (&lt;50%)</span>
                  <strong class="mono warn-txt">{{ comp.softCount }} days</strong>
                  <span class="faint">Promo / package opportunity</span>
                </div>
                <div class="comp-stat">
                  <span class="faint">Window average</span>
                  <strong class="mono">{{ comp.avgOcc.toFixed(1) }}%</strong>
                  <span class="faint">{{ comp.days.length }} stay dates</span>
                </div>
              </div>
              <div class="comp-grid">
                @for (d of comp.days; track d.day) {
                  <div
                    class="comp-cell"
                    [class.is-compressed]="d.status === 'compressed'"
                    [class.is-soft]="d.status === 'soft'"
                    [title]="
                      d.day +
                      ' · ' +
                      d.occ.toFixed(1) +
                      '% occ (' +
                      Math.round(d.roomsSold) +
                      '/' +
                      Math.round(d.roomsAvailable) +
                      ')' +
                      (d.adr !== null ? ' · ADR ' + money(d.adr) : '')
                    "
                  >
                    <span class="comp-day mono">{{ comp.years ? d.day : d.day.slice(5) }}</span>
                    <strong class="mono">{{ d.occ.toFixed(0) }}%</strong>
                    @if (d.adr !== null) {
                      <span class="comp-adr faint mono">{{ money(d.adr) }}</span>
                    }
                  </div>
                }
              </div>
            } @else {
              <p class="muted empty">No daily occupancy capacity data in this window.</p>
            }
          </section>
        } @else if (bloc.demandTab() === 'operations') {
          <div class="ops-stack">
            @if (bloc.operationsKpis().length) {
              <app-kpi-ribbon [items]="bloc.operationsKpis()" />
            }
            <section class="panel pad-panel">
              <header class="p-head">
                <h3>Daily front-desk &amp; booking flow</h3>
                <p class="faint sub">
                  Arrivals, departures, new bookings, and cancellations per day.
                </p>
                <app-look [look]="bloc.looks().operations" />
              </header>
              @if (bloc.operationsTrendChart(); as otc) {
                <app-time-chart [data]="otc" />
              } @else if (bloc.operationsTrendLoading()) {
                <div class="skeleton" style="height: 220px"></div>
              } @else {
                <p class="muted empty">No daily operational time series in this window.</p>
              }
            </section>
          </div>
        }
      </section>
    }

    <!-- 02 · Commercial & Revenue Intelligence -->
    @if (
      bloc.roles().segmentDims.length ||
      bloc.matrixPresets().length ||
      bloc.dispersionMeasures().length
    ) {
      <section class="block" aria-labelledby="hotels-commercial">
        <header class="block-head">
          <div>
            <span class="eyebrow">02 · Commercial &amp; yield</span>
            <h2 id="hotels-commercial">Channel mix, 2D yield matrix &amp; rate spread</h2>
            <p class="muted sub">
              Cross-filter by segment, uncover 2D cancellation or channel hot spots, and spot rate
              leakage.
            </p>
          </div>
          <div class="seg" role="tablist" aria-label="Commercial intelligence views">
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="bloc.commercialTab() === 'mix'"
              [class.on]="bloc.commercialTab() === 'mix'"
              (click)="bloc.add({ type: 'commercialTabPicked', tab: 'mix' })"
            >
              Mix &amp; Risk
            </button>
            @if (bloc.matrixPresets().length) {
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="bloc.commercialTab() === 'matrix'"
                [class.on]="bloc.commercialTab() === 'matrix'"
                (click)="bloc.add({ type: 'commercialTabPicked', tab: 'matrix' })"
              >
                2D Matrix
              </button>
            }
            @if (bloc.dispersionMeasures().length) {
              <button
                type="button"
                role="tab"
                [attr.aria-selected]="bloc.commercialTab() === 'dispersion'"
                [class.on]="bloc.commercialTab() === 'dispersion'"
                (click)="bloc.add({ type: 'commercialTabPicked', tab: 'dispersion' })"
              >
                Rate &amp; Stay Spread
              </button>
            }
          </div>
        </header>

        @if (bloc.commercialTab() === 'mix') {
          <div class="row-2">
            @if (bloc.roles().segmentDims.length) {
              <section class="panel mix-panel">
                <div class="tab-row">
                  @for (t of bloc.roles().segmentDims; track t.field) {
                    <button
                      type="button"
                      [class.on]="bloc.mixDim()?.field === t.field"
                      (click)="bloc.add({ type: 'mixTabPicked', field: t.field })"
                    >
                      {{ t.label }}
                    </button>
                  }
                </div>
                <app-facet-panel
                  [embedded]="true"
                  [title]="'Revenue by ' + (bloc.mixDim()?.label ?? '')"
                  subtitle="Click any segment to cross-filter"
                  [rows]="bloc.mixRows()"
                  [loading]="bloc.mixLoading()"
                  [left]="bloc.parts.mix.left()"
                  [loadingMore]="bloc.parts.mix.loadingMore()"
                  (more)="bloc.add({ type: 'morePressed', list: 'mix', how: $event })"
                  (pick)="bloc.add({ type: 'mixSegmentPicked', value: $event })"
                  ><app-look [look]="bloc.looks().mix"
                /></app-facet-panel>
              </section>
            }

            @if (bloc.roles().cancelFlag && bloc.roles().riskDims.length) {
              <section class="panel cancel-panel">
                <div class="tab-row">
                  @for (t of bloc.roles().riskDims; track t.field) {
                    <button
                      type="button"
                      [class.on]="bloc.riskDim()?.field === t.field"
                      (click)="bloc.add({ type: 'riskTabPicked', field: t.field })"
                    >
                      {{ t.label }}
                    </button>
                  }
                </div>
                <app-facet-panel
                  [embedded]="true"
                  [title]="'Cancellation rate by ' + (bloc.riskDim()?.label ?? '')"
                  subtitle="Share of bookings canceled (%) · click to slice"
                  [rows]="bloc.riskRows()"
                  [loading]="bloc.riskLoading()"
                  [left]="bloc.parts.risk.left()"
                  [loadingMore]="bloc.parts.risk.loadingMore()"
                  (more)="bloc.add({ type: 'morePressed', list: 'risk', how: $event })"
                  (pick)="bloc.add({ type: 'riskSegmentPicked', value: $event })"
                  ><app-look [look]="bloc.looks().risk"
                /></app-facet-panel>
              </section>
            }
          </div>
        } @else if (bloc.commercialTab() === 'matrix') {
          <section class="panel pad-panel">
            <header class="p-head pace-head">
              <div>
                <h3>{{ bloc.matrixPreset()?.label ?? '2D Yield & Risk Matrix' }}</h3>
                <p class="faint sub">
                  Higher-intensity cells highlight concentrated revenue or elevated cancellation
                  exposure.
                </p>
              </div>
              <div class="tab-row pace-tabs">
                @for (p of bloc.matrixPresets(); track p.id) {
                  <button
                    type="button"
                    [class.on]="bloc.matrixPreset()?.id === p.id"
                    (click)="bloc.add({ type: 'matrixPresetPicked', id: p.id })"
                  >
                    {{ p.label }}
                  </button>
                }
              </div>
              <app-look [look]="bloc.looks().matrix" />
            </header>
            @if (bloc.matrixLoading()) {
              <div class="skeleton" style="height: 240px"></div>
            } @else if (bloc.matrixGrid(); as g) {
              <app-grid-chart [data]="g" />
            } @else {
              <p class="muted empty">Not enough 2D segment combinations in this slice.</p>
            }
          </section>
        } @else if (bloc.commercialTab() === 'dispersion') {
          <section class="panel pad-panel">
            <header class="p-head pace-head">
              <div>
                <h3>
                  {{ bloc.dispersionMeasure()?.label ?? 'Dispersion' }} (leakage &amp; outliers)
                </h3>
                <p class="faint sub">
                  Percentiles expose discounted low-tail leakage (p10) and premium peaks (p90)
                  hidden behind averages.
                </p>
              </div>
              <div class="tab-row pace-tabs">
                @for (m of bloc.dispersionMeasures(); track m.id) {
                  <button
                    type="button"
                    [class.on]="bloc.dispersionMeasure()?.id === m.id"
                    (click)="bloc.add({ type: 'dispersionMeasurePicked', id: m.id })"
                  >
                    {{ m.label }}
                  </button>
                }
              </div>
              <app-look [look]="bloc.looks().dispersion" />
            </header>
            @if (bloc.dispersionLoading()) {
              <div class="skeleton" style="height: 200px"></div>
            } @else if (bloc.dispersion(); as disp) {
              @if (disp.overall; as ov) {
                <div class="pct-strip">
                  <div class="pct-box">
                    <span class="faint">p10</span
                    ><strong class="mono">{{ fmtDisp(ov.p10) }}</strong>
                  </div>
                  <div class="pct-box">
                    <span class="faint">p25</span
                    ><strong class="mono">{{ fmtDisp(ov.p25) }}</strong>
                  </div>
                  <div class="pct-box accent">
                    <span class="faint">Median (p50)</span
                    ><strong class="mono">{{ fmtDisp(ov.p50) }}</strong>
                  </div>
                  <div class="pct-box">
                    <span class="faint">Mean</span
                    ><strong class="mono">{{ fmtDisp(ov.mean) }}</strong>
                  </div>
                  <div class="pct-box">
                    <span class="faint">p75</span
                    ><strong class="mono">{{ fmtDisp(ov.p75) }}</strong>
                  </div>
                  <div class="pct-box">
                    <span class="faint">p90</span
                    ><strong class="mono">{{ fmtDisp(ov.p90) }}</strong>
                  </div>
                </div>
              }
              @if (disp.groups.length) {
                <table class="table disp-table">
                  <thead>
                    <tr>
                      <th>{{ bloc.mixDim()?.label ?? 'Segment' }}</th>
                      <th>Bookings</th>
                      <th>Min</th>
                      <th>Median (p50)</th>
                      <th>Avg</th>
                      <th>p90</th>
                      <th>Max</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (r of disp.groups; track r.key) {
                      <tr
                        class="clickable"
                        (click)="bloc.add({ type: 'mixSegmentPicked', value: r.key })"
                      >
                        <td>
                          <strong>{{ r.key }}</strong>
                        </td>
                        <td class="mono faint">{{ r.count.toLocaleString() }}</td>
                        <td class="mono">{{ fmtDisp(r.min) }}</td>
                        <td class="mono">
                          <strong>{{ fmtDisp(r.p50) }}</strong>
                        </td>
                        <td class="mono">{{ fmtDisp(r.avg) }}</td>
                        <td class="mono">{{ fmtDisp(r.p90) }}</td>
                        <td class="mono faint">{{ fmtDisp(r.max) }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
                <app-more-rows
                  [shown]="bloc.parts.dispersion.read()"
                  [total]="bloc.parts.dispersion.total()"
                  [loading]="bloc.parts.dispersion.loadingMore()"
                  (more)="bloc.add({ type: 'morePressed', list: 'dispersion', how: 'some' })"
                />
              }
            } @else {
              <p class="muted empty">No dispersion data available for this selection.</p>
            }
          </section>
        }
      </section>
    }

    <!-- 03 · Financial Performance (USALI P&L) & Portfolio Scorecard -->
    <section class="block" aria-labelledby="hotels-fin">
      <header class="block-head">
        <div>
          <span class="eyebrow"
            >03 · {{ bloc.roles().hasPnl ? 'Financials & portfolio' : 'Revenue & portfolio' }}</span
          >
          <h2 id="hotels-fin">
            {{
              bloc.roles().hasPnl
                ? 'USALI P&L & property scorecard'
                : 'Revenue trend & property scorecard'
            }}
          </h2>
          <p class="muted sub">
            Click a month to drill into underlying bookings, or click a property row to isolate it.
          </p>
        </div>
        @if (bloc.canShowProfitTrend()) {
          <div class="seg" role="group" aria-label="Trend series">
            <button
              type="button"
              [class.on]="bloc.trendMode() === 'streams'"
              (click)="bloc.add({ type: 'trendModePicked', mode: 'streams' })"
            >
              Revenue streams
            </button>
            <button
              type="button"
              [class.on]="bloc.trendMode() === 'profit'"
              (click)="bloc.add({ type: 'trendModePicked', mode: 'profit' })"
            >
              Profitability (GOP · NOI)
            </button>
          </div>
        }
      </header>

      <div class="row-1" [class.single]="!bloc.roles().hasPnl">
        <section class="panel trend-panel">
          <header class="p-head">
            <div>
              <h3>
                {{
                  bloc.trendMode() === 'profit'
                    ? 'Profitability trend (monthly)'
                    : 'Revenue trend (monthly)'
                }}
              </h3>
              <p class="faint sub">
                Click a month or drag a range to drill into underlying bookings &amp; operations.
              </p>
            </div>
            <app-look [look]="bloc.looks().trend" />
          </header>
          @if (bloc.trendChart(); as tc) {
            <app-time-chart
              [data]="tc"
              (bucketClick)="bloc.add({ type: 'monthPicked', from: $event.from, to: $event.to })"
              (rangeSelect)="bloc.add({ type: 'monthPicked', from: $event.from, to: $event.to })"
            />
          } @else if (bloc.trendLoading()) {
            <div class="skeleton" style="height: 240px"></div>
          } @else {
            <p class="muted empty">No monthly revenue data available in this selection.</p>
          }
        </section>

        @if (bloc.roles().hasPnl) {
          <section class="panel wf-panel">
            <header class="p-head">
              <div>
                <h3>Income statement waterfall</h3>
                <p class="faint sub">
                  Revenue → Departmental Profit → GOP → EBITDA → Net Operating Income
                </p>
              </div>
              <app-look [look]="bloc.looks().waterfall" />
            </header>
            @if (bloc.summaryLoading()) {
              <div class="skeleton" style="height: 240px"></div>
            } @else {
              <app-waterfall-chart [items]="bloc.waterfall()" [currency]="bloc.roles().currency" />
            }
          </section>
        }
      </div>

      @if (bloc.usaliRatios().length) {
        <div class="ratios-strip" role="region" aria-label="USALI cost ratios and unit economics">
          @for (r of bloc.usaliRatios(); track r.label) {
            <div class="ratio-card">
              <span class="faint">{{ r.label }}</span>
              <strong
                class="mono"
                [class.ok-txt]="r.tone === 'ok'"
                [class.warn-txt]="r.tone === 'warn'"
                [class.neg-txt]="r.tone === 'danger'"
              >
                {{ r.value }}
              </strong>
              <span class="faint mono ratio-note">{{ r.note }}</span>
            </div>
          }
        </div>
      }

      @if (bloc.roles().entityField && bloc.entityRows().length) {
        <section class="panel entity-table-panel scorecard">
          <header class="p-head">
            <div>
              <h3>{{ bloc.roles().entityField!.label }} executive scorecard</h3>
              <p class="faint sub">Weighted unit economics &amp; profitability per property</p>
            </div>
            <app-look [look]="bloc.looks().scorecard" />
          </header>
          <table class="table">
            <thead>
              <tr>
                <th>{{ bloc.roles().entityField!.label }}</th>
                @if (bloc.hasOccupancy()) {
                  <th>Occ</th>
                  <th>ADR</th>
                  <th>RevPAR</th>
                  <th>TRevPAR</th>
                }
                @if (bloc.roles().hasPnl) {
                  <th>GOP %</th>
                  @if (bloc.hasOccupancy()) {
                    <th>GOPPAR</th>
                  }
                  <th>NOI</th>
                } @else {
                  <th>Revenue</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (r of bloc.entityRows(); track r.entity) {
                <tr
                  class="clickable"
                  [class.active-row]="bloc.url().entity === r.entity"
                  (click)="bloc.add({ type: 'entityToggled', entity: r.entity })"
                >
                  <td class="mono">
                    <strong>{{ r.entity }}</strong>
                  </td>
                  @if (bloc.hasOccupancy()) {
                    <td class="mono">{{ r.occ.toFixed(1) }}%</td>
                    <td class="mono">{{ money(r.adr) }}</td>
                    <td class="mono">{{ money(r.revpar) }}</td>
                    <td class="mono">{{ money(r.trevpar) }}</td>
                  }
                  @if (bloc.roles().hasPnl) {
                    <td class="mono">{{ r.gopMargin.toFixed(1) }}%</td>
                    @if (bloc.hasOccupancy()) {
                      <td class="mono">{{ money(r.goppar) }}</td>
                    }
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
    </section>

    <!-- 04 · Executive Reports & Operational Rules -->
    <section class="block" aria-labelledby="hotels-reports">
      <header class="block-head">
        <div>
          <span class="eyebrow">04 · Executive reports</span>
          <h2 id="hotels-reports">Board &amp; owner briefings (PDF / Word)</h2>
          <p class="muted sub">
            Generate a pre-scoped executive briefing from this view’s active property, dates, and
            headline figures.
          </p>
        </div>
        <a class="btn ghost small" routerLink="/reports">All reports →</a>
      </header>

      @if (bloc.reportError(); as err) {
        <div class="error-box">{{ err }}</div>
      }

      <div class="reports-grid">
        @for (tpl of bloc.hotelTemplates; track tpl.id) {
          <button
            type="button"
            class="panel report-card"
            [disabled]="bloc.reportCreating()"
            (click)="bloc.add({ type: 'reportTemplatePicked', template: tpl })"
          >
            <span class="eyebrow">Template · {{ tpl.sections.length }} sections</span>
            <strong>{{ tpl.title }}</strong>
            <p class="faint">{{ tpl.description }}</p>
            <span class="report-cta">Create scoped report →</span>
          </button>
        }
      </div>

      @if (bloc.recentReports().length) {
        <div class="recent-reports">
          <span class="eyebrow">Recent hotel briefings</span>
          <div class="recent-list">
            @for (r of bloc.recentReports(); track r.id) {
              <a class="recent-pill" [routerLink]="['/reports', r.id]">
                <strong>{{ r.title }}</strong>
                <span class="faint mono">
                  {{ r.status === 'final' ? 'Final' : 'Draft' }} ·
                  {{ r.updatedAt | date: 'mediumDate' }}
                </span>
              </a>
            }
          </div>
        </div>
      }
    </section>

    <!-- One section per rule of the workspace: its question and its answer for the same period. -->
    <app-rule-sections
      [workspace]="bloc.workspace()"
      [entityField]="bloc.roles().entityField?.field ?? null"
    />

    <!-- Utility Footer: Raw Audit Ledger (folded by default) & Data Ingestion -->
    <section class="block utility-footer" aria-labelledby="hotels-ledger">
      <header class="block-head">
        <div>
          <span class="eyebrow">Audit &amp; data utilities</span>
          <h2 id="hotels-ledger">Raw PMS / P&amp;L ledger &amp; data ingestion</h2>
          <p class="muted sub">
            Optional row-level audit trail and export uploads ·
            {{ bloc.workspace().workflows.length }}
            {{ bloc.workspace().workflows.length === 1 ? 'data source' : 'data sources' }}
            connected.
          </p>
        </div>
        <div class="utility-actions">
          <input
            type="search"
            class="input small search"
            placeholder="Search raw bookings & records…"
            aria-label="Search raw records"
            [value]="bloc.url().q ?? ''"
            (input)="bloc.add({ type: 'searchTyped', text: $any($event.target).value })"
          />
          @if (!bloc.recordsHeld()) {
            <button
              type="button"
              class="btn small"
              [attr.aria-expanded]="bloc.recordsOpen()"
              (click)="bloc.add({ type: 'recordsToggled' })"
            >
              {{ bloc.recordsOpen() ? 'Hide raw ledger' : 'Show raw ledger' }}
            </button>
          }
          @if (canUpload()) {
            <button type="button" class="btn ghost small" (click)="uploadRequested.emit()">
              Upload PMS / P&amp;L data
            </button>
          }
        </div>
      </header>

      @if (bloc.recordsOpen()) {
        <section class="panel ledger-panel fade-in">
          <div class="panel-head">
            <div class="ledger-tabs">
              @for (w of bloc.workspace().workflows; track w.dto.id) {
                <button
                  type="button"
                  [class.on]="bloc.ledgerWorkflow() === w.dto.id"
                  (click)="bloc.add({ type: 'ledgerPicked', workflow: w.dto.id })"
                >
                  {{ ledgerLabel(w.role, w.dto.id) }}
                </button>
              }
            </div>
          </div>
          @if (bloc.ledgerWorkflow(); as lwf) {
            <app-rows-table
              [workflow]="lwf"
              [from]="bloc.fromSec()"
              [to]="bloc.toSec()"
              [untimed]="bloc.untimed()"
              [attrs]="bloc.ledgerAttrs()"
              [text]="bloc.url().q ?? ''"
              [selected]="bloc.url().row"
              (open)="bloc.add({ type: 'rowOpened', row: $event })"
            />
          }
        </section>
      }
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
    .verdict-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .verdict-row app-verdict-banner {
      flex: 1 1 320px;
    }
    .explain-verdict {
      flex-shrink: 0;
    }
    .changes-strip {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      margin: 4px 0 8px;
    }
    .changes-label {
      margin-right: 4px;
    }
    .change-pill {
      display: inline-flex;
      align-items: baseline;
      gap: 8px;
      padding: 5px 11px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      font-size: var(--fs-xs);
      cursor: pointer;
      transition: background var(--t-fast) var(--ease);
    }
    .change-pill:hover {
      background: var(--hover);
    }
    .change-pill.tone-danger {
      border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
    }
    .change-pill.tone-warn {
      border-color: color-mix(in srgb, var(--warn) 45%, var(--line));
    }
    .change-pill.tone-ok {
      border-color: color-mix(in srgb, var(--ok) 45%, var(--line));
    }
    .change-head {
      font-weight: var(--fw-medium);
    }
    .change-detail {
      font-size: var(--fs-2xs);
    }
    .entity-strip {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 12px;
    }
    .entity-pill {
      padding: 4px 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .entity-pill:hover {
      background: var(--hover);
    }
    .entity-pill.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
      font-weight: var(--fw-medium);
    }
    .row-1 {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      gap: var(--sp-4);
    }
    .row-1.single {
      grid-template-columns: 1fr;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: var(--sp-4);
    }
    @media (max-width: 1120px) {
      .row-1 {
        grid-template-columns: 1fr;
      }
    }
    .trend-panel,
    .wf-panel,
    .entity-table-panel,
    .pace-panel,
    .pad-panel {
      padding: var(--sp-5);
    }
    .scorecard {
      margin-top: var(--sp-4);
    }
    .ops-stack {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .pace-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
    }
    .pace-tabs {
      padding: 0;
    }
    .pace-stats,
    .comp-summary {
      display: flex;
      flex-wrap: wrap;
      gap: 24px;
      margin-bottom: 14px;
    }
    .pace-stat,
    .comp-stat {
      display: flex;
      align-items: baseline;
      gap: 8px;
      font-size: var(--fs-sm);
    }
    .pickup-breakdown {
      margin-top: var(--sp-4);
      padding-top: var(--sp-3);
      border-top: 1px solid var(--line);
    }
    .pickup-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 8px;
      margin-top: 8px;
    }
    .pickup-card {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 8px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      font-size: var(--fs-xs);
    }
    .pickup-name {
      font-weight: var(--fw-medium);
    }
    .comp-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(78px, 1fr));
      gap: 6px;
    }
    .comp-cell {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 8px 6px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      font-size: var(--fs-xs);
    }
    .comp-cell.is-compressed {
      border-color: color-mix(in srgb, var(--ok) 55%, var(--line));
      background: color-mix(in srgb, var(--ok) 10%, var(--bg));
    }
    .comp-cell.is-soft {
      border-color: color-mix(in srgb, var(--warn) 55%, var(--line));
      background: color-mix(in srgb, var(--warn) 10%, var(--bg));
    }
    .comp-day,
    .comp-adr {
      font-size: var(--fs-2xs);
    }
    .pct-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 8px;
      margin-bottom: var(--sp-4);
    }
    .pct-box {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      font-size: var(--fs-xs);
    }
    .pct-box.accent {
      border-color: var(--accent);
    }
    .pct-box strong {
      font-size: var(--fs-md);
    }
    .disp-table {
      margin-top: var(--sp-2);
    }
    .ratios-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: var(--sp-3);
      margin-top: var(--sp-4);
    }
    .ratio-card {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      font-size: var(--fs-xs);
    }
    .ratio-card strong {
      font-size: var(--fs-lg);
    }
    .ratio-note {
      font-size: var(--fs-2xs);
    }
    .reports-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: var(--sp-4);
    }
    .report-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      padding: var(--sp-5);
      text-align: left;
      cursor: pointer;
      transition: background var(--t-fast) var(--ease);
    }
    .report-card:hover:not(:disabled) {
      background: var(--hover);
    }
    .report-card p {
      margin: 0;
      font-size: var(--fs-xs);
      line-height: 1.45;
    }
    .report-cta {
      margin-top: auto;
      padding-top: 6px;
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
    }
    .recent-reports {
      margin-top: var(--sp-4);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .recent-list {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .recent-pill {
      display: inline-flex;
      align-items: baseline;
      gap: 10px;
      padding: 7px 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      text-decoration: none;
      color: inherit;
      font-size: var(--fs-xs);
    }
    .recent-pill:hover {
      background: var(--hover);
    }
    .mix-panel,
    .cancel-panel {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .tab-row {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--line);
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
      margin-bottom: 10px;
    }
    .p-head h3 {
      margin: 0;
      font-size: var(--fs-md);
    }
    .sub {
      margin: 2px 0 0;
      font-size: var(--fs-xs);
    }
    .active-row {
      background: var(--hover);
    }
    .neg-txt {
      color: var(--danger);
    }
    .ok-txt {
      color: var(--ok);
    }
    .warn-txt {
      color: var(--warn);
    }
    .utility-footer {
      padding-top: var(--sp-4);
      border-top: 1px solid var(--line);
    }
    .utility-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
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
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .ledger-tabs button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
      font-weight: var(--fw-medium);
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
export class HotelsDashboard implements OnChanges {
  protected readonly bloc = inject(HotelsBloc);
  protected readonly ai = inject(AssistService, { optional: true })?.available ?? signal(false);
  protected readonly ledgerLabel = ledgerLabel;
  protected readonly plural = plural;
  protected readonly Math = Math;
  protected readonly paceLookbacks: readonly PaceLookback[] = [7, 14, 30, 90, 365];

  readonly workspace = input.required<WorkspaceDef>();
  readonly config = input<Partial<HotelsConfig>>({});
  /** Whether the user may upload PMS/P&L exports from the bottom utility strip. */
  readonly canUpload = input(false);
  /** Emitted when the user opens data upload from the bottom utility strip. */
  readonly uploadRequested = output<void>();

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace(), config: this.config() });
  }

  protected money(v: number): string {
    return formatCurrencyCompact(v, this.bloc.roles().currency);
  }

  protected fmtDisp(v: number | null): string {
    if (v === null) return '—';
    const m = this.bloc.dispersionMeasure();
    if (m?.kind === 'money') return this.money(v);
    return `${v.toFixed(v >= 10 ? 0 : 1)}d`;
  }
}
