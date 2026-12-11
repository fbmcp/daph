// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The charts that are not drawn by uPlot: pie and donut, histogram, heatmap and table. They are plain SVG and HTML,
// fill the box they are given, and use the theme's tokens, so they follow light and dark mode on their own.

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { compact } from './format';
import { Tip } from '../ui/tip';
import { Bin, pieArcs } from './shapes';
import { ChartData } from './time-chart';

const numbers = new Intl.NumberFormat();

/** One slice of a pie: a label, its value and its CSS color. */
export interface Slice {
  label: string;
  value: number;
  color: string;
}

/** Each value's share of the whole, as a pie or (with a hole) a donut, with a legend. */
@Component({
  selector: 'app-pie-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tip],
  template: `
    <svg viewBox="0 0 100 100" role="img" [attr.aria-label]="label()">
      @for (a of arcs(); track $index) {
        @if (a.d) {
          <path
            [attr.d]="a.d"
            [attr.fill]="slices()[$index].color"
            [appTip]="
              slices()[$index].label +
              '\\n' +
              fmt(slices()[$index].value) +
              ' (' +
              pct(a.share) +
              ')'
            "
          ></path>
        }
      }
      @if (donut()) {
        <text x="50" y="49" class="sum">{{ short(total()) }}</text>
        <text x="50" y="60" class="cap">total</text>
      }
    </svg>
    <ul>
      @for (s of slices(); track s.label; let i = $index) {
        <li>
          <i [style.background]="s.color"></i><span class="name">{{ s.label }}</span>
          <span class="v">{{ fmt(s.value) }}</span><span class="p">{{ pct(arcs()[i].share) }}</span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      flex: 1;
      min-height: 0;
      display: flex;
      align-items: center;
      gap: 16px;
    }
    svg {
      height: 100%;
      max-height: 240px;
      min-height: 100px;
      aspect-ratio: 1;
      flex: none;
    }
    path {
      stroke: var(--surface);
      stroke-width: 0.6;
    }
    path:hover {
      opacity: 0.85;
    }
    .sum {
      font: 600 13px var(--ub-mono, monospace);
      fill: var(--fg);
      text-anchor: middle;
    }
    .cap {
      font-size: 6px;
      fill: var(--fg-3);
      text-anchor: middle;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      min-width: 0;
      flex: 1;
      max-height: 100%;
      overflow-y: auto;
      font-size: var(--fs-sm);
    }
    li {
      display: grid;
      grid-template-columns: 10px minmax(0, 1fr) auto 44px;
      align-items: center;
      gap: 8px;
      padding: 3px 0;
    }
    i {
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .v,
    .p {
      font-family: var(--ub-mono, monospace);
      text-align: right;
    }
    .p {
      color: var(--fg-3);
    }
  `,
})
export class PieChart {
  readonly slices = input.required<Slice[]>();
  readonly donut = input(false);

