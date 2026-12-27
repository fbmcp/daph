// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { AnalyticsQuery, AnalyticsResult, TimeBucket } from '../../data/query';
import type { OhlcvCandle } from '../../charts/candlestick-chart';
import type { GridData } from '../../charts/grid-chart';
import { KpiCardItem } from '../../ui/widgets/kpi-ribbon';
import {
  stringSlot,
  workflowByRole,
  WorkspaceDef,
  WorkspaceWorkflow,
} from '../shared/workspace-resolver';

export interface FinancialRoles {
  ohlcv?: WorkspaceWorkflow;
  symbolField: string;
  openField: string;
  highField: string;
  lowField: string;
  closeField: string;
  volumeField: string;
  quoteVolumeField: string;
  tradesField: string;
  currency: string;
}

export interface FinancialConfig {
  /** Symbols the screener reads, by quote volume. */
  screenerLimit: number;
  /** Symbols on the ticker tape. */
  tapeSize: number;
  candleLimit: number;
  outlierCount: number;
  /** Hours shown on each side of a picked candle. */
  zoomHalfHours: number;
  /** Peak-to-trough falls, in percent, that colour the risk card. */
  drawdownWarnPct: number;
  drawdownDangerPct: number;
}

export const DEFAULT_FINANCIAL_CONFIG: FinancialConfig = {
  screenerLimit: 200,
  tapeSize: 8,
  candleLimit: 500,
  outlierCount: 8,
  zoomHalfHours: 12,
  drawdownWarnPct: 10,
  drawdownDangerPct: 25,
};

export function resolveFinancialRoles(ws: WorkspaceDef): FinancialRoles {
  const ohlcv = workflowByRole(ws, 'ohlcv') ?? ws.workflows[0];
  return {
    ohlcv,
    symbolField: stringSlot(ohlcv, 'symbol', 'symbol') ?? 'symbol',
    openField: stringSlot(ohlcv, 'open', 'open') ?? 'open',
    highField: stringSlot(ohlcv, 'high', 'high') ?? 'high',
    lowField: stringSlot(ohlcv, 'low', 'low') ?? 'low',
    closeField: stringSlot(ohlcv, 'close', 'close') ?? 'close',
    volumeField: stringSlot(ohlcv, 'volume', 'volume') ?? 'volume',
    quoteVolumeField: stringSlot(ohlcv, 'quoteVolume', 'quote_volume') ?? 'quote_volume',
    tradesField: stringSlot(ohlcv, 'trades', 'trades') ?? 'trades',
    currency: ws.currency ?? 'USDT',
  };
}

/** Converts a `@time`-grouped query answer into sorted `OhlcvCandle[]`. */
export function parseCandles(res: AnalyticsResult | null | undefined): OhlcvCandle[] {
  if (!res?.rows.length) return [];
  const out: OhlcvCandle[] = [];
  for (const r of res.rows) {
    const rawKey = r.keys[0];
    if (!rawKey) continue;
    const ms = Date.parse(rawKey);
    if (!Number.isFinite(ms)) continue;
    const open = Number(r.values['o'] ?? r.values['c'] ?? 0);
    const high = Number(r.values['h'] ?? open);
    const low = Number(r.values['l'] ?? open);
    const close = Number(r.values['c'] ?? open);
    const volume = Number(r.values['v'] ?? 0);
    const quoteVolume = Number(r.values['qv'] ?? 0);
    const trades = Number(r.values['tr'] ?? 0);
    const returnPct = open > 0 ? ((close - open) / open) * 100 : 0;
    out.push({
      ts: Math.floor(ms / 1000),
      open,
      high,
      low,
      close,
      volume,
      quoteVolume,
      trades,
      returnPct,
    });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** Simple Moving Average over a numeric series. */
export function computeSma(values: readonly number[], period: number): (number | null)[] {
  if (period <= 1) return values.map((v) => v);
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    out.push(i >= period - 1 ? sum / period : null);
  }
  return out;
}

export interface MarketStats {
  open: number;
  high: number;
  low: number;
  close: number;
  returnPct: number;
  maxDrawdownPct: number;
  volatilityPct: number;
  totalVolume: number;
  totalQuoteVolume: number;
  totalTrades: number;
}

export function computeMarketStats(candles: readonly OhlcvCandle[]): MarketStats | null {
  if (!candles.length) return null;
  const first = candles[0]!;
  const last = candles[candles.length - 1]!;
  let high = -Infinity;
  let low = Infinity;
  let totalVolume = 0;
  let totalQuoteVolume = 0;
  let totalTrades = 0;
  let peak = first.high;
  let maxDd = 0;

  for (const c of candles) {
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
    totalVolume += c.volume;
    totalQuoteVolume += c.quoteVolume;
    totalTrades += c.trades;
    if (c.high > peak) peak = c.high;
    if (peak > 0) {
      const dd = ((peak - c.low) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }
  }

  const rets = candles.map((c) => c.returnPct);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, rets.length);

  return {
    open: first.open,
    high,
    low,
    close: last.close,
    returnPct: first.open > 0 ? ((last.close - first.open) / first.open) * 100 : 0,
    maxDrawdownPct: maxDd,
    volatilityPct: Math.sqrt(variance),
    totalVolume,
    totalQuoteVolume,
    totalTrades,
  };
}

const COMPACT = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 2,
});

