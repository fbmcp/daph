// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TimeRange } from '../charts/time-chart';
import { Comparison } from '../overview/attention';
import { HeatCell, HeatRow } from './heatmap';
import { Tip } from '../ui/tip';
import { DAY } from './view';

const numberFormat = new Intl.NumberFormat();

/**
 * Explore with all workflows: one thin row per workflow, one cell per bucket, each cell against that workflow's own
 * usual. It scales to hundreds of workflows: a search box, and the most unusual rows first.
 * Click a name for that workflow; click a cell for that workflow at that time.
 */
@Component({
  selector: 'app-workflow-heatmap',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tip],
  template: `
    @if (searchable() && rows().length > SEARCH_FROM) {
      <div class="find">
        <input
          class="input small"
          type="search"
          placeholder="Find a workflow…"
          aria-label="Find a workflow"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
      </div>
    }
    <div class="heat" role="table" aria-label="Events per workflow over time">
      <div class="row axis" role="row" aria-hidden="true">
        <span></span>
        <span class="ticks faint">
          @for (t of ticks(); track $index) {
            <span>{{ t }}</span>
          }
        </span>
        <span class="faint num">events</span>
        <span class="faint cmp">× before</span>
      </div>
      @for (r of shown(); track r.label) {
        <div class="row" role="row" [class.unusual]="r.score > 0">
          <button
            class="name mono"
            role="rowheader"
            [title]="'Show only ' + r.label"
            (click)="pick.emit(r.label)"
          >
            {{ r.label }}
          </button>
          <span
            class="strip"
            role="cell"
            [style.grid-template-columns]="'repeat(' + r.cells.length + ', minmax(0, 1fr))'"
            (click)="clickStrip(r, $event)"
          >
            @for (c of r.cells; track $index) {
              <span
                class="cell"
                [attr.data-i]="$index"
                [class.none]="c.level === 'none'"
                [style.background]="fill(c)"
                [appTip]="cellTitle(r, c)"
              ></span>
            }
          </span>
          <span class="num mono" role="cell">{{ fmt(r.total) }}</span>
          <span class="cmp" role="cell">
            @if (changes().get(r.label); as c) {
              <span
                class="change"
                [class.up]="c.tone === 'up'"
                [class.down]="c.tone === 'down'"
                [title]="c.title.replace('usually', 'before:')"
                >{{ c.label }}</span
              >
            }
          </span>
        </div>
      } @empty {
        <p class="faint none-found">No workflow matches “{{ query() }}”.</p>
      }
    </div>
    <p class="key faint">
      <span><i class="swatch usual"></i>as usual for that workflow, darker is more</span>
      <span
        ><i class="swatch high"></i>twice
        {{ dayBefore() ? 'the same time the day before' : 'its usual' }} or more</span
      >
      <span><i class="swatch empty"></i>no events</span>
    </p>
  `,
  styles: `
    :host {
      display: block;
    }
    .find {
      margin-bottom: 10px;
    }
    .find input {
      width: 220px;
    }
    .row {
      display: grid;
      grid-template-columns: minmax(120px, 200px) minmax(0, 1fr) 96px 64px;
      align-items: center;
      gap: 12px;
      min-height: 26px;
    }
    .axis {
      min-height: 18px;
      font-size: var(--fs-2xs);
    }
    .ticks {
      display: flex;
      justify-content: space-between;
    }
    .name {
      overflow: hidden;
      padding: 0;
      border: 0;
      background: none;
      color: var(--fg-2);
      font-size: var(--fs-sm);
      text-align: left;
      text-overflow: ellipsis;
      white-space: nowrap;
      cursor: pointer;
    }
    .name:hover,
    .unusual .name {
      color: var(--fg);
    }
    .strip {
      display: grid;
      gap: 2px;
      height: 18px;
      cursor: pointer;
    }
    .cell {
      border-radius: 2px;
    }
    .cell.none {
      background: color-mix(in srgb, var(--line) 50%, transparent);
    }
    .cell:hover {
      outline: 1px solid var(--fg);
      outline-offset: 1px;
    }
    .num {
      font-size: var(--fs-xs);
      text-align: right;
      white-space: nowrap;
    }
    .cmp {
      text-align: right;
    }
    .change {
      font-size: var(--fs-xs);
      padding: 1px 6px;
      border-radius: var(--r-pill);
      background: var(--hover);
      color: var(--fg-2);
      white-space: nowrap;
    }
    .change.up {
      background: color-mix(in srgb, var(--danger) 10%, transparent);
      color: var(--danger);
    }
    .change.down {
      background: color-mix(in srgb, var(--ok) 10%, transparent);
      color: var(--ok);
    }
    .none-found {
      margin: 8px 0;
      font-size: var(--fs-sm);
    }
    .key {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      margin: 12px 0 0;
      font-size: var(--fs-xs);
    }
    .key span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .swatch {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 2px;
    }
    .swatch.usual {
      background: color-mix(in srgb, var(--fg) 30%, transparent);
    }
    .swatch.high {
      background: var(--danger);
    }
    .swatch.empty {
      background: color-mix(in srgb, var(--line) 50%, transparent);
    }
    @media (max-width: 640px) {
      .row {
        grid-template-columns: 84px minmax(0, 1fr) auto;
        gap: 8px;
      }
      .cmp {
        display: none;
      }
    }
  `,
})
export class WorkflowHeatmap {
  readonly rows = input.required<HeatRow[]>();
  /** Each workflow's events against the period before, by name. */
  readonly changes = input<Map<string, Comparison | null>>(new Map());
  /** Cells are compared with the same time the day before (ranges under 3 days), not with the row's usual. */
  readonly dayBefore = input(false);
  /** A search box once there are many rows; a dashboard tile shows a few rows and has none. */
  readonly searchable = input(true);
  /** Show only this workflow. */
  readonly pick = output<string>();
  /** A cell: that workflow at that time. */
  readonly cell = output<{ workflow: string; range: TimeRange }>();

