// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { Look } from '../../look/look';
import { LookButton } from '../../look/look-button';
import { Sparkline } from '../sparkline';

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
  imports: [LookButton, Sparkline],
  template: `
    <section class="ribbon" [style.--cols]="items().length" aria-label="Key metrics">
      @for (item of items(); track item.id) {
        <div class="cell">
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
              <span class="label">
                @if (item.tone && item.tone !== 'neutral') {
                  <span class="tone-dot" aria-hidden="true"></span>
                }
                {{ item.label }}
              </span>
              @if (item.delta) {
                <span class="delta mono" [attr.data-tone]="item.tone ?? 'neutral'">
                  {{ item.delta }}
                </span>
              }
            </div>
            <div class="mid-row">
              <span class="value">{{ item.value }}</span>
              @if (item.spark?.length) {
                <app-sparkline class="spark" [values]="item.spark!" />
              }
            </div>
            @if (item.sub) {
              <span class="sub muted">{{ item.sub }}</span>
            }
          </button>
          <app-look class="look" [look]="looks()[item.id]" [compact]="true" [what]="item.label" />
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    /* One strip of figures with hairlines between them, not a row of boxes. */
    .ribbon {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      overflow: hidden;
    }
    .cell {
      position: relative;
      display: flex;
    }
    .look {
      position: absolute;
      right: var(--sp-2);
      bottom: var(--sp-2);
    }
    .card {
      position: relative;
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      text-align: left;
      gap: var(--sp-2);
      padding: var(--sp-4) var(--sp-5);
      border: 0;
      border-left: 1px solid var(--line);
      margin-left: -1px;
      background: transparent;
      transition: background var(--t-fast) var(--ease);
    }
    .card.clickable {
      cursor: pointer;
    }
    .card.clickable:hover {
      background: var(--hover);
    }
    .card::after {
      content: '';
      position: absolute;
      left: var(--sp-5);
      right: var(--sp-5);
      bottom: 0;
      height: 2px;
      border-radius: 2px 2px 0 0;
      background: var(--accent);
      transform: scaleX(0);
      transition: transform var(--t-med) var(--ease);
    }
    .card.active::after {
      transform: scaleX(1);
    }
    .top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-sm);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .tone-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .card[data-tone='danger'] .tone-dot {
      background: var(--danger);
    }
    .card[data-tone='warn'] .tone-dot {
      background: var(--warn);
    }
    .card[data-tone='ok'] .tone-dot {
      background: var(--ok);
    }
    .delta {
      font-size: var(--fs-2xs);
      padding: 1px 7px;
      border-radius: var(--r-pill);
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
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--sp-3);
    }
    .spark {
      width: 72px;
      height: 26px;
      color: var(--fg-2);
      flex-shrink: 0;
    }
    .value {
      font-size: var(--fs-2xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
      color: var(--fg);
    }
    .sub {
      font-size: var(--fs-xs);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
})
export class KpiRibbon {
  readonly items = input.required<readonly KpiCardItem[]>();
  /** What "Look closer" opens for a figure, by its id. A figure without one has no button. */
  readonly looks = input<Readonly<Record<string, Look | null>>>({});
  readonly pick = output<string>();
}