export function formatAssetPrice(v: number, currency: string): string {
  const sym = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '';
  const suffix = sym ? '' : ` ${currency}`;
  const formatted =
    v >= 100 ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : v.toFixed(4);
  return `${sym}${formatted}${suffix}`;
}

export function buildFinancialKpis(
  symbol: string,
  stats: MarketStats | null,
  currency: string,
  spark: readonly number[],
  config: FinancialConfig = DEFAULT_FINANCIAL_CONFIG,
): KpiCardItem[] {
  if (!stats) return [];
  const up = stats.returnPct >= 0;
  return [
    {
      id: 'price',
      label: `${symbol} Close`,
      value: formatAssetPrice(stats.close, currency),
      delta: `${up ? '+' : ''}${stats.returnPct.toFixed(2)}%`,
      sub: `Open ${formatAssetPrice(stats.open, currency)}`,
      tone: up ? 'ok' : 'danger',
      spark: spark.slice(-24),
      clickable: false,
    },
    {
      id: 'range',
      label: 'Period High / Low',
      value: formatAssetPrice(stats.high, currency),
      sub: `Low ${formatAssetPrice(stats.low, currency)}`,
      tone: 'neutral',
      clickable: false,
    },
    {
      id: 'qvol',
      label: `Quote Volume (${currency})`,
      value: COMPACT.format(stats.totalQuoteVolume || stats.totalVolume),
      sub: `Base vol ${COMPACT.format(stats.totalVolume)}`,
      tone: 'neutral',
      clickable: false,
    },
    {
      id: 'trades',
      label: 'Trades',
      value: stats.totalTrades > 0 ? COMPACT.format(stats.totalTrades) : '—',
      sub: 'Executed fills in window',
      tone: 'neutral',
      clickable: false,
    },
    {
      id: 'risk',
      label: 'Volatility · Max DD',
      value: `${stats.volatilityPct.toFixed(2)}%`,
      delta: `DD −${stats.maxDrawdownPct.toFixed(1)}%`,
      sub: 'Per-bar return σ & peak-to-trough',
      tone:
        stats.maxDrawdownPct >= config.drawdownDangerPct
          ? 'danger'
          : stats.maxDrawdownPct >= config.drawdownWarnPct
            ? 'warn'
            : 'neutral',
      clickable: false,
    },
  ];
}

const DOW_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOUR_SLOTS = ['00–03', '04–07', '08–11', '12–15', '16–19', '20–23'];

