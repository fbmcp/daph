// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Sparkline } from '../../ui/sparkline';

export type KpiTone = 'neutral' | 'ok' | 'warn' | 'danger';

export interface KpiCardItem {
  id: string;
  label: string;
  value: string;
  sub?: string;
  delta?: string;
  tone?: KpiTone;
  spark?: readonly number[];
  active?: boolean;
  clickable?: boolean;
}

/**
 * Executive KPI ribbon shared by all four dedicated dashboards.
 * Supports polarity-colored deltas, mini sparklines, and click-to-filter/pivot.
 */
@Component({
  selector: 'app-kpi-ribbon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Sparkline],
  template: `
    <section class="ribbon" [style.--cols]="items().length" aria-label="Key metrics">
      @for (item of items(); track item.id) {
        <button
          type="button"
          class="card"
          [class.clickable]="item.clickable !== false"
          [class.active]="!!item.active"
          [attr.data-tone]="item.tone ?? 'neutral'"
          [disabled]="item.clickable === false"
          (click)="pick.emit(item.id)"
        >
          <div class="top-row">
            <span class="label">{{ item.label }}</span>
            @if (item.delta) {
              <span class="delta mono" [attr.data-tone]="item.tone ?? 'neutral'">
                {{ item.delta }}
              </span>
            }
          </div>
          <div class="mid-row">
            <span class="value mono">{{ item.value }}</span>
            @if (item.spark?.length) {
              <app-sparkline class="spark" [values]="item.spark!" />
            }
          </div>
          @if (item.sub) {
            <span class="sub muted">{{ item.sub }}</span>
          }
        </button>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
      margin-bottom: 16px;
    }
    .ribbon {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
      gap: 10px;
    }
    .card {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      text-align: left;
      gap: 6px;
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-card);
      transition:
        border-color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease),
        transform var(--t-fast) var(--ease);
    }
    .card.clickable {
      cursor: pointer;
    }
    .card.clickable:hover {
      border-color: var(--line-strong);
      background: var(--hover);
    }
    .card.active {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .card[data-tone='danger'] {
      border-left: 3px solid var(--danger);
    }
    .card[data-tone='warn'] {
      border-left: 3px solid var(--warn);
    }
    .card[data-tone='ok'] {
      border-left: 3px solid var(--ok);
    }
    .top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .label {
      font-size: 12px;
      font-weight: 500;
      color: var(--fg-2);
    }
    .delta {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--bg);
      color: var(--fg-2);
    }
    .delta[data-tone='danger'] {
      color: var(--danger);
      background: color-mix(in srgb, var(--danger) 12%, transparent);
    }
    .delta[data-tone='warn'] {
      color: var(--warn);
      background: color-mix(in srgb, var(--warn) 14%, transparent);
    }
    .delta[data-tone='ok'] {
      color: var(--ok);
      background: color-mix(in srgb, var(--ok) 12%, transparent);
    }
    .mid-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
    }
    .spark {
      width: 64px;
      height: 22px;
      color: var(--fg-2);
      flex-shrink: 0;
    }
    .value {
      font-size: 20px;
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--fg);
    }
    .sub {
      font-size: 11.5px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class KpiRibbon {
  readonly items = input.required<readonly KpiCardItem[]>();
  readonly pick = output<string>();
}
