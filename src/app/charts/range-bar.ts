// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** One value beside a typical range: the band is the middle half, the tick its middle, the dot the value. */
@Component({
  selector: 'app-range-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="track" role="img" [attr.aria-label]="says()">
      <span class="band" [style.left.%]="at(low())" [style.width.%]="at(high()) - at(low())"></span>
      <span class="mid" [style.left.%]="at(median())"></span>
      @if (value() !== null) {
        <span class="dot" [style.left.%]="at(value()!)"></span>
      }
    </div>
    <div class="ends" aria-hidden="true">
      <span>{{ format()(low()) }}</span>
      <span class="faint">middle {{ format()(median()) }}</span>
      <span>{{ format()(high()) }}</span>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .track {
      position: relative;
      height: 16px;
    }
    .track::before {
      content: '';
      position: absolute;
      inset: 7px 0;
      background: var(--line);
      border-radius: 1px;
    }
    .band {
      position: absolute;
      top: 4px;
      height: 8px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--s1) 45%, var(--surface));
    }
    .mid {
      position: absolute;
      top: 1px;
      width: 2px;
      height: 14px;
      margin-left: -1px;
      background: var(--s1);
    }
    .dot {
      position: absolute;
      top: 2px;
      width: 12px;
      height: 12px;
      margin-left: -6px;
      border-radius: 50%;
      background: var(--fg);
      box-shadow: 0 0 0 2px var(--surface);
    }
    .ends {
      display: flex;
      justify-content: space-between;
      gap: var(--sp-2);
      margin-top: var(--sp-1);
      font-size: var(--fs-xs);
      font-variant-numeric: tabular-nums;
      color: var(--fg-2);
    }
  `,
})
export class RangeBar {
  readonly low = input.required<number>();
  readonly median = input.required<number>();
  readonly high = input.required<number>();
  readonly value = input<number | null>(null);
  readonly format = input<(v: number) => string>(String);

  private readonly scale = computed(() => {
    const v = this.value() ?? this.median();
    const min = Math.min(this.low(), v);
    const max = Math.max(this.high(), v);
    const pad = (max - min || Math.abs(max) || 1) * 0.12;
    return { min: min - pad, span: max - min + 2 * pad };
  });
  protected readonly says = computed(() => {
    const f = this.format();
    const v = this.value();
    return `${v === null ? '' : `${f(v)}, against `}${f(this.low())} to ${f(this.high())}, middle ${f(this.median())}`;
  });

  protected at(v: number): number {
    const { min, span } = this.scale();
    return ((v - min) / span) * 100;
  }
}
