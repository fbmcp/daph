// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { MlAttributionDriver } from '../../data/models/ml';

/**
 * Domain-agnostic card showing top statistical drivers of a metric shift (Primitive 2).
 * Purely presentational: takes drivers as inputs and emits the clicked dimension slice.
 */
@Component({
  selector: 'app-ml-attribution-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ml-card" [attr.aria-label]="title()">
      <header class="ml-head">
        <h3>{{ title() }}</h3>
        @if (subtitle()) {
          <span class="muted ml-sub">{{ subtitle() }}</span>
        }
      </header>

      @if (!rows().length) {
        <p class="muted ml-empty">{{ emptyText() }}</p>
      } @else {
        <ul class="ml-list">
          @for (row of rows(); track row.key) {
            <li>
              <button type="button" class="ml-row" (click)="pick.emit(row.driver)">
                <div class="ml-dims">
                  @for (entry of row.entries; track entry.k) {
                    <span class="dim-pill mono">{{ entry.k }}={{ entry.v }}</span>
                  }
                  @if (row.driver.is_new) {
                    <span class="badge new">new</span>
                  } @else if (row.driver.lift !== null) {
                    <span class="badge mono">{{ row.liftLabel }}</span>
                  }
                </div>
                <div class="ml-bar-wrap">
                  <span class="ml-bar" [style.width.%]="row.barPct"></span>
                </div>
                <span class="ml-share mono">{{ row.shareLabel }}</span>
              </button>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .ml-card {
      border: 1px solid var(--border);
      border-radius: var(--r-md, 10px);
      padding: var(--sp-4);
      background: var(--surface, var(--bg));
    }
    .ml-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--sp-3);
      margin-bottom: var(--sp-3);
    }
    .ml-head h3 {
      margin: 0;
      font-size: var(--fs-md);
      font-weight: var(--fw-semibold, 600);
    }
    .ml-sub {
      font-size: var(--fs-xs);
    }
    .ml-empty {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .ml-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .ml-row {
      width: 100%;
      display: grid;
      grid-template-columns: minmax(0, 1.5fr) minmax(80px, 1fr) auto;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-2) var(--sp-3);
      border: 1px solid transparent;
      border-radius: var(--r-sm, 6px);
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .ml-row:hover {
      border-color: var(--border);
      background: color-mix(in srgb, var(--fg-3) 8%, transparent);
    }
    .ml-dims {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-1);
    }
    .dim-pill {
      font-size: var(--fs-xs);
      padding: 2px 6px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--fg-3) 12%, transparent);
    }
    .badge {
      font-size: var(--fs-xs);
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid var(--border);
    }
    .badge.new {
      color: var(--warn);
      border-color: color-mix(in srgb, var(--warn) 45%, transparent);
    }
    .ml-bar-wrap {
      height: 6px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--fg-3) 14%, transparent);
      overflow: hidden;
    }
    .ml-bar {
      display: block;
      height: 100%;
      border-radius: 999px;
      background: var(--accent, var(--warn));
    }
    .ml-share {
      font-size: var(--fs-xs);
      white-space: nowrap;
    }
  `,
})
export class MlAttributionCard {
  readonly title = input<string>('Top drivers');
  readonly subtitle = input<string>('');
  readonly emptyText = input<string>('No significant drivers found.');
  readonly drivers = input<readonly MlAttributionDriver[]>([]);
  readonly maxRows = input<number>(8);
  readonly pick = output<MlAttributionDriver>();

  protected readonly rows = computed(() =>
    this.drivers()
      .slice(0, this.maxRows())
      .map((driver) => {
        const entries = Object.entries(driver.dimensions).map(([k, v]) => ({ k, v }));
        const key = entries.map((e) => `${e.k}=${e.v}`).join('&');
        const pct = Math.max(0, Math.min(100, Math.round(driver.delta_share * 100)));
        const liftLabel = driver.lift !== null ? `${driver.lift.toFixed(1)}×` : '';
        return {
          key,
          driver,
          entries,
          barPct: pct,
          shareLabel: `${pct}% of shift`,
          liftLabel,
        };
      }),
  );
}
