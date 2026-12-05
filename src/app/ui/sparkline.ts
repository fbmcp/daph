// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/**
 * A small line of values with its own scale, the last point marked. Drawn in `currentColor`, so the
 * parent's color (a workflow's, say) is the line's.
 */
@Component({
  selector: 'app-sparkline',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shape(); as s) {
      <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
        <path class="line" [attr.d]="s.line" />
      </svg>
      <span class="last" [style.left.%]="s.lastX" [style.top.%]="(s.lastY / 24) * 100"></span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      height: 32px;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .line {
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      vector-effect: non-scaling-stroke;
      stroke-linejoin: round;
    }
    .last {
      position: absolute;
      width: 6px;
      height: 6px;
      margin: -3px 0 0 -3px;
      border-radius: 50%;
      background: currentColor;
    }
  `,
})
export class Sparkline {
  readonly values = input.required<readonly number[]>();

  protected readonly shape = computed(() => {
    const v = this.values();
    if (v.length < 2) return null;
    const max = Math.max(...v);
    const min = Math.min(0, ...v);
    const span = max - min || 1;
    const pts = v.map((y, i) => [(i / (v.length - 1)) * 100, 22 - ((y - min) / span) * 20]);
    const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join('');
    return {
      line,
      lastX: pts[pts.length - 1][0],
      lastY: pts[pts.length - 1][1],
    };
  });
}
