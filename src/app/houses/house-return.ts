// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { RoiFigures } from '../data/models/portfolio';
import { roiLabel } from './summary';
import { money, percent } from './words';

/** What a house earned in its last 12 full months, against what was paid for it. */
@Component({
  selector: 'app-house-return',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = roi();
    <section class="block">
      <div class="block-head">
        <div>
          <span class="eyebrow">Return</span>
          <h2>{{ percent(r.rate, 1) }} {{ roiLabel(r) }}</h2>
          <p class="sub faint">The last 12 full months, against what you paid.</p>
        </div>
      </div>
      <div class="surface">
        <dl class="roi">
          <div>
            <dt>Income</dt>
            <dd>{{ money(r.income, currency()) }}</dd>
          </div>
          @if (r.costs) {
            <div>
              <dt>Running costs</dt>
              <dd>{{ money(-r.costs, currency()) }}</dd>
            </div>
            <div class="total">
              <dt>Net</dt>
              <dd [class.bad]="r.net < 0">{{ money(r.net, currency()) }}</dd>
            </div>
          }
          <div>
            <dt>Purchase price</dt>
            <dd>{{ money(r.purchasePrice, currency()) }}</dd>
          </div>
          @if (r.mortgage) {
            <div class="total">
              <dt>Mortgage paid</dt>
              <dd>{{ money(-r.mortgage, currency()) }}</dd>
            </div>
            <div>
              <dt>Left after the mortgage</dt>
              <dd [class.bad]="r.net < r.mortgage">
                {{ money(r.net - r.mortgage, currency()) }}
              </dd>
            </div>
          }
        </dl>
      </div>
    </section>
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    .roi {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      max-width: 420px;
      margin: 0;
    }
    .roi > div {
      display: flex;
      justify-content: space-between;
      gap: var(--sp-4);
    }
    .roi dt {
      color: var(--fg-2);
    }
    .roi dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }
    .roi .total {
      padding-top: var(--sp-2);
      border-top: 1px solid var(--line);
    }
    .bad {
      color: var(--danger);
    }
  `,
})
export class HouseReturn {
  readonly roi = input.required<RoiFigures>();
  readonly currency = input.required<string>();

  protected readonly money = money;
  protected readonly percent = percent;
  protected readonly roiLabel = roiLabel;
}
