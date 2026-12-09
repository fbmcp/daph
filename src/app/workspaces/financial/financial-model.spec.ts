// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { QueryResponseDto } from '../../api/generated/models';
import {
  buildFinancialKpis,
  buildSessionHeatmap,
  computeMarketStats,
  computeSma,
  parseCandles,
} from './financial-model';

describe('financial-model', () => {
  const sampleRes = {
    rows: [
      {
        keys: ['2024-01-01T00:00:00Z'],
        values: { o: 42000, h: 43000, l: 41800, c: 42800, v: 1000, qv: 42500000, tr: 50000 },
        count: 1,
      },
      {
        keys: ['2024-01-01T04:00:00Z'],
        values: { o: 42800, h: 44000, l: 42500, c: 43500, v: 1200, qv: 52000000, tr: 60000 },
        count: 1,
      },
      {
        keys: ['2024-01-01T08:00:00Z'],
        values: { o: 43500, h: 43600, l: 39600, c: 40000, v: 2000, qv: 82000000, tr: 95000 },
        count: 1,
      },
    ],
  } as unknown as QueryResponseDto;

  it('parses candles, computes SMA, market stats, drawdown, and KPIs', () => {
    const candles = parseCandles(sampleRes);
    expect(candles.length).toBe(3);
    expect(candles[0]!.open).toBe(42000);
    expect(candles[2]!.close).toBe(40000);

    const sma2 = computeSma([10, 20, 30], 2);
    expect(sma2).toEqual([null, 15, 25]);

    const stats = computeMarketStats(candles)!;
    expect(stats.high).toBe(44000);
    expect(stats.low).toBe(39600);
    expect(stats.maxDrawdownPct).toBeCloseTo(10.0, 1);
    expect(stats.totalTrades).toBe(205000);

    const kpis = buildFinancialKpis('BTCUSDT', stats, 'USDT', [42800, 43500, 40000]);
    expect(kpis[0]!.tone).toBe('danger'); // close 40000 < open 42000
    expect(kpis.length).toBe(5);
  });

  it('builds a 7x6 Day-of-Week x Session UTC heatmap when enough candles exist', () => {
    const candles = Array.from({ length: 12 }, (_, i) => ({
      ts: Math.floor(Date.UTC(2024, 0, 1, i * 2) / 1000),
      open: 100,
      high: 105,
      low: 95,
      close: 102,
      volume: 10,
      quoteVolume: 1_000_000 * (i + 1),
      trades: 100,
      returnPct: 2,
    }));
    const grid = buildSessionHeatmap(candles);
    expect(grid?.rows.length).toBe(7);
    expect(grid?.cols.length).toBe(6);
  });
});
