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
import { axisDuration, DurationData, formatDuration } from '../graphs/rules';
import { formatRange } from './format';
import { dayTicks, TimeRange, withAlpha } from './time-chart';

const numberFormat = new Intl.NumberFormat();

/** The lines of the chart, top to bottom in the tooltip. */
const LINES = [
  { key: 'p99', label: 'p99', token: '--danger', dash: [4, 3] },
  { key: 'p95', label: 'p95', token: '--s5', dash: undefined },
  { key: 'p50', label: 'p50', token: '--fg', dash: undefined },
  { key: 'avg', label: 'avg', token: '--fg-3', dash: [2, 3] },
] as const;

/**
 * Rule durations over time (docs/features/rules.md): a band from the fastest to the slowest instance of each
 * bucket, and lines for p99, p95, p50 and the average. Drawn by uPlot like `TimeChart`, with the same
 * interactions: click a bucket to drill into it, drag across the chart to zoom into a range.
 */
@Component({
  selector: 'app-duration-chart',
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
export class DurationChart {
  readonly data = input.required<DurationData>();
  readonly height = input(220);
  /** `lines`: percentile lines + min–max band; `bars`: vertical bars for one duration metric per bucket. */
  readonly mode = input<'lines' | 'bars'>('lines');
  /** Active metric when `mode` is `bars`. */
  readonly metric = input<'avg' | 'p95' | 'max'>('p95');
  /** `p95`: only the p95 line (the default view); `all`: the min–max band and every line. */
  readonly lines = input<'p95' | 'all'>('all');
  /** Clicked bucket: [start, start + bucketSeconds). */
  readonly bucketClick = output<TimeRange>();
  /** Dragged range. */
  readonly rangeSelect = output<TimeRange>();

  private readonly plotEl = viewChild.required<ElementRef<HTMLDivElement>>('plot');
  private readonly tipEl = viewChild.required<ElementRef<HTMLDivElement>>('tip');
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private plot?: uPlot;
  private builtWidth = 0;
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

    // New data: swap it in, rebuilding only when the bucket width changes (the x axis differs for days).
    effect(() => {
      const d = this.data();
      if (!this.ready) return;
      untracked(() => {
        if (this.plot && this.builtWidth === d.bucketSeconds) {
          this.plot.setData(this.mode() === 'bars' ? alignedBar(d, this.metric()) : aligned(d));
        } else {
          this.build();
        }
      });
    });

    effect(() => {
      const height = this.height();
      if (this.ready) untracked(() => this.plot?.setSize({ width: this.width(), height }));
    });

    // Colors come from CSS tokens, so a theme change redraws the chart; so do mode/metric/lines changes.
    effect(() => {
      this.theme.revision();
      this.mode();
      this.metric();
      this.lines();
      if (this.ready) untracked(() => this.build());
    });

    this.destroyRef.onDestroy(() => this.plot?.destroy());
  }

  private width(): number {
    return Math.max(200, this.plotEl().nativeElement.clientWidth);
  }

  private build(): void {
    this.plot?.destroy();
    const d = this.data();
    const isBars = this.mode() === 'bars';
    const metric = this.metric();
    const all = this.lines() === 'all';
    this.builtWidth = d.bucketSeconds;
    const fg3 = token('--fg-3');
    const line = token('--line');
    const font = `11px ${token('--ub-mono') || 'monospace'}`;
    const band = withAlpha(token('--s1'), 0.16);
    const barColor = token('--s1');
    const barFill = withAlpha(barColor, 0.85);
    const axis: uPlot.Axis = {
      stroke: fg3,
      font,
      grid: { stroke: line, width: 1 },
      ticks: { show: false },
      gap: 6,
    };
    const edge = (label: string): uPlot.Series => ({
      label,
      stroke: 'transparent',
      width: 0,
      points: { show: false },
      spanGaps: false,
    });

    const opts: uPlot.Options = {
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
          range: (_u, min, max) => {
            const half = this.data().bucketSeconds / 2;
            return [min - half, max + half];
          },
        },
        y: {
          range: () => [
            0,
            isBars ? yTopBar(this.data(), this.metric()) : yTop(this.data(), all),
          ],
        },
      },
      axes: [
        d.bucketSeconds >= 86400
          ? { ...axis, grid: { show: false }, ...dayTicks(() => this.data()) }
          : { ...axis, space: 64, grid: { show: false } },
        {
          ...axis,
          size: 56,
          incrs: DURATION_STEPS,
          values: (_u, vals) => vals.map((v) => axisDuration(v)),
        },
      ],
      series: isBars
        ? [
            {},
            {
              label: metric,
              stroke: barColor,
              fill: barFill,
              width: 1,
              paths: uPlot.paths.bars!({ size: [0.68, 28], align: 0 }),
              points: { show: false },
            },
          ]
        : [
            {},
            { ...edge('max'), show: all },
            { ...edge('min'), show: all },
            ...LINES.map((l) => ({
              label: l.label,
              stroke: token(l.token),
              width: l.key === 'p50' ? 2 : 1.5,
              dash: l.dash ? [...l.dash] : undefined,
              paths: uPlot.paths.linear!(),
              points: { show: d.x.length <= 2, size: 6 },
              spanGaps: false,
              show: all || l.key === 'p95',
            })),
          ],
      bands: !isBars && all ? [{ series: [1, 2], fill: band }] : [],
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
    this.plot = new uPlot(
      opts,
      isBars ? alignedBar(d, metric) : aligned(d),
      this.plotEl().nativeElement,
    );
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
    const row = (label: string, v: string, color?: string) =>
      `<div class="r">${color ? `<span class="dot" style="background:${color}"></span>` : '<span></span>'}` +
      `<span>${label}</span><span class="v">${v}</span></div>`;
    const body =
      d.count[i] > 0
        ? [
            row('max', formatDuration(d.max[i])),
            ...LINES.map((l) => row(l.label, formatDuration(d[l.key][i]), token(l.token))),
            row('min', formatDuration(d.min[i])),
            `<div class="r sum"><span>Timed instances</span><span class="v">${numberFormat.format(d.count[i])}</span></div>`,
          ].join('')
        : '<div class="r faint">No timed instance</div>';
    tip.innerHTML = `<div class="t">${formatRange(start, start + d.bucketSeconds)}</div>` + body;
    tip.classList.add('on');

    const left = u.cursor.left + u.over.offsetLeft;
    const w = tip.offsetWidth;
    const x = left + 16 + w > u.over.offsetLeft + u.over.clientWidth ? left - 16 - w : left + 16;
    tip.style.transform = `translate(${Math.max(0, x)}px, ${(u.cursor.top ?? 0) + u.over.offsetTop - 12}px)`;
  }
}

