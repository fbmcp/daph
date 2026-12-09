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
import { CandlestickChart, OhlcvCandle } from '../../charts/candlestick-chart';
import { GridChart } from '../../charts/grid-chart';
import { DataService } from '../../core/data';
import { RowDrawer } from '../../graphs/row-drawer';
import { RowsTable } from '../../graphs/rows-table';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { DrillContext } from '../shared/drill-context';
import { KpiRibbon } from '../shared/kpi-ribbon';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  buildFinancialKpis,
  buildSessionHeatmap,
  computeMarketStats,
  computeSma,
  formatAssetPrice,
  parseCandles,
  resolveFinancialRoles,
} from './financial-model';

const COMPACT = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 2,
});

/**
 * Dedicated Financial Market Terminal (`preset: "financial"`):
 * Built for crypto pairs (Binance OHLCV klines) and equities/stocks.
 * Features Watchlist Tape & Screener, server-aggregated OHLC Candlesticks + Volume + SMA overlays,
 * Return/Volatility Diagnostics, Session Liquidity Heatmap, Outlier Candles, and Candle Ledger.
 */
@Component({
  selector: 'app-financial-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DrillBreadcrumbBar,
    KpiRibbon,
    CandlestickChart,
    GridChart,
    RowsTable,
    RowDrawer,
  ],
  template: `
    <!-- Watchlist Ticker Tape -->
    @if (screenerRows().length) {
      <section class="tape" aria-label="Market watchlist tape">
        @for (s of screenerRows().slice(0, 8); track s.symbol) {
          <button
            type="button"
            class="tape-card"
            [class.active]="activeSymbol() === s.symbol"
            (click)="drill.setEntity(s.symbol)"
          >
            <div class="t-top">
              <strong class="mono">{{ s.symbol }}</strong>
              <span class="mono" [class.up]="s.returnPct >= 0" [class.dn]="s.returnPct < 0">
                {{ s.returnPct >= 0 ? '+' : '' }}{{ s.returnPct.toFixed(1) }}%
              </span>
            </div>
            <div class="t-bot mono">
              <span>{{ fmtPrice(s.close) }}</span>
              <span class="faint">Vol {{ fmtCompact(s.quoteVol) }}</span>
            </div>
          </button>
        }
      </section>
    }

    <app-drill-breadcrumb-bar
      [workspace]="workspace()"
      [entities]="symbolList()"
      [showTime]="true"
    />

    <!-- Active Asset Quote KPIs -->
    <app-kpi-ribbon [items]="kpis()" />

    <!-- Row 1: Primary OHLCV Candlestick Terminal (~70%) + Market Screener (~30%) -->
    <div class="row-1">
      <section class="panel chart-panel">
        <header class="p-head">
          <div>
            <h2 class="mono">{{ activeSymbol() || 'Market' }} · OHLCV</h2>
            <p class="faint sub">
              Server-side OHLC aggregation ({{ bucket() }}) · drag to zoom, click any candle to inspect.
            </p>
          </div>
          <div class="chart-ctls">
            <div class="seg-mini" role="group" aria-label="Candle timeframe">
              @for (b of buckets; track b.id) {
                <button type="button" [class.on]="bucket() === b.id" (click)="bucket.set(b.id)">
                  {{ b.label }}
                </button>
              }
            </div>
            <button type="button" class="ov-btn" [class.on]="showSma7()" (click)="showSma7.set(!showSma7())">
              SMA 7
            </button>
            <button type="button" class="ov-btn" [class.on]="showSma25()" (click)="showSma25.set(!showSma25())">
              SMA 25
            </button>
            <button type="button" class="ov-btn" [class.on]="showVolume()" (click)="showVolume.set(!showVolume())">
              Vol
            </button>
          </div>
        </header>

        @if (candlesQuery.isLoading()) {
          <div class="skeleton" style="height: 320px"></div>
        } @else if (candles().length) {
          <app-candlestick-chart
            [candles]="candles()"
            [sma7]="sma7()"
            [sma25]="sma25()"
            [showSma7]="showSma7()"
            [showSma25]="showSma25()"
            [showVolume]="showVolume()"
            (rangeSelect)="onZoom($event)"
            (candleClick)="onCandleClick($event)"
          />
        } @else {
          <p class="muted empty">No OHLCV candles in this time range.</p>
        }
      </section>

      <section class="panel screener-panel">
        <header class="p-head">
          <div>
            <h2>Market screener ({{ screenerRows().length }})</h2>
            <p class="faint sub">Click a symbol to switch chart &amp; diagnostics.</p>
          </div>
          <input
            type="search"
            class="input small scr-search"
            placeholder="Ticker…"
            [value]="screenerQuery()"
            (input)="screenerQuery.set($any($event.target).value)"
          />
        </header>
        <div class="scr-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Close</th>
                <th>Ret %</th>
                <th>QVol</th>
              </tr>
            </thead>
            <tbody>
              @for (s of filteredScreener(); track s.symbol) {
                <tr
                  class="clickable"
                  [class.active-row]="activeSymbol() === s.symbol"
                  (click)="drill.setEntity(s.symbol)"
                >
                  <td class="mono"><strong>{{ s.symbol }}</strong></td>
                  <td class="mono">{{ fmtPrice(s.close) }}</td>
                  <td class="mono" [class.up]="s.returnPct >= 0" [class.dn]="s.returnPct < 0">
                    {{ s.returnPct >= 0 ? '+' : '' }}{{ s.returnPct.toFixed(1) }}%
                  </td>
                  <td class="mono faint">{{ fmtCompact(s.quoteVol) }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="4" class="muted">No matching symbols.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- Row 2: Quantitative Diagnostics (Session Heatmap + Largest Volatility Moves) -->
    <div class="row-2">
      <section class="panel diag-panel">
        <header class="p-head">
          <div>
            <h2>Session liquidity heatmap (UTC)</h2>
            <p class="faint sub">Avg quote volume (M) by day of week × 4h UTC session</p>
          </div>
        </header>
        @if (sessionGrid(); as grid) {
          <app-grid-chart [data]="grid" />
        } @else {
          <p class="muted empty">Switch to hourly/daily candles with 6+ bars to view session liquidity.</p>
        }
      </section>

      <section class="panel diag-panel">
        <header class="p-head">
          <div>
            <h2>Largest moves &amp; volatility outliers</h2>
            <p class="faint sub">Top candles by |return %| in active window · click to zoom</p>
          </div>
        </header>
        @if (outlierCandles().length) {
          <table class="table">
            <thead>
              <tr>
                <th>Time (UTC)</th>
                <th>Open</th>
                <th>Close</th>
                <th>Return %</th>
                <th>Quote Vol</th>
              </tr>
            </thead>
            <tbody>
              @for (c of outlierCandles(); track c.ts) {
                <tr class="clickable" (click)="onCandleClick(c)">
                  <td class="mono">{{ formatTime(c.ts) }}</td>
                  <td class="mono">{{ fmtPrice(c.open) }}</td>
                  <td class="mono">{{ fmtPrice(c.close) }}</td>
                  <td class="mono" [class.up]="c.returnPct >= 0" [class.dn]="c.returnPct < 0">
                    <strong>{{ c.returnPct >= 0 ? '+' : '' }}{{ c.returnPct.toFixed(2) }}%</strong>
                  </td>
                  <td class="mono faint">{{ fmtCompact(c.quoteVolume) }}</td>
                </tr>
              }
            </tbody>
          </table>
        } @else {
          <p class="muted empty">No outlier candles available.</p>
        }
      </section>
    </div>

    <!-- Row 3: Candle Ledger & Slide-Over Inspector -->
    <section class="panel ledger-panel">
      <div class="panel-head">
        <div>
          <h2>Raw candle ledger · <span class="mono">{{ activeSymbol() || 'All' }}</span></h2>
          <p class="faint sub">Click any row to inspect full OHLCV, spread, trades &amp; taker-buy fields.</p>
        </div>
      </div>
      @if (roles().ohlcv; as wf) {
        <app-rows-table
          [workflow]="wf.dto.id"
          [from]="fromSec()"
          [to]="toSec()"
          [untimed]="bounds().range === 'all'"
          [attrs]="ledgerAttrs()"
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
    .tape {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding-bottom: 6px;
      margin-bottom: 10px;
    }
    .tape-card {
      flex: 0 0 auto;
      min-width: 165px;
      padding: 8px 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      text-align: left;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .tape-card:hover {
      background: var(--hover);
    }
    .tape-card.active {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .t-top,
    .t-bot {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      font-size: 12px;
    }
    .up {
      color: var(--ok);
    }
    .dn {
      color: var(--danger);
    }
    .row-1 {
      display: grid;
      grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr);
      gap: 14px;
      margin-bottom: 14px;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 14px;
    }
    @media (max-width: 1120px) {
      .row-1,
      .row-2 {
        grid-template-columns: 1fr;
      }
    }
    .chart-panel,
    .screener-panel,
    .diag-panel {
      padding: 14px;
    }
    .p-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .sub {
      margin: 2px 0 0;
      font-size: 11.5px;
    }
    .chart-ctls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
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
    .ov-btn {
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--bg);
      padding: 3px 7px;
      font-size: 11px;
      cursor: pointer;
    }
    .ov-btn.on {
      border-color: var(--accent);
      background: var(--hover);
      font-weight: 600;
    }
    .scr-search {
      width: 110px;
    }
    .scr-wrap {
      max-height: 310px;
      overflow-y: auto;
    }
    .active-row {
      background: var(--hover);
    }
    .ledger-panel {
      overflow: hidden;
    }
    .empty {
      font-size: 12.5px;
      margin: 16px 0;
    }
  `,
})
export class FinancialDashboard {
  private readonly api = inject(Api);
  private readonly data = inject(DataService);
  protected readonly drill = inject(DrillContext);

