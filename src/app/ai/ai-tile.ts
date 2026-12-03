// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output, resource } from '@angular/core';
import { DashboardTile } from '../api/generated/models';
import { seriesVar } from '../charts/palette';
import { TimeChart } from '../charts/time-chart';
import { DataService } from '../core/data';
import { describeSpec, percentChange, signed } from './tile-data';
import { TileLoader } from './tile-loader';

/** One AI tile: reads its spec's data from fbmcp-c and draws it. Used on the dashboard and in answers. */
@Component({
  selector: 'app-ai-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TimeChart],
  template: `
    <div class="head">
      <div class="titles">
        <h3 [title]="about()">{{ tile().spec.title }}</h3>
        <span class="faint sub">{{ subtitle() }}</span>
      </div>
      @if (editable()) {
        <div class="tools">
          <button class="btn ghost small" title="Move earlier" aria-label="Move earlier" (click)="move.emit(-1)">←</button>
          <button class="btn ghost small" title="Move later" aria-label="Move later" (click)="move.emit(1)">→</button>
          <button class="btn ghost small" [title]="'Width ' + width() + ' of 3'" aria-label="Change width" (click)="resize.emit((width() % 3) + 1)">
            ⇔
          </button>
          <button class="btn ghost small" title="Remove from the dashboard" aria-label="Remove" (click)="remove.emit()">×</button>
        </div>
      }
    </div>

    @if (view.isLoading() && !view.hasValue()) {
      <div class="skeleton body-skel"></div>
    } @else if (view.error()) {
      <p class="muted err">Could not read this tile's data.</p>
    } @else if (view.value(); as v) {
      @switch (v.kind) {
        @case ('total') {
          <div class="total">
            <span class="big">{{ v.total.total.toLocaleString() }}</span>
            @if (change(); as c) {
              <span class="chip" [class.up]="c.startsWith('+')" [class.down]="c.startsWith('−')">{{ c }}</span>
            }
          </div>
          @if (v.total.previous !== null) {
            <span class="faint small">{{ v.total.previous.toLocaleString() }} the period before</span>
          }
          @if (spark(); as s) {
            <svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
              <path [attr.d]="s" />
            </svg>
          }
        }
        @case ('chart') {
          @if (v.chart.series.length === 0) {
            <p class="muted">No matches in this period.</p>
          } @else {
            <app-time-chart [data]="v.chart" [height]="height()" />
            @if (v.chart.series.length > 1) {
              <div class="legend">
                @for (s of v.chart.series; track s.label; let i = $index) {
                  <span><i class="dot" [style.background]="s.other ? 'var(--s-other)' : seriesVar(i, v.chart.series.length)"></i>{{ s.label }}</span>
                }
              </div>
            }
          }
        }
        @case ('rank') {
          @if (v.rows.length === 0) {
            <p class="muted">No matches in this period.</p>
          } @else {
            <ol class="rank-list">
              @for (r of v.rows; track r.name) {
                <li>
                  <span class="name mono">{{ r.name }}</span>
                  <span class="bar"><i [style.width.%]="(100 * r.value) / v.rows[0].value"></i></span>
                  <span class="num">{{ r.value.toLocaleString() }}</span>
                  @if (r.delta !== null) {
                    <span class="delta" [class.up]="r.delta > 0" [class.down]="r.delta < 0">{{ signed(r.delta) }}</span>
                  }
                </li>
              }
            </ol>
          }
        }
        @case ('line') {
          @if (line(); as l) {
            <svg class="line" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
              <path [attr.d]="l.path" />
            </svg>
            <span class="faint small">{{ v.agg }} from {{ l.min.toLocaleString() }} to {{ l.max.toLocaleString() }}</span>
          } @else {
            <p class="muted">No values in this period.</p>
          }
        }
      }
    }
    @if (tile().spec.note) {
      <p class="note muted">{{ tile().spec.note }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
      padding: 16px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
    }
    .head {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }
    .titles {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    h3 {
      margin: 0;
      font-size: 14px;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sub,
    .small {
      font-size: 12px;
    }
    .tools {
      display: flex;
      gap: 2px;
      opacity: 0;
      transition: opacity var(--t-fast) var(--ease);
    }
    :host:hover .tools,
    :host:focus-within .tools {
      opacity: 1;
    }
    .tools .btn {
      min-width: 26px;
      padding: 0 6px;
    }
    .body-skel {
      height: 120px;
    }
    .total {
      display: flex;
      align-items: baseline;
      gap: 10px;
    }
    .big {
      font-size: 34px;
      font-weight: 500;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    .chip {
      font-size: 12px;
      padding: 1px 8px;
      border-radius: 999px;
      background: var(--hover);
      color: var(--fg-2);
    }
    .chip.up,
    .delta.up {
      color: var(--danger);
    }
    .chip.down,
    .delta.down {
      color: var(--ok);
    }
    .spark,
    .line {
      width: 100%;
      height: 44px;
    }
    .line {
      height: 120px;
    }
    .spark path,
    .line path {
      fill: none;
      stroke: var(--fg);
      stroke-width: 1.5;
      vector-effect: non-scaling-stroke;
    }
    .rank-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .rank-list li {
      display: grid;
      grid-template-columns: minmax(64px, 30%) 1fr auto auto;
      align-items: center;
      gap: 10px;
      font-size: 13px;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bar {
      height: 6px;
      border-radius: 3px;
      background: var(--hover);
      overflow: hidden;
    }
    .bar i {
      display: block;
      height: 100%;
      background: var(--fg);
      border-radius: 3px;
    }
    .num,
    .delta {
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
    .delta {
      min-width: 48px;
      font-size: 12px;
      color: var(--fg-3);
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      font-size: 12px;
      color: var(--fg-2);
    }
    .legend span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .note {
      margin: 0;
      font-size: 12px;
    }
    .err {
      margin: 0;
    }
  `,
})
export class AiTile {
  readonly tile = input.required<DashboardTile>();
  /** Shows move, resize and remove (on the dashboard; not in answers). */
  readonly editable = input(false);
  readonly height = input(180);
  readonly remove = output<void>();
  readonly move = output<-1 | 1>();
  readonly resize = output<number>();