  protected readonly arcs = computed(() =>
    pieArcs(
      this.slices().map((s) => s.value),
      this.donut() ? 30 : 0,
    ),
  );
  protected readonly total = computed(() => this.slices().reduce((a, s) => a + s.value, 0));
  protected readonly label = computed(() =>
    this.slices()
      .map((s) => `${s.label} ${numbers.format(s.value)}`)
      .join(', '),
  );
  protected readonly fmt = (v: number) => numbers.format(v);
  protected readonly short = compact;
  protected pct(share: number): string {
    return share > 0 && share < 0.001 ? '<0.1%' : `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
  }
}

/** How values spread: one bar per value band, as tall as the number of values in it. */
@Component({
  selector: 'app-histogram-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tip],
  template: `
    <div class="bars" role="img" [attr.aria-label]="'Histogram of ' + unit()">
      @for (b of bins(); track b.from) {
        <div class="col" [appTip]="band(b) + '\\n' + fmt(b.count) + ' ' + unit()">
          <span class="n">{{ b.count || '' }}</span>
          <i [style.height.%]="(100 * b.count) / most()"></i>
        </div>
      }
    </div>
    <div class="axis">
      @for (b of bins(); track b.from) {
        <span>{{ short(b.from) }}</span>
      }
    </div>
    <div class="cap">{{ unit() }} per band of {{ what() }}</div>
  `,
  styles: `
    :host {
      flex: 1;
      min-height: 120px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .bars,
    .axis {
      display: flex;
      gap: 3px;
    }
    .bars {
      flex: 1;
      min-height: 60px;
      align-items: stretch;
      border-bottom: 1px solid var(--line-strong);
    }
    .col {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      align-items: center;
      min-width: 0;
    }
    .col i {
      width: 100%;
      min-height: 1px;
      border-radius: 3px 3px 0 0;
      background: var(--s2, var(--fg));
    }
    .col:hover i {
      background: var(--fg);
    }
    .n,
    .axis span {
      font: 10.5px var(--ub-mono, monospace);
      color: var(--fg-3);
    }
    .axis span {
      flex: 1;
      min-width: 0;
      text-align: left;
      overflow: hidden;
    }
    .cap {
      font-size: var(--fs-xs);
      color: var(--fg-3);
    }
  `,
})
export class HistogramChart {
  readonly bins = input.required<Bin[]>();
  /** What is counted, plural: "days", "terminals". */
  readonly unit = input('values');
  /** What the bands are of: "matches", "avg latency". */
  readonly what = input('value');

  protected readonly most = computed(() => Math.max(1, ...this.bins().map((b) => b.count)));
  protected readonly fmt = (v: number) => numbers.format(v);
  protected readonly short = compact;
  protected band(b: Bin): string {
    return b.from === b.to
      ? numbers.format(b.from)
      : `${numbers.format(b.from)}–${numbers.format(b.to)}`;
  }
}

/** Series by time as a grid of cells, darker where the value is higher. */
@Component({
  selector: 'app-heatmap-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tip],
  template: `
    <div
      class="grid"
      [style.grid-template-columns]="
        'minmax(48px, max-content) repeat(' + cols() + ', minmax(0, 1fr))'
      "
    >
      @for (s of data().series; track s.label; let r = $index) {
        <span class="row mono" [title]="s.label">{{ s.label }}</span>
        @for (v of s.counts; track $index; let c = $index) {
          <i
            [style.background]="shade(v)"
            [appTip]="s.label + '\\n' + when(c) + ': ' + (isNaN(v) ? 'no value' : fmt(v))"
          ></i>
        }
      }
      <span></span>
      @for (c of ticks(); track c.i) {
        <span class="tick" [style.grid-column]="c.i + 2 + ' / span ' + c.span">{{ c.label }}</span>
      }
    </div>
    <div class="scale">
      <span>{{ short(min()) }}</span><i></i><span>{{ short(max()) }}</span>
    </div>
  `,
  styles: `
    :host {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .grid {
      flex: 1;
      display: grid;
      gap: 2px;
      grid-auto-rows: minmax(12px, 1fr);
      overflow-y: auto;
    }
    .grid i {
      border-radius: 2px;
      min-height: 12px;
    }
    .grid i:hover {
      outline: 1.5px solid var(--fg);
    }
    .row,
    .tick,
    .scale span {
      font-size: var(--fs-2xs);
      color: var(--fg-3);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row {
      color: var(--fg-2);
      align-self: center;
      padding-right: 6px;
    }
    .scale {
      display: flex;
      align-items: center;
      gap: 6px;
      align-self: flex-end;
    }
    .scale i {
      width: 72px;
      height: 6px;
      border-radius: 3px;
      background: linear-gradient(
        90deg,
        color-mix(in srgb, var(--fg) 6%, var(--surface)),
        var(--fg)
      );
    }
  `,
})
export class HeatmapChart {
  readonly data = input.required<ChartData>();

  protected readonly isNaN = Number.isNaN;
  protected readonly cols = computed(() => this.data().x.length);
  private readonly values = computed(() =>
    this.data().series.flatMap((s) => Array.from(s.counts).filter((v) => Number.isFinite(v))),
  );
  protected readonly min = computed(() => Math.min(0, ...this.values()));
  protected readonly max = computed(() => Math.max(1, ...this.values()));
  /** About 4 dates under the grid. */
  protected readonly ticks = computed(() => {
    const n = this.cols();
    const step = Math.max(1, Math.ceil(n / 4));
    const out: { i: number; span: number; label: string }[] = [];
    for (let i = 0; i < n; i += step)
      out.push({ i, span: Math.min(step, n - i), label: this.when(i) });
    return out;
  });
  protected readonly fmt = (v: number) => numbers.format(v);
  protected readonly short = compact;

  protected shade(v: number): string {
    if (!Number.isFinite(v)) return 'transparent';
    const t = (v - this.min()) / Math.max(1e-9, this.max() - this.min());
    return `color-mix(in srgb, var(--fg) ${Math.round(6 + 94 * t)}%, var(--surface))`;
  }

  protected when(i: number): string {
    const d = this.data();
    const date = new Date(d.x[i] * 1000);
    return d.bucketSeconds >= 86_400
      ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
      : date.toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'UTC',
        });
  }
}

/** The numbers as a table: the first column is the label, the others are right-aligned numbers. */
@Component({
  selector: 'app-data-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table>
      <thead>
        <tr>
          @for (h of head(); track $index) {
            <th>{{ h }}</th>
          }
        </tr>
      </thead>
      <tbody>
        @for (r of rows(); track $index) {
          <tr>
            @for (c of r; track $index) {
              <td>{{ c }}</td>
            }
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    :host {
      flex: 1;
      min-height: 0;
      overflow: auto;
      max-height: 100%;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--fs-sm);
    }
    th {
      position: sticky;
      top: 0;
      background: var(--surface);
      font-weight: var(--fw-medium);
      color: var(--fg-3);
      text-align: right;
      padding: 4px 8px;
      border-bottom: 1px solid var(--line);
      white-space: nowrap;
    }
    td {
      padding: 4px 8px;
      text-align: right;
      font-family: var(--ub-mono, monospace);
      border-bottom: 1px solid var(--line);
      white-space: nowrap;
    }
    th:first-child,
    td:first-child {
      text-align: left;
      position: sticky;
      left: 0;
      background: var(--surface);
    }
    tr:hover td {
      background: var(--hover);
    }
  `,
})
export class DataTable {
  readonly head = input.required<string[]>();
  readonly rows = input.required<string[][]>();
}