/** Builds a Day-of-Week × 4h UTC Session Liquidity Heatmap from candles. */
export function buildSessionHeatmap(candles: readonly OhlcvCandle[]): GridData | null {
  if (candles.length < 6) return null;
  const sums: number[][] = Array.from({ length: 7 }, () => Array(6).fill(0));
  const cnts: number[][] = Array.from({ length: 7 }, () => Array(6).fill(0));
  let grandSum = 0;
  let grandCnt = 0;

  for (const c of candles) {
    const d = new Date(c.ts * 1000);
    const dow = (d.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const slot = Math.floor(d.getUTCHours() / 4);
    const metric = c.quoteVolume > 0 ? c.quoteVolume / 1_000_000 : c.volume;
    sums[dow]![slot]! += metric;
    cnts[dow]![slot]! += 1;
    grandSum += metric;
    grandCnt += 1;
  }

  return {
    rowLabel: 'Day (UTC)',
    colLabel: 'Session',
    rows: DOW_LABELS,
    cols: HOUR_SLOTS,
    values: sums.map((row, r) =>
      row.map((s, c) => (cnts[r]![c]! > 0 ? Number((s / cnts[r]![c]!).toFixed(1)) : null)),
    ),
    n: cnts.map((row) => row.map((n) => (n > 0 ? n : null))),
    overall: grandCnt > 0 ? Number((grandSum / grandCnt).toFixed(1)) : null,
  };
}

/** Each symbol's open, close, return and volume over the range, by quote volume. */
export function screenerQuery(
  roles: FinancialRoles,
  range: { from?: string; to?: string },
  config: FinancialConfig,
): AnalyticsQuery | null {
  const workflow = roles.ohlcv?.dto.id;
  if (!workflow) return null;
  return {
    workflow,
    ...range,
    groupBy: [{ field: roles.symbolField }],
    metrics: [
      { agg: 'first', field: roles.openField, alias: 'o' },
      { agg: 'max', field: roles.highField, alias: 'h' },
      { agg: 'min', field: roles.lowField, alias: 'l' },
      { agg: 'last', field: roles.closeField, alias: 'c' },
      { agg: 'sum', field: roles.quoteVolumeField, alias: 'qv' },
      { agg: 'sum', field: roles.tradesField, alias: 'tr' },
    ],
    sortBy: 'qv',
    desc: true,
    pageSize: config.screenerLimit,
  };
}

export function candlesQuery(
  roles: FinancialRoles,
  symbol: string,
  bucket: TimeBucket,
  range: { from?: string; to?: string },
  config: FinancialConfig,
): AnalyticsQuery | null {
  const workflow = roles.ohlcv?.dto.id;
  if (!workflow || !symbol) return null;
  return {
    workflow,
    ...range,
    timeBucket: bucket,
    filters: [{ field: roles.symbolField, op: 'eq', value: symbol }],
    groupBy: [{ field: '@time', bucket }],
    metrics: [
      { agg: 'first', field: roles.openField, alias: 'o' },
      { agg: 'max', field: roles.highField, alias: 'h' },
      { agg: 'min', field: roles.lowField, alias: 'l' },
      { agg: 'last', field: roles.closeField, alias: 'c' },
      { agg: 'sum', field: roles.volumeField, alias: 'v' },
      { agg: 'sum', field: roles.quoteVolumeField, alias: 'qv' },
      { agg: 'sum', field: roles.tradesField, alias: 'tr' },
    ],
    // The latest candles are the first to be read.
    sortBy: 'group0',
    desc: true,
    pageSize: config.candleLimit,
  };
}

export interface ScreenerRow {
  symbol: string;
  open: number;
  high: number;
  low: number;
  close: number;
  returnPct: number;
  quoteVol: number;
  trades: number;
}

export function screenerRows(res: AnalyticsResult | null | undefined): ScreenerRow[] {
  return (res?.rows ?? [])
    .filter((r) => !!r.keys[0])
    .map((r) => {
      const open = r.values['o'] ?? 0;
      const close = r.values['c'] ?? 0;
      return {
        symbol: r.keys[0]!,
        open,
        high: r.values['h'] ?? close,
        low: r.values['l'] ?? close,
        close,
        returnPct: open > 0 ? ((close - open) / open) * 100 : 0,
        quoteVol: r.values['qv'] ?? 0,
        trades: r.values['tr'] ?? 0,
      };
    });
}

/** The candles with the largest moves, up or down. */
export function outlierCandles(candles: readonly OhlcvCandle[], count: number): OhlcvCandle[] {
  return [...candles].sort((a, b) => Math.abs(b.returnPct) - Math.abs(a.returnPct)).slice(0, count);
}
