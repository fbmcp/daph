// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { formatShare } from './format';
import { Tip } from '../ui/tip';

/** One value of a factor: how many of everyone, and of the top group, have it. */
export interface CohortRow {
  name: string;
  /** Subjects with this value, of all, and of the top group. */
  all: number;
  top: number;
}

/** The top group against everyone, by one factor. */
export interface CohortData {
  rows: CohortRow[];
  /** Subjects in all, and in the top group. */
  allTotal: number;
  topTotal: number;
  /** What the top group is: "Top 10 by grade". */
  topLabel: string;
  factor: string;
}

const ratio = (n: number, total: number) => (total ? n / total : 0);
const pct = (n: number, total: number) => ratio(n, total) * 100;

/**
 * Who the best are: for each value of a factor, two bars on the same 0-100% scale: the share of everyone that has it,
 * and the share of the top group that has it. A top bar far longer than the "all" bar means the value is common among
 * the best and rare overall.
 */
@Component({
  selector: 'app-cohort-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Tip],
  template: `
    <div class="legend faint">
      <span><i class="all"></i>All {{ data().allTotal.toLocaleString() }}</span>
      <span><i class="top"></i>{{ data().topLabel }}</span>
    </div>
    <ol class="rows">
      @for (r of data().rows; track r.name) {
        <li
          [appTip]="
            r.name +
            '\\nAll: ' +
            r.all +
            ' of ' +
            data().allTotal +
            ' (' +
            text(ratio(r.all, data().allTotal)) +
            ')\\n' +
            data().topLabel +
            ': ' +
            r.top +
            ' of ' +
            data().topTotal +
            ' (' +
            text(ratio(r.top, data().topTotal)) +
            ')'
          "
        >
          <span class="name mono">{{ r.name }}</span>
          <span class="bars">
            <span class="track"
              ><i class="all" [style.width.%]="share(r.all, data().allTotal)"></i
            ></span>
            <span class="track"
              ><i class="top" [style.width.%]="share(r.top, data().topTotal)"></i
            ></span>
          </span>
          <span class="nums">
            <span class="faint">{{ text(ratio(r.all, data().allTotal)) }}</span>
            <span>{{ text(ratio(r.top, data().topTotal)) }}</span>
          </span>
        </li>
      }
    </ol>
    <p class="faint cap">
      Share of each group that has the value ({{ data().factor }}) · bars share one 0–100% scale
    </p>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .legend {
      display: flex;
      gap: 14px;
      font-size: var(--fs-xs);
      margin-bottom: 6px;
    }
    .legend span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .legend i {
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
    i.all {
      background: color-mix(in srgb, var(--fg) 28%, var(--surface));
    }
    i.top {
      background: var(--fg);
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    li {
      display: grid;
      grid-template-columns: minmax(64px, 32%) 1fr 70px;
      align-items: center;
      gap: 10px;
      font-size: var(--fs-sm);
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bars {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .track {
      display: block;
      height: 7px;
      border-radius: 4px;
      background: var(--hover);
      overflow: hidden;
    }
    .track i {
      display: block;
      height: 100%;
      border-radius: 4px;
    }
    .nums {
      display: flex;
      flex-direction: column;
      text-align: right;
      font-variant-numeric: tabular-nums;
      font-size: var(--fs-xs);
      line-height: 10px;
      gap: 3px;
    }
    .cap {
      margin: 8px 0 0;
      font-size: var(--fs-xs);
    }
  `,
})
export class CohortChart {
  readonly data = input.required<CohortData>();
  protected readonly share = pct;
  protected readonly ratio = ratio;
  protected readonly text = formatShare;
}
