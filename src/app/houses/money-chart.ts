// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { MonthFigures } from '../data/models/houses';
import { money, monthLabel, percent } from './houses-model';

/**
 * Months of income and costs, side by side, with the net under each month. Plain bars on one shared scale:
 * the figures come from the server, this only draws them.
 */
@Component({
  selector: 'app-money-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="legend faint">
      <span><i class="sw income"></i>Income</span>
      <span><i class="sw costs"></i>Costs</span>
    </div>
    <div class="chart" role="img" [style.--n]="bars().length" [attr.aria-label]="summary()">
      @for (m of bars(); track m.month) {
        <div class="col" [title]="m.title">
          <div class="bars">
            <span class="bar income" [style.height.%]="m.income"></span>
            <span class="bar costs" [style.height.%]="m.costs"></span>
          </div>
          <span class="net mono" [class.neg]="m.net < 0">{{ m.netText }}</span>
          <span class="month faint">{{ m.label }}</span>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .legend {
      display: flex;
      gap: var(--sp-4);
      font-size: var(--fs-xs);
      margin-bottom: var(--sp-3);
    }
    .sw {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 2px;
      margin-right: 6px;
      vertical-align: -1px;
    }
    .chart {
      display: grid;
      grid-template-columns: repeat(var(--n), minmax(0, 1fr));
      gap: var(--sp-2);
      align-items: end;
    }
    .col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      min-width: 0;
    }
    .bars {
      display: flex;
      align-items: flex-end;
      justify-content: center;
      gap: 2px;
      width: 100%;
      height: 140px;
      border-bottom: 1px solid var(--line);
    }
    .bar {
      width: min(14px, 40%);
      min-height: 1px;
      border-radius: 3px 3px 0 0;
    }
    .income {
      background: var(--s1);
    }
    .costs {
      background: var(--s2, var(--fg-3));
    }
    .net {
      font-size: var(--fs-2xs);
      color: var(--fg-2);
      white-space: nowrap;
    }
    .net.neg {
      color: var(--danger);
    }
    .month {
      font-size: var(--fs-2xs);
    }
    /* The amounts would run into each other. */
    @media (max-width: 640px) {
      .net {
        display: none;
      }
    }
  `,
})
export class MoneyChart {
  readonly months = input.required<readonly MonthFigures[]>();
  readonly currency = input('GBP');

  protected readonly bars = computed(() => {
    const ms = this.months();
    const top = Math.max(1, ...ms.flatMap((m) => [m.income, m.costs]));
    const c = this.currency();
    return ms.map((m) => ({
      month: m.month,
      label: monthLabel(m.month),
      income: (m.income / top) * 100,
      costs: (m.costs / top) * 100,
      net: m.net,
      netText: money(m.net, c),
      title:
        `${monthLabel(m.month)} ${m.month.slice(0, 4)}: ${money(m.income, c)} in, ${money(m.costs, c)} out` +
        (m.occupancy === null ? '' : `, ${percent(m.occupancy)} occupied`),
    }));
  });

  protected readonly summary = computed(() => {
    const ms = this.months();
    const c = this.currency();
    const income = ms.reduce((a, m) => a + m.income, 0);
    const costs = ms.reduce((a, m) => a + m.costs, 0);
    return `${ms.length} months: ${money(income, c)} income and ${money(costs, c)} costs.`;
  });
}
