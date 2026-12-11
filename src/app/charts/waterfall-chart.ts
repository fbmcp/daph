// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface WaterfallItem {
  id: string;
  label: string;
  value: number;
  kind: 'revenue' | 'expense' | 'subtotal' | 'total';
  pctOfRevenue?: number;
}

interface PositionedBar extends WaterfallItem {
  leftPct: number;
  widthPct: number;
  negative: boolean;
}

/**
 * Pure-CSS horizontal P&L waterfall chart (Revenue → Dept Profit → Gross Profit → EBITDA → Net Income).
 * Handles negative intermediate and bottom-line totals cleanly without external chart dependencies.
 */
@Component({
  selector: 'app-waterfall-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wf" role="list" aria-label="P&L waterfall">
      @for (b of bars(); track b.id) {
        <button
          type="button"
          class="row"
          role="listitem"
          [attr.data-kind]="b.kind"
          (click)="pick.emit(b.id)"
        >
          <span class="lbl">{{ b.label }}</span>
          <div class="track">
            <span class="zero" [style.left.%]="zeroPct()"></span>
            <span
              class="bar"
              [class.neg]="b.negative"
              [attr.data-kind]="b.kind"
              [style.left.%]="b.leftPct"
              [style.width.%]="b.widthPct"
            ></span>
          </div>
          <span class="val mono" [class.neg-txt]="b.value < 0">
            {{ formatMoney(b.value) }}
          </span>
          <span class="pct mono faint">
            {{ b.pctOfRevenue !== undefined ? b.pctOfRevenue.toFixed(1) + '%' : '' }}
          </span>
        </button>
      }
    </div>
  `,
  styles: `
    .wf {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .row {
      display: grid;
      grid-template-columns: 145px 1fr 86px 48px;
      align-items: center;
      gap: 8px;
      padding: 4px 6px;
      border: 0;
      border-radius: var(--r-sm);
      background: transparent;
      text-align: left;
      cursor: pointer;
      font-size: var(--fs-xs);
    }
    .row:hover {
      background: var(--hover);
    }
    .row[data-kind='subtotal'],
    .row[data-kind='total'] {
      font-weight: var(--fw-strong);
      background: var(--bg);
    }
    .lbl {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .track {
      position: relative;
      height: 14px;
      border-radius: 3px;
      background: color-mix(in srgb, var(--line) 45%, transparent);
    }
    .zero {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 1px;
      background: var(--line-strong);
    }
    .bar {
      position: absolute;
      top: 2px;
      bottom: 2px;
      min-width: 2px;
      border-radius: 2px;
      background: var(--s1);
    }
    .bar[data-kind='revenue'] {
      background: var(--s3);
    }
    .bar[data-kind='expense'] {
      background: var(--danger);
      opacity: 0.8;
    }
    .bar[data-kind='subtotal'] {
      background: var(--s1);
    }
    .bar[data-kind='total'] {
      background: var(--ok);
    }
    .bar.neg[data-kind='subtotal'],
    .bar.neg[data-kind='total'] {
      background: var(--danger);
    }
    .val {
      text-align: right;
      font-size: var(--fs-xs);
    }
    .neg-txt {
      color: var(--danger);
    }
    .pct {
      text-align: right;
      font-size: var(--fs-2xs);
    }
    @media (max-width: 640px) {
      .row {
        grid-template-columns: 115px 1fr 74px;
      }
      .pct {
        display: none;
      }
    }
  `,
})
export class WaterfallChart {
  readonly items = input.required<readonly WaterfallItem[]>();
  readonly currency = input('EUR');
  readonly pick = output<string>();

  private readonly layout = computed(() => {
    const list = this.items();
    let running = 0;
    const segs: { item: WaterfallItem; start: number; end: number }[] = [];
    let min = 0;
    let max = 0;

    for (const item of list) {
      let start: number;
      let end: number;
      if (item.kind === 'revenue' && segs.length === 0) {
        start = 0;
        end = item.value;
        running = item.value;
      } else if (item.kind === 'subtotal' || item.kind === 'total') {
        start = 0;
        end = item.value;
        running = item.value;
      } else if (item.kind === 'expense') {
        start = running;
        end = running - Math.abs(item.value);
        running = end;
      } else {
        start = running;
        end = running + item.value;
        running = end;
      }
      min = Math.min(min, start, end);
      max = Math.max(max, start, end);
      segs.push({ item, start, end });
    }

    const span = max - min || 1;
    const zeroPct = ((0 - min) / span) * 100;
    const bars: PositionedBar[] = segs.map(({ item, start, end }) => {
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      return {
        ...item,
        leftPct: ((lo - min) / span) * 100,
        widthPct: Math.max(0.8, ((hi - lo) / span) * 100),
        negative: item.value < 0 || item.kind === 'expense',
      };
    });
    return { zeroPct, bars };
  });

  protected readonly zeroPct = computed(() => this.layout().zeroPct);
  protected readonly bars = computed(() => this.layout().bars);

  protected formatMoney(v: number): string {
    const sym = this.currency() === 'EUR' ? '€' : this.currency() === 'USD' ? '$' : '';
    const abs = Math.abs(v);
    const sign = v < 0 ? '−' : '';
    if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}k`;
    return `${sign}${sym}${abs.toFixed(0)}`;
  }
}
