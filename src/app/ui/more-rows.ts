// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** More of a list: the next part of it, or all of it. */
export type More = 'some' | 'all';

const NUMBER = new Intl.NumberFormat();

/** Under a list that is shown in part: how much of it is there, and a button for more. Nothing when all of it is. */
@Component({
  selector: 'app-more-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (total() > shown()) {
      <p class="more-rows">
        <span class="faint">{{ text() }}</span>
        <button type="button" class="btn ghost small" [disabled]="loading()" (click)="more.emit()">
          {{ loading() ? 'Loading…' : button() }}
        </button>
      </p>
    }
  `,
  styles: `
    .more-rows {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      flex-wrap: wrap;
      margin: 0;
      padding: var(--sp-2) var(--sp-3);
      font-size: var(--fs-xs);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class MoreRows {
  readonly shown = input.required<number>();
  readonly total = input.required<number>();
  readonly loading = input(false);
  /** What the rows are and which of them are shown, such as "The latest 120 of 412 months". */
  readonly words = input<{ first?: string; what?: string }>({});
  readonly button = input('Show more');
  readonly more = output<void>();

  protected readonly text = computed(() => {
    const { first, what } = this.words();
    return [first, NUMBER.format(this.shown()), 'of', NUMBER.format(this.total()), what]
      .filter(Boolean)
      .join(' ');
  });
}
