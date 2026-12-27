// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { CandlestickChart } from '../../charts/candlestick-chart';
import { GridChart } from '../../charts/grid-chart';
import { RowDrawer } from '../../graphs/row-drawer';
import { LookButton } from '../../look/look-button';
import { RowsTable } from '../../graphs/rows-table';
import { MoreRows } from '../../ui/more-rows';
import { KpiRibbon } from '../../ui/widgets/kpi-ribbon';
import { DrillBreadcrumbBar } from '../shared/drill-breadcrumb-bar';
import { RuleSections } from '../shared/rule-sections';
import { WorkspaceDef } from '../shared/workspace-resolver';
import { FinancialConfig, formatAssetPrice } from './financial-model';
import { FinancialBloc } from './financial.bloc';

const COMPACT = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 2,
});

/**
 * Dedicated Series terminal (`preset: "financial"`):
 * Built for time-series market feeds (crypto pairs and equities).
 * Features watchlist tape & screener, server-aggregated candlesticks + volume + SMA overlays,
 * return/volatility diagnostics, session liquidity heatmap, outlier candles, and candle ledger.
 */
@Component({
  selector: 'app-financial-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [FinancialBloc],
  host: { class: 'dash' },
  imports: [
    RuleSections,
    DrillBreadcrumbBar,
    KpiRibbon,
    MoreRows,
    CandlestickChart,
    GridChart,
    RowsTable,
    RowDrawer,
    LookButton,
  ],
  template: `
    <!-- Watchlist Ticker Tape -->
    @if (bloc.tape().length) {
      <section class="tape" aria-label="Market watchlist tape">
        @for (s of bloc.tape(); track s.symbol) {
          <button
            type="button"
            class="tape-card"
            [class.active]="bloc.activeSymbol() === s.symbol"
            (click)="bloc.add({ type: 'symbolPicked', symbol: s.symbol })"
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

    <div class="scope">
      <app-drill-breadcrumb-bar
        [workspace]="bloc.workspace()"
        [entities]="bloc.symbols()"
        [entitiesTotal]="bloc.screener.total()"
        [showTime]="true"
      />
    </div>

    @if (bloc.failed()) {
      <div class="error-box">Some figures could not be loaded. Try again later.</div>
    }

    <!-- Active Asset Quote KPIs -->
    <app-kpi-ribbon [items]="bloc.kpis()" [looks]="bloc.kpiLooks()" />
    <app-more-rows
      [shown]="bloc.candleRead.read()"
      [total]="bloc.candleRead.total()"
      [loading]="bloc.candleRead.loadingMore()"
      [words]="candleWords"
      button="Add older candles"
      (more)="bloc.add({ type: 'olderCandlesPressed' })"
    />

    <!-- Row 1: Primary Candlestick Terminal (~70%) + Market Screener (~30%) -->
    <section class="block">
      <span class="eyebrow">01 · Market &amp; candles</span>
      <div class="row-1">
        <section class="panel chart-panel">
          <header class="p-head">
            <div>
              <h2 class="mono">{{ bloc.activeSymbol() || 'Market' }} · candles</h2>
              <p class="faint sub">
                OHLC candles ({{ bloc.state().bucket }}) · drag to zoom, click any candle to
                inspect.
              </p>
            </div>
            <div class="chart-ctls">
              <div class="seg-mini" role="group" aria-label="Candle timeframe">
                @for (b of buckets; track b.id) {
                  <button
                    type="button"
                    [class.on]="bloc.state().bucket === b.id"
                    (click)="bloc.add({ type: 'bucketPicked', bucket: b.id })"
                  >
                    {{ b.label }}
                  </button>
                }
              </div>
              <button
                type="button"
                class="ov-btn"
                [class.on]="bloc.state().overlays.sma7"
                (click)="bloc.add({ type: 'overlayToggled', overlay: 'sma7' })"
              >
                SMA 7
              </button>
              <button
                type="button"
                class="ov-btn"
                [class.on]="bloc.state().overlays.sma25"
                (click)="bloc.add({ type: 'overlayToggled', overlay: 'sma25' })"
              >
                SMA 25
              </button>
              <button
                type="button"
                class="ov-btn"
                [class.on]="bloc.state().overlays.volume"
                (click)="bloc.add({ type: 'overlayToggled', overlay: 'volume' })"
              >
                Vol
              </button>
            </div>
            <app-look [look]="bloc.looks().candles" />
          </header>

          @if (bloc.candlesLoading()) {
            <div class="skeleton" style="height: 320px"></div>
          } @else if (bloc.candles().length) {
            <app-candlestick-chart
              [candles]="bloc.candles()"
              [sma7]="bloc.sma7()"
              [sma25]="bloc.sma25()"
              [showSma7]="bloc.state().overlays.sma7"
              [showSma25]="bloc.state().overlays.sma25"
              [showVolume]="bloc.state().overlays.volume"
              (rangeSelect)="bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })"
              (candleClick)="bloc.add({ type: 'candlePicked', ts: $event.ts })"
            />
          } @else {
            <p class="muted empty">No candles in this time range.</p>
          }
        </section>

        <section class="panel screener-panel">
          <header class="p-head">
            <div>
              <h2>Market screener</h2>
              <p class="faint sub">Click a symbol to switch chart &amp; diagnostics.</p>
            </div>
            <input
              type="search"
              class="input small scr-search"
              placeholder="Ticker…"
              [value]="bloc.state().screenerSearch"
              (input)="bloc.add({ type: 'screenerSearchTyped', text: $any($event.target).value })"
            />
            <app-look [look]="bloc.looks().screener" />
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
                @for (s of bloc.filteredScreener(); track s.symbol) {
                  <tr
                    class="clickable"
                    [class.active-row]="bloc.activeSymbol() === s.symbol"
                    (click)="bloc.add({ type: 'symbolPicked', symbol: s.symbol })"
                  >
                    <td class="mono">
                      <strong>{{ s.symbol }}</strong>
                    </td>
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
          <app-more-rows
            [shown]="bloc.screener.read()"
            [total]="bloc.screener.total()"
            [loading]="bloc.screener.loadingMore()"
            [words]="symbolWords"
            (more)="bloc.add({ type: 'moreSymbolsPressed' })"
          />
        </section>
      </div>
    </section>

    <!-- Row 2: Quantitative Diagnostics (Session Heatmap + Largest Volatility Moves) -->
    <section class="block">
      <span class="eyebrow">02 · Liquidity &amp; volatility</span>
      <div class="row-2">
        <section class="panel diag-panel">
          <header class="p-head">
            <div>
              <h2>Session liquidity heatmap (UTC)</h2>
              <p class="faint sub">Avg quote volume (M) by day of week × 4h UTC session</p>
            </div>
            <app-look [look]="bloc.looks().session" />
          </header>
          @if (bloc.sessionGrid(); as grid) {
            <app-grid-chart [data]="grid" />
          } @else {
            <p class="muted empty">
              Switch to hourly/daily candles with 6+ bars to view session liquidity.
            </p>
          }
        </section>

        <section class="panel diag-panel">
          <header class="p-head">
            <div>
              <h2>Largest moves &amp; volatility outliers</h2>
              <p class="faint sub">Top candles by |return %| in active window · click to zoom</p>
            </div>
            <app-look [look]="bloc.looks().moves" />
          </header>
          @if (bloc.outliers().length) {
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
                @for (c of bloc.outliers(); track c.ts) {
                  <tr class="clickable" (click)="bloc.add({ type: 'candlePicked', ts: c.ts })">
                    <td class="mono">{{ formatTime(c.ts) }}</td>
                    <td class="mono">{{ fmtPrice(c.open) }}</td>
                    <td class="mono">{{ fmtPrice(c.close) }}</td>
                    <td class="mono" [class.up]="c.returnPct >= 0" [class.dn]="c.returnPct < 0">
                      <strong
                        >{{ c.returnPct >= 0 ? '+' : '' }}{{ c.returnPct.toFixed(2) }}%</strong
                      >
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
    </section>

    <!-- One section per rule of the workspace: its question and its answer for the same period. -->
    <app-rule-sections [workspace]="bloc.workspace()" [entityField]="bloc.roles().symbolField" />

    <!-- Row 3: Candle Ledger & Slide-Over Inspector -->
    <section class="block">
      <span class="eyebrow">03 · Candle ledger</span>
      <section class="panel ledger-panel">
        <div class="panel-head">
          <div>
            <h2>
              Candle ledger · <span class="mono">{{ bloc.activeSymbol() || 'All' }}</span>
            </h2>
            <p class="faint sub">
              Click any row to inspect full open/high/low/close/volume, spread, trades &amp;
              taker-buy fields.
            </p>
          </div>
        </div>
        @if (bloc.roles().ohlcv; as wf) {
          <app-rows-table
            [workflow]="wf.dto.id"
            [from]="bloc.fromSec()"
            [to]="bloc.toSec()"
            [untimed]="bloc.untimed()"
            [attrs]="bloc.ledgerAttrs()"
            [selected]="bloc.url().row"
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
      font-size: var(--fs-xs);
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
      gap: var(--sp-4);
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-4);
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
      padding: var(--sp-5);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-2xs);
      cursor: pointer;
    }
    .ov-btn.on {
      border-color: var(--accent);
      background: var(--hover);
      font-weight: var(--fw-strong);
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
      font-size: var(--fs-sm);
      margin: 16px 0;
    }
  `,
})
export class FinancialDashboard implements OnChanges {
  protected readonly bloc = inject(FinancialBloc);
  protected readonly candleWords = {
    first: 'The figures and charts are of the latest',
    what: 'candles',
  };
  protected readonly symbolWords = { first: 'The most traded', what: 'symbols' };

  readonly workspace = input.required<WorkspaceDef>();
  readonly config = input<Partial<FinancialConfig>>({});

  protected readonly buckets = [
    { id: 'auto', label: 'Auto' },
    { id: 'hour', label: '1h' },
    { id: 'day', label: '1d' },
    { id: 'week', label: '1w' },
    { id: 'month', label: '1m' },
  ] as const;

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace(), config: this.config() });
  }

  protected fmtPrice(v: number): string {
    return formatAssetPrice(v, this.bloc.roles().currency);
  }

  protected fmtCompact(v: number): string {
    return COMPACT.format(v);
  }

  protected formatTime(ts: number): string {
    return new Date(ts * 1000).toISOString().slice(0, 16).replace('T', ' ');
  }
}