/** Round duration steps for the y axis, in ms: 1 ms to 1 day. */
const DURATION_STEPS = [
  1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000,
  300_000, 600_000, 900_000, 1_800_000, 3_600_000, 7_200_000, 14_400_000, 21_600_000, 43_200_000,
  86_400_000,
];

/**
 * The top of the y axis: the highest p99 (the maximum when there is no p99), or the highest p95 when only p95 is
 * drawn, with some room above it.
 */
function yTop(d: DurationData, all = true): number {
  let top = 0;
  const line = all ? d.p99 : d.p95;
  for (let i = 0; i < d.x.length; i++) {
    const v = Number.isNaN(line[i]) ? (all ? d.max[i] : 0) : line[i];
    if (v > top) top = v;
  }
  return top > 0 ? top * 1.25 : 1000;
}

function yTopBar(d: DurationData, metric: 'avg' | 'p95' | 'max'): number {
  let top = 0;
  const arr = d[metric];
  for (let i = 0; i < d.x.length; i++) {
    const v = arr[i];
    if (!Number.isNaN(v) && v > top) top = v;
  }
  return top > 0 ? top * 1.15 : 1000;
}

/** uPlot's aligned data: x at the middle of each bucket; max, min, then the lines; NaN as a gap. */
function aligned(d: DurationData): uPlot.AlignedData {
  const half = d.bucketSeconds / 2;
  const x = Float64Array.from(d.x, (v) => v + half);
  const ys = [d.max, d.min, ...LINES.map((l) => d[l.key])].map((a) =>
    Array.from(a, (v) => (Number.isNaN(v) ? null : v)),
  );
  return [x, ...ys] as unknown as uPlot.AlignedData;
}

function alignedBar(d: DurationData, metric: 'avg' | 'p95' | 'max'): uPlot.AlignedData {
  const half = d.bucketSeconds / 2;
  const x = Float64Array.from(d.x, (v) => v + half);
  const y = Array.from(d[metric], (v) => (Number.isNaN(v) ? null : v));
  return [x, y] as unknown as uPlot.AlignedData;
}