  /** More rows than this get a search box. */
  protected readonly SEARCH_FROM = 8;
  protected readonly query = signal('');
  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.rows().filter((r) => r.label.toLowerCase().includes(q)) : this.rows();
  });

  /** The first, middle and last bucket, under the strips. */
  protected readonly ticks = computed(() => {
    const cells = this.rows()[0]?.cells ?? [];
    if (!cells.length) return [];
    const at = [0, Math.floor((cells.length - 1) / 2), cells.length - 1];
    return [...new Set(at)].map((i) => this.when(cells[i]));
  });

  protected fill(c: HeatCell): string | null {
    if (c.level === 'none') return null;
    const color = c.level === 'high' ? 'var(--danger)' : 'var(--fg)';
    return `color-mix(in srgb, ${color} ${Math.round(c.alpha * 100)}%, transparent)`;
  }

  protected cellTitle(r: HeatRow, c: HeatCell): string {
    const vs =
      c.ratio === null && c.usual === 0
        ? c.value > 0
          ? ', where there usually are none'
          : ''
        : c.ratio === null
          ? ''
          : ` (${c.ratio.toFixed(c.ratio < 10 ? 1 : 0)}× ${this.dayBefore() ? 'the day before' : 'its usual'}, ${fmt(c.usual)})`;
    return `${r.label}\n${this.when(c)}: ${fmt(c.value)} events${vs}`;
  }

  protected clickStrip(r: HeatRow, e: Event): void {
    const i = Number((e.target as HTMLElement).dataset['i']);
    const c = r.cells[i];
    if (!c) return;
    this.cell.emit({ workflow: r.label, range: { from: c.from, to: c.to } });
  }

  protected fmt(n: number): string {
    return fmt(n);
  }

  private when(c: HeatCell): string {
    const d = new Date(c.from * 1000);
    const day = d.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
    if (c.to - c.from >= DAY) return day;
    const time = d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'UTC',
    });
    return `${day} ${time}`;
  }
}

function fmt(n: number): string {
  return numberFormat.format(Math.round(n));
}
