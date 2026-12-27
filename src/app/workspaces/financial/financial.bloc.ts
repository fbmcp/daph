// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import type { TimeBucket } from '../../data/query';
import { lookOf } from '../../look/look';
import { DrillContext } from '../shared/drill-context';
import { queryRead, sameRequest } from '../shared/query-read';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  buildFinancialKpis,
  buildSessionHeatmap,
  candlesQuery,
  computeMarketStats,
  computeSma,
  DEFAULT_FINANCIAL_CONFIG,
  FinancialConfig,
  outlierCandles,
  parseCandles,
  resolveFinancialRoles,
  screenerQuery,
  screenerRows,
} from './financial-model';

export type Overlay = 'sma7' | 'sma25' | 'volume';

/** What the dashboard holds itself. The scope (range, symbol, open row) is the URL's. */
export interface FinancialState {
  workspace: WorkspaceDef;
  config: Partial<FinancialConfig>;
  bucket: TimeBucket;
  overlays: Record<Overlay, boolean>;
  screenerSearch: string;
}

export type FinancialEvent =
  | { type: 'opened'; workspace: WorkspaceDef; config: Partial<FinancialConfig> }
  | { type: 'bucketPicked'; bucket: TimeBucket }
  | { type: 'overlayToggled'; overlay: Overlay }
  | { type: 'screenerSearchTyped'; text: string }
  | { type: 'symbolPicked'; symbol: string }
  | { type: 'rangePicked'; from: number; to: number }
  | { type: 'candlePicked'; ts: number }
  | { type: 'rowOpened'; row: string }
  | { type: 'olderCandlesPressed' }
  | { type: 'moreSymbolsPressed' }
  | { type: 'rowClosed' };

const NO_WORKSPACE: WorkspaceDef = {
  slug: '',
  title: '',
  preset: 'financial',
  inferred: true,
  defaultRange: 'all',
  entityLabel: '',
  sourceLabel: '',
  workflows: [],
  ruleSets: [],
};

@Injectable()
export class FinancialBloc extends Bloc<FinancialEvent, FinancialState> {
  private readonly drill = inject(DrillContext);

  readonly workspace = computed(() => this.state().workspace);
  private readonly config = computed(() => ({
    ...DEFAULT_FINANCIAL_CONFIG,
    ...this.state().config,
  }));
  readonly roles = computed(() => resolveFinancialRoles(this.workspace()));
  readonly url = this.drill.state;

  private readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  readonly fromSec = computed(() => seconds(this.bounds().fromIso));
  readonly toSec = computed(() => seconds(this.bounds().toIso));
  readonly untimed = computed(() => this.bounds().range === 'all');
  private readonly range = computed(
    () => ({ from: this.bounds().fromIso, to: this.bounds().toIso }),
    { equal: sameRequest },
  );

  readonly screener = queryRead(() => screenerQuery(this.roles(), this.range(), this.config()));
  readonly screenerRows = computed(() => screenerRows(this.screener.value()));
  readonly symbols = computed(() => this.screenerRows().map((s) => s.symbol));
  readonly tape = computed(() => this.screenerRows().slice(0, this.config().tapeSize));
  readonly filteredScreener = computed(() => {
    const q = this.state().screenerSearch.trim().toLowerCase();
    return this.screenerRows().filter((s) => !q || s.symbol.toLowerCase().includes(q));
  });
  /** The URL's symbol, else the most traded one. */
  readonly activeSymbol = computed(() => this.url().entity || (this.symbols()[0] ?? ''));

  readonly candleRead = queryRead(() =>
    candlesQuery(
      this.roles(),
      this.activeSymbol(),
      this.state().bucket,
      this.range(),
      this.config(),
    ),
  );
  readonly candlesLoading = this.candleRead.loading;
  readonly candles = computed(() => parseCandles(this.candleRead.value()));
  private readonly closes = computed(() => this.candles().map((c) => c.close));
  readonly sma7 = computed(() => computeSma(this.closes(), 7));
  readonly sma25 = computed(() => computeSma(this.closes(), 25));
  readonly kpis = computed(() =>
    buildFinancialKpis(
      this.activeSymbol(),
      computeMarketStats(this.candles()),
      this.roles().currency,
      this.closes(),
      this.config(),
    ),
  );
  readonly sessionGrid = computed(() => buildSessionHeatmap(this.candles()));
  readonly outliers = computed(() => outlierCandles(this.candles(), this.config().outlierCount));

  readonly ledgerAttrs = computed(() => {
    const symbol = this.activeSymbol();
    return symbol ? { [this.roles().symbolField]: symbol } : undefined;
  });

  /** What "Look closer" opens for each chart: the query it was drawn with. */
  readonly looks = computed(() => {
    const candles = this.candleRead.query();
    return {
      candles: lookOf(candles, 'c'),
      session: lookOf(candles, 'qv'),
      moves: lookOf(candles, 'c'),
      screener: lookOf(this.screener.query()),
    };
  });
  readonly kpiLooks = computed(() => {
    const q = this.candleRead.query();
    return {
      price: lookOf(q, 'c'),
      range: lookOf(q, 'h'),
      qvol: lookOf(q, 'qv'),
      trades: lookOf(q, 'tr'),
      risk: lookOf(q, 'c'),
    };
  });

  /** True when a read failed; its panel then shows no data. */
  readonly failed = computed(() => this.screener.failed() || this.candleRead.failed());

  constructor() {
    super({
      workspace: NO_WORKSPACE,
      config: {},
      bucket: 'auto',
      overlays: { sma7: true, sma25: true, volume: true },
      screenerSearch: '',
    });
  }

  protected reduce(state: FinancialState, event: FinancialEvent): FinancialState {
    switch (event.type) {
      case 'opened': {
        const { workspace, config } = event;
        if (workspace === state.workspace && config === state.config) return state;
        return { ...state, workspace, config };
      }
      case 'bucketPicked':
        return { ...state, bucket: event.bucket };
      case 'overlayToggled': {
        const on = !state.overlays[event.overlay];
        return { ...state, overlays: { ...state.overlays, [event.overlay]: on } };
      }
      case 'screenerSearchTyped':
        return { ...state, screenerSearch: event.text };
      default:
        return state;
    }
  }

  /** Events that change the scope navigate; the new URL then flows back into the selectors. */
  protected override handle(event: FinancialEvent): void {
    switch (event.type) {
      case 'screenerSearchTyped':
        // A search must not miss a symbol that was not read.
        if (event.text.trim() && this.screener.left()) this.screener.more('all');
        break;
      case 'moreSymbolsPressed':
        this.screener.more();
        break;
      case 'olderCandlesPressed':
        this.candleRead.more();
        break;
      case 'symbolPicked':
        this.drill.setEntity(event.symbol);
        break;
      case 'rangePicked':
        this.drill.zoom(iso(event.from), iso(event.to));
        break;
      case 'candlePicked': {
        const half = this.config().zoomHalfHours * 3600;
        this.drill.zoom(iso(event.ts - half), iso(event.ts + half));
        break;
      }
      case 'rowOpened':
        this.drill.openRow(event.row);
        break;
      case 'rowClosed':
        this.drill.closeRow();
        break;
    }
  }
}

const seconds = (isoTime: string | undefined) =>
  isoTime ? Math.floor(Date.parse(isoTime) / 1000) : 0;
const iso = (sec: number) => new Date(sec * 1000).toISOString();
