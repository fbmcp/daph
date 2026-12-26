// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { groupedBarSlot, stackedSegments } from './bars';
import { compact, formatRange } from './format';
import { otherColor, seriesColor } from './palette';
import { UsualBand, UsualSeries } from './usual';

/** Data for a time chart: bucket starts (epoch seconds) and one count per bucket and series. */
export interface ChartData {
  x: Float64Array;
  bucketSeconds: number;
  series: {
    label: string;
    counts: Float64Array;
    color?: string;
    colorToken?: string;
    other?: boolean;
  }[];
}

export type TimeStyle = 'bar' | 'line' | 'area';

export interface TimeRange {
  from: number;
  to: number;
}

/** A deployment, config change, incident or manual annotation overlaid on a time chart. */
export interface ChangeMarker {
  id: string;
  /** Epoch seconds (UTC). */
  ts: number;
  kind: 'deploy' | 'config' | 'incident' | 'annotation' | string;
  title: string;
  version?: string | null;
  actor?: string | null;
  url?: string | null;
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
    @if (legend() && legendItems().length > 1) {
      <div class="legend" aria-label="Series">
        @for (it of legendItems(); track it.label) {
          <span class="item"><i class="dot" [style.background]="it.color"></i>{{ it.label }}</span>
        }
      </div>
    }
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
  /** Linear uses stacked bars (with a minimum visible band per workflow); log uses grouped bars. */
  readonly scale = input<'linear' | 'log'>('linear');
  /** Bars (stacked), or one line per series; area fills under each line. NaN counts are gaps in a line. */
  readonly mode = input<TimeStyle>('bar');
  /**
   * The usual bucket, drawn as a faint band behind the bars (the middle half) with a dashed line at the median
   * Null draws none.
   */
  readonly usual = input<UsualBand | UsualSeries | null>(null);
  /** Charts with the same key share one cursor: hovering one shows the same time on all of them. Read when built. */
  readonly syncKey = input<string | null>(null);
  /** Names each series under the chart, so colour is never the only way to tell them apart. */
  readonly legend = input(false);
  /** Optional vertical change/deployment markers drawn over the chart. */
  readonly markers = input<readonly ChangeMarker[]>([]);
  /** Clicked bucket: [start, start + bucketSeconds). */
  readonly bucketClick = output<TimeRange>();
  /** Dragged range. */
  readonly rangeSelect = output<TimeRange>();

  private readonly plotEl = viewChild.required<ElementRef<HTMLDivElement>>('plot');
  private readonly tipEl = viewChild.required<ElementRef<HTMLDivElement>>('tip');
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly legendItems = computed(() => {
    this.theme.revision();
    const series = this.data().series;
    return series.map((s, i) => ({ label: s.label, color: colorOf(s, i, series.length) }));
  });
  private plot?: uPlot;
  private builtKey = '';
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

    // New data: swap it in without rebuilding only when series labels, colors, scale and bucket width match.
    effect(() => {
      const d = this.data();
      const scale = this.scale();
      const style = this.mode();
      // A new band needs the y range and the drawing again: setData does both.
      this.usual();
      if (!this.ready) return;
      untracked(() => {
        if (this.plot && this.builtKey === structureKey(d, scale, style)) {
          this.plot.setData(this.toAlignedData(d, scale, style));
        } else {
          this.build();
        }
      });
    });

    // A new height (a dashboard tile was made taller) resizes the plot in place.
    effect(() => {
      const height = this.height();
      if (this.ready) untracked(() => this.plot?.setSize({ width: this.width(), height }));
    });

