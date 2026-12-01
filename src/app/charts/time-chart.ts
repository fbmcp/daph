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
  untracked,
  viewChild,
} from '@angular/core';
import uPlot from 'uplot';
import { ThemeService, token } from '../core/theme';
import { compact, formatRange } from './format';
import { otherColor, seriesColor } from './palette';

/** Data for a time chart: bucket starts (epoch seconds) and one count per bucket and series. */
export interface ChartData {
  x: Float64Array;
  bucketSeconds: number;
  series: { label: string; counts: Float64Array; color?: string; other?: boolean }[];
}

export interface TimeRange {
  from: number;
  to: number;
}

const numberFormat = new Intl.NumberFormat();

/**
 * Counts over time as (stacked) bars, drawn by uPlot on one canvas. It is drawn outside Angular's
 * change detection (the app is zoneless), so hovering and zooming cost nothing beyond the canvas.
 * Click a bar to drill into its bucket; drag across the chart to zoom into a range.
 */
@Component({
  selector: 'app-time-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="plot" #plot></div>
    <div class="chart-tip" #tip role="tooltip"></div>
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      min-height: 120px;
    }
    .plot {
      width: 100%;
    }
    :host ::ng-deep .u-select {
      background: color-mix(in srgb, var(--fg) 8%, transparent);
    }
    :host ::ng-deep .u-cursor-x {
      border-right: 1px dashed var(--line-strong) !important;
    }
  `,
})
export class TimeChart {
  readonly data = input.required<ChartData>();
  readonly height = input(260);
  /** Clicked bucket: [start, start + bucketSeconds). */
  readonly bucketClick = output<TimeRange>();
  /** Dragged range. */
  readonly rangeSelect = output<TimeRange>();

  private readonly plotEl = viewChild.required<ElementRef<HTMLDivElement>>('plot');
  private readonly tipEl = viewChild.required<ElementRef<HTMLDivElement>>('tip');
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private plot?: uPlot;
  private downX = 0;
  private ready = false;

  constructor() {
    afterNextRender(() => {
      this.ready = true;
      this.build();
      const ro = new ResizeObserver(() =>
        this.plot?.setSize({ width: this.width(), height: this.height() }),
      );
      ro.observe(this.plotEl().nativeElement);
      this.destroyRef.onDestroy(() => ro.disconnect());
    });

    // New data: swap it in without rebuilding when the series are the same; otherwise rebuild.
    effect(() => {
      const d = this.data();
      if (!this.ready) return;
      untracked(() => {
        if (this.plot && this.plot.series.length - 1 === d.series.length) {
          this.plot.setData(this.stack(d));
        } else {
          this.build();
        }
      });
    });

    // Colors come from CSS tokens, so a theme change redraws the chart.
    effect(() => {
      this.theme.revision();
      if (this.ready) untracked(() => this.build());
    });

    this.destroyRef.onDestroy(() => this.plot?.destroy());
  }

  private width(): number {
    return Math.max(200, this.plotEl().nativeElement.clientWidth);
  }

  /**
   * Stacked bars: each series is drawn at the height of itself plus every series after it, the
   * tallest first, so the shorter ones paint over its lower part. The tooltip shows the real counts.
   */
  private stack(d: ChartData): uPlot.AlignedData {
    const n = d.x.length;
    const out: Float64Array[] = [];
    let acc = new Float64Array(n);
    for (let s = d.series.length - 1; s >= 0; s--) {
      const next = new Float64Array(n);
      const c = d.series[s].counts;
      for (let i = 0; i < n; i++) next[i] = acc[i] + c[i];
      out[s] = next;
      acc = next;
    }
    // Bars are centered on their x; place them at the middle of each bucket.
    const half = d.bucketSeconds / 2;
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = d.x[i] + half;
    return [x, ...out] as unknown as uPlot.AlignedData;
  }

  private build(): void {
    this.plot?.destroy();
    const d = this.data();
    const fg3 = token('--fg-3');
    const line = token('--line');
    const font = `11px ${token('--ub-mono') || 'monospace'}`;
    const bars = uPlot.paths.bars!({ size: [0.86, 64, 1], gap: 1 });
    const axis: uPlot.Axis = {
      stroke: fg3,
      font,
      grid: { stroke: line, width: 1 },
      ticks: { show: false },
      gap: 6,
    };

    const opts: uPlot.Options = {
      // Everything is in UTC, like the summaries' days and the rows' times.
      tzDate: (ts) => uPlot.tzDate(new Date(ts * 1000), 'Etc/UTC'),
      width: this.width(),
      height: this.height(),
      padding: [12, 8, 0, 0],
      legend: { show: false },
      cursor: {
        drag: { x: true, y: false, setScale: false },
        points: { show: false },
        y: false,
      },
      select: { show: true, left: 0, top: 0, width: 0, height: 0 },
      scales: {
        x: {
          time: true,
          range: (_u, min, max) => [min - d.bucketSeconds / 2, max + d.bucketSeconds / 2],
        },
        y: { range: (_u, _min, max) => [0, max > 0 ? max * 1.08 : 1] },
      },
      axes: [
        d.bucketSeconds >= 86400
          ? { ...axis, grid: { show: false }, ...dayTicks(d) }
          : { ...axis, grid: { show: false } },
        { ...axis, size: 56, values: (_u, vals) => vals.map((v) => compact(v)) },
      ],
      series: [
        {},
        ...d.series.map((s, i) => ({
          label: s.label,
          fill: colorOf(s, i, d.series.length),
          stroke: colorOf(s, i, d.series.length),
          width: 0,
          paths: bars,
          points: { show: false },
        })),
      ],
      hooks: {
        setCursor: [(u) => this.tooltip(u)],
        setSelect: [
          (u) => {
            if (u.select.width < 4) return;
            const from = u.posToVal(u.select.left, 'x');
            const to = u.posToVal(u.select.left + u.select.width, 'x');
            u.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
            this.rangeSelect.emit({ from: Math.floor(from), to: Math.ceil(to) });
          },
        ],
        ready: [
          (u) => {
            u.over.addEventListener('mousedown', (e) => (this.downX = e.clientX));
            u.over.addEventListener('click', (e) => {
              if (Math.abs(e.clientX - this.downX) > 3) return; // A drag, not a click.
              // From the click position, so it works without a hover first (touch screens).
              const left = e.clientX - u.over.getBoundingClientRect().left;
              const i = u.posToIdx(left);
              if (i == null || i < 0 || i >= this.data().x.length) return;
              const start = this.data().x[i];
              this.bucketClick.emit({ from: start, to: start + this.data().bucketSeconds });
            });
            u.over.addEventListener('mouseleave', () =>
              this.tipEl().nativeElement.classList.remove('on'),
            );
            u.over.style.cursor = 'pointer';
          },
        ],
      },
    };
    this.plot = new uPlot(opts, this.stack(d), this.plotEl().nativeElement);
  }

  private tooltip(u: uPlot): void {
    const tip = this.tipEl().nativeElement;
    const i = u.cursor.idx;
    const d = this.data();
    if (i == null || u.cursor.left == null || u.cursor.left < 0) {
      tip.classList.remove('on');
      return;
    }
    const start = d.x[i];
    const rows = d.series
      .map((s, k) => ({ s, k, v: s.counts[i] }))
      .filter((r) => r.v > 0 || d.series.length === 1)
      .map(
        (r) =>
          `<div class="r"><span class="dot" style="background:${colorOf(r.s, r.k, d.series.length)}"></span>` +
          `<span>${escapeHtml(r.s.label)}</span><span class="v">${numberFormat.format(r.v)}</span></div>`,
      );
    const sum = d.series.reduce((acc, s) => acc + s.counts[i], 0);
    tip.innerHTML =
      `<div class="t">${formatRange(start, start + d.bucketSeconds)}</div>` +
      (rows.length ? rows.join('') : '<div class="r faint">No matches</div>') +
      (d.series.length > 1
        ? `<div class="r sum"><span>Total</span><span class="v">${numberFormat.format(sum)}</span></div>`
        : '');
    tip.classList.add('on');

    // Keep the tooltip inside the chart, on the side away from the cursor.
    const left = u.cursor.left + u.over.offsetLeft;
    const w = tip.offsetWidth;
    const x = left + 16 + w > u.over.offsetLeft + u.over.clientWidth ? left - 16 - w : left + 16;
    tip.style.transform = `translate(${Math.max(0, x)}px, ${(u.cursor.top ?? 0) + u.over.offsetTop - 12}px)`;
  }
}

/** Day buckets: one date under each bar (every few bars when they are narrow), not hour ticks. */
function dayTicks(d: ChartData): Pick<uPlot.Axis, 'splits' | 'values'> {
  const fmt = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return {
    splits: (u) => {
      const perLabel = 56; // pixels
      const step = Math.max(
        1,
        Math.ceil((perLabel * d.x.length) / Math.max(1, u.bbox.width / devicePixelRatio)),
      );
      const out: number[] = [];
      for (let i = d.x.length - 1; i >= 0; i -= step) out.unshift(d.x[i] + d.bucketSeconds / 2);
      return out;
    },
    values: (_u, splits) =>
      splits.map((v) => fmt.format(new Date((v - d.bucketSeconds / 2) * 1000))),
  };
}

function colorOf(s: ChartData['series'][number], i: number, count: number): string {
  return s.color ?? (s.other ? otherColor() : seriesColor(i, count));
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
