// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { LensOption } from '../drill/lens';
import { SegPill } from '../ui/seg-pill';

export interface ThenByOption {
  value: string;
  label: string;
}

/**
 * "Break down by": one selector for the source, a category, rules or a dataset field,
 * an optional inline "then by" second dimension (for the 2D matrix), and the way to the records.
 */
@Component({
  selector: 'app-lens-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SegPill],
  template: `
    <div class="breakdown">
      <span class="muted">Break down by</span>
      <div class="seg" appSegPill role="tablist" aria-label="Break down by">
        @for (o of options(); track o.id) {
          <button
            role="tab"
            [class.on]="active() === o.id"
            [attr.aria-selected]="active() === o.id"
            [title]="o.inCount ? o.inCount.have + ' of ' + o.inCount.of + ' workflows' : ''"
            (click)="pick.emit(o)"
          >
            {{ o.kind === 'source' ? sourceName() : o.label }}
          </button>
        }
      </div>
      @if (thenByOptions().length) {
        <label class="then-by">
          <span class="muted">then by</span>
          <select
            class="input small"
            aria-label="Then by second field"
            [value]="thenBy()"
            (change)="thenByChange.emit($any($event.target).value)"
          >
            <option value="" [selected]="!thenBy()">None</option>
            @for (o of thenByOptions(); track o.value) {
              <option [value]="o.value" [selected]="o.value === thenBy()">{{ o.label }}</option>
            }
          </select>
        </label>
      }
      <button class="text-btn to-rows" (click)="rows.emit()">{{ rowsLabel() }} ›</button>
      @if (canSlice()) {
        <button
          class="text-btn"
          title="Group by two fields, pick a measure, and see what stands out"
          (click)="slice.emit()"
        >
          Slice ›
        </button>
      }
    </div>
  `,
  styles: `
    .then-by {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
    }
    .then-by select {
      height: 28px;
      padding: 0 8px;
      font-size: 12.5px;
    }
  `,
})
export class LensBar {
  readonly options = input.required<readonly LensOption[]>();
  readonly active = input.required<string>();
  /** What the source option says, e.g. "Sources" or "Schools". */
  readonly sourceName = input('Sources');
  /** What the link to the records says, e.g. "Events". */
  readonly rowsLabel = input('Records');
  /** Offer the two-field slicer (Analyze). */
  readonly canSlice = input(false);
  /** Optional second-dimension choices for the inline 2D matrix. */
  readonly thenByOptions = input<readonly ThenByOption[]>([]);
  readonly thenBy = input('');

  readonly pick = output<LensOption>();
  readonly thenByChange = output<string>();
  readonly slice = output<void>();
  readonly rows = output<void>();
}
