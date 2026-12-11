// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Tip } from '../ui/tip';

/** A value for each pair of two factors: rows by columns, with how many subjects are behind each cell. */
export interface GridData {
  rowLabel: string;
  colLabel: string;
  rows: string[];
  cols: string[];
  /** `values[row][col]`; null where nobody has that pair. */
  values: (number | null)[][];
  /** The subjects in each cell, same shape. */
  n: (number | null)[][];
  /** The same value over everybody, for the caption. */
  overall: number | null;
  /** How many row and column values were left out to keep the grid readable (the ones with fewest subjects). */
  leftOut?: number;
}

const numbers = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });

/**
 * Two factors at once: a cell per pair of values, shaded on a scale that fits the values, with the number written in
 * it, so it reads without a legend. Hover says how many subjects are behind the cell.
 */
@Component({
  selector: 'app-grid-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tip],
  template: `
    <div
      class="grid"
      role="table"
      [attr.aria-label]="data().rowLabel + ' by ' + data().colLabel"
      [style.grid-template-columns]="
        'minmax(56px, max-content) repeat(' + data().cols.length + ', minmax(40px, 1fr))'
      "
    >
      <span class="corner faint">{{ data().rowLabel }} ↓ · {{ data().colLabel }} →</span>
      @for (c of data().cols; track c) {
        <span class="head mono" [title]="c">{{ c }}</span>
      }
      @for (r of data().rows; track r; let i = $index) {
        <span class="side mono" [title]="r">{{ r }}</span>
        @for (c of data().cols; track c; let j = $index) {
          @let v = data().values[i][j];
          <span
            class="cell"
            [class.empty]="v === null"
            [class.dark]="v !== null && t(v) > 0.55"
            [style.background]="shade(v)"
            [appTip]="tip(i, j)"
            >{{ v === null ? '' : fmt(v) }}</span
          >
        }
      }
    </div>
    <p class="faint cap">
      Darker is higher
      @if (hasValues()) {
        · scale {{ fmt(min()) }}–{{ fmt(max()) }}
      }
      @if (data().overall !== null) {
        · all together {{ fmt(data().overall!) }}
      }
      @if (data().leftOut) {
        · {{ data().leftOut }} small groups left out
      }
      · hover a cell for how many are behind it
    </p>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .grid {
      display: grid;
      gap: 2px;
      overflow-x: auto;
    }
    .corner,
    .head,
    .side {
      font-size: var(--fs-2xs);
      color: var(--fg-2);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .corner {
      color: var(--fg-3);
      font-size: var(--fs-2xs);
      align-self: end;
    }
    .head {
      text-align: center;
      align-self: end;
      padding-bottom: 2px;
    }
    .side {
      align-self: center;
      padding-right: 8px;
    }
    .cell {
      display: grid;
      place-items: center;
      min-height: 30px;
      border-radius: 4px;
      font-size: var(--fs-xs);
      font-variant-numeric: tabular-nums;
      color: var(--fg);
    }
    .cell.dark {
      color: var(--surface);
    }
    .cell.empty {
      border: 1px dashed var(--line);
    }
    .cap {
      margin: 8px 0 0;
      font-size: var(--fs-xs);
    }
  `,
})
export class GridChart {
  readonly data = input.required<GridData>();

  private readonly all = computed(() =>
    this.data()
      .values.flat()
      .filter((v): v is number => v !== null),
  );
  protected readonly hasValues = computed(() => this.all().length > 0);
  protected readonly min = computed(() => (this.hasValues() ? Math.min(...this.all()) : 0));
  protected readonly max = computed(() => (this.hasValues() ? Math.max(...this.all()) : 0));
  protected readonly fmt = (v: number) => numbers.format(v);

  /** Where a value sits on the fitted scale, 0-1. */
  protected t(v: number): number {
    const span = this.max() - this.min();
    return span > 0 ? (v - this.min()) / span : 0.5;
  }

  protected shade(v: number | null): string {
    return v === null
      ? 'transparent'
      : `color-mix(in srgb, var(--fg) ${Math.round(8 + 72 * this.t(v))}%, var(--surface))`;
  }

  protected tip(i: number, j: number): string {
    const d = this.data();
    const v = d.values[i][j];
    const n = d.n[i][j];
    return `${d.rowLabel}: ${d.rows[i]}\n${d.colLabel}: ${d.cols[j]}\n${v === null ? 'no value' : this.fmt(v)}${n === null ? '' : ' · ' + n + ' subjects'}`;
  }
}