  private readonly loader = inject(TileLoader);
  private readonly data = inject(DataService);

  protected readonly view = resource({
    // New data from fbmcp-c's live stream bumps the version, and the tile reads again.
    params: () => ({ spec: this.tile().spec, v: this.data.version() }),
    loader: ({ params }) => this.loader.load(params.spec),
  });

  protected readonly width = computed(() => Number(this.tile().width));
  protected readonly about = computed(() => describeSpec(this.tile().spec));
  protected readonly subtitle = computed(() => {
    const v = this.view.value();
    const parts = [v?.range.label ?? ''];
    const s = this.tile().spec;
    if (s.workflow) parts.push(s.workflow);
    if (s.terminal) parts.push(s.terminal);
    if (s.compare) parts.push('vs the period before');
    return parts.filter(Boolean).join(' · ');
  });

  protected readonly change = computed(() => {
    const v = this.view.value();
    return v?.kind === 'total' && v.total.previous !== null
      ? percentChange(v.total.total, v.total.previous)
      : null;
  });

  protected readonly spark = computed(() => {
    const v = this.view.value();
    if (v?.kind !== 'total' || v.total.days.length < 2) return null;
    return path(v.total.days.map((d, i) => ({ x: i, y: d.value })), 28);
  });

  protected readonly line = computed(() => {
    const v = this.view.value();
    if (v?.kind !== 'line' || v.points.length < 2) return null;
    const ys = v.points.map((p) => p.y);
    return { path: path(v.points, 40), min: Math.min(...ys), max: Math.max(...ys) };
  });

  protected readonly signed = signed;
  protected readonly seriesVar = seriesVar;
}

/** An SVG path through the points, scaled into a 100-wide box of the given height. */
function path(points: { x: number; y: number }[], height: number): string {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const sx = (x: number) => (x1 === x0 ? 50 : ((x - x0) / (x1 - x0)) * 100);
  const sy = (y: number) => (y1 === y0 ? height / 2 : height - 2 - ((y - y0) / (y1 - y0)) * (height - 4));
  return points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(2)},${sy(p.y).toFixed(2)}`).join('');
}
