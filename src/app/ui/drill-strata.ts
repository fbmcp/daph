// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export interface StrataLayer {
  id: string;
  label: string;
  dot: string;
}

/**
 * Compact isometric CSS 3D layer stack representing the current URL drill-down depth
 * (e.g. Overview -> Day -> Hour -> Row). Fans open on hover so clicking a lower layer
 * jumps straight back up to that level.
 */
@Component({
  selector: 'app-drill-strata',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="strata" role="group" aria-label="Drill-down depth">
      <div class="stack" [style.--count]="layers().length">
        @for (layer of layers(); track layer.id; let i = $index; let last = $last) {
          <button
            type="button"
            class="layer"
            [class.top]="last"
            [disabled]="last"
            [style.--i]="i"
            [title]="last ? 'Current level: ' + layer.label : 'Jump back to ' + layer.label"
            [attr.aria-label]="last ? 'Current level: ' + layer.label : 'Jump to ' + layer.label"
            (click)="selectLayer.emit(layer.id)"
          >
            <span class="dot" [style.background]="layer.dot"></span>
          </button>
        }
      </div>
      <span class="caption mono">{{ layers()[layers().length - 1]?.label }}</span>
    </div>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
    }
    .strata {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 2px 10px 2px 6px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      height: 28px;
    }
    .stack {
      position: relative;
      width: 24px;
      height: 18px;
      perspective: 180px;
      transform-style: preserve-3d;
    }
    .layer {
      position: absolute;
      inset: 2px 3px;
      border-radius: 3px;
      border: 1px solid var(--line-strong);
      background: color-mix(in srgb, var(--surface) 92%, transparent);
      padding: 0;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      cursor: pointer;
      transform: rotateX(55deg) rotateZ(-36deg) translateZ(calc(var(--i) * 4px));
      transition:
        transform 320ms cubic-bezier(0.34, 1.35, 0.64, 1),
        border-color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    .layer.top {
      border-color: var(--fg);
      cursor: default;
    }
    .strata:hover .layer {
      transform: rotateX(48deg) rotateZ(-30deg) translateZ(calc(var(--i) * 7px));
    }
    .layer:not(.top):hover {
      border-color: var(--fg);
      background: var(--hover);
    }
    .dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      margin: 1.5px;
    }
    .caption {
      font-size: 11.5px;
      color: var(--fg-2);
      white-space: nowrap;
    }
  `,
})
export class DrillStrata {
  readonly layers = input.required<readonly StrataLayer[]>();
  readonly selectLayer = output<string>();
}
