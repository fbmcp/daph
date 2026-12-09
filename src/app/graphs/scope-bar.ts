// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ScopeChip } from '../drill/drill-state';
import type { Crumb } from './view';

/**
 * Where the drill-down is: a breadcrumb (Overview › workflows › workflow …), removable scope chips
 * for every active drill level (source, rule, outcome, category, conditions, zoomed time, search),
 * and Reset. Explore has no filter bar of its own; time, workflows and source live in the top bar.
 */
@Component({
  selector: 'app-scope-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div class="scope" role="navigation" aria-label="Scope">
      <div class="left">
        <nav class="trail" aria-label="Where you are">
          @for (c of trail(); track $index; let last = $last) {
            @if (c.params === null) {
              <span class="here" aria-current="location" [class.mono]="c.kind === 'source'">{{
                c.label
              }}</span>
            } @else if (c.path) {
              <a [routerLink]="c.path">{{ c.label }}</a>
            } @else {
              <button [class.mono]="c.kind === 'source'" (click)="crumb.emit(c)">
                {{ c.label }}
              </button>
            }
            @if (!last) {
              <span class="sep" aria-hidden="true">›</span>
            }
          }
        </nav>
        @if (chips().length) {
          <div class="chips" role="list" aria-label="Active scope filters">
            @for (chip of chips(); track chip.id) {
              <button
                type="button"
                class="chip"
                role="listitem"
                [class.mono]="chip.mono"
                [title]="'Remove ' + chip.label"
                (click)="removeChip.emit(chip)"
              >
                <span>{{ chip.label }}</span>
                <span class="x" aria-hidden="true">✕</span>
              </button>
            }
          </div>
        }
      </div>
      <button class="btn small reset" [disabled]="!canReset()" (click)="reset.emit()">Reset</button>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .scope {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      margin: 4px 0 12px;
    }
    .left {
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex: 1;
      min-width: 0;
    }
    .chips {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font: inherit;
      font-size: 12px;
      padding: 2px 9px;
      border: 1px solid var(--line-strong);
      border-radius: 999px;
      background: var(--surface);
      color: var(--fg-2);
      cursor: pointer;
    }
    .chip:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .chip .x {
      color: var(--fg-3);
      font-size: 11px;
    }
    .chip:hover .x {
      color: var(--fg);
    }
    .reset {
      margin-left: auto;
      flex: none;
    }
    .trail {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 6px;
      font-size: 13px;
    }
    .trail a,
    .trail button {
      padding: 0;
      border: 0;
      background: none;
      color: var(--fg-2);
      font: inherit;
      text-decoration: none;
      cursor: pointer;
    }
    .trail a:hover,
    .trail button:hover {
      color: var(--fg);
      text-decoration: underline;
    }
    .trail .mono,
    .chip.mono {
      font-family: var(--ub-mono);
      font-size: 12px;
    }
    .trail .here {
      color: var(--fg);
      font-weight: 500;
    }
    .trail .sep {
      color: var(--fg-3);
    }
  `,
})
export class ScopeBar {
  readonly trail = input.required<readonly Crumb[]>();
  /** Active removable scope chips (drill/drill-state.ts). */
  readonly chips = input<readonly ScopeChip[]>([]);
  readonly canReset = input(false);
  /** A crumb that is a button was clicked. */
  readonly crumb = output<Crumb>();
  /** A removable chip was clicked. */
  readonly removeChip = output<ScopeChip>();
  readonly reset = output<void>();
}