    // Redraw canvas overlays when change markers update.
    effect(() => {
      this.markers();
      if (this.ready) untracked(() => this.plot?.redraw(false));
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
   * Builds uPlot's aligned data.
   * - Linear: cumulative sums so uPlot's y-axis scales to the stacked bucket totals.
   * - Log: raw positive counts (zeros as null) for side-by-side grouped bars.
   */
  private toAlignedData(
    d: ChartData,
    scale: 'linear' | 'log',
    style: TimeStyle,
  ): uPlot.AlignedData {
    const n = d.x.length;
    const out: (number | null)[][] = [];
    if (style !== 'bar') {
      // Lines: the values as they are; NaN is a gap.
      for (const sr of d.series)
        out.push(Array.from(sr.counts, (v) => (Number.isNaN(v) ? null : v)));
    } else if (scale === 'log') {
      for (let s = 0; s < d.series.length; s++) {
        const c = d.series[s].counts;
        const next: (number | null)[] = new Array(n);
        for (let i = 0; i < n; i++) next[i] = c[i] > 0 ? c[i] : null;
        out[s] = next;
      }
    } else {
      const acc = new Float64Array(n);
      for (let s = d.series.length - 1; s >= 0; s--) {
        const next: (number | null)[] = new Array(n);
        const c = d.series[s].counts;
        for (let i = 0; i < n; i++) {
          if (c[i] > 0) {
            acc[i] += c[i];
            next[i] = acc[i];
          } else {
            next[i] = null;
          }
        }
        out[s] = next;
      }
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
    const scale = this.scale();
    const style = this.mode();
    this.builtKey = structureKey(d, scale, style);
    const fg3 = token('--fg-3');
    const line = token('--line');
    const font = `11px ${token('--ub-mono') || 'monospace'}`;
    const bars =
      scale === 'log' ? groupedBarPaths(() => this.data()) : stackedBarPaths(() => this.data());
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
        ...(this.syncKey() ? { sync: { key: this.syncKey()! } } : {}),
      },
      select: { show: true, left: 0, top: 0, width: 0, height: 0 },
      scales: {
        x: {
          time: true,
          range: (_u, min, max) => {
            const half = this.data().bucketSeconds / 2;
            return [min - half, max + half];
          },
        },
        y:
          scale === 'log'
            ? {
                distr: 3,
                log: 10,
                range: (_u, _min, max) => [
                  0.5,
                  max > 1 ? Math.pow(10, Math.ceil(Math.log10(max * 1.3))) : 10,
                ],
              }
            : {
                range: (_u, min, max) => {
                  // Room for the usual band too, so a quiet range still shows where usual is.
                  const top = Math.max(max, usualTop(this.usual()));
                  return [Math.min(0, min), top > 0 ? top * 1.08 : top < 0 ? 0 : 1];
                },
              },
      },
      axes: [
        d.bucketSeconds >= 86400
          ? { ...axis, grid: { show: false }, ...dayTicks(() => this.data()) }
          : { ...axis, space: 64, grid: { show: false } },
        {
          ...axis,
          size: 56,
          values: (_u, vals) => vals.map((v) => (scale === 'log' && v < 1 ? '' : compact(v))),
        },
      ],
      series: [
        {},
        ...d.series.map((s, i) => {
          const color = colorOf(s, i, d.series.length);
          return style === 'bar'
            ? {
                label: s.label,
                fill: color,
                stroke: color,
                width: 0,
                paths: bars,
                points: { show: false },
              }
            : {
                label: s.label,
                stroke: color,
                width: 2,
                fill:
                  style === 'area'
                    ? withAlpha(color, d.series.length > 1 ? 0.14 : 0.22)
                    : undefined,
                paths: uPlot.paths.linear!(),
                points: { show: d.x.length <= 2, size: 6 },
                spanGaps: false,
              };
        }),
      ],
      hooks: {
        // Before the series, so the band is behind the bars.
        drawAxes: [(u) => this.drawUsual(u, 'band')],
        // After the series, so the median and change markers show across the bars.
        draw: [(u) => this.drawUsual(u, 'line'), (u) => this.drawMarkers(u)],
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
    this.plot = new uPlot(opts, this.toAlignedData(d, scale, style), this.plotEl().nativeElement);
  }

  /**
   * The usual band: a faint fill from `low` to `high` behind the bars, or a dashed line at `mid` over them. One band
   * for the whole chart (days), or one per bucket (the same time of day on earlier days).
   */
  private drawUsual(u: uPlot, part: 'band' | 'line'): void {
    const b = this.usual();
    if (!b || !(usualTop(b) > 0)) return;
    const floor = this.scale() === 'log' ? 0.5 : 0;
    const y = (v: number) => u.valToPos(Math.max(floor, v), 'y', true);
    const { left, width } = u.bbox;
    const fg = token('--fg');
    const ctx = u.ctx;
    ctx.save();
    if (part === 'band') ctx.fillStyle = withAlpha(fg, 0.07);
    else {
      ctx.strokeStyle = withAlpha(fg, 0.55);
      ctx.lineWidth = Math.max(1, devicePixelRatio);
      ctx.setLineDash([4 * devicePixelRatio, 4 * devicePixelRatio]);
    }
    if (isUsualSeries(b)) {
      const d = this.data();
      const w = d.bucketSeconds;
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < d.x.length && i < b.mid.length; i++) {
        const x0 = u.valToPos(d.x[i], 'x', true);
        const x1 = u.valToPos(d.x[i] + w, 'x', true);
        if (part === 'band') {
          const top = y(b.high[i]);
          ctx.fillRect(x0, top, Math.max(1, x1 - x0), Math.max(1, y(b.low[i]) - top));
        } else {
          const ym = Math.round(y(b.mid[i])) + 0.5;
          if (!pen) ctx.moveTo(x0, ym);
          else ctx.lineTo(x0, ym);
          ctx.lineTo(x1, ym);
          pen = true;
        }
      }
      if (part === 'line') ctx.stroke();
      ctx.restore();
      return;
    }
    if (part === 'band') {
      const top = y(b.high);
      ctx.fillRect(left, top, width, Math.max(1, y(b.low) - top));
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(left, Math.round(y(b.mid)) + 0.5);
    ctx.lineTo(left + width, Math.round(y(b.mid)) + 0.5);
    ctx.stroke();
    ctx.restore();
  }

  /** Vertical dashed lines + top diamond markers for deployments, config changes, and annotations. */
  private drawMarkers(u: uPlot): void {
    const list = this.markers();
    if (!list.length) return;
    const { left, top, width, height } = u.bbox;
    const right = left + width;
    const bottom = top + height;
    const dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
    const ctx = u.ctx;
    ctx.save();
    for (const m of list) {
      const px = u.valToPos(m.ts, 'x', true);
      if (px < left - 1 || px > right + 1) continue;
      const color = markerColor(m.kind);
      const x = Math.round(Math.min(right - 1, Math.max(left + 1, px))) + 0.5;
      ctx.strokeStyle = withAlpha(color, 0.72);
      ctx.lineWidth = Math.max(1, dpr);
      ctx.setLineDash([3 * dpr, 3 * dpr]);
      ctx.beginPath();
      ctx.moveTo(x, top + 6 * dpr);
      ctx.lineTo(x, bottom);
      ctx.stroke();

      // Top diamond badge
      const r = 4 * dpr;
      const cy = top + 5 * dpr;
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, cy - r);
      ctx.lineTo(x + r, cy);
      ctx.lineTo(x, cy + r);
      ctx.lineTo(x - r, cy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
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
      .filter((r) =>
        this.mode() === 'bar' ? r.v > 0 || d.series.length === 1 : !Number.isNaN(r.v),
      )
      .map(
        (r) =>
          `<div class="r"><span class="dot" style="background:${colorOf(r.s, r.k, d.series.length)}"></span>` +
          `<span${r.s.other ? '' : ' class="data"'}>${escapeHtml(r.s.label)}</span><span class="v">${numberFormat.format(r.v)}</span></div>`,
      );
    const sum = d.series.reduce((acc, s) => acc + (Number.isNaN(s.counts[i]) ? 0 : s.counts[i]), 0);
    const bucketEnd = start + d.bucketSeconds;
    const bucketMarkers = this.markers().filter((m) => m.ts >= start && m.ts < bucketEnd);
    const markerRows = bucketMarkers
      .slice(0, 4)
      .map(
        (m) =>
          `<div class="r sum"><span class="dot" style="background:${markerColor(m.kind)}"></span>` +
          `<span>${escapeHtml(m.title)}${m.version ? ` (${escapeHtml(m.version)})` : ''}</span>` +
          `<span class="v">${escapeHtml(m.kind)}</span></div>`,
      )
      .join('');
    tip.innerHTML =
      `<div class="t">${formatRange(start, bucketEnd)}</div>` +
      (rows.length ? rows.join('') : '<div class="r faint">Nothing here</div>') +
      (d.series.length > 1
        ? `<div class="r sum"><span>Total</span><span class="v">${numberFormat.format(sum)}</span></div>`
        : '') +
      (usualAt(this.usual(), i)
        ? `<div class="r sum faint"><span>Usually</span><span class="v">${usualText(usualAt(this.usual(), i)!)}</span></div>`
        : '') +
      markerRows;
    tip.classList.add('on');

    // Keep the tooltip inside the chart, on the side away from the cursor.
    const left = u.cursor.left + u.over.offsetLeft;
    const w = tip.offsetWidth;
    const x = left + 16 + w > u.over.offsetLeft + u.over.clientWidth ? left - 16 - w : left + 16;
    tip.style.transform = `translate(${Math.max(0, x)}px, ${(u.cursor.top ?? 0) + u.over.offsetTop - 12}px)`;
  }
}

/** Day buckets: one date under each bar (every few bars when they are narrow), not hour ticks. */
export function dayTicks(
  getData: () => Pick<ChartData, 'x' | 'bucketSeconds'>,
): Pick<uPlot.Axis, 'splits' | 'values'> {
  const fmt = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return {
    splits: (u) => {
      const d = getData();
      const dpr =
        typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
      const perLabel = 64; // pixels
      const step = Math.max(
        1,
        Math.ceil((perLabel * d.x.length) / Math.max(1, u.bbox.width / dpr)),
      );
      const out: number[] = [];
      for (let i = d.x.length - 1; i >= 0; i -= step) out.unshift(d.x[i] + d.bucketSeconds / 2);
      return out;
    },
    values: (_u, splits) => {
      const half = getData().bucketSeconds / 2;
      return splits.map((v) => fmt.format(new Date((v - half) * 1000)));
    },
  };
}

function markerColor(kind: string): string {
  switch (kind) {
    case 'deploy':
      return token('--accent') || token('--fg');
    case 'incident':
      return token('--danger') || token('--warn') || token('--fg');
    case 'config':
      return token('--warn') || token('--fg-2');
    default:
      return token('--fg-2') || token('--fg');
  }
}

function colorOf(s: ChartData['series'][number], i: number, count: number): string {
  if (s.color) return s.color;
  if (s.colorToken) return token(s.colorToken);
  return s.other ? otherColor() : seriesColor(i, count);
}

/** A hex color (#rgb or #rrggbb) with transparency; other colors are mixed with transparent. */
export function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  return `#${full}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;
}

function structureKey(d: ChartData, scale: 'linear' | 'log', style: TimeStyle): string {
  return (
    `${scale}|${style}|${d.bucketSeconds}|` +
    d.series.map((s, i) => `${s.label}:${colorOf(s, i, d.series.length)}`).join('|')
  );
}

function bucketWidthPx(u: uPlot, dataX: ArrayLike<number>, dpr: number): number {
  const step =
    dataX.length > 1
      ? Math.abs(u.valToPos(dataX[1], 'x', true) - u.valToPos(dataX[0], 'x', true))
      : u.bbox.width;
  return Math.max(dpr, Math.min(64 * dpr, Math.floor(step * 0.86) - dpr));
}

/** Stacked bars where every non-zero workflow is at least 4 CSS px tall so small series stay visible. */
function stackedBarPaths(getData: () => ChartData): uPlot.Series.PathBuilder {
  return (u, seriesIdx, idx0, idx1) => {
    const d = getData();
    const sIdx = seriesIdx - 1;
    const dataX = u.data[0];
    const dpr = devicePixelRatio || 1;
    const barW = bucketWidthPx(u, dataX, dpr);
    const minSegPx = 4 * dpr;
    const y0 = u.valToPos(0, 'y', true);
    const fill = new Path2D();
    const bucketCounts = new Array<number>(d.series.length);

    for (let i = idx0; i <= idx1; i++) {
      let total = 0;
      for (let s = 0; s < d.series.length; s++) {
        const v = d.series[s].counts[i] ?? 0;
        bucketCounts[s] = v;
        total += v;
      }
      if (total <= 0 || bucketCounts[sIdx] <= 0) continue;

      const barHeight = y0 - u.valToPos(total, 'y', true);
      const segs = stackedSegments(bucketCounts, barHeight, minSegPx);
      const seg = segs.find((x) => x.seriesIndex === sIdx);
      if (!seg) continue;

      const cx = u.valToPos(dataX[i], 'x', true);
      const xLeft = Math.round(cx - barW / 2);
      const yTop = Math.round(y0 - seg.bottom - seg.height);
      const yBot = Math.round(y0 - seg.bottom);
      fill.rect(xLeft, yTop, Math.max(1, Math.round(barW)), Math.max(1, yBot - yTop));
    }
    return { fill };
  };
}

/** Side-by-side grouped bars for log scale so orders-of-magnitude differences compare directly. */
function groupedBarPaths(getData: () => ChartData): uPlot.Series.PathBuilder {
  return (u, seriesIdx, idx0, idx1) => {
    const d = getData();
    const sIdx = seriesIdx - 1;
    const dataX = u.data[0];
    const dpr = devicePixelRatio || 1;
    const groupW = Math.max(d.series.length * dpr, bucketWidthPx(u, dataX, dpr));
    const slot = groupedBarSlot(sIdx, d.series.length, groupW, dpr);
    const minBarPx = 3 * dpr;
    const yBot = u.bbox.top + u.bbox.height;
    const counts = d.series[sIdx].counts;
    const fill = new Path2D();

    for (let i = idx0; i <= idx1; i++) {
      const v = counts[i] ?? 0;
      if (v <= 0) continue;
      const cx = u.valToPos(dataX[i], 'x', true);
      const yTop = u.valToPos(v, 'y', true);
      const h = Math.max(minBarPx, yBot - yTop);
      fill.rect(
        Math.round(cx + slot.offsetLeft),
        Math.round(yBot - h),
        Math.max(1, Math.round(slot.width)),
        Math.max(1, Math.round(h)),
      );
    }
    return { fill };
  };
}

function isUsualSeries(b: UsualBand | UsualSeries): b is UsualSeries {
  return b.mid instanceof Float64Array;
}

/** The highest edge of the band, to leave room for it. */
function usualTop(b: UsualBand | UsualSeries | null): number {
  if (!b) return 0;
  return isUsualSeries(b) ? b.high.reduce((m, v) => Math.max(m, v), 0) : b.high;
}

/** The band at bucket `i`: the one band, or that bucket's own. */
function usualAt(b: UsualBand | UsualSeries | null, i: number): UsualBand | null {
  if (!b) return null;
  if (!isUsualSeries(b)) return b;
  return i < b.mid.length ? { low: b.low[i], mid: b.mid[i], high: b.high[i] } : null;
}

/** "172,000 (150,000–190,000)": the median, and the middle half. */
function usualText(b: UsualBand): string {
  const f = (v: number) => numberFormat.format(Math.round(v));
  return b.low === b.high ? f(b.mid) : `${f(b.mid)} (${f(b.low)}–${f(b.high)})`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
