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
import { Series } from '../core/data';
import { ThemeService, token } from '../core/theme';
import { compact, formatRange } from './format';
import { TimeRange } from './time-chart';

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

/**
 * A numeric value over time: the average as a line, inside a band from the minimum to the maximum
 * of each bucket. With about one bucket per pixel the band shows every spike that a line through
 * all the rows would show. Empty buckets leave a gap. Click and drag work like the bar chart.
 */
@Component({
  selector: 'app-value-chart',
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
  `,
})
export class ValueChart {
  readonly data = input.required<Series>();
  readonly label = input('Value');
  readonly height = input(220);
  readonly bucketClick = output<TimeRange>();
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
    effect(() => {
      const d = this.data();
      if (this.ready)
        untracked(() => (this.plot ? this.plot.setData(this.aligned(d)) : this.build()));
    });
    effect(() => {
      this.theme.revision();
      if (this.ready) untracked(() => this.build());
    });
    this.destroyRef.onDestroy(() => this.plot?.destroy());
  }

  private width(): number {
    return Math.max(200, this.plotEl().nativeElement.clientWidth);
  }

  private aligned(d: Series): uPlot.AlignedData {
    const half = d.bucketSeconds / 2;
    const x = Float64Array.from(d.x, (v) => v + half);
    return [x, d.max, d.min, d.avg] as unknown as uPlot.AlignedData;
  }

  private build(): void {
    this.plot?.destroy();
    const d = this.data();
    const fg = token('--fg');
    const accent = token('--s1');
    const axis: uPlot.Axis = {
      stroke: token('--fg-3'),
      font: `11px ${token('--ub-mono') || 'monospace'}`,
      grid: { stroke: token('--line'), width: 1 },
      ticks: { show: false },
      gap: 6,
    };
    const opts: uPlot.Options = {
      tzDate: (ts) => uPlot.tzDate(new Date(ts * 1000), 'Etc/UTC'),
      width: this.width(),
      height: this.height(),
      padding: [12, 8, 0, 0],
      legend: { show: false },
      cursor: { drag: { x: true, y: false, setScale: false }, points: { show: false }, y: false },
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
          range: (_u, min, max) => {
            const pad = (max - min) * 0.08 || Math.abs(max) * 0.1 || 1;
            return [min >= 0 && min - pad < 0 ? 0 : min - pad, max + pad];
          },
        },
      },
      axes: [
        { ...axis, space: 64, grid: { show: false } },
        { ...axis, size: 56, values: (_u, vals) => vals.map((v) => compact(v)) },
      ],
      series: [
        {},
        { label: 'Max', stroke: 'transparent', width: 0, points: { show: false } },
        { label: 'Min', stroke: 'transparent', width: 0, points: { show: false } },
        { label: 'Average', stroke: fg, width: 1.5, points: { show: false } },
      ],
      bands: [{ series: [1, 2], fill: `color-mix(in srgb, ${accent} 22%, transparent)` }],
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
              if (Math.abs(e.clientX - this.downX) > 3) return;
              const i = u.posToIdx(e.clientX - u.over.getBoundingClientRect().left);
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
    this.plot = new uPlot(opts, this.aligned(d), this.plotEl().nativeElement);
  }

  private tooltip(u: uPlot): void {
    const tip = this.tipEl().nativeElement;
    const i = u.cursor.idx;
    const d = this.data();
    if (i == null || u.cursor.left == null || u.cursor.left < 0) {
      tip.classList.remove('on');
      return;
    }
    const f = (v: number | null) => (v === null ? '—' : numberFormat.format(v));
    tip.innerHTML =
      `<div class="t">${formatRange(d.x[i], d.x[i] + d.bucketSeconds)}</div>` +
      (d.counts[i] > 0
        ? `<div class="r"><span>Average</span><span class="v">${f(d.avg[i])}</span></div>` +
          `<div class="r"><span>Min – max</span><span class="v">${f(d.min[i])} – ${f(d.max[i])}</span></div>` +
          `<div class="r sum"><span>Rows</span><span class="v">${numberFormat.format(d.counts[i])}</span></div>`
        : '<div class="r faint">No values</div>');
    tip.classList.add('on');
    const left = u.cursor.left + u.over.offsetLeft;
    const w = tip.offsetWidth;
    const x = left + 16 + w > u.over.offsetLeft + u.over.clientWidth ? left - 16 - w : left + 16;
    tip.style.transform = `translate(${Math.max(0, x)}px, ${(u.cursor.top ?? 0) + u.over.offsetTop - 12}px)`;
  }
}
