// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FleetState } from './fleet-model';

/**
 * A terminal's recent days as small bars: the usual days in grey, the last 24 hours as the final bar in the
 * terminal's state color, and a dashed line at the usual day.
 */
@Component({
  selector: 'app-fleet-spark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-state]': 'state()' },
  template: `
    <svg
      [attr.viewBox]="'0 0 ' + W + ' ' + H"
      preserveAspectRatio="none"
      role="img"
      [attr.aria-label]="label()"
    >
      @for (b of bars(); track $index) {
        <rect
          [attr.x]="b.x"
          [attr.y]="b.y"
          [attr.width]="b.w"
          [attr.height]="b.h"
          rx="1"
          [class.now]="b.now"
        />
      }
      @if (usualY() !== null) {
        <line x1="0" [attr.x2]="W" [attr.y1]="usualY()" [attr.y2]="usualY()" class="usual" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      height: 28px;
      --spark-now: var(--fg-2);
    }
    :host([data-state='alert']) {
      --spark-now: var(--danger);
    }
    :host([data-state='watch']) {
      --spark-now: var(--warn);
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    rect {
      fill: var(--line-strong);
    }
    rect.now {
      fill: var(--spark-now);
    }
    :host([data-state='quiet']) rect.now {
      fill: transparent;
      stroke: var(--fg-3);
      stroke-dasharray: 2 2;
      stroke-width: 1;
      vector-effect: non-scaling-stroke;
    }
    .usual {
      stroke: var(--fg-3);
      stroke-width: 1;
      stroke-dasharray: 3 3;
      vector-effect: non-scaling-stroke;
    }
  `,
})
export class FleetSpark {
  /** The usual days, oldest first. */
  readonly days = input<readonly number[]>([]);
  /** The last 24 hours, drawn last. */
  readonly now = input(0);
  readonly usual = input(0);
  readonly state = input<FleetState>('normal');

  protected readonly W = 150;
  protected readonly H = 28;

  private readonly max = computed(() => Math.max(1, this.now(), this.usual(), ...this.days()));

  protected readonly bars = computed(() => {
    const values = [...this.days(), this.now()];
    const step = this.W / values.length;
    const w = Math.max(1, step - 2);
    return values.map((v, i) => {
      // A bar that is zero still shows as a hairline, so the days read as a row.
      const h = v > 0 ? Math.max(2, (v / this.max()) * (this.H - 2)) : 1;
      return { x: i * step + 1, y: this.H - h, w, h, now: i === values.length - 1 };
    });
  });

  protected readonly usualY = computed(() =>
    this.usual() > 0 ? this.H - (this.usual() / this.max()) * (this.H - 2) : null,
  );

  protected readonly label = computed(
    () =>
      `Last ${this.days().length} days and the last 24 hours: ` +
      [...this.days(), this.now()].map((v) => Math.round(v)).join(', '),
  );
}
