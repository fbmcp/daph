// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import uPlot from 'uplot';
import { ThemeService, token } from '../core/theme';

export interface OhlcvCandle {
  ts: number; // epoch seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  quoteVolume: number;
  trades: number;
  returnPct: number;
}

/**
 * Pure-canvas uPlot OHLC Candlestick + Volume + SMA overlay chart.
 * Supports drag-to-zoom (`rangeSelect`) and click-on-candle (`candleClick`).
 */
@Component({
  selector: 'app-candlestick-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="readout mono">
      @if (hovered(); as c) {
        <span class="faint">{{ formatTs(c.ts) }}</span>
        <span
          >O <strong>{{ fmtPrice(c.open) }}</strong></span
        >
        <span
          >H <strong>{{ fmtPrice(c.high) }}</strong></span
        >
        <span
          >L <strong>{{ fmtPrice(c.low) }}</strong></span
        >
        <span
          >C
          <strong [class.up]="c.close >= c.open" [class.dn]="c.close < c.open">{{
            fmtPrice(c.close)
          }}</strong></span
        >
        <span [class.up]="c.returnPct >= 0" [class.dn]="c.returnPct < 0">
          {{ c.returnPct >= 0 ? '+' : '' }}{{ c.returnPct.toFixed(2) }}%
        </span>
        <span class="faint">Vol {{ fmtCompact(c.volume) }}</span>
      } @else {
        <span class="faint"
          >Hover a candle for open/high/low/close/volume · drag across chart to zoom</span
        >
      }
    </div>
    <div class="host" #host></div>
  `,
  styles: `
    :host {
      display: block;
    }
    .readout {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      font-size: var(--fs-xs);
      margin-bottom: 6px;
      min-height: 18px;
    }
    .up {
      color: var(--ok);
    }
    .dn {
      color: var(--danger);
    }
    .host {
      width: 100%;
      min-height: 300px;
    }
  `,
})
export class CandlestickChart {
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');

  readonly candles = input.required<readonly OhlcvCandle[]>();
  readonly sma7 = input<readonly (number | null)[]>([]);
  readonly sma25 = input<readonly (number | null)[]>([]);
  readonly showSma7 = input(true);
  readonly showSma25 = input(true);
  readonly showVolume = input(true);

  readonly rangeSelect = output<{ from: number; to: number }>();
  readonly candleClick = output<OhlcvCandle>();

  protected readonly hovered = signal<OhlcvCandle | null>(null);

  private plot: uPlot | null = null;
  private resizeObs: ResizeObserver | null = null;
  private ready = signal(false);

  constructor() {
    afterNextRender(() => {
      this.ready.set(true);
      this.resizeObs = new ResizeObserver(() => {
        const el = this.host().nativeElement;
        if (this.plot && el.clientWidth > 0) {
          this.plot.setSize({ width: el.clientWidth, height: 300 });
        }
      });
      this.resizeObs.observe(this.host().nativeElement);
    });

    effect(() => {
      if (!this.ready()) return;
      // Track reactive inputs & theme
      const list = this.candles();
      const s7 = this.sma7();
      const s25 = this.sma25();
      const show7 = this.showSma7();
      const show25 = this.showSma25();
      const showVol = this.showVolume();
      this.theme.choice();
      this.rebuild(list, s7, s25, show7, show25, showVol);
    });

    this.destroyRef.onDestroy(() => {
      this.resizeObs?.disconnect();
      this.plot?.destroy();
    });
  }

  private rebuild(
    list: readonly OhlcvCandle[],
    s7: readonly (number | null)[],
    s25: readonly (number | null)[],
    show7: boolean,
    show25: boolean,
    showVol: boolean,
  ): void {
    this.plot?.destroy();
    this.plot = null;
    const el = this.host().nativeElement;
    el.innerHTML = '';
    if (!list.length) return;

    const width = Math.max(300, el.clientWidth || 640);
    const upColor = token('--ok') || '#16a34a';
    const dnColor = token('--danger') || '#dc2626';
    const fg2 = token('--fg-2') || '#666';
    const lineColor = token('--line') || '#e5e5e5';
    const s1Color = token('--s1') || '#257de0';
    const s2Color = token('--s2') || '#f47230';

    const xs = list.map((c) => c.ts);
    const closes = list.map((c) => c.close);
    const highs = list.map((c) => c.high);
    const lows = list.map((c) => c.low);
    const maxVol = Math.max(1, ...list.map((c) => c.volume));

    const data: uPlot.AlignedData = [
      xs,
      closes,
      highs,
      lows,
      show7 && s7.length === list.length ? [...s7] : list.map(() => null),
      show25 && s25.length === list.length ? [...s25] : list.map(() => null),
    ];

    const drawCandlesPlugin: uPlot.Plugin = {
      hooks: {
        draw: [
          (u) => {
            const ctx = u.ctx;
            const { left, top, width: pw, height: ph } = u.bbox;
            const i0 = Math.max(0, Math.floor(u.posToIdx(0)));
            const i1 = Math.min(list.length - 1, Math.ceil(u.posToIdx(pw)));
            const visibleCount = Math.max(1, i1 - i0 + 1);
            const bodyW = Math.max(2, Math.min(14, (pw / visibleCount) * 0.65));

            ctx.save();
            ctx.beginPath();
            ctx.rect(left, top, pw, ph);
            ctx.clip();

            // Lower 20% volume bars
            if (showVol) {
              const volH = ph * 0.22;
              const baseY = top + ph;
              for (let i = i0; i <= i1; i++) {
                const c = list[i]!;
                const x = u.valToPos(c.ts, 'x', true);
                const h = (c.volume / maxVol) * volH;
                ctx.fillStyle = c.close >= c.open ? upColor : dnColor;
                ctx.globalAlpha = 0.22;
                ctx.fillRect(x - bodyW / 2, baseY - h, bodyW, h);
              }
              ctx.globalAlpha = 1;
            }

            // Candlesticks
            for (let i = i0; i <= i1; i++) {
              const c = list[i]!;
              const x = Math.round(u.valToPos(c.ts, 'x', true));
              const yO = u.valToPos(c.open, 'y', true);
              const yC = u.valToPos(c.close, 'y', true);
              const yH = u.valToPos(c.high, 'y', true);
              const yL = u.valToPos(c.low, 'y', true);
              const color = c.close >= c.open ? upColor : dnColor;

              ctx.strokeStyle = color;
              ctx.lineWidth = Math.max(1, devicePixelRatio);
              ctx.beginPath();
              ctx.moveTo(x, yH);
              ctx.lineTo(x, yL);
              ctx.stroke();

              const rectTop = Math.min(yO, yC);
              const rectH = Math.max(1.5, Math.abs(yC - yO));
              ctx.fillStyle = color;
              ctx.fillRect(x - bodyW / 2, rectTop, bodyW, rectH);
            }
            ctx.restore();
          },
        ],
        setCursor: [
          (u) => {
            const idx = u.cursor.idx;
            this.hovered.set(idx !== null && idx !== undefined ? (list[idx] ?? null) : null);
          },
        ],
        setSelect: [
          (u) => {
            const { left, width: sw } = u.select;
            if (sw < 6) return;
            const from = Math.floor(u.posToVal(left, 'x'));
            const to = Math.ceil(u.posToVal(left + sw, 'x'));
            u.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
            if (to > from) this.rangeSelect.emit({ from, to });
          },
        ],
      },
    };

    const opts: uPlot.Options = {
      width,
      height: 300,
      tzDate: (ts) => uPlot.tzDate(new Date(ts * 1000), 'Etc/UTC'),
      legend: { show: false },
      cursor: { drag: { x: true, y: false, setScale: false } },
      scales: {
        x: { time: true },
        y: {
          range: (_u, min, max) => {
            const pad = (max - min) * 0.12 || max * 0.05 || 1;
            return [min - pad * 1.4, max + pad * 0.6];
          },
        },
      },
      axes: [
        { stroke: fg2, grid: { stroke: lineColor, width: 1 }, ticks: { show: false } },
        { stroke: fg2, grid: { stroke: lineColor, width: 1 }, ticks: { show: false }, size: 68 },
      ],
      series: [
        {},
        { label: 'Close', paths: () => null, points: { show: false } },
        { label: 'High', paths: () => null, points: { show: false } },
        { label: 'Low', paths: () => null, points: { show: false } },
        { label: 'SMA 7', stroke: s1Color, width: 1.5, points: { show: false } },
        { label: 'SMA 25', stroke: s2Color, width: 1.5, points: { show: false } },
      ],
      plugins: [drawCandlesPlugin],
    };

    this.plot = new uPlot(opts, data, el);
    this.plot.over.addEventListener('click', () => {
      const idx = this.plot?.cursor.idx;
      if (idx !== null && idx !== undefined && list[idx]) {
        this.candleClick.emit(list[idx]!);
      }
    });
  }

  protected formatTs(ts: number): string {
    return (
      new Date(ts * 1000).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
      }) + ' UTC'
    );
  }

  protected fmtPrice(v: number): string {
    return v >= 100 ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : v.toFixed(4);
  }

  protected fmtCompact(v: number): string {
    return new Intl.NumberFormat(undefined, {
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(v);
  }
}