  readonly workspace = input.required<WorkspaceDef>();

  protected readonly buckets = [
    { id: 'auto', label: 'Auto' },
    { id: 'hour', label: '1h' },
    { id: 'day', label: '1d' },
    { id: 'week', label: '1w' },
    { id: 'month', label: '1m' },
  ] as const;

  protected readonly bucket = signal<'auto' | 'hour' | 'day' | 'week' | 'month'>('auto');
  protected readonly showSma7 = signal(true);
  protected readonly showSma25 = signal(true);
  protected readonly showVolume = signal(true);
  protected readonly screenerQuery = signal('');

  protected readonly roles = computed(() => resolveFinancialRoles(this.workspace()));
  protected readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  protected readonly fromSec = computed(() =>
    this.bounds().fromIso ? Math.floor(Date.parse(this.bounds().fromIso!) / 1000) : 0,
  );
  protected readonly toSec = computed(() =>
    this.bounds().toIso ? Math.floor(Date.parse(this.bounds().toIso!) / 1000) : 0,
  );

  // 1. Multi-Symbol Watchlist Screener
  protected readonly screenerRes = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().ohlcv?.dto.id,
      r: this.roles(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.wf) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to ? { time: { from: params.from, to: params.to } } : {}),
          groupBy: [{ field: params.r.symbolField }],
          metrics: [
            { agg: 'first', field: params.r.openField, alias: 'o' },
            { agg: 'max', field: params.r.highField, alias: 'h' },
            { agg: 'min', field: params.r.lowField, alias: 'l' },
            { agg: 'last', field: params.r.closeField, alias: 'c' },
            { agg: 'sum', field: params.r.quoteVolumeField, alias: 'qv' },
            { agg: 'sum', field: params.r.tradesField, alias: 'tr' },
          ],
          sortBy: 'qv',
          desc: true,
          pageSize: 200,
        },
      });
    },
  });

  protected readonly screenerRows = computed(() =>
    (this.screenerRes.value()?.rows ?? [])
      .filter((r) => !!r.keys[0])
      .map((r) => {
        const open = Number(r.values['o'] ?? 0);
        const close = Number(r.values['c'] ?? 0);
        return {
          symbol: r.keys[0]!,
          open,
          high: Number(r.values['h'] ?? close),
          low: Number(r.values['l'] ?? close),
          close,
          returnPct: open > 0 ? ((close - open) / open) * 100 : 0,
          quoteVol: Number(r.values['qv'] ?? 0),
          trades: Number(r.values['tr'] ?? 0),
        };
      }),
  );

  protected readonly symbolList = computed(() => this.screenerRows().map((s) => s.symbol));

  protected readonly activeSymbol = computed(() => {
    const ent = this.drill.state().entity;
    if (ent) return ent;
    return this.symbolList()[0] ?? '';
  });

  protected readonly filteredScreener = computed(() => {
    const q = this.screenerQuery().trim().toLowerCase();
    return this.screenerRows().filter((s) => !q || s.symbol.toLowerCase().includes(q));
  });

  // 2. Server-Aggregated OHLCV Candles for Active Symbol
  protected readonly candlesQuery = resource({
    params: () => ({
      v: this.data.version(),
      wf: this.roles().ohlcv?.dto.id,
      r: this.roles(),
      symbol: this.activeSymbol(),
      bucket: this.bucket(),
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
    }),
    loader: async ({ params }) => {
      if (!params.wf || !params.symbol) return null;
      return this.api.invoke(queryAnalytics, {
        body: {
          workflow: params.wf,
          ...(params.from && params.to
            ? { time: { from: params.from, to: params.to, bucket: params.bucket } }
            : {}),
          filters: [{ field: params.r.symbolField, op: 'eq', value: params.symbol }],
          groupBy: [{ field: '@time', bucket: params.bucket }],
          metrics: [
            { agg: 'first', field: params.r.openField, alias: 'o' },
            { agg: 'max', field: params.r.highField, alias: 'h' },
            { agg: 'min', field: params.r.lowField, alias: 'l' },
            { agg: 'last', field: params.r.closeField, alias: 'c' },
            { agg: 'sum', field: params.r.volumeField, alias: 'v' },
            { agg: 'sum', field: params.r.quoteVolumeField, alias: 'qv' },
            { agg: 'sum', field: params.r.tradesField, alias: 'tr' },
          ],
          sortBy: 'group0',
          desc: false,
          pageSize: 500,
        },
      });
    },
  });

  protected readonly candles = computed(() => parseCandles(this.candlesQuery.value()));
  protected readonly closes = computed(() => this.candles().map((c) => c.close));
  protected readonly sma7 = computed(() => computeSma(this.closes(), 7));
  protected readonly sma25 = computed(() => computeSma(this.closes(), 25));
  protected readonly stats = computed(() => computeMarketStats(this.candles()));
  protected readonly kpis = computed(() =>
    buildFinancialKpis(
      this.activeSymbol(),
      this.stats(),
      this.roles().currency,
      this.closes(),
    ),
  );
  protected readonly sessionGrid = computed(() => buildSessionHeatmap(this.candles()));

  protected readonly outlierCandles = computed(() =>
    [...this.candles()]
      .sort((a, b) => Math.abs(b.returnPct) - Math.abs(a.returnPct))
      .slice(0, 8),
  );

  protected readonly ledgerAttrs = computed(() => {
    const sym = this.activeSymbol();
    return sym ? { [this.roles().symbolField]: sym } : undefined;
  });

  protected fmtPrice(v: number): string {
    return formatAssetPrice(v, this.roles().currency);
  }

  protected fmtCompact(v: number): string {
    return COMPACT.format(v);
  }

  protected formatTime(ts: number): string {
    return new Date(ts * 1000).toISOString().slice(0, 16).replace('T', ' ');
  }

  protected onZoom(ev: { from: number; to: number }): void {
    this.drill.zoom(new Date(ev.from * 1000).toISOString(), new Date(ev.to * 1000).toISOString());
  }

  protected onCandleClick(c: OhlcvCandle): void {
    // Zoom into +/- 12h around the clicked candle for rapid hourly/raw inspection.
    const half = 12 * 3600;
    this.drill.zoom(
      new Date((c.ts - half) * 1000).toISOString(),
      new Date((c.ts + half) * 1000).toISOString(),
    );
  }
}
